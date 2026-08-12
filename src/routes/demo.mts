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
