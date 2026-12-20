import cors from 'cors';
import express, { Express } from 'express';
import { DbInstance } from './db/database';
import { errorMiddleware, notFoundHandler } from './middleware/error.middleware';
import { createAnalyticsRouter } from './routes/analytics.routes';
import { createAttachmentRouter } from './routes/attachment.routes';
import { createAuthRouter } from './routes/auth.routes';
import { createCommentRouter } from './routes/comment.routes';
import { createGroupRouter } from './routes/group.routes';
import { createJoinRouter } from './routes/join.routes';
import { createPostRouter } from './routes/post.routes';
import { createReactionRouter } from './routes/reaction.routes';
import { createReportRouter } from './routes/report.routes';
import { createUserRouter } from './routes/user.routes';
import { sendSuccess } from './utils/app-error';

/**
 * Khởi tạo ứng dụng Express nhận database instance từ bên ngoài (DI).
 * Không import cứng database singleton để phục vụ cả server.ts và test với DB tạm.
 */
export function createApp(db: DbInstance): Express {
  const app = express();

  const corsOrigin = process.env.CORS_ORIGIN || '*';
  app.use(
    cors({
      origin: corsOrigin,
      credentials: corsOrigin !== '*',
    })
  );

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    sendSuccess(res, { status: 'ok' }, 200);
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/users', createUserRouter(db));
  app.use('/api/groups', createGroupRouter(db));
  app.use('/api/groups', createJoinRouter(db));
  app.use('/api', createPostRouter(db));
  app.use('/api', createCommentRouter(db));
  app.use('/api', createReactionRouter(db));
  app.use('/api', createReportRouter(db));
  app.use('/api', createAnalyticsRouter(db));
  app.use('/api', createAttachmentRouter(db));

  app.use(notFoundHandler);
  app.use(errorMiddleware);

  return app;
}
