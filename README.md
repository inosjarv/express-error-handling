# express-demo

A small demo Express app that hardens a global error-handling pattern: an
`AppError` class for developer-authored, client-safe errors, a
`globalErrorHandler` middleware that turns any thrown value into a
consistent JSON `ErrorResponse`, and a `notFoundHandler` for unmatched
routes.

## Error sanitization rule

- **`AppError` messages** are always shown to the client as-is. They are
  meant to be static, developer-authored, client-safe strings — never built
  from raw request data.
- **Other errors** (native `Error`s, thrown strings, etc.) show their real
  message to the client only when `NODE_ENV !== 'production'`. In
  production they're replaced with a generic `"An unexpected error
  occurred"` message.
- **Stack traces** are included in the response body only when
  `NODE_ENV === 'development'` explicitly (fail-closed — an unset
  `NODE_ENV` does *not* get a stack, only a real message).
- **Full detail is always logged** server-side (message and stack),
  regardless of environment, so nothing is lost even when the client
  response is sanitized.

## Two tsconfig files

- `tsconfig.json` — covers `src/` only, used by `npm run build` to emit
  `dist/`.
- `tsconfig.typecheck.json` — extends the base config and covers both
  `src/` and `test/`, used by `npm run typecheck`.

They're split because the `.mts`-extension imports in the tests need
`allowImportingTsExtensions`, which in turn requires `noEmit: true` — and
applying `noEmit` to the same config used for `build` would break emission
of `dist/`.

## Running it

```bash
npm install
npm run dev        # start the dev server with auto-reload
npm test           # run the test suite
npm run typecheck  # type-check src/ and test/
npm run build      # emit dist/
```
