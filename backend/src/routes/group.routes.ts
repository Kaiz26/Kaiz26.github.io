import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { createGroupRoleMiddleware } from '../middleware/group-role.middleware';
import {
  archiveGroup,
  banMember,
  changeMemberRole,
  createGroup,
  getGroupById,
  kickMember,
  leaveGroup,
  listGroupMembers,
  listGroups,
  transferGroupOwnership,
  unbanMember,
  updateGroup,
} from '../services/group.service';
import { parsePositiveInt, sendSuccess } from '../utils/app-error';

export function createGroupRouter(db: DbInstance): Router {
  const router = Router();
  const { requireAuth, optionalAuth } = createAuthMiddleware(db);
  const { requireGroupRole } = createGroupRoleMiddleware(db);

  router.get('/', optionalAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = listGroups(db, req.query, req.user?.id);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const created = createGroup(db, req.user!.id, req.body ?? {});
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', optionalAuth, (req: Request, res: Response, next: NextFunction) => {
    try {
      const groupId = parsePositiveInt(req.params.id, 'id');
      const group = getGroupById(db, groupId, req.user?.id);
      sendSuccess(res, group, 200);
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const updated = updateGroup(db, req.groupContext!.groupId, req.user!.id, req.body ?? {});
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id',
    requireGroupRole('OWNER'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const archived = archiveGroup(db, req.groupContext!.groupId, req.user!.id);
        sendSuccess(res, archived, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/:id/members',
    optionalAuth,
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const groupId = parsePositiveInt(req.params.id, 'id');
        const members = listGroupMembers(db, groupId, req.user?.id, req.query.status);
        sendSuccess(res, members, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/leave',
    requireAuth,
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const groupId = parsePositiveInt(req.params.id, 'id');
        const membership = leaveGroup(db, groupId, req.user!.id, req.body ?? {});
        sendSuccess(res, membership, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/:id/members/:userId/role',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const targetUserId = parsePositiveInt(req.params.userId, 'userId');
        const updated = changeMemberRole(
          db,
          req.groupContext!.groupId,
          req.user!.id,
          req.groupContext!.role,
          targetUserId,
          req.body?.role
        );
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/transfer-ownership',
    requireGroupRole('OWNER'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const targetUserId = parsePositiveInt(req.body?.new_owner_id, 'new_owner_id');
        const result = transferGroupOwnership(
          db,
          req.groupContext!.groupId,
          req.user!.id,
          targetUserId
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/members/:userId/kick',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const targetUserId = parsePositiveInt(req.params.userId, 'userId');
        const updated = kickMember(
          db,
          req.groupContext!.groupId,
          req.user!.id,
          req.groupContext!.role,
          targetUserId,
          req.body?.reason
        );
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/members/:userId/ban',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const targetUserId = parsePositiveInt(req.params.userId, 'userId');
        const reason = req.body?.ban_reason ?? req.body?.reason;
        const updated = banMember(
          db,
          req.groupContext!.groupId,
          req.user!.id,
          req.groupContext!.role,
          targetUserId,
          reason
        );
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/:id/members/:userId/unban',
    requireGroupRole('ADMIN'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const targetUserId = parsePositiveInt(req.params.userId, 'userId');
        const updated = unbanMember(
          db,
          req.groupContext!.groupId,
          req.user!.id,
          targetUserId
        );
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
