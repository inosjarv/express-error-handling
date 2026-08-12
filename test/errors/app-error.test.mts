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

test('AppError rejects a non-integer statusCode', () => {
  assert.throws(() => new AppError('bad', 404.5), TypeError);
});

test('AppError rejects a statusCode outside 400-599', () => {
  assert.throws(() => new AppError('bad', 200), TypeError);
  assert.throws(() => new AppError('bad', 600), TypeError);
});

test('AppError accepts the boundary values 400 and 599', () => {
  assert.doesNotThrow(() => new AppError('ok', 400));
  assert.doesNotThrow(() => new AppError('ok', 599));
});
