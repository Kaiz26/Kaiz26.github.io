import { GroupRole, GroupSummary, PageName, UserProfile } from './types';

const TOKEN_STORAGE_KEY = 'it3180_auth_token';

export interface AppState {
  token: string | null;
  currentUser: UserProfile | null;
  currentGroup: GroupSummary | null;
  currentPage: PageName;
  currentRole: GroupRole | null;
  managedGroups: GroupSummary[];
  mobileMenuOpen: boolean;
}

type StateListener = (state: AppState) => void;

const listeners = new Set<StateListener>();

const state: AppState = {
  token: sessionStorage.getItem(TOKEN_STORAGE_KEY),
  currentUser: null,
  currentGroup: null,
  currentPage: 'auth',
  currentRole: null,
  managedGroups: [],
  mobileMenuOpen: false,
};

function notify(): void {
  for (const listener of listeners) {
    listener(state);
  }
}

export function subscribeState(listener: StateListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getState(): Readonly<AppState> {
  return state;
}

export function isAuthenticated(): boolean {
  return Boolean(state.token && state.currentUser);
}

export function setAuth(token: string, user: UserProfile): void {
  state.token = token;
  state.currentUser = user;
  sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  notify();
}

export function setCurrentUser(user: UserProfile): void {
  state.currentUser = user;
  notify();
}

export function clearAuth(): void {
  state.token = null;
  state.currentUser = null;
  state.currentGroup = null;
  state.currentRole = null;
  state.managedGroups = [];
  state.mobileMenuOpen = false;
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  notify();
}

export function setCurrentPage(page: PageName): void {
  state.currentPage = page;
  state.mobileMenuOpen = false;
  notify();
}

export function setCurrentGroup(group: GroupSummary | null): void {
  state.currentGroup = group;
  // Chỉ dùng role từ response Backend cho mục đích hiển thị UI;
  // mọi thao tác thực tế đều do Backend kiểm tra RBAC từ DB.
  state.currentRole =
    group?.my_membership?.status === 'ACTIVE' ? group.my_membership.role : null;
  notify();
}

export function setManagedGroups(groups: GroupSummary[]): void {
  state.managedGroups = groups;
  notify();
}

export function toggleMobileMenu(force?: boolean): void {
  state.mobileMenuOpen = force ?? !state.mobileMenuOpen;
  notify();
}
