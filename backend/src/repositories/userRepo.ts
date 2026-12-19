import { getDb } from '../db/connection';
import { nowUtcIso, type UserRow } from '../types/models';

export const userRepo = {
  findById(id: number): UserRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  },

  findByEmail(email: string): UserRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM users WHERE lower(email) = lower(?)').get(email) as UserRow | undefined;
  },

  findByUsername(username: string): UserRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM users WHERE lower(username) = lower(?)').get(username) as UserRow | undefined;
  },

  listAll(): UserRow[] {
    const db = getDb();
    return db.prepare('SELECT * FROM users ORDER BY id ASC').all() as UserRow[];
  },

  create(params: {
    username: string;
    email: string;
    password_hash: string;
    full_name: string;
    birth_date?: string | null;
    bio?: string;
  }): UserRow {
    const db = getDb();
    const now = nowUtcIso();
    const info = db
      .prepare(`
        INSERT INTO users (
          username, email, password_hash, full_name, birth_date, bio, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.username,
        params.email,
        params.password_hash,
        params.full_name,
        params.birth_date ?? null,
        params.bio ?? '',
        now,
        now
      );
    return this.findById(Number(info.lastInsertRowid))!;
  },

  updateProfile(
    userId: number,
    fields: { full_name?: string; birth_date?: string | null; avatar_url?: string | null; bio?: string }
  ): UserRow {
    const db = getDb();
    const current = this.findById(userId)!;
    const now = nowUtcIso();
    db.prepare(`
      UPDATE users
      SET full_name = ?, birth_date = ?, avatar_url = ?, bio = ?, updated_at = ?
      WHERE id = ?
    `).run(
      fields.full_name !== undefined ? fields.full_name : current.full_name,
      fields.birth_date !== undefined ? fields.birth_date : current.birth_date,
      fields.avatar_url !== undefined ? fields.avatar_url : current.avatar_url,
      fields.bio !== undefined ? fields.bio : current.bio,
      now,
      userId
    );
    return this.findById(userId)!;
  },

  updatePrivacy(userId: number, fields: { hide_email?: boolean; hide_birth_date?: boolean }): UserRow {
    const db = getDb();
    const current = this.findById(userId)!;
    const now = nowUtcIso();
    const hideEmail = fields.hide_email !== undefined ? (fields.hide_email ? 1 : 0) : current.hide_email;
    const hideBirth =
      fields.hide_birth_date !== undefined ? (fields.hide_birth_date ? 1 : 0) : current.hide_birth_date;

    db.prepare(`
      UPDATE users
      SET hide_email = ?, hide_birth_date = ?, updated_at = ?
      WHERE id = ?
    `).run(hideEmail, hideBirth, now, userId);

    return this.findById(userId)!;
  },

  incrementViolationCount(userId: number): void {
    const db = getDb();
    db.prepare(`
      UPDATE users
      SET violation_count = violation_count + 1, updated_at = ?
      WHERE id = ?
    `).run(nowUtcIso(), userId);
  },
};
