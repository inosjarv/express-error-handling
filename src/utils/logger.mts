type LogFields = Record<string, unknown>;

function formatLine(level: string, message: string, fields?: LogFields): string {
  const timestamp = new Date().toISOString();
  const suffix = fields ? ` ${JSON.stringify(fields)}` : '';
  return `[${timestamp}] [${level}] ${message}${suffix}`;
}

export const logger = {
  info(message: string, fields?: LogFields): void {
    console.log(formatLine('INFO', message, fields));
  },
  warn(message: string, fields?: LogFields): void {
    console.warn(formatLine('WARN', message, fields));
  },
  error(message: string, fields?: LogFields): void {
    console.error(formatLine('ERROR', message, fields));
  },
};
