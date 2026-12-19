import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  getAuthenticatedUserProfile,
  loginUser,
  registerUser,
} from '../services/auth.service';
import { sendSuccess } from '../utils/app-error';

export function createAuthRouter(db: DbInstance): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db);

  router.post('/register', (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = registerUser(db, req.body ?? {});
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = loginUser(db, req.body ?? {});
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth, (_req: Request, res: Response) => {
    sendSuccess(res, { message: 'Đăng xuất thành công' }, 200);
  });

  router.get('/me', requireAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = getAuthenticatedUserProfile(db, req.user!.id);
      sendSuccess(res, profile, 200);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
