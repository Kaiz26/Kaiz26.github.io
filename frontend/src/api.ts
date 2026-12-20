import { clearAuth, getState } from './state';
import {
  ApiErrorResponse,
  ApiSuccessResponse,
  AttachmentUploadPayload,
  AuditLogItem,
  AuthPayload,
  AutoApproveRule,
  CommentItem,
  GroupAnalyticsData,
  GroupMemberItem,
  GroupPrivacy,
  GroupRole,
  GroupSummary,
  JoinGroupResult,
  JoinRequestItem,
  MembershipRow,
  PaginatedResult,
  PostCommentsResult,
  PostItem,
  ReactionType,
  ReportItem,
  ResolveReportResult,
  ToggleReactionResult,
  UserProfile,
} from './types';

const API_BASE_URL = '/api';

export class ApiError extends Error {
  public readonly status: number;
  public readonly errorCode: string;

  constructor(status: number, errorCode: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errorCode = errorCode;
  }
}

type UnauthorizedHandler = (message: string) => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler): void {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  skipAuthRedirect?: boolean;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | undefined | null>
): string {
  const url = `${API_BASE_URL}${path}`;
  if (!query) return url;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  const token = getState().token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let bodyStr: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    bodyStr = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: bodyStr,
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Không thể kết nối tới máy chủ Backend. Vui lòng kiểm tra server đang chạy.'
    );
  }

  let payload: ApiSuccessResponse<T> | ApiErrorResponse | null = null;
  try {
    payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || !payload.success) {
    const errorCode =
      payload && !payload.success ? payload.error : `HTTP_${response.status}`;
    const defaultMessage =
      response.status === 401
        ? 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại'
        : response.status === 403
          ? 'Bạn không có quyền thực hiện thao tác này'
          : response.status === 404
            ? 'Không tìm thấy tài nguyên yêu cầu'
            : response.status >= 500 && !payload
              ? 'Không thể kết nối tới Backend (http://localhost:3000). Hãy kiểm tra đã chạy "npm run dev" trong thư mục backend chưa.'
              : response.status >= 500
                ? 'Đã xảy ra lỗi hệ thống trên máy chủ'
                : 'Yêu cầu không hợp lệ';

    const message =
      payload && !payload.success && payload.message ? payload.message : defaultMessage;

    if (response.status === 401 && !options.skipAuthRedirect) {
      clearAuth();
      unauthorizedHandler?.(message);
    }

    throw new ApiError(response.status, errorCode, message);
  }

  return payload.data;
}

// =============================================================================
// Tập trung toàn bộ API endpoints khớp 1-1 với docs/API.md và Backend thực tế
// =============================================================================
export const api = {
  // --- Auth ---
  register(body: {
    username: string;
    email: string;
    password: string;
    full_name: string;
    birth_date?: string;
    bio?: string;
  }): Promise<AuthPayload> {
    return apiRequest<AuthPayload>('/auth/register', {
      method: 'POST',
      body,
      skipAuthRedirect: true,
    });
  },

  login(body: { email?: string; identifier?: string; password: string }): Promise<AuthPayload> {
    return apiRequest<AuthPayload>('/auth/login', {
      method: 'POST',
      body,
      skipAuthRedirect: true,
    });
  },

  logout(): Promise<{ message: string }> {
    return apiRequest<{ message: string }>('/auth/logout', {
      method: 'POST',
      skipAuthRedirect: true,
    });
  },

  getAuthMe(): Promise<UserProfile> {
    return apiRequest<UserProfile>('/auth/me', {
      skipAuthRedirect: true,
    });
  },

  // --- Users ---
  getMyProfile(): Promise<UserProfile> {
    return apiRequest<UserProfile>('/users/me');
  },

  updateMyProfile(body: {
    full_name?: string;
    bio?: string;
    avatar_url?: string | null;
    birth_date?: string | null;
    hide_email?: boolean;
    hide_birth_date?: boolean;
  }): Promise<UserProfile> {
    return apiRequest<UserProfile>('/users/me', {
      method: 'PATCH',
      body,
    });
  },

  getUserById(userId: number): Promise<UserProfile> {
    return apiRequest<UserProfile>(`/users/${userId}`);
  },

  // --- Groups & RBAC ---
  listGroups(query?: {
    search?: string;
    privacy?: GroupPrivacy | '';
    status?: 'ACTIVE' | 'ARCHIVED' | 'ALL';
    page?: number;
    limit?: number;
  }): Promise<PaginatedResult<GroupSummary>> {
    return apiRequest<PaginatedResult<GroupSummary>>('/groups', { query });
  },

  createGroup(body: {
    name: string;
    description?: string;
    privacy: GroupPrivacy;
    require_post_approval: boolean;
  }): Promise<GroupSummary> {
    return apiRequest<GroupSummary>('/groups', {
      method: 'POST',
      body,
    });
  },

  getGroupById(groupId: number): Promise<GroupSummary> {
    return apiRequest<GroupSummary>(`/groups/${groupId}`);
  },

  updateGroup(
    groupId: number,
    body: {
      name?: string;
      description?: string;
      privacy?: GroupPrivacy;
      require_post_approval?: boolean;
    }
  ): Promise<GroupSummary> {
    return apiRequest<GroupSummary>(`/groups/${groupId}`, {
      method: 'PATCH',
      body,
    });
  },

  archiveGroup(groupId: number): Promise<GroupSummary> {
    return apiRequest<GroupSummary>(`/groups/${groupId}`, {
      method: 'DELETE',
    });
  },

  listGroupMembers(
    groupId: number,
    status: 'ACTIVE' | 'LEFT' | 'BANNED' | 'ALL' = 'ACTIVE'
  ): Promise<GroupMemberItem[]> {
    return apiRequest<GroupMemberItem[]>(`/groups/${groupId}/members`, {
      query: { status },
    });
  },

  leaveGroup(groupId: number): Promise<MembershipRow> {
    return apiRequest<MembershipRow>(`/groups/${groupId}/leave`, {
      method: 'POST',
      body: {},
    });
  },

  changeMemberRole(
    groupId: number,
    userId: number,
    role: Exclude<GroupRole, 'OWNER'>
  ): Promise<MembershipRow> {
    return apiRequest<MembershipRow>(`/groups/${groupId}/members/${userId}/role`, {
      method: 'PATCH',
      body: { role },
    });
  },

  transferOwnership(
    groupId: number,
    newOwnerId: number
  ): Promise<{ previous_owner_id: number; new_owner_id: number; group_id: number }> {
    return apiRequest(`/groups/${groupId}/transfer-ownership`, {
      method: 'POST',
      body: { new_owner_id: newOwnerId },
    });
  },

  kickMember(groupId: number, userId: number, reason?: string): Promise<MembershipRow> {
    return apiRequest<MembershipRow>(`/groups/${groupId}/members/${userId}/kick`, {
      method: 'POST',
      body: reason ? { reason } : {},
    });
  },

  banMember(groupId: number, userId: number, banReason: string): Promise<MembershipRow> {
    return apiRequest<MembershipRow>(`/groups/${groupId}/members/${userId}/ban`, {
      method: 'POST',
      body: { ban_reason: banReason },
    });
  },

  unbanMember(groupId: number, userId: number): Promise<MembershipRow> {
    return apiRequest<MembershipRow>(`/groups/${groupId}/members/${userId}/unban`, {
      method: 'POST',
      body: {},
    });
  },

  // --- Join & Auto-Approval ---
  getGroupRules(groupId: number): Promise<AutoApproveRule> {
    return apiRequest<AutoApproveRule>(`/groups/${groupId}/rules`);
  },

  updateGroupRules(
    groupId: number,
    body: {
      is_enabled: boolean;
      min_account_age_days: number | null;
      max_violations: number | null;
      required_keyword: string | null;
    }
  ): Promise<AutoApproveRule> {
    return apiRequest<AutoApproveRule>(`/groups/${groupId}/rules`, {
      method: 'PATCH',
      body,
    });
  },

  requestJoinGroup(groupId: number, answerText: string): Promise<JoinGroupResult> {
    return apiRequest<JoinGroupResult>(`/groups/${groupId}/join`, {
      method: 'POST',
      body: { answer_text: answerText },
    });
  },

  listJoinRequests(
    groupId: number,
    query?: { status?: 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'; page?: number; limit?: number }
  ): Promise<PaginatedResult<JoinRequestItem>> {
    return apiRequest<PaginatedResult<JoinRequestItem>>(`/groups/${groupId}/join-requests`, {
      query,
    });
  },

  approveJoinRequest(groupId: number, requestId: number): Promise<JoinGroupResult> {
    return apiRequest<JoinGroupResult>(
      `/groups/${groupId}/join-requests/${requestId}/approve`,
      { method: 'POST', body: {} }
    );
  },

  rejectJoinRequest(groupId: number, requestId: number): Promise<JoinRequestItem> {
    return apiRequest<JoinRequestItem>(
      `/groups/${groupId}/join-requests/${requestId}/reject`,
      { method: 'POST', body: {} }
    );
  },

  // --- Posts ---
  listGroupPosts(
    groupId: number,
    query?: { status?: 'PUBLISHED' | 'PENDING'; page?: number; limit?: number }
  ): Promise<PaginatedResult<PostItem>> {
    return apiRequest<PaginatedResult<PostItem>>(`/groups/${groupId}/posts`, { query });
  },

  createPost(
    groupId: number,
    content: string,
    attachments?: AttachmentUploadPayload[]
  ): Promise<PostItem> {
    return apiRequest<PostItem>(`/groups/${groupId}/posts`, {
      method: 'POST',
      body:
        attachments && attachments.length > 0
          ? { content, attachments }
          : { content },
    });
  },

  updatePost(postId: number, content: string): Promise<PostItem> {
    return apiRequest<PostItem>(`/posts/${postId}`, {
      method: 'PATCH',
      body: { content },
    });
  },

  deletePost(postId: number): Promise<PostItem> {
    return apiRequest<PostItem>(`/posts/${postId}`, {
      method: 'DELETE',
    });
  },

  approvePost(postId: number): Promise<PostItem> {
    return apiRequest<PostItem>(`/posts/${postId}/approve`, {
      method: 'POST',
      body: {},
    });
  },

  rejectPost(postId: number): Promise<PostItem> {
    return apiRequest<PostItem>(`/posts/${postId}/reject`, {
      method: 'POST',
      body: {},
    });
  },

  // --- Comments ---
  listPostComments(postId: number): Promise<PostCommentsResult> {
    return apiRequest<PostCommentsResult>(`/posts/${postId}/comments`);
  },

  createComment(
    postId: number,
    content: string,
    parentId?: number | null,
    attachments?: AttachmentUploadPayload[]
  ): Promise<CommentItem> {
    const body: Record<string, unknown> = { content };
    if (parentId) body.parent_id = parentId;
    if (attachments && attachments.length > 0) body.attachments = attachments;
    return apiRequest<CommentItem>(`/posts/${postId}/comments`, {
      method: 'POST',
      body,
    });
  },

  updateComment(commentId: number, content: string): Promise<CommentItem> {
    return apiRequest<CommentItem>(`/comments/${commentId}`, {
      method: 'PATCH',
      body: { content },
    });
  },

  deleteComment(commentId: number): Promise<CommentItem> {
    return apiRequest<CommentItem>(`/comments/${commentId}`, {
      method: 'DELETE',
    });
  },

  // --- Reactions ---
  toggleReaction(postId: number, reactionType: ReactionType): Promise<ToggleReactionResult> {
    return apiRequest<ToggleReactionResult>(`/posts/${postId}/reactions/toggle`, {
      method: 'POST',
      body: { reaction_type: reactionType },
    });
  },

  // --- Reports ---
  createReport(body: {
    group_id?: number;
    post_id?: number;
    comment_id?: number;
    reason: string;
    description?: string;
  }): Promise<ReportItem> {
    return apiRequest<ReportItem>('/reports', {
      method: 'POST',
      body,
    });
  },

  listGroupReports(
    groupId: number,
    query?: { status?: 'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED'; page?: number; limit?: number }
  ): Promise<PaginatedResult<ReportItem>> {
    return apiRequest<PaginatedResult<ReportItem>>(`/groups/${groupId}/reports`, { query });
  },

  resolveReport(
    reportId: number,
    body: { resolution: string; remove_content?: boolean; increment_violation?: boolean }
  ): Promise<ResolveReportResult> {
    return apiRequest<ResolveReportResult>(`/reports/${reportId}/resolve`, {
      method: 'PATCH',
      body,
    });
  },

  dismissReport(reportId: number, resolution?: string): Promise<ReportItem> {
    return apiRequest<ReportItem>(`/reports/${reportId}/dismiss`, {
      method: 'PATCH',
      body: resolution ? { resolution } : {},
    });
  },

  // --- Analytics & Audit Logs ---
  getGroupAnalytics(groupId: number, days = 30): Promise<GroupAnalyticsData> {
    return apiRequest<GroupAnalyticsData>(`/groups/${groupId}/analytics`, {
      query: { days },
    });
  },

  listGroupAuditLogs(
    groupId: number,
    query?: { action?: string; page?: number; limit?: number }
  ): Promise<PaginatedResult<AuditLogItem>> {
    return apiRequest<PaginatedResult<AuditLogItem>>(`/groups/${groupId}/audit-logs`, {
      query,
    });
  },

  // --- Attachments ---
  async fetchAttachmentBlob(attachmentId: number): Promise<Blob> {
    const headers: Record<string, string> = {};
    const token = getState().token;
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/attachments/${attachmentId}`, { headers });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Không thể tải tệp đính kèm từ máy chủ');
    }

    if (!response.ok) {
      let message = 'Không thể tải tệp đính kèm';
      try {
        const errJson = (await response.json()) as ApiErrorResponse;
        if (errJson?.message) message = errJson.message;
      } catch {
        // Bỏ qua nếu không phải JSON
      }
      throw new ApiError(response.status, `HTTP_${response.status}`, message);
    }

    return response.blob();
  },
};
