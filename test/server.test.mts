import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/errors/AppError.mts';
import { installProcessSafetyNet, startServer } from '../src/server.mts';

test('startServer binds an HTTP server on the given port', async () => {
  const server = startServer(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address !== null && typeof address === 'object' && address.port > 0);
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('installProcessSafetyNet does not exit for an operational AppError (uncaughtException)', () => {
  const exitCalls: number[] = [];
  installProcessSafetyNet((code) => exitCalls.push(code));
  try {
    process.emit('uncaughtException', new AppError('expected failure', 400), 'uncaughtException');
    assert.deepEqual(exitCalls, []);
  } finally {
    process.removeAllListeners('uncaughtException');
    process.removeAllListeners('unhandledRejection');
  }
});

test('installProcessSafetyNet exits(1) for a non-operational error (uncaughtException)', () => {
  const exitCalls: number[] = [];
  installProcessSafetyNet((code) => exitCalls.push(code));
  try {
    process.emit('uncaughtException', new TypeError('programmer error'), 'uncaughtException');
    assert.deepEqual(exitCalls, [1]);
  } finally {
    process.removeAllListeners('uncaughtException');
    process.removeAllListeners('unhandledRejection');
  }
});

test('installProcessSafetyNet exits(1) for a non-operational unhandledRejection', () => {
  const exitCalls: number[] = [];
  installProcessSafetyNet((code) => exitCalls.push(code));
  try {
    process.emit('unhandledRejection', new TypeError('rejected'), Promise.resolve());
    assert.deepEqual(exitCalls, [1]);
  } finally {
    process.removeAllListeners('uncaughtException');
    process.removeAllListeners('unhandledRejection');
  }
});
