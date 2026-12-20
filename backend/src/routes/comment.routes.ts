import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import {
  createGroupRoleMiddleware,
  resolveGroupIdFromComment,
  resolveGroupIdFromPost,
} from '../middleware/group-role.middleware';
import {
  createComment,
  deleteComment,
  listPostComments,
  updateComment,
} from '../services/comment.service';
import { parsePositiveInt, sendSuccess } from '../utils/app-error';

export function createCommentRouter(db: DbInstance): Router {
  const router = Router();
  const { optionalAuth } = createAuthMiddleware(db);
  const { requireGroupRole } = createGroupRoleMiddleware(db);
  const fromPost = resolveGroupIdFromPost(db, 'id');
  const fromComment = resolveGroupIdFromComment(db, 'id');

  router.get(
    '/posts/:id/comments',
    optionalAuth,
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const postId = parsePositiveInt(req.params.id, 'id');
        const result = listPostComments(db, postId, req.user?.id);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/posts/:id/comments',
    requireGroupRole('MEMBER', fromPost),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const postId = parsePositiveInt(req.params.id, 'id');
        const created = createComment(db, postId, req.user!.id, req.body ?? {});
        sendSuccess(res, created, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/comments/:id',
    requireGroupRole('MEMBER', fromComment),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const commentId = parsePositiveInt(req.params.id, 'id');
        const updated = updateComment(db, commentId, req.user!.id, req.body?.content);
        sendSuccess(res, updated, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/comments/:id',
    requireGroupRole('MEMBER', fromComment),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const commentId = parsePositiveInt(req.params.id, 'id');
        const removed = deleteComment(
          db,
          commentId,
          req.user!.id,
          req.groupContext!.role
        );
        sendSuccess(res, removed, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
