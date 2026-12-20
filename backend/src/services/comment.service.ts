import { DbInstance, writeAuditLog } from '../db/database';
import { GroupRole } from '../middleware/auth.middleware';
import { getActiveMembership, ROLE_RANK } from '../middleware/group-role.middleware';
import { AppError, nowIsoUtc, parsePositiveInt } from '../utils/app-error';
import {
  AttachmentDto,
  getAttachmentsMapByCommentIds,
  saveAttachmentsForTarget,
  validateAttachmentsInput,
} from './attachment.service';

interface CommentWithAuthorRow {
  id: number;
  post_id: number;
  author_id: number;
  parent_id: number | null;
  content: string;
  status: 'PUBLISHED' | 'REMOVED';
  created_at: string;
  updated_at: string;
  author_username: string;
  author_full_name: string;
  author_avatar_url: string | null;
}

export interface FormattedComment {
  id: number;
  post_id: number;
  author_id: number;
  parent_id: number | null;
  content: string;
  status: 'PUBLISHED' | 'REMOVED';
  created_at: string;
  updated_at: string;
  author: {
    id: number;
    username: string;
    full_name: string;
    avatar_url: string | null;
  };
  attachments: AttachmentDto[];
}

export interface CommentTreeNode extends FormattedComment {
  replies: CommentTreeNode[];
}

function formatComment(
  row: CommentWithAuthorRow,
  attachments: AttachmentDto[] = []
): FormattedComment {
  return {
    id: row.id,
    post_id: row.post_id,
    author_id: row.author_id,
    parent_id: row.parent_id,
    content: row.status === 'REMOVED' ? '[Bình luận đã bị xóa]' : row.content,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    author: {
      id: row.author_id,
      username: row.author_username,
      full_name: row.author_full_name,
      avatar_url: row.author_avatar_url,
    },
    attachments: row.status === 'REMOVED' ? [] : attachments,
  };
}

function buildCommentTree(items: FormattedComment[]): CommentTreeNode[] {
  const map = new Map<number, CommentTreeNode>();
  const roots: CommentTreeNode[] = [];

  for (const item of items) {
    map.set(item.id, { ...item, replies: [] });
  }

  for (const item of items) {
    const node = map.get(item.id)!;
    if (item.parent_id !== null && map.has(item.parent_id)) {
      map.get(item.parent_id)!.replies.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

export function listPostComments(db: DbInstance, postId: number, viewerUserId?: number) {
  const post = db
    .prepare(`
      SELECT p.id, p.group_id, p.status, g.privacy
      FROM posts p
      INNER JOIN groups g ON g.id = p.group_id
      WHERE p.id = ?
    `)
    .get(postId) as
    | {
        id: number;
        group_id: number;
        status: 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'REMOVED';
        privacy: 'PUBLIC' | 'PRIVATE';
      }
    | undefined;

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
  }

  const viewerMembership =
    viewerUserId !== undefined ? getActiveMembership(db, post.group_id, viewerUserId) : null;

  if (post.privacy === 'PRIVATE') {
    if (viewerUserId === undefined) {
      throw new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để xem bình luận nhóm riêng tư');
    }
    if (!viewerMembership) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Bạn cần là thành viên đang hoạt động để xem bình luận nhóm riêng tư'
      );
    }
  }

  if (post.status !== 'PUBLISHED') {
    const isMod = viewerMembership && ROLE_RANK[viewerMembership.role] >= ROLE_RANK.MODERATOR;
    if (!isMod) {
      throw new AppError(403, 'FORBIDDEN', 'Không thể xem bình luận của bài viết chưa xuất bản');
    }
  }

  const rows = db
    .prepare(`
      SELECT
        c.*,
        u.username AS author_username,
        u.full_name AS author_full_name,
        u.avatar_url AS author_avatar_url
      FROM comments c
      INNER JOIN users u ON u.id = c.author_id
      WHERE c.post_id = ?
      ORDER BY c.created_at ASC, c.id ASC
    `)
    .all(postId) as CommentWithAuthorRow[];

  const attMap = getAttachmentsMapByCommentIds(
    db,
    rows.map((r) => r.id)
  );
  const items = rows.map((r) => formatComment(r, attMap.get(r.id) ?? []));
  return {
    items,
    tree: buildCommentTree(items),
  };
}

export interface CreateCommentInput {
  content?: unknown;
  parent_id?: unknown;
  attachments?: unknown;
}

export function createComment(
  db: DbInstance,
  postId: number,
  authorId: number,
  input: CreateCommentInput
) {
  const validatedFiles = validateAttachmentsInput(input.attachments);
  const rawText = typeof input.content === 'string' ? input.content.trim() : '';
  const content = rawText.length > 0 ? rawText : validatedFiles.length > 0 ? '(Đính kèm tệp)' : '';

  if (content.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Nội dung bình luận không được để trống');
  }

  const post = db
    .prepare(`
      SELECT p.id, p.group_id, p.status, g.status AS group_status
      FROM posts p
      INNER JOIN groups g ON g.id = p.group_id
      WHERE p.id = ?
    `)
    .get(postId) as
    | {
        id: number;
        group_id: number;
        status: 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'REMOVED';
        group_status: 'ACTIVE' | 'ARCHIVED';
      }
    | undefined;

  if (!post) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bài viết');
  }

  if (post.group_status !== 'ACTIVE') {
    throw new AppError(409, 'CONFLICT', 'Không thể bình luận trong nhóm đã lưu trữ (ARCHIVED)');
  }

  if (post.status !== 'PUBLISHED') {
    throw new AppError(
      409,
      'CONFLICT',
      'Chỉ được bình luận trên bài viết đang ở trạng thái PUBLISHED'
    );
  }

  let parentId: number | null = null;
  if (input.parent_id !== undefined && input.parent_id !== null && input.parent_id !== '') {
    parentId = parsePositiveInt(input.parent_id, 'parent_id');
    const parent = db
      .prepare('SELECT id, post_id FROM comments WHERE id = ?')
      .get(parentId) as { id: number; post_id: number } | undefined;

    if (!parent) {
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bình luận cha');
    }

    if (parent.post_id !== postId) {
      throw new AppError(
        422,
        'UNPROCESSABLE_ENTITY',
        'Bình luận cha (parent_id) phải thuộc cùng bài viết'
      );
    }
  }

  const now = nowIsoUtc();

  const createTx = db.transaction(() => {
    const insert = db
      .prepare(`
        INSERT INTO comments (
          post_id,
          author_id,
          parent_id,
          content,
          status,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, 'PUBLISHED', ?, ?)
      `)
      .run(postId, authorId, parentId, content, now, now);

    const commentId = Number(insert.lastInsertRowid);
    const savedAttachments =
      validatedFiles.length > 0
        ? saveAttachmentsForTarget(db, {
            commentId,
            uploaderId: authorId,
            files: validatedFiles,
            createdAt: now,
          })
        : [];

    return { commentId, savedAttachments };
  });

  const { commentId, savedAttachments } = createTx();

  const created = db
    .prepare(`
      SELECT
        c.*,
        u.username AS author_username,
        u.full_name AS author_full_name,
        u.avatar_url AS author_avatar_url
      FROM comments c
      INNER JOIN users u ON u.id = c.author_id
      WHERE c.id = ?
    `)
    .get(commentId) as CommentWithAuthorRow;

  return formatComment(created, savedAttachments);
}

export function updateComment(
  db: DbInstance,
  commentId: number,
  actorId: number,
  contentRaw: unknown
) {
  const content = typeof contentRaw === 'string' ? contentRaw.trim() : '';
  if (content.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Nội dung bình luận không được để trống');
  }

  const comment = db
    .prepare('SELECT id, author_id, status FROM comments WHERE id = ?')
    .get(commentId) as
    | { id: number; author_id: number; status: 'PUBLISHED' | 'REMOVED' }
    | undefined;

  if (!comment) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bình luận');
  }

  if (comment.author_id !== actorId) {
    throw new AppError(403, 'FORBIDDEN', 'Chỉ tác giả mới có quyền chỉnh sửa bình luận này');
  }

  if (comment.status === 'REMOVED') {
    throw new AppError(409, 'CONFLICT', 'Không thể chỉnh sửa bình luận đã bị xóa');
  }

  const now = nowIsoUtc();

  db.prepare(`
    UPDATE comments
    SET content = ?,
        updated_at = ?
    WHERE id = ?
  `).run(content, now, commentId);

  const updated = db
    .prepare(`
      SELECT
        c.*,
        u.username AS author_username,
        u.full_name AS author_full_name,
        u.avatar_url AS author_avatar_url
      FROM comments c
      INNER JOIN users u ON u.id = c.author_id
      WHERE c.id = ?
    `)
    .get(commentId) as CommentWithAuthorRow;

  const attMap = getAttachmentsMapByCommentIds(db, [commentId]);
  return formatComment(updated, attMap.get(commentId) ?? []);
}

export function deleteComment(
  db: DbInstance,
  commentId: number,
  actorId: number,
  actorRole: GroupRole
) {
  const comment = db
    .prepare(`
      SELECT c.*, p.group_id
      FROM comments c
      INNER JOIN posts p ON p.id = c.post_id
      WHERE c.id = ?
    `)
    .get(commentId) as
    | {
        id: number;
        post_id: number;
        author_id: number;
        parent_id: number | null;
        content: string;
        status: 'PUBLISHED' | 'REMOVED';
        group_id: number;
      }
    | undefined;

  if (!comment) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy bình luận');
  }

  if (comment.status === 'REMOVED') {
    throw new AppError(409, 'CONFLICT', 'Bình luận đã bị xóa trước đó');
  }

  const isAuthor = comment.author_id === actorId;
  const isModeratorOrAbove = ROLE_RANK[actorRole] >= ROLE_RANK.MODERATOR;

  if (!isAuthor && !isModeratorOrAbove) {
    throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền xóa bình luận này');
  }

  const now = nowIsoUtc();

  const deleteTx = db.transaction(() => {
    // Xóa mềm để giữ nguyên cấu trúc cây hội thoại cho các bình luận con
    db.prepare(`
      UPDATE comments
      SET status = 'REMOVED',
          updated_at = ?
      WHERE id = ?
    `).run(now, commentId);

    writeAuditLog(db, {
      actor_id: actorId,
      group_id: comment.group_id,
      action: 'COMMENT_REMOVED',
      target_type: 'COMMENT',
      target_id: commentId,
      details: {
        post_id: comment.post_id,
        author_id: comment.author_id,
        removed_by_role: actorRole,
      },
      created_at: now,
    });
  });

  deleteTx();

  const updated = db
    .prepare(`
      SELECT
        c.*,
        u.username AS author_username,
        u.full_name AS author_full_name,
        u.avatar_url AS author_avatar_url
      FROM comments c
      INNER JOIN users u ON u.id = c.author_id
      WHERE c.id = ?
    `)
    .get(commentId) as CommentWithAuthorRow;

  return formatComment(updated);
}
