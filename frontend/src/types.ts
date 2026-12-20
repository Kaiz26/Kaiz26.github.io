export type GroupRole = 'OWNER' | 'ADMIN' | 'MODERATOR' | 'MEMBER';
export type MembershipStatus = 'ACTIVE' | 'LEFT' | 'BANNED';
export type GroupPrivacy = 'PUBLIC' | 'PRIVATE';
export type GroupStatus = 'ACTIVE' | 'ARCHIVED';
export type PostStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'REMOVED';
export type CommentStatus = 'PUBLISHED' | 'REMOVED';
export type ReactionType = 'LIKE' | 'LOVE' | 'HAHA' | 'SAD' | 'ANGRY';
export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';
export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export type DecisionType = 'AUTO' | 'MANUAL' | null;

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: string;
  message: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface UserProfile {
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

export interface AuthPayload {
  token: string;
  user: UserProfile;
}

export interface GroupSummary {
  id: number;
  name: string;
  description: string;
  privacy: GroupPrivacy;
  require_post_approval: boolean;
  created_by: number;
  status: GroupStatus;
  active_member_count: number;
  my_membership: {
    role: GroupRole;
    status: MembershipStatus;
  } | null;
  can_view_content?: boolean;
  created_at: string;
  updated_at: string;
}

export interface GroupMemberItem {
  id: number;
  group_id: number;
  user_id: number;
  role: GroupRole;
  status: MembershipStatus;
  joined_at: string;
  banned_at: string | null;
  banned_by: number | null;
  ban_reason: string | null;
  user: {
    id: number;
    username: string;
    full_name: string;
    email: string | null;
    birth_date: string | null;
    avatar_url: string | null;
    violation_count: number;
  };
}

export interface MembershipRow {
  id: number;
  group_id: number;
  user_id: number;
  role: GroupRole;
  status: MembershipStatus;
  joined_at: string;
  banned_at: string | null;
  banned_by: number | null;
  ban_reason: string | null;
}

export interface AutoApproveRule {
  id: number | null;
  group_id: number;
  is_enabled: boolean;
  min_account_age_days: number | null;
  max_violations: number | null;
  required_keyword: string | null;
  updated_at: string | null;
  updated_by: number | null;
}

export interface JoinRequestItem {
  id: number;
  group_id: number;
  user_id: number;
  answer_text: string;
  status: JoinRequestStatus;
  decision_type: DecisionType;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
  user?: {
    id: number;
    username: string;
    full_name: string;
    avatar_url: string | null;
    created_at: string;
    violation_count: number;
  };
}

export interface AutoApprovalEvaluation {
  rule_enabled: boolean;
  passed: boolean;
  failed_reasons: string[];
  account_age_days: number;
}

export interface JoinGroupResult {
  join_request: JoinRequestItem;
  membership: MembershipRow | null;
  evaluation?: AutoApprovalEvaluation;
}

export interface AttachmentItem {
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

export interface AttachmentUploadPayload {
  filename: string;
  mime_type: string;
  data_base64: string;
}

export interface ReactionCounts {
  LIKE: number;
  LOVE: number;
  HAHA: number;
  SAD: number;
  ANGRY: number;
  total: number;
}

export interface PostItem {
  id: number;
  group_id: number;
  author_id: number;
  content: string;
  status: PostStatus;
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  author: {
    id: number;
    username: string;
    full_name: string;
    avatar_url: string | null;
  };
  attachments?: AttachmentItem[];
  comment_count: number;
  reactions: ReactionCounts;
  my_reaction: ReactionType | null;
}

export interface CommentItem {
  id: number;
  post_id: number;
  author_id: number;
  parent_id: number | null;
  content: string;
  status: CommentStatus;
  created_at: string;
  updated_at: string;
  author: {
    id: number;
    username: string;
    full_name: string;
    avatar_url: string | null;
  };
  attachments?: AttachmentItem[];
  replies?: CommentItem[];
}

export interface PostCommentsResult {
  items: CommentItem[];
  tree: CommentItem[];
}

export interface ToggleReactionResult {
  post_id: number;
  action: 'ADDED' | 'UPDATED' | 'REMOVED';
  user_reaction: ReactionType | null;
  counts: ReactionCounts;
}

export interface ReportItem {
  id: number;
  reporter_id: number;
  group_id: number;
  post_id: number | null;
  comment_id: number | null;
  target_type?: 'POST' | 'COMMENT';
  reason: string;
  description: string;
  status: ReportStatus;
  resolution: string | null;
  handled_by: number | null;
  handled_at: string | null;
  created_at: string;
  reporter?: {
    id: number;
    username: string;
    full_name: string;
  };
  handler?: {
    id: number;
    username: string | null;
    full_name: string | null;
  } | null;
  target_preview?: {
    id: number | null;
    author_id: number | null;
    status: string | null;
    content: string | null;
  };
}

export interface ResolveReportResult {
  report: ReportItem;
  content_removed: boolean;
  violation_incremented: boolean;
}

export interface DailyPoint {
  date: string;
  count: number;
}

export interface GroupAnalyticsData {
  group_id: number;
  group_name: string;
  range_days: number;
  summary: {
    active_member_count: number;
    total_posts: number;
    published_post_count: number;
    pending_post_count: number;
    total_comments: number;
    published_comment_count: number;
    total_reactions: number;
    open_report_count: number;
    handled_report_count: number;
    last_activity_at: string | null;
  };
  posts_breakdown: Record<PostStatus, number>;
  reactions_breakdown: Record<ReactionType, number>;
  reports_summary: {
    open: number;
    resolved: number;
    dismissed: number;
    handled: number;
    total: number;
  };
  join_approvals: {
    auto_approved: number;
    manual_approved: number;
    manual_rejected: number;
    pending: number;
    total_approved: number;
    auto_approval_rate: number;
    manual_approval_rate: number;
  };
  daily: {
    new_members: DailyPoint[];
    posts: DailyPoint[];
    comments: DailyPoint[];
    reactions: DailyPoint[];
  };
}

export interface AuditLogItem {
  id: number;
  actor_id: number | null;
  group_id: number | null;
  action: string;
  target_type: string;
  target_id: number | null;
  details_json: string;
  details: Record<string, unknown>;
  created_at: string;
  actor: {
    id: number;
    username: string | null;
    full_name: string | null;
  } | null;
}

export type PageName =
  | 'auth'
  | 'dashboard'
  | 'groups'
  | 'group-detail'
  | 'group-admin'
  | 'profile';
