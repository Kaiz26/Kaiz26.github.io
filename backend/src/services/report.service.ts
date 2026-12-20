import { DbInstance, writeAuditLog } from '../db/database';
import { getActiveMembership } from '../middleware/group-role.middleware';
import { AppError, nowIsoUtc, parsePagination, parsePositiveInt } from '../utils/app-error';

export interface ReportRow {
  id: number;
  reporter_id: number;
  group_id: number;
  post_id: number | null;
  comment_id: number | null;
  reason: string;
  description: string;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  resolution: string | null;
  handled_by: number | null;
  handled_at: string | null;
  created_at: string;
}

export interface CreateReportInput {
  group_id?: unknown;
  post_id?: unknown;
  comment_id?: unknown;
  reason?: unknown;
  description?: unknown;
}

export function createReport(db: DbInstance, reporterId: number, input: CreateReportInput) {
  const hasPostId =
    input.post_id !== undefined && input.post_id !== null && input.post_id !== '';
  const hasCommentId =
    input.comment_id !== undefined && input.comment_id !== null && input.comment_id !== '';

  if (hasPostId === hasCommentId) {
    throw new AppError(
      422,
      'UNPROCESSABLE_ENTITY',
      'Báo cáo phải trỏ đến đúng một đối tượng: chỉ định post_id HOẶC comment_id (không cả hai)'
    );
  }

  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Lý do báo cáo (reason) không được để trống');
  }

  const description = typeof input.description === 'string' ? input.description.trim() : '';

  const providedGroupId =
    input.group_id !== undefined && input.group_id !== null && input.group_id !== ''
      ? parsePositiveInt(input.group_id, 'group_id')
      : null;

  let postId: number | null = null;
  let commentId: number | null = null;
  let targetGroupId: number;

  if (hasPostId) {
    postId = parsePositiveInt(input.post_id, 'post_id');
    const post = db
      .prepare('SELECT id, group_id, status FROM posts WHERE id = ?')
      .get(postId) as { id: number; group_id: number; status: string } | undefined;

    if (!post) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết cần báo cáo');
    }
    if (post.status === 'REMOVED') {
      throw new AppError(409, 'CONFLICT', 'Bài viết này đã bị gỡ bỏ, không thể tiếp tục báo cáo');
    }
    targetGroupId = post.group_id;
  } else {
    commentId = parsePositiveInt(input.comment_id, 'comment_id');
    const comment = db
      .prepare(`
        SELECT c.id, c.status, p.group_id
        FROM comments c
        INNER JOIN posts p ON p.id = c.post_id
        WHERE c.id = ?
      `)
      .get(commentId) as { id: number; status: string; group_id: number } | undefined;

    if (!comment) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bình luận cần báo cáo');
    }
    if (comment.status === 'REMOVED') {
      throw new AppError(409, 'CONFLICT', 'Bình luận này đã bị gỡ bỏ, không thể tiếp tục báo cáo');
    }
    targetGroupId = comment.group_id;
  }

  if (providedGroupId !== null && providedGroupId !== targetGroupId) {
    throw new AppError(
      422,
      'UNPROCESSABLE_ENTITY',
      'Đối tượng báo cáo không thuộc nhóm (group_id) đã chỉ định'
    );
  }

  const membership = getActiveMembership(db, targetGroupId, reporterId);
  if (!membership) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Chỉ thành viên đang hoạt động của nhóm mới có thể gửi báo cáo vi phạm'
    );
  }

  // Chặn cùng 1 người dùng gửi trùng báo cáo đang OPEN cho cùng 1 bài viết / bình luận
  const existingOpenReport =
    postId !== null
      ? (db
          .prepare(`
            SELECT id FROM reports
            WHERE reporter_id = ? AND post_id = ? AND status = 'OPEN'
          `)
          .get(reporterId, postId) as { id: number } | undefined)
      : (db
          .prepare(`
            SELECT id FROM reports
            WHERE reporter_id = ? AND comment_id = ? AND status = 'OPEN'
          `)
          .get(reporterId, commentId) as { id: number } | undefined);

  if (existingOpenReport) {
    throw new AppError(
      409,
      'CONFLICT',
      'Bạn đã gửi báo cáo đang chờ xử lý cho nội dung này rồi'
    );
  }

  const now = nowIsoUtc();

  const insert = db
    .prepare(`
      INSERT INTO reports (
        reporter_id,
        group_id,
        post_id,
        comment_id,
        reason,
        description,
        status,
        resolution,
        handled_by,
        handled_at,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 'OPEN', NULL, NULL, NULL, ?)
    `)
    .run(reporterId, targetGroupId, postId, commentId, reason, description, now);

  return db
    .prepare('SELECT * FROM reports WHERE id = ?')
    .get(Number(insert.lastInsertRowid)) as ReportRow;
}

interface ReportListRow extends ReportRow {
  reporter_username: string;
  reporter_full_name: string;
  handler_username: string | null;
  handler_full_name: string | null;
  post_content: string | null;
  post_status: string | null;
  post_author_id: number | null;
  comment_content: string | null;
  comment_status: string | null;
  comment_author_id: number | null;
}

export function listGroupReports(
  db: DbInstance,
  groupId: number,
  query: { status?: unknown; page?: unknown; limit?: unknown }
) {
  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 100);

  const statusFilter =
    typeof query.status === 'string' && query.status.trim() !== ''
      ? query.status.trim().toUpperCase()
      : 'ALL';

  if (!['ALL', 'OPEN', 'RESOLVED', 'DISMISSED'].includes(statusFilter)) {
    throw new AppError(400, 'BAD_REQUEST', 'status phải là OPEN, RESOLVED, DISMISSED hoặc ALL');
  }

  const whereStatus = statusFilter === 'ALL' ? '' : 'AND r.status = ?';
  const params = statusFilter === 'ALL' ? [groupId] : [groupId, statusFilter];

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM reports r WHERE r.group_id = ? ${whereStatus}`)
    .get(...params) as { total: number };

  const rows = db
    .prepare(`
      SELECT
        r.*,
        rep.username AS reporter_username,
        rep.full_name AS reporter_full_name,
        h.username AS handler_username,
        h.full_name AS handler_full_name,
        p.content AS post_content,
        p.status AS post_status,
        p.author_id AS post_author_id,
        c.content AS comment_content,
        c.status AS comment_status,
        c.author_id AS comment_author_id
      FROM reports r
      INNER JOIN users rep ON rep.id = r.reporter_id
      LEFT JOIN users h ON h.id = r.handled_by
      LEFT JOIN posts p ON p.id = r.post_id
      LEFT JOIN comments c ON c.id = r.comment_id
      WHERE r.group_id = ? ${whereStatus}
      ORDER BY
        CASE r.status WHEN 'OPEN' THEN 1 ELSE 2 END,
        r.created_at DESC,
        r.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as ReportListRow[];

  return {
    items: rows.map((row) => ({
      id: row.id,
      reporter_id: row.reporter_id,
      group_id: row.group_id,
      post_id: row.post_id,
      comment_id: row.comment_id,
      target_type: row.post_id !== null ? 'POST' : 'COMMENT',
      reason: row.reason,
      description: row.description,
      status: row.status,
      resolution: row.resolution,
      handled_by: row.handled_by,
      handled_at: row.handled_at,
      created_at: row.created_at,
      reporter: {
        id: row.reporter_id,
        username: row.reporter_username,
        full_name: row.reporter_full_name,
      },
      handler:
        row.handled_by !== null
          ? {
              id: row.handled_by,
              username: row.handler_username,
              full_name: row.handler_full_name,
            }
          : null,
      target_preview:
        row.post_id !== null
          ? {
              id: row.post_id,
              author_id: row.post_author_id,
              status: row.post_status,
              content: row.post_content,
            }
          : {
              id: row.comment_id,
              author_id: row.comment_author_id,
              status: row.comment_status,
              content: row.comment_content,
            },
    })),
    pagination: {
      page,
      limit,
      total: totalRow.total,
      total_pages: Math.ceil(totalRow.total / limit),
    },
  };
}

export interface ResolveReportInput {
  resolution?: unknown;
  remove_content?: unknown;
  increment_violation?: unknown;
}

export function resolveReport(
  db: DbInstance,
  reportId: number,
  handlerId: number,
  input: ResolveReportInput
) {
  const resolution = typeof input.resolution === 'string' ? input.resolution.trim() : '';
  if (resolution.length === 0) {
    throw new AppError(
      422,
      'UNPROCESSABLE_ENTITY',
      'Vui lòng nhập kết quả xử lý báo cáo (resolution)'
    );
  }

  let removeContent = true;
  if (input.remove_content !== undefined) {
    if (typeof input.remove_content !== 'boolean') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'remove_content phải là kiểu boolean');
    }
    removeContent = input.remove_content;
  }

  let incrementViolation = true;
  if (input.increment_violation !== undefined) {
    if (typeof input.increment_violation !== 'boolean') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'increment_violation phải là kiểu boolean');
    }
    incrementViolation = input.increment_violation;
  }

  const now = nowIsoUtc();

  const resolveTx = db.transaction(() => {
    const report = db
      .prepare('SELECT * FROM reports WHERE id = ?')
      .get(reportId) as ReportRow | undefined;

    if (!report) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo');
    }

    // Chặn xử lý lại report đã đóng -> đảm bảo chỉ tăng violation_count tối đa 1 lần
    if (report.status !== 'OPEN') {
      throw new AppError(
        409,
        'CONFLICT',
        `Báo cáo đã ở trạng thái ${report.status}, không thể xử lý lại`
      );
    }

    let targetAuthorId: number | null = null;
    let contentRemoved = false;
    let targetType: 'POST' | 'COMMENT';
    let targetId: number;

    if (report.post_id !== null) {
      targetType = 'POST';
      targetId = report.post_id;
      const post = db
        .prepare('SELECT id, author_id, status FROM posts WHERE id = ?')
        .get(report.post_id) as { id: number; author_id: number; status: string } | undefined;

      if (post) {
        targetAuthorId = post.author_id;
        if (removeContent && post.status !== 'REMOVED') {
          db.prepare(`
            UPDATE posts
            SET status = 'REMOVED',
                updated_at = ?
            WHERE id = ?
          `).run(now, post.id);
          contentRemoved = true;
        }
      }
    } else {
      targetType = 'COMMENT';
      targetId = report.comment_id!;
      const comment = db
        .prepare('SELECT id, author_id, status FROM comments WHERE id = ?')
        .get(report.comment_id!) as { id: number; author_id: number; status: string } | undefined;

      if (comment) {
        targetAuthorId = comment.author_id;
        if (removeContent && comment.status !== 'REMOVED') {
          db.prepare(`
            UPDATE comments
            SET status = 'REMOVED',
                updated_at = ?
            WHERE id = ?
          `).run(now, comment.id);
          contentRemoved = true;
        }
      }
    }

    // Đảm bảo mỗi bài viết / bình luận chỉ tăng violation_count tối đa 1 lần duy nhất
    const priorResolved =
      report.post_id !== null
        ? (db
            .prepare(`
              SELECT COUNT(*) AS count FROM reports
              WHERE id <> ? AND post_id = ? AND status = 'RESOLVED'
            `)
            .get(reportId, report.post_id) as { count: number })
        : (db
            .prepare(`
              SELECT COUNT(*) AS count FROM reports
              WHERE id <> ? AND comment_id = ? AND status = 'RESOLVED'
            `)
            .get(reportId, report.comment_id) as { count: number });

    const alreadyResolvedForTarget = priorResolved.count > 0;

    let violationIncremented = false;
    if (incrementViolation && targetAuthorId !== null && !alreadyResolvedForTarget) {
      db.prepare(`
        UPDATE users
        SET violation_count = violation_count + 1,
            updated_at = ?
        WHERE id = ?
      `).run(now, targetAuthorId);
      violationIncremented = true;
    }

    db.prepare(`
      UPDATE reports
      SET status = 'RESOLVED',
          resolution = ?,
          handled_by = ?,
          handled_at = ?
      WHERE id = ?
    `).run(resolution, handlerId, now, reportId);

    writeAuditLog(db, {
      actor_id: handlerId,
      group_id: report.group_id,
      action: 'REPORT_RESOLVED',
      target_type: 'REPORT',
      target_id: reportId,
      details: {
        reported_target_type: targetType,
        reported_target_id: targetId,
        target_author_id: targetAuthorId,
        content_removed: contentRemoved,
        violation_incremented: violationIncremented,
        skipped_duplicate_violation: alreadyResolvedForTarget,
        resolution,
      },
      created_at: now,
    });

    const updatedReport = db
      .prepare('SELECT * FROM reports WHERE id = ?')
      .get(reportId) as ReportRow;

    return {
      report: updatedReport,
      content_removed: contentRemoved,
      violation_incremented: violationIncremented,
    };
  });

  return resolveTx();
}

export function dismissReport(
  db: DbInstance,
  reportId: number,
  handlerId: number,
  resolutionRaw?: unknown
) {
  const resolution =
    typeof resolutionRaw === 'string' && resolutionRaw.trim().length > 0
      ? resolutionRaw.trim()
      : 'Không xác nhận vi phạm';

  const now = nowIsoUtc();

  const dismissTx = db.transaction(() => {
    const report = db
      .prepare('SELECT * FROM reports WHERE id = ?')
      .get(reportId) as ReportRow | undefined;

    if (!report) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo');
    }

    if (report.status !== 'OPEN') {
      throw new AppError(
        409,
        'CONFLICT',
        `Báo cáo đã ở trạng thái ${report.status}, không thể xử lý lại`
      );
    }

    db.prepare(`
      UPDATE reports
      SET status = 'DISMISSED',
          resolution = ?,
          handled_by = ?,
          handled_at = ?
      WHERE id = ?
    `).run(resolution, handlerId, now, reportId);

    writeAuditLog(db, {
      actor_id: handlerId,
      group_id: report.group_id,
      action: 'REPORT_DISMISSED',
      target_type: 'REPORT',
      target_id: reportId,
      details: {
        reported_target_type: report.post_id !== null ? 'POST' : 'COMMENT',
        reported_target_id: report.post_id ?? report.comment_id,
        violation_incremented: false,
        resolution,
      },
      created_at: now,
    });

    return db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as ReportRow;
  });

  return dismissTx();
}
