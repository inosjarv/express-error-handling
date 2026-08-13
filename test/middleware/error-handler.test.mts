import { test, mock } from 'node:test';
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

  app.get('/object-throw', () => {
    throw { weird: true };
  });

  app.get('/null-throw', () => {
    // eslint-disable-next-line no-throw-literal
    throw null;
  });

  app.get('/undefined-throw', () => {
    // eslint-disable-next-line no-throw-literal
    throw undefined;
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

test('native Error message is sanitized in production, but the real detail is still logged', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const spy = mock.method(console, 'error', () => {});
  try {
    const res = await request(buildTestApp()).get('/native-error');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.errorType, 'SERVER_ERROR');
    assert.equal(res.body.error.message, 'An unexpected error occurred');
    assert.equal(res.body.error.stack, undefined);

    assert.equal(spy.mock.calls.length, 1);
    const [loggedLine] = spy.mock.calls[0].arguments;
    assert.match(loggedLine, /\[ERROR\] cannot read property of undefined /);
  } finally {
    spy.mock.restore();
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  }
});

test('native Error message is shown outside production', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  delete process.env.NODE_ENV;
  try {
    const res = await request(buildTestApp()).get('/native-error');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.message, 'cannot read property of undefined');
  } finally {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  }
});

test('stack is omitted when NODE_ENV is unset (fail-closed)', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  delete process.env.NODE_ENV;
  try {
    const res = await request(buildTestApp()).get('/native-error');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.message, 'cannot read property of undefined');
    assert.equal(res.body.error.stack, undefined);
  } finally {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  }
});

test('stack is present when NODE_ENV=development', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    const res = await request(buildTestApp()).get('/native-error');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.message, 'cannot read property of undefined');
    assert.equal(typeof res.body.error.stack, 'string');
  } finally {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  }
});

test('a non-Error throw still produces a well-formed ErrorResponse', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  delete process.env.NODE_ENV;
  try {
    const res = await request(buildTestApp()).get('/string-throw');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.message, 'oops');
  } finally {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  }
});

test('a thrown plain object is stringified via String(err)', async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  delete process.env.NODE_ENV;
  try {
    const res = await request(buildTestApp()).get('/object-throw');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.message, '[object Object]');
  } finally {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  }
});

// Express treats a falsy next(err) argument as "no error, continue" — the
// same rule applies when a route handler synchronously throws a falsy
// value. It never reaches globalErrorHandler at all; it falls through to
// whatever's next in the chain (notFoundHandler here). This is documented
// Express behavior, not something our error handler can or should catch —
// these two tests exist to pin that behavior down rather than assume it.
test('a thrown null falls through to the next handler (Express treats falsy next(err) as no error)', async () => {
  const res = await request(buildTestApp()).get('/null-throw');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.message, 'Route not found');
});

test('a thrown undefined falls through to the next handler (Express treats falsy next(err) as no error)', async () => {
  const res = await request(buildTestApp()).get('/undefined-throw');
  assert.equal(res.status, 404);
  assert.equal(res.body.error.message, 'Route not found');
});

test('unmatched routes return the JSON ErrorResponse shape via notFoundHandler', async () => {
  const res = await request(buildTestApp()).get('/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.errorType, 'CLIENT_ERROR');
  assert.equal(res.body.error.message, 'Route not found');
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
