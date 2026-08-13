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

interface NormalizedError {
  statusCode: number;
  realMessage: string;
  stack?: string;
}

/**
 * Reduces the three shapes an error can arrive in (AppError, native Error,
 * anything else someone throws) down to one shape. `realMessage` is always
 * the true message — sanitizing it for the client is a separate decision,
 * made by the caller, not this function.
 */
function normalizeError(err: unknown): NormalizedError {
  if (err instanceof AppError) {
    return { statusCode: err.statusCode, realMessage: err.message, stack: err.stack };
  }
  if (err instanceof Error) {
    return { statusCode: 500, realMessage: err.message, stack: err.stack };
  }
  return { statusCode: 500, realMessage: String(err) };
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

  const { statusCode, realMessage, stack } = normalizeError(err);
  const errorType = statusCode >= 400 && statusCode < 500 ? 'CLIENT_ERROR' : 'SERVER_ERROR';
  const errorId = crypto.randomUUID();
  const errorOccurredAt = new Date().toISOString();

  // AppError messages are operational and client-safe by construction, so
  // they're shown as-is; anything else is only shown outside production.
  const showRealMessage = err instanceof AppError || process.env.NODE_ENV !== 'production';
  const showStack = process.env.NODE_ENV === 'development';

  // The log always gets the real detail, regardless of environment.
  logger.error(realMessage, {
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
      message: showRealMessage ? realMessage : GENERIC_MESSAGE,
      ...(showStack && stack ? { stack } : {}),
    },
  };

  res.status(statusCode).json(errorPayload);
}
