import path from 'node:path';
import Database, { Database as DatabaseInstance } from 'better-sqlite3';
import { nowIsoUtc } from '../utils/app-error';

export type DbInstance = DatabaseInstance;

export interface AuditLogInput {
  actor_id: number | null;
  group_id: number | null;
  action: string;
  target_type: string;
  target_id: number | null;
  details?: Record<string, unknown>;
  created_at?: string;
}

/**
 * Xác định đường dẫn tuyệt đối tới database/app.db độc lập với thư mục chạy lệnh.
 * backend/src/db -> ../../../database/app.db
 */
export function resolveDatabasePath(): string {
  return path.resolve(__dirname, '..', '..', '..', 'database', 'app.db');
}

/**
 * Mở kết nối SQLite mới và bắt buộc bật PRAGMA foreign_keys = ON.
 */
export function createDatabaseConnection(dbPath: string = resolveDatabasePath()): DbInstance {
  const connection = new Database(dbPath);
  connection.pragma('foreign_keys = ON');

  const fkEnabled = connection.pragma('foreign_keys', { simple: true });
  if (fkEnabled !== 1) {
    connection.close();
    throw new Error('Không thể bật PRAGMA foreign_keys = ON cho kết nối SQLite.');
  }

  return connection;
}

/**
 * Ghi bản ghi Audit Log bằng prepared statement (append-only).
 * Lưu ý: KHÔNG dùng hàm này để ghi POST_CREATED vì Trigger DB đã tự động xử lý.
 */
export function writeAuditLog(db: DbInstance, entry: AuditLogInput): number {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (
      actor_id,
      group_id,
      action,
      target_type,
      target_id,
      details_json,
      created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const result = stmt.run(
    entry.actor_id,
    entry.group_id,
    entry.action,
    entry.target_type,
    entry.target_id,
    JSON.stringify(entry.details ?? {}),
    entry.created_at ?? nowIsoUtc()
  );

  return Number(result.lastInsertRowid);
}

let defaultDb: DbInstance | null = null;

/**
 * Trả về singleton kết nối tới database/app.db dành riêng cho server.ts.
 * app.ts và tests KHÔNG gọi hàm này để tránh ràng buộc cứng với DB thật.
 */
export function getDatabase(): DbInstance {
  if (!defaultDb) {
    defaultDb = createDatabaseConnection();
  }
  return defaultDb;
}

export function closeDefaultDatabase(): void {
  if (defaultDb) {
    defaultDb.close();
    defaultDb = null;
  }
}
