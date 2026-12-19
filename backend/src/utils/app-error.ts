import { Response } from 'express';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;

  constructor(statusCode: number, errorCode: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): void {
  res.status(statusCode).json({
    success: true,
    data,
  });
}

export function parsePositiveInt(value: unknown, fieldName: string): number {
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value > 0) {
      return value;
    }
    throw new AppError(400, 'BAD_REQUEST', `${fieldName} phải là số nguyên dương`);
  }

  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isSafeInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }

  throw new AppError(400, 'BAD_REQUEST', `${fieldName} phải là số nguyên dương`);
}

export function parsePagination(
  pageRaw: unknown,
  limitRaw: unknown,
  defaultLimit = 20,
  maxLimit = 100
): { page: number; limit: number; offset: number } {
  const page =
    pageRaw === undefined || pageRaw === ''
      ? 1
      : parsePositiveInt(pageRaw, 'page');
  const limit =
    limitRaw === undefined || limitRaw === ''
      ? defaultLimit
      : parsePositiveInt(limitRaw, 'limit');

  const safeLimit = Math.min(limit, maxLimit);
  return {
    page,
    limit: safeLimit,
    offset: (page - 1) * safeLimit,
  };
}

export function nowIsoUtc(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function toBool(value: number | boolean): boolean {
  return value === true || value === 1;
}
