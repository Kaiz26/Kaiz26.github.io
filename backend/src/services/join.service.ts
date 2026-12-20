import { DbInstance, writeAuditLog } from '../db/database';
import { AppError, nowIsoUtc, parsePagination, toBool } from '../utils/app-error';
import { MembershipRow } from './group.service';

export interface AutoApproveRuleRow {
  id: number;
  group_id: number;
  is_enabled: number;
  min_account_age_days: number | null;
  max_violations: number | null;
  required_keyword: string | null;
  updated_at: string;
  updated_by: number | null;
}

export interface JoinRequestRow {
  id: number;
  group_id: number;
  user_id: number;
  answer_text: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decision_type: 'AUTO' | 'MANUAL' | null;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
}

function formatRule(row: AutoApproveRuleRow | undefined, groupId: number) {
  if (!row) {
    return {
      id: null,
      group_id: groupId,
      is_enabled: false,
      min_account_age_days: null,
      max_violations: null,
      required_keyword: null,
      updated_at: null,
      updated_by: null,
    };
  }

  return {
    id: row.id,
    group_id: row.group_id,
    is_enabled: toBool(row.is_enabled),
    min_account_age_days: row.min_account_age_days,
    max_violations: row.max_violations,
    required_keyword: row.required_keyword,
    updated_at: row.updated_at,
    updated_by: row.updated_by,
  };
}

export function getAutoApproveRules(db: DbInstance, groupId: number) {
  const group = db
    .prepare('SELECT id FROM groups WHERE id = ?')
    .get(groupId) as { id: number } | undefined;

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  const rule = db
    .prepare('SELECT * FROM auto_approve_rules WHERE group_id = ?')
    .get(groupId) as AutoApproveRuleRow | undefined;

  return formatRule(rule, groupId);
}

export interface UpdateAutoApproveRulesInput {
  is_enabled?: unknown;
  min_account_age_days?: unknown;
  max_violations?: unknown;
  required_keyword?: unknown;
}

function parseOptionalNonNegativeInt(value: unknown, fieldName: string): number | null {
  if (value === null || value === '') {
    return null;
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return value;
  }
  throw new AppError(
    422,
    'UNPROCESSABLE_ENTITY',
    `${fieldName} phải là số nguyên không âm hoặc null`
  );
}

export function updateAutoApproveRules(
  db: DbInstance,
  groupId: number,
  actorId: number,
  input: UpdateAutoApproveRulesInput
) {
  const group = db
    .prepare('SELECT id, status FROM groups WHERE id = ?')
    .get(groupId) as { id: number; status: 'ACTIVE' | 'ARCHIVED' } | undefined;

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  if (group.status === 'ARCHIVED') {
    throw new AppError(409, 'CONFLICT', 'Không thể cập nhật luật cho nhóm đã ARCHIVED');
  }

  const existing = db
    .prepare('SELECT * FROM auto_approve_rules WHERE group_id = ?')
    .get(groupId) as AutoApproveRuleRow | undefined;

  let isEnabled = existing ? existing.is_enabled : 0;
  if (input.is_enabled !== undefined) {
    if (typeof input.is_enabled !== 'boolean') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'is_enabled phải là kiểu boolean');
    }
    isEnabled = input.is_enabled ? 1 : 0;
  }

  let minAccountAgeDays = existing ? existing.min_account_age_days : null;
  if (input.min_account_age_days !== undefined) {
    minAccountAgeDays = parseOptionalNonNegativeInt(
      input.min_account_age_days,
      'min_account_age_days'
    );
  }

  let maxViolations = existing ? existing.max_violations : null;
  if (input.max_violations !== undefined) {
    maxViolations = parseOptionalNonNegativeInt(input.max_violations, 'max_violations');
  }

  let requiredKeyword = existing ? existing.required_keyword : null;
  if (input.required_keyword !== undefined) {
    if (input.required_keyword === null) {
      requiredKeyword = null;
    } else if (typeof input.required_keyword === 'string') {
      const trimmed = input.required_keyword.trim();
      requiredKeyword = trimmed.length === 0 ? null : trimmed;
    } else {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'required_keyword phải là chuỗi hoặc null');
    }
  }

  const now = nowIsoUtc();

  const updateTx = db.transaction(() => {
    db.prepare(`
      INSERT INTO auto_approve_rules (
        group_id,
        is_enabled,
        min_account_age_days,
        max_violations,
        required_keyword,
        updated_at,
        updated_by
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(group_id) DO UPDATE SET
        is_enabled = excluded.is_enabled,
        min_account_age_days = excluded.min_account_age_days,
        max_violations = excluded.max_violations,
        required_keyword = excluded.required_keyword,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by
    `).run(groupId, isEnabled, minAccountAgeDays, maxViolations, requiredKeyword, now, actorId);

    const saved = db
      .prepare('SELECT * FROM auto_approve_rules WHERE group_id = ?')
      .get(groupId) as AutoApproveRuleRow;

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: groupId,
      action: 'AUTO_APPROVE_RULES_UPDATED',
      target_type: 'AUTO_APPROVE_RULE',
      target_id: saved.id,
      details: {
        is_enabled: isEnabled === 1,
        min_account_age_days: minAccountAgeDays,
        max_violations: maxViolations,
        required_keyword: requiredKeyword,
      },
      created_at: now,
    });

    return saved;
  });

  const saved = updateTx();
  return formatRule(saved, groupId);
}

function upsertActiveMembership(db: DbInstance, groupId: number, userId: number, now: string): MembershipRow {
  const existing = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, userId) as MembershipRow | undefined;

  if (existing) {
    db.prepare(`
      UPDATE group_members
      SET status = 'ACTIVE',
          role = 'MEMBER',
          joined_at = ?
      WHERE id = ?
    `).run(now, existing.id);

    return db
      .prepare('SELECT * FROM group_members WHERE id = ?')
      .get(existing.id) as MembershipRow;
  }

  const insert = db
    .prepare(`
      INSERT INTO group_members (group_id, user_id, role, status, joined_at)
      VALUES (?, ?, 'MEMBER', 'ACTIVE', ?)
    `)
    .run(groupId, userId, now);

  return db
    .prepare('SELECT * FROM group_members WHERE id = ?')
    .get(Number(insert.lastInsertRowid)) as MembershipRow;
}

export function requestJoinGroup(
  db: DbInstance,
  groupId: number,
  userId: number,
  answerTextRaw: unknown
) {
  const answerText = typeof answerTextRaw === 'string' ? answerTextRaw.trim() : '';

  const group = db
    .prepare('SELECT id, status FROM groups WHERE id = ?')
    .get(groupId) as { id: number; status: 'ACTIVE' | 'ARCHIVED' } | undefined;

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  if (group.status !== 'ACTIVE') {
    throw new AppError(409, 'CONFLICT', 'Nhóm đã lưu trữ và không tiếp nhận thành viên mới');
  }

  const existingMember = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, userId) as MembershipRow | undefined;

  if (existingMember?.status === 'ACTIVE') {
    throw new AppError(409, 'CONFLICT', 'Bạn đã là thành viên đang hoạt động của nhóm này');
  }

  if (existingMember?.status === 'BANNED') {
    throw new AppError(403, 'FORBIDDEN', 'Bạn đã bị cấm khỏi nhóm này và không thể gửi yêu cầu tham gia');
  }

  const existingPending = db
    .prepare(`
      SELECT id FROM join_requests
      WHERE group_id = ? AND user_id = ? AND status = 'PENDING'
    `)
    .get(groupId, userId) as { id: number } | undefined;

  if (existingPending) {
    throw new AppError(
      409,
      'CONFLICT',
      'Bạn đã có một yêu cầu tham gia đang chờ duyệt trong nhóm này'
    );
  }

  const user = db
    .prepare('SELECT id, created_at, violation_count FROM users WHERE id = ?')
    .get(userId) as { id: number; created_at: string; violation_count: number } | undefined;

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không tồn tại');
  }

  const rule = db
    .prepare('SELECT * FROM auto_approve_rules WHERE group_id = ?')
    .get(groupId) as AutoApproveRuleRow | undefined;

  const nowDate = new Date();
  const now = nowIsoUtc();
  const createdMs = Date.parse(user.created_at);
  const accountAgeDays = Number.isNaN(createdMs)
    ? 0
    : (nowDate.getTime() - createdMs) / 86_400_000;

  const ruleEnabled = Boolean(rule && rule.is_enabled === 1);
  const failedReasons: string[] = [];
  const ageDaysRounded = Math.floor(accountAgeDays);

  if (ruleEnabled && rule) {
    if (rule.min_account_age_days !== null && accountAgeDays < rule.min_account_age_days) {
      failedReasons.push(
        `Tuổi tài khoản (${ageDaysRounded} ngày) chưa đạt tối thiểu ${rule.min_account_age_days} ngày`
      );
    }
    if (rule.max_violations !== null && user.violation_count > rule.max_violations) {
      failedReasons.push(
        `Số lần vi phạm (${user.violation_count}) vượt quá mức tối đa cho phép (${rule.max_violations})`
      );
    }
    const keywordTrimmed = rule.required_keyword ? rule.required_keyword.trim() : '';
    if (
      keywordTrimmed.length > 0 &&
      !answerText.toLowerCase().includes(keywordTrimmed.toLowerCase())
    ) {
      failedReasons.push(`Câu trả lời chưa chứa từ khóa bắt buộc "${keywordTrimmed}"`);
    }
  }

  const shouldAutoApprove = ruleEnabled && failedReasons.length === 0;
  const evaluation = {
    rule_enabled: ruleEnabled,
    passed: shouldAutoApprove,
    failed_reasons: failedReasons,
    account_age_days: ageDaysRounded,
  };

  const joinTx = db.transaction(() => {
    if (shouldAutoApprove) {
      const reqInsert = db
        .prepare(`
          INSERT INTO join_requests (
            group_id,
            user_id,
            answer_text,
            status,
            decision_type,
            reviewed_by,
            reviewed_at,
            created_at
          )
          VALUES (?, ?, ?, 'APPROVED', 'AUTO', NULL, ?, ?)
        `)
        .run(groupId, userId, answerText, now, now);

      const requestId = Number(reqInsert.lastInsertRowid);
      const membership = upsertActiveMembership(db, groupId, userId, now);

      writeAuditLog(db, {
        actor_id: null,
        group_id: groupId,
        action: 'AUTO_APPROVE_MEMBER',
        target_type: 'JOIN_REQUEST',
        target_id: requestId,
        details: {
          user_id: userId,
          decision_type: 'AUTO',
          account_age_days: ageDaysRounded,
          violation_count: user.violation_count,
        },
        created_at: now,
      });

      const joinRequest = db
        .prepare('SELECT * FROM join_requests WHERE id = ?')
        .get(requestId) as JoinRequestRow;

      return { join_request: joinRequest, membership, evaluation };
    }

    const reqInsert = db
      .prepare(`
        INSERT INTO join_requests (
          group_id,
          user_id,
          answer_text,
          status,
          decision_type,
          reviewed_by,
          reviewed_at,
          created_at
        )
        VALUES (?, ?, ?, 'PENDING', NULL, NULL, NULL, ?)
      `)
      .run(groupId, userId, answerText, now);

    const requestId = Number(reqInsert.lastInsertRowid);
    const joinRequest = db
      .prepare('SELECT * FROM join_requests WHERE id = ?')
      .get(requestId) as JoinRequestRow;

    return { join_request: joinRequest, membership: null, evaluation };
  });

  return joinTx();
}

interface JoinRequestWithUserRow extends JoinRequestRow {
  username: string;
  full_name: string;
  avatar_url: string | null;
  user_created_at: string;
  violation_count: number;
}

export function listJoinRequests(
  db: DbInstance,
  groupId: number,
  query: { status?: unknown; page?: unknown; limit?: unknown }
) {
  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 100);

  const statusFilter =
    typeof query.status === 'string' && query.status.trim() !== ''
      ? query.status.trim().toUpperCase()
      : 'ALL';

  if (!['ALL', 'PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter)) {
    throw new AppError(400, 'BAD_REQUEST', 'status phải là PENDING, APPROVED, REJECTED hoặc ALL');
  }

  const whereStatus = statusFilter === 'ALL' ? '' : 'AND jr.status = ?';
  const countParams = statusFilter === 'ALL' ? [groupId] : [groupId, statusFilter];

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM join_requests jr WHERE jr.group_id = ? ${whereStatus}`)
    .get(...countParams) as { total: number };

  const rows = db
    .prepare(`
      SELECT
        jr.*,
        u.username,
        u.full_name,
        u.avatar_url,
        u.created_at AS user_created_at,
        u.violation_count
      FROM join_requests jr
      INNER JOIN users u ON u.id = jr.user_id
      WHERE jr.group_id = ? ${whereStatus}
      ORDER BY
        CASE jr.status WHEN 'PENDING' THEN 1 ELSE 2 END,
        jr.created_at DESC,
        jr.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(...countParams, limit, offset) as JoinRequestWithUserRow[];

  return {
    items: rows.map((row) => ({
      id: row.id,
      group_id: row.group_id,
      user_id: row.user_id,
      answer_text: row.answer_text,
      status: row.status,
      decision_type: row.decision_type,
      reviewed_by: row.reviewed_by,
      reviewed_at: row.reviewed_at,
      created_at: row.created_at,
      user: {
        id: row.user_id,
        username: row.username,
        full_name: row.full_name,
        avatar_url: row.avatar_url,
        created_at: row.user_created_at,
        violation_count: row.violation_count,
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

export function approveJoinRequest(
  db: DbInstance,
  groupId: number,
  requestId: number,
  reviewerId: number
) {
  const request = db
    .prepare('SELECT * FROM join_requests WHERE id = ? AND group_id = ?')
    .get(requestId, groupId) as JoinRequestRow | undefined;

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy yêu cầu tham gia nhóm');
  }

  if (request.status !== 'PENDING') {
    throw new AppError(
      409,
      'CONFLICT',
      `Yêu cầu đã ở trạng thái ${request.status}, không thể xử lý lại`
    );
  }

  const existingMember = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, request.user_id) as MembershipRow | undefined;

  if (existingMember?.status === 'BANNED') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Người dùng hiện đang bị BANNED trong nhóm, cần unban trước khi duyệt'
    );
  }

  const now = nowIsoUtc();

  const approveTx = db.transaction(() => {
    db.prepare(`
      UPDATE join_requests
      SET status = 'APPROVED',
          decision_type = 'MANUAL',
          reviewed_by = ?,
          reviewed_at = ?
      WHERE id = ?
    `).run(reviewerId, now, requestId);

    const membership = upsertActiveMembership(db, groupId, request.user_id, now);

    writeAuditLog(db, {
      actor_id: reviewerId,
      group_id: groupId,
      action: 'JOIN_REQUEST_APPROVED',
      target_type: 'JOIN_REQUEST',
      target_id: requestId,
      details: {
        user_id: request.user_id,
        decision_type: 'MANUAL',
      },
      created_at: now,
    });

    const updatedRequest = db
      .prepare('SELECT * FROM join_requests WHERE id = ?')
      .get(requestId) as JoinRequestRow;

    return { join_request: updatedRequest, membership };
  });

  return approveTx();
}

export function rejectJoinRequest(
  db: DbInstance,
  groupId: number,
  requestId: number,
  reviewerId: number
) {
  const request = db
    .prepare('SELECT * FROM join_requests WHERE id = ? AND group_id = ?')
    .get(requestId, groupId) as JoinRequestRow | undefined;

  if (!request) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy yêu cầu tham gia nhóm');
  }

  if (request.status !== 'PENDING') {
    throw new AppError(
      409,
      'CONFLICT',
      `Yêu cầu đã ở trạng thái ${request.status}, không thể xử lý lại`
    );
  }

  const now = nowIsoUtc();

  const rejectTx = db.transaction(() => {
    db.prepare(`
      UPDATE join_requests
      SET status = 'REJECTED',
          decision_type = 'MANUAL',
          reviewed_by = ?,
          reviewed_at = ?
      WHERE id = ?
    `).run(reviewerId, now, requestId);

    writeAuditLog(db, {
      actor_id: reviewerId,
      group_id: groupId,
      action: 'JOIN_REQUEST_REJECTED',
      target_type: 'JOIN_REQUEST',
      target_id: requestId,
      details: {
        user_id: request.user_id,
        decision_type: 'MANUAL',
      },
      created_at: now,
    });

    return db
      .prepare('SELECT * FROM join_requests WHERE id = ?')
      .get(requestId) as JoinRequestRow;
  });

  return rejectTx();
}
