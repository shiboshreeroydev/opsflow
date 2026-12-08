import pino from "pino";

/**
 * Structured JSON logger. Every log line is a single JSON object so it
 * can be shipped to any log aggregator without parsing. `requestId` and
 * `workspaceId` are attached by callers via child loggers.
 */
const isTest = process.env.NODE_ENV === "test";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  enabled: !isTest,
  base: { service: "opsflow" },
  formatters: {
    level: (label) => ({ level: label }),
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export type Logger = typeof logger;

export function childLogger(bindings: {
  requestId?: string;
  workspaceId?: string;
  apiKeyId?: string;
}): Logger {
  return logger.child(bindings);
}
