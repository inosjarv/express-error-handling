import { pathToFileURL } from 'node:url';
import { createApp } from './app.mjs';
import { logger } from './utils/logger.mjs';
import { AppError } from './errors/AppError.mjs';

const DEFAULT_PORT = Number(process.env.PORT ?? 3000);

export function startServer(port: number = DEFAULT_PORT) {
  const app = createApp();
  return app.listen(port, () => {
    logger.info(`express-demo listening on port ${port}`);
  });
}

function isOperationalError(err: unknown): boolean {
  return err instanceof AppError && err.isOperational;
}

export function installProcessSafetyNet(
  exit: (code: number) => void = process.exit.bind(process)
): void {
  process.on('uncaughtException', (err) => {
    logger.error('uncaughtException', { message: err.message, stack: err.stack });
    if (!isOperationalError(err)) {
      exit(1);
    }
  });

  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? reason.stack : undefined;
    logger.error('unhandledRejection', { message, stack });
    if (!isOperationalError(reason)) {
      exit(1);
    }
  });
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  installProcessSafetyNet();
  startServer();
}
