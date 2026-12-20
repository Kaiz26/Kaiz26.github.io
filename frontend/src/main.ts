import './styles.css';
import { api, setUnauthorizedHandler } from './api';
import { renderHeader } from './components/header';
import { createLoadingBox } from './components/loading';
import { closeModal } from './components/modal';
import { renderSidebar } from './components/sidebar';
import { showToast } from './components/toast';
import { renderAuthPage } from './pages/auth';
import { destroyDashboardCharts, renderDashboardPage } from './pages/dashboard';
import { renderGroupAdminPage } from './pages/group-admin';
import { renderGroupDetailPage } from './pages/group-detail';
import { renderGroupsPage } from './pages/groups';
import { renderProfilePage } from './pages/profile';
import { dispatchCurrentRoute, initRouter, navigate, RouteMatch } from './router';
import {
  clearAuth,
  getState,
  isAuthenticated,
  setCurrentGroup,
  setCurrentPage,
  setCurrentUser,
  setManagedGroups,
  subscribeState,
  toggleMobileMenu,
} from './state';
import { clearElement, el, hasMinRole } from './utils';

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Không tìm thấy phần tử gốc #app trong index.html');
}

let sidebarHost: HTMLElement | null = null;
let overlayHost: HTMLElement | null = null;
let headerHost: HTMLElement | null = null;
let pageHost: HTMLElement | null = null;

function refreshChrome(): void {
  if (!isAuthenticated() || !sidebarHost || !headerHost || !overlayHost) {
    return;
  }
  const state = getState();
  overlayHost.className = `sidebar-overlay${state.mobileMenuOpen ? ' open' : ''}`;

  clearElement(sidebarHost);
  sidebarHost.appendChild(renderSidebar());

  clearElement(headerHost);
  headerHost.appendChild(
    renderHeader(async () => {
      await refreshManagedGroups();
      await dispatchCurrentRoute();
    })
  );
}

function ensureAppShell(): HTMLElement {
  if (pageHost && appRoot && appRoot.contains(pageHost)) {
    refreshChrome();
    return pageHost;
  }

  clearElement(appRoot!);

  sidebarHost = el('div', {});
  overlayHost = el('div', {
    className: 'sidebar-overlay',
    on: { click: () => toggleMobileMenu(false) },
  });
  headerHost = el('div', {});
  pageHost = el('main', { className: 'page-content' });

  const mainArea = el('div', { className: 'main-area' }, headerHost, pageHost);
  const shell = el('div', { className: 'app-shell' }, sidebarHost, overlayHost, mainArea);

  appRoot!.appendChild(shell);
  refreshChrome();
  return pageHost;
}

function teardownAppShell(): void {
  sidebarHost = null;
  overlayHost = null;
  headerHost = null;
  pageHost = null;
}

/**
 * Tải danh sách nhóm mà người dùng hiện tại có vai trò MODERATOR trở lên
 * để phục vụ hiển thị menu điều hướng phù hợp (không thay thế RBAC Backend).
 */
async function refreshManagedGroups(): Promise<void> {
  if (!isAuthenticated()) {
    setManagedGroups([]);
    return;
  }

  try {
    const result = await api.listGroups({ status: 'ALL', limit: 100 });
    const managed = result.items.filter(
      (g) => g.my_membership?.status === 'ACTIVE' && hasMinRole(g.my_membership.role, 'MODERATOR')
    );
    setManagedGroups(managed);
  } catch {
    // Bỏ qua lỗi phụ khi tải menu shortcut
  }
}

async function handleRoute(match: RouteMatch): Promise<void> {
  closeModal();
  destroyDashboardCharts();
  setCurrentPage(match.page);

  if (match.page === 'auth') {
    teardownAppShell();
    renderAuthPage(
      appRoot!,
      match.tab === 'register' ? 'register' : 'login',
      refreshManagedGroups
    );
    return;
  }

  const contentContainer = ensureAppShell();

  if (match.page === 'groups') {
    setCurrentGroup(null);
    await renderGroupsPage(contentContainer, refreshManagedGroups);
    return;
  }

  if (match.page === 'profile') {
    await renderProfilePage(contentContainer);
    return;
  }

  if (match.page === 'group-detail' && match.groupId) {
    await renderGroupDetailPage(contentContainer, match.groupId, match.tab, refreshManagedGroups);
    return;
  }

  if (match.page === 'group-admin' && match.groupId) {
    await renderGroupAdminPage(contentContainer, match.groupId, match.tab, refreshManagedGroups);
    return;
  }

  if (match.page === 'dashboard') {
    await renderDashboardPage(contentContainer, match.groupId);
    return;
  }

  navigate('/groups');
}

async function bootstrap(): Promise<void> {
  setUnauthorizedHandler((message) => {
    showToast(message || 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại', 'warning');
    navigate('/login');
  });

  subscribeState(() => {
    refreshChrome();
  });

  // Khôi phục phiên đăng nhập khi tải lại trang và đồng bộ user từ Backend
  const existingToken = getState().token;
  if (existingToken) {
    clearElement(appRoot!);
    appRoot!.appendChild(
      el('div', { className: 'auth-page' }, createLoadingBox('Đang khôi phục phiên đăng nhập...'))
    );

    try {
      const user = await api.getAuthMe();
      setCurrentUser(user);
      await refreshManagedGroups();
    } catch {
      clearAuth();
    }
  }

  initRouter(handleRoute);
  await dispatchCurrentRoute();
}

void bootstrap();
