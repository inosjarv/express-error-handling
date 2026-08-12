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
  next(new AppError('Route not found', 404));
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

  const showRealMessage = process.env.NODE_ENV !== 'production';
  const showStack = process.env.NODE_ENV === 'development';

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
    clientMessage = showRealMessage ? err.message : GENERIC_MESSAGE;
    stack = err.stack;
  } else {
    logMessage = String(err);
    clientMessage = showRealMessage ? String(err) : GENERIC_MESSAGE;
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
      ...(showStack && stack ? { stack } : {}),
    },
  };

  res.status(statusCode).json(errorPayload);
}
