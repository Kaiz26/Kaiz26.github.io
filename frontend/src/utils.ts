import { GroupRole, ReactionType } from './types';

export const ROLE_RANK: Record<GroupRole, number> = {
  MEMBER: 1,
  MODERATOR: 2,
  ADMIN: 3,
  OWNER: 4,
};

export function hasMinRole(role: GroupRole | null | undefined, minRole: GroupRole): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[minRole];
}

export interface ElOptions {
  className?: string;
  id?: string;
  text?: string;
  attrs?: Record<string, string>;
  on?: Record<string, EventListener>;
}

/**
 * Helper tạo DOM element an toàn (dùng textContent, tuyệt đối không dùng innerHTML cho dữ liệu user).
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options?: ElOptions,
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);

  if (options?.className) {
    node.className = options.className;
  }
  if (options?.id) {
    node.id = options.id;
  }
  if (options?.text !== undefined) {
    node.textContent = options.text;
  }
  if (options?.attrs) {
    for (const [key, value] of Object.entries(options.attrs)) {
      node.setAttribute(key, value);
    }
  }
  if (options?.on) {
    for (const [event, handler] of Object.entries(options.on)) {
      node.addEventListener(event, handler);
    }
  }

  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string') {
      node.appendChild(document.createTextNode(child));
    } else {
      node.appendChild(child);
    }
  }

  return node;
}

export function clearElement(element: HTMLElement): void {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateOnly(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export function roleLabel(role: GroupRole): string {
  switch (role) {
    case 'OWNER':
      return 'Chủ sở hữu';
    case 'ADMIN':
      return 'Quản trị viên';
    case 'MODERATOR':
      return 'Kiểm duyệt viên';
    case 'MEMBER':
      return 'Thành viên';
  }
}

export function reactionMeta(type: ReactionType): { emoji: string; label: string } {
  switch (type) {
    case 'LIKE':
      return { emoji: '👍', label: 'Thích' };
    case 'LOVE':
      return { emoji: '❤️', label: 'Yêu thích' };
    case 'HAHA':
      return { emoji: '😄', label: 'Haha' };
    case 'SAD':
      return { emoji: '😢', label: 'Buồn' };
    case 'ANGRY':
      return { emoji: '😡', label: 'Phẫn nộ' };
  }
}

export const ALL_REACTIONS: ReactionType[] = ['LIKE', 'LOVE', 'HAHA', 'SAD', 'ANGRY'];

export function actionLabel(action: string): string {
  const labels: Record<string, string> = {
    GROUP_CREATED: 'Tạo nhóm',
    GROUP_UPDATED: 'Cập nhật nhóm',
    GROUP_ARCHIVED: 'Lưu trữ nhóm',
    MEMBER_ROLE_UPDATED: 'Đổi vai trò',
    OWNERSHIP_TRANSFERRED: 'Chuyển quyền sở hữu',
    MEMBER_KICKED: 'Kick thành viên',
    MEMBER_BANNED: 'Ban thành viên',
    MEMBER_UNBANNED: 'Unban thành viên',
    MEMBER_LEFT: 'Thành viên rời nhóm',
    AUTO_APPROVE_RULES_UPDATED: 'Cập nhật luật tự động duyệt',
    AUTO_APPROVE_MEMBER: 'Duyệt thành viên tự động',
    JOIN_REQUEST_AUTO_APPROVED: 'Duyệt thành viên tự động',
    JOIN_REQUEST_APPROVED: 'Duyệt yêu cầu thủ công',
    JOIN_REQUEST_REJECTED: 'Từ chối yêu cầu tham gia',
    POST_CREATED: 'Đăng bài viết (Trigger)',
    POST_APPROVED: 'Duyệt bài viết',
    POST_REJECTED: 'Từ chối bài viết',
    POST_REMOVED: 'Gỡ bài viết',
    COMMENT_REMOVED: 'Gỡ bình luận',
    REPORT_RESOLVED: 'Xử lý báo cáo vi phạm',
    REPORT_DISMISSED: 'Bác bỏ báo cáo',
  };
  return labels[action] ?? action;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function createAvatar(
  name: string,
  avatarUrl: string | null | undefined,
  size: 'sm' | 'md' | 'lg' = 'md'
): HTMLElement {
  const wrapper = el('div', { className: `avatar avatar-${size}` });
  const fallback = el('span', { className: 'avatar-fallback', text: getInitials(name) });

  const isValidAvatar =
    typeof avatarUrl === 'string' &&
    (/^https?:\/\//i.test(avatarUrl) ||
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(avatarUrl));

  if (isValidAvatar && avatarUrl) {
    const img = el('img', {
      className: 'avatar-img',
      attrs: { src: avatarUrl, alt: name, loading: 'lazy' },
    });
    img.addEventListener('error', () => {
      img.remove();
      wrapper.appendChild(fallback);
    });
    wrapper.appendChild(img);
  } else {
    wrapper.appendChild(fallback);
  }

  return wrapper;
}

export function createBadge(text: string, variant = 'neutral'): HTMLElement {
  return el('span', { className: `badge badge-${variant}`, text });
}
