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
