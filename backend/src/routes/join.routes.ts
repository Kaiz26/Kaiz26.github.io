import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createGroupRoleMiddleware } from '../middleware/group-role.middleware';
import {
  approveJoinRequest,
  getAutoApproveRules,
  listJoinRequests,
  rejectJoinRequest,
  requestJoinGroup,
  updateAutoApproveRules,
} from '../services/join.service';
import { parsePositiveInt, sendSuccess } from '../utils/app-error';

export function createJoinRouter(db: DbInstance): Router {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db);
  const { requireGroupRole } = createGroupRoleMiddleware(db);

  router.get(
    '/:id/rules',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const rules = getAutoApproveRules(db, req.groupContext!.groupId);
        sendSuccess(res, rules, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/rules',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const updated = updateAutoApproveRules(
          db,
          req.groupContext!.groupId,
          req.user!.id,
          req.body ?? {}
        );
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/join',
    requireAuth,
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const groupId = parsePositiveInt(req.params.id, 'id');
        const result = requestJoinGroup(db, groupId, req.user!.id, req.body?.answer_text);
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/join-requests',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = listJoinRequests(db, req.groupContext!.groupId, req.query);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/join-requests/:requestId/approve',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const requestId = parsePositiveInt(req.params.requestId, 'requestId');
        const result = approveJoinRequest(
          db,
          req.groupContext!.groupId,
          requestId,
          req.user!.id
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/join-requests/:requestId/reject',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const requestId = parsePositiveInt(req.params.requestId, 'requestId');
        const result = rejectJoinRequest(
          db,
          req.groupContext!.groupId,
          requestId,
          req.user!.id
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
