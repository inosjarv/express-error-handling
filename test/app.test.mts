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
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const res = await request(createApp()).get('/boom');
    assert.equal(res.status, 500);
    assert.equal(res.body.error.message, 'An unexpected error occurred');
  } finally {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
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
