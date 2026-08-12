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
