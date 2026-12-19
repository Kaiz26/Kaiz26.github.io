import bcrypt from 'bcryptjs';
import { AppError, toBool, type UserRow } from '../types/models';
import { userRepo } from '../repositories/userRepo';

const SALT_ROUNDS = 10;

export function serializeUser(user: UserRow, viewerId?: number | null) {
  const isSelf = viewerId !== undefined && viewerId !== null && viewerId === user.id;
  const hideEmail = toBool(user.hide_email);
  const hideBirthDate = toBool(user.hide_birth_date);

  return {
    id: user.id,
    username: user.username,
    // BR-PRIV-02 & BR-PRIV-03: Chủ tài khoản luôn xem được; người khác bị ẩn nếu bật cờ privacy
    email: isSelf || !hideEmail ? user.email : null,
    full_name: user.full_name,
    birth_date: isSelf || !hideBirthDate ? user.birth_date : null,
    avatar_url: user.avatar_url,
    bio: user.bio,
    hide_email: hideEmail,
    hide_birth_date: hideBirthDate,
    violation_count: user.violation_count,
    status: user.status,
    created_at: user.created_at,
    updated_at: user.updated_at,
  };
}

export const userService = {
  register(input: {
    username?: string;
    email?: string;
    password?: string;
    full_name?: string;
    birth_date?: string | null;
    bio?: string;
  }) {
    const username = String(input.username ?? '').trim();
    const email = String(input.email ?? '').trim().toLowerCase();
    const password = String(input.password ?? '');
    const fullName = String(input.full_name ?? '').trim();

    if (username.length < 3) {
      throw new AppError(400, 'Tên đăng nhập (username) phải có ít nhất 3 ký tự.');
    }
    if (!email.includes('@') || email.indexOf('@') < 1) {
      throw new AppError(400, 'Địa chỉ email không hợp lệ.');
    }
    if (password.length < 6) {
      throw new AppError(400, 'Mật khẩu phải có ít nhất 6 ký tự.');
    }
    if (!fullName) {
      throw new AppError(400, 'Họ và tên không được để trống.');
    }

    if (userRepo.findByUsername(username)) {
      throw new AppError(409, `Username "${username}" đã tồn tại.`, 'DUPLICATE_USERNAME');
    }
    if (userRepo.findByEmail(email)) {
      throw new AppError(409, `Email "${email}" đã được đăng ký.`, 'DUPLICATE_EMAIL');
    }

    const passwordHash = bcrypt.hashSync(password, SALT_ROUNDS);
    const created = userRepo.create({
      username,
      email,
      password_hash: passwordHash,
      full_name: fullName,
      birth_date: input.birth_date ? String(input.birth_date).trim() : null,
      bio: String(input.bio ?? '').trim(),
    });
    return serializeUser(created, created.id);
  },

  login(input: { identifier?: string; email?: string; password?: string }) {
    const identifier = String(input.identifier ?? input.email ?? '').trim();
    const password = String(input.password ?? '');

    if (!identifier || !password) {
      throw new AppError(400, 'Vui lòng nhập email/username và mật khẩu.');
    }

    const user = identifier.includes('@')
      ? userRepo.findByEmail(identifier)
      : userRepo.findByUsername(identifier);

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      throw new AppError(401, 'Email/username hoặc mật khẩu không đúng.', 'INVALID_CREDENTIALS');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppError(403, `Tài khoản đang ở trạng thái ${user.status}, không thể đăng nhập.`, 'ACCOUNT_INACTIVE');
    }

    return { user, serialized: serializeUser(user, user.id) };
  },

  getProfile(userId: number, viewerId?: number | null) {
    const user = userRepo.findById(userId);
    if (!user) {
      throw new AppError(404, 'Không tìm thấy người dùng.', 'USER_NOT_FOUND');
    }
    return serializeUser(user, viewerId);
  },

  listUsers(viewerId?: number | null) {
    return userRepo.listAll().map((u) => serializeUser(u, viewerId));
  },

  updateMyProfile(
    userId: number,
    input: { full_name?: string; birth_date?: string | null; avatar_url?: string | null; bio?: string }
  ) {
    if (input.full_name !== undefined && !String(input.full_name).trim()) {
      throw new AppError(400, 'Họ và tên không được để trống.');
    }
    const updated = userRepo.updateProfile(userId, {
      full_name: input.full_name !== undefined ? String(input.full_name).trim() : undefined,
      birth_date:
        input.birth_date !== undefined ? (input.birth_date ? String(input.birth_date).trim() : null) : undefined,
      avatar_url:
        input.avatar_url !== undefined ? (input.avatar_url ? String(input.avatar_url).trim() : null) : undefined,
      bio: input.bio !== undefined ? String(input.bio).trim() : undefined,
    });
    return serializeUser(updated, userId);
  },

  updateMyPrivacy(userId: number, input: { hide_email?: boolean; hide_birth_date?: boolean }) {
    const updated = userRepo.updatePrivacy(userId, {
      hide_email: input.hide_email !== undefined ? Boolean(input.hide_email) : undefined,
      hide_birth_date: input.hide_birth_date !== undefined ? Boolean(input.hide_birth_date) : undefined,
    });
    return serializeUser(updated, userId);
  },
};
