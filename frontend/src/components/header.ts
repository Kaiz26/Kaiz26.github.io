import { api, ApiError } from '../api';
import { navigate } from '../router';
import { clearAuth, getState, setAuth, toggleMobileMenu } from '../state';
import { createAvatar, createBadge, el, roleLabel } from '../utils';
import { openModal } from './modal';
import { showToast } from './toast';

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Tổng quan & Nhật ký hoạt động',
  groups: 'Khám phá & Quản lý cộng đồng',
  'group-detail': 'Chi tiết cộng đồng & Bảng tin',
  'group-admin': 'Quản trị cộng đồng',
  profile: 'Hồ sơ cá nhân & Quyền riêng tư',
};

const DEMO_ACCOUNTS = [
  { email: 'owner@demo.local', label: 'Owner — owner@demo.local' },
  { email: 'admin@demo.local', label: 'Admin — admin@demo.local' },
  { email: 'moderator@demo.local', label: 'Moderator — moderator@demo.local' },
  { email: 'olduser@demo.local', label: 'User cũ (61 ngày) — olduser@demo.local' },
  { email: 'newuser@demo.local', label: 'User mới (1 ngày) — newuser@demo.local' },
  { email: 'violator@demo.local', label: 'Vi phạm (3 lần) — violator@demo.local' },
] as const;

const SCHEMA_TABLES: Array<{ name: string; desc: string; keys: string }> = [
  { name: 'users', desc: 'Tài khoản, hồ sơ, cờ ẩn email/ngày sinh, violation_count', keys: 'UNIQUE(username), UNIQUE(email), CHECK(violation_count >= 0)' },
  { name: 'groups', desc: 'Cộng đồng PUBLIC/PRIVATE, duyệt bài, trạng thái ACTIVE/ARCHIVED', keys: 'FK created_by -> users(id)' },
  { name: 'group_members', desc: 'Vai trò RBAC (OWNER/ADMIN/MODERATOR/MEMBER) & lịch sử ACTIVE/LEFT/BANNED', keys: 'UNIQUE(group_id, user_id), CHECK ban_reason khi BANNED' },
  { name: 'join_requests', desc: 'Yêu cầu tham gia & quyết định AUTO / MANUAL', keys: 'Partial UNIQUE(group_id, user_id) WHERE status = PENDING' },
  { name: 'auto_approve_rules', desc: 'Luật duyệt tự động: tuổi tài khoản, vi phạm tối đa, từ khóa', keys: 'UNIQUE(group_id) (1-1), CHECK >= 0' },
  { name: 'posts', desc: 'Bài viết PENDING / PUBLISHED / REJECTED / REMOVED', keys: 'FK group_id, author_id, approved_by' },
  { name: 'comments', desc: 'Bình luận đa cấp giữ cấu trúc khi xóa mềm REMOVED', keys: 'FK post_id, parent_id -> comments(id), CHECK(parent_id <> id)' },
  { name: 'reactions', desc: '5 cảm xúc: LIKE, LOVE, HAHA, SAD, ANGRY', keys: 'UNIQUE(user_id, post_id)' },
  { name: 'reports', desc: 'Báo cáo bài viết HOẶC bình luận (OPEN / RESOLVED / DISMISSED)', keys: 'CHECK loại trừ lẫn nhau post_id / comment_id' },
  { name: 'audit_logs', desc: 'Nhật ký kiểm toán chỉ ghi thêm (append-only, không CASCADE xóa)', keys: 'FK actor_id / group_id ON DELETE SET NULL' },
  { name: 'attachments', desc: 'Ảnh & tệp đính kèm cho bài viết hoặc bình luận', keys: 'CHECK loại trừ lẫn nhau post_id / comment_id, UNIQUE(stored_name)' },
];

function openSchemaModal(): void {
  const table = el(
    'table',
    { className: 'data-table' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', { text: 'Bảng (3NF)' }),
        el('th', { text: 'Vai trò' }),
        el('th', { text: 'Ràng buộc chính' })
      )
    ),
    el(
      'tbody',
      {},
      ...SCHEMA_TABLES.map((t) =>
        el(
          'tr',
          {},
          el('td', { className: 'mono', text: t.name }),
          el('td', { text: t.desc }),
          el('td', { className: 'text-sm text-muted', text: t.keys })
        )
      )
    )
  );

  const content = el(
    'div',
    { className: 'stack-md' },
    el(
      'div',
      { className: 'row' },
      createBadge('SQLite 3 • PRAGMA foreign_keys = ON', 'primary'),
      createBadge('11 Bảng 3NF', 'success'),
      createBadge('1 Trigger', 'info'),
      createBadge('1 View', 'warning')
    ),
    el('div', { className: 'table-wrap' }, table),
    el(
      'div',
      { className: 'card stack-sm' },
      el('div', {
        className: 'text-sm',
        text: '⚡ Trigger trg_posts_after_insert_audit: Tự động chèn Audit Log POST_CREATED ngay sau khi INSERT bài viết (Backend không ghi trùng).',
      }),
      el('div', {
        className: 'text-sm',
        text: '📊 View v_group_activity_stats: Tổng hợp thành viên ACTIVE, bài viết, bình luận, reactions, reports OPEN và last_activity_at bằng subquery độc lập (tránh nhân bản số liệu khi JOIN).',
      })
    )
  );

  openModal({
    title: 'Kiến trúc Cơ sở dữ liệu 3NF (database/schema.sql)',
    content,
    hideFooter: true,
  });
}

export function renderHeader(onAccountSwitched?: () => Promise<void>): HTMLElement {
  const state = getState();
  const user = state.currentUser;
  const pageTitle = PAGE_TITLES[state.currentPage] ?? 'Quản lý Cộng đồng';

  const subtitleText = state.currentGroup
    ? `Nhóm hiện tại: ${state.currentGroup.name}${state.currentRole ? ` (${roleLabel(state.currentRole)})` : ''}`
    : 'Hệ thống Quản lý Cộng đồng & Người dùng (IT3180)';

  const menuBtn = el('button', {
    className: 'mobile-menu-btn',
    text: '☰',
    attrs: { type: 'button', 'aria-label': 'Mở menu điều hướng' },
    on: { click: () => toggleMobileMenu() },
  });

  const left = el(
    'div',
    { className: 'header-left' },
    menuBtn,
    el(
      'div',
      {},
      el('div', { className: 'header-title', text: pageTitle }),
      el('div', { className: 'header-subtitle', text: subtitleText })
    )
  );

  // Dropdown chuyển nhanh giữa 6 tài khoản Demo (đăng nhập JWT thật qua Backend)
  const demoSelect = el(
    'select',
    {
      className: 'header-demo-select',
      attrs: { title: 'Đổi nhanh giữa 6 tài khoản demo bằng JWT thật (Demo123!)' },
    },
    el('option', { text: 'Đổi nhanh vai Demo...', attrs: { value: '' } }),
    ...DEMO_ACCOUNTS.map((acc) => {
      const opt = el('option', { text: acc.label, attrs: { value: acc.email } });
      if (user?.email?.toLowerCase() === acc.email.toLowerCase()) {
        opt.selected = true;
      }
      return opt;
    })
  );

  demoSelect.addEventListener('change', async () => {
    const email = demoSelect.value;
    if (!email || email.toLowerCase() === user?.email?.toLowerCase()) return;

    demoSelect.disabled = true;
    try {
      const res = await api.login({ email, password: 'Demo123!' });
      setAuth(res.token, res.user);
      showToast(`Đã chuyển sang tài khoản ${res.user.full_name} (@${res.user.username})`, 'success');
      if (onAccountSwitched) {
        await onAccountSwitched();
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Chuyển tài khoản thất bại', 'error');
      demoSelect.disabled = false;
    }
  });

  const schemaBtn = el('button', {
    className: 'btn btn-ghost btn-sm header-schema-btn',
    text: 'CSDL 3NF',
    attrs: { type: 'button', title: 'Xem kiến trúc 10 bảng 3NF, Trigger & View' },
    on: { click: openSchemaModal },
  });

  const logoutBtn = el('button', {
    className: 'btn btn-secondary btn-sm',
    text: 'Đăng xuất',
    attrs: { type: 'button' },
  });

  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try {
      await api.logout();
    } catch {
      // Logout stateless: vẫn dọn phiên đăng nhập phía client
    } finally {
      clearAuth();
      showToast('Đã đăng xuất khỏi hệ thống', 'info');
      navigate('/login');
    }
  });

  const userChip = user
    ? el(
        'div',
        {
          className: 'header-user',
          on: { click: () => navigate('/profile') },
        },
        createAvatar(user.full_name, user.avatar_url, 'sm'),
        el(
          'div',
          { className: 'header-user-info' },
          el('span', { className: 'header-user-name', text: user.full_name }),
          el('span', { className: 'header-user-username', text: `@${user.username}` })
        )
      )
    : null;

  const right = el(
    'div',
    { className: 'header-right' },
    demoSelect,
    schemaBtn,
    userChip,
    logoutBtn
  );

  return el('header', { className: 'top-header' }, left, right);
}
