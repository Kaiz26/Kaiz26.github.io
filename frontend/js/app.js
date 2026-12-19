/**
 * CommunityOS (IT3180) — Main Frontend Controller (Pure Vanilla JavaScript)
 * Triển khai đầy đủ các luồng nghiệp vụ trong docs/SPEC.md:
 *  - Tài khoản, Hồ sơ & Quyền riêng tư (hide_email, hide_birth_date)
 *  - Cộng đồng PUBLIC/PRIVATE, ARCHIVED & Phân quyền RBAC 4 cấp (OWNER > ADMIN > MODERATOR > MEMBER)
 *  - Auto-Approval Rules & Join Requests (AUTO vs MANUAL)
 *  - Bài viết (PENDING/PUBLISHED/REMOVED), Bình luận đa cấp (parent_id + xóa mềm), 5 loại Reaction
 *  - Báo cáo vi phạm (RESOLVED/DISMISSED + violation_count)
 *  - Audit Logs (Trigger POST_CREATED + SYSTEM + quản trị) & Dashboard v_group_activity_stats
 */
(function (root) {
  'use strict';

  const REACTION_META = [
    { type: 'LIKE', icon: '👍', label: 'Thích' },
    { type: 'LOVE', icon: '❤️', label: 'Yêu thích' },
    { type: 'HAHA', icon: '😂', label: 'Haha' },
    { type: 'SAD', icon: '😢', label: 'Buồn' },
    { type: 'ANGRY', icon: '😡', label: 'Phẫn nộ' },
  ];

  const SOLE_ADMIN_USERNAME = 'admin_tuyen';

  const ROLE_BADGE = {
    ADMIN: 'badge-amber',
    USER: 'badge-neutral',
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderAvatar(fullName, userId, small = false) {
    const words = String(fullName || 'U')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const initials =
      words.length >= 2
        ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
        : String(fullName || 'U').slice(0, 2).toUpperCase();
    const colorIdx = Math.abs(Number(userId || 0)) % 6;
    return `<span class="avatar ${small ? 'avatar-sm' : ''} avatar-c${colorIdx}" aria-hidden="true">${esc(initials)}</span>`;
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function toast(message, type = 'info') {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    box.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  const state = {
    api: null,
    currentUser: null,
    demoUsers: [],
    groups: [],
    selectedGroupId: 1,
    selectedGroupDetail: null,
    activeWsTab: 'feed',
    postStatusFilter: 'PUBLISHED',
    membersStatusFilter: 'ALL',
    requestsStatusFilter: 'ALL',
    reportsStatusFilter: 'ALL',
    auditActionFilter: '',
    expandedComments: new Set(),
    commentsCache: {},
  };

  // ==================== MODAL HELPERS ====================
  function openModal(id) {
    document.getElementById(id).hidden = false;
  }
  function closeModal(id) {
    document.getElementById(id).hidden = true;
  }

  // ==================== AUTH & DEMO SWITCHER ====================
  async function loadAuthAndDemoUsers() {
    const [meRes, demoRes] = await Promise.all([state.api.get('/api/auth/me'), state.api.get('/api/demo/users')]);
    state.currentUser = meRes.user || null;
    state.demoUsers = demoRes.users || [];

    renderTopbarAuth();
    renderDemoSwitcher();
  }

  function isSoleAdminUser() {
    return Boolean(state.currentUser && state.currentUser.username === SOLE_ADMIN_USERNAME);
  }

  function renderDemoSwitcher() {
    const sel = document.getElementById('quick-demo-account');
    sel.innerHTML =
      '<option value="">— Khách (Guest) —</option>' +
      state.demoUsers
        .map((u) => {
          const roleTag = u.username === SOLE_ADMIN_USERNAME ? 'ADMIN' : 'USER';
          return `<option value="${esc(u.username)}">[${roleTag}] ${esc(u.full_name)}</option>`;
        })
        .join('');
    sel.value = state.currentUser ? state.currentUser.username : '';

    // Chỉ ADMIN Nguyễn Văn Tuyên mới thấy nút Tạo nhóm
    const createBtn = document.getElementById('btn-open-create-group');
    if (createBtn) createBtn.hidden = !isSoleAdminUser();
  }

  function switchAuthModalTab(tab) {
    document.querySelectorAll('#auth-modal-tabs .pill-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.authTab === tab);
    });
    document.getElementById('form-login').hidden = tab !== 'login';
    document.getElementById('form-register').hidden = tab !== 'register';
  }

  function renderTopbarAuth() {
    const area = document.getElementById('auth-user-area');
    if (state.currentUser) {
      area.innerHTML = `
        <button id="btn-my-profile" class="user-chip" type="button" title="Xem & chỉnh sửa hồ sơ và quyền riêng tư">
          ${renderAvatar(state.currentUser.full_name, state.currentUser.id, true)}
          <span class="hide-sm">${esc(state.currentUser.username)}</span>
          ${state.currentUser.violation_count > 0 ? `<span class="badge badge-rose">${state.currentUser.violation_count}</span>` : ''}
        </button>
        <button id="btn-logout" class="btn btn-ghost btn-sm" type="button" title="Đăng xuất">Thoát</button>
      `;
      document.getElementById('btn-my-profile').addEventListener('click', () => openUserProfileModal(state.currentUser.id));
      document.getElementById('btn-logout').addEventListener('click', async () => {
        await state.api.post('/api/auth/logout');
        toast('Đã đăng xuất (chế độ Khách).', 'info');
        await refreshAll();
      });
    } else {
      area.innerHTML = `
        <button id="btn-open-login" class="btn btn-outline btn-sm" type="button">Đăng nhập</button>
        <button id="btn-open-register" class="btn btn-primary btn-sm" type="button">Đăng ký</button>
      `;
      document.getElementById('btn-open-login').addEventListener('click', () => {
        switchAuthModalTab('login');
        openModal('modal-auth');
      });
      document.getElementById('btn-open-register').addEventListener('click', () => {
        switchAuthModalTab('register');
        openModal('modal-auth');
      });
    }
  }

  // ==================== GROUPS SIDEBAR ====================
  async function loadGroups() {
    const search = document.getElementById('group-search-input').value.trim();
    const status = document.getElementById('group-status-filter').value;
    const qs = new URLSearchParams();
    if (search) qs.set('search', search);
    if (status !== 'ALL') qs.set('status', status);

    const res = await state.api.get(`/api/groups?${qs.toString()}`);
    state.groups = res.groups || [];
    renderGroupsSidebar();

    if (state.groups.length === 0) {
      state.selectedGroupId = null;
      document.getElementById('group-workspace').hidden = true;
      document.getElementById('group-empty-state').hidden = false;
      return;
    }

    if (!state.selectedGroupId || !state.groups.some((g) => g.id === state.selectedGroupId)) {
      state.selectedGroupId = state.groups[0].id;
    }

    document.getElementById('group-empty-state').hidden = true;
    document.getElementById('group-workspace').hidden = false;
    await loadSelectedGroup();
  }

  function renderGroupsSidebar() {
    const container = document.getElementById('groups-list');
    if (state.groups.length === 0) {
      container.innerHTML = '<div class="muted" style="padding:12px">Không tìm thấy cộng đồng phù hợp.</div>';
      return;
    }

    container.innerHTML = state.groups
      .map((g) => {
        const active = g.id === state.selectedGroupId;
        let myBadge = '';
        if (g.my_membership) {
          if (g.my_membership.status === 'ACTIVE') {
            myBadge = `<span class="badge ${ROLE_BADGE[g.my_membership.role] || 'badge-neutral'}">${esc(g.my_membership.role)}</span>`;
          } else if (g.my_membership.status === 'BANNED') {
            myBadge = '<span class="badge badge-rose">BANNED</span>';
          } else {
            myBadge = '<span class="badge badge-neutral">LEFT</span>';
          }
        } else if (g.has_pending_request) {
          myBadge = '<span class="badge badge-amber">PENDING</span>';
        }

        return `
          <button class="group-item ${active ? 'active' : ''}" data-select-group="${g.id}" type="button">
            <div class="group-item-title">${esc(g.name)}</div>
            <div class="group-item-meta">
              <span class="badge ${g.privacy === 'PRIVATE' ? 'badge-violet' : 'badge-emerald'}">${esc(g.privacy)}</span>
              ${g.require_post_approval ? '<span class="badge badge-amber">Duyệt bài</span>' : ''}
              ${g.status === 'ARCHIVED' ? '<span class="badge badge-rose">ARCHIVED</span>' : ''}
              ${myBadge}
            </div>
            <div class="group-item-meta">
              <span>👥 ${g.active_member_count} TV</span>
              <span>•</span>
              <span>📝 ${g.published_post_count} bài</span>
              ${g.open_report_count > 0 ? `<span>• ⚠️ ${g.open_report_count} báo cáo mở</span>` : ''}
            </div>
          </button>
        `;
      })
      .join('');
  }

  // ==================== SELECTED GROUP WORKSPACE ====================
  async function loadSelectedGroup() {
    if (!state.selectedGroupId) return;
    const res = await state.api.get(`/api/groups/${state.selectedGroupId}`);
    const g = res.group;
    state.selectedGroupDetail = g;

    renderGroupHero(g);
    renderGroupsSidebar();

    const wsTabs = document.getElementById('ws-tabs');
    const lockCard = document.getElementById('ws-private-lock');

    if (!g.can_view_content) {
      wsTabs.hidden = true;
      lockCard.hidden = false;
      document.querySelectorAll('.ws-panel').forEach((p) => p.classList.remove('active'));
      document.getElementById('posts-feed-list').innerHTML = '';
      document.getElementById('members-table-wrap').innerHTML = '';

      if (g.my_membership?.status === 'LEFT') {
        lockCard.innerHTML = `
          <h3>🔒 Bạn không có quyền xem cộng đồng riêng tư này</h3>
          <p>Bạn không còn là thành viên hoạt động của nhóm (đã bị <strong>Admin kick</strong> hoặc đã rời nhóm) nên không thể xem, đọc bài viết, bình luận và danh sách thành viên.</p>
        `;
      } else if (g.my_membership?.status === 'BANNED') {
        lockCard.innerHTML = `
          <h3>🚫 Tài khoản của bạn đã bị cấm (BANNED) khỏi cộng đồng này</h3>
          <p>Bạn không thể xem, đọc nội dung hoặc gửi yêu cầu tham gia lại nhóm riêng tư này.</p>
        `;
      } else {
        lockCard.innerHTML = `
          <h3>🔒 Đây là cộng đồng riêng tư (PRIVATE)</h3>
          <p>Chỉ thành viên đang hoạt động (<code>ACTIVE</code>) mới có thể xem, đọc bài viết, bình luận và danh sách thành viên. Hãy gửi yêu cầu tham gia ở phía trên.</p>
        `;
      }
      return;
    }

    wsTabs.hidden = false;
    lockCard.hidden = true;
    await renderActiveWsTab();
  }

  function myRoleInGroup() {
    const m = state.selectedGroupDetail?.my_membership;
    return m && m.status === 'ACTIVE' ? m.role : null;
  }

  function renderGroupHero(g) {
    document.getElementById('ws-group-name').textContent = g.name;
    document.getElementById('ws-group-desc').textContent = g.description || 'Chưa có mô tả cho cộng đồng này.';

    const privEl = document.getElementById('ws-group-privacy');
    privEl.textContent = g.privacy;
    privEl.className = `badge ${g.privacy === 'PRIVATE' ? 'badge-violet' : 'badge-emerald'}`;

    const appEl = document.getElementById('ws-group-approval');
    appEl.textContent = g.require_post_approval ? 'Bật duyệt bài (USER → PENDING)' : 'Đăng bài tự do';
    appEl.className = `badge ${g.require_post_approval ? 'badge-amber' : 'badge-neutral'}`;

    const stEl = document.getElementById('ws-group-status');
    stEl.textContent = g.status;
    stEl.className = `badge ${g.status === 'ACTIVE' ? 'badge-blue' : 'badge-rose'}`;

    const role = myRoleInGroup();
    const isAdmin = role === 'ADMIN';

    // Chỉ ADMIN (Nguyễn Văn Tuyên) mới thấy các tab quản trị
    document.querySelectorAll('#ws-tabs .ws-tab').forEach((btn) => {
      const t = btn.dataset.wsTab;
      if (t === 'approvals' || t === 'reports' || t === 'audit' || t === 'stats') btn.hidden = !isAdmin;
      else btn.hidden = false;
    });

    const activeBtn = document.querySelector(`#ws-tabs .ws-tab[data-ws-tab="${state.activeWsTab}"]`);
    if (!activeBtn || activeBtn.hidden) {
      state.activeWsTab = 'feed';
    }
    document.querySelectorAll('#ws-tabs .ws-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.wsTab === state.activeWsTab);
    });

    // Actions trên hero
    const actionsEl = document.getElementById('ws-group-actions');
    const actionBtns = [];
    if (role) {
      actionBtns.push(`<span class="badge ${ROLE_BADGE[role]}">Vai trò: ${role}</span>`);
    }
    if (isAdmin && g.status === 'ACTIVE') {
      actionBtns.push(`<button id="btn-edit-group" class="btn btn-outline btn-sm" type="button">⚙ Cài đặt nhóm</button>`);
      actionBtns.push(`<button id="btn-archive-group" class="btn btn-danger-soft btn-sm" type="button">📦 Lưu trữ nhóm</button>`);
    }
    if (role === 'USER' && g.status === 'ACTIVE') {
      actionBtns.push(`<button id="btn-leave-group" class="btn btn-ghost btn-sm" type="button">Rời nhóm</button>`);
    }
    actionsEl.innerHTML = actionBtns.join('');

    if (document.getElementById('btn-edit-group')) {
      document.getElementById('btn-edit-group').addEventListener('click', () => openGroupModal(g));
    }
    if (document.getElementById('btn-archive-group')) {
      document.getElementById('btn-archive-group').addEventListener('click', async () => {
        if (!confirm(`Bạn chắc chắn muốn lưu trữ (ARCHIVED) nhóm "${g.name}"?`)) return;
        try {
          await state.api.post(`/api/groups/${g.id}/archive`);
          toast('Đã chuyển nhóm sang trạng thái ARCHIVED và ghi Audit Log.', 'ok');
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }
    if (document.getElementById('btn-leave-group')) {
      document.getElementById('btn-leave-group').addEventListener('click', async () => {
        try {
          await state.api.post(`/api/groups/${g.id}/leave`);
          toast('Bạn đã rời nhóm (lịch sử thành viên được giữ ở trạng thái LEFT).', 'info');
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }

    // Join Request Box nếu người dùng chưa là ACTIVE member
    const joinBox = document.getElementById('ws-join-box');
    if (!state.currentUser) {
      joinBox.hidden = false;
      joinBox.className = 'join-box';
      joinBox.innerHTML = `Bạn đang xem với tư cách <strong>Khách (Guest)</strong>. Hãy đăng nhập hoặc chọn tài khoản demo ở góc trên để tham gia cộng đồng và tương tác.`;
    } else if (role || g.status !== 'ACTIVE') {
      joinBox.hidden = true;
    } else if (g.my_membership?.status === 'BANNED') {
      joinBox.hidden = false;
      joinBox.className = 'join-box join-banned';
      joinBox.innerHTML = `<strong>🚫 Tài khoản của bạn đang bị CẤM (BANNED) khỏi nhóm này</strong> (BR-MEM-06: không thể gửi yêu cầu gia nhập). Lý do: <em>${esc(g.my_membership.ban_reason)}</em>.`;
    } else if (g.has_pending_request) {
      joinBox.hidden = false;
      joinBox.className = 'join-box join-pending';
      joinBox.innerHTML = `<strong>⏳ Yêu cầu tham gia của bạn đang ở trạng thái PENDING</strong> — vui lòng chờ OWNER / ADMIN xét duyệt thủ công (BR-AUTO-10: chặn gửi trùng đơn PENDING).`;
    } else {
      joinBox.hidden = false;
      joinBox.className = 'join-box';
      joinBox.innerHTML = `
        <form id="form-join-group" class="stack-form">
          <div>
            <strong>Tham gia cộng đồng này</strong>
            ${g.auto_approve_summary?.is_enabled ? '<span class="badge badge-emerald" style="margin-left:6px">⚡ Có bật Auto-Approval</span>' : '<span class="badge badge-neutral" style="margin-left:6px">Duyệt thủ công</span>'}
          </div>
          <div class="comment-form-row">
            <input id="in-join-answer" type="text" placeholder="Nhập câu trả lời đăng ký (VD: Em học môn IT3180 muốn tham gia)..." required />
            <button class="btn btn-primary btn-sm" type="submit">Gửi yêu cầu tham gia</button>
          </div>
        </form>
      `;
      document.getElementById('form-join-group').addEventListener('submit', async (e) => {
        e.preventDefault();
        const answer = document.getElementById('in-join-answer').value.trim();
        try {
          const res = await state.api.post(`/api/groups/${g.id}/join-requests`, { answer_text: answer });
          if (res.auto_approved) {
            toast('⚡ TỰ ĐỘNG DUYỆT THÀNH CÔNG (AUTO)! Bạn đã trở thành thành viên và hệ thống đã ghi Audit Log.', 'ok');
          } else {
            const reasons = res.evaluation?.failed_reasons?.length
              ? ` Lý do chuyển PENDING: ${res.evaluation.failed_reasons.join(' ')}`
              : '';
            toast(`Đã gửi yêu cầu ở trạng thái PENDING để quản trị viên duyệt thủ công.${reasons}`, 'info');
          }
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    }
  }

  async function renderActiveWsTab() {
    document.querySelectorAll('.ws-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `ws-panel-${state.activeWsTab}`);
    });

    if (state.activeWsTab === 'feed') await renderFeedTab();
    else if (state.activeWsTab === 'members') await renderMembersTab();
    else if (state.activeWsTab === 'approvals') await renderApprovalsTab();
    else if (state.activeWsTab === 'reports') await renderReportsTab();
    else if (state.activeWsTab === 'audit') await renderAuditTab();
    else if (state.activeWsTab === 'stats') await renderStatsTab();
  }

  // ==================== TAB 1: FEED, POSTS, COMMENTS & REACTIONS ====================
  async function renderFeedTab() {
    const g = state.selectedGroupDetail;
    const role = myRoleInGroup();
    const isAdmin = role === 'ADMIN';

    // Composer visibility
    const composer = document.getElementById('post-composer-card');
    composer.hidden = !(role && g.status === 'ACTIVE');
    if (!composer.hidden) {
      const hint = document.getElementById('post-composer-hint');
      hint.textContent =
        g.require_post_approval && role === 'USER'
          ? 'Nhóm bật kiểm duyệt: bài viết của USER sẽ ở trạng thái PENDING chờ ADMIN duyệt.'
          : 'Vai trò ADMIN đăng bài trực tiếp ở trạng thái PUBLISHED.';
    }

    // Status filter tabs
    document.querySelectorAll('#feed-status-filters .mod-only').forEach((b) => (b.hidden = !isAdmin));
    if (!isAdmin) state.postStatusFilter = 'PUBLISHED';
    document.querySelectorAll('#feed-status-filters .pill-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.postStatus === state.postStatusFilter);
    });

    const res = await state.api.get(`/api/groups/${g.id}/posts?status=${state.postStatusFilter}`);
    const posts = res.posts || [];
    const listEl = document.getElementById('posts-feed-list');

    if (posts.length === 0) {
      listEl.innerHTML = '<div class="empty-card"><p>Chưa có bài viết nào trong mục này.</p></div>';
      return;
    }

    listEl.innerHTML = posts
      .map((p) => {
        const isAuthor = state.currentUser && state.currentUser.id === p.author_id;
        const canEdit = isAuthor && g.status === 'ACTIVE' && p.status !== 'REMOVED';
        const canDelete = (isAuthor || isAdmin) && g.status === 'ACTIVE' && p.status !== 'REMOVED';
        const canModerate = isAdmin && g.status === 'ACTIVE' && p.status === 'PENDING';
        const canInteract = Boolean(role && g.status === 'ACTIVE' && p.status === 'PUBLISHED');

        const statusBadgeCls =
          p.status === 'PUBLISHED'
            ? 'badge-emerald'
            : p.status === 'PENDING'
              ? 'badge-amber'
              : 'badge-rose';

        const reactionBtns = REACTION_META.map((rm) => {
          const cnt = p.reactions?.counts?.[rm.type] || 0;
          const isMine = p.reactions?.user_reaction === rm.type;
          return `
            <button class="react-btn ${isMine ? 'active' : ''}" data-react-post="${p.id}" data-react-type="${rm.type}" ${canInteract ? '' : 'disabled'} type="button" title="${rm.label}">
              <span>${rm.icon}</span>
              <span>${cnt > 0 ? cnt : ''}</span>
            </button>
          `;
        }).join('');

        return `
          <article class="post-card status-${p.status.toLowerCase()}" data-post-id="${p.id}">
            <div class="post-head">
              <div class="author-block">
                ${renderAvatar(p.author_full_name, p.author_id)}
                <div class="author-meta">
                  <button class="author-link" data-view-user="${p.author_id}" type="button">${esc(p.author_full_name)} <span class="muted" style="font-weight:500">@${esc(p.author_username)}</span></button>
                  <span class="post-time">${fmtDate(p.created_at)} • Bài #${p.id}</span>
                </div>
              </div>
              <div class="inline-actions">
                <span class="badge ${statusBadgeCls}">${esc(p.status)}</span>
                ${canModerate ? `<button class="btn btn-emerald-soft btn-xs" data-mod-post="${p.id}" data-decision="approve" type="button">✓ Duyệt bài</button><button class="btn btn-danger-soft btn-xs" data-mod-post="${p.id}" data-decision="reject" type="button">✕ Từ chối</button>` : ''}
                ${canEdit ? `<button class="btn btn-outline btn-xs" data-edit-post="${p.id}" type="button">Sửa</button>` : ''}
                ${canDelete ? `<button class="btn btn-danger-soft btn-xs" data-delete-post="${p.id}" type="button">Xóa bài viết</button>` : ''}
              </div>
            </div>

            <div class="post-body">${p.status === 'REMOVED' ? '<em class="muted">[Bài viết đã được chuyển sang trạng thái REMOVED — bảo toàn lịch sử kiểm toán &amp; bình luận]</em>' : esc(p.content)}</div>

            <div class="post-actions-bar">
              <div class="reaction-bar">${reactionBtns}</div>
              <div class="inline-actions">
                <button class="btn btn-outline btn-xs" data-toggle-comments="${p.id}" type="button">
                  💬 Bình luận (${p.comment_count})
                </button>
                ${canInteract ? `<button class="btn btn-ghost btn-xs" data-report-post="${p.id}" type="button">⚑ Báo cáo</button>` : ''}
              </div>
            </div>

            <div id="comments-box-${p.id}" class="comments-wrap" ${state.expandedComments.has(p.id) ? '' : 'hidden'}></div>
          </article>
        `;
      })
      .join('');

    // Tự động load bình luận cho các bài đang mở sẵn
    for (const p of posts) {
      if (state.expandedComments.has(p.id)) {
        await loadAndRenderComments(p.id, p.status === 'PUBLISHED');
      }
    }
  }

  async function loadAndRenderComments(postId, postIsPublished) {
    const box = document.getElementById(`comments-box-${postId}`);
    if (!box) return;

    const res = await state.api.get(`/api/posts/${postId}/comments`);
    const comments = res.comments || [];
    state.commentsCache[postId] = comments;

    const role = myRoleInGroup();
    const isAdmin = role === 'ADMIN';
    const canComment = Boolean(role && state.selectedGroupDetail?.status === 'ACTIVE' && postIsPublished);

    // Dựng cây đa cấp từ parent_id
    const byId = new Map();
    const roots = [];
    for (const c of comments) byId.set(c.id, { ...c, children: [] });
    for (const node of byId.values()) {
      if (node.parent_id && byId.has(node.parent_id)) {
        byId.get(node.parent_id).children.push(node);
      } else {
        roots.push(node);
      }
    }

    const renderTreeHtml = (node, depth = 0) => {
      const indent = Math.min(depth, 4) * 20;
      const isAuthor = state.currentUser && state.currentUser.id === node.author_id;
      const canDelete = (isAuthor || isAdmin) && node.status !== 'REMOVED' && state.selectedGroupDetail?.status === 'ACTIVE';

      const childrenHtml = node.children.map((ch) => renderTreeHtml(ch, depth + 1)).join('');
      return `
        <div class="comment-node ${depth > 0 ? 'is-reply' : ''} ${node.status === 'REMOVED' ? 'comment-removed' : ''}" style="margin-left:${indent}px">
          <div class="comment-meta">
            <span class="inline-actions">
              ${renderAvatar(node.author_full_name, node.author_id, true)}
              <button class="author-link" data-view-user="${node.author_id}" type="button">${esc(node.author_full_name)}</button>
              <span class="muted">@${esc(node.author_username)} • ${fmtDate(node.created_at)}${node.parent_id ? ` ↳ #${node.parent_id}` : ''}</span>
            </span>
            <div class="inline-actions">
              ${canComment ? `<button class="btn btn-ghost btn-xs" data-reply-comment="${node.id}" data-reply-post="${postId}" type="button">Trả lời</button>` : ''}
              ${canComment && node.status !== 'REMOVED' ? `<button class="btn btn-ghost btn-xs" data-report-comment="${node.id}" type="button">⚑ Báo cáo</button>` : ''}
              ${canDelete ? `<button class="btn btn-danger-soft btn-xs" data-delete-comment="${node.id}" data-post-id="${postId}" type="button">Xóa</button>` : ''}
            </div>
          </div>
          <div class="comment-text">${node.status === 'REMOVED' ? '[Bình luận đã bị gỡ (REMOVED) — giữ nguyên cấu trúc chuỗi phản hồi con]' : esc(node.content)}</div>
        </div>
        ${childrenHtml}
      `;
    };

    const treeHtml =
      roots.length === 0
        ? '<p class="muted">Chưa có bình luận nào trên bài viết này.</p>'
        : roots.map((r) => renderTreeHtml(r, 0)).join('');

    const formHtml = canComment
      ? `
        <form class="comment-form-row" data-comment-form="${postId}">
          <input type="hidden" name="parent_id" value="" />
          <input type="text" name="content" placeholder="Viết bình luận mới..." required />
          <button class="btn btn-primary btn-sm" type="submit">Gửi</button>
        </form>
        <div class="muted small-note" id="reply-indicator-${postId}" hidden></div>
      `
      : '';

    box.innerHTML = treeHtml + formHtml;
  }

  // ==================== TAB 2: MEMBERS & RBAC ====================
  async function renderMembersTab() {
    const g = state.selectedGroupDetail;
    const role = myRoleInGroup();
    const isAdmin = role === 'ADMIN';
    const filterSel = document.getElementById('members-status-filter');
    filterSel.hidden = !isAdmin;

    const res = await state.api.get(`/api/groups/${g.id}/members?status=${state.membersStatusFilter}`);
    const members = res.members || [];
    const wrap = document.getElementById('members-table-wrap');

    if (members.length === 0) {
      wrap.innerHTML = '<p class="muted">Không có thành viên nào khớp bộ lọc.</p>';
      return;
    }

    const rows = members
      .map((m) => {
        const isMe = state.currentUser && state.currentUser.id === m.user_id;
        const statusCls = m.status === 'ACTIVE' ? 'badge-emerald' : m.status === 'BANNED' ? 'badge-rose' : 'badge-neutral';
        let controls = '<span class="muted">—</span>';

        if (isAdmin && g.status === 'ACTIVE' && !isMe && m.role === 'USER') {
          const btns = [];
          if (m.status === 'ACTIVE') {
            btns.push(`<button class="btn btn-outline btn-xs" data-kick-user="${m.user_id}" type="button">Kick</button>`);
            btns.push(`<button class="btn btn-danger-soft btn-xs" data-ban-user="${m.user_id}" type="button">Ban</button>`);
          } else if (m.status === 'BANNED') {
            btns.push(`<button class="btn btn-emerald-soft btn-xs" data-unban-user="${m.user_id}" type="button">Gỡ Ban (→ LEFT)</button>`);
          }
          if (btns.length > 0) controls = `<div class="inline-actions">${btns.join('')}</div>`;
        }

        return `
          <tr>
            <td>
              <div class="author-block">
                ${renderAvatar(m.full_name, m.user_id, true)}
                <div class="author-meta">
                  <button class="author-link" data-view-user="${m.user_id}" type="button">${esc(m.full_name)}</button>
                  <span class="muted small-note">@${esc(m.username)} • ${m.email ? esc(m.email) : '<em>Email đã ẩn</em>'}</span>
                </div>
              </div>
            </td>
            <td><span class="badge ${ROLE_BADGE[m.role] || 'badge-neutral'}">${esc(m.role)}</span></td>
            <td>
              <span class="badge ${statusCls}">${esc(m.status)}</span>
              ${m.status === 'BANNED' ? `<div class="muted small-note">Bởi @${esc(m.banned_by_username)}: ${esc(m.ban_reason)}</div>` : ''}
            </td>
            <td><span class="badge ${m.violation_count > 0 ? 'badge-rose' : 'badge-neutral'}">${m.violation_count}</span></td>
            <td class="muted">${fmtDate(m.joined_at)}</td>
            <td>${controls}</td>
          </tr>
        `;
      })
      .join('');

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Thành viên</th>
            <th>Vai trò RBAC</th>
            <th>Trạng thái</th>
            <th>Vi phạm</th>
            <th>Ngày tham gia</th>
            <th>Thao tác quản trị</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  // ==================== TAB 3: AUTO-APPROVAL & JOIN REQUESTS ====================
  async function renderApprovalsTab() {
    const g = state.selectedGroupDetail;
    const [ruleRes, reqRes] = await Promise.all([
      state.api.get(`/api/groups/${g.id}/auto-approve-rules`),
      state.api.get(`/api/groups/${g.id}/join-requests?status=${state.requestsStatusFilter}`),
    ]);

    const rule = ruleRes.rule;
    document.getElementById('rule-enabled').checked = Boolean(rule.is_enabled);
    document.getElementById('rule-min-age').value = rule.min_account_age_days ?? '';
    document.getElementById('rule-max-violations').value = rule.max_violations ?? '';
    document.getElementById('rule-keyword').value = rule.required_keyword ?? '';

    const listEl = document.getElementById('join-requests-list');
    const requests = reqRes.join_requests || [];
    if (requests.length === 0) {
      listEl.innerHTML = '<p class="muted">Không có yêu cầu gia nhập nào.</p>';
      return;
    }

    listEl.innerHTML = requests
      .map((r) => {
        const ageDays = Math.floor((Date.now() - Date.parse(r.user_created_at)) / 86400000);
        const stCls = r.status === 'APPROVED' ? 'badge-emerald' : r.status === 'PENDING' ? 'badge-amber' : 'badge-rose';
        return `
          <div class="item-card ${r.status === 'PENDING' ? 'card-open' : ''}">
            <div class="item-card-head">
              <div>
                <button class="author-link" data-view-user="${r.user_id}" type="button">${esc(r.full_name)} (@${esc(r.username)})</button>
                <span class="muted"> • Tuổi TK: ${ageDays} ngày • Vi phạm: ${r.violation_count}</span>
              </div>
              <div class="inline-actions">
                <span class="badge ${stCls}">${esc(r.status)}</span>
                ${r.decision_type ? `<span class="badge ${r.decision_type === 'AUTO' ? 'badge-emerald' : 'badge-blue'}">${esc(r.decision_type)}</span>` : ''}
              </div>
            </div>
            <div>"${esc(r.answer_text || '(Không có câu trả lời)')}"</div>
            <div class="muted small-note">
              Gửi lúc: ${fmtDate(r.created_at)}
              ${r.reviewed_at ? ` • Xử lý lúc: ${fmtDate(r.reviewed_at)} ${r.reviewed_by_username ? `bởi @${esc(r.reviewed_by_username)}` : '(SYSTEM AUTO)'}` : ''}
            </div>
            ${
              r.status === 'PENDING' && g.status === 'ACTIVE'
                ? `<div class="inline-actions">
                    <button class="btn btn-emerald-soft btn-xs" data-review-req="${r.id}" data-decision="approve" type="button">✓ Duyệt thủ công (MANUAL)</button>
                    <button class="btn btn-danger-soft btn-xs" data-review-req="${r.id}" data-decision="reject" type="button">✕ Từ chối</button>
                  </div>`
                : ''
            }
          </div>
        `;
      })
      .join('');
  }

  // ==================== TAB 4: REPORTS MODERATION ====================
  async function renderReportsTab() {
    const g = state.selectedGroupDetail;
    const res = await state.api.get(`/api/groups/${g.id}/reports?status=${state.reportsStatusFilter}`);
    const reports = res.reports || [];
    const listEl = document.getElementById('reports-list');

    if (reports.length === 0) {
      listEl.innerHTML = '<p class="muted">Không có báo cáo vi phạm nào.</p>';
      return;
    }

    listEl.innerHTML = reports
      .map((rp) => {
        const stCls = rp.status === 'OPEN' ? 'badge-amber' : rp.status === 'RESOLVED' ? 'badge-rose' : 'badge-neutral';
        const targetLabel = rp.post_id ? `Bài viết #${rp.post_id}` : `Bình luận #${rp.comment_id}`;
        return `
          <div class="item-card ${rp.status === 'OPEN' ? 'card-open' : ''}">
            <div class="item-card-head">
              <div>
                <strong>Báo cáo #${rp.id}</strong> • Đối tượng: <code>${targetLabel}</code> (tác giả: @${esc(rp.target_author_username)})
              </div>
              <div class="inline-actions">
                <span class="badge badge-violet">${esc(rp.reason)}</span>
                <span class="badge ${stCls}">${esc(rp.status)}</span>
              </div>
            </div>
            <div class="info-callout"><strong>Nội dung bị báo cáo:</strong> "${esc(rp.target_content || '')}"</div>
            <div class="muted">Người báo cáo: <strong>@${esc(rp.reporter_username)}</strong> — ${esc(rp.description || 'Không có mô tả thêm')} (${fmtDate(rp.created_at)})</div>
            ${
              rp.status === 'OPEN' && g.status === 'ACTIVE'
                ? `
                  <form class="stack-form" data-handle-report="${rp.id}">
                    <input type="text" name="resolution" placeholder="Ghi chú kết luận xử lý..." required />
                    <div class="inline-actions">
                      <label class="checkbox-line"><input type="checkbox" name="remove_content" checked /> Xóa nội dung vi phạm</label>
                      <label class="checkbox-line"><input type="checkbox" name="increment_violation" checked /> Tăng violation_count (+1)</label>
                    </div>
                    <div class="inline-actions">
                      <button class="btn btn-danger btn-xs" data-rpt-status="RESOLVED" type="submit">Xác nhận vi phạm (RESOLVED)</button>
                      <button class="btn btn-outline btn-xs" data-rpt-status="DISMISSED" type="submit">Bỏ qua (DISMISSED)</button>
                    </div>
                  </form>
                `
                : `<div class="muted small-note">Kết luận bởi @${esc(rp.handled_by_username)} lúc ${fmtDate(rp.handled_at)}: <em>${esc(rp.resolution)}</em></div>`
            }
          </div>
        `;
      })
      .join('');
  }

  // ==================== TAB 5: AUDIT LOGS ====================
  async function renderAuditTab() {
    const g = state.selectedGroupDetail;
    const qs = state.auditActionFilter ? `?action=${encodeURIComponent(state.auditActionFilter)}` : '';
    const res = await state.api.get(`/api/groups/${g.id}/audit-logs${qs}`);
    const logs = res.audit_logs || [];
    const wrap = document.getElementById('audit-logs-list');

    if (logs.length === 0) {
      wrap.innerHTML = '<p class="muted">Chưa có bản ghi kiểm toán nào.</p>';
      return;
    }

    const rows = logs
      .map((al) => {
        const isTrigger = al.details?.source === 'db_trigger';
        const actorHtml = al.actor_username
          ? `@${esc(al.actor_username)}${isTrigger ? ' <span class="badge badge-emerald">DB TRIGGER</span>' : ''}`
          : '<span class="badge badge-blue">SYSTEM (AUTO)</span>';
        return `
          <tr>
            <td class="muted" style="white-space:nowrap">${fmtDate(al.created_at)}</td>
            <td><code>${esc(al.action)}</code></td>
            <td>${actorHtml}</td>
            <td><code>${esc(al.target_type)} #${al.target_id ?? '—'}</code></td>
            <td><code style="word-break:break-word">${esc(al.details_json)}</code></td>
          </tr>
        `;
      })
      .join('');

    wrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>Thời gian (UTC → VN)</th>
            <th>Mã hành động (action)</th>
            <th>Tác nhân (actor)</th>
            <th>Đối tượng</th>
            <th>Chi tiết (details_json)</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  // ==================== TAB 6: DASHBOARD STATS ====================
  async function renderStatsTab() {
    const g = state.selectedGroupDetail;
    const [statsRes, approvalsRes, dailyRes] = await Promise.all([
      state.api.get(`/api/groups/${g.id}/stats`),
      state.api.get(`/api/groups/${g.id}/stats/approvals`),
      state.api.get(`/api/groups/${g.id}/stats/daily`),
    ]);

    const s = statsRes.stats;
    const ap = approvalsRes.approvals;
    const daily = dailyRes.daily || [];

    document.getElementById('stats-kpi-grid').innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Thành viên ACTIVE</div><div class="kpi-value">${s.active_member_count}</div></div>
      <div class="kpi-card"><div class="kpi-label">Bài viết PUBLISHED</div><div class="kpi-value">${s.published_post_count}</div></div>
      <div class="kpi-card"><div class="kpi-label">Bình luận PUBLISHED</div><div class="kpi-value">${s.published_comment_count}</div></div>
      <div class="kpi-card"><div class="kpi-label">Tổng Cảm xúc</div><div class="kpi-value">${s.reaction_count}</div></div>
      <div class="kpi-card"><div class="kpi-label">Báo cáo đang OPEN</div><div class="kpi-value" style="color:${s.open_report_count > 0 ? 'var(--rose)' : 'var(--emerald)'}">${s.open_report_count}</div></div>
      <div class="kpi-card"><div class="kpi-label">Hoạt động gần nhất</div><div class="kpi-value" style="font-size:0.9rem;margin-top:10px">${fmtDate(s.last_activity_at)}</div></div>
    `;

    const totalApproved = ap.auto_approved_count + ap.manual_approved_count;
    const manualPct = totalApproved > 0 ? 100 - ap.auto_approval_rate_percent : 0;

    document.getElementById('stats-approvals-box').innerHTML = `
      <div style="display:flex;justify-content:space-between;font-size:0.86rem">
        <span>Tự động (<strong>AUTO</strong>): <strong>${ap.auto_approved_count}</strong> (${ap.auto_approval_rate_percent}%)</span>
        <span>Thủ công (<strong>MANUAL</strong>): <strong>${ap.manual_approved_count}</strong> (${manualPct}%)</span>
      </div>
      <div class="progress-bar-track">
        <div class="bar-auto" style="width:${ap.auto_approval_rate_percent}%"></div>
        <div class="bar-manual" style="width:${manualPct}%"></div>
      </div>
      <div class="muted">
        Tổng đơn gia nhập: <strong>${ap.total_requests}</strong> • Đang chờ (PENDING): <strong>${ap.pending_count}</strong> • Từ chối (REJECTED): <strong>${ap.manual_rejected_count}</strong>
      </div>
      <div class="info-callout" style="margin-top:12px">
        Số liệu KPI được truy vấn trực tiếp từ SQLite View <code>v_group_activity_stats</code> với các truy vấn con độc lập để tránh nhân bản số liệu khi JOIN nhiều bảng.
      </div>
    `;

    if (daily.length === 0) {
      document.getElementById('stats-daily-box').innerHTML = '<p class="muted">Chưa có dữ liệu hoạt động theo ngày.</p>';
    } else {
      document.getElementById('stats-daily-box').innerHTML = `
        <table class="data-table">
          <thead>
            <tr><th>Ngày</th><th>Bài viết</th><th>Bình luận</th><th>Cảm xúc</th><th>Báo cáo</th><th>Audit</th></tr>
          </thead>
          <tbody>
            ${daily
              .map(
                (d) =>
                  `<tr><td><code>${esc(d.day)}</code></td><td>${d.posts}</td><td>${d.comments}</td><td>${d.reactions}</td><td>${d.reports}</td><td>${d.audit_events}</td></tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
    }
  }

  // ==================== PROFILE & PRIVACY MODAL ====================
  async function openUserProfileModal(userId) {
    try {
      const res = await state.api.get(`/api/users/${userId}`);
      const u = res.user;
      const isSelf = state.currentUser && state.currentUser.id === u.id;

      document.getElementById('profile-modal-title').textContent = isSelf
        ? `Hồ sơ & Cài đặt Quyền riêng tư (@${u.username})`
        : `Hồ sơ thành viên @${u.username}`;

      const ageDays = Math.floor((Date.now() - Date.parse(u.created_at)) / 86400000);
      const bodyEl = document.getElementById('profile-modal-body');

      if (!isSelf) {
        bodyEl.innerHTML = `
          <div class="stack-form">
            <div><strong style="font-size:1.05rem">${esc(u.full_name)}</strong> <span class="badge badge-neutral">@${esc(u.username)}</span></div>
            <p>${esc(u.bio || 'Chưa có giới thiệu.')}</p>
            <div class="info-callout">
              <div><strong>Email:</strong> ${u.email ? esc(u.email) : '<span class="badge badge-amber">Đã ẩn bởi người dùng (hide_email = 1)</span>'}</div>
              <div style="margin-top:6px"><strong>Ngày sinh:</strong> ${u.birth_date ? esc(u.birth_date) : '<span class="badge badge-amber">Đã ẩn bởi người dùng (hide_birth_date = 1)</span>'}</div>
              <div style="margin-top:6px"><strong>Tuổi tài khoản:</strong> ${ageDays} ngày • <strong>Số vi phạm:</strong> <span class="badge ${u.violation_count > 0 ? 'badge-rose' : 'badge-emerald'}">${u.violation_count}</span> • <strong>Trạng thái:</strong> ${esc(u.status)}</div>
            </div>
          </div>
        `;
      } else {
        bodyEl.innerHTML = `
          <form id="form-edit-profile" class="stack-form">
            <div class="info-callout">
              Chủ tài khoản luôn thấy đầy đủ Email &amp; Ngày sinh của mình (BR-PRIV-02). Khi bật cờ ẩn bên dưới, các tài khoản khác xem hồ sơ của bạn sẽ nhận giá trị <code>null</code> (BR-PRIV-03).
            </div>
            <div class="form-grid-2">
              <div class="field">
                <label>Username</label>
                <input type="text" value="${esc(u.username)}" disabled />
              </div>
              <div class="field">
                <label>Email</label>
                <input type="text" value="${esc(u.email)}" disabled />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="field">
                <label for="prof-fullname">Họ và tên *</label>
                <input id="prof-fullname" type="text" value="${esc(u.full_name)}" required />
              </div>
              <div class="field">
                <label for="prof-birth">Ngày sinh</label>
                <input id="prof-birth" type="date" value="${esc(u.birth_date || '')}" />
              </div>
            </div>
            <div class="field">
              <label for="prof-bio">Giới thiệu (Bio)</label>
              <textarea id="prof-bio" rows="2">${esc(u.bio || '')}</textarea>
            </div>
            <div class="info-callout">
              <div><strong>Cài đặt quyền riêng tư (PATCH /api/users/me/privacy):</strong></div>
              <label class="checkbox-line" style="margin-top:8px">
                <input id="priv-hide-email" type="checkbox" ${u.hide_email ? 'checked' : ''} />
                <span>Ẩn địa chỉ Email với người dùng khác (<code>hide_email</code>)</span>
              </label>
              <br />
              <label class="checkbox-line" style="margin-top:6px">
                <input id="priv-hide-birth" type="checkbox" ${u.hide_birth_date ? 'checked' : ''} />
                <span>Ẩn Ngày sinh với người dùng khác (<code>hide_birth_date</code>)</span>
              </label>
            </div>
            <div class="muted">Tuổi tài khoản: <strong>${ageDays} ngày</strong> • Số lần vi phạm: <strong>${u.violation_count}</strong></div>
            <button class="btn btn-primary" type="submit">Lưu hồ sơ &amp; Quyền riêng tư</button>
          </form>
        `;

        document.getElementById('form-edit-profile').addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await state.api.patch('/api/users/me', {
              full_name: document.getElementById('prof-fullname').value.trim(),
              birth_date: document.getElementById('prof-birth').value || null,
              bio: document.getElementById('prof-bio').value.trim(),
            });
            await state.api.patch('/api/users/me/privacy', {
              hide_email: document.getElementById('priv-hide-email').checked,
              hide_birth_date: document.getElementById('priv-hide-birth').checked,
            });
            toast('Đã cập nhật hồ sơ cá nhân và quyền riêng tư!', 'ok');
            closeModal('modal-profile');
            await refreshAll();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      }

      openModal('modal-profile');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ==================== CREATE / EDIT GROUP MODAL ====================
  function openGroupModal(groupToEdit = null) {
    if (!state.currentUser) {
      toast('Vui lòng đăng nhập để tạo hoặc chỉnh sửa cộng đồng.', 'info');
      openModal('modal-auth');
      return;
    }
    document.getElementById('group-modal-title').textContent = groupToEdit
      ? `Cài đặt cộng đồng: ${groupToEdit.name}`
      : 'Tạo cộng đồng mới';
    document.getElementById('gm-edit-id').value = groupToEdit ? String(groupToEdit.id) : '';
    document.getElementById('gm-name').value = groupToEdit ? groupToEdit.name : '';
    document.getElementById('gm-desc').value = groupToEdit ? groupToEdit.description : '';
    document.getElementById('gm-privacy').value = groupToEdit ? groupToEdit.privacy : 'PUBLIC';
    document.getElementById('gm-require-approval').checked = Boolean(groupToEdit?.require_post_approval);
    openModal('modal-group');
  }

  // ==================== SCHEMA 3NF & RBAC MODAL ====================
  function openSchemaModal() {
    document.getElementById('schema-modal-body').innerHTML = `
      <div class="stack-form">
        <div class="info-callout">
          <strong>Cơ sở dữ liệu SQLite chuẩn 3NF (PRAGMA foreign_keys = ON):</strong> Gồm <strong>10 bảng</strong>, <strong>1 Trigger</strong> (<code>trg_posts_after_insert_audit</code> tự động ghi <code>POST_CREATED</code>) và <strong>1 View</strong> (<code>v_group_activity_stats</code> tổng hợp KPI bằng truy vấn con độc lập).
        </div>
        <table class="data-table">
          <thead><tr><th>#</th><th>Tên bảng / Đối tượng</th><th>Vai trò cốt lõi &amp; Ràng buộc</th></tr></thead>
          <tbody>
            <tr><td>1</td><td><code>users</code></td><td>Tài khoản, mật khẩu <code>bcryptjs</code>, cờ <code>hide_email</code> / <code>hide_birth_date</code>, <code>violation_count</code></td></tr>
            <tr><td>2</td><td><code>groups</code></td><td>Cộng đồng <code>PUBLIC</code>/<code>PRIVATE</code>, cờ <code>require_post_approval</code>, trạng thái <code>ACTIVE</code>/<code>ARCHIVED</code></td></tr>
            <tr><td>3</td><td><code>group_members</code></td><td>Phân quyền 2 vai trò: duy nhất <code>ADMIN</code> (Nguyễn Văn Tuyên) &amp; <code>USER</code>, lưu lịch sử <code>ACTIVE/LEFT/BANNED</code></td></tr>
            <tr><td>4</td><td><code>join_requests</code></td><td>Đơn gia nhập kèm câu trả lời, phân loại <code>AUTO</code>/<code>MANUAL</code>, Partial Unique Index chặn trùng <code>PENDING</code></td></tr>
            <tr><td>5</td><td><code>auto_approve_rules</code></td><td>Quan hệ 1-1 với nhóm: <code>min_account_age_days</code>, <code>max_violations</code>, <code>required_keyword</code></td></tr>
            <tr><td>6</td><td><code>posts</code></td><td>Bài viết nhóm hỗ trợ hàng đợi duyệt <code>PENDING</code> &amp; xóa mềm <code>REMOVED</code></td></tr>
            <tr><td>7</td><td><code>comments</code></td><td>Bình luận đa cấp đệ quy qua <code>parent_id</code>, xóa mềm <code>REMOVED</code> bảo toàn nhánh con</td></tr>
            <tr><td>8</td><td><code>reactions</code></td><td>5 loại cảm xúc <code>LIKE/LOVE/HAHA/SAD/ANGRY</code>, ràng buộc <code>UNIQUE(user_id, post_id)</code></td></tr>
            <tr><td>9</td><td><code>reports</code></td><td>Báo cáo vi phạm với <code>CHECK</code> loại trừ lẫn nhau: đúng 1 <code>post_id</code> HOẶC đúng 1 <code>comment_id</code></td></tr>
            <tr><td>10</td><td><code>audit_logs</code></td><td>Nhật ký kiểm toán bất biến (append-only, không <code>ON DELETE CASCADE</code>)</td></tr>
          </tbody>
        </table>
      </div>
    `;
    openModal('modal-schema');
  }

  // ==================== GLOBAL EVENT WIRING ====================
  function bindEvents() {
    // Close modals
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) bd.hidden = true;
      });
    });

    // Quick Demo Account Switcher
    document.getElementById('quick-demo-account').addEventListener('change', async (e) => {
      const username = e.target.value;
      try {
        if (!username) {
          await state.api.post('/api/auth/logout');
          toast('Đã chuyển sang chế độ Khách (Guest).', 'info');
        } else {
          await state.api.post('/api/auth/login', { identifier: username, password: 'Demo123!' });
          toast(`Đã đăng nhập nhanh với tài khoản @${username}!`, 'ok');
        }
        await refreshAll();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('btn-open-schema').addEventListener('click', openSchemaModal);
    document.getElementById('btn-reset-demo').addEventListener('click', async () => {
      state.api.resetLocalDemo();
      toast('Đã khôi phục toàn bộ 10 bảng về dữ liệu mẫu database/seed.sql!', 'ok');
      await refreshAll();
    });

    // Auth modal tabs & forms
    document.getElementById('auth-modal-tabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      switchAuthModalTab(btn.dataset.authTab);
    });

    document.getElementById('form-login').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await state.api.post('/api/auth/login', {
          identifier: document.getElementById('login-identifier').value.trim(),
          password: document.getElementById('login-password').value,
        });
        closeModal('modal-auth');
        toast('Đăng nhập thành công!', 'ok');
        await refreshAll();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('form-register').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await state.api.post('/api/auth/register', {
          username: document.getElementById('reg-username').value.trim(),
          email: document.getElementById('reg-email').value.trim(),
          full_name: document.getElementById('reg-fullname').value.trim(),
          password: document.getElementById('reg-password').value,
          birth_date: document.getElementById('reg-birthdate').value || null,
          bio: document.getElementById('reg-bio').value.trim(),
        });
        closeModal('modal-auth');
        toast('Đăng ký tài khoản thành công!', 'ok');
        await refreshAll();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Sidebar group search, filter & select
    document.getElementById('group-search-input').addEventListener('input', () => loadGroups());
    document.getElementById('group-status-filter').addEventListener('change', () => loadGroups());
    document.getElementById('btn-open-create-group').addEventListener('click', () => openGroupModal(null));

    document.getElementById('groups-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-select-group]');
      if (!btn) return;
      state.selectedGroupId = Number(btn.dataset.selectGroup);
      state.expandedComments.clear();
      await loadSelectedGroup();
    });

    // Create / Edit Group Submit
    document.getElementById('form-group-modal').addEventListener('submit', async (e) => {
      e.preventDefault();
      const editId = document.getElementById('gm-edit-id').value;
      const payload = {
        name: document.getElementById('gm-name').value.trim(),
        description: document.getElementById('gm-desc').value.trim(),
        privacy: document.getElementById('gm-privacy').value,
        require_post_approval: document.getElementById('gm-require-approval').checked,
      };
      try {
        if (editId) {
          await state.api.patch(`/api/groups/${editId}`, payload);
          toast('Đã cập nhật thông tin cộng đồng và ghi Audit Log!', 'ok');
        } else {
          const res = await state.api.post('/api/groups', payload);
          state.selectedGroupId = res.group.id;
          toast(`Đã tạo cộng đồng "${payload.name}" (bạn là OWNER)!`, 'ok');
        }
        closeModal('modal-group');
        await loadGroups();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Workspace Tabs
    document.getElementById('ws-tabs').addEventListener('click', async (e) => {
      const btn = e.target.closest('.ws-tab');
      if (!btn || btn.hidden) return;
      state.activeWsTab = btn.dataset.wsTab;
      document.querySelectorAll('#ws-tabs .ws-tab').forEach((b) => b.classList.toggle('active', b === btn));
      await renderActiveWsTab();
    });

    // Feed status filter & Create Post
    document.getElementById('feed-status-filters').addEventListener('click', async (e) => {
      const btn = e.target.closest('.pill-tab');
      if (!btn) return;
      state.postStatusFilter = btn.dataset.postStatus;
      await renderFeedTab();
    });

    document.getElementById('form-create-post').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('in-post-content');
      const content = input.value.trim();
      if (!content) return;
      try {
        const res = await state.api.post(`/api/groups/${state.selectedGroupId}/posts`, { content });
        input.value = '';
        if (res.post.status === 'PENDING') {
          toast('Bài viết đã gửi vào hàng đợi kiểm duyệt (PENDING) & Trigger đã ghi POST_CREATED!', 'info');
        } else {
          toast('Đã đăng bài viết (PUBLISHED) & Trigger đã tự động ghi POST_CREATED vào Audit Logs!', 'ok');
        }
        await loadGroups();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Delegated clicks inside Feed (Reactions, Comments, Edit, Delete, Approve, Reject, Report, View User)
    document.getElementById('posts-feed-list').addEventListener('click', async (e) => {
      const viewUser = e.target.closest('[data-view-user]');
      if (viewUser) {
        await openUserProfileModal(Number(viewUser.dataset.viewUser));
        return;
      }

      const reactBtn = e.target.closest('button[data-react-post]');
      if (reactBtn && !reactBtn.disabled) {
        const postId = Number(reactBtn.dataset.reactPost);
        const type = reactBtn.dataset.reactType;
        const isAlreadyActive = reactBtn.classList.contains('active');
        try {
          if (isAlreadyActive) {
            await state.api.delete(`/api/posts/${postId}/reactions`);
          } else {
            await state.api.put(`/api/posts/${postId}/reactions`, { reaction_type: type });
          }
          await renderFeedTab();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const toggleCmt = e.target.closest('button[data-toggle-comments]');
      if (toggleCmt) {
        const postId = Number(toggleCmt.dataset.toggleComments);
        const box = document.getElementById(`comments-box-${postId}`);
        if (state.expandedComments.has(postId)) {
          state.expandedComments.delete(postId);
          box.hidden = true;
        } else {
          state.expandedComments.add(postId);
          box.hidden = false;
          const card = toggleCmt.closest('.post-card');
          await loadAndRenderComments(postId, card.classList.contains('status-published'));
        }
        return;
      }

      const modBtn = e.target.closest('button[data-mod-post]');
      if (modBtn) {
        const postId = Number(modBtn.dataset.modPost);
        const decision = modBtn.dataset.decision;
        try {
          await state.api.post(`/api/posts/${postId}/${decision}`);
          toast(decision === 'approve' ? 'Đã duyệt bài viết sang PUBLISHED!' : 'Đã từ chối bài viết (REJECTED).', 'ok');
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const editPost = e.target.closest('button[data-edit-post]');
      if (editPost) {
        const postId = Number(editPost.dataset.editPost);
        const currentText = editPost.closest('.post-card').querySelector('.post-body').textContent;
        const nextText = prompt('Chỉnh sửa nội dung bài viết:', currentText);
        if (nextText && nextText.trim()) {
          try {
            await state.api.patch(`/api/posts/${postId}`, { content: nextText.trim() });
            toast('Đã cập nhật nội dung bài viết.', 'ok');
            await renderFeedTab();
          } catch (err) {
            toast(err.message, 'error');
          }
        }
        return;
      }

      const delPost = e.target.closest('button[data-delete-post]');
      if (delPost) {
        const postId = Number(delPost.dataset.deletePost);
        if (!confirm('Bạn có chắc chắn muốn xóa bài viết này?')) return;
        try {
          await state.api.delete(`/api/posts/${postId}`);
          toast('Đã xóa bài viết và ghi nhật ký kiểm toán.', 'ok');
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const replyBtn = e.target.closest('button[data-reply-comment]');
      if (replyBtn) {
        const cmtId = replyBtn.dataset.replyComment;
        const postId = replyBtn.dataset.replyPost;
        const form = document.querySelector(`form[data-comment-form="${postId}"]`);
        if (form) {
          form.querySelector('input[name="parent_id"]').value = cmtId;
          form.querySelector('input[name="content"]').focus();
          const ind = document.getElementById(`reply-indicator-${postId}`);
          ind.hidden = false;
          ind.innerHTML = `Đang trả lời bình luận <strong>#${cmtId}</strong> — <a href="#" data-cancel-reply="${postId}">Hủy trả lời</a>`;
        }
        return;
      }

      const cancelReply = e.target.closest('[data-cancel-reply]');
      if (cancelReply) {
        e.preventDefault();
        const postId = cancelReply.dataset.cancelReply;
        const form = document.querySelector(`form[data-comment-form="${postId}"]`);
        if (form) form.querySelector('input[name="parent_id"]').value = '';
        document.getElementById(`reply-indicator-${postId}`).hidden = true;
        return;
      }

      const delCmt = e.target.closest('button[data-delete-comment]');
      if (delCmt) {
        const cmtId = Number(delCmt.dataset.deleteComment);
        const postId = Number(delCmt.dataset.postId);
        try {
          await state.api.delete(`/api/comments/${cmtId}`);
          toast('Đã xóa bình luận.', 'ok');
          await loadAndRenderComments(postId, true);
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const rptPost = e.target.closest('button[data-report-post]');
      if (rptPost) {
        const postId = Number(rptPost.dataset.reportPost);
        document.getElementById('rpt-post-id').value = String(postId);
        document.getElementById('rpt-comment-id').value = '';
        document.getElementById('rpt-target-preview').textContent = `Đang báo cáo Bài viết #${postId}`;
        document.getElementById('rpt-desc').value = '';
        openModal('modal-report');
        return;
      }

      const rptCmt = e.target.closest('button[data-report-comment]');
      if (rptCmt) {
        const cmtId = Number(rptCmt.dataset.reportComment);
        document.getElementById('rpt-post-id').value = '';
        document.getElementById('rpt-comment-id').value = String(cmtId);
        document.getElementById('rpt-target-preview').textContent = `Đang báo cáo Bình luận #${cmtId}`;
        document.getElementById('rpt-desc').value = '';
        openModal('modal-report');
      }
    });

    // Submit Comment Form
    document.getElementById('posts-feed-list').addEventListener('submit', async (e) => {
      const form = e.target.closest('form[data-comment-form]');
      if (!form) return;
      e.preventDefault();
      const postId = Number(form.dataset.commentForm);
      const parentVal = form.querySelector('input[name="parent_id"]').value;
      const content = form.querySelector('input[name="content"]').value.trim();
      if (!content) return;
      try {
        await state.api.post(`/api/posts/${postId}/comments`, {
          parent_id: parentVal ? Number(parentVal) : null,
          content,
        });
        toast('Đã đăng bình luận!', 'ok');
        await renderFeedTab();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Submit Report Modal
    document.getElementById('form-report-modal').addEventListener('submit', async (e) => {
      e.preventDefault();
      const postId = document.getElementById('rpt-post-id').value;
      const cmtId = document.getElementById('rpt-comment-id').value;
      try {
        await state.api.post(`/api/groups/${state.selectedGroupId}/reports`, {
          post_id: postId ? Number(postId) : null,
          comment_id: cmtId ? Number(cmtId) : null,
          reason: document.getElementById('rpt-reason').value,
          description: document.getElementById('rpt-desc').value.trim(),
        });
        closeModal('modal-report');
        toast('Đã gửi báo cáo vi phạm (trạng thái OPEN) tới đội kiểm duyệt!', 'ok');
        await loadGroups();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Members tab filters & RBAC actions
    document.getElementById('members-status-filter').addEventListener('change', async (e) => {
      state.membersStatusFilter = e.target.value;
      await renderMembersTab();
    });

    document.getElementById('members-table-wrap').addEventListener('change', async (e) => {
      const sel = e.target.closest('select[data-change-role]');
      if (!sel) return;
      const targetUserId = Number(sel.dataset.changeRole);
      try {
        await state.api.patch(`/api/groups/${state.selectedGroupId}/members/${targetUserId}/role`, {
          role: sel.value,
        });
        toast(`Đã cập nhật vai trò thành ${sel.value} và ghi Audit Log!`, 'ok');
        await renderMembersTab();
      } catch (err) {
        toast(err.message, 'error');
        await renderMembersTab();
      }
    });

    document.getElementById('members-table-wrap').addEventListener('click', async (e) => {
      const viewUser = e.target.closest('[data-view-user]');
      if (viewUser) {
        await openUserProfileModal(Number(viewUser.dataset.viewUser));
        return;
      }

      const transferBtn = e.target.closest('button[data-transfer-owner]');
      if (transferBtn) {
        const targetId = Number(transferBtn.dataset.transferOwner);
        if (!confirm('Chuyển quyền OWNER cho thành viên này? Vai trò của bạn sẽ chuyển về ADMIN.')) return;
        try {
          await state.api.post(`/api/groups/${state.selectedGroupId}/transfer-ownership`, { new_owner_id: targetId });
          toast('Đã chuyển quyền sở hữu (OWNER) thành công!', 'ok');
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const kickBtn = e.target.closest('button[data-kick-user]');
      if (kickBtn) {
        const targetId = Number(kickBtn.dataset.kickUser);
        try {
          await state.api.post(`/api/groups/${state.selectedGroupId}/members/${targetId}/kick`);
          toast('Đã kick thành viên (trạng thái chuyển sang LEFT).', 'ok');
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const banBtn = e.target.closest('button[data-ban-user]');
      if (banBtn) {
        const targetId = Number(banBtn.dataset.banUser);
        const reason = prompt('Nhập lý do cấm (ban_reason — bắt buộc):', 'Vi phạm nội quy cộng đồng');
        if (!reason || !reason.trim()) return;
        try {
          await state.api.post(`/api/groups/${state.selectedGroupId}/members/${targetId}/ban`, { ban_reason: reason.trim() });
          toast('Đã cấm (BANNED) thành viên và ghi nhận đầy đủ lịch sử + Audit Log.', 'ok');
          await loadGroups();
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }

      const unbanBtn = e.target.closest('button[data-unban-user]');
      if (unbanBtn) {
        const targetId = Number(unbanBtn.dataset.unbanUser);
        try {
          await state.api.post(`/api/groups/${state.selectedGroupId}/members/${targetId}/unban`);
          toast('Đã gỡ cấm (Unban): trạng thái chuyển từ BANNED → LEFT.', 'ok');
          await renderMembersTab();
        } catch (err) {
          toast(err.message, 'error');
        }
      }
    });

    // Auto-Approve Rules & Join Requests
    document.getElementById('form-auto-rules').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await state.api.put(`/api/groups/${state.selectedGroupId}/auto-approve-rules`, {
          is_enabled: document.getElementById('rule-enabled').checked,
          min_account_age_days: document.getElementById('rule-min-age').value,
          max_violations: document.getElementById('rule-max-violations').value,
          required_keyword: document.getElementById('rule-keyword').value.trim() || null,
        });
        toast('Đã lưu quy tắc Auto-Approval và ghi Audit Log!', 'ok');
        await loadSelectedGroup();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('requests-status-filter').addEventListener('change', async (e) => {
      state.requestsStatusFilter = e.target.value;
      await renderApprovalsTab();
    });

    document.getElementById('join-requests-list').addEventListener('click', async (e) => {
      const viewUser = e.target.closest('[data-view-user]');
      if (viewUser) {
        await openUserProfileModal(Number(viewUser.dataset.viewUser));
        return;
      }
      const btn = e.target.closest('button[data-review-req]');
      if (!btn) return;
      const reqId = Number(btn.dataset.reviewReq);
      const decision = btn.dataset.decision;
      try {
        await state.api.post(`/api/groups/${state.selectedGroupId}/join-requests/${reqId}/${decision}`);
        toast(decision === 'approve' ? 'Đã duyệt thủ công (MANUAL) thành viên vào nhóm!' : 'Đã từ chối yêu cầu tham gia.', 'ok');
        await loadGroups();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Reports Tab
    document.getElementById('reports-status-filter').addEventListener('change', async (e) => {
      state.reportsStatusFilter = e.target.value;
      await renderReportsTab();
    });

    document.getElementById('reports-list').addEventListener('submit', async (e) => {
      const form = e.target.closest('form[data-handle-report]');
      if (!form) return;
      e.preventDefault();
      const reportId = Number(form.dataset.handleReport);
      const status = e.submitter?.dataset.rptStatus || 'RESOLVED';
      try {
        await state.api.post(`/api/groups/${state.selectedGroupId}/reports/${reportId}/handle`, {
          status,
          resolution: form.querySelector('input[name="resolution"]').value.trim(),
          remove_content: form.querySelector('input[name="remove_content"]').checked,
          increment_violation: form.querySelector('input[name="increment_violation"]').checked,
        });
        toast(`Đã xử lý báo cáo #${reportId} (${status}) và ghi Audit Log!`, 'ok');
        await refreshAll();
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    // Audit Logs filter
    document.getElementById('audit-action-filter').addEventListener('change', async (e) => {
      state.auditActionFilter = e.target.value;
      await renderAuditTab();
    });
  }

  async function refreshAll() {
    await loadAuthAndDemoUsers();
    await loadGroups();
  }

  // ==================== BOOTSTRAP ====================
  document.addEventListener('DOMContentLoaded', async () => {
    state.api = new root.CommunityApp.ApiClient();
    const mode = await state.api.init();

    const resetBtn = document.getElementById('btn-reset-demo');
    if (resetBtn) resetBtn.hidden = mode === 'sqlite';

    bindEvents();
    await refreshAll();
  });
})(window);
