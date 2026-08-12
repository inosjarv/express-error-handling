# Express Global Error Handling — Design

Date: 2026-08-12
Status: Approved

## Purpose

Build `express-demo`, a small TypeScript Express app whose sole purpose is to
host and exercise a hardened global error-handling pattern, starting from a
user-supplied `AppError` / `globalErrorHandler` implementation. The app is a
vehicle for the error handler, not a real product — routes exist only to
trigger the error paths the handler needs to prove out.

## Starting point

The user supplied this implementation to review and improve:

- `AppError` — a custom `Error` subclass carrying `statusCode` and an
  `isOperational` flag.
- `globalErrorHandler` — a 4-arg Express error middleware that type-guards on
  `err instanceof AppError` / `err instanceof Error` / fallback, classifies
  the error as `CLIENT_ERROR` (4xx) or `SERVER_ERROR` (5xx), logs it via
  `console.error`, and returns a strongly-typed JSON `ErrorResponse`
  (`errorId`, `errorOccurredAt`, `message`, optional `stack` in development).

Review findings that drove this design (see "Fixes" below): the handler sends
the raw `.message` of any native `Error` to the client in every environment
(not just its explicit string/number fallback case), has no guard against
double-sending a response after `res.headersSent`, and never reads
`isOperational` anywhere.

## Architecture

```
express-demo/
  src/
    errors/AppError.ts          - AppError class
    middleware/error-handler.ts - globalErrorHandler + notFoundHandler
    utils/logger.ts             - thin console-backed logger (info/warn/error)
    routes/demo.ts              - routes that exercise each error path
    app.ts                      - builds & exports the Express `app` (no listen())
    server.ts                   - app.listen() + process-level safety net
  test/
    error-handler.test.mts      - node:test + supertest
  package.json, tsconfig.json
```

`app.ts` and `server.ts` are split: `app.ts` exports the fully configured
Express app with no `.listen()` call, so tests drive it directly via
`supertest` without binding a real port. `server.ts` is the thin entrypoint
that starts listening and installs the process-level safety net.

## Tooling

Matches the conventions of the sibling project `node-flyway-wrapper`:

- ESM (`"type": "module"`), TypeScript with `strict: true`.
- `tsx` for running in development.
- `express` 5.x (auto-forwards errors thrown/rejected in async route
  handlers to `next()`, so no `asyncHandler` wrapper is needed).
- Native `node:test` + `supertest` for tests, run via `tsx --test`.

## Fixes / improvements over the starting code

1. **Message sanitization (the significant bug).** Today, any error that is
   `instanceof Error` — not just the explicit string/number fallback — has
   its real `.message` sent to the client in every environment. New rule:
   - `AppError` → message is always shown as-is (it's operational and
     intentionally client-safe by construction).
   - Any other `Error`, or a non-Error throw → in `NODE_ENV=production` the
     client receives a generic `"An unexpected error occurred"`; in any
     other environment the real message is shown, for local debugging. The
     full detail (real message + stack) is always written to the log
     regardless of environment.

2. **`res.headersSent` guard.** If a response has already started (e.g.
   streaming) when the error fires, calling `res.status().json()` again
   throws `ERR_HTTP_HEADERS_SENT` and crashes the process. Add the standard
   Express guard as the first line of the handler:
   `if (res.headersSent) return next(err);`

3. **`isOperational` gets a real purpose.** It's set on `AppError` but never
   read. `server.ts` installs `process.on('uncaughtException', ...)` and
   `process.on('unhandledRejection', ...)` handlers that inspect
   `isOperational`: an operational `AppError` that slipped past a route
   handler is logged and the process keeps running; a non-operational
   (programmer) error is logged and the process exits with code 1, since
   its internal state can no longer be trusted.

4. **Logging extracted to `utils/logger.ts`.** Same fields as the original
   inline block (`errorId`, `errorType`, `statusCode`, `errorOccurredAt`,
   route, method, message, stack-if-present), exposed as `logger.error(...)`
   (plus `info`/`warn` for symmetry) instead of inline `console.error`
   calls, matching the logging pattern already used elsewhere in the user's
   codebase and giving a single swap point if it's replaced later.

5. **`notFoundHandler`.** A catch-all middleware mounted after all routes
   and before `globalErrorHandler` that constructs
   `new AppError('Not found', 404)` for any unmatched route. Without it,
   unmatched routes fall through to Express's default HTML 404 page, which
   bypasses the JSON `ErrorResponse` contract entirely.

Unchanged from the original: the `ErrorResponse` interface, `errorType`
classification by status code range, UUID `errorId` generation via
`crypto.randomUUID()`, and ISO-8601 `errorOccurredAt`.

## Explicitly out of scope (YAGNI)

- Propagating/honoring an incoming `X-Request-Id` header as the `errorId`.
- A structured logging library (e.g. pino) — the logger is a thin
  console-backed wrapper only.
- Any routes/resources beyond what's needed to exercise the error-handling
  paths listed below (no real business domain).

## Data flow

```
request → route (throws AppError | throws Error | throws non-Error | rejects)
        → Express 5 forwards to error-handling chain automatically
        → globalErrorHandler
            → res.headersSent check
            → classify (AppError / Error / other)
            → build ErrorResponse (sanitized per environment)
            → logger.error(...) with full detail
            → res.status(statusCode).json(errorPayload)
```

Unmatched routes go through `notFoundHandler` first, which raises an
`AppError('Not found', 404)` into the same chain.

## Testing plan

`test/error-handler.test.mts`, using `node:test` + `supertest` against the
exported `app` (no real server/port needed):

- **AppError propagation** — a route throws `new AppError('User not found', 404)`
  → response is `404`, `errorType: 'CLIENT_ERROR'`, `message` matches
  exactly, `error.errorId` is a valid UUID, `error.errorOccurredAt` is a
  valid ISO timestamp.
- **Server error classification** — a route throws
  `new AppError('DB down', 503)` → `errorType: 'SERVER_ERROR'`.
- **Unexpected error sanitization** — a route throws a plain
  `TypeError('cannot read x of undefined')`:
  - with `NODE_ENV=production` → client sees the generic message, not the
    real one.
  - with `NODE_ENV` unset/development → client sees the real message.
  - in both cases, `stack` is present in the JSON body only when
    `NODE_ENV=development`.
- **Async route errors** — an async route rejects → Express 5 auto-forwards
  it to the error handler (proves the `app.ts`/`server.ts` split and the
  Express 5 choice actually work, with no `asyncHandler` wrapper).
- **404 for unmatched routes** — an undefined route returns the same JSON
  `ErrorResponse` shape via `notFoundHandler`, not Express's default HTML
  page.
- **Non-Error throw** — a route does `throw "oops"` (a string, not an
  `Error`) → still produces a well-formed `ErrorResponse` with `message`
  derived via `String(err)`.

`NODE_ENV` is overridden per-test around the `supertest` call (not globally),
so both the production and development branches can be exercised in the
same test file.
