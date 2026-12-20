import { DbInstance, writeAuditLog } from '../db/database';
import { GroupRole } from '../middleware/auth.middleware';
import { getActiveMembership, ROLE_RANK } from '../middleware/group-role.middleware';
import { AppError, nowIsoUtc, parsePagination } from '../utils/app-error';
import {
  AttachmentDto,
  getAttachmentsMapByPostIds,
  saveAttachmentsForTarget,
  validateAttachmentsInput,
} from './attachment.service';

export interface PostRow {
  id: number;
  group_id: number;
  author_id: number;
  content: string;
  status: 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'REMOVED';
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PostFeedRow extends PostRow {
  author_username: string;
  author_full_name: string;
  author_avatar_url: string | null;
  published_comment_count: number;
  like_count: number;
  love_count: number;
  haha_count: number;
  sad_count: number;
  angry_count: number;
  my_reaction: string | null;
}

function formatPost(row: PostFeedRow, attachments: AttachmentDto[] = []) {
  const totalReactions =
    row.like_count + row.love_count + row.haha_count + row.sad_count + row.angry_count;

  return {
    id: row.id,
    group_id: row.group_id,
    author_id: row.author_id,
    content: row.content,
    status: row.status,
    approved_by: row.approved_by,
    approved_at: row.approved_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    author: {
      id: row.author_id,
      username: row.author_username,
      full_name: row.author_full_name,
      avatar_url: row.author_avatar_url,
    },
    attachments: row.status === 'REMOVED' ? [] : attachments,
    comment_count: row.published_comment_count,
    reactions: {
      LIKE: row.like_count,
      LOVE: row.love_count,
      HAHA: row.haha_count,
      SAD: row.sad_count,
      ANGRY: row.angry_count,
      total: totalReactions,
    },
    my_reaction: row.my_reaction,
  };
}

function getPostWithMeta(db: DbInstance, postId: number, viewerUserId?: number) {
  const viewerParam = viewerUserId ?? -1;
  const row = db
    .prepare(`
      SELECT
        p.*,
        u.username AS author_username,
        u.full_name AS author_full_name,
        u.avatar_url AS author_avatar_url,
        (
          SELECT COUNT(*) FROM comments c
          WHERE c.post_id = p.id AND c.status = 'PUBLISHED'
        ) AS published_comment_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'LIKE'
        ) AS like_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'LOVE'
        ) AS love_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'HAHA'
        ) AS haha_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'SAD'
        ) AS sad_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'ANGRY'
        ) AS angry_count,
        (
          SELECT r.reaction_type FROM reactions r
          WHERE r.post_id = p.id AND r.user_id = ?
        ) AS my_reaction
      FROM posts p
      INNER JOIN users u ON u.id = p.author_id
      WHERE p.id = ?
    `)
    .get(viewerParam, postId) as PostFeedRow | undefined;

  if (!row) return null;
  const attMap = getAttachmentsMapByPostIds(db, [row.id]);
  return formatPost(row, attMap.get(row.id) ?? []);
}

export function listGroupPosts(
  db: DbInstance,
  groupId: number,
  query: { status?: unknown; page?: unknown; limit?: unknown },
  viewerUserId?: number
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
      throw new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để xem bài viết của nhóm riêng tư');
    }
    if (!viewerMembership) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Bạn cần là thành viên đang hoạt động để xem bài viết trong nhóm riêng tư'
      );
    }
  }

  const requestedStatus =
    typeof query.status === 'string' && query.status.trim() !== ''
      ? query.status.trim().toUpperCase()
      : 'PUBLISHED';

  if (requestedStatus !== 'PUBLISHED' && requestedStatus !== 'PENDING') {
    throw new AppError(400, 'BAD_REQUEST', 'status chỉ hỗ trợ PUBLISHED hoặc PENDING');
  }

  // Chỉ OWNER, ADMIN, MODERATOR mới được xem bài PENDING
  if (requestedStatus === 'PENDING') {
    if (viewerUserId === undefined) {
      throw new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để xem hàng đợi duyệt bài');
    }
    if (!viewerMembership || ROLE_RANK[viewerMembership.role] < ROLE_RANK.MODERATOR) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Chỉ OWNER, ADMIN hoặc MODERATOR mới được xem bài viết đang chờ duyệt (PENDING)'
      );
    }
  }

  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 100);

  const totalRow = db
    .prepare('SELECT COUNT(*) AS total FROM posts WHERE group_id = ? AND status = ?')
    .get(groupId, requestedStatus) as { total: number };

  const viewerParam = viewerUserId ?? -1;
  const rows = db
    .prepare(`
      SELECT
        p.*,
        u.username AS author_username,
        u.full_name AS author_full_name,
        u.avatar_url AS author_avatar_url,
        (
          SELECT COUNT(*) FROM comments c
          WHERE c.post_id = p.id AND c.status = 'PUBLISHED'
        ) AS published_comment_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'LIKE'
        ) AS like_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'LOVE'
        ) AS love_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'HAHA'
        ) AS haha_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'SAD'
        ) AS sad_count,
        (
          SELECT COUNT(*) FROM reactions r
          WHERE r.post_id = p.id AND r.reaction_type = 'ANGRY'
        ) AS angry_count,
        (
          SELECT r.reaction_type FROM reactions r
          WHERE r.post_id = p.id AND r.user_id = ?
        ) AS my_reaction
      FROM posts p
      INNER JOIN users u ON u.id = p.author_id
      WHERE p.group_id = ? AND p.status = ?
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ? OFFSET ?
    `)
    .all(viewerParam, groupId, requestedStatus, limit, offset) as PostFeedRow[];

  const attMap = getAttachmentsMapByPostIds(
    db,
    rows.map((r) => r.id)
  );

  return {
    items: rows.map((r) => formatPost(r, attMap.get(r.id) ?? [])),
    pagination: {
      page,
      limit,
      total: totalRow.total,
      total_pages: Math.ceil(totalRow.total / limit),
    },
  };
}

export function createPost(
  db: DbInstance,
  groupId: number,
  authorId: number,
  authorRole: GroupRole,
  contentRaw: unknown,
  attachmentsRaw?: unknown
) {
  const validatedFiles = validateAttachmentsInput(attachmentsRaw);
  const rawText = typeof contentRaw === 'string' ? contentRaw.trim() : '';
  const content = rawText.length > 0 ? rawText : validatedFiles.length > 0 ? '(Đính kèm tệp)' : '';

  if (content.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Nội dung bài viết không được để trống');
  }

  const group = db
    .prepare('SELECT id, require_post_approval, status FROM groups WHERE id = ?')
    .get(groupId) as
    | { id: number; require_post_approval: number; status: 'ACTIVE' | 'ARCHIVED' }
    | undefined;

  if (!group) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy nhóm');
  }

  if (group.status !== 'ACTIVE') {
    throw new AppError(409, 'CONFLICT', 'Không thể đăng bài trong nhóm đã lưu trữ (ARCHIVED)');
  }

  // Nếu nhóm bật duyệt bài và người đăng là MEMBER -> PENDING; OWNER/ADMIN/MODERATOR -> PUBLISHED
  const status: 'PENDING' | 'PUBLISHED' =
    group.require_post_approval === 1 && authorRole === 'MEMBER' ? 'PENDING' : 'PUBLISHED';

  const now = nowIsoUtc();

  // Trigger trg_posts_after_insert_audit sẽ tự động ghi Audit Log POST_CREATED;
  // tuyệt đối không ghi trùng POST_CREATED trong service.
  const createTx = db.transaction(() => {
    const insert = db
      .prepare(`
        INSERT INTO posts (
          group_id,
          author_id,
          content,
          status,
          approved_by,
          approved_at,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)
      `)
      .run(groupId, authorId, content, status, now, now);

    const postId = Number(insert.lastInsertRowid);
    if (validatedFiles.length > 0) {
      saveAttachmentsForTarget(db, {
        postId,
        uploaderId: authorId,
        files: validatedFiles,
        createdAt: now,
      });
    }
    return postId;
  });

  const postId = createTx();
  return getPostWithMeta(db, postId, authorId);
}

export function updatePost(
  db: DbInstance,
  postId: number,
  actorId: number,
  contentRaw: unknown
) {
  const content = typeof contentRaw === 'string' ? contentRaw.trim() : '';
  if (content.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Nội dung bài viết không được để trống');
  }

  const post = db
    .prepare('SELECT * FROM posts WHERE id = ?')
    .get(postId) as PostRow | undefined;

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
  }

  if (post.author_id !== actorId) {
    throw new AppError(403, 'FORBIDDEN', 'Chỉ tác giả mới có quyền chỉnh sửa nội dung bài viết');
  }

  if (post.status === 'REMOVED' || post.status === 'REJECTED') {
    throw new AppError(409, 'CONFLICT', `Không thể chỉnh sửa bài viết đang ở trạng thái ${post.status}`);
  }

  const now = nowIsoUtc();

  db.prepare(`
    UPDATE posts
    SET content = ?,
        updated_at = ?
    WHERE id = ?
  `).run(content, now, postId);

  return getPostWithMeta(db, postId, actorId);
}

export function deletePost(
  db: DbInstance,
  postId: number,
  actorId: number,
  actorRole: GroupRole
) {
  const post = db
    .prepare('SELECT * FROM posts WHERE id = ?')
    .get(postId) as PostRow | undefined;

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
  }

  if (post.status === 'REMOVED') {
    throw new AppError(409, 'CONFLICT', 'Bài viết đã bị xóa trước đó');
  }

  const isAuthor = post.author_id === actorId;
  const isModeratorOrAbove = ROLE_RANK[actorRole] >= ROLE_RANK.MODERATOR;

  if (!isAuthor && !isModeratorOrAbove) {
    throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền xóa bài viết này');
  }

  const now = nowIsoUtc();

  const deleteTx = db.transaction(() => {
    db.prepare(`
      UPDATE posts
      SET status = 'REMOVED',
          updated_at = ?
      WHERE id = ?
    `).run(now, postId);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: post.group_id,
      action: 'POST_REMOVED',
      target_type: 'POST',
      target_id: postId,
      details: {
        author_id: post.author_id,
        previous_status: post.status,
        removed_by_role: actorRole,
      },
      created_at: now,
    });
  });

  deleteTx();

  return getPostWithMeta(db, postId, actorId);
}

export function approvePost(db: DbInstance, postId: number, actorId: number) {
  const post = db
    .prepare('SELECT * FROM posts WHERE id = ?')
    .get(postId) as PostRow | undefined;

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
  }

  if (post.status !== 'PENDING') {
    throw new AppError(
      409,
      'CONFLICT',
      `Chỉ có thể duyệt bài viết đang ở trạng thái PENDING (hiện tại: ${post.status})`
    );
  }

  const now = nowIsoUtc();

  const approveTx = db.transaction(() => {
    db.prepare(`
      UPDATE posts
      SET status = 'PUBLISHED',
          approved_by = ?,
          approved_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(actorId, now, now, postId);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: post.group_id,
      action: 'POST_APPROVED',
      target_type: 'POST',
      target_id: postId,
      details: {
        author_id: post.author_id,
        previous_status: 'PENDING',
        new_status: 'PUBLISHED',
      },
      created_at: now,
    });
  });

  approveTx();
  return getPostWithMeta(db, postId, actorId);
}

export function rejectPost(db: DbInstance, postId: number, actorId: number) {
  const post = db
    .prepare('SELECT * FROM posts WHERE id = ?')
    .get(postId) as PostRow | undefined;

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
  }

  if (post.status !== 'PENDING') {
    throw new AppError(
      409,
      'CONFLICT',
      `Chỉ có thể từ chối bài viết đang ở trạng thái PENDING (hiện tại: ${post.status})`
    );
  }

  const now = nowIsoUtc();

  const rejectTx = db.transaction(() => {
    db.prepare(`
      UPDATE posts
      SET status = 'REJECTED',
          approved_by = ?,
          approved_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(actorId, now, now, postId);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: post.group_id,
      action: 'POST_REJECTED',
      target_type: 'POST',
      target_id: postId,
      details: {
        author_id: post.author_id,
        previous_status: 'PENDING',
        new_status: 'REJECTED',
      },
      created_at: now,
    });
  });

  rejectTx();
  return getPostWithMeta(db, postId, actorId);
}
