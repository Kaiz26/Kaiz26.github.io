import { getDb } from '../db/connection';
import {
  nowUtcIso,
  type CommentRow,
  type PostRow,
  type PostStatus,
  type ReactionRow,
  type ReactionType,
  type ReportRow,
} from '../types/models';

export interface PostWithDetails extends PostRow {
  author_username: string;
  author_full_name: string;
  approved_by_username: string | null;
  comment_count: number;
  reaction_count: number;
}

export interface CommentWithAuthor extends CommentRow {
  author_username: string;
  author_full_name: string;
}

export interface ReportWithDetails extends ReportRow {
  reporter_username: string;
  handled_by_username: string | null;
  target_content: string | null;
  target_author_id: number | null;
  target_author_username: string | null;
}

export const contentRepo = {
  // === POSTS ===

  findPostById(postId: number): PostRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM posts WHERE id = ?').get(postId) as PostRow | undefined;
  },

  listPostsByGroup(groupId: number, allowedStatuses: PostStatus[]): PostWithDetails[] {
    const db = getDb();
    const placeholders = allowedStatuses.map(() => '?').join(', ');
    return db
      .prepare(`
        SELECT
          p.*,
          u.username AS author_username,
          u.full_name AS author_full_name,
          au.username AS approved_by_username,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id AND c.status = 'PUBLISHED') AS comment_count,
          (SELECT COUNT(*) FROM reactions r WHERE r.post_id = p.id) AS reaction_count
        FROM posts p
        INNER JOIN users u ON u.id = p.author_id
        LEFT JOIN users au ON au.id = p.approved_by
        WHERE p.group_id = ? AND p.status IN (${placeholders})
        ORDER BY p.created_at DESC, p.id DESC
      `)
      .all(groupId, ...allowedStatuses) as PostWithDetails[];
  },

  createPost(params: {
    group_id: number;
    author_id: number;
    content: string;
    status: PostStatus;
    approved_by?: number | null;
    approved_at?: string | null;
  }): PostRow {
    const db = getDb();
    const now = nowUtcIso();
    // Lưu ý BR-AUDIT-05: Trigger trg_posts_after_insert_audit tự động ghi POST_CREATED
    const info = db
      .prepare(`
        INSERT INTO posts (
          group_id, author_id, content, status, approved_by, approved_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        params.group_id,
        params.author_id,
        params.content,
        params.status,
        params.approved_by ?? null,
        params.approved_at ?? null,
        now,
        now
      );
    return this.findPostById(Number(info.lastInsertRowid))!;
  },

  updatePostContent(postId: number, content: string): PostRow {
    const db = getDb();
    db.prepare('UPDATE posts SET content = ?, updated_at = ? WHERE id = ?').run(content, nowUtcIso(), postId);
    return this.findPostById(postId)!;
  },

  updatePostStatus(postId: number, status: PostStatus, approvedBy?: number | null): PostRow {
    const db = getDb();
    const now = nowUtcIso();
    if (approvedBy !== undefined) {
      db.prepare('UPDATE posts SET status = ?, approved_by = ?, approved_at = ?, updated_at = ? WHERE id = ?').run(
        status,
        approvedBy,
        now,
        now,
        postId
      );
    } else {
      db.prepare('UPDATE posts SET status = ?, updated_at = ? WHERE id = ?').run(status, now, postId);
    }
    return this.findPostById(postId)!;
  },

  // === COMMENTS ===

  findCommentById(commentId: number): CommentRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM comments WHERE id = ?').get(commentId) as CommentRow | undefined;
  },

  listCommentsByPost(postId: number): CommentWithAuthor[] {
    const db = getDb();
    return db
      .prepare(`
        SELECT
          c.*,
          u.username AS author_username,
          u.full_name AS author_full_name
        FROM comments c
        INNER JOIN users u ON u.id = c.author_id
        WHERE c.post_id = ?
        ORDER BY c.created_at ASC, c.id ASC
      `)
      .all(postId) as CommentWithAuthor[];
  },

  createComment(params: { post_id: number; author_id: number; parent_id: number | null; content: string }): CommentRow {
    const db = getDb();
    const now = nowUtcIso();
    const info = db
      .prepare(`
        INSERT INTO comments (post_id, author_id, parent_id, content, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'PUBLISHED', ?, ?)
      `)
      .run(params.post_id, params.author_id, params.parent_id, params.content, now, now);
    return this.findCommentById(Number(info.lastInsertRowid))!;
  },

  updateCommentContent(commentId: number, content: string): CommentRow {
    const db = getDb();
    db.prepare('UPDATE comments SET content = ?, updated_at = ? WHERE id = ?').run(content, nowUtcIso(), commentId);
    return this.findCommentById(commentId)!;
  },

  softDeleteComment(commentId: number): CommentRow {
    const db = getDb();
    // BR-CMT-04: Xóa mềm sang REMOVED giữ nguyên cấu trúc hội thoại đa cấp
    db.prepare("UPDATE comments SET status = 'REMOVED', updated_at = ? WHERE id = ?").run(nowUtcIso(), commentId);
    return this.findCommentById(commentId)!;
  },

  // === REACTIONS ===

  getReactionsSummary(postId: number, currentUserId?: number) {
    const db = getDb();
    const rows = db
      .prepare(`
        SELECT reaction_type, COUNT(*) AS count
        FROM reactions
        WHERE post_id = ?
        GROUP BY reaction_type
      `)
      .all(postId) as Array<{ reaction_type: ReactionType; count: number }>;

    const counts: Record<ReactionType, number> = {
      LIKE: 0,
      LOVE: 0,
      HAHA: 0,
      SAD: 0,
      ANGRY: 0,
    };
    let total = 0;
    for (const r of rows) {
      counts[r.reaction_type] = r.count;
      total += r.count;
    }

    let user_reaction: ReactionType | null = null;
    if (currentUserId) {
      const mine = db
        .prepare('SELECT reaction_type FROM reactions WHERE post_id = ? AND user_id = ?')
        .get(postId, currentUserId) as { reaction_type: ReactionType } | undefined;
      if (mine) user_reaction = mine.reaction_type;
    }

    return { counts, total, user_reaction };
  },

  upsertReaction(userId: number, postId: number, reactionType: ReactionType): ReactionRow {
    const db = getDb();
    const now = nowUtcIso();
    const existing = db
      .prepare('SELECT * FROM reactions WHERE user_id = ? AND post_id = ?')
      .get(userId, postId) as ReactionRow | undefined;

    if (existing) {
      db.prepare('UPDATE reactions SET reaction_type = ?, updated_at = ? WHERE id = ?').run(
        reactionType,
        now,
        existing.id
      );
    } else {
      db.prepare(`
        INSERT INTO reactions (user_id, post_id, reaction_type, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(userId, postId, reactionType, now, now);
    }

    return db
      .prepare('SELECT * FROM reactions WHERE user_id = ? AND post_id = ?')
      .get(userId, postId) as ReactionRow;
  },

  deleteReaction(userId: number, postId: number): boolean {
    const db = getDb();
    const info = db.prepare('DELETE FROM reactions WHERE user_id = ? AND post_id = ?').run(userId, postId);
    return info.changes > 0;
  },

  // === REPORTS ===

  findReportById(reportId: number): ReportRow | undefined {
    const db = getDb();
    return db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as ReportRow | undefined;
  },

  listReportsByGroup(groupId: number, statusFilter?: string): ReportWithDetails[] {
    const db = getDb();
    const extraWhere = statusFilter && statusFilter !== 'ALL' ? 'AND rp.status = ?' : '';
    const args: unknown[] = statusFilter && statusFilter !== 'ALL' ? [groupId, statusFilter] : [groupId];
    return db
      .prepare(`
        SELECT
          rp.*,
          ru.username AS reporter_username,
          hu.username AS handled_by_username,
          COALESCE(p.content, c.content) AS target_content,
          COALESCE(p.author_id, c.author_id) AS target_author_id,
          COALESCE(pu.username, cu.username) AS target_author_username
        FROM reports rp
        INNER JOIN users ru ON ru.id = rp.reporter_id
        LEFT JOIN users hu ON hu.id = rp.handled_by
        LEFT JOIN posts p ON p.id = rp.post_id
        LEFT JOIN users pu ON pu.id = p.author_id
        LEFT JOIN comments c ON c.id = rp.comment_id
        LEFT JOIN users cu ON cu.id = c.author_id
        WHERE rp.group_id = ? ${extraWhere}
        ORDER BY
          CASE rp.status WHEN 'OPEN' THEN 1 ELSE 2 END,
          rp.created_at DESC
      `)
      .all(...args) as ReportWithDetails[];
  },

  createReport(params: {
    reporter_id: number;
    group_id: number;
    post_id: number | null;
    comment_id: number | null;
    reason: string;
    description: string;
  }): ReportRow {
    const db = getDb();
    const now = nowUtcIso();
    const info = db
      .prepare(`
        INSERT INTO reports (
          reporter_id, group_id, post_id, comment_id, reason, description, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?)
      `)
      .run(
        params.reporter_id,
        params.group_id,
        params.post_id,
        params.comment_id,
        params.reason,
        params.description,
        now
      );
    return this.findReportById(Number(info.lastInsertRowid))!;
  },

  handleReport(
    reportId: number,
    status: 'RESOLVED' | 'DISMISSED',
    resolution: string,
    handledBy: number
  ): ReportRow {
    const db = getDb();
    db.prepare(`
      UPDATE reports
      SET status = ?, resolution = ?, handled_by = ?, handled_at = ?
      WHERE id = ?
    `).run(status, resolution, handledBy, nowUtcIso(), reportId);
    return this.findReportById(reportId)!;
  },

  // === DASHBOARD STATS & VIEW v_group_activity_stats ===

  getGroupActivityStats(groupId: number) {
    const db = getDb();
    return db
      .prepare('SELECT * FROM v_group_activity_stats WHERE group_id = ?')
      .get(groupId) as
      | {
          group_id: number;
          group_name: string;
          active_member_count: number;
          published_post_count: number;
          published_comment_count: number;
          reaction_count: number;
          open_report_count: number;
          last_activity_at: string | null;
        }
      | undefined;
  },

  getApprovalStats(groupId: number) {
    const db = getDb();
    const row = db
      .prepare(`
        SELECT
          COUNT(*) AS total_requests,
          SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending_count,
          SUM(CASE WHEN status = 'APPROVED' AND decision_type = 'AUTO' THEN 1 ELSE 0 END) AS auto_approved_count,
          SUM(CASE WHEN status = 'APPROVED' AND decision_type = 'MANUAL' THEN 1 ELSE 0 END) AS manual_approved_count,
          SUM(CASE WHEN status = 'REJECTED' AND decision_type = 'MANUAL' THEN 1 ELSE 0 END) AS manual_rejected_count
        FROM join_requests
        WHERE group_id = ?
      `)
      .get(groupId) as {
      total_requests: number;
      pending_count: number | null;
      auto_approved_count: number | null;
      manual_approved_count: number | null;
      manual_rejected_count: number | null;
    };

    const autoApproved = row.auto_approved_count ?? 0;
    const manualApproved = row.manual_approved_count ?? 0;
    const totalApproved = autoApproved + manualApproved;
    const autoRate = totalApproved > 0 ? Math.round((autoApproved / totalApproved) * 100) : 0;

    return {
      total_requests: row.total_requests ?? 0,
      pending_count: row.pending_count ?? 0,
      auto_approved_count: autoApproved,
      manual_approved_count: manualApproved,
      manual_rejected_count: row.manual_rejected_count ?? 0,
      auto_approval_rate_percent: autoRate,
    };
  },

  getDailyActivity(groupId: number) {
    const db = getDb();
    return db
      .prepare(`
        SELECT
          day,
          SUM(posts) AS posts,
          SUM(comments) AS comments,
          SUM(reactions) AS reactions,
          SUM(reports) AS reports,
          SUM(audit_events) AS audit_events
        FROM (
          SELECT substr(created_at, 1, 10) AS day, 1 AS posts, 0 AS comments, 0 AS reactions, 0 AS reports, 0 AS audit_events
          FROM posts WHERE group_id = ?
          UNION ALL
          SELECT substr(c.created_at, 1, 10) AS day, 0, 1, 0, 0, 0
          FROM comments c INNER JOIN posts p ON p.id = c.post_id WHERE p.group_id = ?
          UNION ALL
          SELECT substr(r.created_at, 1, 10) AS day, 0, 0, 1, 0, 0
          FROM reactions r INNER JOIN posts p ON p.id = r.post_id WHERE p.group_id = ?
          UNION ALL
          SELECT substr(created_at, 1, 10) AS day, 0, 0, 0, 1, 0
          FROM reports WHERE group_id = ?
          UNION ALL
          SELECT substr(created_at, 1, 10) AS day, 0, 0, 0, 0, 1
          FROM audit_logs WHERE group_id = ?
        )
        GROUP BY day
        ORDER BY day DESC
        LIMIT 14
      `)
      .all(groupId, groupId, groupId, groupId, groupId) as Array<{
      day: string;
      posts: number;
      comments: number;
      reactions: number;
      reports: number;
      audit_events: number;
    }>;
  },
};
