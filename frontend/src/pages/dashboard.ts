import { api, ApiError } from '../api';
import { createEmptyState, createErrorState, createLoadingBox } from '../components/loading';
import { navigate } from '../router';
import { getState, setCurrentGroup } from '../state';
import { DailyPoint, GroupAnalyticsData } from '../types';
import { actionLabel, clearElement, createBadge, el, formatDateTime } from '../utils';

interface ChartInstanceLike {
  destroy(): void;
}

interface ChartCtorLike {
  new (
    ctx: HTMLCanvasElement,
    config: Record<string, unknown>
  ): ChartInstanceLike;
}

declare global {
  interface Window {
    Chart?: ChartCtorLike;
  }
}

const activeCharts: ChartInstanceLike[] = [];

export function destroyDashboardCharts(): void {
  while (activeCharts.length > 0) {
    const chart = activeCharts.pop();
    chart?.destroy();
  }
}

const AUDIT_ACTIONS = [
  '',
  'POST_CREATED',
  'POST_APPROVED',
  'POST_REJECTED',
  'POST_REMOVED',
  'COMMENT_REMOVED',
  'GROUP_CREATED',
  'GROUP_UPDATED',
  'GROUP_ARCHIVED',
  'AUTO_APPROVE_RULES_UPDATED',
  'AUTO_APPROVE_MEMBER',
  'JOIN_REQUEST_AUTO_APPROVED',
  'JOIN_REQUEST_APPROVED',
  'JOIN_REQUEST_REJECTED',
  'MEMBER_ROLE_UPDATED',
  'OWNERSHIP_TRANSFERRED',
  'MEMBER_KICKED',
  'MEMBER_BANNED',
  'MEMBER_UNBANNED',
  'MEMBER_LEFT',
  'REPORT_RESOLVED',
  'REPORT_DISMISSED',
];

export async function renderDashboardPage(
  container: HTMLElement,
  requestedGroupId?: number
): Promise<void> {
  destroyDashboardCharts();
  clearElement(container);

  const managedGroups = getState().managedGroups;
  const targetGroupId =
    requestedGroupId ?? getState().currentGroup?.id ?? managedGroups[0]?.id;

  if (!targetGroupId) {
    container.appendChild(
      createEmptyState(
        'Chưa có cộng đồng nào trong quyền quản trị',
        'Chỉ OWNER, ADMIN hoặc MODERATOR mới có thể xem Dashboard thống kê và Audit Logs của nhóm.',
        el('button', {
          className: 'btn btn-primary btn-sm',
          text: 'Đi tới Khám phá cộng đồng',
          attrs: { type: 'button' },
          on: { click: () => navigate('/groups') },
        })
      )
    );
    return;
  }

  let selectedDays = 30;
  let auditActionFilter = '';
  let auditPage = 1;

  // Thanh chọn nhóm quản lý & khoảng thời gian
  const groupSelect = el(
    'select',
    { className: 'form-select' },
    ...(managedGroups.length > 0
      ? managedGroups.map((g) => {
          const opt = el('option', { text: g.name, attrs: { value: String(g.id) } });
          if (g.id === targetGroupId) opt.selected = true;
          return opt;
        })
      : [el('option', { text: `Nhóm #${targetGroupId}`, attrs: { value: String(targetGroupId) } })])
  );
  groupSelect.style.minWidth = '240px';

  const daysSelect = el(
    'select',
    { className: 'form-select' },
    el('option', { text: '7 ngày gần đây', attrs: { value: '7' } }),
    el('option', { text: '30 ngày gần đây', attrs: { value: '30', selected: 'true' } }),
    el('option', { text: '90 ngày gần đây', attrs: { value: '90' } }),
    el('option', { text: '365 ngày gần đây', attrs: { value: '365' } })
  );
  daysSelect.style.width = '180px';

  const toolbar = el(
    'div',
    { className: 'card row-between' },
    el(
      'div',
      { className: 'row' },
      el('strong', { text: 'Chọn cộng đồng:' }),
      groupSelect,
      daysSelect
    ),
    el(
      'div',
      { className: 'row' },
      el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Xem bảng tin nhóm',
        attrs: { type: 'button' },
        on: { click: () => navigate(`/groups/${targetGroupId}`) },
      }),
      el('button', {
        className: 'btn btn-primary btn-sm',
        text: 'Quản trị nhóm',
        attrs: { type: 'button' },
        on: { click: () => navigate(`/groups/${targetGroupId}/admin`) },
      })
    )
  );

  const analyticsHost = el('div', { className: 'stack-lg' });
  const auditCard = el('div', { className: 'card stack-md' });

  container.appendChild(el('div', { className: 'stack-lg' }, toolbar, analyticsHost, auditCard));

  groupSelect.addEventListener('change', () => {
    navigate(`/dashboard/${groupSelect.value}`);
  });

  daysSelect.addEventListener('change', () => {
    selectedDays = Number(daysSelect.value);
    void loadAnalytics();
  });

  // Đồng bộ currentGroup để Sidebar giữ ngữ cảnh nhóm
  try {
    const groupInfo = await api.getGroupById(targetGroupId);
    setCurrentGroup(groupInfo);
  } catch {
    // Lỗi chi tiết sẽ hiển thị ở loadAnalytics
  }

  const loadAnalytics = async () => {
    destroyDashboardCharts();
    clearElement(analyticsHost);
    analyticsHost.appendChild(createLoadingBox('Đang tải số liệu thống kê...'));

    try {
      const data = await api.getGroupAnalytics(targetGroupId, selectedDays);
      renderAnalyticsContent(analyticsHost, data);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể tải dữ liệu Analytics';
      clearElement(analyticsHost);
      analyticsHost.appendChild(createErrorState(msg, () => void loadAnalytics()));
    }
  };

  // --- Audit Logs Section ---
  const actionSelect = el(
    'select',
    { className: 'form-select' },
    ...AUDIT_ACTIONS.map((a) =>
      el('option', {
        text: a ? `${actionLabel(a)} (${a})` : 'Tất cả hành động',
        attrs: { value: a },
      })
    )
  );
  actionSelect.style.minWidth = '260px';

  const auditBodyHost = el('div', { className: 'stack-md' });

  const loadAuditLogs = async () => {
    clearElement(auditBodyHost);
    auditBodyHost.appendChild(createLoadingBox('Đang tải nhật ký kiểm toán (Audit Logs)...'));

    try {
      const res = await api.listGroupAuditLogs(targetGroupId, {
        action: auditActionFilter || undefined,
        page: auditPage,
        limit: 15,
      });

      clearElement(auditBodyHost);

      if (res.items.length === 0) {
        auditBodyHost.appendChild(
          createEmptyState('Không có bản ghi Audit Log nào phù hợp bộ lọc')
        );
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
            el('th', { text: 'Thời gian' }),
            el('th', { text: 'Người thực hiện' }),
            el('th', { text: 'Hành động' }),
            el('th', { text: 'Đối tượng' }),
            el('th', { text: 'Chi tiết (details_json)' })
          )
        ),
        el(
          'tbody',
          {},
          ...res.items.map((log) =>
            el(
              'tr',
              {},
              el('td', { text: formatDateTime(log.created_at) }),
              el(
                'td',
                {},
                log.actor
                  ? el('span', { text: `${log.actor.full_name} (@${log.actor.username})` })
                  : createBadge('Hệ thống (Tự động)', 'info')
              ),
              el(
                'td',
                {},
                el('div', { text: actionLabel(log.action) }),
                el('div', { className: 'mono text-muted', text: log.action })
              ),
              el(
                'td',
                {},
                createBadge(
                  `${log.target_type}${log.target_id !== null ? ` #${log.target_id}` : ''}`,
                  'neutral'
                )
              ),
              el('td', { className: 'mono', text: log.details_json })
            )
          )
        )
      );

      const { page, total_pages, total } = res.pagination;
      const prevBtn = el('button', {
        className: 'btn btn-secondary btn-sm',
        text: '← Trang trước',
        attrs: { type: 'button' },
        on: {
          click: () => {
            if (auditPage > 1) {
              auditPage -= 1;
              void loadAuditLogs();
            }
          },
        },
      });
      prevBtn.disabled = page <= 1;

      const nextBtn = el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Trang sau →',
        attrs: { type: 'button' },
        on: {
          click: () => {
            if (auditPage < total_pages) {
              auditPage += 1;
              void loadAuditLogs();
            }
          },
        },
      });
      nextBtn.disabled = page >= total_pages;

      const pager = el(
        'div',
        { className: 'row-between text-sm text-muted' },
        el('span', { text: `Tổng ${total} bản ghi • Trang ${page}/${Math.max(total_pages, 1)}` }),
        el('div', { className: 'row' }, prevBtn, nextBtn)
      );

      auditBodyHost.append(el('div', { className: 'table-wrap' }, table), pager);
    } catch (err) {
      clearElement(auditBodyHost);
      auditBodyHost.appendChild(
        createErrorState(
          err instanceof ApiError ? err.message : 'Không thể tải Audit Logs',
          () => void loadAuditLogs()
        )
      );
    }
  };

  actionSelect.addEventListener('change', () => {
    auditActionFilter = actionSelect.value;
    auditPage = 1;
    void loadAuditLogs();
  });

  auditCard.append(
    el(
      'div',
      { className: 'card-header' },
      el(
        'div',
        {},
        el('h3', { className: 'card-title', text: 'Nhật ký kiểm toán (Audit Logs — Chỉ đọc)' }),
        el('div', {
          className: 'text-sm text-muted',
          text: 'Sắp xếp thời gian mới nhất trước. Không cho phép chỉnh sửa hoặc xóa lịch sử.',
        })
      ),
      actionSelect
    ),
    auditBodyHost
  );

  await Promise.all([loadAnalytics(), loadAuditLogs()]);
}

function renderAnalyticsContent(host: HTMLElement, data: GroupAnalyticsData): void {
  clearElement(host);

  const newMembersInRange = data.daily.new_members.reduce((sum, p) => sum + p.count, 0);

  const kpiCard = (label: string, value: string | number, sub?: string) =>
    el(
      'div',
      { className: 'kpi-card' },
      el('div', { className: 'kpi-label', text: label }),
      el('div', { className: 'kpi-value', text: String(value) }),
      sub ? el('div', { className: 'kpi-sub', text: sub }) : null
    );

  const kpis = el(
    'div',
    { className: 'kpi-grid' },
    kpiCard('Thành viên ACTIVE', data.summary.active_member_count),
    kpiCard(`Thành viên mới (${data.range_days} ngày)`, newMembersInRange),
    kpiCard(
      'Tổng bài viết',
      data.summary.total_posts,
      `${data.summary.published_post_count} đã đăng • ${data.summary.pending_post_count} chờ duyệt`
    ),
    kpiCard(
      'Tổng bình luận',
      data.summary.total_comments,
      `${data.summary.published_comment_count} đang hiển thị`
    ),
    kpiCard('Tổng cảm xúc (Reactions)', data.summary.total_reactions),
    kpiCard('Reports đang chờ (OPEN)', data.summary.open_report_count),
    kpiCard(
      'Reports đã xử lý',
      data.summary.handled_report_count,
      `${data.reports_summary.resolved} resolved • ${data.reports_summary.dismissed} dismissed`
    ),
    kpiCard(
      'Auto-Approve thành viên',
      data.join_approvals.auto_approved,
      `Tỷ lệ: ${data.join_approvals.auto_approval_rate}%`
    ),
    kpiCard(
      'Duyệt thủ công (Manual)',
      data.join_approvals.manual_approved,
      `Tỷ lệ: ${data.join_approvals.manual_approval_rate}% • ${data.join_approvals.pending} chờ duyệt`
    )
  );

  // Ghép dữ liệu tương tác theo ngày (comments + reactions)
  const interactionDates = Array.from(
    new Set([
      ...data.daily.comments.map((d) => d.date),
      ...data.daily.reactions.map((d) => d.date),
    ])
  ).sort();
  const commentMap = new Map(data.daily.comments.map((d) => [d.date, d.count]));
  const reactionMap = new Map(data.daily.reactions.map((d) => [d.date, d.count]));

  const chartsGrid = el(
    'div',
    { className: 'grid-2' },
    createDailyChartCard('1. Thành viên mới theo ngày', 'Thành viên mới', data.daily.new_members, '#2563eb'),
    createDailyChartCard('2. Bài viết theo ngày', 'Bài viết', data.daily.posts, '#16a34a'),
    createMultiSeriesChartCard(
      '3. Tương tác theo ngày (Bình luận & Reactions)',
      interactionDates,
      [
        { label: 'Bình luận', data: interactionDates.map((d) => commentMap.get(d) ?? 0), color: '#0284c7' },
        { label: 'Reactions', data: interactionDates.map((d) => reactionMap.get(d) ?? 0), color: '#d97706' },
      ]
    ),
    createApprovalComparisonCard(data)
  );

  host.append(kpis, chartsGrid);
}

function createDailyChartCard(
  title: string,
  seriesLabel: string,
  points: DailyPoint[],
  color: string
): HTMLElement {
  const card = el(
    'div',
    { className: 'card stack-md' },
    el('h3', { className: 'card-title', text: title })
  );

  if (points.length === 0) {
    card.appendChild(createEmptyState('Chưa có dữ liệu trong khoảng thời gian đã chọn'));
    return card;
  }

  if (window.Chart) {
    const canvas = el('canvas');
    card.appendChild(el('div', { className: 'chart-box' }, canvas));
    const chart = new window.Chart(canvas, {
      type: 'bar',
      data: {
        labels: points.map((p) => p.date),
        datasets: [
          {
            label: seriesLabel,
            data: points.map((p) => p.count),
            backgroundColor: color,
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });
    activeCharts.push(chart);
  } else {
    card.appendChild(renderCssBarFallback(points.map((p) => ({ label: p.date, value: p.count }))));
  }

  return card;
}

function createMultiSeriesChartCard(
  title: string,
  labels: string[],
  datasets: Array<{ label: string; data: number[]; color: string }>
): HTMLElement {
  const card = el(
    'div',
    { className: 'card stack-md' },
    el('h3', { className: 'card-title', text: title })
  );

  if (labels.length === 0) {
    card.appendChild(createEmptyState('Chưa có dữ liệu tương tác trong khoảng thời gian này'));
    return card;
  }

  if (window.Chart) {
    const canvas = el('canvas');
    card.appendChild(el('div', { className: 'chart-box' }, canvas));
    const chart = new window.Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: datasets.map((ds) => ({
          label: ds.label,
          data: ds.data,
          borderColor: ds.color,
          backgroundColor: ds.color,
          tension: 0.25,
          fill: false,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 } },
        },
      },
    });
    activeCharts.push(chart);
  } else {
    const combined = labels.map((label, idx) => ({
      label,
      value: datasets.reduce((sum, ds) => sum + (ds.data[idx] ?? 0), 0),
    }));
    card.appendChild(renderCssBarFallback(combined));
  }

  return card;
}

function createApprovalComparisonCard(data: GroupAnalyticsData): HTMLElement {
  const card = el(
    'div',
    { className: 'card stack-md' },
    el('h3', { className: 'card-title', text: '4. So sánh Auto-Approval và Manual Approval' })
  );

  const { auto_approved, manual_approved, auto_approval_rate, manual_approval_rate } =
    data.join_approvals;

  if (auto_approved === 0 && manual_approved === 0) {
    card.appendChild(createEmptyState('Chưa có yêu cầu tham gia nào được duyệt'));
    return card;
  }

  if (window.Chart) {
    const canvas = el('canvas');
    card.appendChild(el('div', { className: 'chart-box' }, canvas));
    const chart = new window.Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: [
          `Tự động duyệt (${auto_approval_rate}%)`,
          `Duyệt thủ công (${manual_approval_rate}%)`,
        ],
        datasets: [
          {
            data: [auto_approved, manual_approved],
            backgroundColor: ['#2563eb', '#16a34a'],
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
      },
    });
    activeCharts.push(chart);
  } else {
    card.appendChild(
      renderCssBarFallback([
        { label: 'Auto-Approve', value: auto_approved },
        { label: 'Manual', value: manual_approved },
      ])
    );
  }

  return card;
}

function renderCssBarFallback(rows: Array<{ label: string; value: number }>): HTMLElement {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return el(
    'div',
    { className: 'fallback-bar-list' },
    ...rows.map((row) => {
      const fill = el('div', { className: 'fallback-bar-fill' });
      fill.style.width = `${Math.round((row.value / max) * 100)}%`;
      return el(
        'div',
        { className: 'fallback-bar-row' },
        el('span', { className: 'text-muted', text: row.label }),
        el('div', { className: 'fallback-bar-track' }, fill),
        el('strong', { text: String(row.value) })
      );
    })
  );
}
