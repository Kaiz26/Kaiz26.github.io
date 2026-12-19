import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

let dbInstance: Database.Database | null = null;

export function getDbPath(): string {
  if (process.env.DB_PATH) {
    return path.resolve(process.env.DB_PATH);
  }
  const projectRoot = path.resolve(__dirname, '..', '..', '..');
  return path.join(projectRoot, 'database', 'app.db');
}

export function getDb(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new Database(dbPath);
  // Bắt buộc bật khóa ngoại trên mọi kết nối SQLite theo SPEC.md
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');

  dbInstance = db;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
