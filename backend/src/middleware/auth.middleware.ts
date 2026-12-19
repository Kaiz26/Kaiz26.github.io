import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { DbInstance } from '../db/database';
import { AppError } from '../utils/app-error';

export type GroupRole = 'OWNER' | 'ADMIN' | 'MODERATOR' | 'MEMBER';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  full_name: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
}

export interface GroupContext {
  groupId: number;
  role: GroupRole;
  status: 'ACTIVE';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      groupContext?: GroupContext;
    }
  }
}

interface JwtPayloadShape {
  user_id?: unknown;
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length === 0) {
    throw new Error('Biến môi trường JWT_SECRET chưa được cấu hình');
  }
  return secret;
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return null;
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    throw new AppError(401, 'UNAUTHORIZED', 'Header Authorization không đúng định dạng Bearer Token');
  }

  return parts[1];
}

export function authenticateRequest(db: DbInstance, req: Request): AuthUser {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Yêu cầu đăng nhập để thực hiện thao tác này');
  }

  let decoded: JwtPayloadShape;
  try {
    decoded = jwt.verify(token, getJwtSecret()) as JwtPayloadShape;
  } catch {
    throw new AppError(401, 'UNAUTHORIZED', 'Token không hợp lệ hoặc đã hết hạn');
  }

  const userId = typeof decoded.user_id === 'number' ? decoded.user_id : Number(decoded.user_id);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError(401, 'UNAUTHORIZED', 'Thông tin xác thực trong token không hợp lệ');
  }

  const user = db
    .prepare(`
      SELECT id, username, email, full_name, status
      FROM users
      WHERE id = ?
    `)
    .get(userId) as AuthUser | undefined;

  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không tồn tại hoặc không còn hoạt động');
  }

  req.user = user;
  return user;
}

export function createAuthMiddleware(db: DbInstance) {
  function requireAuth(req: Request, _res: Response, next: NextFunction): void {
    try {
      authenticateRequest(db, req);
      next();
    } catch (err) {
      next(err);
    }
  }

  function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
    try {
      if (req.headers.authorization) {
        authenticateRequest(db, req);
      }
      next();
    } catch (err) {
      next(err);
    }
  }

  return { requireAuth, optionalAuth };
}
