import { pino, type DestinationStream, type Logger } from 'pino';

export type { Logger } from 'pino';

export interface CreateLoggerOptions {
  /** Service name, written as `service` on every line. */
  name: string;
  /** Environment to read LOG_LEVEL from. */
  env: Record<string, string | undefined>;
  /** Where lines go; stdout when omitted. Tests pass an in-memory stream. */
  destination?: DestinationStream;
}

/**
 * Field names that must never reach a log line: the LLM key, file bytes, parsed text, the prompt (`request` on a run)
 * and the raw LLM response. Redacted at the top level and one level down (e.g. `run.rawResponse`, `err.request`).
 */
const SENSITIVE_KEYS = [
  'apiKey',
  'api_key',
  'llmApiKey',
  'fileBytes',
  'file_bytes',
  'parsedText',
  'parsed_text',
  'prompt',
  'request',
  'rawResponse',
  'raw_response',
];

const SENSITIVE_HEADERS = ['authorization', 'cookie', 'x-api-key', 'set-cookie', 'proxy-authorization'];

export const REDACT_PATHS: readonly string[] = [
  ...SENSITIVE_KEYS.flatMap((k) => [k, `*.${k}`]),
  ...SENSITIVE_HEADERS.flatMap((h) => [`headers["${h}"]`, `*.headers["${h}"]`]),
];

const LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
type Level = (typeof LEVELS)[number];

/** LOG_LEVEL, case-insensitive; `invalid` holds the raw value when it is not a level (the logger then uses info). */
function readLevel(raw: string | undefined): { level: Level; invalid?: string } {
  if (raw === undefined || raw.trim() === '') return { level: 'info' };
  const wanted = raw.trim().toLowerCase();
  const level = LEVELS.find((l) => l === wanted);
  return level ? { level } : { level: 'info', invalid: raw };
}

export interface SerializedError {
  type: string;
  message: string;
  stack?: string;
  code?: string | number;
  status?: number;
}

/**
 * The `err` serializer: an allow-list, not pino's default copy of every enumerable property. Libraries hang payloads
 * on their errors (ioredis: the AUTH command's args, i.e. the password; body-parser: the raw request body; LLM SDKs:
 * request and response objects; Prisma: `meta` and rendered query arguments). None of that may reach a log line.
 */
export function serializeError(value: unknown): SerializedError {
  if (value instanceof Error) {
    const { code, status } = value as { code?: unknown; status?: unknown };
    return {
      type: value.name,
      message: value.message,
      ...(value.stack === undefined ? {} : { stack: value.stack }),
      ...(typeof code === 'string' || typeof code === 'number' ? { code } : {}),
      ...(typeof status === 'number' ? { status } : {}),
    };
  }
  if (typeof value === 'object' && value !== null) {
    const message = (value as { message?: unknown }).message;
    return {
      type: value.constructor?.name ?? 'Object',
      message: typeof message === 'string' ? message : '[non-Error object thrown]',
    };
  }
  return { type: typeof value, message: String(value) };
}

/** One JSON line per call: `level` as a label, ISO `time`, `service`, redacted per REDACT_PATHS. */
export function createLogger(opts: CreateLoggerOptions): Logger {
  const { level, invalid } = readLevel(opts.env.LOG_LEVEL);
  const logger = pino(
    {
      level,
      base: { service: opts.name },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      serializers: { err: serializeError },
      redact: { paths: [...REDACT_PATHS], censor: '[Redacted]' },
    },
    opts.destination ?? pino.destination({ dest: 1, sync: true }),
  );
  if (invalid !== undefined) logger.warn({ logLevel: invalid }, 'LOG_LEVEL is not a valid level; using info');
  return logger;
}
