import { api, ApiError } from '../api';
import { createEmptyState, createErrorState, createLoadingBox } from '../components/loading';
import { confirmModal, openModal } from '../components/modal';
import { showToast } from '../components/toast';
import { navigate } from '../router';
import { GroupPrivacy, GroupSummary } from '../types';
import { clearElement, createBadge, el, hasMinRole, roleLabel } from '../utils';

export async function renderGroupsPage(
  container: HTMLElement,
  onGroupsChanged?: () => Promise<void>
): Promise<void> {
  clearElement(container);

  let searchTerm = '';
  let privacyFilter: GroupPrivacy | '' = '';
  let statusFilter: 'ACTIVE' | 'ARCHIVED' | 'ALL' = 'ACTIVE';

  const searchInput = el('input', {
    className: 'form-input',
    attrs: { type: 'search', placeholder: 'Tìm kiếm theo tên hoặc mô tả nhóm...' },
  });
  searchInput.style.minWidth = '240px';
  searchInput.style.flex = '1';

  const privacySelect = el(
    'select',
    { className: 'form-select' },
    el('option', { text: 'Tất cả chế độ', attrs: { value: '' } }),
    el('option', { text: 'Công khai (PUBLIC)', attrs: { value: 'PUBLIC' } }),
    el('option', { text: 'Riêng tư (PRIVATE)', attrs: { value: 'PRIVATE' } })
  );
  privacySelect.style.width = '180px';

  const statusSelect = el(
    'select',
    { className: 'form-select' },
    el('option', { text: 'Đang hoạt động', attrs: { value: 'ACTIVE' } }),
    el('option', { text: 'Đã lưu trữ', attrs: { value: 'ARCHIVED' } }),
    el('option', { text: 'Tất cả trạng thái', attrs: { value: 'ALL' } })
  );
  statusSelect.style.width = '175px';

  const searchBtn = el('button', {
    className: 'btn btn-secondary',
    text: 'Tìm kiếm',
    attrs: { type: 'submit' },
  });

  const createBtn = el('button', {
    className: 'btn btn-primary',
    text: '+ Tạo nhóm mới',
    attrs: { type: 'button' },
  });

  const filterForm = el(
    'form',
    { className: 'card row' },
    searchInput,
    privacySelect,
    statusSelect,
    searchBtn,
    createBtn
  );

  const listHost = el('div', { className: 'stack-md' });

  const loadGroups = async () => {
    clearElement(listHost);
    listHost.appendChild(createLoadingBox('Đang tải danh sách cộng đồng...'));

    try {
      const result = await api.listGroups({
        search: searchTerm || undefined,
        privacy: privacyFilter || undefined,
        status: statusFilter,
        limit: 50,
      });

      clearElement(listHost);

      if (result.items.length === 0) {
        listHost.appendChild(
          createEmptyState(
            'Không tìm thấy cộng đồng nào phù hợp',
            'Thử thay đổi từ khóa tìm kiếm hoặc tạo cộng đồng mới.'
          )
        );
        return;
      }

      const grid = el('div', { className: 'grid-2' });
      for (const group of result.items) {
        grid.appendChild(createGroupCard(group));
      }
      listHost.appendChild(grid);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể tải danh sách nhóm';
      clearElement(listHost);
      listHost.appendChild(createErrorState(msg, () => void loadGroups()));
    }
  };

  const openCreateGroupModal = () => {
    const nameInput = el('input', {
      className: 'form-input',
      attrs: { type: 'text', placeholder: 'Ví dụ: Cộng đồng TypeScript HUST', required: 'true' },
    });
    const descInput = el('textarea', {
      className: 'form-textarea',
      attrs: { placeholder: 'Mô tả mục tiêu, nội quy cộng đồng...' },
    });
    const privSelect = el(
      'select',
      { className: 'form-select' },
      el('option', { text: 'PUBLIC — Công khai', attrs: { value: 'PUBLIC' } }),
      el('option', { text: 'PRIVATE — Riêng tư', attrs: { value: 'PRIVATE' } })
    );
    const approvalCheck = el('input', { attrs: { type: 'checkbox' } });

    const body = el(
      'div',
      { className: 'stack-md' },
      el(
        'div',
        { className: 'form-group' },
        el('label', { className: 'form-label', text: 'Tên cộng đồng *' }),
        nameInput
      ),
      el(
        'div',
        { className: 'form-group' },
        el('label', { className: 'form-label', text: 'Mô tả' }),
        descInput
      ),
      el(
        'div',
        { className: 'form-group' },
        el('label', { className: 'form-label', text: 'Chế độ hiển thị' }),
        privSelect
      ),
      el(
        'label',
        { className: 'checkbox-row' },
        approvalCheck,
        el('span', { text: 'Bật kiểm duyệt bài viết trước khi hiển thị (require_post_approval)' })
      )
    );

    openModal({
      title: 'Tạo cộng đồng mới',
      content: body,
      confirmText: 'Tạo nhóm',
      onConfirm: async () => {
        const name = nameInput.value.trim();
        if (!name) {
          showToast('Vui lòng nhập tên cộng đồng', 'error');
          return false;
        }
        try {
          const created = await api.createGroup({
            name,
            description: descInput.value.trim(),
            privacy: privSelect.value as GroupPrivacy,
            require_post_approval: approvalCheck.checked,
          });
          showToast(`Đã tạo nhóm "${created.name}" (bạn là Chủ sở hữu)`, 'success');
          if (onGroupsChanged) await onGroupsChanged();
          await loadGroups();
          return true;
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : 'Tạo nhóm thất bại', 'error');
          return false;
        }
      },
    });
  };

  const openJoinModal = (group: GroupSummary) => {
    const answerInput = el('textarea', {
      className: 'form-textarea',
      attrs: {
        placeholder:
          'Nhập câu trả lời đăng ký tham gia (ví dụ: lý do tham gia hoặc mã môn học IT3180 nếu nhóm yêu cầu)...',
      },
    });

    const content = el(
      'div',
      { className: 'stack-md' },
      el('p', {
        className: 'text-sm text-muted',
        text: `Gửi yêu cầu tham gia nhóm "${group.name}". Hệ thống sẽ tự động kiểm tra quy tắc Auto-Approval (nếu nhóm có bật) ở phía Backend.`,
      }),
      el(
        'div',
        { className: 'form-group' },
        el('label', { className: 'form-label', text: 'Câu trả lời đăng ký (answer_text)' }),
        answerInput
      )
    );

    openModal({
      title: `Tham gia: ${group.name}`,
      content,
      confirmText: 'Gửi yêu cầu',
      onConfirm: async () => {
        try {
          const result = await api.requestJoinGroup(group.id, answerInput.value.trim());
          const jr = result.join_request;
          if (jr.status === 'APPROVED' && jr.decision_type === 'AUTO') {
            showToast('Đã duyệt tự động! Bạn đã trở thành thành viên của nhóm.', 'success');
          } else if (jr.status === 'APPROVED' && jr.decision_type === 'MANUAL') {
            showToast('Yêu cầu đã được phê duyệt', 'success');
          } else if (jr.status === 'PENDING') {
            const reasons = result.evaluation?.failed_reasons ?? [];
            const detail = reasons.length > 0 ? `: ${reasons.join('; ')}` : '';
            showToast(`Đang chờ quản trị viên xét duyệt${detail}`, 'info', 5200);
          }
          if (onGroupsChanged) await onGroupsChanged();
          await loadGroups();
          return true;
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : 'Gửi yêu cầu thất bại', 'error');
          return false;
        }
      },
    });
  };

  const createGroupCard = (group: GroupSummary): HTMLElement => {
    const membership = group.my_membership;
    const isActiveMember = membership?.status === 'ACTIVE';
    const canManage = isActiveMember && hasMinRole(membership.role, 'MODERATOR');

    const badges = el(
      'div',
      { className: 'row' },
      createBadge(
        group.privacy === 'PUBLIC' ? 'PUBLIC' : 'PRIVATE',
        group.privacy === 'PUBLIC' ? 'info' : 'warning'
      ),
      group.require_post_approval ? createBadge('Duyệt bài', 'neutral') : null,
      group.status === 'ARCHIVED' ? createBadge('ARCHIVED', 'danger') : null
    );

    let membershipBadge: HTMLElement;
    if (!membership) {
      membershipBadge = createBadge('Chưa tham gia', 'neutral');
    } else if (membership.status === 'ACTIVE') {
      membershipBadge = createBadge(`Đã tham gia • ${roleLabel(membership.role)}`, 'success');
    } else if (membership.status === 'BANNED') {
      membershipBadge = createBadge('Bị cấm (BANNED)', 'danger');
    } else {
      membershipBadge = createBadge('Đã rời nhóm (LEFT)', 'warning');
    }

    const actions: HTMLElement[] = [
      el('button', {
        className: 'btn btn-primary btn-sm',
        text: 'Xem chi tiết',
        attrs: { type: 'button' },
        on: { click: () => navigate(`/groups/${group.id}`) },
      }),
    ];

    if (canManage) {
      actions.push(
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: 'Quản trị',
          attrs: { type: 'button' },
          on: { click: () => navigate(`/groups/${group.id}/admin`) },
        })
      );
    }

    if (!isActiveMember && group.status === 'ACTIVE') {
      actions.push(
        el('button', {
          className: 'btn btn-success btn-sm',
          text: 'Tham gia',
          attrs: { type: 'button' },
          on: { click: () => openJoinModal(group) },
        })
      );
    }

    if (isActiveMember) {
      actions.push(
        el('button', {
          className: 'btn btn-danger btn-sm',
          text: 'Rời nhóm',
          attrs: { type: 'button' },
          on: {
            click: () => {
              confirmModal({
                title: 'Xác nhận rời nhóm',
                message: `Bạn có chắc chắn muốn rời khỏi cộng đồng "${group.name}" không? Lịch sử thành viên sẽ chuyển sang trạng thái LEFT.`,
                confirmText: 'Rời nhóm',
                confirmVariant: 'danger',
                onConfirm: async () => {
                  try {
                    await api.leaveGroup(group.id);
                    showToast(`Bạn đã rời khỏi nhóm "${group.name}"`, 'info');
                    if (onGroupsChanged) await onGroupsChanged();
                    await loadGroups();
                  } catch (err) {
                    showToast(
                      err instanceof ApiError ? err.message : 'Không thể rời nhóm',
                      'error'
                    );
                  }
                },
              });
            },
          },
        })
      );
    }

    return el(
      'div',
      { className: 'card stack-md' },
      el(
        'div',
        { className: 'row-between' },
        el('h3', { className: 'card-title', text: group.name }),
        badges
      ),
      el('p', {
        className: 'text-sm text-muted',
        text: group.description || 'Chưa có mô tả cho cộng đồng này.',
      }),
      el(
        'div',
        { className: 'row-between' },
        el('span', {
          className: 'text-sm',
          text: `👥 ${group.active_member_count} thành viên hoạt động`,
        }),
        membershipBadge
      ),
      el('div', { className: 'row' }, ...actions)
    );
  };

  filterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    searchTerm = searchInput.value.trim();
    privacyFilter = privacySelect.value as GroupPrivacy | '';
    statusFilter = statusSelect.value as 'ACTIVE' | 'ARCHIVED' | 'ALL';
    void loadGroups();
  });

  privacySelect.addEventListener('change', () => {
    privacyFilter = privacySelect.value as GroupPrivacy | '';
    void loadGroups();
  });

  statusSelect.addEventListener('change', () => {
    statusFilter = statusSelect.value as 'ACTIVE' | 'ARCHIVED' | 'ALL';
    void loadGroups();
  });

  createBtn.addEventListener('click', openCreateGroupModal);

  container.appendChild(el('div', { className: 'stack-lg' }, filterForm, listHost));
  await loadGroups();
}
