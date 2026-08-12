# Express Demo Error Handling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `express-demo`, a small TypeScript Express app that hosts a hardened, well-tested global error-handling pattern (`AppError` + `globalErrorHandler` + `notFoundHandler`), starting from a user-supplied implementation with one real bug fixed (message leakage) and its unused `isOperational` flag given a real purpose.

**Architecture:** A layered `src/` tree (errors → utils → middleware → routes → app → server) where each layer only depends on layers before it. `app.ts` builds and exports the Express app with no `.listen()` call so tests drive it via `supertest` without a real port; `server.ts` is the thin entrypoint that calls `.listen()` and installs `process`-level `uncaughtException`/`unhandledRejection` handlers that use `isOperational` to decide whether to keep running or exit.

**Tech Stack:** TypeScript (strict, ESM, `NodeNext`), Express 5.x, `tsx` for running, native `node:test` + `supertest` for testing.

## Global Constraints

- ESM only: `"type": "module"` in `package.json`; all source and test files use the `.mts` extension.
- Relative imports between `.mts` source files use the `.mjs` specifier (e.g. `import { AppError } from '../errors/AppError.mjs'`); test files import source files directly by their `.mts` path (matches the existing `node-flyway-wrapper` sibling project's convention).
- TypeScript `strict: true`, `module`/`moduleResolution`: `NodeNext`. No `any`.
- Express 5.x (`^5.2.1`) — async route handlers that reject are auto-forwarded to error middleware; no `asyncHandler` wrapper needed.
- Test runner: native `node:test` executed via `tsx --test`, plus `supertest` for HTTP-level tests. `tsx` does not type-check — every task also runs `npm run typecheck` (`tsc -p tsconfig.typecheck.json`) separately, which covers both `src/` and `test/`. `tsconfig.json` (the base, used by `npm run build`) stays scoped to `src/` only — widening it to include `test/` breaks `build` (see Task 1, Step 2).
- No structured logging library (e.g. pino). `src/utils/logger.mts` is a thin `console`-backed wrapper only.
- No `X-Request-Id` header propagation — `errorId` is always a freshly generated `crypto.randomUUID()`.
- Message sanitization rule: `AppError` messages are always shown to the client as-is. Any other `Error`, or a non-`Error` throw, shows the real message to the client only when `NODE_ENV !== 'production'`; in production the client gets the generic string `"An unexpected error occurred"`. The full real message + stack is always written to the log regardless of environment.
- `globalErrorHandler` must guard `res.headersSent` and delegate to `next(err)` instead of attempting to send a second response.
- `AppError.isOperational` must be read somewhere real: `server.ts`'s process-level safety net exits the process (code 1) for non-operational errors, and does not exit for operational (`AppError`) ones.

---

### Task 1: Project scaffolding + `AppError`

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsconfig.typecheck.json`
- Create: `.gitignore`
- Create: `src/errors/AppError.mts`
- Test: `test/errors/app-error.test.mts`

**Interfaces:**
- Produces: `export class AppError extends Error { statusCode: number; isOperational: boolean; constructor(message: string, statusCode: number) }` — consumed by Tasks 3, 4, 5.

- [ ] **Step 1: Write `package.json`**

```json
{
  "name": "express-demo",
  "version": "1.0.0",
  "description": "Demo Express app exercising a hardened global error-handling pattern",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.mts",
    "start": "tsx src/server.mts",
    "build": "tsc",
    "typecheck": "tsc -p tsconfig.typecheck.json",
    "test": "tsx --test test/errors/app-error.test.mts test/utils/logger.test.mts test/middleware/error-handler.test.mts test/app.test.mts test/server.test.mts"
  },
  "keywords": [],
  "author": "",
  "license": "ISC",
  "dependencies": {
    "express": "^5.2.1"
  },
  "devDependencies": {
    "@types/express": "^5.0.6",
    "@types/node": "^26.0.0",
    "@types/supertest": "^7.2.1",
    "supertest": "^7.2.2",
    "tsx": "^4.22.4",
    "typescript": "^6.0.3"
  }
}
```

- [ ] **Step 2: Write `tsconfig.json` and `tsconfig.typecheck.json`**

Two configs, not one, because the two goals conflict: `test/errors/app-error.test.mts` imports its source file with a literal `.mts` extension (`from '../../src/errors/AppError.mts'`, matching the `node-flyway-wrapper` sibling project's test-import convention), which requires `allowImportingTsExtensions: true` — and that flag requires `noEmit`/`emitDeclarationOnly`/`rewriteRelativeImportExtensions` to be set. Setting `noEmit` on the config `npm run build` uses would make `build` emit nothing. So `tsconfig.json` stays scoped to `src/` only (used by `npm run build`, actually emits `dist/`), and a second config adds test coverage without touching build behavior:

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "types": ["node"]
  },
  "include": ["src/**/*"]
}
```

`tsconfig.typecheck.json`:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "rootDir": ".",
    "noEmit": true,
    "allowImportingTsExtensions": true
  },
  "include": ["src/**/*", "test/**/*"]
}
```

- [ ] **Step 3: Write `.gitignore`**

```
node_modules/
dist/
*.log
```

- [ ] **Step 4: Install dependencies**

Run: `npm install`
Expected: exits 0; creates `node_modules/` and `package-lock.json`.

- [ ] **Step 5: Write the failing test**

```typescript
// test/errors/app-error.test.mts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../../src/errors/AppError.mts';

test('AppError carries statusCode, message, and isOperational', () => {
  const err = new AppError('Not found', 404);
  assert.equal(err.message, 'Not found');
  assert.equal(err.statusCode, 404);
  assert.equal(err.isOperational, true);
});

test('AppError is an instance of both Error and AppError', () => {
  const err = new AppError('boom', 500);
  assert.ok(err instanceof Error);
  assert.ok(err instanceof AppError);
});

test('AppError captures a stack trace', () => {
  const err = new AppError('boom', 500);
  assert.ok(typeof err.stack === 'string' && err.stack.length > 0);
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx tsx --test test/errors/app-error.test.mts`
Expected: FAIL — cannot find module `../../src/errors/AppError.mts`.

- [ ] **Step 7: Implement `AppError`**

```typescript
// src/errors/AppError.mts
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `npx tsx --test test/errors/app-error.test.mts`
Expected: PASS — 3 tests, 0 failures.

- [ ] **Step 9: Typecheck**

Run: `npx tsc -p tsconfig.typecheck.json`
Expected: no errors.

- [ ] **Step 10: Commit**

```bash
git add package.json tsconfig.json .gitignore src/errors/AppError.mts test/errors/app-error.test.mts package-lock.json
git commit -m "feat: scaffold express-demo project and add AppError"
```

---

### Task 2: Logger utility

**Files:**
- Create: `src/utils/logger.mts`
- Test: `test/utils/logger.test.mts`

**Interfaces:**
- Produces: `export const logger: { info(message: string, fields?: Record<string, unknown>): void; warn(...): void; error(...): void }` — consumed by Tasks 3 and 5.

- [ ] **Step 1: Write the failing test**

```typescript
// test/utils/logger.test.mts
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { logger } from '../../src/utils/logger.mts';

test('logger.error writes a formatted line to console.error', () => {
  const spy = mock.method(console, 'error', () => {});
  try {
    logger.error('boom', { errorId: 'abc-123' });
    assert.equal(spy.mock.calls.length, 1);
    const [line] = spy.mock.calls[0].arguments;
    assert.match(line, /\[ERROR\] boom/);
    assert.match(line, /"errorId":"abc-123"/);
  } finally {
    spy.mock.restore();
  }
});

test('logger.info writes a formatted line to console.log', () => {
  const spy = mock.method(console, 'log', () => {});
  try {
    logger.info('server started');
    assert.equal(spy.mock.calls.length, 1);
    assert.match(spy.mock.calls[0].arguments[0], /\[INFO\] server started/);
  } finally {
    spy.mock.restore();
  }
});

test('logger.warn writes a formatted line to console.warn', () => {
  const spy = mock.method(console, 'warn', () => {});
  try {
    logger.warn('deprecated route hit');
    assert.equal(spy.mock.calls.length, 1);
    assert.match(spy.mock.calls[0].arguments[0], /\[WARN\] deprecated route hit/);
  } finally {
    spy.mock.restore();
  }
});

test('logger omits the JSON suffix when no fields are given', () => {
  const spy = mock.method(console, 'log', () => {});
  try {
    logger.info('no fields here');
    assert.match(spy.mock.calls[0].arguments[0], /^\[.+\] \[INFO\] no fields here$/);
  } finally {
    spy.mock.restore();
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test test/utils/logger.test.mts`
Expected: FAIL — cannot find module `../../src/utils/logger.mts`.

- [ ] **Step 3: Implement the logger**

```typescript
// src/utils/logger.mts
type LogFields = Record<string, unknown>;

function formatLine(level: string, message: string, fields?: LogFields): string {
  const timestamp = new Date().toISOString();
  const suffix = fields ? ` ${JSON.stringify(fields)}` : '';
  return `[${timestamp}] [${level}] ${message}${suffix}`;
}

export const logger = {
  info(message: string, fields?: LogFields): void {
    console.log(formatLine('INFO', message, fields));
  },
  warn(message: string, fields?: LogFields): void {
    console.warn(formatLine('WARN', message, fields));
  },
  error(message: string, fields?: LogFields): void {
    console.error(formatLine('ERROR', message, fields));
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test test/utils/logger.test.mts`
Expected: PASS — 4 tests, 0 failures.

- [ ] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.typecheck.json`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/utils/logger.mts test/utils/logger.test.mts
git commit -m "feat: add console-backed logger utility"
```

---

### Task 3: `globalErrorHandler` + `notFoundHandler` middleware

**Files:**
- Create: `src/middleware/error-handler.mts`
- Test: `test/middleware/error-handler.test.mts`

**Interfaces:**
- Consumes: `AppError` from `src/errors/AppError.mjs` (Task 1); `logger` from `src/utils/logger.mjs` (Task 2).
- Produces: `export interface ErrorResponse { success: false; error: { errorType: 'CLIENT_ERROR' | 'SERVER_ERROR'; errorId: string; errorOccurredAt: string; message: string; stack?: string } }`, `export function notFoundHandler(req: Request, res: Response, next: NextFunction): void`, `export function globalErrorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void` — consumed by Task 4.

- [ ] **Step 1: Write the failing test**

```typescript
// test/middleware/error-handler.test.mts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import { AppError } from '../../src/errors/AppError.mts';
import { globalErrorHandler, notFoundHandler } from '../../src/middleware/error-handler.mts';

function buildTestApp() {
  const app = express();

  app.get('/client-error', () => {
    throw new AppError('User not found', 404);
  });

  app.get('/server-app-error', () => {
    throw new AppError('DB down', 503);
  });

  app.get('/native-error', () => {
    throw new TypeError('cannot read property of undefined');
  });

  app.get('/string-throw', () => {
    throw 'oops';
  });

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

test('AppError propagates its statusCode, message, and CLIENT_ERROR type', async () => {
  const res = await request(buildTestApp()).get('/client-error');
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.errorType, 'CLIENT_ERROR');
  assert.equal(res.body.error.message, 'User not found');
  assert.match(res.body.error.errorId, /^[0-9a-f-]{36}$/);
  assert.ok(!Number.isNaN(Date.parse(res.body.error.errorOccurredAt)));
});

test('AppError with a 5xx statusCode is classified as SERVER_ERROR', async () => {
  const res = await request(buildTestApp()).get('/server-app-error');
  assert.equal(res.status, 503);
  assert.equal(res.body.error.errorType, 'SERVER_ERROR');
  assert.equal(res.body.error.message, 'DB down');
});

test('native Error message is sanitized in production', async () => {
  process.env.NODE_ENV = 'production';
  try {
    const res = await request(buildTestApp()).get('/native-error');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.errorType, 'SERVER_ERROR');
    assert.equal(res.body.error.message, 'An unexpected error occurred');
    assert.equal(res.body.error.stack, undefined);
  } finally {
    delete process.env.NODE_ENV;
  }
});

test('native Error message is shown outside production', async () => {
  delete process.env.NODE_ENV;
  const res = await request(buildTestApp()).get('/native-error');
  assert.equal(res.status, 500);
  assert.equal(res.body.error.message, 'cannot read property of undefined');
  assert.equal(typeof res.body.error.stack, 'string');
});

test('a non-Error throw still produces a well-formed ErrorResponse', async () => {
  delete process.env.NODE_ENV;
  const res = await request(buildTestApp()).get('/string-throw');
  assert.equal(res.status, 500);
  assert.equal(res.body.error.message, 'oops');
});

test('unmatched routes return the JSON ErrorResponse shape via notFoundHandler', async () => {
  const res = await request(buildTestApp()).get('/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.errorType, 'CLIENT_ERROR');
  assert.match(res.body.error.message, /Route not found: GET \/does-not-exist/);
});

test('does not attempt to send again once headers are already sent', async () => {
  const app = express();
  app.get('/late-error', (_req: Request, res: Response, next: NextFunction) => {
    res.status(200).end('partial');
    next(new Error('too late'));
  });
  app.use(globalErrorHandler);

  const res = await request(app).get('/late-error');
  assert.equal(res.status, 200);
  assert.equal(res.text, 'partial');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test test/middleware/error-handler.test.mts`
Expected: FAIL — cannot find module `../../src/middleware/error-handler.mts`.

- [ ] **Step 3: Implement the middleware**

```typescript
// src/middleware/error-handler.mts
import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { AppError } from '../errors/AppError.mjs';
import { logger } from '../utils/logger.mjs';

export interface ErrorResponse {
  success: false;
  error: {
    errorType: 'CLIENT_ERROR' | 'SERVER_ERROR';
    errorId: string;
    errorOccurredAt: string;
    message: string;
    stack?: string;
  };
}

const GENERIC_MESSAGE = 'An unexpected error occurred';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const isDevelopment = process.env.NODE_ENV !== 'production';

  let statusCode = 500;
  let clientMessage = GENERIC_MESSAGE;
  let logMessage = GENERIC_MESSAGE;
  let stack: string | undefined;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    clientMessage = err.message;
    logMessage = err.message;
    stack = err.stack;
  } else if (err instanceof Error) {
    logMessage = err.message;
    clientMessage = isDevelopment ? err.message : GENERIC_MESSAGE;
    stack = err.stack;
  } else {
    logMessage = String(err);
    clientMessage = isDevelopment ? String(err) : GENERIC_MESSAGE;
  }

  const errorType = statusCode >= 400 && statusCode < 500 ? 'CLIENT_ERROR' : 'SERVER_ERROR';
  const errorId = crypto.randomUUID();
  const errorOccurredAt = new Date().toISOString();

  logger.error(logMessage, {
    errorId,
    errorType,
    statusCode,
    method: req.method,
    route: req.originalUrl,
    stack,
  });

  const errorPayload: ErrorResponse = {
    success: false,
    error: {
      errorType,
      errorId,
      errorOccurredAt,
      message: clientMessage,
      ...(isDevelopment && stack ? { stack } : {}),
    },
  };

  res.status(statusCode).json(errorPayload);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test test/middleware/error-handler.test.mts`
Expected: PASS — 7 tests, 0 failures.

- [ ] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.typecheck.json`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/middleware/error-handler.mts test/middleware/error-handler.test.mts
git commit -m "feat: add globalErrorHandler and notFoundHandler middleware"
```

---

### Task 4: Demo routes + app assembly

**Files:**
- Create: `src/routes/demo.mts`
- Create: `src/app.mts`
- Test: `test/app.test.mts`

**Interfaces:**
- Consumes: `AppError` (Task 1), `notFoundHandler`/`globalErrorHandler` (Task 3).
- Produces: `export const demoRouter: express.Router`; `export function createApp(): express.Express` — consumed by Task 5.

- [ ] **Step 1: Write the failing test**

```typescript
// test/app.test.mts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.mts';

test('GET /health returns 200 ok', async () => {
  const res = await request(createApp()).get('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok' });
});

test('GET /users/:id returns the user for a normal id', async () => {
  const res = await request(createApp()).get('/users/42');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { id: '42', name: 'Demo User' });
});

test('GET /users/999 throws an AppError that becomes a 404 ErrorResponse', async () => {
  const res = await request(createApp()).get('/users/999');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.errorType, 'CLIENT_ERROR');
  assert.equal(res.body.error.message, 'User 999 not found');
});

test('GET /boom sanitizes the message in production', async () => {
  process.env.NODE_ENV = 'production';
  try {
    const res = await request(createApp()).get('/boom');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.message, 'An unexpected error occurred');
  } finally {
    delete process.env.NODE_ENV;
  }
});

test('GET /async-boom is auto-forwarded to the error handler by Express 5', async () => {
  const res = await request(createApp()).get('/async-boom');
  assert.equal(res.status, 503);
  assert.equal(res.body.error.errorType, 'SERVER_ERROR');
  assert.equal(res.body.error.message, 'Downstream service unavailable');
});

test('GET /does-not-exist returns the JSON 404 shape, not HTML', async () => {
  const res = await request(createApp()).get('/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.type, 'application/json');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test test/app.test.mts`
Expected: FAIL — cannot find module `../src/app.mts`.

- [ ] **Step 3: Implement the demo routes**

```typescript
// src/routes/demo.mts
import { Router } from 'express';
import { AppError } from '../errors/AppError.mjs';

export const demoRouter = Router();

demoRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

demoRouter.get('/users/:id', (req, res) => {
  const { id } = req.params;
  if (id === '999') {
    throw new AppError(`User ${id} not found`, 404);
  }
  res.json({ id, name: 'Demo User' });
});

demoRouter.get('/boom', () => {
  throw new Error('Something broke unexpectedly');
});

demoRouter.get('/async-boom', async () => {
  await Promise.reject(new AppError('Downstream service unavailable', 503));
});
```

- [ ] **Step 4: Implement app assembly**

```typescript
// src/app.mts
import express from 'express';
import { demoRouter } from './routes/demo.mjs';
import { notFoundHandler, globalErrorHandler } from './middleware/error-handler.mjs';

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use(demoRouter);
  app.use(notFoundHandler);
  app.use(globalErrorHandler);
  return app;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx tsx --test test/app.test.mts`
Expected: PASS — 6 tests, 0 failures.

- [ ] **Step 6: Typecheck**

Run: `npx tsc -p tsconfig.typecheck.json`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/routes/demo.mts src/app.mts test/app.test.mts
git commit -m "feat: add demo routes and app assembly"
```

---

### Task 5: Server entrypoint + process-level safety net

**Files:**
- Create: `src/server.mts`
- Test: `test/server.test.mts`

**Interfaces:**
- Consumes: `createApp` (Task 4), `logger` (Task 2), `AppError` (Task 1).
- Produces: `export function startServer(port?: number): http.Server`; `export function handleFatalError(source: 'uncaughtException' | 'unhandledRejection', err: unknown, exit: (code: number) => void): void`; `export function installProcessSafetyNet(exit?: (code: number) => void): void`.

- [ ] **Step 1: Write the failing test**

```typescript
// test/server.test.mts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/errors/AppError.mts';
import { handleFatalError, installProcessSafetyNet, startServer } from '../src/server.mts';

test('startServer binds an HTTP server on the given port', async () => {
  const server = startServer(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object' && address.port > 0);
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('installProcessSafetyNet registers a listener for uncaughtException and unhandledRejection', () => {
  const before = {
    uncaught: process.listenerCount('uncaughtException'),
    rejection: process.listenerCount('unhandledRejection'),
  };
  installProcessSafetyNet(() => {});
  try {
    assert.equal(process.listenerCount('uncaughtException'), before.uncaught + 1);
    assert.equal(process.listenerCount('unhandledRejection'), before.rejection + 1);
  } finally {
    process.removeAllListeners('uncaughtException');
    process.removeAllListeners('unhandledRejection');
  }
});

test('handleFatalError does not exit for an operational AppError', () => {
  const exitCalls: number[] = [];
  handleFatalError('uncaughtException', new AppError('expected failure', 400), (code) =>
    exitCalls.push(code)
  );
  assert.deepEqual(exitCalls, []);
});

test('handleFatalError exits(1) for a non-operational Error via the uncaughtException path', () => {
  const exitCalls: number[] = [];
  handleFatalError('uncaughtException', new TypeError('programmer error'), (code) =>
    exitCalls.push(code)
  );
  assert.deepEqual(exitCalls, [1]);
});

test('handleFatalError exits(1) for a non-operational Error via the unhandledRejection path', () => {
  const exitCalls: number[] = [];
  handleFatalError('unhandledRejection', new TypeError('rejected'), (code) =>
    exitCalls.push(code)
  );
  assert.deepEqual(exitCalls, [1]);
});

test('handleFatalError exits(1) for a non-Error rejection reason', () => {
  const exitCalls: number[] = [];
  handleFatalError('unhandledRejection', 'plain string reason', (code) => exitCalls.push(code));
  assert.deepEqual(exitCalls, [1]);
});
```

`test/server.test.mts` tests the fatal-error decision logic by calling `handleFatalError` directly rather than via `process.emit('uncaughtException' | 'unhandledRejection', ...)`, because Node's `node --test` runner installs its own crash-attribution on those two real process events, which interferes with synthetic emits in a run-order-dependent way (confirmed empirically: the same test passes or fails depending on what ran before it). `installProcessSafetyNet`'s actual wiring to `process.on(...)` is still verified, via `process.listenerCount`, which doesn't trigger that interference.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx tsx --test test/server.test.mts`
Expected: FAIL — cannot find module `../src/server.mts`.

- [ ] **Step 3: Implement the server entrypoint**

```typescript
// src/server.mts
import { pathToFileURL } from 'node:url';
import { createApp } from './app.mjs';
import { logger } from './utils/logger.mjs';
import { AppError } from './errors/AppError.mjs';

const DEFAULT_PORT = Number(process.env.PORT ?? 3000);

export function startServer(port: number = DEFAULT_PORT) {
  const app = createApp();
  return app.listen(port, () => {
    logger.info(`express-demo listening on port ${port}`);
  });
}

function isOperationalError(err: unknown): boolean {
  return err instanceof AppError && err.isOperational;
}

export function handleFatalError(
  source: 'uncaughtException' | 'unhandledRejection',
  err: unknown,
  exit: (code: number) => void
): void {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  logger.error(source, { message, stack });
  if (!isOperationalError(err)) {
    exit(1);
  }
}

export function installProcessSafetyNet(
  exit: (code: number) => void = process.exit.bind(process)
): void {
  process.on('uncaughtException', (err) => {
    handleFatalError('uncaughtException', err, exit);
  });

  process.on('unhandledRejection', (reason) => {
    handleFatalError('unhandledRejection', reason, exit);
  });
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  installProcessSafetyNet();
  startServer();
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx tsx --test test/server.test.mts`
Expected: PASS — 6 tests, 0 failures.

- [ ] **Step 5: Typecheck**

Run: `npx tsc -p tsconfig.typecheck.json`
Expected: no errors.

- [ ] **Step 6: Run the full test suite**

Run: `npm test`
Expected: PASS — all 26 tests across the 5 test files, 0 failures.

- [ ] **Step 7: Manual smoke check**

Run: `npm run dev`, then in another terminal: `curl -s localhost:3000/users/999 | head`
Expected: JSON `ErrorResponse` body with `"errorType":"CLIENT_ERROR"` and `"message":"User 999 not found"`, HTTP 404. Stop the dev server (Ctrl-C) when done.

- [ ] **Step 8: Commit**

```bash
git add src/server.mts test/server.test.mts
git commit -m "feat: add server entrypoint with process-level safety net"
```
