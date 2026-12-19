import { getDb } from '../db/connection';
import {
  AppError,
  ROLE_RANK,
  SOLE_ADMIN_USERNAME,
  toBool,
  type AutoApproveRuleRow,
  type GroupMemberRow,
  type GroupPrivacy,
  type GroupRow,
  type GroupStatus,
  type MemberRole,
} from '../types/models';
import { auditRepo } from '../repositories/auditRepo';
import { groupRepo } from '../repositories/groupRepo';
import { userRepo } from '../repositories/userRepo';

export function serializeGroup(g: GroupRow) {
  return {
    ...g,
    require_post_approval: toBool(g.require_post_approval),
  };
}

export function serializeAutoApproveRule(rule: AutoApproveRuleRow | undefined, groupId: number) {
  if (!rule) {
    return {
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
    ...rule,
    is_enabled: toBool(rule.is_enabled),
  };
}

export const groupService = {
  /**
   * BR-RBAC-08: Luôn truy vấn trực tiếp bảng group_members trong DB với status = 'ACTIVE'.
   */
  requireActiveRole(groupId: number, userId: number, allowedRoles: MemberRole[]): GroupMemberRow {
    const membership = groupRepo.getActiveMembership(groupId, userId);
    if (!membership || !allowedRoles.includes(membership.role)) {
      throw new AppError(
        403,
        `Bạn không có quyền thực hiện thao tác này (yêu cầu vai trò: ${allowedRoles.join(' / ')}).`,
        'FORBIDDEN'
      );
    }
    return membership;
  },

  requireActiveGroup(groupId: number): GroupRow {
    const group = groupRepo.findById(groupId);
    if (!group) {
      throw new AppError(404, 'Không tìm thấy nhóm cộng đồng.', 'GROUP_NOT_FOUND');
    }
    if (group.status !== 'ACTIVE') {
      throw new AppError(400, 'Nhóm đã được lưu trữ (ARCHIVED), không thể thực hiện thao tác này.', 'GROUP_ARCHIVED');
    }
    return group;
  },

  listGroups(params: { search?: string; status?: GroupStatus | 'ALL' }, viewerId?: number | null) {
    const groups = groupRepo.list(params);
    return groups.map((g) => {
      const membership = viewerId ? groupRepo.getMembership(g.id, viewerId) : undefined;
      const pending = viewerId ? groupRepo.findPendingJoinRequest(g.id, viewerId) : undefined;
      return {
        ...serializeGroup(g),
        active_member_count: g.active_member_count,
        published_post_count: g.published_post_count,
        open_report_count: g.open_report_count,
        creator_username: g.creator_username,
        my_membership: membership
          ? { role: membership.role, status: membership.status, ban_reason: membership.ban_reason }
          : null,
        has_pending_request: Boolean(pending),
      };
    });
  },

  getGroupDetail(groupId: number, viewerId?: number | null) {
    const group = groupRepo.findById(groupId);
    if (!group) {
      throw new AppError(404, 'Không tìm thấy nhóm cộng đồng.', 'GROUP_NOT_FOUND');
    }

    const membership = viewerId ? groupRepo.getMembership(groupId, viewerId) : undefined;
    const isActiveMember = membership?.status === 'ACTIVE';

    // Guest hoặc người chưa vào nhóm PRIVATE chỉ xem thông tin cơ bản
    const canViewFull = group.privacy === 'PUBLIC' || isActiveMember;
    const pending = viewerId ? groupRepo.findPendingJoinRequest(groupId, viewerId) : undefined;
    const rule = groupRepo.getAutoApproveRule(groupId);

    return {
      ...serializeGroup(group),
      can_view_content: canViewFull,
      my_membership: membership
        ? { role: membership.role, status: membership.status, joined_at: membership.joined_at, ban_reason: membership.ban_reason }
        : null,
      has_pending_request: Boolean(pending),
      auto_approve_summary: rule
        ? { is_enabled: toBool(rule.is_enabled) }
        : { is_enabled: false },
    };
  },

  createGroup(
    actorId: number,
    input: { name?: string; description?: string; privacy?: GroupPrivacy; require_post_approval?: boolean }
  ) {
    const actorUser = userRepo.findById(actorId);
    if (!actorUser || actorUser.username !== SOLE_ADMIN_USERNAME) {
      throw new AppError(403, 'Chỉ tài khoản ADMIN (Nguyễn Văn Tuyên) mới có quyền tạo cộng đồng mới.', 'FORBIDDEN');
    }
    const name = String(input.name ?? '').trim();
    if (!name) {
      throw new AppError(400, 'Tên cộng đồng không được để trống.');
    }
    const privacy: GroupPrivacy = input.privacy === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
    const requirePostApproval = Boolean(input.require_post_approval);
    const description = String(input.description ?? '').trim();

    const db = getDb();
    const createdGroup = db.transaction(() => {
      const group = groupRepo.create({
        name,
        description,
        privacy,
        require_post_approval: requirePostApproval,
        created_by: actorId,
      });
      groupRepo.upsertMemberActive(group.id, actorId, 'ADMIN');
      auditRepo.insert({
        actor_id: actorId,
        group_id: group.id,
        action: 'GROUP_CREATED',
        target_type: 'GROUP',
        target_id: group.id,
        details: { name, privacy, require_post_approval: requirePostApproval },
      });
      return group;
    })();

    return this.getGroupDetail(createdGroup.id, actorId);
  },

  updateGroup(
    groupId: number,
    actorId: number,
    input: { name?: string; description?: string; privacy?: GroupPrivacy; require_post_approval?: boolean }
  ) {
    this.requireActiveGroup(groupId);
    this.requireActiveRole(groupId, actorId, ['ADMIN']);

    if (input.name !== undefined && !String(input.name).trim()) {
      throw new AppError(400, 'Tên cộng đồng không được để trống.');
    }

    const db = getDb();
    const updated = db.transaction(() => {
      const g = groupRepo.update(groupId, {
        name: input.name !== undefined ? String(input.name).trim() : undefined,
        description: input.description !== undefined ? String(input.description).trim() : undefined,
        privacy: input.privacy === 'PRIVATE' || input.privacy === 'PUBLIC' ? input.privacy : undefined,
        require_post_approval:
          input.require_post_approval !== undefined ? Boolean(input.require_post_approval) : undefined,
      });
      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: 'GROUP_UPDATED',
        target_type: 'GROUP',
        target_id: groupId,
        details: {
          name: g.name,
          privacy: g.privacy,
          require_post_approval: toBool(g.require_post_approval),
        },
      });
      return g;
    })();

    return serializeGroup(updated);
  },

  archiveGroup(groupId: number, actorId: number) {
    this.requireActiveGroup(groupId);
    this.requireActiveRole(groupId, actorId, ['ADMIN']);

    const db = getDb();
    const archived = db.transaction(() => {
      const g = groupRepo.archive(groupId);
      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: 'GROUP_ARCHIVED',
        target_type: 'GROUP',
        target_id: groupId,
        details: { name: g.name },
      });
      return g;
    })();

    return serializeGroup(archived);
  },

  // === MEMBERS & RBAC ===

  listMembers(groupId: number, viewerId?: number | null, statusFilter?: string) {
    const group = groupRepo.findById(groupId);
    if (!group) throw new AppError(404, 'Không tìm thấy nhóm.');

    const viewerMembership = viewerId ? groupRepo.getActiveMembership(groupId, viewerId) : undefined;
    if (group.privacy === 'PRIVATE' && !viewerMembership) {
      throw new AppError(403, 'Nhóm riêng tư — chỉ thành viên mới được xem danh sách thành viên.');
    }

    const canSeeNonActive = viewerMembership && viewerMembership.role === 'ADMIN';
    const effectiveFilter = canSeeNonActive ? statusFilter : 'ACTIVE';

    return groupRepo.listMembers(groupId, effectiveFilter).map((m) => ({
      ...m,
      email: viewerId === m.user_id || !toBool(m.hide_email) ? m.email : null,
    }));
  },

  leaveGroup(groupId: number, userId: number) {
    this.requireActiveGroup(groupId);
    const membership = groupRepo.getActiveMembership(groupId, userId);
    if (!membership) {
      throw new AppError(400, 'Bạn hiện không phải thành viên hoạt động của nhóm này.');
    }

    // Không cho rời nhóm nếu là ADMIN duy nhất (Nguyễn Văn Tuyên)
    if (membership.role === 'ADMIN' && groupRepo.countActiveAdmins(groupId) <= 1) {
      throw new AppError(
        400,
        'Quản trị viên (ADMIN) duy nhất của nhóm không thể rời nhóm.',
        'LAST_ADMIN_PROTECTED'
      );
    }

    const db = getDb();
    return db.transaction(() => {
      const updated = groupRepo.setLeft(groupId, userId);
      auditRepo.insert({
        actor_id: userId,
        group_id: groupId,
        action: 'MEMBER_LEFT',
        target_type: 'GROUP_MEMBER',
        target_id: updated.id,
        details: { user_id: userId, previous_role: membership.role },
      });
      return updated;
    })();
  },

  changeMemberRole(_groupId: number, _actorId: number, _targetUserId: number, _newRole: MemberRole) {
    throw new AppError(
      403,
      'Hệ thống cố định duy nhất 1 ADMIN (Nguyễn Văn Tuyên); các tài khoản khác luôn có vai trò USER.',
      'SINGLE_ADMIN_POLICY'
    );
  },

  transferOwnership(_groupId: number, _actorId: number, _newOwnerUserId: number) {
    throw new AppError(
      403,
      'Hệ thống cố định duy nhất 1 ADMIN (Nguyễn Văn Tuyên), không chuyển quyền quản trị cho tài khoản khác.',
      'SINGLE_ADMIN_POLICY'
    );
  },

  kickMember(groupId: number, actorId: number, targetUserId: number) {
    this.requireActiveGroup(groupId);
    const actor = this.requireActiveRole(groupId, actorId, ['ADMIN']);
    const target = groupRepo.getActiveMembership(groupId, targetUserId);
    if (!target) {
      throw new AppError(404, 'Thành viên không tồn tại hoặc không ở trạng thái ACTIVE.');
    }
    if (ROLE_RANK[target.role] >= ROLE_RANK[actor.role]) {
      throw new AppError(403, 'Không thể kick quản trị viên ADMIN.');
    }

    const db = getDb();
    return db.transaction(() => {
      const updated = groupRepo.setLeft(groupId, targetUserId);
      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: 'MEMBER_KICKED',
        target_type: 'GROUP_MEMBER',
        target_id: updated.id,
        details: { target_user_id: targetUserId, previous_role: target.role },
      });
      return updated;
    })();
  },

  banMember(groupId: number, actorId: number, targetUserId: number, reason: string) {
    this.requireActiveGroup(groupId);
    const actor = this.requireActiveRole(groupId, actorId, ['ADMIN']);
    const cleanReason = String(reason ?? '').trim();
    if (!cleanReason) {
      throw new AppError(400, 'Bắt buộc nhập lý do cấm (ban_reason).');
    }

    const target = groupRepo.getMembership(groupId, targetUserId);
    if (!target || target.status !== 'ACTIVE') {
      throw new AppError(404, 'Chỉ có thể cấm (ban) thành viên đang hoạt động (ACTIVE) trong nhóm.');
    }
    if (ROLE_RANK[target.role] >= ROLE_RANK[actor.role]) {
      throw new AppError(403, 'Không thể ban quản trị viên ADMIN.');
    }

    const db = getDb();
    return db.transaction(() => {
      const updated = groupRepo.setBanned(groupId, targetUserId, actorId, cleanReason);
      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: 'MEMBER_BANNED',
        target_type: 'GROUP_MEMBER',
        target_id: updated.id,
        details: { target_user_id: targetUserId, reason: cleanReason },
      });
      return updated;
    })();
  },

  unbanMember(groupId: number, actorId: number, targetUserId: number) {
    this.requireActiveGroup(groupId);
    this.requireActiveRole(groupId, actorId, ['ADMIN']);
    const target = groupRepo.getMembership(groupId, targetUserId);
    if (!target || target.status !== 'BANNED') {
      throw new AppError(400, 'Người dùng này hiện không ở trạng thái BANNED.');
    }

    // BR-MEM-07: Chuyển từ BANNED về LEFT (không tự động quay lại ACTIVE)
    const db = getDb();
    return db.transaction(() => {
      const updated = groupRepo.setLeft(groupId, targetUserId);
      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: 'MEMBER_UNBANNED',
        target_type: 'GROUP_MEMBER',
        target_id: updated.id,
        details: { target_user_id: targetUserId, new_status: 'LEFT' },
      });
      return updated;
    })();
  },

  // === AUTO-APPROVAL RULES & JOIN REQUESTS (BR-AUTO-01..10) ===

  getAutoApproveRule(groupId: number, actorId: number) {
    this.requireActiveRole(groupId, actorId, ['ADMIN']);
    return serializeAutoApproveRule(groupRepo.getAutoApproveRule(groupId), groupId);
  },

  updateAutoApproveRule(
    groupId: number,
    actorId: number,
    input: {
      is_enabled?: boolean;
      min_account_age_days?: number | string | null;
      max_violations?: number | string | null;
      required_keyword?: string | null;
    }
  ) {
    this.requireActiveGroup(groupId);
    this.requireActiveRole(groupId, actorId, ['ADMIN']);

    const parseNullableInt = (val: unknown, label: string): number | null => {
      if (val === null || val === undefined || val === '') return null;
      const n = Number(val);
      if (!Number.isInteger(n) || n < 0) {
        throw new AppError(400, `${label} phải là số nguyên không âm hoặc để trống.`);
      }
      return n;
    };

    const isEnabled = Boolean(input.is_enabled);
    const minAge = parseNullableInt(input.min_account_age_days, 'Tuổi tài khoản tối thiểu');
    const maxViolations = parseNullableInt(input.max_violations, 'Số vi phạm tối đa');
    const rawKw = input.required_keyword !== undefined && input.required_keyword !== null
      ? String(input.required_keyword).trim()
      : null;
    const requiredKeyword = rawKw && rawKw.length > 0 ? rawKw : null;

    const db = getDb();
    const saved = db.transaction(() => {
      const rule = groupRepo.upsertAutoApproveRule({
        group_id: groupId,
        is_enabled: isEnabled,
        min_account_age_days: minAge,
        max_violations: maxViolations,
        required_keyword: requiredKeyword,
        updated_by: actorId,
      });
      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: 'AUTO_APPROVE_RULES_UPDATED',
        target_type: 'AUTO_APPROVE_RULE',
        target_id: rule.id,
        details: {
          is_enabled: isEnabled,
          min_account_age_days: minAge,
          max_violations: maxViolations,
          required_keyword: requiredKeyword,
        },
      });
      return rule;
    })();

    return serializeAutoApproveRule(saved, groupId);
  },

  submitJoinRequest(groupId: number, userId: number, answerText: string) {
    this.requireActiveGroup(groupId);
    const user = userRepo.findById(userId);
    if (!user) throw new AppError(404, 'Không tìm thấy người dùng.');

    const existingMem = groupRepo.getMembership(groupId, userId);
    if (existingMem?.status === 'ACTIVE') {
      throw new AppError(400, 'Bạn đã là thành viên của nhóm này.');
    }
    // BR-MEM-06: Người dùng đang BANNED không được gửi yêu cầu gia nhập
    if (existingMem?.status === 'BANNED') {
      throw new AppError(403, `Bạn đang bị cấm khỏi nhóm này (Lý do: ${existingMem.ban_reason ?? 'Vi phạm'}).`, 'USER_BANNED');
    }
    // BR-AUTO-10: Không được có nhiều hơn 1 yêu cầu PENDING trong cùng nhóm
    if (groupRepo.findPendingJoinRequest(groupId, userId)) {
      throw new AppError(409, 'Bạn đã có một yêu cầu gia nhập đang chờ duyệt (PENDING) trong nhóm này.', 'DUPLICATE_PENDING_REQUEST');
    }

    const cleanAnswer = String(answerText ?? '').trim();
    const rule = groupRepo.getAutoApproveRule(groupId);

    // Đánh giá quy tắc Auto-Approval (BR-AUTO-02..08)
    const evaluation = {
      rule_enabled: Boolean(rule && rule.is_enabled === 1),
      passed: false,
      failed_reasons: [] as string[],
      account_age_days: Math.floor((Date.now() - Date.parse(user.created_at)) / (1000 * 60 * 60 * 24)),
    };

    if (rule && rule.is_enabled === 1) {
      if (rule.min_account_age_days !== null && evaluation.account_age_days < rule.min_account_age_days) {
        evaluation.failed_reasons.push(
          `Tuổi tài khoản (${evaluation.account_age_days} ngày) chưa đạt tối thiểu ${rule.min_account_age_days} ngày.`
        );
      }
      if (rule.max_violations !== null && user.violation_count > rule.max_violations) {
        evaluation.failed_reasons.push(
          `Số lần vi phạm (${user.violation_count}) vượt mức tối đa ${rule.max_violations}.`
        );
      }
      const kw = (rule.required_keyword ?? '').trim();
      if (kw.length > 0 && !cleanAnswer.toLowerCase().includes(kw.toLowerCase())) {
        evaluation.failed_reasons.push(`Câu trả lời đăng ký chưa chứa từ khóa bắt buộc "${kw}".`);
      }
      evaluation.passed = evaluation.failed_reasons.length === 0;
    }

    const db = getDb();
    return db.transaction(() => {
      if (evaluation.rule_enabled && evaluation.passed) {
        // BR-AUTO-09: Tự động APPROVED + kích hoạt membership + ghi Audit Log (actor_id = NULL)
        const reqRow = groupRepo.createJoinRequestAutoApproved(groupId, userId, cleanAnswer);
        groupRepo.upsertMemberActive(groupId, userId, 'USER');
        auditRepo.insert({
          actor_id: null,
          group_id: groupId,
          action: 'JOIN_REQUEST_AUTO_APPROVED',
          target_type: 'JOIN_REQUEST',
          target_id: reqRow.id,
          details: {
            user_id: userId,
            decision_type: 'AUTO',
            account_age_days: evaluation.account_age_days,
            violation_count: user.violation_count,
            matched_keyword: rule?.required_keyword ?? null,
          },
        });
        return { request: reqRow, auto_approved: true, evaluation };
      }

      // BR-AUTO-08: Không đạt điều kiện -> PENDING để chờ duyệt thủ công
      const reqRow = groupRepo.createJoinRequestPending(groupId, userId, cleanAnswer);
      return { request: reqRow, auto_approved: false, evaluation };
    })();
  },

  listJoinRequests(groupId: number, actorId: number, statusFilter?: string) {
    this.requireActiveRole(groupId, actorId, ['ADMIN']);
    return groupRepo.listJoinRequests(groupId, statusFilter);
  },

  reviewJoinRequest(groupId: number, requestId: number, actorId: number, decision: 'APPROVE' | 'REJECT') {
    this.requireActiveGroup(groupId);
    this.requireActiveRole(groupId, actorId, ['ADMIN']);

    const reqRow = groupRepo.findJoinRequestById(requestId);
    if (!reqRow || reqRow.group_id !== groupId) {
      throw new AppError(404, 'Không tìm thấy yêu cầu tham gia trong nhóm này.');
    }
    if (reqRow.status !== 'PENDING') {
      throw new AppError(400, `Yêu cầu này đã được xử lý (${reqRow.status}).`);
    }

    const db = getDb();
    return db.transaction(() => {
      const nextStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      const updated = groupRepo.updateJoinRequestManual(requestId, nextStatus, actorId);
      if (decision === 'APPROVE') {
        groupRepo.upsertMemberActive(groupId, reqRow.user_id, 'USER');
      }
      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: decision === 'APPROVE' ? 'JOIN_REQUEST_APPROVED' : 'JOIN_REQUEST_REJECTED',
        target_type: 'JOIN_REQUEST',
        target_id: requestId,
        details: { user_id: reqRow.user_id, decision_type: 'MANUAL' },
      });
      return updated;
    })();
  },
};
