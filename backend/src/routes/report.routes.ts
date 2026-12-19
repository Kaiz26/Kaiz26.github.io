import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  createGroupRoleMiddleware,
  resolveGroupIdFromReport,
} from '../middleware/group-role.middleware';
import {
  createReport,
  dismissReport,
  listGroupReports,
  resolveReport,
} from '../services/report.service';
import { parsePositiveInt, sendSuccess } from '../utils/app-error';

export function createReportRouter(db: DbInstance): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db);
  const { requireGroupRole } = createGroupRoleMiddleware(db);
  const fromReport = resolveGroupIdFromReport(db, 'id');

  router.post('/reports', requireAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = createReport(db, req.user!.id, req.body ?? {});
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get(
    '/groups/:id/reports',
    requireGroupRole('MODERATOR'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = listGroupReports(db, req.groupContext!.groupId, req.query);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/reports/:id/resolve',
    requireGroupRole('MODERATOR', fromReport),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const reportId = parsePositiveInt(req.params.id, 'id');
        const result = resolveReport(db, reportId, req.user!.id, req.body ?? {});
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/reports/:id/dismiss',
    requireGroupRole('MODERATOR', fromReport),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const reportId = parsePositiveInt(req.params.id, 'id');
        const result = dismissReport(db, reportId, req.user!.id, req.body?.resolution);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
