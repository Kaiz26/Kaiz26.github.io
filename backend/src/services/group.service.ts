import { DbInstance, writeAuditLog } from '../db/database';
import { GroupRole } from '../middleware/auth.middleware';
import { getActiveMembership, ROLE_RANK } from '../middleware/group-role.middleware';
import { AppError, nowIsoUtc, parsePagination, toBool } from '../utils/app-error';

export interface GroupRow {
  id: number;
  name: string;
  description: string;
  privacy: 'PUBLIC' | 'PRIVATE';
  require_post_approval: number;
  created_by: number;
  status: 'ACTIVE' | 'ARCHIVED';
  created_at: string;
  updated_at: string;
}

export interface MembershipRow {
  id: number;
  group_id: number;
  user_id: number;
  role: GroupRole;
  status: 'ACTIVE' | 'LEFT' | 'BANNED';
  joined_at: string;
  banned_at: string | null;
  banned_by: number | null;
  ban_reason: string | null;
}

interface GroupWithMetaRow extends GroupRow {
  active_member_count: number;
  my_role: GroupRole | null;
  my_status: 'ACTIVE' | 'LEFT' | 'BANNED' | null;
}

function formatGroup(row: GroupWithMetaRow) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    privacy: row.privacy,
    require_post_approval: toBool(row.require_post_approval),
    created_by: row.created_by,
    status: row.status,
    active_member_count: row.active_member_count,
    my_membership: row.my_status
      ? {
          role: row.my_role,
          status: row.my_status,
        }
      : null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export interface ListGroupsQuery {
  search?: unknown;
  privacy?: unknown;
  status?: unknown;
  page?: unknown;
  limit?: unknown;
}

export function listGroups(db: DbInstance, query: ListGroupsQuery, viewerUserId?: number) {
  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 100);
  const whereClauses: string[] = [];
  const params: unknown[] = [];

  const statusFilter =
    typeof query.status === 'string' && query.status.trim() !== ''
      ? query.status.trim().toUpperCase()
      : 'ACTIVE';

  if (statusFilter !== 'ALL') {
    if (statusFilter !== 'ACTIVE' && statusFilter !== 'ARCHIVED') {
      throw new AppError(400, 'BAD_REQUEST', 'status phải là ACTIVE, ARCHIVED hoặc ALL');
    }
    whereClauses.push('g.status = ?');
    params.push(statusFilter);
  }

  if (typeof query.privacy === 'string' && query.privacy.trim() !== '') {
    const privacy = query.privacy.trim().toUpperCase();
    if (privacy !== 'PUBLIC' && privacy !== 'PRIVATE') {
      throw new AppError(400, 'BAD_REQUEST', 'privacy phải là PUBLIC hoặc PRIVATE');
    }
    whereClauses.push('g.privacy = ?');
    params.push(privacy);
  }

  if (typeof query.search === 'string' && query.search.trim() !== '') {
    const keyword = `%${query.search.trim()}%`;
    whereClauses.push('(g.name LIKE ? OR g.description LIKE ?)');
    params.push(keyword, keyword);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM groups g ${whereSql}`)
    .get(...params) as { total: number };

  const viewerParam = viewerUserId ?? -1;
  const rows = db
    .prepare(`
      SELECT
        g.*,
        (
          SELECT COUNT(*)
          FROM group_members gm
          WHERE gm.group_id = g.id AND gm.status = 'ACTIVE'
        ) AS active_member_count,
        my_gm.role AS my_role,
        my_gm.status AS my_status
      FROM groups g
      LEFT JOIN group_members my_gm
        ON my_gm.group_id = g.id AND my_gm.user_id = ?
      ${whereSql}
      ORDER BY g.created_at DESC, g.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(viewerParam, ...params, limit, offset) as GroupWithMetaRow[];

  return {
    items: rows.map(formatGroup),
    pagination: {
      page,
      limit,
      total: totalRow.total,
      total_pages: Math.ceil(totalRow.total / limit),
    },
  };
}

export interface CreateGroupInput {
  name?: unknown;
  description?: unknown;
  privacy?: unknown;
  require_post_approval?: unknown;
}

export function createGroup(db: DbInstance, userId: number, input: CreateGroupInput) {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Tên nhóm không được để trống');
  }

  const description = typeof input.description === 'string' ? input.description.trim() : '';

  let privacy: 'PUBLIC' | 'PRIVATE' = 'PUBLIC';
  if (input.privacy !== undefined) {
    if (input.privacy !== 'PUBLIC' && input.privacy !== 'PRIVATE') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'privacy phải là PUBLIC hoặc PRIVATE');
    }
    privacy = input.privacy;
  }

  let requirePostApproval = 0;
  if (input.require_post_approval !== undefined) {
    if (typeof input.require_post_approval !== 'boolean') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'require_post_approval phải là boolean');
    }
    requirePostApproval = input.require_post_approval ? 1 : 0;
  }

  const now = nowIsoUtc();

  const createTx = db.transaction(() => {
    const groupInsert = db
      .prepare(`
        INSERT INTO groups (
          name,
          description,
          privacy,
          require_post_approval,
          created_by,
          status,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
      `)
      .run(name, description, privacy, requirePostApproval, userId, now, now);

    const groupId = Number(groupInsert.lastInsertRowid);

    db.prepare(`
      INSERT INTO group_members (
        group_id,
        user_id,
        role,
        status,
        joined_at
      )
      VALUES (?, ?, 'OWNER', 'ACTIVE', ?)
    `).run(groupId, userId, now);

    writeAuditLog(db, {
      actor_id: userId,
      group_id: groupId,
      action: 'GROUP_CREATED',
      target_type: 'GROUP',
      target_id: groupId,
      details: {
        name,
        privacy,
        require_post_approval: requirePostApproval === 1,
      },
      created_at: now,
    });

    return groupId;
  });

  const groupId = createTx();
  return getGroupById(db, groupId, userId);
}

export function getGroupById(db: DbInstance, groupId: number, viewerUserId?: number) {
  const viewerParam = viewerUserId ?? -1;
  const row = db
    .prepare(`
      SELECT
        g.*,
        (
          SELECT COUNT(*)
          FROM group_members gm
          WHERE gm.group_id = g.id AND gm.status = 'ACTIVE'
        ) AS active_member_count,
        my_gm.role AS my_role,
        my_gm.status AS my_status
      FROM groups g
      LEFT JOIN group_members my_gm
        ON my_gm.group_id = g.id AND my_gm.user_id = ?
      WHERE g.id = ?
    `)
    .get(viewerParam, groupId) as GroupWithMetaRow | undefined;

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  const isMember = row.my_status === 'ACTIVE';
  const canViewContent = row.privacy === 'PUBLIC' || isMember;

  return {
    ...formatGroup(row),
    can_view_content: canViewContent,
  };
}

export interface UpdateGroupInput {
  name?: unknown;
  description?: unknown;
  privacy?: unknown;
  require_post_approval?: unknown;
}

export function updateGroup(
  db: DbInstance,
  groupId: number,
  actorId: number,
  input: UpdateGroupInput
) {
  const existing = db
    .prepare('SELECT * FROM groups WHERE id = ?')
    .get(groupId) as GroupRow | undefined;

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  if (existing.status === 'ARCHIVED') {
    throw new AppError(409, 'CONFLICT', 'Không thể chỉnh sửa nhóm đã được lưu trữ (ARCHIVED)');
  }

  let name = existing.name;
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || input.name.trim().length === 0) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Tên nhóm không được để trống');
    }
    name = input.name.trim();
  }

  let description = existing.description;
  if (input.description !== undefined) {
    if (typeof input.description !== 'string') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'description phải là chuỗi ký tự');
    }
    description = input.description.trim();
  }

  let privacy = existing.privacy;
  if (input.privacy !== undefined) {
    if (input.privacy !== 'PUBLIC' && input.privacy !== 'PRIVATE') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'privacy phải là PUBLIC hoặc PRIVATE');
    }
    privacy = input.privacy;
  }

  let requirePostApproval = existing.require_post_approval;
  if (input.require_post_approval !== undefined) {
    if (typeof input.require_post_approval !== 'boolean') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'require_post_approval phải là boolean');
    }
    requirePostApproval = input.require_post_approval ? 1 : 0;
  }

  const now = nowIsoUtc();

  const updateTx = db.transaction(() => {
    db.prepare(`
      UPDATE groups
      SET name = ?,
          description = ?,
          privacy = ?,
          require_post_approval = ?,
          updated_at = ?
      WHERE id = ?
    `).run(name, description, privacy, requirePostApproval, now, groupId);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: groupId,
      action: 'GROUP_UPDATED',
      target_type: 'GROUP',
      target_id: groupId,
      details: {
        name,
        privacy,
        require_post_approval: requirePostApproval === 1,
      },
      created_at: now,
    });
  });

  updateTx();
  return getGroupById(db, groupId, actorId);
}

export function archiveGroup(db: DbInstance, groupId: number, actorId: number) {
  const existing = db
    .prepare('SELECT * FROM groups WHERE id = ?')
    .get(groupId) as GroupRow | undefined;

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  if (existing.status === 'ARCHIVED') {
    throw new AppError(409, 'CONFLICT', 'Nhóm đã ở trạng thái ARCHIVED');
  }

  const now = nowIsoUtc();

  const archiveTx = db.transaction(() => {
    db.prepare(`
      UPDATE groups
      SET status = 'ARCHIVED',
          updated_at = ?
      WHERE id = ?
    `).run(now, groupId);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: groupId,
      action: 'GROUP_ARCHIVED',
      target_type: 'GROUP',
      target_id: groupId,
      details: { previous_status: existing.status, new_status: 'ARCHIVED' },
      created_at: now,
    });
  });

  archiveTx();
  return getGroupById(db, groupId, actorId);
}

interface MemberListRow {
  id: number;
  group_id: number;
  user_id: number;
  role: GroupRole;
  status: 'ACTIVE' | 'LEFT' | 'BANNED';
  joined_at: string;
  banned_at: string | null;
  banned_by: number | null;
  ban_reason: string | null;
  username: string;
  full_name: string;
  email: string;
  birth_date: string | null;
  avatar_url: string | null;
  hide_email: number;
  hide_birth_date: number;
  violation_count: number;
}

export function listGroupMembers(
  db: DbInstance,
  groupId: number,
  viewerUserId?: number,
  statusRaw?: unknown
) {
  const group = db
    .prepare('SELECT id, privacy FROM groups WHERE id = ?')
    .get(groupId) as { id: number; privacy: 'PUBLIC' | 'PRIVATE' } | undefined;

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  const viewerMembership =
    viewerUserId !== undefined ? getActiveMembership(db, groupId, viewerUserId) : null;

  if (group.privacy === 'PRIVATE') {
    if (viewerUserId === undefined) {
      throw new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để xem thành viên nhóm riêng tư');
    }
    if (!viewerMembership) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Bạn cần là thành viên đang hoạt động để xem danh sách thành viên nhóm riêng tư'
      );
    }
  }

  const requestedStatus =
    typeof statusRaw === 'string' && statusRaw.trim() !== ''
      ? statusRaw.trim().toUpperCase()
      : 'ACTIVE';

  if (!['ACTIVE', 'LEFT', 'BANNED', 'ALL'].includes(requestedStatus)) {
    throw new AppError(400, 'BAD_REQUEST', 'status phải là ACTIVE, LEFT, BANNED hoặc ALL');
  }

  // Chỉ OWNER/ADMIN/MODERATOR mới được xem lịch sử thành viên LEFT/BANNED/ALL
  if (requestedStatus !== 'ACTIVE') {
    if (!viewerMembership || ROLE_RANK[viewerMembership.role] < ROLE_RANK.MODERATOR) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Chỉ quản trị viên hoặc kiểm duyệt viên mới được xem lịch sử thành viên không còn hoạt động'
      );
    }
  }

  const whereStatus = requestedStatus === 'ALL' ? '' : 'AND gm.status = ?';
  const params = requestedStatus === 'ALL' ? [groupId] : [groupId, requestedStatus];

  const rows = db
    .prepare(`
      SELECT
        gm.id,
        gm.group_id,
        gm.user_id,
        gm.role,
        gm.status,
        gm.joined_at,
        gm.banned_at,
        gm.banned_by,
        gm.ban_reason,
        u.username,
        u.full_name,
        u.email,
        u.birth_date,
        u.avatar_url,
        u.hide_email,
        u.hide_birth_date,
        u.violation_count
      FROM group_members gm
      INNER JOIN users u ON u.id = gm.user_id
      WHERE gm.group_id = ? ${whereStatus}
      ORDER BY
        CASE gm.role
          WHEN 'OWNER' THEN 1
          WHEN 'ADMIN' THEN 2
          WHEN 'MODERATOR' THEN 3
          ELSE 4
        END,
        gm.joined_at ASC
    `)
    .all(...params) as MemberListRow[];

  return rows.map((row) => {
    const isSelf = viewerUserId !== undefined && viewerUserId === row.user_id;
    return {
      id: row.id,
      group_id: row.group_id,
      user_id: row.user_id,
      role: row.role,
      status: row.status,
      joined_at: row.joined_at,
      banned_at: row.banned_at,
      banned_by: row.banned_by,
      ban_reason: row.ban_reason,
      user: {
        id: row.user_id,
        username: row.username,
        full_name: row.full_name,
        email: isSelf || !toBool(row.hide_email) ? row.email : null,
        birth_date: isSelf || !toBool(row.hide_birth_date) ? row.birth_date : null,
        avatar_url: row.avatar_url,
        violation_count: row.violation_count,
      },
    };
  });
}

export function leaveGroup(
  db: DbInstance,
  groupId: number,
  userId: number,
  body: Record<string, unknown> = {}
) {
  if (
    body.role !== undefined ||
    body.status !== undefined ||
    body.banned_at !== undefined ||
    body.banned_by !== undefined ||
    body.ban_reason !== undefined
  ) {
    throw new AppError(
      400,
      'BAD_REQUEST',
      'Không được phép thay đổi role hoặc các trường quản trị khi rời nhóm'
    );
  }

  const group = db
    .prepare('SELECT id FROM groups WHERE id = ?')
    .get(groupId) as { id: number } | undefined;

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  const membership = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, userId) as MembershipRow | undefined;

  if (!membership || membership.status !== 'ACTIVE') {
    throw new AppError(
      400,
      'BAD_REQUEST',
      'Chỉ thành viên đang ở trạng thái ACTIVE mới có thể rời nhóm'
    );
  }

  if (membership.role === 'OWNER') {
    const ownerCount = db
      .prepare(`
        SELECT COUNT(*) AS count
        FROM group_members
        WHERE group_id = ? AND role = 'OWNER' AND status = 'ACTIVE'
      `)
      .get(groupId) as { count: number };

    if (ownerCount.count <= 1) {
      throw new AppError(
        409,
        'CONFLICT',
        'Không thể rời nhóm vì bạn là OWNER cuối cùng. Hãy chuyển quyền sở hữu trước khi rời nhóm'
      );
    }
  }

  const now = nowIsoUtc();

  const leaveTx = db.transaction(() => {
    db.prepare(`
      UPDATE group_members
      SET status = 'LEFT',
          role = 'MEMBER'
      WHERE id = ?
    `).run(membership.id);

    writeAuditLog(db, {
      actor_id: userId,
      group_id: groupId,
      action: 'MEMBER_LEFT',
      target_type: 'GROUP_MEMBER',
      target_id: membership.id,
      details: {
        user_id: userId,
        previous_role: membership.role,
        new_status: 'LEFT',
      },
      created_at: now,
    });
  });

  leaveTx();

  return db
    .prepare('SELECT * FROM group_members WHERE id = ?')
    .get(membership.id) as MembershipRow;
}

export function changeMemberRole(
  db: DbInstance,
  groupId: number,
  actorId: number,
  actorRole: GroupRole,
  targetUserId: number,
  newRoleRaw: unknown
) {
  const newRole =
    typeof newRoleRaw === 'string' ? newRoleRaw.trim().toUpperCase() : '';

  if (!['OWNER', 'ADMIN', 'MODERATOR', 'MEMBER'].includes(newRole)) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Vai trò không hợp lệ');
  }

  if (newRole === 'OWNER') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Không được gán vai trò OWNER qua API đổi role thông thường; hãy sử dụng API chuyển quyền sở hữu'
    );
  }

  if (actorId === targetUserId) {
    throw new AppError(403, 'FORBIDDEN', 'Không được tự thay đổi vai trò của chính mình');
  }

  const target = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, targetUserId) as MembershipRow | undefined;

  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thành viên trong nhóm');
  }

  if (target.status !== 'ACTIVE') {
    throw new AppError(400, 'BAD_REQUEST', 'Chỉ có thể thay đổi vai trò của thành viên đang ACTIVE');
  }

  if (target.role === 'OWNER') {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Không được thay đổi vai trò của OWNER thông qua API đổi role thông thường'
    );
  }

  const typedNewRole = newRole as 'ADMIN' | 'MODERATOR' | 'MEMBER';

  // ADMIN chỉ được quản lý thành viên cấp thấp hơn (MODERATOR, MEMBER) và không được phong ADMIN
  if (actorRole === 'ADMIN') {
    if (ROLE_RANK[target.role] >= ROLE_RANK.ADMIN) {
      throw new AppError(403, 'FORBIDDEN', 'ADMIN không được thay đổi quyền của OWNER hoặc ADMIN khác');
    }
    if (ROLE_RANK[typedNewRole] >= ROLE_RANK.ADMIN) {
      throw new AppError(403, 'FORBIDDEN', 'ADMIN chỉ được gán vai trò MODERATOR hoặc MEMBER');
    }
  } else if (actorRole !== 'OWNER') {
    throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thay đổi vai trò thành viên');
  }

  const now = nowIsoUtc();

  const roleTx = db.transaction(() => {
    db.prepare(`
      UPDATE group_members
      SET role = ?
      WHERE id = ?
    `).run(typedNewRole, target.id);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: groupId,
      action: 'MEMBER_ROLE_UPDATED',
      target_type: 'GROUP_MEMBER',
      target_id: target.id,
      details: {
        target_user_id: targetUserId,
        previous_role: target.role,
        new_role: typedNewRole,
      },
      created_at: now,
    });
  });

  roleTx();

  return db.prepare('SELECT * FROM group_members WHERE id = ?').get(target.id) as MembershipRow;
}

export function transferGroupOwnership(
  db: DbInstance,
  groupId: number,
  currentOwnerId: number,
  targetUserId: number
) {
  if (currentOwnerId === targetUserId) {
    throw new AppError(400, 'BAD_REQUEST', 'Bạn đã là OWNER của nhóm này');
  }

  const currentOwner = db
    .prepare(`
      SELECT * FROM group_members
      WHERE group_id = ? AND user_id = ? AND role = 'OWNER' AND status = 'ACTIVE'
    `)
    .get(groupId, currentOwnerId) as MembershipRow | undefined;

  if (!currentOwner) {
    throw new AppError(403, 'FORBIDDEN', 'Chỉ OWNER hiện tại mới được chuyển quyền sở hữu');
  }

  const target = db
    .prepare(`
      SELECT * FROM group_members
      WHERE group_id = ? AND user_id = ? AND status = 'ACTIVE'
    `)
    .get(groupId, targetUserId) as MembershipRow | undefined;

  if (!target) {
    throw new AppError(
      404,
      'NOT_FOUND',
      'Người nhận quyền sở hữu phải là thành viên đang ACTIVE trong nhóm'
    );
  }

  const now = nowIsoUtc();

  const transferTx = db.transaction(() => {
    db.prepare(`UPDATE group_members SET role = 'OWNER' WHERE id = ?`).run(target.id);
    db.prepare(`UPDATE group_members SET role = 'ADMIN' WHERE id = ?`).run(currentOwner.id);

    writeAuditLog(db, {
      actor_id: currentOwnerId,
      group_id: groupId,
      action: 'OWNERSHIP_TRANSFERRED',
      target_type: 'GROUP_MEMBER',
      target_id: target.id,
      details: {
        previous_owner_id: currentOwnerId,
        new_owner_id: targetUserId,
      },
      created_at: now,
    });
  });

  transferTx();

  return {
    previous_owner_id: currentOwnerId,
    new_owner_id: targetUserId,
    group_id: groupId,
  };
}

export function kickMember(
  db: DbInstance,
  groupId: number,
  actorId: number,
  actorRole: GroupRole,
  targetUserId: number,
  reasonRaw?: unknown
) {
  if (actorId === targetUserId) {
    throw new AppError(400, 'BAD_REQUEST', 'Không thể tự kick chính mình, hãy dùng chức năng rời nhóm');
  }

  const target = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, targetUserId) as MembershipRow | undefined;

  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thành viên trong nhóm');
  }

  if (target.status !== 'ACTIVE') {
    throw new AppError(400, 'BAD_REQUEST', 'Chỉ có thể kick thành viên đang ACTIVE');
  }

  if (ROLE_RANK[actorRole] <= ROLE_RANK[target.role]) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Không được phép kick thành viên có vai trò ngang bằng hoặc cao hơn bạn'
    );
  }

  const reason = typeof reasonRaw === 'string' ? reasonRaw.trim() : '';
  const now = nowIsoUtc();

  const kickTx = db.transaction(() => {
    db.prepare(`
      UPDATE group_members
      SET status = 'LEFT',
          role = 'MEMBER'
      WHERE id = ?
    `).run(target.id);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: groupId,
      action: 'MEMBER_KICKED',
      target_type: 'GROUP_MEMBER',
      target_id: target.id,
      details: {
        target_user_id: targetUserId,
        previous_role: target.role,
        reason: reason || null,
      },
      created_at: now,
    });
  });

  kickTx();

  return db.prepare('SELECT * FROM group_members WHERE id = ?').get(target.id) as MembershipRow;
}

export function banMember(
  db: DbInstance,
  groupId: number,
  actorId: number,
  actorRole: GroupRole,
  targetUserId: number,
  reasonRaw: unknown
) {
  if (actorId === targetUserId) {
    throw new AppError(400, 'BAD_REQUEST', 'Không thể tự ban chính mình');
  }

  const reason = typeof reasonRaw === 'string' ? reasonRaw.trim() : '';
  if (reason.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Vui lòng cung cấp lý do ban (ban_reason)');
  }

  const target = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, targetUserId) as MembershipRow | undefined;

  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy lịch sử thành viên trong nhóm');
  }

  if (target.status === 'BANNED') {
    throw new AppError(409, 'CONFLICT', 'Thành viên này đã bị BANNED trước đó');
  }

  if (target.status === 'ACTIVE' && ROLE_RANK[actorRole] <= ROLE_RANK[target.role]) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Không được phép ban thành viên có vai trò ngang bằng hoặc cao hơn bạn'
    );
  }

  const now = nowIsoUtc();

  const banTx = db.transaction(() => {
    db.prepare(`
      UPDATE group_members
      SET status = 'BANNED',
          role = 'MEMBER',
          banned_at = ?,
          banned_by = ?,
          ban_reason = ?
      WHERE id = ?
    `).run(now, actorId, reason, target.id);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: groupId,
      action: 'MEMBER_BANNED',
      target_type: 'GROUP_MEMBER',
      target_id: target.id,
      details: {
        target_user_id: targetUserId,
        previous_role: target.role,
        ban_reason: reason,
      },
      created_at: now,
    });
  });

  banTx();

  return db.prepare('SELECT * FROM group_members WHERE id = ?').get(target.id) as MembershipRow;
}

export function unbanMember(
  db: DbInstance,
  groupId: number,
  actorId: number,
  targetUserId: number
) {
  const target = db
    .prepare('SELECT * FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, targetUserId) as MembershipRow | undefined;

  if (!target) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy thành viên trong nhóm');
  }

  if (target.status !== 'BANNED') {
    throw new AppError(400, 'BAD_REQUEST', 'Thành viên này hiện không ở trạng thái BANNED');
  }

  const now = nowIsoUtc();

  const unbanTx = db.transaction(() => {
    // Chuyển về LEFT (giữ nguyên thông tin banned_at/banned_by/ban_reason để lưu lịch sử);
    // người dùng phải gửi yêu cầu tham gia mới để quay lại nhóm.
    db.prepare(`
      UPDATE group_members
      SET status = 'LEFT',
          role = 'MEMBER'
      WHERE id = ?
    `).run(target.id);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: groupId,
      action: 'MEMBER_UNBANNED',
      target_type: 'GROUP_MEMBER',
      target_id: target.id,
      details: {
        target_user_id: targetUserId,
        new_status: 'LEFT',
      },
      created_at: now,
    });
  });

  unbanTx();

  return db.prepare('SELECT * FROM group_members WHERE id = ?').get(target.id) as MembershipRow;
}
