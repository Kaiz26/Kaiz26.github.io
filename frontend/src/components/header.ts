import { api } from '../api';
import { navigate } from '../router';
import { clearAuth, getState, toggleMobileMenu } from '../state';
import { createAvatar, el, roleLabel } from '../utils';
import { showToast } from './toast';

const PAGE_TITLES: Record<string, string> = {
  dashboard: 'Tổng quan & Nhật ký hoạt động',
  groups: 'Khám phá & Quản lý cộng đồng',
  'group-detail': 'Chi tiết cộng đồng & Bảng tin',
  'group-admin': 'Quản trị cộng đồng',
  profile: 'Hồ sơ cá nhân & Quyền riêng tư',
};

export function renderHeader(): HTMLElement {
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

  const right = el('div', { className: 'header-right' }, userChip, logoutBtn);

  return el('header', { className: 'top-header' }, left, right);
}
