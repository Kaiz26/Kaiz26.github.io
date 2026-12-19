import { Router, type Response, type NextFunction } from 'express';
import {
  attachUser,
  createSession,
  destroySession,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth';
import { AppError, type GroupStatus, type MemberRole } from '../types/models';
import { userService, serializeUser } from '../services/userService';
import { groupService } from '../services/groupService';
import { contentService } from '../services/contentService';

const router = Router();
router.use(attachUser);

function parseId(raw: string | string[] | undefined, label = 'ID'): number {
  const str = Array.isArray(raw) ? raw[0] : raw;
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, `${label} không hợp lệ.`);
  }
  return num;
}

type Handler = (req: AuthenticatedRequest, res: Response) => void | Promise<void>;

function wrap(fn: Handler) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = fn(req, res);
      if (result instanceof Promise) {
        result.catch(next);
      }
    } catch (err) {
      next(err);
    }
  };
}

// === HEALTH & DEMO ACCOUNTS ===

router.get(
  '/health',
  wrap((_req, res) => {
    res.json({ ok: true, engine: 'sqlite', timestamp: new Date().toISOString() });
  })
);

router.get(
  '/demo/users',
  wrap((req, res) => {
    res.json({ users: userService.listUsers(req.currentUser?.id ?? null) });
  })
);

// === AUTH ===

router.post(
  '/auth/register',
  wrap((req, res) => {
    const user = userService.register(req.body ?? {});
    const token = createSession(user.id);
    res.setHeader('Set-Cookie', `sid=${token}; Path=/; HttpOnly; SameSite=Lax`);
    res.status(201).json({ user, token });
  })
);

router.post(
  '/auth/login',
  wrap((req, res) => {
    const { user, serialized } = userService.login(req.body ?? {});
    const token = createSession(user.id);
    res.setHeader('Set-Cookie', `sid=${token}; Path=/; HttpOnly; SameSite=Lax`);
    res.json({ user: serialized, token });
  })
);

router.post(
  '/auth/logout',
  wrap((req, res) => {
    destroySession(req.sessionToken);
    res.setHeader('Set-Cookie', 'sid=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
    res.json({ ok: true });
  })
);

router.get(
  '/auth/me',
  wrap((req, res) => {
    if (!req.currentUser) {
      res.json({ user: null });
      return;
    }
    res.json({ user: serializeUser(req.currentUser, req.currentUser.id) });
  })
);

// === USERS ===

router.get(
  '/users/:userId',
  wrap((req, res) => {
    const userId = parseId(req.params.userId, 'userId');
    const profile = userService.getProfile(userId, req.currentUser?.id ?? null);
    res.json({ user: profile });
  })
);

router.patch(
  '/users/me',
  requireAuth,
  wrap((req, res) => {
    const updated = userService.updateMyProfile(req.currentUser!.id, req.body ?? {});
    res.json({ user: updated });
  })
);

router.patch(
  '/users/me/privacy',
  requireAuth,
  wrap((req, res) => {
    const updated = userService.updateMyPrivacy(req.currentUser!.id, req.body ?? {});
    res.json({ user: updated });
  })
);

// === GROUPS ===

router.get(
  '/groups',
  wrap((req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
    const status: GroupStatus | 'ALL' =
      rawStatus === 'ACTIVE' || rawStatus === 'ARCHIVED' ? rawStatus : 'ALL';
    const groups = groupService.listGroups({ search, status }, req.currentUser?.id ?? null);
    res.json({ groups });
  })
);

router.post(
  '/groups',
  requireAuth,
  wrap((req, res) => {
    const group = groupService.createGroup(req.currentUser!.id, req.body ?? {});
    res.status(201).json({ group });
  })
);

router.get(
  '/groups/:groupId',
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const group = groupService.getGroupDetail(groupId, req.currentUser?.id ?? null);
    res.json({ group });
  })
);

router.patch(
  '/groups/:groupId',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const group = groupService.updateGroup(groupId, req.currentUser!.id, req.body ?? {});
    res.json({ group });
  })
);

router.post(
  '/groups/:groupId/archive',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const group = groupService.archiveGroup(groupId, req.currentUser!.id);
    res.json({ group });
  })
);

// === MEMBERS & RBAC ===

router.get(
  '/groups/:groupId/members',
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
    const members = groupService.listMembers(groupId, req.currentUser?.id ?? null, statusFilter);
    res.json({ members });
  })
);

router.post(
  '/groups/:groupId/leave',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const membership = groupService.leaveGroup(groupId, req.currentUser!.id);
    res.json({ membership });
  })
);

router.patch(
  '/groups/:groupId/members/:userId/role',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const targetUserId = parseId(req.params.userId, 'userId');
    const role = String(req.body?.role ?? '').toUpperCase() as MemberRole;
    const membership = groupService.changeMemberRole(groupId, req.currentUser!.id, targetUserId, role);
    res.json({ membership });
  })
);

router.post(
  '/groups/:groupId/transfer-ownership',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const newOwnerId = parseId(String(req.body?.new_owner_id ?? ''), 'new_owner_id');
    const result = groupService.transferOwnership(groupId, req.currentUser!.id, newOwnerId);
    res.json(result);
  })
);

router.post(
  '/groups/:groupId/members/:userId/kick',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const targetUserId = parseId(req.params.userId, 'userId');
    const membership = groupService.kickMember(groupId, req.currentUser!.id, targetUserId);
    res.json({ membership });
  })
);

router.post(
  '/groups/:groupId/members/:userId/ban',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const targetUserId = parseId(req.params.userId, 'userId');
    const reason = String(req.body?.ban_reason ?? req.body?.reason ?? '');
    const membership = groupService.banMember(groupId, req.currentUser!.id, targetUserId, reason);
    res.json({ membership });
  })
);

router.post(
  '/groups/:groupId/members/:userId/unban',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const targetUserId = parseId(req.params.userId, 'userId');
    const membership = groupService.unbanMember(groupId, req.currentUser!.id, targetUserId);
    res.json({ membership });
  })
);

// === JOIN REQUESTS & AUTO-APPROVAL ===

router.post(
  '/groups/:groupId/join-requests',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const answerText = String(req.body?.answer_text ?? '');
    const result = groupService.submitJoinRequest(groupId, req.currentUser!.id, answerText);
    res.status(201).json(result);
  })
);

router.get(
  '/groups/:groupId/join-requests',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
    const join_requests = groupService.listJoinRequests(groupId, req.currentUser!.id, statusFilter);
    res.json({ join_requests });
  })
);

router.post(
  '/groups/:groupId/join-requests/:requestId/approve',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const requestId = parseId(req.params.requestId, 'requestId');
    const join_request = groupService.reviewJoinRequest(groupId, requestId, req.currentUser!.id, 'APPROVE');
    res.json({ join_request });
  })
);

router.post(
  '/groups/:groupId/join-requests/:requestId/reject',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const requestId = parseId(req.params.requestId, 'requestId');
    const join_request = groupService.reviewJoinRequest(groupId, requestId, req.currentUser!.id, 'REJECT');
    res.json({ join_request });
  })
);

router.get(
  '/groups/:groupId/auto-approve-rules',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const rule = groupService.getAutoApproveRule(groupId, req.currentUser!.id);
    res.json({ rule });
  })
);

router.put(
  '/groups/:groupId/auto-approve-rules',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const rule = groupService.updateAutoApproveRule(groupId, req.currentUser!.id, req.body ?? {});
    res.json({ rule });
  })
);

// === POSTS ===

router.get(
  '/groups/:groupId/posts',
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'PUBLISHED';
    const posts = contentService.listPosts(groupId, req.currentUser?.id ?? null, statusFilter);
    res.json({ posts });
  })
);

router.post(
  '/groups/:groupId/posts',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const post = contentService.createPost(groupId, req.currentUser!.id, String(req.body?.content ?? ''));
    res.status(201).json({ post });
  })
);

router.patch(
  '/posts/:postId',
  requireAuth,
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const post = contentService.updatePost(postId, req.currentUser!.id, String(req.body?.content ?? ''));
    res.json({ post });
  })
);

router.delete(
  '/posts/:postId',
  requireAuth,
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const post = contentService.deletePost(postId, req.currentUser!.id);
    res.json({ post });
  })
);

router.post(
  '/posts/:postId/approve',
  requireAuth,
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const post = contentService.moderatePost(postId, req.currentUser!.id, 'APPROVE');
    res.json({ post });
  })
);

router.post(
  '/posts/:postId/reject',
  requireAuth,
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const post = contentService.moderatePost(postId, req.currentUser!.id, 'REJECT');
    res.json({ post });
  })
);

// === COMMENTS ===

router.get(
  '/posts/:postId/comments',
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const comments = contentService.listComments(postId, req.currentUser?.id ?? null);
    res.json({ comments });
  })
);

router.post(
  '/posts/:postId/comments',
  requireAuth,
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const comment = contentService.createComment(postId, req.currentUser!.id, req.body ?? {});
    res.status(201).json({ comment });
  })
);

router.patch(
  '/comments/:commentId',
  requireAuth,
  wrap((req, res) => {
    const commentId = parseId(req.params.commentId, 'commentId');
    const comment = contentService.updateComment(commentId, req.currentUser!.id, String(req.body?.content ?? ''));
    res.json({ comment });
  })
);

router.delete(
  '/comments/:commentId',
  requireAuth,
  wrap((req, res) => {
    const commentId = parseId(req.params.commentId, 'commentId');
    const comment = contentService.deleteComment(commentId, req.currentUser!.id);
    res.json({ comment });
  })
);

// === REACTIONS ===

router.put(
  '/posts/:postId/reactions',
  requireAuth,
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const reactions = contentService.setReaction(postId, req.currentUser!.id, String(req.body?.reaction_type ?? ''));
    res.json({ reactions });
  })
);

router.delete(
  '/posts/:postId/reactions',
  requireAuth,
  wrap((req, res) => {
    const postId = parseId(req.params.postId, 'postId');
    const reactions = contentService.removeReaction(postId, req.currentUser!.id);
    res.json({ reactions });
  })
);

// === REPORTS ===

router.post(
  '/groups/:groupId/reports',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const report = contentService.createReport(groupId, req.currentUser!.id, req.body ?? {});
    res.status(201).json({ report });
  })
);

router.get(
  '/groups/:groupId/reports',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ALL';
    const reports = contentService.listReports(groupId, req.currentUser!.id, statusFilter);
    res.json({ reports });
  })
);

router.post(
  '/groups/:groupId/reports/:reportId/handle',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const reportId = parseId(req.params.reportId, 'reportId');
    const report = contentService.handleReport(groupId, reportId, req.currentUser!.id, req.body ?? {});
    res.json({ report });
  })
);

// === MONITORING & DASHBOARD ===

router.get(
  '/groups/:groupId/audit-logs',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const actionFilter = typeof req.query.action === 'string' ? req.query.action : undefined;
    const audit_logs = contentService.listAuditLogs(groupId, req.currentUser!.id, actionFilter);
    res.json({ audit_logs });
  })
);

router.get(
  '/groups/:groupId/stats',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const stats = contentService.getGroupStats(groupId, req.currentUser!.id);
    res.json({ stats });
  })
);

router.get(
  '/groups/:groupId/stats/approvals',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const approvals = contentService.getGroupApprovalStats(groupId, req.currentUser!.id);
    res.json({ approvals });
  })
);

router.get(
  '/groups/:groupId/stats/daily',
  requireAuth,
  wrap((req, res) => {
    const groupId = parseId(req.params.groupId, 'groupId');
    const daily = contentService.getGroupDailyStats(groupId, req.currentUser!.id);
    res.json({ daily });
  })
);

export default router;
