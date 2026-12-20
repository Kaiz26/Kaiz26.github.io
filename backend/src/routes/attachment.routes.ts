import { NextFunction, Request, Response, Router } from 'express';
import { DbInstance } from '../db/database';
import { createAuthMiddleware } from '../middleware/auth.middleware';
import { getAttachmentForDownload } from '../services/attachment.service';
import { parsePositiveInt } from '../utils/app-error';

export function createAttachmentRouter(db: DbInstance): Router {
  const router = Router();
  const { optionalAuth } = createAuthMiddleware(db);

  router.get(
    '/attachments/:id',
    optionalAuth,
    (req: Request, res: Response, next: NextFunction) => {
      try {
        const attachmentId = parsePositiveInt(req.params.id, 'id');
        const file = getAttachmentForDownload(db, attachmentId, req.user?.id);

        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Type', file.mime_type);
        const encodedName = encodeURIComponent(file.original_name);
        const disposition = file.is_image ? 'inline' : 'attachment';
        res.setHeader(
          'Content-Disposition',
          `${disposition}; filename*=UTF-8''${encodedName}`
        );

        res.sendFile(file.filePath);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
