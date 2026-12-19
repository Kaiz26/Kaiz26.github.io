import { el } from '../utils';

export function createLoadingBox(message = 'Đang tải dữ liệu...'): HTMLElement {
  return el(
    'div',
    { className: 'loading-box' },
    el('div', { className: 'spinner' }),
    el('div', { text: message })
  );
}

export function createEmptyState(
  title: string,
  description?: string,
  actionButton?: HTMLElement
): HTMLElement {
  return el(
    'div',
    { className: 'empty-state stack-sm' },
    el('strong', { text: title }),
    description ? el('p', { className: 'text-muted text-sm', text: description }) : null,
    actionButton ? el('div', {}, actionButton) : null
  );
}

export function createErrorState(message: string, onRetry?: () => void): HTMLElement {
  const retryBtn = onRetry
    ? el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Thử lại',
        attrs: { type: 'button' },
        on: { click: onRetry },
      })
    : null;

  return el(
    'div',
    { className: 'error-state stack-sm' },
    el('strong', { text: 'Không thể tải dữ liệu' }),
    el('p', { className: 'text-sm', text: message }),
    retryBtn ? el('div', {}, retryBtn) : null
  );
}
