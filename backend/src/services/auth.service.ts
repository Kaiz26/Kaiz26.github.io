import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { DbInstance } from '../db/database';
import { getJwtSecret } from '../middleware/auth.middleware';
import { AppError, nowIsoUtc, toBool } from '../utils/app-error';

const BCRYPT_SALT_ROUNDS = 10;

export interface UserRow {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  full_name: string;
  birth_date: string | null;
  avatar_url: string | null;
  bio: string;
  hide_email: number;
  hide_birth_date: number;
  violation_count: number;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  created_at: string;
  updated_at: string;
}

export interface SafeUserProfile {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  birth_date: string | null;
  avatar_url: string | null;
  bio: string;
  hide_email: boolean;
  hide_birth_date: boolean;
  violation_count: number;
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  created_at: string;
  updated_at: string;
}

export interface RegisterInput {
  username?: unknown;
  email?: unknown;
  password?: unknown;
  full_name?: unknown;
  birth_date?: unknown;
  avatar_url?: unknown;
  bio?: unknown;
}

export interface LoginInput {
  identifier?: unknown;
  email?: unknown;
  password?: unknown;
}

export function formatSelfUser(row: UserRow): SafeUserProfile {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    full_name: row.full_name,
    birth_date: row.birth_date,
    avatar_url: row.avatar_url,
    bio: row.bio,
    hide_email: toBool(row.hide_email),
    hide_birth_date: toBool(row.hide_birth_date),
    violation_count: row.violation_count,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function formatPublicUser(row: UserRow, viewerUserId?: number): SafeUserProfile {
  const isSelf = viewerUserId !== undefined && viewerUserId === row.id;
  const hideEmail = toBool(row.hide_email);
  const hideBirthDate = toBool(row.hide_birth_date);

  return {
    id: row.id,
    username: row.username,
    email: isSelf || !hideEmail ? row.email : null,
    full_name: row.full_name,
    birth_date: isSelf || !hideBirthDate ? row.birth_date : null,
    avatar_url: row.avatar_url,
    bio: row.bio,
    hide_email: hideEmail,
    hide_birth_date: hideBirthDate,
    violation_count: row.violation_count,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function signAccessToken(userId: number): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '7d') as SignOptions['expiresIn'];
  return jwt.sign({ user_id: userId }, getJwtSecret(), { expiresIn });
}

function validateBirthDate(birthDate: unknown): string | null {
  if (birthDate === undefined || birthDate === null || birthDate === '') {
    return null;
  }
  if (typeof birthDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate.trim())) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'birth_date phải có định dạng YYYY-MM-DD');
  }
  return birthDate.trim();
}

export function registerUser(db: DbInstance, input: RegisterInput) {
  const username = typeof input.username === 'string' ? input.username.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const fullName = typeof input.full_name === 'string' ? input.full_name.trim() : '';
  const bio = typeof input.bio === 'string' ? input.bio.trim() : '';
  const avatarUrl =
    input.avatar_url === undefined || input.avatar_url === null || input.avatar_url === ''
      ? null
      : typeof input.avatar_url === 'string'
        ? input.avatar_url.trim()
        : null;

  if (username.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
    throw new AppError(
      422,
      'UNPROCESSABLE_ENTITY',
      'username phải có ít nhất 3 ký tự và chỉ chứa chữ, số, dấu gạch dưới, dấu chấm hoặc gạch ngang'
    );
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Email không hợp lệ');
  }

  if (password.length < 6) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'Mật khẩu phải có ít nhất 6 ký tự');
  }

  if (fullName.length === 0) {
    throw new AppError(422, 'UNPROCESSABLE_ENTITY', 'full_name không được để trống');
  }

  const birthDate = validateBirthDate(input.birth_date);

  const existingUsername = db
    .prepare('SELECT id FROM users WHERE lower(username) = lower(?)')
    .get(username) as { id: number } | undefined;
  if (existingUsername) {
    throw new AppError(409, 'CONFLICT', 'Username đã được sử dụng');
  }

  const existingEmail = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
    .get(email) as { id: number } | undefined;
  if (existingEmail) {
    throw new AppError(409, 'CONFLICT', 'Email đã được đăng ký');
  }

  const passwordHash = bcrypt.hashSync(password, BCRYPT_SALT_ROUNDS);
  const now = nowIsoUtc();

  const insertResult = db
    .prepare(`
      INSERT INTO users (
        username,
        email,
        password_hash,
        full_name,
        birth_date,
        avatar_url,
        bio,
        hide_email,
        hide_birth_date,
        violation_count,
        status,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'ACTIVE', ?, ?)
    `)
    .run(username, email, passwordHash, fullName, birthDate, avatarUrl, bio, now, now);

  const createdUser = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(Number(insertResult.lastInsertRowid)) as UserRow;

  const token = signAccessToken(createdUser.id);

  return {
    token,
    user: formatSelfUser(createdUser),
  };
}

export function loginUser(db: DbInstance, input: LoginInput) {
  const rawIdentifier = input.identifier ?? input.email;
  const identifier = typeof rawIdentifier === 'string' ? rawIdentifier.trim() : '';
  const password = typeof input.password === 'string' ? input.password : '';

  if (!identifier || !password) {
    throw new AppError(400, 'BAD_REQUEST', 'Vui lòng nhập đầy đủ email/username và mật khẩu');
  }

  const user = identifier.includes('@')
    ? (db
        .prepare('SELECT * FROM users WHERE lower(email) = lower(?)')
        .get(identifier) as UserRow | undefined)
    : (db
        .prepare('SELECT * FROM users WHERE lower(username) = lower(?)')
        .get(identifier) as UserRow | undefined);

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Email/username hoặc mật khẩu không chính xác');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError(403, 'FORBIDDEN', 'Tài khoản đã bị tạm khóa hoặc ngừng hoạt động');
  }

  const isPasswordValid = bcrypt.compareSync(password, user.password_hash);
  if (!isPasswordValid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Email/username hoặc mật khẩu không chính xác');
  }

  const token = signAccessToken(user.id);

  return {
    token,
    user: formatSelfUser(user),
  };
}

export function getAuthenticatedUserProfile(db: DbInstance, userId: number): SafeUserProfile {
  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(userId) as UserRow | undefined;

  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không tồn tại hoặc không còn hoạt động');
  }

  return formatSelfUser(user);
}
