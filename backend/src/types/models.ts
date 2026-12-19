export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'DELETED';
export type GroupPrivacy = 'PUBLIC' | 'PRIVATE';
export type GroupStatus = 'ACTIVE' | 'ARCHIVED';
export type MemberRole = 'ADMIN' | 'USER';
export type MemberStatus = 'ACTIVE' | 'LEFT' | 'BANNED';
export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type DecisionType = 'AUTO' | 'MANUAL';
export type PostStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'REMOVED';
export type CommentStatus = 'PUBLISHED' | 'REMOVED';
export type ReactionType = 'LIKE' | 'LOVE' | 'HAHA' | 'SAD' | 'ANGRY';
export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

export const SOLE_ADMIN_USERNAME = 'admin_tuyen';

export const ROLE_RANK: Record<MemberRole, number> = {
  ADMIN: 2,
  USER: 1,
};

export const VALID_REACTION_TYPES: readonly ReactionType[] = [
  'LIKE',
  'LOVE',
  'HAHA',
  'SAD',
  'ANGRY',
];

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
  status: UserStatus;
  created_at: string;
  updated_at: string;
}

export interface GroupRow {
  id: number;
  name: string;
  description: string;
  privacy: GroupPrivacy;
  require_post_approval: number;
  created_by: number;
  status: GroupStatus;
  created_at: string;
  updated_at: string;
}

export interface GroupMemberRow {
  id: number;
  group_id: number;
  user_id: number;
  role: MemberRole;
  status: MemberStatus;
  joined_at: string;
  banned_at: string | null;
  banned_by: number | null;
  ban_reason: string | null;
}

export interface AutoApproveRuleRow {
  id: number;
  group_id: number;
  is_enabled: number;
  min_account_age_days: number | null;
  max_violations: number | null;
  required_keyword: string | null;
  updated_at: string;
  updated_by: number | null;
}

export interface JoinRequestRow {
  id: number;
  group_id: number;
  user_id: number;
  answer_text: string;
  status: JoinRequestStatus;
  decision_type: DecisionType | null;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface PostRow {
  id: number;
  group_id: number;
  author_id: number;
  content: string;
  status: PostStatus;
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommentRow {
  id: number;
  post_id: number;
  author_id: number;
  parent_id: number | null;
  content: string;
  status: CommentStatus;
  created_at: string;
  updated_at: string;
}

export interface ReactionRow {
  id: number;
  user_id: number;
  post_id: number;
  reaction_type: ReactionType;
  created_at: string;
  updated_at: string;
}

export interface ReportRow {
  id: number;
  reporter_id: number;
  group_id: number;
  post_id: number | null;
  comment_id: number | null;
  reason: string;
  description: string;
  status: ReportStatus;
  resolution: string | null;
  handled_by: number | null;
  handled_at: string | null;
  created_at: string;
}

export interface AuditLogRow {
  id: number;
  actor_id: number | null;
  group_id: number | null;
  action: string;
  target_type: string;
  target_id: number | null;
  details_json: string;
  created_at: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, message: string, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function nowUtcIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function toBool(value: number | boolean): boolean {
  return value === 1 || value === true;
}
