import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { AppError } from './types/models';
import apiRoutes from './routes/apiRoutes';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Phục vụ REST API dưới /api
  app.use('/api', apiRoutes);

  // Phục vụ Frontend tĩnh (HTML/CSS/JS thuần) từ thư mục frontend/
  // backend/src -> ../.. -> <projectRoot>/frontend
  const frontendDir = path.resolve(__dirname, '..', '..', 'frontend');
  app.use(express.static(frontendDir));

  app.get('/', (_req, res) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
  });

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }

    // Bắt lỗi ràng buộc SQLite (UNIQUE / CHECK / FOREIGN KEY)
    const sqliteErr = err as { code?: string; message?: string };
    if (sqliteErr?.code?.startsWith('SQLITE_CONSTRAINT')) {
      res.status(409).json({
        error: `Vi phạm ràng buộc cơ sở dữ liệu (${sqliteErr.code}): ${sqliteErr.message ?? ''}`,
        code: sqliteErr.code,
      });
      return;
    }

    console.error('[API Error]', err);
    res.status(500).json({ error: 'Lỗi máy chủ nội bộ.', code: 'INTERNAL_ERROR' });
  });

  return app;
}
