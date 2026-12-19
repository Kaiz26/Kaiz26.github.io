import { el } from '../utils';

export interface ModalOptions {
  title: string;
  content: Node | string;
  confirmText?: string;
  cancelText?: string;
  confirmVariant?: 'primary' | 'danger' | 'success';
  hideFooter?: boolean;
  onConfirm?: () => void | boolean | Promise<void | boolean>;
}

let activeBackdrop: HTMLElement | null = null;

export function closeModal(): void {
  if (activeBackdrop) {
    activeBackdrop.remove();
    activeBackdrop = null;
  }
}

export function openModal(options: ModalOptions): void {
  closeModal();

  const closeBtn = el('button', {
    className: 'btn btn-ghost btn-sm',
    text: '✕',
    attrs: { type: 'button', 'aria-label': 'Đóng hộp thoại' },
    on: { click: () => closeModal() },
  });

  const bodyEl = el(
    'div',
    { className: 'modal-body' },
    typeof options.content === 'string'
      ? el('p', { text: options.content })
      : options.content
  );

  let footerEl: HTMLElement | null = null;
  if (!options.hideFooter) {
    const cancelBtn = el('button', {
      className: 'btn btn-secondary',
      text: options.cancelText ?? 'Hủy',
      attrs: { type: 'button' },
      on: { click: () => closeModal() },
    });

    const confirmBtn = el('button', {
      className: `btn btn-${options.confirmVariant ?? 'primary'}`,
      text: options.confirmText ?? 'Xác nhận',
      attrs: { type: 'button' },
    });

    confirmBtn.addEventListener('click', async () => {
      if (!options.onConfirm) {
        closeModal();
        return;
      }

      confirmBtn.disabled = true;
      cancelBtn.disabled = true;
      const originalText = confirmBtn.textContent;
      confirmBtn.textContent = 'Đang xử lý...';

      try {
        const result = await options.onConfirm();
        if (result !== false) {
          closeModal();
        }
      } finally {
        if (document.body.contains(confirmBtn)) {
          confirmBtn.disabled = false;
          cancelBtn.disabled = false;
          confirmBtn.textContent = originalText;
        }
      }
    });

    footerEl = el('div', { className: 'modal-footer' }, cancelBtn, confirmBtn);
  }

  const dialog = el(
    'div',
    { className: 'modal-dialog', attrs: { role: 'dialog', 'aria-modal': 'true' } },
    el(
      'div',
      { className: 'modal-header' },
      el('h3', { className: 'modal-title', text: options.title }),
      closeBtn
    ),
    bodyEl,
    footerEl
  );

  const backdrop = el('div', { className: 'modal-backdrop' }, dialog);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) {
      closeModal();
    }
  });

  activeBackdrop = backdrop;
  document.body.appendChild(backdrop);
}

export function confirmModal(options: {
  title: string;
  message: string;
  confirmText?: string;
  confirmVariant?: 'primary' | 'danger' | 'success';
  onConfirm: () => void | Promise<void>;
}): void {
  openModal({
    title: options.title,
    content: options.message,
    confirmText: options.confirmText ?? 'Xác nhận',
    confirmVariant: options.confirmVariant ?? 'danger',
    onConfirm: options.onConfirm,
  });
}
