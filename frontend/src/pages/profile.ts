import { api, ApiError } from '../api';
import { createErrorState, createLoadingBox } from '../components/loading';
import { showToast } from '../components/toast';
import { setCurrentUser } from '../state';
import { UserProfile } from '../types';
import {
  clearElement,
  createAvatar,
  createBadge,
  el,
  formatDateOnly,
  formatDateTime,
} from '../utils';

export async function renderProfilePage(container: HTMLElement): Promise<void> {
  clearElement(container);
  container.appendChild(createLoadingBox('Đang tải hồ sơ cá nhân...'));

  const load = async () => {
    clearElement(container);
    container.appendChild(createLoadingBox('Đang tải hồ sơ cá nhân...'));

    try {
      const profile = await api.getMyProfile();
      setCurrentUser(profile);
      renderLoadedProfile(container, profile);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể tải hồ sơ cá nhân';
      clearElement(container);
      container.appendChild(createErrorState(msg, () => void load()));
    }
  };

  await load();
}

function renderLoadedProfile(container: HTMLElement, profile: UserProfile): void {
  clearElement(container);

  const summaryHost = el('div', { className: 'card stack-md' });

  const renderSummary = (user: UserProfile) => {
    clearElement(summaryHost);
    summaryHost.append(
      el(
        'div',
        { className: 'row' },
        createAvatar(user.full_name, user.avatar_url, 'lg'),
        el(
          'div',
          { className: 'stack-sm' },
          el(
            'div',
            { className: 'row' },
            el('h2', { text: user.full_name }),
            createBadge(user.status, user.status === 'ACTIVE' ? 'success' : 'danger')
          ),
          el('div', { className: 'text-muted', text: `@${user.username} • ID #${user.id}` }),
          el('p', { text: user.bio || 'Chưa cập nhật giới thiệu bản thân.' })
        )
      ),
      el(
        'div',
        { className: 'grid-3' },
        el(
          'div',
          { className: 'kpi-card' },
          el('div', { className: 'kpi-label', text: 'Email cá nhân' }),
          el('div', { text: user.email ?? 'Đã ẩn' }),
          el('div', {
            className: 'kpi-sub',
            text: user.hide_email ? 'Đang ẩn với người khác' : 'Hiển thị công khai',
          })
        ),
        el(
          'div',
          { className: 'kpi-card' },
          el('div', { className: 'kpi-label', text: 'Ngày sinh' }),
          el('div', { text: formatDateOnly(user.birth_date) }),
          el('div', {
            className: 'kpi-sub',
            text: user.hide_birth_date ? 'Đang ẩn với người khác' : 'Hiển thị công khai',
          })
        ),
        el(
          'div',
          { className: 'kpi-card' },
          el('div', { className: 'kpi-label', text: 'Số lần vi phạm' }),
          el('div', {
            className: 'kpi-value',
            text: String(user.violation_count),
          }),
          el('div', {
            className: 'kpi-sub',
            text: `Tham gia từ ${formatDateTime(user.created_at)}`,
          })
        )
      )
    );
  };

  renderSummary(profile);

  // --- Form chỉnh sửa hồ sơ & quyền riêng tư (không cho sửa violation_count / status) ---
  const fullNameInput = el('input', {
    className: 'form-input',
    attrs: { type: 'text', required: 'true', value: profile.full_name },
  });
  const bioInput = el('textarea', {
    className: 'form-textarea',
    attrs: { placeholder: 'Giới thiệu ngắn về bạn...' },
  });
  bioInput.value = profile.bio ?? '';

  const avatarInput = el('input', {
    className: 'form-input',
    attrs: {
      type: 'url',
      placeholder: 'https://example.local/avatar.png',
      value: profile.avatar_url ?? '',
    },
  });

  const birthDateInput = el('input', {
    className: 'form-input',
    attrs: { type: 'date', value: profile.birth_date ?? '' },
  });

  const hideEmailCheckbox = el('input', { attrs: { type: 'checkbox' } });
  hideEmailCheckbox.checked = profile.hide_email;

  const hideBirthCheckbox = el('input', { attrs: { type: 'checkbox' } });
  hideBirthCheckbox.checked = profile.hide_birth_date;

  const saveBtn = el('button', {
    className: 'btn btn-primary',
    text: 'Lưu thay đổi',
    attrs: { type: 'submit' },
  });

  const form = el(
    'form',
    { className: 'card stack-md' },
    el('h3', { className: 'card-title', text: 'Chỉnh sửa hồ sơ & Cài đặt quyền riêng tư' }),
    el(
      'div',
      { className: 'grid-2' },
      el(
        'div',
        { className: 'form-group' },
        el('label', { className: 'form-label', text: 'Họ và tên' }),
        fullNameInput
      ),
      el(
        'div',
        { className: 'form-group' },
        el('label', { className: 'form-label', text: 'Ngày sinh' }),
        birthDateInput
      )
    ),
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Đường dẫn ảnh đại diện (avatar_url)' }),
      avatarInput
    ),
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Giới thiệu (Bio)' }),
      bioInput
    ),
    el(
      'div',
      { className: 'stack-sm' },
      el(
        'label',
        { className: 'checkbox-row' },
        hideEmailCheckbox,
        el('span', { text: 'Ẩn địa chỉ email với người dùng khác' })
      ),
      el(
        'label',
        { className: 'checkbox-row' },
        hideBirthCheckbox,
        el('span', { text: 'Ẩn ngày sinh với người dùng khác' })
      ),
      el('div', {
        className: 'form-hint',
        text: 'Lưu ý: Chủ tài khoản luôn xem được thông tin của chính mình; số lần vi phạm và trạng thái tài khoản do hệ thống quản lý.',
      })
    ),
    el('div', { className: 'row' }, saveBtn)
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = fullNameInput.value.trim();
    if (!fullName) {
      showToast('Họ và tên không được để trống', 'error');
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = 'Đang lưu...';

    try {
      const updated = await api.updateMyProfile({
        full_name: fullName,
        bio: bioInput.value.trim(),
        avatar_url: avatarInput.value.trim() || null,
        birth_date: birthDateInput.value.trim() || null,
        hide_email: hideEmailCheckbox.checked,
        hide_birth_date: hideBirthCheckbox.checked,
      });
      setCurrentUser(updated);
      renderSummary(updated);
      showToast('Đã cập nhật hồ sơ cá nhân thành công', 'success');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Cập nhật hồ sơ thất bại';
      showToast(msg, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Lưu thay đổi';
    }
  });

  // --- Tra cứu hồ sơ người dùng khác để kiểm chứng quyền riêng tư ---
  const lookupIdInput = el('input', {
    className: 'form-input',
    attrs: { type: 'number', min: '1', placeholder: 'Nhập User ID (ví dụ: 2, 3, 5...)' },
  });
  const lookupBtn = el('button', {
    className: 'btn btn-secondary',
    text: 'Xem hồ sơ công khai',
    attrs: { type: 'submit' },
  });
  const lookupResult = el('div', {});

  const lookupForm = el(
    'form',
    { className: 'card stack-md' },
    el('h3', { className: 'card-title', text: 'Tra cứu hồ sơ người dùng (Kiểm tra quyền riêng tư)' }),
    el('div', { className: 'row' }, lookupIdInput, lookupBtn),
    lookupResult
  );
  // Gọn gàng trên cùng một hàng
  lookupIdInput.style.maxWidth = '280px';

  lookupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Number(lookupIdInput.value);
    if (!Number.isInteger(id) || id <= 0) {
      showToast('Vui lòng nhập User ID hợp lệ', 'warning');
      return;
    }

    lookupBtn.disabled = true;
    clearElement(lookupResult);
    lookupResult.appendChild(createLoadingBox('Đang tải hồ sơ người dùng...'));

    try {
      const target = await api.getUserById(id);
      clearElement(lookupResult);
      lookupResult.appendChild(
        el(
          'div',
          { className: 'row' },
          createAvatar(target.full_name, target.avatar_url, 'md'),
          el(
            'div',
            { className: 'stack-sm' },
            el('strong', { text: `${target.full_name} (@${target.username})` }),
            el('div', {
              className: 'text-sm text-muted',
              text: `Email: ${target.email ?? 'Đã ẩn bởi người dùng'} • Ngày sinh: ${target.birth_date ? formatDateOnly(target.birth_date) : 'Đã ẩn / Chưa cung cấp'}`,
            }),
            el('div', { className: 'text-sm', text: target.bio || 'Chưa có giới thiệu.' })
          )
        )
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không tìm thấy người dùng';
      clearElement(lookupResult);
      lookupResult.appendChild(createErrorState(msg));
    } finally {
      lookupBtn.disabled = false;
    }
  });

  container.appendChild(el('div', { className: 'stack-lg' }, summaryHost, form, lookupForm));
}
