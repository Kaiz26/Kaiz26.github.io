import { getDb } from '../db/connection';
import { nowUtcIso, type AuditLogRow } from '../types/models';

export interface AuditLogWithActor extends AuditLogRow {
  actor_username: string | null;
  actor_full_name: string | null;
}

export const auditRepo = {
  /**
   * Append-only: chỉ ghi thêm bản ghi Audit Log (không sửa/xóa).
   * LƯU Ý BR-AUDIT-05: Không bao giờ gọi hàm này với action = 'POST_CREATED'
   * vì SQLite Trigger trg_posts_after_insert_audit đã tự động ghi.
   */
  insert(params: {
    actor_id: number | null;
    group_id: number | null;
    action: string;
    target_type: string;
    target_id: number | null;
    details: Record<string, unknown>;
    created_at?: string;
  }): number {
    if (params.action === 'POST_CREATED') {
      throw new Error('BR-AUDIT-05 Violation: POST_CREATED được ghi tự động bởi SQLite Trigger.');
    }
    const db = getDb();
    const stmt = db.prepare(`
      INSERT INTO audit_logs (
        actor_id, group_id, action, target_type, target_id, details_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(
      params.actor_id,
      params.group_id,
      params.action,
      params.target_type,
      params.target_id,
      JSON.stringify(params.details ?? {}),
      params.created_at ?? nowUtcIso()
    );
    return Number(info.lastInsertRowid);
  },

  listByGroup(groupId: number, actionFilter?: string, limit = 100): AuditLogWithActor[] {
    const db = getDb();
    if (actionFilter && actionFilter.trim()) {
      return db
        .prepare(`
          SELECT
            al.*,
            u.username AS actor_username,
            u.full_name AS actor_full_name
          FROM audit_logs al
          LEFT JOIN users u ON u.id = al.actor_id
          WHERE al.group_id = ? AND al.action = ?
          ORDER BY al.created_at DESC, al.id DESC
          LIMIT ?
        `)
        .all(groupId, actionFilter.trim(), limit) as AuditLogWithActor[];
    }
    return db
      .prepare(`
        SELECT
          al.*,
          u.username AS actor_username,
          u.full_name AS actor_full_name
        FROM audit_logs al
        LEFT JOIN users u ON u.id = al.actor_id
        WHERE al.group_id = ?
        ORDER BY al.created_at DESC, al.id DESC
        LIMIT ?
      `)
      .all(groupId, limit) as AuditLogWithActor[];
  },
};
