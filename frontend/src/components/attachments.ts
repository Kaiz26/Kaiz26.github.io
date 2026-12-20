import { api, ApiError } from '../api';
import { AttachmentItem, AttachmentUploadPayload } from '../types';
import { clearElement, el } from '../utils';
import { openModal } from './modal';
import { showToast } from './toast';

const MAX_FILES = 4;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ACCEPT_ATTR =
  '.png,.jpg,.jpeg,.webp,.gif,.pdf,.txt,.csv,.md,.json,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.7z';

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export interface AttachmentPickerHandle {
  button: HTMLButtonElement;
  fileInput: HTMLInputElement;
  chipsContainer: HTMLElement;
  hasFiles: () => boolean;
  getPayloads: () => Promise<AttachmentUploadPayload[]>;
  clear: () => void;
}

export function createAttachmentPicker(options?: {
  compact?: boolean;
  buttonText?: string;
}): AttachmentPickerHandle {
  const selectedFiles: File[] = [];

  const fileInput = el('input', {
    attrs: {
      type: 'file',
      multiple: 'true',
      accept: ACCEPT_ATTR,
    },
  });
  fileInput.style.display = 'none';

  const chipsContainer = el('div', { className: 'attachment-chips' });

  const renderChips = () => {
    clearElement(chipsContainer);
    chipsContainer.style.display = selectedFiles.length > 0 ? 'flex' : 'none';

    selectedFiles.forEach((file, idx) => {
      const icon = file.type.startsWith('image/') ? '🖼️' : '📄';
      const removeBtn = el('button', {
        className: 'attachment-chip-remove',
        text: '×',
        attrs: { type: 'button', title: 'Bỏ tệp này' },
        on: {
          click: () => {
            selectedFiles.splice(idx, 1);
            renderChips();
          },
        },
      });

      chipsContainer.appendChild(
        el(
          'span',
          { className: 'attachment-chip' },
          el('span', { text: `${icon} ${file.name} (${formatFileSize(file.size)})` }),
          removeBtn
        )
      );
    });
  };
  renderChips();

  fileInput.addEventListener('change', () => {
    const picked = Array.from(fileInput.files ?? []);
    fileInput.value = '';

    for (const file of picked) {
      if (selectedFiles.length >= MAX_FILES) {
        showToast(`Chỉ được đính kèm tối đa ${MAX_FILES} tệp mỗi lần`, 'warning');
        break;
      }
      if (file.size === 0) {
        showToast(`Tệp "${file.name}" rỗng`, 'error');
        continue;
      }
      if (file.size > MAX_BYTES) {
        showToast(`Tệp "${file.name}" vượt quá 5MB`, 'error');
        continue;
      }
      selectedFiles.push(file);
    }
    renderChips();
  });

  const button = el('button', {
    className: options?.compact ? 'btn btn-secondary btn-sm' : 'btn btn-secondary btn-sm',
    text: options?.buttonText ?? (options?.compact ? '📎' : '📎 Đính kèm ảnh / tệp'),
    attrs: {
      type: 'button',
      title: 'Đính kèm ảnh (PNG, JPG, WEBP, GIF) hoặc tài liệu (PDF, DOCX, XLSX, ZIP... tối đa 5MB)',
    },
    on: { click: () => fileInput.click() },
  });

  return {
    button,
    fileInput,
    chipsContainer,
    hasFiles: () => selectedFiles.length > 0,
    getPayloads: async () => {
      const payloads: AttachmentUploadPayload[] = [];
      for (const file of selectedFiles) {
        const dataUrl = await fileToDataUrl(file);
        payloads.push({
          filename: file.name,
          mime_type: file.type || 'application/octet-stream',
          data_base64: dataUrl,
        });
      }
      return payloads;
    },
    clear: () => {
      selectedFiles.length = 0;
      fileInput.value = '';
      renderChips();
    },
  };
}

/**
 * Hiển thị ảnh (tải qua Fetch + Bearer Token để bảo mật cả nhóm PRIVATE, không đưa JWT lên URL)
 * và tệp đính kèm có nút tải xuống.
 */
export function renderAttachmentsList(attachments: AttachmentItem[] | undefined): HTMLElement | null {
  if (!attachments || attachments.length === 0) {
    return null;
  }

  const images = attachments.filter((a) => a.is_image);
  const files = attachments.filter((a) => !a.is_image);
  const wrap = el('div', { className: 'attachments-wrap stack-sm' });

  if (images.length > 0) {
    const grid = el('div', { className: 'attachment-image-grid' });

    for (const imgAtt of images) {
      const card = el(
        'div',
        { className: 'attachment-image-card' },
        el('div', { className: 'text-sm text-muted', text: `Đang tải ${imgAtt.original_name}...` })
      );
      grid.appendChild(card);

      void api
        .fetchAttachmentBlob(imgAtt.id)
        .then((blob) => {
          const objectUrl = URL.createObjectURL(blob);
          const img = el('img', {
            className: 'attachment-thumb',
            attrs: { src: objectUrl, alt: imgAtt.original_name, loading: 'lazy' },
          });

          img.addEventListener('click', () => {
            const fullImg = el('img', {
              className: 'attachment-modal-img',
              attrs: { src: objectUrl, alt: imgAtt.original_name },
            });
            openModal({
              title: `${imgAtt.original_name} (${formatFileSize(imgAtt.file_size)})`,
              content: fullImg,
              hideFooter: true,
            });
          });

          clearElement(card);
          card.appendChild(img);
        })
        .catch(() => {
          clearElement(card);
          card.appendChild(
            el('div', {
              className: 'text-sm text-muted',
              text: `⚠️ Không thể tải ảnh ${imgAtt.original_name}`,
            })
          );
        });
    }

    wrap.appendChild(grid);
  }

  if (files.length > 0) {
    const fileList = el('div', { className: 'attachment-file-list' });

    for (const fileAtt of files) {
      const downloadBtn = el('button', {
        className: 'btn btn-secondary btn-sm',
        text: '⬇ Tải xuống',
        attrs: { type: 'button' },
      });

      downloadBtn.addEventListener('click', async () => {
        downloadBtn.disabled = true;
        downloadBtn.textContent = 'Đang tải...';
        try {
          const blob = await api.fetchAttachmentBlob(fileAtt.id);
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = objectUrl;
          link.download = fileAtt.original_name;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
        } catch (err) {
          showToast(
            err instanceof ApiError ? err.message : 'Không thể tải tệp xuống',
            'error'
          );
        } finally {
          downloadBtn.disabled = false;
          downloadBtn.textContent = '⬇ Tải xuống';
        }
      });

      fileList.appendChild(
        el(
          'div',
          { className: 'attachment-file-card' },
          el(
            'div',
            { className: 'attachment-file-info' },
            el('span', { className: 'attachment-file-name', text: `📄 ${fileAtt.original_name}` }),
            el('span', {
              className: 'text-sm text-muted',
              text: formatFileSize(fileAtt.file_size),
            })
          ),
          downloadBtn
        )
      );
    }

    wrap.appendChild(fileList);
  }

  return wrap;
}
