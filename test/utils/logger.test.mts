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
