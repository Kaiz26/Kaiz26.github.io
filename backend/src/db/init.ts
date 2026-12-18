import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';

const DEMO_PASSWORD = 'Demo123!';
const DEMO_PASSWORD_PLACEHOLDER = '__DEMO_PASSWORD_PLACEHOLDER__';
const BCRYPT_SALT_ROUNDS = 10;

const DEMO_EMAILS = [
  'owner@demo.local',
  'admin@demo.local',
  'moderator@demo.local',
  'olduser@demo.local',
  'newuser@demo.local',
  'violator@demo.local',
] as const;

interface InitOptions {
  reset: boolean;
}

function resolveDatabasePaths() {
  // backend/src/db -> ../../../database (hoạt động độc lập với thư mục chạy lệnh)
  const projectRoot = path.resolve(__dirname, '..', '..', '..');
  const databaseDir = path.join(projectRoot, 'database');

  return {
    projectRoot,
    databaseDir,
    dbPath: path.join(databaseDir, 'app.db'),
    schemaPath: path.join(databaseDir, 'schema.sql'),
    seedPath: path.join(databaseDir, 'seed.sql'),
  };
}

function removeExistingDbFiles(dbPath: string): void {
  const candidates = [dbPath, `${dbPath}-wal`, `${dbPath}-shm`, `${dbPath}-journal`];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}

function readSqlFile(filePath: string, label: string): string {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Không tìm thấy file ${label}: ${filePath}`);
  }
  return fs.readFileSync(filePath, 'utf8');
}

function parseCliArgs(argv: string[]): InitOptions {
  const reset = argv.includes('--reset');
  return { reset };
}

function initDatabase(options: InitOptions): void {
  const { databaseDir, dbPath, schemaPath, seedPath } = resolveDatabasePaths();

  fs.mkdirSync(databaseDir, { recursive: true });

  const schemaSql = readSqlFile(schemaPath, 'schema.sql');
  const seedSql = readSqlFile(seedPath, 'seed.sql');

  if (options.reset) {
    console.log('[DB:RESET] Đang xóa database cũ để khởi tạo lại từ đầu...');
    removeExistingDbFiles(dbPath);
  } else {
    console.log('[DB:INIT] Đang kiểm tra và khởi tạo database...');
  }

  const db = new Database(dbPath);

  try {
    // Bắt buộc bật kiểm tra khóa ngoại ngay khi mở kết nối
    db.pragma('foreign_keys = ON');
    const fkEnabled = db.pragma('foreign_keys', { simple: true });
    if (fkEnabled !== 1) {
      throw new Error('Không thể bật PRAGMA foreign_keys = ON.');
    }

    // 1. Áp dụng schema (CREATE TABLE/INDEX/TRIGGER/VIEW IF NOT EXISTS)
    db.exec(schemaSql);
    console.log(`[DB] Đã áp dụng schema thành công: ${schemaPath}`);

    // 2. Kiểm tra xem dữ liệu đã tồn tại hay chưa để tránh seed trùng lặp
    const userCountRow = db
      .prepare('SELECT COUNT(*) AS count FROM users')
      .get() as { count: number };

    if (userCountRow.count > 0 && !options.reset) {
      console.log(
        `[DB:INIT] Database đã có sẵn ${userCountRow.count} người dùng. Bỏ qua bước seed để tránh trùng lặp dữ liệu.`
      );
      console.log('[DB:INIT] Gợi ý: Chạy "npm run db:reset" nếu muốn xóa sạch và nạp lại dữ liệu mẫu.');
    } else {
      // 3. Nạp dữ liệu mẫu và cập nhật bcrypt password_hash trong cùng một transaction
      const seedAndHash = db.transaction(() => {
        db.exec(seedSql);

        const updatePasswordStmt = db.prepare(`
          UPDATE users
          SET password_hash = ?
          WHERE email = ? AND password_hash = ?
        `);

        let updatedCount = 0;
        for (const email of DEMO_EMAILS) {
          const hashed = bcrypt.hashSync(DEMO_PASSWORD, BCRYPT_SALT_ROUNDS);
          const result = updatePasswordStmt.run(hashed, email, DEMO_PASSWORD_PLACEHOLDER);
          updatedCount += result.changes;
        }

        if (updatedCount !== DEMO_EMAILS.length) {
          throw new Error(
            `Kỳ vọng cập nhật bcrypt hash cho ${DEMO_EMAILS.length} tài khoản demo, nhưng thực tế chỉ cập nhật ${updatedCount}.`
          );
        }

        // Xác nhận không còn bất kỳ placeholder nào sót lại
        const remainingPlaceholders = db
          .prepare('SELECT COUNT(*) AS count FROM users WHERE password_hash = ?')
          .get(DEMO_PASSWORD_PLACEHOLDER) as { count: number };

        if (remainingPlaceholders.count > 0) {
          throw new Error('Phát hiện tài khoản vẫn còn placeholder password_hash sau khi hash.');
        }
      });

      seedAndHash();
      console.log(`[DB] Đã nạp dữ liệu mẫu từ: ${seedPath}`);
      console.log(
        `[DB] Đã mã hóa mật khẩu demo bằng bcryptjs cho ${DEMO_EMAILS.length} tài khoản.`
      );
    }

    // 4. Kiểm tra tính toàn vẹn khóa ngoại và cấu trúc database
    const fkViolations = db.pragma('foreign_key_check') as unknown[];
    if (fkViolations.length > 0) {
      throw new Error(
        `Phát hiện ${fkViolations.length} lỗi khóa ngoại (PRAGMA foreign_key_check): ${JSON.stringify(fkViolations)}`
      );
    }

    const integrityResult = db.pragma('integrity_check', { simple: true });
    if (integrityResult !== 'ok') {
      throw new Error(`Lỗi kiểm tra toàn vẹn (PRAGMA integrity_check): ${String(integrityResult)}`);
    }

    console.log(`[DB] Khởi tạo thành công! File SQLite: ${dbPath}`);
    console.log('[DB] PRAGMA foreign_key_check: OK (0 lỗi) | PRAGMA integrity_check: ok');
  } finally {
    db.close();
  }
}

try {
  const options = parseCliArgs(process.argv.slice(2));
  initDatabase(options);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[DB:ERROR] Khởi tạo database thất bại: ${message}`);
  process.exit(1);
}
