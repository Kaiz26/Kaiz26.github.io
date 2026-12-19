import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { AppError, type UserRow } from '../types/models';
import { userRepo } from '../repositories/userRepo';

export interface AuthenticatedRequest extends Request {
  currentUser?: UserRow;
  sessionToken?: string;
}

// Lưu phiên đăng nhập bằng token ngẫu nhiên phía server (hỗ trợ cả Cookie và Bearer header)
const activeSessions = new Map<string, number>();

export function createSession(userId: number): string {
  const token = crypto.randomBytes(24).toString('hex');
  activeSessions.set(token, userId);
  return token;
}

export function destroySession(token: string | undefined): void {
  if (token) {
    activeSessions.delete(token);
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function extractToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.sid;
}

export function attachUser(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (token) {
    const userId = activeSessions.get(token);
    if (userId) {
      const user = userRepo.findById(userId);
      if (user && user.status === 'ACTIVE') {
        req.currentUser = user;
        req.sessionToken = token;
      } else {
        activeSessions.delete(token);
      }
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  if (!req.currentUser) {
    next(new AppError(401, 'Vui lòng đăng nhập để thực hiện thao tác này.', 'UNAUTHORIZED'));
    return;
  }
  next();
}
