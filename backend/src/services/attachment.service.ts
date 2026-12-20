import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DbInstance } from '../db/database';
import { getActiveMembership, ROLE_RANK } from '../middleware/group-role.middleware';
import { AppError, nowIsoUtc, toBool } from '../utils/app-error';

export const MAX_ATTACHMENTS_PER_ITEM = 4;
export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB mỗi tệp

const IMAGE_EXTENSIONS: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const FILE_EXTENSIONS: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
};

export interface AttachmentRow {
  id: number;
  post_id: number | null;
  comment_id: number | null;
  uploader_id: number;
  original_name: string;
  stored_name: string;
  mime_type: string;
  file_size: number;
  is_image: number;
  created_at: string;
}

export interface AttachmentDto {
  id: number;
  post_id: number | null;
  comment_id: number | null;
  original_name: string;
  mime_type: string;
  file_size: number;
  is_image: boolean;
  url: string;
  created_at: string;
}

export interface ValidatedAttachment {
  originalName: string;
  ext: string;
  mimeType: string;
  isImage: boolean;
  buffer: Buffer;
}

export function resolveUploadsDir(): string {
  if (process.env.UPLOADS_DIR && process.env.UPLOADS_DIR.trim().length > 0) {
    return path.resolve(process.env.UPLOADS_DIR);
  }
  return path.resolve(__dirname, '..', '..', '..', 'database', 'uploads');
}

export function formatAttachment(row: AttachmentRow): AttachmentDto {
  return {
    id: row.id,
    post_id: row.post_id,
    comment_id: row.comment_id,
    original_name: row.original_name,
    mime_type: row.mime_type,
    file_size: row.file_size,
    is_image: toBool(row.is_image),
    url: `/api/attachments/${row.id}`,
    created_at: row.created_at,
  };
}

export function validateAttachmentsInput(raw: unknown): ValidatedAttachment[] {
  if (raw === undefined || raw === null) {
    return [];
  }

  if (!Array.isArray(raw)) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'attachments phải là một mảng tệp đính kèm');
  }

  if (raw.length > MAX_ATTACHMENTS_PER_ITEM) {
    throw new AppError(
      422,
      'UNPROCESSABLE_ENTITY',
      `Mỗi bài viết hoặc bình luận chỉ được đính kèm tối đa ${MAX_ATTACHMENTS_PER_ITEM} tệp`
    );
  }

  const validated: ValidatedAttachment[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Định dạng tệp đính kèm không hợp lệ');
    }

    const record = item as Record<string, unknown>;
    const rawName = typeof record.filename === 'string' ? record.filename.trim() : '';
    const originalName = path.basename(rawName).slice(0, 180);

    if (!originalName) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Tên tệp đính kèm không được để trống');
    }

    const ext = path.extname(originalName).toLowerCase();
    const isImage = ext in IMAGE_EXTENSIONS;
    const safeMime = IMAGE_EXTENSIONS[ext] ?? FILE_EXTENSIONS[ext];

    if (!safeMime) {
      throw new AppError(
        422,
        'UNPROCESSABLE_ENTITY',
        `Định dạng tệp "${ext || originalName}" không được hỗ trợ. Chỉ chấp nhận ảnh (PNG, JPG, WEBP, GIF) và tài liệu (PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, CSV, ZIP...)`
      );
    }

    const rawData = typeof record.data_base64 === 'string' ? record.data_base64.trim() : '';
    if (!rawData) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', `Thiếu dữ liệu nội dung cho tệp "${originalName}"`);
    }

    // Chấp nhận cả chuỗi base64 thuần lẫn data URL (data:...;base64,...)
    const commaIdx = rawData.indexOf(',');
    const base64Payload =
      rawData.startsWith('data:') && commaIdx !== -1 ? rawData.slice(commaIdx + 1) : rawData;

    const buffer = Buffer.from(base64Payload, 'base64');
    if (buffer.length === 0) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', `Tệp "${originalName}" rỗng hoặc lỗi dữ liệu`);
    }
    if (buffer.length > MAX_ATTACHMENT_BYTES) {
      throw new AppError(
        422,
        'UNPROCESSABLE_ENTITY',
        `Tệp "${originalName}" vượt quá giới hạn tối đa 5MB`
      );
    }

    validated.push({
      originalName,
      ext,
      mimeType: safeMime,
      isImage,
      buffer,
    });
  }

  return validated;
}

export function saveAttachmentsForTarget(
  db: DbInstance,
  params: {
    postId?: number | null;
    commentId?: number | null;
    uploaderId: number;
    files: ValidatedAttachment[];
    createdAt?: string;
  }
): AttachmentDto[] {
  if (params.files.length === 0) {
    return [];
  }

  const uploadsDir = resolveUploadsDir();
  fs.mkdirSync(uploadsDir, { recursive: true });

  const createdAt = params.createdAt ?? nowIsoUtc();
  const writtenFilePaths: string[] = [];

  try {
    const insertStmt = db.prepare(`
      INSERT INTO attachments (
        post_id,
        comment_id,
        uploader_id,
        original_name,
        stored_name,
        mime_type,
        file_size,
        is_image,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const savedIds: number[] = [];

    for (const file of params.files) {
      const storedName = `${crypto.randomUUID()}${file.ext}`;
      const fullPath = path.join(uploadsDir, storedName);
      fs.writeFileSync(fullPath, file.buffer);
      writtenFilePaths.push(fullPath);

      const res = insertStmt.run(
        params.postId ?? null,
        params.commentId ?? null,
        params.uploaderId,
        file.originalName,
        storedName,
        file.mimeType,
        file.buffer.length,
        file.isImage ? 1 : 0,
        createdAt
      );
      savedIds.push(Number(res.lastInsertRowid));
    }

    const selectStmt = db.prepare('SELECT * FROM attachments WHERE id = ?');
    return savedIds.map((id) => formatAttachment(selectStmt.get(id) as AttachmentRow));
  } catch (err) {
    for (const filePath of writtenFilePaths) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // Bỏ qua lỗi dọn file phụ
      }
    }
    throw err;
  }
}

export function getAttachmentsMapByPostIds(
  db: DbInstance,
  postIds: number[]
): Map<number, AttachmentDto[]> {
  const map = new Map<number, AttachmentDto[]>();
  if (postIds.length === 0) return map;

  const placeholders = postIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`
      SELECT *
      FROM attachments
      WHERE post_id IN (${placeholders})
      ORDER BY id ASC
    `)
    .all(...postIds) as AttachmentRow[];

  for (const row of rows) {
    if (row.post_id === null) continue;
    const list = map.get(row.post_id) ?? [];
    list.push(formatAttachment(row));
    map.set(row.post_id, list);
  }
  return map;
}

export function getAttachmentsMapByCommentIds(
  db: DbInstance,
  commentIds: number[]
): Map<number, AttachmentDto[]> {
  const map = new Map<number, AttachmentDto[]>();
  if (commentIds.length === 0) return map;

  const placeholders = commentIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`
      SELECT *
      FROM attachments
      WHERE comment_id IN (${placeholders})
      ORDER BY id ASC
    `)
    .all(...commentIds) as AttachmentRow[];

  for (const row of rows) {
    if (row.comment_id === null) continue;
    const list = map.get(row.comment_id) ?? [];
    list.push(formatAttachment(row));
    map.set(row.comment_id, list);
  }
  return map;
}

export function getAttachmentForDownload(
  db: DbInstance,
  attachmentId: number,
  viewerUserId?: number
) {
  const row = db
    .prepare('SELECT * FROM attachments WHERE id = ?')
    .get(attachmentId) as AttachmentRow | undefined;

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy tệp đính kèm');
  }

  let groupId: number;
  let privacy: 'PUBLIC' | 'PRIVATE';
  let isVisiblePublicly = true;

  if (row.post_id !== null) {
    const postInfo = db
      .prepare(`
        SELECT p.group_id, p.status, g.privacy
        FROM posts p
        INNER JOIN groups g ON g.id = p.group_id
        WHERE p.id = ?
      `)
      .get(row.post_id) as
      | { group_id: number; status: string; privacy: 'PUBLIC' | 'PRIVATE' }
      | undefined;

    if (!postInfo || postInfo.status === 'REMOVED') {
      throw new AppError(404, 'NOT_FOUND', 'Nội dung chứa tệp đính kèm không còn tồn tại');
    }
    groupId = postInfo.group_id;
    privacy = postInfo.privacy;
    isVisiblePublicly = postInfo.status === 'PUBLISHED';
  } else {
    const commentInfo = db
      .prepare(`
        SELECT p.group_id, p.status AS post_status, c.status AS comment_status, g.privacy
        FROM comments c
        INNER JOIN posts p ON p.id = c.post_id
        INNER JOIN groups g ON g.id = p.group_id
        WHERE c.id = ?
      `)
      .get(row.comment_id!) as
      | {
          group_id: number;
          post_status: string;
          comment_status: string;
          privacy: 'PUBLIC' | 'PRIVATE';
        }
      | undefined;

    if (
      !commentInfo ||
      commentInfo.comment_status === 'REMOVED' ||
      commentInfo.post_status === 'REMOVED'
    ) {
      throw new AppError(404, 'NOT_FOUND', 'Nội dung chứa tệp đính kèm không còn tồn tại');
    }
    groupId = commentInfo.group_id;
    privacy = commentInfo.privacy;
    isVisiblePublicly = commentInfo.post_status === 'PUBLISHED';
  }

  const membership =
    viewerUserId !== undefined ? getActiveMembership(db, groupId, viewerUserId) : null;

  if (privacy === 'PRIVATE') {
    if (viewerUserId === undefined) {
      throw new AppError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập để xem tệp của nhóm riêng tư');
    }
    if (!membership) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền truy cập tệp trong nhóm riêng tư');
    }
  }

  if (!isVisiblePublicly) {
    if (!membership || ROLE_RANK[membership.role] < ROLE_RANK.MODERATOR) {
      throw new AppError(403, 'FORBIDDEN', 'Tệp thuộc bài viết chưa được xuất bản');
    }
  }

  const safeStoredName = path.basename(row.stored_name);
  const filePath = path.join(resolveUploadsDir(), safeStoredName);
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, 'NOT_FOUND', 'Tệp vật lý không còn tồn tại trên máy chủ');
  }

  return {
    filePath,
    original_name: row.original_name,
    mime_type: row.mime_type,
    is_image: toBool(row.is_image),
  };
}
