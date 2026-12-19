import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { createApp } from './app';
import { closeDefaultDatabase, getDatabase, resolveDatabasePath } from './db/database';
import { getJwtSecret } from './middleware/auth.middleware';

// Nạp biến môi trường từ backend/.env độc lập với thư mục chạy lệnh
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

function startServer(): void {
  // Kiểm tra sớm cấu hình bắt buộc trước khi lắng nghe kết nối
  getJwtSecret();

  const dbPath = resolveDatabasePath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(
      `Không tìm thấy file database tại ${dbPath}. Vui lòng chạy "npm run db:init" trước khi khởi động server.`
    );
  }

  const db = getDatabase();
  const app = createApp(db);

  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const server = app.listen(port, () => {
    console.log(`[SERVER] Backend đang chạy tại http://localhost:${port}`);
    console.log(`[SERVER] SQLite database: ${dbPath}`);
  });

  const shutdown = (signal: string) => {
    console.log(`\n[SERVER] Nhận tín hiệu ${signal}, đang đóng server và SQLite...`);
    server.close(() => {
      closeDefaultDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

try {
  startServer();
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[SERVER:ERROR] Không thể khởi động backend: ${message}`);
  process.exit(1);
}
