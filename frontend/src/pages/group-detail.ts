import { api, ApiError } from '../api';
import { createAttachmentPicker, renderAttachmentsList } from '../components/attachments';
import { createEmptyState, createErrorState, createLoadingBox } from '../components/loading';
import { confirmModal, openModal } from '../components/modal';
import { showToast } from '../components/toast';
import { navigate } from '../router';
import { getState, setCurrentGroup } from '../state';
import { CommentItem, GroupSummary, PostItem, ReactionType } from '../types';
import {
  ALL_REACTIONS,
  clearElement,
  createAvatar,
  createBadge,
  el,
  formatDateTime,
  hasMinRole,
  reactionMeta,
  roleLabel,
} from '../utils';

export async function renderGroupDetailPage(
  container: HTMLElement,
  groupId: number,
  initialTab?: string,
  onGroupsChanged?: () => Promise<void>
): Promise<void> {
  clearElement(container);
  container.appendChild(createLoadingBox('Đang tải thông tin cộng đồng...'));

  let activeTab: 'published' | 'pending' | 'members' =
    initialTab === 'pending' || initialTab === 'members' ? initialTab : 'published';

  const loadAll = async () => {
    clearElement(container);
    container.appendChild(createLoadingBox('Đang tải thông tin cộng đồng...'));

    try {
      const group = await api.getGroupById(groupId);
      setCurrentGroup(group);
      renderGroupShell(group);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể tải thông tin nhóm';
      clearElement(container);
      container.appendChild(createErrorState(msg, () => void loadAll()));
    }
  };

  const openJoinModal = (group: GroupSummary) => {
    const answerInput = el('textarea', {
      className: 'form-textarea',
      attrs: { placeholder: 'Nhập câu trả lời đăng ký tham gia nhóm...' },
    });

    openModal({
      title: `Tham gia: ${group.name}`,
      content: el(
        'div',
        { className: 'stack-md' },
        el('p', {
          className: 'text-sm text-muted',
          text: 'Hệ thống sẽ tự động kiểm tra điều kiện Auto-Approval (nếu có) ở Backend.',
        }),
        el(
          'div',
          { className: 'form-group' },
          el('label', { className: 'form-label', text: 'Câu trả lời đăng ký' }),
          answerInput
        )
      ),
      confirmText: 'Gửi yêu cầu',
      onConfirm: async () => {
        try {
          const result = await api.requestJoinGroup(group.id, answerInput.value.trim());
          const jr = result.join_request;
          if (jr.status === 'APPROVED' && jr.decision_type === 'AUTO') {
            showToast('Đã duyệt tự động! Chào mừng bạn đến với nhóm.', 'success');
          } else if (jr.status === 'APPROVED' && jr.decision_type === 'MANUAL') {
            showToast('Yêu cầu đã được phê duyệt', 'success');
          } else {
            const reasons = result.evaluation?.failed_reasons ?? [];
            const detail = reasons.length > 0 ? `: ${reasons.join('; ')}` : '';
            showToast(`Đang chờ quản trị viên xét duyệt${detail}`, 'info', 5200);
          }
          if (onGroupsChanged) await onGroupsChanged();
          await loadAll();
          return true;
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : 'Không thể gửi yêu cầu', 'error');
          return false;
        }
      },
    });
  };

  const openReportModal = (target: { post_id?: number; comment_id?: number; label: string }) => {
    const reasonSelect = el(
      'select',
      { className: 'form-select' },
      el('option', { text: 'Spam / Quảng cáo trái phép', attrs: { value: 'SPAM_QUANG_CAO' } }),
      el('option', { text: 'Ngôn từ không phù hợp / Công kích', attrs: { value: 'NGON_TU_KHONG_PHU_HOP' } }),
      el('option', { text: 'Vi phạm quy định học thuật', attrs: { value: 'VI_PHAM_HOC_THUAT' } }),
      el('option', { text: 'Thông tin sai lệch', attrs: { value: 'THONG_TIN_SAI_LECH' } }),
      el('option', { text: 'Lý do khác', attrs: { value: 'KHAC' } })
    );

    const customReasonInput = el('input', {
      className: 'form-input',
      attrs: { type: 'text', placeholder: 'Nhập lý do cụ thể (nếu chọn Lý do khác)' },
    });
    customReasonInput.style.display = 'none';

    reasonSelect.addEventListener('change', () => {
      customReasonInput.style.display = reasonSelect.value === 'KHAC' ? 'block' : 'none';
    });

    const descInput = el('textarea', {
      className: 'form-textarea',
      attrs: { placeholder: 'Mô tả thêm về nội dung vi phạm...' },
    });

    openModal({
      title: `Báo cáo vi phạm (${target.label})`,
      content: el(
        'div',
        { className: 'stack-md' },
        el(
          'div',
          { className: 'form-group' },
          el('label', { className: 'form-label', text: 'Lý do báo cáo *' }),
          reasonSelect,
          customReasonInput
        ),
        el(
          'div',
          { className: 'form-group' },
          el('label', { className: 'form-label', text: 'Mô tả bổ sung' }),
          descInput
        )
      ),
      confirmText: 'Gửi báo cáo',
      confirmVariant: 'danger',
      onConfirm: async () => {
        const reason =
          reasonSelect.value === 'KHAC'
            ? customReasonInput.value.trim()
            : reasonSelect.value;
        if (!reason) {
          showToast('Vui lòng nhập lý do báo cáo', 'error');
          return false;
        }
        try {
          await api.createReport({
            group_id: groupId,
            post_id: target.post_id,
            comment_id: target.comment_id,
            reason,
            description: descInput.value.trim(),
          });
          showToast('Đã gửi báo cáo vi phạm tới quản trị viên', 'success');
          return true;
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : 'Gửi báo cáo thất bại', 'error');
          return false;
        }
      },
    });
  };

  const renderGroupShell = (group: GroupSummary) => {
    clearElement(container);

    const myMembership = group.my_membership;
    const isActiveMember = myMembership?.status === 'ACTIVE';
    const myRole = isActiveMember ? myMembership.role : null;
    const canModerate = hasMinRole(myRole, 'MODERATOR');
    const canViewContent = group.can_view_content ?? (group.privacy === 'PUBLIC' || isActiveMember);

    // Nếu không có quyền kiểm duyệt thì không bao giờ chọn tab pending
    if (activeTab === 'pending' && !canModerate) {
      activeTab = 'published';
    }

    const headerActions: HTMLElement[] = [
      el('button', {
        className: 'btn btn-secondary btn-sm',
        text: '← Danh sách nhóm',
        attrs: { type: 'button' },
        on: { click: () => navigate('/groups') },
      }),
    ];

    if (canModerate) {
      headerActions.push(
        el('button', {
          className: 'btn btn-primary btn-sm',
          text: '⚙️ Quản trị nhóm',
          attrs: { type: 'button' },
          on: { click: () => navigate(`/groups/${group.id}/admin`) },
        }),
        el('button', {
          className: 'btn btn-secondary btn-sm',
          text: '📊 Thống kê & Audit Log',
          attrs: { type: 'button' },
          on: { click: () => navigate(`/dashboard/${group.id}`) },
        })
      );
    }

    if (!isActiveMember && group.status === 'ACTIVE') {
      headerActions.push(
        el('button', {
          className: 'btn btn-success btn-sm',
          text: 'Tham gia nhóm',
          attrs: { type: 'button' },
          on: { click: () => openJoinModal(group) },
        })
      );
    }

    if (isActiveMember) {
      headerActions.push(
        el('button', {
          className: 'btn btn-danger btn-sm',
          text: 'Rời nhóm',
          attrs: { type: 'button' },
          on: {
            click: () => {
              confirmModal({
                title: 'Xác nhận rời nhóm',
                message: `Bạn có chắc muốn rời khỏi nhóm "${group.name}" không?`,
                confirmText: 'Rời nhóm',
                confirmVariant: 'danger',
                onConfirm: async () => {
                  try {
                    await api.leaveGroup(group.id);
                    showToast('Bạn đã rời khỏi nhóm', 'info');
                    if (onGroupsChanged) await onGroupsChanged();
                    await loadAll();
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

    const infoCard = el(
      'div',
      { className: 'card stack-md' },
      el(
        'div',
        { className: 'row-between' },
        el(
          'div',
          { className: 'stack-sm' },
          el(
            'div',
            { className: 'row' },
            el('h2', { text: group.name }),
            createBadge(group.privacy, group.privacy === 'PUBLIC' ? 'info' : 'warning'),
            group.require_post_approval ? createBadge('Bật duyệt bài', 'neutral') : null,
            group.status === 'ARCHIVED' ? createBadge('ARCHIVED', 'danger') : null
          ),
          el('p', {
            className: 'text-muted',
            text: group.description || 'Chưa có mô tả cho nhóm này.',
          })
        ),
        el('div', { className: 'row' }, ...headerActions)
      ),
      el(
        'div',
        { className: 'row text-sm' },
        el('span', { text: `👥 ${group.active_member_count} thành viên hoạt động` }),
        el('span', { className: 'text-muted', text: '•' }),
        myRole
          ? createBadge(`Vai trò của bạn: ${roleLabel(myRole)}`, 'primary')
          : myMembership
            ? createBadge(`Trạng thái: ${myMembership.status}`, 'warning')
            : createBadge('Bạn chưa tham gia nhóm', 'neutral')
      )
    );

    const wrapper = el('div', { className: 'stack-lg' }, infoCard);
    container.appendChild(wrapper);

    if (!canViewContent) {
      wrapper.appendChild(
        createEmptyState(
          'Đây là cộng đồng riêng tư (PRIVATE)',
          'Bạn cần là thành viên đang hoạt động để xem bảng tin, bình luận và danh sách thành viên.'
        )
      );
      return;
    }

    const tabContentHost = el('div', { className: 'stack-md' });

    // --- Form đăng bài viết (chỉ ACTIVE member và nhóm ACTIVE) ---
    if (isActiveMember && group.status === 'ACTIVE') {
      const postInput = el('textarea', {
        className: 'form-textarea',
        attrs: { placeholder: 'Chia sẻ bài viết mới với cộng đồng...' },
      });
      const postAttachmentPicker = createAttachmentPicker();
      const postSubmitBtn = el('button', {
        className: 'btn btn-primary',
        text: 'Đăng bài viết',
        attrs: { type: 'submit' },
      });

      const composer = el(
        'form',
        { className: 'card stack-md' },
        el(
          'div',
          { className: 'row-between' },
          el('h3', { className: 'card-title', text: 'Tạo bài viết mới' }),
          group.require_post_approval && myRole === 'MEMBER'
            ? createBadge('Nhóm bật duyệt bài: bài viết sẽ chờ kiểm duyệt', 'warning')
            : null
        ),
        postInput,
        postAttachmentPicker.chipsContainer,
        el(
          'div',
          { className: 'row-between' },
          el('div', { className: 'row' }, postAttachmentPicker.button, postAttachmentPicker.fileInput),
          postSubmitBtn
        )
      );

      composer.addEventListener('submit', async (e) => {
        e.preventDefault();
        const content = postInput.value.trim();
        if (!content && !postAttachmentPicker.hasFiles()) {
          showToast('Vui lòng nhập nội dung hoặc đính kèm ảnh/tệp cho bài viết', 'warning');
          return;
        }

        postSubmitBtn.disabled = true;
        postSubmitBtn.textContent = 'Đang đăng...';
        try {
          const payloads = await postAttachmentPicker.getPayloads();
          const created = await api.createPost(group.id, content, payloads);
          postInput.value = '';
          postAttachmentPicker.clear();
          if (created.status === 'PENDING') {
            showToast('Bài viết đang chờ duyệt bởi quản trị viên', 'info');
          } else {
            showToast('Đăng bài viết thành công!', 'success');
          }
          await loadActiveTab();
        } catch (err) {
          showToast(err instanceof ApiError ? err.message : 'Đăng bài thất bại', 'error');
        } finally {
          postSubmitBtn.disabled = false;
          postSubmitBtn.textContent = 'Đăng bài viết';
        }
      });

      wrapper.appendChild(composer);
    }

    // --- Tabs (Tab Bài viết chờ duyệt CHỈ hiển thị cho OWNER/ADMIN/MODERATOR) ---
    const publishedTabBtn = el('button', {
      className: 'tab-btn',
      text: 'Bảng tin (PUBLISHED)',
      attrs: { type: 'button' },
      on: {
        click: () => {
          activeTab = 'published';
          updateTabButtons();
          void loadActiveTab();
        },
      },
    });

    const pendingTabBtn = canModerate
      ? el('button', {
          className: 'tab-btn',
          text: 'Bài viết chờ duyệt (PENDING)',
          attrs: { type: 'button' },
          on: {
            click: () => {
              activeTab = 'pending';
              updateTabButtons();
              void loadActiveTab();
            },
          },
        })
      : null;

    const membersTabBtn = el('button', {
      className: 'tab-btn',
      text: 'Thành viên',
      attrs: { type: 'button' },
      on: {
        click: () => {
          activeTab = 'members';
          updateTabButtons();
          void loadActiveTab();
        },
      },
    });

    const updateTabButtons = () => {
      publishedTabBtn.classList.toggle('active', activeTab === 'published');
      pendingTabBtn?.classList.toggle('active', activeTab === 'pending');
      membersTabBtn.classList.toggle('active', activeTab === 'members');
    };

    wrapper.appendChild(
      el('div', { className: 'tabs' }, publishedTabBtn, pendingTabBtn, membersTabBtn)
    );
    wrapper.appendChild(tabContentHost);
    updateTabButtons();

    const loadActiveTab = async () => {
      clearElement(tabContentHost);
      tabContentHost.appendChild(createLoadingBox('Đang tải nội dung...'));

      try {
        if (activeTab === 'published') {
          const feed = await api.listGroupPosts(group.id, { status: 'PUBLISHED', limit: 50 });
          clearElement(tabContentHost);
          if (feed.items.length === 0) {
            tabContentHost.appendChild(
              createEmptyState(
                'Chưa có bài viết nào trên bảng tin',
                isActiveMember ? 'Hãy là người đầu tiên chia sẻ bài viết trong cộng đồng!' : undefined
              )
            );
            return;
          }
          for (const post of feed.items) {
            tabContentHost.appendChild(
              createPostCard(post, {
                isActiveMember,
                canModerate,
                groupActive: group.status === 'ACTIVE',
                onChanged: () => void loadActiveTab(),
              })
            );
          }
        } else if (activeTab === 'pending' && canModerate) {
          const pending = await api.listGroupPosts(group.id, { status: 'PENDING', limit: 50 });
          clearElement(tabContentHost);
          if (pending.items.length === 0) {
            tabContentHost.appendChild(
              createEmptyState('Không có bài viết nào đang chờ duyệt')
            );
            return;
          }
          for (const post of pending.items) {
            tabContentHost.appendChild(
              createPendingPostCard(post, () => void loadActiveTab())
            );
          }
        } else if (activeTab === 'members') {
          const members = await api.listGroupMembers(group.id, 'ACTIVE');
          clearElement(tabContentHost);
          if (members.length === 0) {
            tabContentHost.appendChild(createEmptyState('Chưa có thành viên hoạt động'));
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
                el('th', { text: 'Thành viên' }),
                el('th', { text: 'Vai trò' }),
                el('th', { text: 'Email' }),
                el('th', { text: 'Tham gia lúc' })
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
                    el(
                      'div',
                      { className: 'row' },
                      createAvatar(m.user.full_name, m.user.avatar_url, 'sm'),
                      el(
                        'div',
                        {},
                        el('div', { text: m.user.full_name }),
                        el('div', { className: 'text-muted text-sm', text: `@${m.user.username}` })
                      )
                    )
                  ),
                  el('td', {}, createBadge(roleLabel(m.role), m.role === 'OWNER' ? 'primary' : 'neutral')),
                  el('td', { text: m.user.email ?? 'Đã ẩn' }),
                  el('td', { text: formatDateTime(m.joined_at) })
                )
              )
            )
          );
          tabContentHost.appendChild(el('div', { className: 'card table-wrap' }, table));
        }
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Không thể tải dữ liệu';
        clearElement(tabContentHost);
        tabContentHost.appendChild(createErrorState(msg, () => void loadActiveTab()));
      }
    };

    void loadActiveTab();
  };

  const createPendingPostCard = (post: PostItem, onChanged: () => void): HTMLElement => {
    const approveBtn = el('button', {
      className: 'btn btn-success btn-sm',
      text: 'Duyệt bài',
      attrs: { type: 'button' },
    });
    const rejectBtn = el('button', {
      className: 'btn btn-danger btn-sm',
      text: 'Từ chối',
      attrs: { type: 'button' },
    });

    approveBtn.addEventListener('click', async () => {
      approveBtn.disabled = true;
      rejectBtn.disabled = true;
      try {
        await api.approvePost(post.id);
        showToast('Đã duyệt bài viết và xuất bản lên bảng tin', 'success');
        onChanged();
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Duyệt bài thất bại', 'error');
        approveBtn.disabled = false;
        rejectBtn.disabled = false;
      }
    });

    rejectBtn.addEventListener('click', () => {
      confirmModal({
        title: 'Từ chối bài viết',
        message: 'Bạn có chắc chắn muốn từ chối bài viết đang chờ duyệt này?',
        confirmText: 'Từ chối',
        confirmVariant: 'danger',
        onConfirm: async () => {
          try {
            await api.rejectPost(post.id);
            showToast('Đã từ chối bài viết', 'info');
            onChanged();
          } catch (err) {
            showToast(err instanceof ApiError ? err.message : 'Từ chối bài thất bại', 'error');
          }
        },
      });
    });

    return el(
      'article',
      { className: 'post-card stack-sm' },
      el(
        'div',
        { className: 'row-between' },
        el(
          'div',
          { className: 'row' },
          createAvatar(post.author.full_name, post.author.avatar_url, 'sm'),
          el(
            'div',
            {},
            el('strong', { text: post.author.full_name }),
            el('div', {
              className: 'text-sm text-muted',
              text: `@${post.author.username} • ${formatDateTime(post.created_at)}`,
            })
          )
        ),
        createBadge('PENDING', 'warning')
      ),
      el('div', { className: 'post-content', text: post.content }),
      renderAttachmentsList(post.attachments),
      el('div', { className: 'row' }, approveBtn, rejectBtn)
    );
  };

  const createPostCard = (
    post: PostItem,
    ctx: {
      isActiveMember: boolean;
      canModerate: boolean;
      groupActive: boolean;
      onChanged: () => void;
    }
  ): HTMLElement => {
    const currentUser = getState().currentUser;
    const isAuthor = currentUser?.id === post.author_id;

    let currentReaction: ReactionType | null = post.my_reaction;
    let currentCounts = { ...post.reactions };

    const actionButtons: HTMLElement[] = [];

    if (isAuthor && ctx.isActiveMember && ctx.groupActive) {
      actionButtons.push(
        el('button', {
          className: 'btn btn-ghost btn-sm',
          text: 'Sửa',
          attrs: { type: 'button' },
          on: {
            click: () => {
              const editArea = el('textarea', { className: 'form-textarea' });
              editArea.value = post.content;
              openModal({
                title: 'Chỉnh sửa bài viết',
                content: editArea,
                confirmText: 'Lưu bài viết',
                onConfirm: async () => {
                  const next = editArea.value.trim();
                  if (!next) {
                    showToast('Nội dung bài viết không được để trống', 'error');
                    return false;
                  }
                  try {
                    await api.updatePost(post.id, next);
                    showToast('Đã cập nhật bài viết', 'success');
                    ctx.onChanged();
                    return true;
                  } catch (err) {
                    showToast(err instanceof ApiError ? err.message : 'Cập nhật thất bại', 'error');
                    return false;
                  }
                },
              });
            },
          },
        })
      );
    }

    if ((isAuthor || ctx.canModerate) && ctx.isActiveMember) {
      actionButtons.push(
        el('button', {
          className: 'btn btn-ghost btn-sm',
          text: 'Xóa',
          attrs: { type: 'button' },
          on: {
            click: () => {
              confirmModal({
                title: 'Xác nhận xóa bài viết',
                message: 'Bài viết sẽ chuyển sang trạng thái REMOVED để bảo toàn lịch sử.',
                confirmText: 'Xóa bài viết',
                confirmVariant: 'danger',
                onConfirm: async () => {
                  try {
                    await api.deletePost(post.id);
                    showToast('Đã gỡ bài viết thành công', 'info');
                    ctx.onChanged();
                  } catch (err) {
                    showToast(err instanceof ApiError ? err.message : 'Xóa bài thất bại', 'error');
                  }
                },
              });
            },
          },
        })
      );
    }

    if (ctx.isActiveMember) {
      actionButtons.push(
        el('button', {
          className: 'btn btn-ghost btn-sm',
          text: '🚩 Báo cáo',
          attrs: { type: 'button' },
          on: {
            click: () => openReportModal({ post_id: post.id, label: `Bài viết #${post.id}` }),
          },
        })
      );
    }

    // --- Reaction Bar ---
    const reactionBar = el('div', { className: 'reaction-bar' });
    const renderReactionBar = () => {
      clearElement(reactionBar);
      for (const type of ALL_REACTIONS) {
        const meta = reactionMeta(type);
        const count = currentCounts[type];
        const isActive = currentReaction === type;
        const btn = el('button', {
          className: `reaction-pill${isActive ? ' active' : ''}`,
          text: `${meta.emoji} ${meta.label}${count > 0 ? ` (${count})` : ''}`,
          attrs: { type: 'button', title: meta.label },
        });

        if (!ctx.isActiveMember || !ctx.groupActive) {
          btn.disabled = true;
        } else {
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            try {
              const res = await api.toggleReaction(post.id, type);
              currentReaction = res.user_reaction;
              currentCounts = res.counts;
              renderReactionBar();
            } catch (err) {
              showToast(err instanceof ApiError ? err.message : 'Không thể thả cảm xúc', 'error');
              btn.disabled = false;
            }
          });
        }
        reactionBar.appendChild(btn);
      }

      reactionBar.appendChild(
        el('span', {
          className: 'text-sm text-muted',
          text: `Tổng tương tác: ${currentCounts.total}`,
        })
      );
    };
    renderReactionBar();

    // --- Comments Section (Đa cấp bằng parent_id) ---
    let commentsExpanded = false;
    let commentCount = post.comment_count;
    const commentsToggleBtn = el('button', {
      className: 'btn btn-secondary btn-sm',
      text: `💬 Bình luận (${commentCount})`,
      attrs: { type: 'button' },
    });

    const commentsSection = el('div', { className: 'comments-section stack-sm' });
    commentsSection.style.display = 'none';

    const renderCommentNode = (comment: CommentItem, reloadComments: () => void): HTMLElement => {
      const isCommentAuthor = currentUser?.id === comment.author_id;
      const isRemoved = comment.status === 'REMOVED';

      const replyFormHost = el('div', {});

      const commentActions: HTMLElement[] = [];
      if (ctx.isActiveMember && ctx.groupActive) {
        commentActions.push(
          el('button', {
            className: 'btn btn-ghost btn-sm',
            text: 'Trả lời',
            attrs: { type: 'button' },
            on: {
              click: () => {
                if (replyFormHost.childElementCount > 0) {
                  clearElement(replyFormHost);
                  return;
                }
                const replyInput = el('input', {
                  className: 'form-input',
                  attrs: { type: 'text', placeholder: `Trả lời @${comment.author.username}...` },
                });
                const replyPicker = createAttachmentPicker({ compact: true });
                const sendReplyBtn = el('button', {
                  className: 'btn btn-primary btn-sm',
                  text: 'Gửi',
                  attrs: { type: 'submit' },
                });
                const form = el(
                  'form',
                  { className: 'stack-sm' },
                  el(
                    'div',
                    { className: 'row' },
                    replyInput,
                    replyPicker.button,
                    replyPicker.fileInput,
                    sendReplyBtn
                  ),
                  replyPicker.chipsContainer
                );
                form.style.marginTop = '8px';
                replyInput.style.flex = '1';

                form.addEventListener('submit', async (e) => {
                  e.preventDefault();
                  const text = replyInput.value.trim();
                  if (!text && !replyPicker.hasFiles()) return;
                  sendReplyBtn.disabled = true;
                  try {
                    const payloads = await replyPicker.getPayloads();
                    await api.createComment(post.id, text, comment.id, payloads);
                    showToast('Đã gửi phản hồi', 'success');
                    reloadComments();
                  } catch (err) {
                    showToast(
                      err instanceof ApiError ? err.message : 'Gửi phản hồi thất bại',
                      'error'
                    );
                    sendReplyBtn.disabled = false;
                  }
                });
                replyFormHost.appendChild(form);
                replyInput.focus();
              },
            },
          })
        );

        if (!isRemoved) {
          commentActions.push(
            el('button', {
              className: 'btn btn-ghost btn-sm',
              text: '🚩 Báo cáo',
              attrs: { type: 'button' },
              on: {
                click: () =>
                  openReportModal({ comment_id: comment.id, label: `Bình luận #${comment.id}` }),
              },
            })
          );
        }

        if (!isRemoved && isCommentAuthor) {
          commentActions.push(
            el('button', {
              className: 'btn btn-ghost btn-sm',
              text: 'Sửa',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  const editInput = el('textarea', { className: 'form-textarea' });
                  editInput.value = comment.content;
                  openModal({
                    title: 'Chỉnh sửa bình luận',
                    content: editInput,
                    confirmText: 'Lưu bình luận',
                    onConfirm: async () => {
                      const next = editInput.value.trim();
                      if (!next) {
                        showToast('Nội dung bình luận không được để trống', 'error');
                        return false;
                      }
                      try {
                        await api.updateComment(comment.id, next);
                        showToast('Đã cập nhật bình luận', 'success');
                        reloadComments();
                        return true;
                      } catch (err) {
                        showToast(
                          err instanceof ApiError ? err.message : 'Không thể sửa bình luận',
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
        }

        if (!isRemoved && (isCommentAuthor || ctx.canModerate)) {
          commentActions.push(
            el('button', {
              className: 'btn btn-ghost btn-sm',
              text: 'Xóa',
              attrs: { type: 'button' },
              on: {
                click: () => {
                  confirmModal({
                    title: 'Xác nhận xóa bình luận',
                    message:
                      'Bình luận sẽ chuyển sang REMOVED nhưng vẫn giữ nguyên cấu trúc các bình luận con.',
                    confirmText: 'Xóa',
                    confirmVariant: 'danger',
                    onConfirm: async () => {
                      try {
                        await api.deleteComment(comment.id);
                        showToast('Đã xóa bình luận', 'info');
                        reloadComments();
                      } catch (err) {
                        showToast(
                          err instanceof ApiError ? err.message : 'Không thể xóa bình luận',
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
      }

      const node = el(
        'div',
        { className: 'comment-node' },
        el(
          'div',
          { className: 'row-between' },
          el(
            'div',
            { className: 'row text-sm' },
            el('strong', { text: comment.author.full_name }),
            el('span', { className: 'text-muted', text: `@${comment.author.username}` }),
            el('span', { className: 'text-muted', text: `• ${formatDateTime(comment.created_at)}` })
          ),
          el('div', { className: 'row' }, ...commentActions)
        ),
        el('div', {
          className: isRemoved ? 'comment-removed' : '',
          text: comment.content,
        }),
        !isRemoved ? renderAttachmentsList(comment.attachments) : null,
        replyFormHost
      );

      if (comment.replies && comment.replies.length > 0) {
        const childrenWrap = el(
          'div',
          { className: 'comment-children' },
          ...comment.replies.map((child) => renderCommentNode(child, reloadComments))
        );
        return el('div', {}, node, childrenWrap);
      }

      return node;
    };

    const loadComments = async () => {
      clearElement(commentsSection);
      commentsSection.appendChild(createLoadingBox('Đang tải bình luận...'));

      try {
        const data = await api.listPostComments(post.id);
        commentCount = data.items.filter((c) => c.status === 'PUBLISHED').length;
        commentsToggleBtn.textContent = `💬 Bình luận (${commentCount})`;

        clearElement(commentsSection);

        if (ctx.isActiveMember && ctx.groupActive) {
          const newCommentInput = el('input', {
            className: 'form-input',
            attrs: { type: 'text', placeholder: 'Viết bình luận của bạn...' },
          });
          newCommentInput.style.flex = '1';
          const commentPicker = createAttachmentPicker({ compact: true });
          const submitCommentBtn = el('button', {
            className: 'btn btn-primary btn-sm',
            text: 'Gửi bình luận',
            attrs: { type: 'submit' },
          });
          const commentForm = el(
            'form',
            { className: 'stack-sm' },
            el(
              'div',
              { className: 'row' },
              newCommentInput,
              commentPicker.button,
              commentPicker.fileInput,
              submitCommentBtn
            ),
            commentPicker.chipsContainer
          );

          commentForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const text = newCommentInput.value.trim();
            if (!text && !commentPicker.hasFiles()) return;
            submitCommentBtn.disabled = true;
            try {
              const payloads = await commentPicker.getPayloads();
              await api.createComment(post.id, text, null, payloads);
              showToast('Đã đăng bình luận', 'success');
              await loadComments();
            } catch (err) {
              showToast(err instanceof ApiError ? err.message : 'Bình luận thất bại', 'error');
              submitCommentBtn.disabled = false;
            }
          });
          commentsSection.appendChild(commentForm);
        }

        if (data.tree.length === 0) {
          commentsSection.appendChild(
            el('div', { className: 'text-sm text-muted', text: 'Chưa có bình luận nào.' })
          );
        } else {
          for (const rootComment of data.tree) {
            commentsSection.appendChild(
              renderCommentNode(rootComment, () => {
                void loadComments();
              })
            );
          }
        }
      } catch (err) {
        clearElement(commentsSection);
        commentsSection.appendChild(
          createErrorState(
            err instanceof ApiError ? err.message : 'Không thể tải bình luận',
            () => void loadComments()
          )
        );
      }
    };

    commentsToggleBtn.addEventListener('click', () => {
      commentsExpanded = !commentsExpanded;
      commentsSection.style.display = commentsExpanded ? 'flex' : 'none';
      if (commentsExpanded) {
        void loadComments();
      }
    });

    return el(
      'article',
      { className: 'post-card stack-sm' },
      el(
        'div',
        { className: 'row-between' },
        el(
          'div',
          { className: 'row' },
          createAvatar(post.author.full_name, post.author.avatar_url, 'md'),
          el(
            'div',
            {},
            el('strong', { text: post.author.full_name }),
            el('div', {
              className: 'text-sm text-muted',
              text: `@${post.author.username} • ${formatDateTime(post.created_at)}`,
            })
          )
        ),
        el('div', { className: 'row' }, ...actionButtons)
      ),
      el('div', { className: 'post-content', text: post.content }),
      renderAttachmentsList(post.attachments),
      reactionBar,
      el('div', { className: 'row' }, commentsToggleBtn),
      commentsSection
    );
  };

  await loadAll();
}
