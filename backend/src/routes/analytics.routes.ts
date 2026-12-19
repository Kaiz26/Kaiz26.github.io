import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createGroupRoleMiddleware } from '../middleware/group-role.middleware';
import { getGroupAnalytics, listGroupAuditLogs } from '../services/analytics.service';
import { sendSuccess } from '../utils/app-error';

export function createAnalyticsRouter(db: DbInstance): Router {
  const router = Router();
  const { requireGroupRole } = createGroupRoleMiddleware(db);

  router.get(
    '/groups/:id/analytics',
    requireGroupRole('MODERATOR'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = getGroupAnalytics(db, req.groupContext!.groupId, req.query.days);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/groups/:id/audit-logs',
    requireGroupRole('MODERATOR'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = listGroupAuditLogs(db, req.groupContext!.groupId, req.query);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
