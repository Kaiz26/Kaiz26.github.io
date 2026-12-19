import { isAuthenticated } from './state';
import { PageName } from './types';

export interface RouteMatch {
  page: PageName;
  groupId?: number;
  tab?: string;
}

type RouteHandler = (match: RouteMatch) => void | Promise<void>;

let routeHandler: RouteHandler | null = null;

export function parseHash(hash: string): RouteMatch {
  const cleaned = hash.replace(/^#/, '').trim() || '/groups';
  const [pathPart, queryPart] = cleaned.split('?');
  const params = new URLSearchParams(queryPart ?? '');
  const tab = params.get('tab') ?? undefined;

  if (pathPart === '/login' || pathPart === '/register' || pathPart === '/auth') {
    return { page: 'auth', tab: pathPart === '/register' ? 'register' : 'login' };
  }

  if (pathPart === '/profile') {
    return { page: 'profile' };
  }

  if (pathPart === '/groups' || pathPart === '/') {
    return { page: 'groups' };
  }

  const adminMatch = pathPart.match(/^\/groups\/(\d+)\/admin$/);
  if (adminMatch) {
    return { page: 'group-admin', groupId: Number(adminMatch[1]), tab };
  }

  const detailMatch = pathPart.match(/^\/groups\/(\d+)$/);
  if (detailMatch) {
    return { page: 'group-detail', groupId: Number(detailMatch[1]), tab };
  }

  const dashGroupMatch = pathPart.match(/^\/dashboard\/(\d+)$/);
  if (dashGroupMatch) {
    return { page: 'dashboard', groupId: Number(dashGroupMatch[1]) };
  }

  if (pathPart === '/dashboard') {
    return { page: 'dashboard' };
  }

  return { page: 'groups' };
}

export function navigate(path: string): void {
  const target = path.startsWith('#') ? path : `#${path}`;
  if (window.location.hash === target) {
    void dispatchCurrentRoute();
    return;
  }
  window.location.hash = target;
}

export async function dispatchCurrentRoute(): Promise<void> {
  if (!routeHandler) return;

  const match = parseHash(window.location.hash);

  // Bảo vệ toàn bộ các trang yêu cầu đăng nhập
  if (!isAuthenticated() && match.page !== 'auth') {
    window.location.hash = '#/login';
    return;
  }

  // Đã đăng nhập thì không đứng ở màn hình login
  if (isAuthenticated() && match.page === 'auth') {
    window.location.hash = '#/groups';
    return;
  }

  await routeHandler(match);
}

export function initRouter(handler: RouteHandler): void {
  routeHandler = handler;
  window.addEventListener('hashchange', () => {
    void dispatchCurrentRoute();
  });
}
