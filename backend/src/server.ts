import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { createApp } from './app';
import { getDb, getDbPath } from './db/connection';

function ensureDatabaseInitialized(): void {
  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    console.log('[SERVER] Chưa thấy database/app.db — đang tự động chạy init.ts...');
    const initScript = path.resolve(__dirname, 'db', 'init.ts');
    const tsxBin = path.resolve(__dirname, '..', 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx');
    execFileSync(tsxBin, [initScript], { stdio: 'inherit' });
  }
  // Xác nhận kết nối & PRAGMA foreign_keys = ON
  const db = getDb();
  db.pragma('foreign_keys = ON');
}

const PORT = Number(process.env.PORT || 3000);

ensureDatabaseInitialized();
const app = createApp();

app.listen(PORT, () => {
  console.log('===================================================================');
  console.log(` IT3180 Community & User Management Platform đang chạy!`);
  console.log(` -> Web UI:  http://localhost:${PORT}`);
  console.log(` -> REST API: http://localhost:${PORT}/api/health`);
  console.log(` -> SQLite:   ${getDbPath()}`);
  console.log('===================================================================');
});
