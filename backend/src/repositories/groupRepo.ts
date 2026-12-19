import { getDb } from '../db/connection';
import {
  nowUtcIso,
  type AutoApproveRuleRow,
  type GroupMemberRow,
  type GroupPrivacy,
  type GroupRow,
  type GroupStatus,
  type JoinRequestRow,
  type MemberRole,
} from '../types/models';

export interface GroupWithStats extends GroupRow {
  active_member_count: number;
  published_post_count: number;
  open_report_count: number;
  creator_username: string;
}

export interface GroupMemberWithUser extends GroupMemberRow {
  username: string;
  full_name: string;
  email: string;
  hide_email: number;
  violation_count: number;
  user_status: string;
  banned_by_username: string | null;
}

export interface JoinRequestWithUser extends JoinRequestRow {
  username: string;
  full_name: string;
  violation_count: number;
  user_created_at: string;
  reviewed_by_username: string | null;
}

export const groupRepo = {
  findById(id: number): GroupRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as GroupRow | undefined;
  },

  list(params: { search?: string; status?: GroupStatus | 'ALL' } = {}): GroupWithStats[] {
    const db = getDb();
    const conditions: string[] = [];
    const bindings: unknown[] = [];

    if (params.search && params.search.trim()) {
      conditions.push('(lower(g.name) LIKE lower(?) OR lower(g.description) LIKE lower(?))');
      const kw = `%${params.search.trim()}%`;
      bindings.push(kw, kw);
    }

    if (params.status && params.status !== 'ALL') {
      conditions.push('g.status = ?');
      bindings.push(params.status);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    return db
      .prepare(`
        SELECT
          g.*,
          u.username AS creator_username,
          COALESCE(s.active_member_count, 0) AS active_member_count,
          COALESCE(s.published_post_count, 0) AS published_post_count,
          COALESCE(s.open_report_count, 0) AS open_report_count
        FROM groups g
        INNER JOIN users u ON u.id = g.created_by
        LEFT JOIN v_group_activity_stats s ON s.group_id = g.id
        ${whereClause}
        ORDER BY g.id ASC
      `)
      .all(...bindings) as GroupWithStats[];
  },

  create(params: {
    name: string;
    description: string;
    privacy: GroupPrivacy;
    require_post_approval: boolean;
    created_by: number;
  }): GroupRow {
    const db = getDb();
    const now = nowUtcIso();
    const info = db
      .prepare(`
        INSERT INTO groups (
          name, description, privacy, require_post_approval, created_by, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
      `)
      .run(
        params.name,
        params.description,
        params.privacy,
        params.require_post_approval ? 1 : 0,
        params.created_by,
        now,
        now
      );
    return this.findById(Number(info.lastInsertRowid))!;
  },

  update(
    groupId: number,
    fields: { name?: string; description?: string; privacy?: GroupPrivacy; require_post_approval?: boolean }
  ): GroupRow {
    const db = getDb();
    const cur = this.findById(groupId)!;
    const now = nowUtcIso();
    db.prepare(`
      UPDATE groups
      SET name = ?, description = ?, privacy = ?, require_post_approval = ?, updated_at = ?
      WHERE id = ?
    `).run(
      fields.name !== undefined ? fields.name : cur.name,
      fields.description !== undefined ? fields.description : cur.description,
      fields.privacy !== undefined ? fields.privacy : cur.privacy,
      fields.require_post_approval !== undefined
        ? fields.require_post_approval
          ? 1
          : 0
        : cur.require_post_approval,
      now,
      groupId
    );
    return this.findById(groupId)!;
  },

  archive(groupId: number): GroupRow {
    const db = getDb();
    db.prepare(`UPDATE groups SET status = 'ARCHIVED', updated_at = ? WHERE id = ?`).run(nowUtcIso(), groupId);
    return this.findById(groupId)!;
  },

  // === GROUP MEMBERS (BR-MEM: giữ lịch sử, không DELETE) ===

  getMembership(groupId: number, userId: number): GroupMemberRow | undefined {
    const db = getDb();
    return db
      .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, userId) as GroupMemberRow | undefined;
  },

  getActiveMembership(groupId: number, userId: number): GroupMemberRow | undefined {
    const db = getDb();
    return db
      .prepare("SELECT * FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'ACTIVE'")
      .get(groupId, userId) as GroupMemberRow | undefined;
  },

  listMembers(groupId: number, statusFilter?: string): GroupMemberWithUser[] {
    const db = getDb();
    const extraWhere = statusFilter && statusFilter !== 'ALL' ? 'AND gm.status = ?' : '';
    const args: unknown[] = statusFilter && statusFilter !== 'ALL' ? [groupId, statusFilter] : [groupId];
    return db
      .prepare(`
        SELECT
          gm.*,
          u.username,
          u.full_name,
          u.email,
          u.hide_email,
          u.violation_count,
          u.status AS user_status,
          bu.username AS banned_by_username
        FROM group_members gm
        INNER JOIN users u ON u.id = gm.user_id
        LEFT JOIN users bu ON bu.id = gm.banned_by
        WHERE gm.group_id = ? ${extraWhere}
        ORDER BY
          CASE gm.status WHEN 'ACTIVE' THEN 1 WHEN 'BANNED' THEN 2 ELSE 3 END,
          CASE gm.role WHEN 'ADMIN' THEN 1 ELSE 2 END,
          gm.joined_at ASC
      `)
      .all(...args) as GroupMemberWithUser[];
  },

  countActiveAdmins(groupId: number): number {
    const db = getDb();
    const row = db
      .prepare("SELECT COUNT(*) AS count FROM group_members WHERE group_id = ? AND role = 'ADMIN' AND status = 'ACTIVE'")
      .get(groupId) as { count: number };
    return row.count;
  },

  upsertMemberActive(groupId: number, userId: number, role: MemberRole = 'USER'): GroupMemberRow {
    const db = getDb();
    const now = nowUtcIso();
    const existing = this.getMembership(groupId, userId);
    if (existing) {
      db.prepare(`
        UPDATE group_members
        SET status = 'ACTIVE', role = ?, joined_at = ?, banned_at = NULL, banned_by = NULL, ban_reason = NULL
        WHERE id = ?
      `).run(role, now, existing.id);
    } else {
      db.prepare(`
        INSERT INTO group_members (group_id, user_id, role, status, joined_at)
        VALUES (?, ?, ?, 'ACTIVE', ?)
      `).run(groupId, userId, role, now);
    }
    return this.getMembership(groupId, userId)!;
  },

  updateRole(groupId: number, userId: number, role: MemberRole): GroupMemberRow {
    const db = getDb();
    db.prepare(`UPDATE group_members SET role = ? WHERE group_id = ? AND user_id = ?`).run(role, groupId, userId);
    return this.getMembership(groupId, userId)!;
  },

  setLeft(groupId: number, userId: number): GroupMemberRow {
    const db = getDb();
    db.prepare(`
      UPDATE group_members
      SET status = 'LEFT', role = 'USER', banned_at = NULL, banned_by = NULL, ban_reason = NULL
      WHERE group_id = ? AND user_id = ?
    `).run(groupId, userId);
    return this.getMembership(groupId, userId)!;
  },

  setBanned(groupId: number, userId: number, bannedBy: number, reason: string): GroupMemberRow {
    const db = getDb();
    db.prepare(`
      UPDATE group_members
      SET status = 'BANNED', role = 'USER', banned_at = ?, banned_by = ?, ban_reason = ?
      WHERE group_id = ? AND user_id = ?
    `).run(nowUtcIso(), bannedBy, reason, groupId, userId);
    return this.getMembership(groupId, userId)!;
  },

  // === AUTO APPROVE RULES ===

  getAutoApproveRule(groupId: number): AutoApproveRuleRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM auto_approve_rules WHERE group_id = ?').get(groupId) as
      | AutoApproveRuleRow
      | undefined;
  },

  upsertAutoApproveRule(params: {
    group_id: number;
    is_enabled: boolean;
    min_account_age_days: number | null;
    max_violations: number | null;
    required_keyword: string | null;
    updated_by: number;
  }): AutoApproveRuleRow {
    const db = getDb();
    const now = nowUtcIso();
    const existing = this.getAutoApproveRule(params.group_id);
    if (existing) {
      db.prepare(`
        UPDATE auto_approve_rules
        SET is_enabled = ?, min_account_age_days = ?, max_violations = ?, required_keyword = ?, updated_at = ?, updated_by = ?
        WHERE group_id = ?
      `).run(
        params.is_enabled ? 1 : 0,
        params.min_account_age_days,
        params.max_violations,
        params.required_keyword,
        now,
        params.updated_by,
        params.group_id
      );
    } else {
      db.prepare(`
        INSERT INTO auto_approve_rules (
          group_id, is_enabled, min_account_age_days, max_violations, required_keyword, updated_at, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        params.group_id,
        params.is_enabled ? 1 : 0,
        params.min_account_age_days,
        params.max_violations,
        params.required_keyword,
        now,
        params.updated_by
      );
    }
    return this.getAutoApproveRule(params.group_id)!;
  },

  // === JOIN REQUESTS ===

  findPendingJoinRequest(groupId: number, userId: number): JoinRequestRow | undefined {
    const db = getDb();
    return db
      .prepare("SELECT * FROM join_requests WHERE group_id = ? AND user_id = ? AND status = 'PENDING'")
      .get(groupId, userId) as JoinRequestRow | undefined;
  },

  findJoinRequestById(requestId: number): JoinRequestRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM join_requests WHERE id = ?').get(requestId) as JoinRequestRow | undefined;
  },

  listJoinRequests(groupId: number, statusFilter?: string): JoinRequestWithUser[] {
    const db = getDb();
    const extraWhere = statusFilter && statusFilter !== 'ALL' ? 'AND jr.status = ?' : '';
    const args: unknown[] = statusFilter && statusFilter !== 'ALL' ? [groupId, statusFilter] : [groupId];
    return db
      .prepare(`
        SELECT
          jr.*,
          u.username,
          u.full_name,
          u.violation_count,
          u.created_at AS user_created_at,
          ru.username AS reviewed_by_username
        FROM join_requests jr
        INNER JOIN users u ON u.id = jr.user_id
        LEFT JOIN users ru ON ru.id = jr.reviewed_by
        WHERE jr.group_id = ? ${extraWhere}
        ORDER BY
          CASE jr.status WHEN 'PENDING' THEN 1 ELSE 2 END,
          jr.created_at DESC
      `)
      .all(...args) as JoinRequestWithUser[];
  },

  createJoinRequestPending(groupId: number, userId: number, answerText: string): JoinRequestRow {
    const db = getDb();
    const now = nowUtcIso();
    const info = db
      .prepare(`
        INSERT INTO join_requests (group_id, user_id, answer_text, status, created_at)
        VALUES (?, ?, ?, 'PENDING', ?)
      `)
      .run(groupId, userId, answerText, now);
    return this.findJoinRequestById(Number(info.lastInsertRowid))!;
  },

  createJoinRequestAutoApproved(groupId: number, userId: number, answerText: string): JoinRequestRow {
    const db = getDb();
    const now = nowUtcIso();
    const info = db
      .prepare(`
        INSERT INTO join_requests (
          group_id, user_id, answer_text, status, decision_type, reviewed_by, reviewed_at, created_at
        ) VALUES (?, ?, ?, 'APPROVED', 'AUTO', NULL, ?, ?)
      `)
      .run(groupId, userId, answerText, now, now);
    return this.findJoinRequestById(Number(info.lastInsertRowid))!;
  },

  updateJoinRequestManual(
    requestId: number,
    status: 'APPROVED' | 'REJECTED',
    reviewedBy: number
  ): JoinRequestRow {
    const db = getDb();
    db.prepare(`
      UPDATE join_requests
      SET status = ?, decision_type = 'MANUAL', reviewed_by = ?, reviewed_at = ?
      WHERE id = ?
    `).run(status, reviewedBy, nowUtcIso(), requestId);
    return this.findJoinRequestById(requestId)!;
  },
};
