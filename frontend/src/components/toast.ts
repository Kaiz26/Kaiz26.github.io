import { el } from '../utils';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

let container: HTMLElement | null = null;

function ensureContainer(): HTMLElement {
  if (!container || !document.body.contains(container)) {
    container = el('div', { className: 'toast-container' });
    document.body.appendChild(container);
  }
  return container;
}

export function showToast(message: string, type: ToastType = 'info', durationMs = 3600): void {
  const root = ensureContainer();

  const closeBtn = el('button', {
    className: 'btn btn-ghost btn-sm',
    text: '×',
    attrs: { type: 'button', 'aria-label': 'Đóng thông báo' },
    on: {
      click: () => toastEl.remove(),
    },
  });

  const toastEl = el(
    'div',
    { className: `toast toast-${type}` },
    el('span', { text: message }),
    closeBtn
  );

  root.appendChild(toastEl);

  window.setTimeout(() => {
    toastEl.remove();
  }, durationMs);
}
