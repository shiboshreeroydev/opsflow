import { NextResponse } from "next/server";
import { logger } from "./logger";

/** Stable error codes returned to API consumers. */
export const ErrorCodes = {
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  RATE_LIMITED: "RATE_LIMITED",
  APPROVAL_REQUIRED: "APPROVAL_REQUIRED",
  APPROVAL_INVALID: "APPROVAL_INVALID",
  INTERNAL_ERROR: "INTERNAL_ERROR",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor(status: number, code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, details?: unknown): AppError {
  return new AppError(400, ErrorCodes.VALIDATION_ERROR, message, details);
}

export function unauthenticated(message = "Authentication required"): AppError {
  return new AppError(401, ErrorCodes.UNAUTHENTICATED, message);
}

export function forbidden(message = "Insufficient permissions"): AppError {
  return new AppError(403, ErrorCodes.FORBIDDEN, message);
}

export function notFound(resource = "Resource"): AppError {
  return new AppError(404, ErrorCodes.NOT_FOUND, `${resource} not found`);
}

export function conflict(message: string): AppError {
  return new AppError(409, ErrorCodes.CONFLICT, message);
}

export function approvalRequired(message: string): AppError {
  return new AppError(403, ErrorCodes.APPROVAL_REQUIRED, message);
}

export function approvalInvalid(message: string): AppError {
  return new AppError(403, ErrorCodes.APPROVAL_INVALID, message);
}

export function rateLimited(message = "Rate limit exceeded"): AppError {
  return new AppError(429, ErrorCodes.RATE_LIMITED, message);
}

/** Convert any thrown error into a safe JSON response (no stack traces leak). */
export function toResponse(error: unknown, requestId?: string): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, details: error.details ?? null }, requestId: requestId ?? null },
      { status: error.status },
    );
  }
  logger.error({ err: error, requestId }, "Unhandled error");
  return NextResponse.json(
    { error: { code: ErrorCodes.INTERNAL_ERROR, message: "Internal server error", details: null }, requestId: requestId ?? null },
    { status: 500 },
  );
}
