import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  getMyProfile,
  getUserProfileById,
  updateMyProfile,
} from '../services/user.service';
import { parsePositiveInt, sendSuccess } from '../utils/app-error';

export function createUserRouter(db: DbInstance): Router {
  const router = Router();
  const { requireAuth, optionalAuth } = createAuthMiddleware(db);

  router.get('/me', requireAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = getMyProfile(db, req.user!.id);
      sendSuccess(res, profile, 200);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/me', requireAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = updateMyProfile(db, req.user!.id, req.body ?? {});
      sendSuccess(res, updated, 200);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', optionalAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetUserId = parsePositiveInt(req.params.id, 'id');
      const profile = getUserProfileById(db, targetUserId, req.user?.id);
      sendSuccess(res, profile, 200);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
