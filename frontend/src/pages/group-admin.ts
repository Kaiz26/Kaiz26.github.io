import { api, ApiError } from '../api';
import { renderAttachmentsList } from '../components/attachments';
import { createEmptyState, createErrorState, createLoadingBox } from '../components/loading';
import { confirmModal, openModal } from '../components/modal';
import { showToast } from '../components/toast';
import { navigate } from '../router';
import { getState, setCurrentGroup } from '../state';
import {
  GroupMemberItem,
  GroupPrivacy,
  GroupRole,
  GroupSummary,
  JoinRequestItem,
  ReportItem,
} from '../types';
import {
  clearElement,
  createBadge,
  el,
  formatDateTime,
  hasMinRole,
  ROLE_RANK,
  roleLabel,
} from '../utils';

type AdminTab = 'members' | 'approvals' | 'posts' | 'reports' | 'settings';

export async function renderGroupAdminPage(
  container: HTMLElement,
  groupId: number,
  initialTab?: string,
  onGroupsChanged?: () => Promise<void>
): Promise<void> {
  clearElement(container);
  container.appendChild(createLoadingBox('Đang kiểm tra quyền quản trị nhóm...'));

  let activeTab: AdminTab = 'members';

  const loadGroup = async () => {
    clearElement(container);
    container.appendChild(createLoadingBox('Đang tải khu vực quản trị...'));

    try {
      const group = await api.getGroupById(groupId);
      setCurrentGroup(group);

      const myRole =
        group.my_membership?.status === 'ACTIVE' ? group.my_membership.role : null;

      if (!hasMinRole(myRole, 'MODERATOR')) {
        clearElement(container);
        container.appendChild(
          createErrorState(
            'Bạn không có quyền truy cập khu vực quản trị của nhóm này (yêu cầu vai trò MODERATOR, ADMIN hoặc OWNER).',
            () => navigate(`/groups/${groupId}`)
          )
        );
        return;
      }

      const isAdminOrOwner = hasMinRole(myRole, 'ADMIN');
      const validTabs: AdminTab[] = isAdminOrOwner
        ? ['members', 'approvals', 'posts', 'reports', 'settings']
        : ['posts', 'reports', 'members'];

      if (initialTab && validTabs.includes(initialTab as AdminTab)) {
        activeTab = initialTab as AdminTab;
      } else if (!validTabs.includes(activeTab)) {
        activeTab = validTabs[0];
      }

      renderAdminShell(group, myRole!);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể tải thông tin quản trị nhóm';
      clearElement(container);
      container.appendChild(createErrorState(msg, () => void loadGroup()));
    }
  };

  const renderAdminShell = (group: GroupSummary, myRole: GroupRole) => {
    clearElement(container);

    const isOwner = myRole === 'OWNER';
    const isAdminOrOwner = hasMinRole(myRole, 'ADMIN');

    const topBar = el(
      'div',
      { className: 'card row-between' },
      el(
        'div',
        { className: 'stack-sm' },
        el(
          'div',
          { className: 'row' },
          el('h2', { text: `Quản trị: ${group.name}` }),
          createBadge(roleLabel(myRole), 'primary'),
          group.status === 'ARCHIVED' ? createBadge('ARCHIVED', 'danger') : null
        ),
        el('div', {
          className: 'text-sm text-muted',
          text: isAdminOrOwner
            ? 'Bạn có quyền quản trị thành viên, cấu hình Auto-Approval, duyệt bài và xử lý báo cáo.'
            : 'Với vai trò Kiểm duyệt viên (MODERATOR), bạn được kiểm duyệt bài viết và xử lý báo cáo vi phạm.',
        })
      ),
      el(
        'div',
        { className: 'row' },
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: '← Bảng tin nhóm',
          attrs: { type: 'button' },
          on: { click: () => navigate(`/groups/${group.id}`) },
        }),
        el('button', {
          className: 'btn btn-primary btn-sm',
          text: '📊 Dashboard & Audit Log',
          attrs: { type: 'button' },
          on: { click: () => navigate(`/dashboard/${group.id}`) },
        })
      )
    );

    const tabDefs: Array<{ key: AdminTab; label: string }> = [
      { key: 'members', label: 'A. Thành viên & phân quyền' },
    ];
    if (isAdminOrOwner) {
      tabDefs.push({ key: 'approvals', label: 'B. Xét duyệt & Auto-Approval' });
    }
    tabDefs.push(
      { key: 'posts', label: 'C. Kiểm duyệt bài viết' },
      { key: 'reports', label: 'D. Kiểm duyệt báo cáo' }
    );
    if (isAdminOrOwner) {
      tabDefs.push({ key: 'settings', label: '⚙️ Cài đặt nhóm' });
    }

    const tabButtons = new Map<AdminTab, HTMLButtonElement>();
    const tabsBar = el('div', { className: 'tabs' });
    const tabHost = el('div', { className: 'stack-md' });

    const switchTab = (tab: AdminTab) => {
      activeTab = tab;
      for (const [key, btn] of tabButtons.entries()) {
        btn.classList.toggle('active', key === activeTab);
      }
      void renderTabContent(tabHost, group, myRole, isOwner, isAdminOrOwner);
    };

    for (const def of tabDefs) {
      const btn = el('button', {
        className: `tab-btn${def.key === activeTab ? ' active' : ''}`,
        text: def.label,
        attrs: { type: 'button' },
        on: { click: () => switchTab(def.key) },
      });
      tabButtons.set(def.key, btn);
      tabsBar.appendChild(btn);
    }

    container.appendChild(el('div', { className: 'stack-lg' }, topBar, tabsBar, tabHost));
    void renderTabContent(tabHost, group, myRole, isOwner, isAdminOrOwner);
  };

  const renderTabContent = async (
    host: HTMLElement,
    group: GroupSummary,
    myRole: GroupRole,
    isOwner: boolean,
    isAdminOrOwner: boolean
  ) => {
    clearElement(host);

    if (activeTab === 'members') {
      await renderMembersTab(host, group, myRole, isOwner, isAdminOrOwner);
    } else if (activeTab === 'approvals' && isAdminOrOwner) {
      await renderApprovalsTab(host, group);
    } else if (activeTab === 'posts') {
      await renderPendingPostsTab(host, group);
    } else if (activeTab === 'reports') {
      await renderReportsTab(host, group);
    } else if (activeTab === 'settings' && isAdminOrOwner) {
      renderSettingsTab(host, group, isOwner);
    }
  };

  // ===========================================================================
  // TAB A: THÀNH VIÊN & PHÂN QUYỀN
  // ===========================================================================
  const renderMembersTab = async (
    host: HTMLElement,
    group: GroupSummary,
    myRole: GroupRole,
    isOwner: boolean,
    isAdminOrOwner: boolean
  ) => {
    let statusFilter: 'ALL' | 'ACTIVE' | 'LEFT' | 'BANNED' = 'ALL';
    const currentUserId = getState().currentUser?.id;

    const statusSelect = el(
      'select',
      { className: 'form-select' },
      el('option', { text: 'Tất cả lịch sử (ALL)', attrs: { value: 'ALL' } }),
      el('option', { text: 'Đang hoạt động (ACTIVE)', attrs: { value: 'ACTIVE' } }),
      el('option', { text: 'Đã rời / bị kick (LEFT)', attrs: { value: 'LEFT' } }),
      el('option', { text: 'Đang bị cấm (BANNED)', attrs: { value: 'BANNED' } })
    );
    statusSelect.style.width = '230px';

    const tableHost = el('div', {});

    const loadMembers = async () => {
      clearElement(tableHost);
      tableHost.appendChild(createLoadingBox('Đang tải danh sách thành viên...'));

      try {
        const members = await api.listGroupMembers(group.id, statusFilter);
        clearElement(tableHost);

        if (members.length === 0) {
          tableHost.appendChild(createEmptyState('Không có bản ghi thành viên nào ở trạng thái này'));
          return;
        }

        const renderRowActions = (m: GroupMemberItem): HTMLElement => {
          if (!isAdminOrOwner || m.user_id === currentUserId) {
            return el('span', { className: 'text-muted text-sm', text: '—' });
          }

          const btns: HTMLElement[] = [];

          if (m.status === 'BANNED') {
            btns.push(
              el('button', {
                className: 'btn btn-success btn-sm',
                text: 'Unban',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    confirmModal({
                      title: 'Gỡ cấm thành viên (Unban)',
                      message: `Gỡ cấm @${m.user.username}? Trạng thái sẽ chuyển về LEFT và người dùng phải tự gửi yêu cầu tham gia mới.`,
                      confirmText: 'Unban',
                      confirmVariant: 'success',
                      onConfirm: async () => {
                        try {
                          await api.unbanMember(group.id, m.user_id);
                          showToast(`Đã unban @${m.user.username} (trạng thái: LEFT)`, 'success');
                          await loadMembers();
                        } catch (err) {
                          showToast(err instanceof ApiError ? err.message : 'Unban thất bại', 'error');
                        }
                      },
                    });
                  },
                },
              })
            );
          } else if (m.status === 'ACTIVE' && ROLE_RANK[myRole] > ROLE_RANK[m.role]) {
            // Đổi vai trò (OWNER đổi được ADMIN/MODERATOR/MEMBER; ADMIN chỉ đổi MODERATOR/MEMBER)
            const allowedRoles: Array<Exclude<GroupRole, 'OWNER'>> = isOwner
              ? ['ADMIN', 'MODERATOR', 'MEMBER']
              : ['MODERATOR', 'MEMBER'];

            btns.push(
              el('button', {
                className: 'btn btn-secondary btn-sm',
                text: 'Đổi role',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    const roleSelect = el(
                      'select',
                      { className: 'form-select' },
                      ...allowedRoles.map((r) => {
                        const opt = el('option', {
                          text: `${roleLabel(r)} (${r})`,
                          attrs: { value: r },
                        });
                        if (r === m.role) opt.selected = true;
                        return opt;
                      })
                    );
                    openModal({
                      title: `Thay đổi vai trò: @${m.user.username}`,
                      content: el(
                        'div',
                        { className: 'form-group' },
                        el('label', { className: 'form-label', text: 'Chọn vai trò mới' }),
                        roleSelect
                      ),
                      confirmText: 'Cập nhật vai trò',
                      onConfirm: async () => {
                        try {
                          await api.changeMemberRole(
                            group.id,
                            m.user_id,
                            roleSelect.value as Exclude<GroupRole, 'OWNER'>
                          );
                          showToast(`Đã đổi vai trò @${m.user.username} thành ${roleSelect.value}`, 'success');
                          await loadMembers();
                          return true;
                        } catch (err) {
                          showToast(
                            err instanceof ApiError ? err.message : 'Đổi vai trò thất bại',
                            'error'
                          );
                          return false;
                        }
                      },
                    });
                  },
                },
              })
            );

            if (isOwner) {
              btns.push(
                el('button', {
                  className: 'btn btn-secondary btn-sm',
                  text: 'Chuyển OWNER',
                  attrs: { type: 'button' },
                  on: {
                    click: () => {
                      confirmModal({
                        title: 'Chuyển quyền sở hữu nhóm',
                        message: `Bạn có chắc muốn chuyển quyền OWNER cho @${m.user.username}? Vai trò của bạn sẽ chuyển thành ADMIN.`,
                        confirmText: 'Chuyển quyền OWNER',
                        confirmVariant: 'danger',
                        onConfirm: async () => {
                          try {
                            await api.transferOwnership(group.id, m.user_id);
                            showToast(`Đã chuyển quyền OWNER cho @${m.user.username}`, 'success');
                            if (onGroupsChanged) await onGroupsChanged();
                            await loadGroup();
                          } catch (err) {
                            showToast(
                              err instanceof ApiError ? err.message : 'Chuyển quyền thất bại',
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

            btns.push(
              el('button', {
                className: 'btn btn-secondary btn-sm',
                text: 'Kick',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    const reasonInput = el('input', {
                      className: 'form-input',
                      attrs: { type: 'text', placeholder: 'Lý do kick (tùy chọn)' },
                    });
                    openModal({
                      title: `Kick thành viên @${m.user.username}`,
                      content: el(
                        'div',
                        { className: 'stack-sm' },
                        el('p', {
                          className: 'text-sm text-muted',
                          text: 'Trạng thái thành viên sẽ chuyển sang LEFT (giữ nguyên lịch sử).',
                        }),
                        reasonInput
                      ),
                      confirmText: 'Xác nhận Kick',
                      confirmVariant: 'danger',
                      onConfirm: async () => {
                        try {
                          await api.kickMember(group.id, m.user_id, reasonInput.value.trim());
                          showToast(`Đã kick @${m.user.username}`, 'info');
                          await loadMembers();
                          return true;
                        } catch (err) {
                          showToast(err instanceof ApiError ? err.message : 'Kick thất bại', 'error');
                          return false;
                        }
                      },
                    });
                  },
                },
              })
            );

            btns.push(
              el('button', {
                className: 'btn btn-danger btn-sm',
                text: 'Ban',
                attrs: { type: 'button' },
                on: {
                  click: () => {
                    const reasonInput = el('textarea', {
                      className: 'form-textarea',
                      attrs: { placeholder: 'Nhập lý do cấm thành viên (bắt buộc)...' },
                    });
                    openModal({
                      title: `Cấm thành viên @${m.user.username}`,
                      content: el(
                        'div',
                        { className: 'stack-sm' },
                        el('p', {
                          className: 'text-sm text-muted',
                          text: 'Thành viên bị BANNED sẽ không thể gửi yêu cầu tham gia lại cho đến khi được Unban.',
                        }),
                        el('label', { className: 'form-label', text: 'Lý do ban *' }),
                        reasonInput
                      ),
                      confirmText: 'Xác nhận Ban',
                      confirmVariant: 'danger',
                      onConfirm: async () => {
                        const reason = reasonInput.value.trim();
                        if (!reason) {
                          showToast('Vui lòng nhập lý do ban', 'error');
                          return false;
                        }
                        try {
                          await api.banMember(group.id, m.user_id, reason);
                          showToast(`Đã ban @${m.user.username}`, 'warning');
                          await loadMembers();
                          return true;
                        } catch (err) {
                          showToast(err instanceof ApiError ? err.message : 'Ban thất bại', 'error');
                          return false;
                        }
                      },
                    });
                  },
                },
              })
            );
          }

          return btns.length > 0
            ? el('div', { className: 'row' }, ...btns)
            : el('span', { className: 'text-muted text-sm', text: '—' });
        };

        const table = el(
          'table',
          { className: 'data-table' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { text: 'Username / Họ tên' }),
              el('th', { text: 'Vai trò' }),
              el('th', { text: 'Trạng thái' }),
              el('th', { text: 'Vi phạm' }),
              el('th', { text: 'Tham gia lúc / Ghi chú' }),
              el('th', { text: 'Thao tác' })
            )
          ),
          el(
            'tbody',
            {},
            ...members.map((m) =>
              el(
                'tr',
                {},
                el(
                  'td',
                  {},
                  el('strong', { text: m.user.full_name }),
                  el('div', { className: 'text-muted text-sm', text: `@${m.user.username}` })
                ),
                el('td', {}, createBadge(roleLabel(m.role), m.role === 'OWNER' ? 'primary' : 'neutral')),
                el(
                  'td',
                  {},
                  createBadge(
                    m.status,
                    m.status === 'ACTIVE' ? 'success' : m.status === 'BANNED' ? 'danger' : 'warning'
                  )
                ),
                el('td', { text: String(m.user.violation_count) }),
                el(
                  'td',
                  {},
                  el('div', { text: formatDateTime(m.joined_at) }),
                  m.ban_reason
                    ? el('div', {
                        className: 'text-sm text-muted',
                        text: `Lý do ban: ${m.ban_reason}`,
                      })
                    : null
                ),
                el('td', {}, renderRowActions(m))
              )
            )
          )
        );

        tableHost.appendChild(el('div', { className: 'table-wrap' }, table));
      } catch (err) {
        clearElement(tableHost);
        tableHost.appendChild(
          createErrorState(
            err instanceof ApiError ? err.message : 'Không thể tải danh sách thành viên',
            () => void loadMembers()
          )
        );
      }
    };

    statusSelect.addEventListener('change', () => {
      statusFilter = statusSelect.value as 'ALL' | 'ACTIVE' | 'LEFT' | 'BANNED';
      void loadMembers();
    });

    host.appendChild(
      el(
        'div',
        { className: 'card stack-md' },
        el(
          'div',
          { className: 'card-header' },
          el('h3', { className: 'card-title', text: 'Quản lý thành viên & lịch sử membership' }),
          statusSelect
        ),
        tableHost
      )
    );

    await loadMembers();
  };

  // ===========================================================================
  // TAB B: XÉT DUYỆT THÀNH VIÊN & AUTO-APPROVAL (OWNER & ADMIN)
  // ===========================================================================
  const renderApprovalsTab = async (host: HTMLElement, group: GroupSummary) => {
    const rulesCard = el('div', { className: 'card stack-md' });
    const requestsCard = el('div', { className: 'card stack-md' });
    host.append(rulesCard, requestsCard);

    const loadRules = async () => {
      clearElement(rulesCard);
      rulesCard.appendChild(createLoadingBox('Đang tải cấu hình Auto-Approval...'));

      try {
        const rule = await api.getGroupRules(group.id);
        clearElement(rulesCard);

        const enabledCheck = el('input', { attrs: { type: 'checkbox' } });
        enabledCheck.checked = rule.is_enabled;

        const minAgeInput = el('input', {
          className: 'form-input',
          attrs: {
            type: 'number',
            min: '0',
            placeholder: 'Để trống nếu không kiểm tra',
            value: rule.min_account_age_days !== null ? String(rule.min_account_age_days) : '',
          },
        });

        const maxViolationsInput = el('input', {
          className: 'form-input',
          attrs: {
            type: 'number',
            min: '0',
            placeholder: 'Để trống nếu không kiểm tra',
            value: rule.max_violations !== null ? String(rule.max_violations) : '',
          },
        });

        const keywordInput = el('input', {
          className: 'form-input',
          attrs: {
            type: 'text',
            placeholder: 'Ví dụ: IT3180 (để trống nếu bỏ qua)',
            value: rule.required_keyword ?? '',
          },
        });

        const saveBtn = el('button', {
          className: 'btn btn-primary',
          text: 'Lưu cấu hình',
          attrs: { type: 'submit' },
        });
        const reloadBtn = el('button', {
          className: 'btn btn-secondary',
          text: 'Khôi phục từ Backend',
          attrs: { type: 'button' },
          on: { click: () => void loadRules() },
        });

        const form = el(
          'form',
          { className: 'stack-md' },
          el(
            'div',
            { className: 'row-between' },
            el('h3', { className: 'card-title', text: 'Cấu hình tự động xét duyệt (Auto-Approval Rules)' }),
            createBadge(rule.is_enabled ? 'Đang bật' : 'Đang tắt', rule.is_enabled ? 'success' : 'neutral')
          ),
          el(
            'label',
            { className: 'checkbox-row' },
            enabledCheck,
            el('span', { text: 'Bật tự động duyệt thành viên (is_enabled)' })
          ),
          el(
            'div',
            { className: 'grid-3' },
            el(
              'div',
              { className: 'form-group' },
              el('label', { className: 'form-label', text: 'Tuổi tài khoản tối thiểu (ngày)' }),
              minAgeInput
            ),
            el(
              'div',
              { className: 'form-group' },
              el('label', { className: 'form-label', text: 'Số lần vi phạm tối đa' }),
              maxViolationsInput
            ),
            el(
              'div',
              { className: 'form-group' },
              el('label', { className: 'form-label', text: 'Từ khóa bắt buộc trong câu trả lời' }),
              keywordInput
            )
          ),
          el('div', {
            className: 'form-hint',
            text: 'Nếu không đạt bất kỳ điều kiện nào, yêu cầu sẽ tự chuyển sang PENDING để duyệt thủ công (không tự từ chối).',
          }),
          el('div', { className: 'row' }, saveBtn, reloadBtn)
        );

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const minAgeVal = minAgeInput.value.trim();
          const maxViolVal = maxViolationsInput.value.trim();

          const minAge = minAgeVal === '' ? null : Number(minAgeVal);
          const maxViol = maxViolVal === '' ? null : Number(maxViolVal);

          if (minAge !== null && (!Number.isInteger(minAge) || minAge < 0)) {
            showToast('min_account_age_days phải là số nguyên không âm', 'error');
            return;
          }
          if (maxViol !== null && (!Number.isInteger(maxViol) || maxViol < 0)) {
            showToast('max_violations phải là số nguyên không âm', 'error');
            return;
          }

          saveBtn.disabled = true;
          saveBtn.textContent = 'Đang lưu...';
          try {
            await api.updateGroupRules(group.id, {
              is_enabled: enabledCheck.checked,
              min_account_age_days: minAge,
              max_violations: maxViol,
              required_keyword: keywordInput.value.trim() || null,
            });
            showToast('Đã lưu cấu hình Auto-Approval thành công', 'success');
            await loadRules();
          } catch (err) {
            showToast(err instanceof ApiError ? err.message : 'Lưu cấu hình thất bại', 'error');
            saveBtn.disabled = false;
            saveBtn.textContent = 'Lưu cấu hình';
          }
        });

        rulesCard.appendChild(form);
      } catch (err) {
        clearElement(rulesCard);
        rulesCard.appendChild(
          createErrorState(
            err instanceof ApiError ? err.message : 'Không thể tải luật Auto-Approval',
            () => void loadRules()
          )
        );
      }
    };

    let reqStatusFilter: 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED' = 'ALL';
    const reqFilterSelect = el(
      'select',
      { className: 'form-select' },
      el('option', { text: 'Tất cả yêu cầu', attrs: { value: 'ALL' } }),
      el('option', { text: 'Đang chờ (PENDING)', attrs: { value: 'PENDING' } }),
      el('option', { text: 'Đã duyệt (APPROVED)', attrs: { value: 'APPROVED' } }),
      el('option', { text: 'Đã từ chối (REJECTED)', attrs: { value: 'REJECTED' } })
    );
    reqFilterSelect.style.width = '200px';
    const reqTableHost = el('div', {});

    const loadRequests = async () => {
      clearElement(reqTableHost);
      reqTableHost.appendChild(createLoadingBox('Đang tải danh sách yêu cầu tham gia...'));

      try {
        const res = await api.listJoinRequests(group.id, { status: reqStatusFilter, limit: 50 });
        clearElement(reqTableHost);

        if (res.items.length === 0) {
          reqTableHost.appendChild(createEmptyState('Chưa có yêu cầu tham gia nào'));
          return;
        }

        const renderReqActions = (jr: JoinRequestItem): HTMLElement => {
          if (jr.status !== 'PENDING') {
            return el('span', { className: 'text-muted text-sm', text: 'Đã xử lý' });
          }

          const approveBtn = el('button', {
            className: 'btn btn-success btn-sm',
            text: 'Approve',
            attrs: { type: 'button' },
          });
          const rejectBtn = el('button', {
            className: 'btn btn-danger btn-sm',
            text: 'Reject',
            attrs: { type: 'button' },
          });

          approveBtn.addEventListener('click', async () => {
            approveBtn.disabled = true;
            rejectBtn.disabled = true;
            try {
              await api.approveJoinRequest(group.id, jr.id);
              showToast('Đã phê duyệt yêu cầu tham gia', 'success');
              await loadRequests();
            } catch (err) {
              showToast(err instanceof ApiError ? err.message : 'Duyệt yêu cầu thất bại', 'error');
              approveBtn.disabled = false;
              rejectBtn.disabled = false;
            }
          });

          rejectBtn.addEventListener('click', () => {
            confirmModal({
              title: 'Từ chối yêu cầu tham gia',
              message: `Từ chối yêu cầu tham gia của @${jr.user?.username ?? jr.user_id}?`,
              confirmText: 'Reject',
              confirmVariant: 'danger',
              onConfirm: async () => {
                try {
                  await api.rejectJoinRequest(group.id, jr.id);
                  showToast('Đã từ chối yêu cầu tham gia', 'info');
                  await loadRequests();
                } catch (err) {
                  showToast(
                    err instanceof ApiError ? err.message : 'Từ chối yêu cầu thất bại',
                    'error'
                  );
                }
              },
            });
          });

          return el('div', { className: 'row' }, approveBtn, rejectBtn);
        };

        const table = el(
          'table',
          { className: 'data-table' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { text: 'Người xin tham gia' }),
              el('th', { text: 'Thời gian gửi' }),
              el('th', { text: 'Câu trả lời đăng ký' }),
              el('th', { text: 'Trạng thái' }),
              el('th', { text: 'Loại duyệt' }),
              el('th', { text: 'Thao tác' })
            )
          ),
          el(
            'tbody',
            {},
            ...res.items.map((jr) =>
              el(
                'tr',
                {},
                el(
                  'td',
                  {},
                  el('strong', { text: jr.user?.full_name ?? `User #${jr.user_id}` }),
                  el('div', {
                    className: 'text-sm text-muted',
                    text: jr.user
                      ? `@${jr.user.username} • ${jr.user.violation_count} vi phạm`
                      : `ID #${jr.user_id}`,
                  })
                ),
                el('td', { text: formatDateTime(jr.created_at) }),
                el('td', { text: jr.answer_text || '(Không có câu trả lời)' }),
                el(
                  'td',
                  {},
                  createBadge(
                    jr.status,
                    jr.status === 'APPROVED'
                      ? 'success'
                      : jr.status === 'PENDING'
                        ? 'warning'
                        : 'danger'
                  )
                ),
                el(
                  'td',
                  {},
                  jr.decision_type
                    ? createBadge(
                        jr.decision_type,
                        jr.decision_type === 'AUTO' ? 'info' : 'neutral'
                      )
                    : el('span', { className: 'text-muted', text: '—' })
                ),
                el('td', {}, renderReqActions(jr))
              )
            )
          )
        );

        reqTableHost.appendChild(el('div', { className: 'table-wrap' }, table));
      } catch (err) {
        clearElement(reqTableHost);
        reqTableHost.appendChild(
          createErrorState(
            err instanceof ApiError ? err.message : 'Không thể tải danh sách yêu cầu',
            () => void loadRequests()
          )
        );
      }
    };

    reqFilterSelect.addEventListener('change', () => {
      reqStatusFilter = reqFilterSelect.value as 'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED';
      void loadRequests();
    });

    requestsCard.append(
      el(
        'div',
        { className: 'card-header' },
        el('h3', { className: 'card-title', text: 'Danh sách yêu cầu tham gia (Join Requests)' }),
        reqFilterSelect
      ),
      reqTableHost
    );

    await Promise.all([loadRules(), loadRequests()]);
  };

  // ===========================================================================
  // TAB C: KIỂM DUYỆT BÀI VIẾT (OWNER, ADMIN, MODERATOR)
  // ===========================================================================
  const renderPendingPostsTab = async (host: HTMLElement, group: GroupSummary) => {
    clearElement(host);
    host.appendChild(createLoadingBox('Đang tải hàng đợi bài viết chờ duyệt...'));

    try {
      const res = await api.listGroupPosts(group.id, { status: 'PENDING', limit: 50 });
      clearElement(host);

      if (res.items.length === 0) {
        host.appendChild(
          createEmptyState(
            'Không có bài viết nào đang chờ duyệt',
            'Tất cả bài viết cần kiểm duyệt trong nhóm đã được xử lý.'
          )
        );
        return;
      }

      for (const post of res.items) {
        const approveBtn = el('button', {
          className: 'btn btn-success btn-sm',
          text: 'Duyệt bài (PUBLISHED)',
          attrs: { type: 'button' },
        });
        const rejectBtn = el('button', {
          className: 'btn btn-danger btn-sm',
          text: 'Từ chối (REJECTED)',
          attrs: { type: 'button' },
        });

        approveBtn.addEventListener('click', async () => {
          approveBtn.disabled = true;
          rejectBtn.disabled = true;
          try {
            await api.approvePost(post.id);
            showToast('Đã duyệt bài viết! Bài viết đã hiển thị trên bảng tin.', 'success');
            await renderPendingPostsTab(host, group);
          } catch (err) {
            showToast(err instanceof ApiError ? err.message : 'Duyệt bài thất bại', 'error');
            approveBtn.disabled = false;
            rejectBtn.disabled = false;
          }
        });

        rejectBtn.addEventListener('click', () => {
          confirmModal({
            title: 'Xác nhận từ chối bài viết',
            message: 'Bài viết này sẽ bị chuyển sang trạng thái REJECTED.',
            confirmText: 'Từ chối',
            confirmVariant: 'danger',
            onConfirm: async () => {
              try {
                await api.rejectPost(post.id);
                showToast('Đã từ chối bài viết', 'info');
                await renderPendingPostsTab(host, group);
              } catch (err) {
                showToast(err instanceof ApiError ? err.message : 'Từ chối thất bại', 'error');
              }
            },
          });
        });

        host.appendChild(
          el(
            'div',
            { className: 'post-card stack-sm' },
            el(
              'div',
              { className: 'row-between' },
              el(
                'div',
                {},
                el('strong', { text: `${post.author.full_name} (@${post.author.username})` }),
                el('div', {
                  className: 'text-sm text-muted',
                  text: `Bài #${post.id} • Gửi lúc ${formatDateTime(post.created_at)}`,
                })
              ),
              createBadge('PENDING', 'warning')
            ),
            el('div', { className: 'post-content', text: post.content }),
            renderAttachmentsList(post.attachments),
            el('div', { className: 'row' }, approveBtn, rejectBtn)
          )
        );
      }
    } catch (err) {
      clearElement(host);
      host.appendChild(
        createErrorState(
          err instanceof ApiError ? err.message : 'Không thể tải danh sách bài chờ duyệt',
          () => void renderPendingPostsTab(host, group)
        )
      );
    }
  };

  // ===========================================================================
  // TAB D: KIỂM DUYỆT BÁO CÁO (OWNER, ADMIN, MODERATOR)
  // ===========================================================================
  const renderReportsTab = async (host: HTMLElement, group: GroupSummary) => {
    let statusFilter: 'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED' = 'ALL';
    const filterSelect = el(
      'select',
      { className: 'form-select' },
      el('option', { text: 'Tất cả báo cáo', attrs: { value: 'ALL' } }),
      el('option', { text: 'Đang mở (OPEN)', attrs: { value: 'OPEN' } }),
      el('option', { text: 'Đã xử lý vi phạm (RESOLVED)', attrs: { value: 'RESOLVED' } }),
      el('option', { text: 'Đã bác bỏ (DISMISSED)', attrs: { value: 'DISMISSED' } })
    );
    filterSelect.style.width = '240px';
    const tableHost = el('div', {});

    const openResolveModal = (report: ReportItem) => {
      const resolutionInput = el('textarea', {
        className: 'form-textarea',
        attrs: { placeholder: 'Nhập kết luận xử lý báo cáo (bắt buộc)...' },
      });
      const removeCheck = el('input', { attrs: { type: 'checkbox' } });
      removeCheck.checked = true;
      const violationCheck = el('input', { attrs: { type: 'checkbox' } });
      violationCheck.checked = true;

      openModal({
        title: `Xử lý vi phạm — Báo cáo #${report.id}`,
        content: el(
          'div',
          { className: 'stack-md' },
          el('div', {
            className: 'text-sm text-muted',
            text: `Đối tượng: ${report.target_type ?? (report.post_id ? 'POST' : 'COMMENT')} #${report.post_id ?? report.comment_id} • Lý do: ${report.reason}`,
          }),
          report.target_preview?.content
            ? el('div', {
                className: 'comment-node text-sm',
                text: `Nội dung bị báo cáo: ${report.target_preview.content}`,
              })
            : null,
          el(
            'div',
            { className: 'form-group' },
            el('label', { className: 'form-label', text: 'Kết quả xử lý (resolution) *' }),
            resolutionInput
          ),
          el(
            'label',
            { className: 'checkbox-row' },
            removeCheck,
            el('span', { text: 'Chuyển nội dung vi phạm sang trạng thái REMOVED' })
          ),
          el(
            'label',
            { className: 'checkbox-row' },
            violationCheck,
            el('span', { text: 'Tăng violation_count của tác giả thêm 1 (chỉ tăng đúng 1 lần)' })
          )
        ),
        confirmText: 'Xác nhận Resolve',
        confirmVariant: 'danger',
        onConfirm: async () => {
          const resolution = resolutionInput.value.trim();
          if (!resolution) {
            showToast('Vui lòng nhập kết quả xử lý (resolution)', 'error');
            return false;
          }
          try {
            await api.resolveReport(report.id, {
              resolution,
              remove_content: removeCheck.checked,
              increment_violation: violationCheck.checked,
            });
            showToast(`Đã xử lý báo cáo #${report.id} (RESOLVED)`, 'success');
            await loadReports();
            return true;
          } catch (err) {
            showToast(err instanceof ApiError ? err.message : 'Xử lý báo cáo thất bại', 'error');
            return false;
          }
        },
      });
    };

    const openDismissModal = (report: ReportItem) => {
      const resolutionInput = el('textarea', {
        className: 'form-textarea',
        attrs: { placeholder: 'Lý do bác bỏ báo cáo (tùy chọn)...' },
      });

      openModal({
        title: `Bác bỏ báo cáo #${report.id}`,
        content: el(
          'div',
          { className: 'stack-sm' },
          el('p', {
            className: 'text-sm text-muted',
            text: 'Báo cáo sẽ chuyển sang DISMISSED, không xóa nội dung và không tăng số lần vi phạm.',
          }),
          resolutionInput
        ),
        confirmText: 'Xác nhận Dismiss',
        onConfirm: async () => {
          try {
            await api.dismissReport(report.id, resolutionInput.value.trim() || undefined);
            showToast(`Đã bác bỏ báo cáo #${report.id} (DISMISSED)`, 'info');
            await loadReports();
            return true;
          } catch (err) {
            showToast(err instanceof ApiError ? err.message : 'Bác bỏ báo cáo thất bại', 'error');
            return false;
          }
        },
      });
    };

    const loadReports = async () => {
      clearElement(tableHost);
      tableHost.appendChild(createLoadingBox('Đang tải danh sách báo cáo vi phạm...'));

      try {
        const res = await api.listGroupReports(group.id, { status: statusFilter, limit: 50 });
        clearElement(tableHost);

        if (res.items.length === 0) {
          tableHost.appendChild(createEmptyState('Không có báo cáo vi phạm nào'));
          return;
        }

        const table = el(
          'table',
          { className: 'data-table' },
          el(
            'thead',
            {},
            el(
              'tr',
              {},
              el('th', { text: 'Người báo cáo' }),
              el('th', { text: 'Đối tượng' }),
              el('th', { text: 'Lý do & Mô tả' }),
              el('th', { text: 'Thời gian' }),
              el('th', { text: 'Trạng thái' }),
              el('th', { text: 'Thao tác' })
            )
          ),
          el(
            'tbody',
            {},
            ...res.items.map((r) => {
              const targetType = r.target_type ?? (r.post_id ? 'POST' : 'COMMENT');
              const targetId = r.post_id ?? r.comment_id;

              const actionCell =
                r.status === 'OPEN'
                  ? el(
                      'div',
                      { className: 'row' },
                      el('button', {
                        className: 'btn btn-danger btn-sm',
                        text: 'Resolve',
                        attrs: { type: 'button' },
                        on: { click: () => openResolveModal(r) },
                      }),
                      el('button', {
                        className: 'btn btn-secondary btn-sm',
                        text: 'Dismiss',
                        attrs: { type: 'button' },
                        on: { click: () => openDismissModal(r) },
                      })
                    )
                  : el('div', {
                      className: 'text-sm text-muted',
                      text: r.resolution ?? 'Đã đóng',
                    });

              return el(
                'tr',
                {},
                el('td', {
                  text: r.reporter ? `@${r.reporter.username}` : `User #${r.reporter_id}`,
                }),
                el(
                  'td',
                  {},
                  createBadge(`${targetType} #${targetId}`, targetType === 'POST' ? 'info' : 'neutral'),
                  r.target_preview?.content
                    ? el('div', {
                        className: 'text-sm text-muted',
                        text: r.target_preview.content.slice(0, 90),
                      })
                    : null
                ),
                el(
                  'td',
                  {},
                  el('strong', { text: r.reason }),
                  r.description
                    ? el('div', { className: 'text-sm text-muted', text: r.description })
                    : null
                ),
                el('td', { text: formatDateTime(r.created_at) }),
                el(
                  'td',
                  {},
                  createBadge(
                    r.status,
                    r.status === 'OPEN'
                      ? 'warning'
                      : r.status === 'RESOLVED'
                        ? 'success'
                        : 'neutral'
                  )
                ),
                el('td', {}, actionCell)
              );
            })
          )
        );

        tableHost.appendChild(el('div', { className: 'table-wrap' }, table));
      } catch (err) {
        clearElement(tableHost);
        tableHost.appendChild(
          createErrorState(
            err instanceof ApiError ? err.message : 'Không thể tải danh sách báo cáo',
            () => void loadReports()
          )
        );
      }
    };

    filterSelect.addEventListener('change', () => {
      statusFilter = filterSelect.value as 'ALL' | 'OPEN' | 'RESOLVED' | 'DISMISSED';
      void loadReports();
    });

    host.appendChild(
      el(
        'div',
        { className: 'card stack-md' },
        el(
          'div',
          { className: 'card-header' },
          el('h3', { className: 'card-title', text: 'Danh sách báo cáo vi phạm' }),
          filterSelect
        ),
        tableHost
      )
    );

    await loadReports();
  };

  // ===========================================================================
  // TAB CÀI ĐẶT NHÓM (ADMIN/OWNER sửa thông tin; OWNER lưu trữ nhóm)
  // ===========================================================================
  const renderSettingsTab = (host: HTMLElement, group: GroupSummary, isOwner: boolean) => {
    const nameInput = el('input', {
      className: 'form-input',
      attrs: { type: 'text', value: group.name, required: 'true' },
    });
    const descInput = el('textarea', { className: 'form-textarea' });
    descInput.value = group.description;

    const privSelect = el(
      'select',
      { className: 'form-select' },
      el('option', { text: 'PUBLIC — Công khai', attrs: { value: 'PUBLIC' } }),
      el('option', { text: 'PRIVATE — Riêng tư', attrs: { value: 'PRIVATE' } })
    );
    privSelect.value = group.privacy;

    const approvalCheck = el('input', { attrs: { type: 'checkbox' } });
    approvalCheck.checked = group.require_post_approval;

    const saveBtn = el('button', {
      className: 'btn btn-primary',
      text: 'Lưu thông tin nhóm',
      attrs: { type: 'submit' },
    });

    const form = el(
      'form',
      { className: 'card stack-md' },
      el('h3', { className: 'card-title', text: 'Chỉnh sửa thông tin cộng đồng' }),
      el(
        'div',
        { className: 'form-group' },
        el('label', { className: 'form-label', text: 'Tên nhóm' }),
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
        el('label', { className: 'form-label', text: 'Chế độ riêng tư' }),
        privSelect
      ),
      el(
        'label',
        { className: 'checkbox-row' },
        approvalCheck,
        el('span', { text: 'Bật yêu cầu duyệt bài viết của thành viên (require_post_approval)' })
      ),
      el('div', { className: 'row' }, saveBtn)
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveBtn.disabled = true;
      try {
        await api.updateGroup(group.id, {
          name: nameInput.value.trim(),
          description: descInput.value.trim(),
          privacy: privSelect.value as GroupPrivacy,
          require_post_approval: approvalCheck.checked,
        });
        showToast('Đã cập nhật thông tin nhóm', 'success');
        if (onGroupsChanged) await onGroupsChanged();
        await loadGroup();
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Cập nhật nhóm thất bại', 'error');
        saveBtn.disabled = false;
      }
    });

    host.appendChild(form);

    if (isOwner && group.status === 'ACTIVE') {
      const archiveBtn = el('button', {
        className: 'btn btn-danger',
        text: 'Lưu trữ nhóm (ARCHIVED)',
        attrs: { type: 'button' },
        on: {
          click: () => {
            confirmModal({
              title: 'Lưu trữ cộng đồng',
              message: `Nhóm "${group.name}" sẽ chuyển sang trạng thái ARCHIVED (không xóa dữ liệu lịch sử). Bạn có chắc chắn?`,
              confirmText: 'Lưu trữ nhóm',
              confirmVariant: 'danger',
              onConfirm: async () => {
                try {
                  await api.archiveGroup(group.id);
                  showToast('Đã chuyển nhóm sang trạng thái ARCHIVED', 'info');
                  if (onGroupsChanged) await onGroupsChanged();
                  await loadGroup();
                } catch (err) {
                  showToast(err instanceof ApiError ? err.message : 'Lưu trữ thất bại', 'error');
                }
              },
            });
          },
        },
      });

      host.appendChild(
        el(
          'div',
          { className: 'card stack-sm' },
          el('h3', { className: 'card-title', text: 'Vùng nguy hiểm (Chỉ dành cho OWNER)' }),
          el('p', {
            className: 'text-sm text-muted',
            text: 'Lưu trữ nhóm sẽ ngừng tiếp nhận thành viên và bài viết mới nhưng vẫn bảo toàn toàn bộ lịch sử dữ liệu và Audit Log.',
          }),
          el('div', {}, archiveBtn)
        )
      );
    }
  };

  await loadGroup();
}
