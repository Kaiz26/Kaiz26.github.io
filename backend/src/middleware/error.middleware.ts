import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/app-error';

interface SqliteErrorLike extends Error {
  code?: string;
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: 'NOT_FOUND',
    message: 'Không tìm thấy endpoint yêu cầu',
  });
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: err.errorCode,
      message: err.message,
    });
    return;
  }

  // Lỗi parse JSON từ express.json()
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      success: false,
      error: 'BAD_REQUEST',
      message: 'Dữ liệu JSON trong request body không hợp lệ',
    });
    return;
  }

  // Lỗi ràng buộc từ SQLite (better-sqlite3)
  if (err instanceof Error) {
    const sqliteErr = err as SqliteErrorLike;
    if (sqliteErr.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({
        success: false,
        error: 'CONFLICT',
        message: 'Dữ liệu bị trùng lặp với bản ghi đã tồn tại',
      });
      return;
    }
    if (sqliteErr.code === 'SQLITE_CONSTRAINT_CHECK') {
      res.status(422).json({
        success: false,
        error: 'UNPROCESSABLE_ENTITY',
        message: 'Dữ liệu không thỏa mãn ràng buộc nghiệp vụ',
      });
      return;
    }
    if (sqliteErr.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      res.status(400).json({
        success: false,
        error: 'BAD_REQUEST',
        message: 'Tham chiếu dữ liệu liên kết không hợp lệ',
      });
      return;
    }
  }

  // Không trả stack trace hay thông tin nội bộ ra client
  if (process.env.NODE_ENV !== 'test') {
    console.error('[SERVER ERROR]', err);
  }

  res.status(500).json({
    success: false,
    error: 'INTERNAL_SERVER_ERROR',
    message: 'Đã xảy ra lỗi hệ thống, vui lòng thử lại sau',
  });
}
