import { DbInstance } from '../db/database';
import { AppError, nowIsoUtc } from '../utils/app-error';
import { formatPublicUser, formatSelfUser, SafeUserProfile, UserRow } from './auth.service';

export interface UpdateProfileInput {
  full_name?: unknown;
  bio?: unknown;
  avatar_url?: unknown;
  birth_date?: unknown;
  hide_email?: unknown;
  hide_birth_date?: unknown;
  // Các trường bị cấm tự sửa
  violation_count?: unknown;
  status?: unknown;
  role?: unknown;
  id?: unknown;
}

export function getMyProfile(db: DbInstance, userId: number): SafeUserProfile {
  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(userId) as UserRow | undefined;

  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  }

  return formatSelfUser(user);
}

export function updateMyProfile(
  db: DbInstance,
  userId: number,
  input: UpdateProfileInput
): SafeUserProfile {
  // Chặn rõ ràng mọi cố gắng tự sửa trường quản trị/hệ thống
  if (
    input.violation_count !== undefined ||
    input.status !== undefined ||
    input.role !== undefined ||
    input.id !== undefined
  ) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Không được phép tự chỉnh sửa violation_count, status hoặc các quyền quản trị'
    );
  }

  const existing = db
    .prepare('SELECT * FROM users WHERE id = ? AND status = ?')
    .get(userId, 'ACTIVE') as UserRow | undefined;

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  }

  let fullName = existing.full_name;
  if (input.full_name !== undefined) {
    if (typeof input.full_name !== 'string' || input.full_name.trim().length === 0) {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'full_name không được để trống');
    }
    fullName = input.full_name.trim();
  }

  let bio = existing.bio;
  if (input.bio !== undefined) {
    if (typeof input.bio !== 'string') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'bio phải là chuỗi ký tự');
    }
    bio = input.bio.trim();
  }

  let avatarUrl = existing.avatar_url;
  if (input.avatar_url !== undefined) {
    if (input.avatar_url === null || input.avatar_url === '') {
      avatarUrl = null;
    } else if (typeof input.avatar_url === 'string') {
      const trimmed = input.avatar_url.trim();
      const isHttpUrl = /^https?:\/\/.+/i.test(trimmed);
      const isSafeDataImage =
        /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
      if (!isHttpUrl && !isSafeDataImage) {
        throw new AppError(
          422,
          'UNPROCESSABLE_ENTITY',
          'avatar_url phải là đường dẫn http(s) hoặc ảnh tải lên hợp lệ (PNG/JPG/WEBP/GIF)'
        );
      }
      if (trimmed.length > 350_000) {
        throw new AppError(
          422,
          'UNPROCESSABLE_ENTITY',
          'Ảnh đại diện quá lớn, vui lòng chọn ảnh nhẹ hơn'
        );
      }
      avatarUrl = trimmed;
    } else {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'avatar_url không hợp lệ');
    }
  }

  let birthDate = existing.birth_date;
  if (input.birth_date !== undefined) {
    if (input.birth_date === null || input.birth_date === '') {
      birthDate = null;
    } else if (
      typeof input.birth_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(input.birth_date.trim())
    ) {
      birthDate = input.birth_date.trim();
    } else {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'birth_date phải có định dạng YYYY-MM-DD');
    }
  }

  let hideEmail = existing.hide_email;
  if (input.hide_email !== undefined) {
    if (typeof input.hide_email !== 'boolean') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'hide_email phải là kiểu boolean');
    }
    hideEmail = input.hide_email ? 1 : 0;
  }

  let hideBirthDate = existing.hide_birth_date;
  if (input.hide_birth_date !== undefined) {
    if (typeof input.hide_birth_date !== 'boolean') {
      throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'hide_birth_date phải là kiểu boolean');
    }
    hideBirthDate = input.hide_birth_date ? 1 : 0;
  }

  const now = nowIsoUtc();

  db.prepare(`
    UPDATE users
    SET full_name = ?,
        bio = ?,
        avatar_url = ?,
        birth_date = ?,
        hide_email = ?,
        hide_birth_date = ?,
        updated_at = ?
    WHERE id = ?
  `).run(fullName, bio, avatarUrl, birthDate, hideEmail, hideBirthDate, now, userId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow;
  return formatSelfUser(updated);
}

export function getUserProfileById(
  db: DbInstance,
  targetUserId: number,
  viewerUserId?: number
): SafeUserProfile {
  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(targetUserId) as UserRow | undefined;

  if (!user || user.status === 'DELETED') {
    throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy người dùng');
  }

  return formatPublicUser(user, viewerUserId);
}
