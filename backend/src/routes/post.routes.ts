import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  createGroupRoleMiddleware,
  resolveGroupIdFromPost,
} from '../middleware/group-role.middleware';
import {
  approvePost,
  createPost,
  deletePost,
  listGroupPosts,
  rejectPost,
  updatePost,
} from '../services/post.service';
import { parsePositiveInt, sendSuccess } from '../utils/app-error';

export function createPostRouter(db: DbInstance): Router {
  const router = Router();
  const { optionalAuth } = createAuthMiddleware(db);
  const { requireGroupRole } = createGroupRoleMiddleware(db);
  const fromPost = resolveGroupIdFromPost(db, 'id');

  router.get(
    '/groups/:id/posts',
    optionalAuth,
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const groupId = parsePositiveInt(req.params.id, 'id');
        const result = listGroupPosts(db, groupId, req.query, req.user?.id);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/groups/:id/posts',
    requireGroupRole('MEMBER'),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const created = createPost(
          db,
          req.groupContext!.groupId,
          req.user!.id,
          req.groupContext!.role,
          req.body?.content,
          req.body?.attachments
        );
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/posts/:id',
    requireGroupRole('MEMBER', fromPost),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const postId = parsePositiveInt(req.params.id, 'id');
        const updated = updatePost(db, postId, req.user!.id, req.body?.content);
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/posts/:id',
    requireGroupRole('MEMBER', fromPost),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const postId = parsePositiveInt(req.params.id, 'id');
        const removed = deletePost(db, postId, req.user!.id, req.groupContext!.role);
        sendSuccess(res, removed, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/posts/:id/approve',
    requireGroupRole('MODERATOR', fromPost),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const postId = parsePositiveInt(req.params.id, 'id');
        const approved = approvePost(db, postId, req.user!.id);
        sendSuccess(res, approved, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/posts/:id/reject',
    requireGroupRole('MODERATOR', fromPost),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const postId = parsePositiveInt(req.params.id, 'id');
        const rejected = rejectPost(db, postId, req.user!.id);
        sendSuccess(res, rejected, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
