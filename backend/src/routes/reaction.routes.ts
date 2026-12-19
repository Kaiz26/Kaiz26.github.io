import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import {
  createGroupRoleMiddleware,
  resolveGroupIdFromPost,
} from '../middleware/group-role.middleware';
import { togglePostReaction } from '../services/reaction.service';
import { parsePositiveInt, sendSuccess } from '../utils/app-error';

export function createReactionRouter(db: DbInstance): Router {
  const router = Router();
  const { requireGroupRole } = createGroupRoleMiddleware(db);
  const fromPost = resolveGroupIdFromPost(db, 'id');

  router.post(
    '/posts/:id/reactions/toggle',
    requireGroupRole('MEMBER', fromPost),
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const postId = parsePositiveInt(req.params.id, 'id');
        const result = togglePostReaction(
          db,
          postId,
          req.user!.id,
          req.body?.reaction_type
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
