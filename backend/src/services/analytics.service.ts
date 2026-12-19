import { DbInstance } from '../db/database';
import { AppError, parsePagination, parsePositiveInt } from '../utils/app-error';
import { ReactionType } from './reaction.service';

interface GroupActivityStatsRow {
  group_id: number;
  group_name: string;
  active_member_count: number;
  published_post_count: number;
  published_comment_count: number;
  reaction_count: number;
  open_report_count: number;
  last_activity_at: string | null;
}

interface DailyCountRow {
  date: string;
  count: number;
}

export function getGroupAnalytics(db: DbInstance, groupId: number, daysRaw?: unknown) {
  const days =
    daysRaw === undefined || daysRaw === ''
      ? 30
      : Math.min(parsePositiveInt(daysRaw, 'days'), 365);

  const viewStats = db
    .prepare('SELECT * FROM v_group_activity_stats WHERE group_id = ?')
    .get(groupId) as GroupActivityStatsRow | undefined;

  if (!viewStats) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  // Các truy vấn gom nhóm độc lập từng bảng để tránh đếm trùng do JOIN nhiều bảng
  const postBreakdownRows = db
    .prepare(`
      SELECT status, COUNT(*) AS count
      FROM posts
      WHERE group_id = ?
      GROUP BY status
    `)
    .all(groupId) as Array<{ status: string; count: number }>;

  const postsByStatus = {
    PUBLISHED: 0,
    PENDING: 0,
    REJECTED: 0,
    REMOVED: 0,
  };
  let totalPosts = 0;
  for (const r of postBreakdownRows) {
    if (r.status in postsByStatus) {
      postsByStatus[r.status as keyof typeof postsByStatus] = r.count;
    }
    totalPosts += r.count;
  }

  const totalCommentsRow = db
    .prepare(`
      SELECT COUNT(*) AS count
      FROM comments c
      INNER JOIN posts p ON p.id = c.post_id
      WHERE p.group_id = ?
    `)
    .get(groupId) as { count: number };

  const reactionRows = db
    .prepare(`
      SELECT r.reaction_type, COUNT(*) AS count
      FROM reactions r
      INNER JOIN posts p ON p.id = r.post_id
      WHERE p.group_id = ?
      GROUP BY r.reaction_type
    `)
    .all(groupId) as Array<{ reaction_type: ReactionType; count: number }>;

  const reactionsBreakdown: Record<ReactionType, number> = {
    LIKE: 0,
    LOVE: 0,
    HAHA: 0,
    SAD: 0,
    ANGRY: 0,
  };
  for (const r of reactionRows) {
    reactionsBreakdown[r.reaction_type] = r.count;
  }

  const reportRows = db
    .prepare(`
      SELECT status, COUNT(*) AS count
      FROM reports
      WHERE group_id = ?
      GROUP BY status
    `)
    .all(groupId) as Array<{ status: string; count: number }>;

  const reportCounts = {
    open: 0,
    resolved: 0,
    dismissed: 0,
    handled: 0,
    total: 0,
  };
  for (const r of reportRows) {
    if (r.status === 'OPEN') reportCounts.open = r.count;
    if (r.status === 'RESOLVED') reportCounts.resolved = r.count;
    if (r.status === 'DISMISSED') reportCounts.dismissed = r.count;
    reportCounts.total += r.count;
  }
  reportCounts.handled = reportCounts.resolved + reportCounts.dismissed;

  const joinApprovalRow = db
    .prepare(`
      SELECT
        SUM(CASE WHEN status = 'APPROVED' AND decision_type = 'AUTO' THEN 1 ELSE 0 END) AS auto_approved,
        SUM(CASE WHEN status = 'APPROVED' AND decision_type = 'MANUAL' THEN 1 ELSE 0 END) AS manual_approved,
        SUM(CASE WHEN status = 'REJECTED' AND decision_type = 'MANUAL' THEN 1 ELSE 0 END) AS manual_rejected,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending
      FROM join_requests
      WHERE group_id = ?
    `)
    .get(groupId) as {
    auto_approved: number | null;
    manual_approved: number | null;
    manual_rejected: number | null;
    pending: number | null;
  };

  const autoApproved = joinApprovalRow.auto_approved ?? 0;
  const manualApproved = joinApprovalRow.manual_approved ?? 0;
  const manualRejected = joinApprovalRow.manual_rejected ?? 0;
  const pendingRequests = joinApprovalRow.pending ?? 0;
  const totalApproved = autoApproved + manualApproved;

  const autoApprovalRate =
    totalApproved > 0 ? Number(((autoApproved / totalApproved) * 100).toFixed(2)) : 0;
  const manualApprovalRate =
    totalApproved > 0 ? Number(((manualApproved / totalApproved) * 100).toFixed(2)) : 0;

  const windowModifier = `-${days} days`;

  const newMembersByDay = db
    .prepare(`
      SELECT substr(joined_at, 1, 10) AS date, COUNT(*) AS count
      FROM group_members
      WHERE group_id = ?
        AND joined_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?)
      GROUP BY substr(joined_at, 1, 10)
      ORDER BY date ASC
    `)
    .all(groupId, windowModifier) as DailyCountRow[];

  const postsByDay = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS count
      FROM posts
      WHERE group_id = ?
        AND created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?)
      GROUP BY substr(created_at, 1, 10)
      ORDER BY date ASC
    `)
    .all(groupId, windowModifier) as DailyCountRow[];

  const commentsByDay = db
    .prepare(`
      SELECT substr(c.created_at, 1, 10) AS date, COUNT(*) AS count
      FROM comments c
      INNER JOIN posts p ON p.id = c.post_id
      WHERE p.group_id = ?
        AND c.created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?)
      GROUP BY substr(c.created_at, 1, 10)
      ORDER BY date ASC
    `)
    .all(groupId, windowModifier) as DailyCountRow[];

  const reactionsByDay = db
    .prepare(`
      SELECT substr(r.created_at, 1, 10) AS date, COUNT(*) AS count
      FROM reactions r
      INNER JOIN posts p ON p.id = r.post_id
      WHERE p.group_id = ?
        AND r.created_at >= strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?)
      GROUP BY substr(r.created_at, 1, 10)
      ORDER BY date ASC
    `)
    .all(groupId, windowModifier) as DailyCountRow[];

  return {
    group_id: viewStats.group_id,
    group_name: viewStats.group_name,
    range_days: days,
    summary: {
      active_member_count: viewStats.active_member_count,
      total_posts: totalPosts,
      published_post_count: viewStats.published_post_count,
      pending_post_count: postsByStatus.PENDING,
      total_comments: totalCommentsRow.count,
      published_comment_count: viewStats.published_comment_count,
      total_reactions: viewStats.reaction_count,
      open_report_count: viewStats.open_report_count,
      handled_report_count: reportCounts.handled,
      last_activity_at: viewStats.last_activity_at,
    },
    posts_breakdown: postsByStatus,
    reactions_breakdown: reactionsBreakdown,
    reports_summary: reportCounts,
    join_approvals: {
      auto_approved: autoApproved,
      manual_approved: manualApproved,
      manual_rejected: manualRejected,
      pending: pendingRequests,
      total_approved: totalApproved,
      auto_approval_rate: autoApprovalRate,
      manual_approval_rate: manualApprovalRate,
    },
    daily: {
      new_members: newMembersByDay,
      posts: postsByDay,
      comments: commentsByDay,
      reactions: reactionsByDay,
    },
  };
}

interface AuditLogListRow {
  id: number;
  actor_id: number | null;
  group_id: number | null;
  action: string;
  target_type: string;
  target_id: number | null;
  details_json: string;
  created_at: string;
  actor_username: string | null;
  actor_full_name: string | null;
}

export function listGroupAuditLogs(
  db: DbInstance,
  groupId: number,
  query: { action?: unknown; page?: unknown; limit?: unknown }
) {
  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 100);
  const actionFilter =
    typeof query.action === 'string' && query.action.trim() !== ''
      ? query.action.trim().toUpperCase()
      : null;

  const whereAction = actionFilter ? 'AND al.action = ?' : '';
  const params = actionFilter ? [groupId, actionFilter] : [groupId];

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM audit_logs al WHERE al.group_id = ? ${whereAction}`)
    .get(...params) as { total: number };

  const rows = db
    .prepare(`
      SELECT
        al.*,
        u.username AS actor_username,
        u.full_name AS actor_full_name
      FROM audit_logs al
      LEFT JOIN users u ON u.id = al.actor_id
      WHERE al.group_id = ? ${whereAction}
      ORDER BY al.created_at DESC, al.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as AuditLogListRow[];

  return {
    items: rows.map((row) => {
      let details: unknown = {};
      try {
        details = JSON.parse(row.details_json);
      } catch {
        details = {};
      }

      return {
        id: row.id,
        actor_id: row.actor_id,
        group_id: row.group_id,
        action: row.action,
        target_type: row.target_type,
        target_id: row.target_id,
        details_json: row.details_json,
        details,
        created_at: row.created_at,
        actor:
          row.actor_id !== null
            ? {
                id: row.actor_id,
                username: row.actor_username,
                full_name: row.actor_full_name,
              }
            : null,
      };
    }),
    pagination: {
      page,
      limit,
      total: totalRow.total,
      total_pages: Math.ceil(totalRow.total / limit),
    },
  };
}
