import { getDb } from '../db/connection';
import {
  AppError,
  VALID_REACTION_TYPES,
  toBool,
  type PostStatus,
  type ReactionType,
} from '../types/models';
import { auditRepo } from '../repositories/auditRepo';
import { contentRepo } from '../repositories/contentRepo';
import { groupRepo } from '../repositories/groupRepo';
import { userRepo } from '../repositories/userRepo';
import { groupService } from './groupService';

export const contentService = {
  // === POSTS (BR-POST-01..06) ===

  listPosts(groupId: number, viewerId?: number | null, statusFilter?: string) {
    const group = groupRepo.findById(groupId);
    if (!group) throw new AppError(404, 'Không tìm thấy cộng đồng.');

    const viewerMem = viewerId ? groupRepo.getActiveMembership(groupId, viewerId) : undefined;
    if (group.privacy === 'PRIVATE' && !viewerMem) {
      throw new AppError(403, 'Nhóm riêng tư — chỉ thành viên mới được xem bài viết.');
    }

    const isAdmin = Boolean(viewerMem && viewerMem.role === 'ADMIN');

    let statuses: PostStatus[] = ['PUBLISHED'];
    if (isAdmin) {
      if (statusFilter === 'PENDING') statuses = ['PENDING'];
      else if (statusFilter === 'REMOVED') statuses = ['REMOVED'];
      else if (statusFilter === 'REJECTED') statuses = ['REJECTED'];
      else if (statusFilter === 'ALL') statuses = ['PUBLISHED', 'PENDING', 'REJECTED', 'REMOVED'];
      else statuses = ['PUBLISHED'];
    }

    const posts = contentRepo.listPostsByGroup(groupId, statuses);
    return posts.map((p) => {
      const reactions = contentRepo.getReactionsSummary(p.id, viewerId ?? undefined);
      return {
        ...p,
        reactions,
      };
    });
  },

  createPost(groupId: number, authorId: number, content: string) {
    const group = groupService.requireActiveGroup(groupId);
    const membership = groupService.requireActiveRole(groupId, authorId, ['ADMIN', 'USER']);

    const cleanContent = String(content ?? '').trim();
    if (!cleanContent) {
      throw new AppError(400, 'Nội dung bài viết không được để trống.');
    }

    const needsApproval = toBool(group.require_post_approval) && membership.role === 'USER';
    const status: PostStatus = needsApproval ? 'PENDING' : 'PUBLISHED';

    // BR-AUDIT-05: KHÔNG ghi audit_logs ở đây vì Trigger trg_posts_after_insert_audit tự động ghi POST_CREATED
    const created = contentRepo.createPost({
      group_id: groupId,
      author_id: authorId,
      content: cleanContent,
      status,
    });

    return {
      ...created,
      reactions: contentRepo.getReactionsSummary(created.id, authorId),
    };
  },

  updatePost(postId: number, actorId: number, content: string) {
    const post = contentRepo.findPostById(postId);
    if (!post || post.status === 'REMOVED') {
      throw new AppError(404, 'Không tìm thấy bài viết.');
    }
    groupService.requireActiveGroup(post.group_id);
    if (post.author_id !== actorId) {
      throw new AppError(403, 'Bạn chỉ có thể chỉnh sửa bài viết của chính mình.');
    }
    const cleanContent = String(content ?? '').trim();
    if (!cleanContent) throw new AppError(400, 'Nội dung bài viết không được để trống.');
    return contentRepo.updatePostContent(postId, cleanContent);
  },

  deletePost(postId: number, actorId: number) {
    const post = contentRepo.findPostById(postId);
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết.');
    groupService.requireActiveGroup(post.group_id);

    const membership = groupService.requireActiveRole(post.group_id, actorId, ['ADMIN', 'USER']);
    const isAdmin = membership.role === 'ADMIN';
    if (post.author_id !== actorId && !isAdmin) {
      throw new AppError(403, 'Bạn không có quyền xóa bài viết của thành viên khác.');
    }
    if (post.status === 'REMOVED') {
      return post;
    }

    // BR-POST-06: Xóa mềm sang REMOVED + Audit Log POST_REMOVED
    const db = getDb();
    return db.transaction(() => {
      const updated = contentRepo.updatePostStatus(postId, 'REMOVED');
      auditRepo.insert({
        actor_id: actorId,
        group_id: post.group_id,
        action: 'POST_REMOVED',
        target_type: 'POST',
        target_id: postId,
        details: { author_id: post.author_id, previous_status: post.status },
      });
      return updated;
    })();
  },

  moderatePost(postId: number, actorId: number, decision: 'APPROVE' | 'REJECT') {
    const post = contentRepo.findPostById(postId);
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết.');
    groupService.requireActiveGroup(post.group_id);
    groupService.requireActiveRole(post.group_id, actorId, ['ADMIN']);

    if (post.status !== 'PENDING') {
      throw new AppError(400, `Chỉ có thể xét duyệt bài viết đang ở trạng thái PENDING (hiện tại: ${post.status}).`);
    }

    const nextStatus: PostStatus = decision === 'APPROVE' ? 'PUBLISHED' : 'REJECTED';
    const db = getDb();
    return db.transaction(() => {
      const updated = contentRepo.updatePostStatus(postId, nextStatus, actorId);
      auditRepo.insert({
        actor_id: actorId,
        group_id: post.group_id,
        action: decision === 'APPROVE' ? 'POST_APPROVED' : 'POST_REJECTED',
        target_type: 'POST',
        target_id: postId,
        details: { author_id: post.author_id },
      });
      return updated;
    })();
  },

  // === COMMENTS (BR-CMT-01..04) ===

  listComments(postId: number, viewerId?: number | null) {
    const post = contentRepo.findPostById(postId);
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết.');
    const group = groupRepo.findById(post.group_id)!;
    if (group.privacy === 'PRIVATE') {
      if (!viewerId || !groupRepo.getActiveMembership(group.id, viewerId)) {
        throw new AppError(403, 'Nhóm riêng tư — chỉ thành viên mới được xem bình luận.');
      }
    }
    return contentRepo.listCommentsByPost(postId);
  },

  createComment(postId: number, authorId: number, input: { parent_id?: number | null; content?: string }) {
    const post = contentRepo.findPostById(postId);
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết.');
    groupService.requireActiveGroup(post.group_id);
    groupService.requireActiveRole(post.group_id, authorId, ['ADMIN', 'USER']);

    if (post.status !== 'PUBLISHED') {
      throw new AppError(400, 'Chỉ được bình luận trên bài viết đã xuất bản (PUBLISHED).');
    }

    const cleanContent = String(input.content ?? '').trim();
    if (!cleanContent) throw new AppError(400, 'Nội dung bình luận không được để trống.');

    let parentId: number | null = null;
    if (input.parent_id !== undefined && input.parent_id !== null && input.parent_id !== 0) {
      parentId = Number(input.parent_id);
      const parent = contentRepo.findCommentById(parentId);
      // BR-CMT-03: Kiểm tra bình luận cha tồn tại và thuộc CÙNG bài viết
      if (!parent || parent.post_id !== postId) {
        throw new AppError(400, 'Bình luận cha không tồn tại hoặc không thuộc cùng bài viết này.');
      }
    }

    return contentRepo.createComment({
      post_id: postId,
      author_id: authorId,
      parent_id: parentId,
      content: cleanContent,
    });
  },

  updateComment(commentId: number, actorId: number, content: string) {
    const comment = contentRepo.findCommentById(commentId);
    if (!comment || comment.status === 'REMOVED') {
      throw new AppError(404, 'Không tìm thấy bình luận.');
    }
    const post = contentRepo.findPostById(comment.post_id)!;
    groupService.requireActiveGroup(post.group_id);
    if (comment.author_id !== actorId) {
      throw new AppError(403, 'Bạn chỉ có thể sửa bình luận của chính mình.');
    }
    const cleanContent = String(content ?? '').trim();
    if (!cleanContent) throw new AppError(400, 'Nội dung bình luận không được để trống.');
    return contentRepo.updateCommentContent(commentId, cleanContent);
  },

  deleteComment(commentId: number, actorId: number) {
    const comment = contentRepo.findCommentById(commentId);
    if (!comment) throw new AppError(404, 'Không tìm thấy bình luận.');
    const post = contentRepo.findPostById(comment.post_id)!;
    groupService.requireActiveGroup(post.group_id);

    const membership = groupService.requireActiveRole(post.group_id, actorId, ['ADMIN', 'USER']);
    const isAdmin = membership.role === 'ADMIN';
    if (comment.author_id !== actorId && !isAdmin) {
      throw new AppError(403, 'Bạn không có quyền gỡ bình luận của thành viên khác.');
    }
    if (comment.status === 'REMOVED') return comment;

    // BR-CMT-04: Xóa mềm giữ nguyên nhánh bình luận con + ghi Audit Log COMMENT_REMOVED
    const db = getDb();
    return db.transaction(() => {
      const updated = contentRepo.softDeleteComment(commentId);
      auditRepo.insert({
        actor_id: actorId,
        group_id: post.group_id,
        action: 'COMMENT_REMOVED',
        target_type: 'COMMENT',
        target_id: commentId,
        details: { post_id: comment.post_id, author_id: comment.author_id },
      });
      return updated;
    })();
  },

  // === REACTIONS (BR-REACT-01..03) ===

  setReaction(postId: number, userId: number, reactionType: string) {
    const post = contentRepo.findPostById(postId);
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết.');
    groupService.requireActiveGroup(post.group_id);
    groupService.requireActiveRole(post.group_id, userId, ['ADMIN', 'USER']);

    if (post.status !== 'PUBLISHED') {
      throw new AppError(400, 'Chỉ được thả cảm xúc trên bài viết đã xuất bản (PUBLISHED).');
    }
    const cleanType = String(reactionType ?? '').trim().toUpperCase() as ReactionType;
    if (!VALID_REACTION_TYPES.includes(cleanType)) {
      throw new AppError(400, `Loại cảm xúc phải thuộc tập: ${VALID_REACTION_TYPES.join(', ')}.`);
    }

    contentRepo.upsertReaction(userId, postId, cleanType);
    return contentRepo.getReactionsSummary(postId, userId);
  },

  removeReaction(postId: number, userId: number) {
    const post = contentRepo.findPostById(postId);
    if (!post) throw new AppError(404, 'Không tìm thấy bài viết.');
    groupService.requireActiveGroup(post.group_id);
    groupService.requireActiveRole(post.group_id, userId, ['ADMIN', 'USER']);

    contentRepo.deleteReaction(userId, postId);
    return contentRepo.getReactionsSummary(postId, userId);
  },

  // === REPORTS (BR-RPT-01..06) ===

  createReport(
    groupId: number,
    reporterId: number,
    input: { post_id?: number | null; comment_id?: number | null; reason?: string; description?: string }
  ) {
    groupService.requireActiveGroup(groupId);
    groupService.requireActiveRole(groupId, reporterId, ['ADMIN', 'USER']);

    const postId = input.post_id ? Number(input.post_id) : null;
    const commentId = input.comment_id ? Number(input.comment_id) : null;

    // BR-RPT-02: Chỉ đúng 1 đối tượng (post_id XOR comment_id)
    if ((postId === null && commentId === null) || (postId !== null && commentId !== null)) {
      throw new AppError(400, 'Mỗi báo cáo chỉ được trỏ đến đúng một bài viết HOẶC một bình luận.');
    }

    if (postId !== null) {
      const post = contentRepo.findPostById(postId);
      if (!post || post.group_id !== groupId) {
        throw new AppError(404, 'Bài viết bị báo cáo không tồn tại trong nhóm này.');
      }
    }
    if (commentId !== null) {
      const cmt = contentRepo.findCommentById(commentId);
      if (!cmt) throw new AppError(404, 'Bình luận bị báo cáo không tồn tại.');
      const parentPost = contentRepo.findPostById(cmt.post_id);
      if (!parentPost || parentPost.group_id !== groupId) {
        throw new AppError(404, 'Bình luận bị báo cáo không thuộc nhóm này.');
      }
    }

    const reason = String(input.reason ?? '').trim();
    if (!reason) throw new AppError(400, 'Lý do báo cáo không được để trống.');

    return contentRepo.createReport({
      reporter_id: reporterId,
      group_id: groupId,
      post_id: postId,
      comment_id: commentId,
      reason,
      description: String(input.description ?? '').trim(),
    });
  },

  listReports(groupId: number, actorId: number, statusFilter?: string) {
    groupService.requireActiveRole(groupId, actorId, ['ADMIN']);
    return contentRepo.listReportsByGroup(groupId, statusFilter);
  },

  handleReport(
    groupId: number,
    reportId: number,
    actorId: number,
    input: { status?: 'RESOLVED' | 'DISMISSED'; resolution?: string; remove_content?: boolean; increment_violation?: boolean }
  ) {
    groupService.requireActiveGroup(groupId);
    groupService.requireActiveRole(groupId, actorId, ['ADMIN']);

    const report = contentRepo.findReportById(reportId);
    if (!report || report.group_id !== groupId) {
      throw new AppError(404, 'Không tìm thấy báo cáo vi phạm trong nhóm này.');
    }
    // BR-RPT-06: Chỉ xử lý report đang OPEN, không xử lý lặp lại
    if (report.status !== 'OPEN') {
      throw new AppError(400, `Báo cáo này đã được xử lý trước đó (${report.status}).`, 'REPORT_ALREADY_HANDLED');
    }

    const nextStatus = input.status === 'RESOLVED' ? 'RESOLVED' : input.status === 'DISMISSED' ? 'DISMISSED' : null;
    if (!nextStatus) {
      throw new AppError(400, 'Trạng thái xử lý phải là RESOLVED hoặc DISMISSED.');
    }

    const resolution = String(input.resolution ?? '').trim() || (nextStatus === 'RESOLVED' ? 'Xác nhận vi phạm.' : 'Không phát hiện vi phạm.');
    const shouldRemove = nextStatus === 'RESOLVED' && input.remove_content !== false;
    const shouldIncrementViolation = nextStatus === 'RESOLVED' && input.increment_violation !== false;

    const db = getDb();
    return db.transaction(() => {
      const updated = contentRepo.handleReport(reportId, nextStatus, resolution, actorId);

      let targetAuthorId: number | null = null;
      let actionTaken: string | null = null;

      if (report.post_id !== null) {
        const post = contentRepo.findPostById(report.post_id);
        if (post) {
          targetAuthorId = post.author_id;
          if (shouldRemove && post.status !== 'REMOVED') {
            contentRepo.updatePostStatus(post.id, 'REMOVED');
            actionTaken = 'POST_REMOVED';
          }
        }
      } else if (report.comment_id !== null) {
        const cmt = contentRepo.findCommentById(report.comment_id);
        if (cmt) {
          targetAuthorId = cmt.author_id;
          if (shouldRemove && cmt.status !== 'REMOVED') {
            contentRepo.softDeleteComment(cmt.id);
            actionTaken = 'COMMENT_REMOVED';
          }
        }
      }

      if (shouldIncrementViolation && targetAuthorId !== null) {
        userRepo.incrementViolationCount(targetAuthorId);
      }

      auditRepo.insert({
        actor_id: actorId,
        group_id: groupId,
        action: nextStatus === 'RESOLVED' ? 'REPORT_RESOLVED' : 'REPORT_DISMISSED',
        target_type: 'REPORT',
        target_id: reportId,
        details: {
          target_type: report.post_id !== null ? 'POST' : 'COMMENT',
          target_id: report.post_id ?? report.comment_id,
          action_taken: actionTaken,
          violation_incremented: Boolean(shouldIncrementViolation && targetAuthorId !== null),
          resolution,
        },
      });

      return updated;
    })();
  },

  // === AUDIT LOGS & DASHBOARD STATS ===

  listAuditLogs(groupId: number, actorId: number, actionFilter?: string) {
    groupService.requireActiveRole(groupId, actorId, ['ADMIN']);
    return auditRepo.listByGroup(groupId, actionFilter).map((row) => {
      let parsedDetails: Record<string, unknown> = {};
      try {
        parsedDetails = JSON.parse(row.details_json);
      } catch {
        parsedDetails = {};
      }
      return {
        ...row,
        details: parsedDetails,
      };
    });
  },

  getGroupStats(groupId: number, actorId: number) {
    groupService.requireActiveRole(groupId, actorId, ['ADMIN']);
    const stats = contentRepo.getGroupActivityStats(groupId);
    if (!stats) throw new AppError(404, 'Không tìm thấy nhóm.');
    return stats;
  },

  getGroupApprovalStats(groupId: number, actorId: number) {
    groupService.requireActiveRole(groupId, actorId, ['ADMIN']);
    return contentRepo.getApprovalStats(groupId);
  },

  getGroupDailyStats(groupId: number, actorId: number) {
    groupService.requireActiveRole(groupId, actorId, ['ADMIN']);
    return contentRepo.getDailyActivity(groupId);
  },
};
