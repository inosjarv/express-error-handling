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

test('startServer rejects an invalid port', () => {
  assert.throws(() => startServer(NaN), /Invalid port/);
  assert.throws(() => startServer(-1), /Invalid port/);
  assert.throws(() => startServer(65536), /Invalid port/);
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
