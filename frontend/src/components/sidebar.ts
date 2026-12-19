import { navigate } from '../router';
import { getState, toggleMobileMenu } from '../state';
import { el, hasMinRole, roleLabel } from '../utils';

export function renderSidebar(): HTMLElement {
  const state = getState();
  const currentGroup = state.currentGroup;
  const canManageCurrentGroup = hasMinRole(state.currentRole, 'MODERATOR');
  const firstManagedGroup =
    (canManageCurrentGroup && currentGroup ? currentGroup : null) ??
    state.managedGroups[0] ??
    null;

  const navBtn = (label: string, path: string, active: boolean) =>
    el('button', {
      className: `nav-item${active ? ' active' : ''}`,
      text: label,
      attrs: { type: 'button' },
      on: {
        click: () => {
          toggleMobileMenu(false);
          navigate(path);
        },
      },
    });

  const mainItems: HTMLElement[] = [];

  if (firstManagedGroup) {
    mainItems.push(
      navBtn(
        '📊 Tổng quan',
        `/dashboard/${firstManagedGroup.id}`,
        state.currentPage === 'dashboard'
      )
    );
  }

  mainItems.push(
    navBtn('🌐 Khám phá cộng đồng', '/groups', state.currentPage === 'groups')
  );
  mainItems.push(
    navBtn('👤 Hồ sơ cá nhân', '/profile', state.currentPage === 'profile')
  );

  if (firstManagedGroup) {
    mainItems.push(
      navBtn(
        '🛡️ Quản trị cộng đồng',
        `/groups/${firstManagedGroup.id}/admin`,
        state.currentPage === 'group-admin'
      )
    );
  }

  const sections: HTMLElement[] = [
    el(
      'div',
      {},
      el('div', { className: 'sidebar-section-title', text: 'Điều hướng chính' }),
      el('div', { className: 'sidebar-list' }, ...mainItems)
    ),
  ];

  // Menu riêng khi đang xem một nhóm cụ thể (giữ group_id xuyên suốt)
  if (currentGroup) {
    const groupItems: HTMLElement[] = [
      navBtn(
        '📰 Bảng tin nhóm',
        `/groups/${currentGroup.id}`,
        state.currentPage === 'group-detail'
      ),
    ];

    if (canManageCurrentGroup) {
      groupItems.push(
        navBtn(
          '⚙️ Khu vực quản trị',
          `/groups/${currentGroup.id}/admin`,
          state.currentPage === 'group-admin'
        )
      );
      groupItems.push(
        navBtn(
          '📈 Thống kê & Audit Log',
          `/dashboard/${currentGroup.id}`,
          state.currentPage === 'dashboard'
        )
      );
    }

    sections.push(
      el(
        'div',
        {},
        el('div', {
          className: 'sidebar-section-title',
          text: `Nhóm: ${currentGroup.name}`,
        }),
        el('div', { className: 'sidebar-list' }, ...groupItems)
      )
    );
  }

  const footerText =
    currentGroup && state.currentRole
      ? `Vai trò hiện tại: ${roleLabel(state.currentRole)}`
      : 'Đồ án IT3180 — Cộng đồng trực tuyến';

  return el(
    'aside',
    { className: `sidebar${state.mobileMenuOpen ? ' open' : ''}` },
    el(
      'div',
      { className: 'sidebar-brand' },
      el('span', { className: 'brand-mark', text: 'CN' }),
      el('span', { text: 'Community Hub' })
    ),
    el('nav', { className: 'sidebar-nav' }, ...sections),
    el('div', { className: 'sidebar-footer', text: footerText })
  );
}
