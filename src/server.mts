import { pathToFileURL } from 'node:url';
import { createApp } from './app.mjs';
import { logger } from './utils/logger.mjs';
import { AppError } from './errors/AppError.mjs';

const DEFAULT_PORT = Number(process.env.PORT ?? 3000);

export function startServer(port: number = DEFAULT_PORT) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${port}`);
  }
  const app = createApp();
  return app.listen(port, () => {
    logger.info(`express-demo listening on port ${port}`);
  });
}

function isOperationalError(err: unknown): boolean {
  return err instanceof AppError && err.isOperational;
}

export function handleFatalError(
  source: 'uncaughtException' | 'unhandledRejection',
  err: unknown,
  exit: (code: number) => void
): void {
  const message = err instanceof Error ? err.message : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  logger.error(source, { message, stack });
  if (!isOperationalError(err)) {
    exit(1);
  }
}

export function installProcessSafetyNet(
  exit: (code: number) => void = process.exit.bind(process)
): void {
  process.on('uncaughtException', (err) => {
    handleFatalError('uncaughtException', err, exit);
  });

  process.on('unhandledRejection', (reason) => {
    handleFatalError('unhandledRejection', reason, exit);
  });
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  installProcessSafetyNet();
  startServer();
}
