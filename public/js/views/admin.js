import { api } from '../api.js';
import { AVATARS, renderAvatar } from '../avatars.js';
import { renderPickleballLoader } from '../illustrations.js';
import {
  dayOfWeekName,
  esc,
  formatDateShort,
  formatDateTimeVi,
  formatDateVi,
  formatMoney,
  openModal,
  renderAvatarWithGender,
  renderEventStatusBadge,
  renderGenderPill,
  renderLabels,
  renderTxStatusBadge,
  renderTxTypeLabel,
  showToast,
  todayIso,
} from '../utils.js';

export async function renderAdminView(container, ctx, initialTab = 'overview') {
  const { state, navigate, refreshBootstrap } = ctx;

  if (!state.me || state.me.role !== 'admin') {
    container.innerHTML = `
      <div class="card empty-state">
        <h3>🔒 Khu vực dành riêng cho Admin</h3>
        <p class="text-sm">Tài khoản của bạn chưa có quyền Quản trị viên. Vui lòng đăng nhập bằng tài khoản Admin qua Supabase Magic Link.</p>
        <button class="btn btn-primary mt-12" id="admin-go-login">Quay về trang chủ</button>
      </div>
    `;
    document.getElementById('admin-go-login')?.addEventListener('click', () => navigate(state.me ? '#/' : '#/login'));
    return;
  }

  let tab = initialTab || state.adminTab || 'overview';
  state.adminTab = tab;

  const tabs = [
    { id: 'overview', label: '📊 Tổng quan' },
    { id: 'finance', label: '💰 Khoản phải thu & Quỹ' },
    { id: 'schedules', label: '🗓️ Lịch cố định' },
    { id: 'events', label: '🏸 Sự kiện' },
    { id: 'venues', label: '📍 Địa điểm' },
    { id: 'members', label: '👥 Thành viên & Nhãn' },
    { id: 'guests', label: '🎟️ Log khách mời' },
    { id: 'audit', label: '📜 Nhật ký' },
  ];

  container.innerHTML = `
    <div class="section-header" style="margin-top:0">
      <div>
        <h2>Khu vực Quản trị (Admin)</h2>
        <p class="text-sm text-muted" style="margin:3px 0 0">Quản trị viên: <strong>${esc(state.me.full_name)}</strong></p>
      </div>
      <button class="btn btn-outline btn-sm" id="btn-go-settings">⚙️ Cài đặt, QR & Lời mời</button>
    </div>

    <div class="tabs" id="admin-tabs">
      ${tabs
        .map((t) => `<button class="tab-btn ${tab === t.id ? 'active' : ''}" data-admintab="${t.id}">${t.label}</button>`)
        .join('')}
    </div>

    <div id="admin-tab-body">${renderPickleballLoader('Đang tải dữ liệu quản trị...')}</div>
  `;

  document.getElementById('btn-go-settings')?.addEventListener('click', () => navigate('#/settings'));
  container.querySelectorAll('[data-admintab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      renderAdminView(container, ctx, btn.dataset.admintab);
    });
  });

  const body = document.getElementById('admin-tab-body');
  const reload = async () => {
    await refreshBootstrap();
    await renderAdminView(container, ctx, tab);
  };

  try {
    if (tab === 'overview') await renderOverviewTab(body, ctx, (t) => renderAdminView(container, ctx, t));
    else if (tab === 'venues') await renderVenuesTab(body, reload);
    else if (tab === 'schedules') await renderSchedulesTab(body, reload);
    else if (tab === 'events') await renderEventsTab(body, ctx, reload);
    else if (tab === 'members') await renderMembersTab(body, reload, state.me?.id);
    else if (tab === 'guests') await renderGuestLogsTab(body, reload);
    else if (tab === 'finance') await renderFinanceAdminTab(body, reload);
    else if (tab === 'audit') await renderAuditTab(body);
  } catch (err) {
    body.innerHTML = `<div class="callout callout-warn">${esc(err.message)}</div>`;
  }
}

async function renderOverviewTab(body, ctx, switchTab) {
  const data = await api.get('/admin/overview');
  const k = data.kpis || {};
  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Số dư quỹ chính thức</div>
        <div class="kpi-val positive">${formatMoney(k.official_balance || 0)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Nộp quỹ chờ duyệt</div>
        <div class="kpi-val warning">${k.pending_transactions || 0} khoản</div>
        <div class="kpi-sub">Chi tự khai: ${k.self_reported_expenses || 0}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Sự kiện đang mở</div>
        <div class="kpi-val">${k.upcoming_events || 0} buổi</div>
        <div class="kpi-sub">${k.active_schedules || 0} lịch cố định</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Thành viên / Khách mời mới</div>
        <div class="kpi-val">${k.active_members || 0} TV</div>
        <div class="kpi-sub">${k.unpromoted_guests || 0} khách chưa thêm TV</div>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title mb-12">Thao tác nhanh</h3>
      <div class="btn-row">
        <button class="btn btn-primary btn-sm" id="qa-finance">Duyệt nộp quỹ (${k.pending_transactions || 0})</button>
        <button class="btn btn-court btn-sm" id="qa-generate">🔄 Tạo lịch sự kiện định kỳ ngay</button>
        <button class="btn btn-outline btn-sm" id="qa-guests">Xem log khách mời</button>
        <button class="btn btn-outline btn-sm" id="qa-settings">Cập nhật QR & Link mời</button>
      </div>
    </div>

    <div class="card mt-16">
      <h3 class="card-title mb-12">Hoạt động gần đây</h3>
      <div class="list-stack">
        ${(data.recent_audit_logs || [])
          .map(
            (l) => `
            <div class="list-row">
              <div>
                <div class="fw-700">${esc(l.actor_name || 'Hệ thống')} • <span class="badge badge-closed">${esc(l.action)}</span></div>
                <div class="text-xs text-muted">${esc(l.target_type)} ${l.target_id ? `#${esc(l.target_id)}` : ''} • ${esc(l.details_json || '')}</div>
              </div>
              <span class="text-xs text-muted">${esc(formatDateTimeVi(l.created_at))}</span>
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('qa-finance')?.addEventListener('click', () => switchTab('finance'));
  document.getElementById('qa-guests')?.addEventListener('click', () => switchTab('guests'));
  document.getElementById('qa-settings')?.addEventListener('click', () => ctx.navigate('#/settings'));
  document.getElementById('qa-generate')?.addEventListener('click', async () => {
    try {
      const res = await api.post('/admin/schedules/generate', {});
      showToast(res.message, 'success');
      switchTab('overview');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function renderVenuesTab(body, reload) {
  const res = await api.get('/admin/venues');
  const venues = res.venues || [];
  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Danh sách địa điểm chơi (${venues.length})</h3>
        <button class="btn btn-primary btn-sm" id="btn-add-venue">+ Thêm địa điểm</button>
      </div>
      <div class="list-stack">
        ${venues
          .map(
            (v) => `
            <div class="list-row" style="align-items:flex-start">
              <div>
                <div class="fw-700">${esc(v.name)} ${v.is_active ? '<span class="badge badge-open">Đang dùng</span>' : '<span class="badge badge-closed">Tạm ẩn</span>'}</div>
                <div class="text-xs text-muted">📍 ${esc(v.address || 'Chưa có địa chỉ')}</div>
                ${v.directions ? `<div class="text-xs text-muted">🧭 ${esc(v.directions)}</div>` : ''}
                ${v.note ? `<div class="text-xs text-muted">📝 ${esc(v.note)}</div>` : ''}
                ${v.map_url ? `<div class="text-xs mt-8"><a href="${esc(v.map_url)}" target="_blank" rel="noopener noreferrer">Mở Google Maps ↗</a></div>` : ''}
              </div>
              <div class="btn-row">
                <button class="btn btn-outline btn-xs" data-edit-venue="${v.id}">Sửa</button>
                <button class="btn btn-danger btn-xs" data-del-venue="${v.id}">Xóa/Ẩn</button>
              </div>
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-add-venue')?.addEventListener('click', () => openVenueModal(null, reload));
  body.querySelectorAll('[data-edit-venue]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = venues.find((x) => x.id === Number(btn.dataset.editVenue));
      if (v) openVenueModal(v, reload);
    });
  });
  body.querySelectorAll('[data-del-venue]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const r = await api.del(`/admin/venues/${btn.dataset.delVenue}`);
        showToast(r.message, 'info');
        reload();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openVenueModal(venue, reload) {
  const isEdit = Boolean(venue);
  openModal({
    title: isEdit ? 'Chỉnh sửa địa điểm' : 'Thêm địa điểm chơi mới',
    bodyHtml: `
      <form id="venue-form" class="form-grid">
        <div class="field"><label>Tên sân / địa điểm *</label><input class="input" id="v-name" value="${esc(venue?.name || '')}" required maxlength="150" /></div>
        <div class="field"><label>Địa chỉ</label><input class="input" id="v-addr" value="${esc(venue?.address || '')}" maxlength="300" /></div>
        <div class="field"><label>Hướng dẫn đường đi / gửi xe</label><textarea class="textarea" id="v-dir">${esc(venue?.directions || '')}</textarea></div>
        <div class="field"><label>Liên kết Google Maps (https://...)</label><input class="input" id="v-map" value="${esc(venue?.map_url || '')}" placeholder="https://maps.google.com/..." /></div>
        <div class="field"><label>Ghi chú thêm</label><textarea class="textarea" id="v-note">${esc(venue?.note || '')}</textarea></div>
        ${
          isEdit
            ? `<label style="display:flex;align-items:center;gap:8px;font-weight:600"><input type="checkbox" id="v-active" ${venue.is_active ? 'checked' : ''} /> Đang hoạt động</label>`
            : ''
        }
        <button type="submit" class="btn btn-primary btn-block">${isEdit ? 'Lưu địa điểm' : 'Tạo địa điểm'}</button>
      </form>
    `,
    onMount(el, close) {
      el.querySelector('#venue-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          name: el.querySelector('#v-name').value.trim(),
          address: el.querySelector('#v-addr').value.trim(),
          directions: el.querySelector('#v-dir').value.trim(),
          map_url: el.querySelector('#v-map').value.trim(),
          note: el.querySelector('#v-note').value.trim(),
          is_active: isEdit ? el.querySelector('#v-active').checked : true,
        };
        try {
          const r = isEdit
            ? await api.put(`/admin/venues/${venue.id}`, payload)
            : await api.post('/admin/venues', payload);
          showToast(r.message, 'success');
          close();
          reload();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

async function renderSchedulesTab(body, reload) {
  const [schedRes, venueRes] = await Promise.all([api.get('/admin/schedules'), api.get('/admin/venues')]);
  const schedules = schedRes.schedules || [];
  const venues = (venueRes.venues || []).filter((v) => v.is_active);

  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Lịch chơi cố định hàng tuần (${schedules.length})</h3>
          <p class="text-xs text-muted" style="margin:3px 0 0">Hệ thống tự động tạo sự kiện theo tuần từ lịch cố định, đảm bảo không tạo trùng.</p>
        </div>
        <div class="btn-row">
          <button class="btn btn-court btn-sm" id="btn-run-gen">🔄 Tạo sự kiện ngay</button>
          <button class="btn btn-primary btn-sm" id="btn-add-sched">+ Thêm lịch cố định</button>
        </div>
      </div>

      <div class="list-stack">
        ${schedules
          .map(
            (s) => `
            <div class="list-row" style="align-items:flex-start">
              <div>
                <div class="fw-700">${esc(s.title)} ${s.is_active ? '<span class="badge badge-open">Hoạt động</span>' : '<span class="badge badge-closed">Tạm dừng</span>'}</div>
                <div class="text-xs text-muted">🗓️ ${esc(dayOfWeekName(s.day_of_week))} • ${esc(s.start_time)} – ${esc(s.end_time)} • 📍 ${esc(s.venue_name)}</div>
                <div class="text-xs text-muted">👥 Tối đa ${s.max_players} người • Áp dụng từ ${esc(formatDateShort(s.effective_from))} • Tạo trước ${s.weeks_ahead} tuần</div>
                ${s.note ? `<div class="text-xs text-muted">📝 ${esc(s.note)}</div>` : ''}
              </div>
              <div class="btn-row">
                <button class="btn btn-outline btn-xs" data-edit-sched="${s.id}">Sửa</button>
                <button class="btn btn-danger btn-xs" data-del-sched="${s.id}">Xóa</button>
              </div>
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-run-gen')?.addEventListener('click', async () => {
    try {
      const r = await api.post('/admin/schedules/generate', {});
      showToast(r.message, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
  document.getElementById('btn-add-sched')?.addEventListener('click', () => openScheduleModal(null, venues, reload));
  body.querySelectorAll('[data-edit-sched]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = schedules.find((x) => x.id === Number(btn.dataset.editSched));
      if (s) openScheduleModal(s, venues, reload);
    });
  });
  body.querySelectorAll('[data-del-sched]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const r = await api.del(`/admin/schedules/${btn.dataset.delSched}`);
        showToast(r.message, 'info');
        reload();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

function openScheduleModal(sched, venues, reload) {
  const isEdit = Boolean(sched);
  openModal({
    title: isEdit ? 'Chỉnh sửa lịch cố định' : 'Thêm lịch chơi cố định',
    bodyHtml: `
      <form id="sched-form" class="form-grid">
        <div class="field"><label>Tên lịch cố định *</label><input class="input" id="sc-title" value="${esc(sched?.title || 'Kèo Pickleball tuần')}" required /></div>
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>Ngày trong tuần *</label>
            <select class="select" id="sc-dow">
              ${[1, 2, 3, 4, 5, 6, 7]
                .map((d) => `<option value="${d}" ${(sched?.day_of_week || 2) === d ? 'selected' : ''}>${dayOfWeekName(d)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label>Địa điểm *</label>
            <select class="select" id="sc-venue">
              ${venues.map((v) => `<option value="${v.id}" ${sched?.venue_id === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field"><label>Giờ bắt đầu *</label><input type="time" class="input" id="sc-start" value="${esc(sched?.start_time || '18:00')}" required /></div>
          <div class="field"><label>Giờ kết thúc *</label><input type="time" class="input" id="sc-end" value="${esc(sched?.end_time || '20:00')}" required /></div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field"><label>Số lượng tối đa *</label><input type="number" class="input" id="sc-max" min="2" max="100" value="${sched?.max_players || 12}" required /></div>
          <div class="field"><label>Số tuần tạo trước *</label><input type="number" class="input" id="sc-weeks" min="1" max="24" value="${sched?.weeks_ahead || 4}" required /></div>
        </div>
        <div class="field"><label>Ngày bắt đầu áp dụng *</label><input type="date" class="input" id="sc-from" value="${esc(sched?.effective_from || todayIso())}" required /></div>
        <div class="field"><label>Ghi chú mặc định cho mỗi buổi</label><textarea class="textarea" id="sc-note">${esc(sched?.note || '')}</textarea></div>
        <label style="display:flex;align-items:center;gap:8px;font-weight:600"><input type="checkbox" id="sc-active" ${!isEdit || sched.is_active ? 'checked' : ''} /> Kích hoạt lịch tự động này</label>
        <button type="submit" class="btn btn-primary btn-block">${isEdit ? 'Lưu lịch cố định' : 'Tạo lịch & Sinh sự kiện'}</button>
      </form>
    `,
    onMount(el, close) {
      el.querySelector('#sched-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          title: el.querySelector('#sc-title').value.trim(),
          day_of_week: Number(el.querySelector('#sc-dow').value),
          venue_id: Number(el.querySelector('#sc-venue').value),
          start_time: el.querySelector('#sc-start').value,
          end_time: el.querySelector('#sc-end').value,
          max_players: Number(el.querySelector('#sc-max').value),
          weeks_ahead: Number(el.querySelector('#sc-weeks').value),
          effective_from: el.querySelector('#sc-from').value,
          note: el.querySelector('#sc-note').value.trim(),
          is_active: el.querySelector('#sc-active').checked,
        };
        try {
          const r = isEdit
            ? await api.put(`/admin/schedules/${sched.id}`, payload)
            : await api.post('/admin/schedules', payload);
          showToast(r.message, 'success');
          close();
          reload();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

async function renderEventsTab(body, ctx, reload) {
  const [evRes, venueRes] = await Promise.all([api.get('/events?scope=all'), api.get('/admin/venues')]);
  const events = evRes.events || [];
  const venues = (venueRes.venues || []).filter((v) => v.is_active);

  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Quản lý tất cả sự kiện (${events.length})</h3>
        <button class="btn btn-primary btn-sm" id="btn-create-event">+ Tạo sự kiện lẻ</button>
      </div>
      <div class="list-stack">
        ${events
          .map(
            (ev) => `
            <div class="list-row">
              <div>
                <div class="fw-700">${esc(ev.title)} ${renderEventStatusBadge(ev)}</div>
                <div class="text-xs text-muted">📅 ${esc(formatDateVi(ev.event_date))} • ${esc(ev.start_time)}–${esc(ev.end_time)} • 📍 ${esc(ev.venue_name)}</div>
                <div class="text-xs text-muted">👥 ${ev.registered_count}/${ev.max_players} người (${ev.guest_count} khách)</div>
              </div>
              <div class="btn-row">
                <button class="btn btn-outline btn-xs" data-open-ev="${ev.id}">Xem / Sửa</button>
                ${ev.status === 'open' ? `<button class="btn btn-danger btn-xs" data-cancel-ev="${ev.id}">Hủy buổi</button>` : ''}
              </div>
            </div>
          `
          )
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-create-event')?.addEventListener('click', () => {
    openModal({
      title: 'Tạo sự kiện chơi lẻ (ngoài lịch cố định)',
      bodyHtml: `
        <form id="new-ev-form" class="form-grid">
          <div class="field"><label>Tên sự kiện *</label><input class="input" id="ne-title" placeholder="VD: Giao lưu cuối tuần Bộ phận Giải pháp BH" required /></div>
          <div class="form-grid form-grid-2">
            <div class="field"><label>Ngày diễn ra *</label><input type="date" class="input" id="ne-date" value="${todayIso()}" required /></div>
            <div class="field"><label>Số người tối đa *</label><input type="number" class="input" id="ne-max" min="2" max="100" value="12" required /></div>
          </div>
          <div class="form-grid form-grid-2">
            <div class="field"><label>Giờ bắt đầu *</label><input type="time" class="input" id="ne-start" value="08:00" required /></div>
            <div class="field"><label>Giờ kết thúc *</label><input type="time" class="input" id="ne-end" value="10:00" required /></div>
          </div>
          <div class="field">
            <label>Địa điểm *</label>
            <select class="select" id="ne-venue">
              ${venues.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Ghi chú của Admin</label><textarea class="textarea" id="ne-note"></textarea></div>
          <button type="submit" class="btn btn-primary btn-block">Tạo sự kiện</button>
        </form>
      `,
      onMount(el, close) {
        el.querySelector('#new-ev-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const r = await api.post('/admin/events', {
              title: el.querySelector('#ne-title').value.trim(),
              event_date: el.querySelector('#ne-date').value,
              start_time: el.querySelector('#ne-start').value,
              end_time: el.querySelector('#ne-end').value,
              venue_id: Number(el.querySelector('#ne-venue').value),
              max_players: Number(el.querySelector('#ne-max').value),
              admin_note: el.querySelector('#ne-note').value.trim(),
            });
            showToast(r.message, 'success');
            close();
            reload();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });

  body.querySelectorAll('[data-open-ev]').forEach((btn) => {
    btn.addEventListener('click', () => ctx.navigate(`#/events/${btn.dataset.openEv}`));
  });
  body.querySelectorAll('[data-cancel-ev]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const r = await api.del(`/admin/events/${btn.dataset.cancelEv}`);
        showToast(r.message, 'info');
        reload();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function renderMembersTab(body, reload, currentAdminId = null) {
  const [memRes, labRes, reqRes] = await Promise.all([
    api.get('/admin/members'),
    api.get('/admin/labels'),
    api.get('/admin/profile-edit-requests'),
  ]);
  const members = memRes.members || [];
  const labels = labRes.labels || [];
  const editRequests = reqRes.requests || [];
  const pendingReqs = editRequests.filter((r) => r.status === 'pending');
  let filterLabel = 'all';

  const draw = () => {
    const filtered =
      filterLabel === 'all'
        ? members
        : members.filter((m) => (m.labels || []).some((l) => String(l.id) === String(filterLabel)));

    body.innerHTML = `
      ${
        pendingReqs.length > 0
          ? `
            <div class="card mb-12" style="border-color:#fdba74;background:#fff7ed">
              <div class="card-header">
                <h3 class="card-title" style="color:#c2410c">📩 Yêu cầu chỉnh sửa thông tin chờ duyệt (${pendingReqs.length})</h3>
              </div>
              <div class="list-stack">
                ${pendingReqs
                  .map(
                    (r) => `
                    <div class="list-row" style="background:#ffffff;border-color:#fed7aa;align-items:flex-start">
                      <div class="list-row-left" style="align-items:flex-start">
                        ${renderAvatarWithGender(renderAvatar, r.proposed_avatar_id || r.current_avatar_id, r.proposed_gender, 'avatar-sm')}
                        <div>
                          <div class="fw-700">${esc(r.current_full_name)} <span class="badge badge-pending">Yêu cầu sửa</span></div>
                          <div class="text-xs text-muted mt-8">
                            Đề xuất: <strong>${esc(r.proposed_full_name)}</strong> • Nickname: <strong>${esc(r.proposed_nickname || '—')}</strong> •
                            GT: <strong>${r.proposed_gender === 'female' ? 'Nữ' : 'Nam'}</strong> •
                            NS: <strong>${esc(r.proposed_birth_year ?? '—')}</strong> •
                            Đơn vị: <strong>${esc(r.proposed_department || '—')}</strong>
                          </div>
                          ${r.reason ? `<div class="text-xs text-muted">💬 Lý do: ${esc(r.reason)}</div>` : ''}
                        </div>
                      </div>
                      <div class="btn-row">
                        <button class="btn btn-court btn-xs" data-rev-editreq="${r.id}" data-act="approve" data-grant="0">✓ Duyệt sửa</button>
                        <button class="btn btn-sky btn-xs" data-rev-editreq="${r.id}" data-act="approve" data-grant="1">✓ Duyệt + Mở tự sửa</button>
                        <button class="btn btn-danger btn-xs" data-rev-editreq="${r.id}" data-act="reject" data-grant="0">✕ Từ chối</button>
                      </div>
                    </div>
                  `
                  )
                  .join('')}
              </div>
            </div>
          `
          : ''
      }

      <div class="card mb-12">
        <div class="card-header">
          <h3 class="card-title">🏷️ Nhãn phân loại thành viên</h3>
          <button class="btn btn-outline btn-sm" id="btn-add-label">+ Thêm nhãn mới</button>
        </div>
        <div class="btn-row">
          ${labels
            .map(
              (l) => `
              <span class="label-pill" style="color:${esc(l.color)};padding:5px 10px">
                ${esc(l.name)} (${l.member_count || 0})
                ${!l.is_system ? `<button type="button" data-del-label="${l.id}" style="border:none;background:none;cursor:pointer;color:inherit;font-weight:800;margin-left:4px" title="Xóa nhãn">×</button>` : ''}
              </span>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Danh sách thành viên (${filtered.length}/${members.length})</h3>
          <button class="btn btn-primary btn-sm" id="btn-add-member">+ Thêm thành viên</button>
        </div>
        <div class="tabs">
          <button class="tab-btn ${filterLabel === 'all' ? 'active' : ''}" data-mlab="all">Tất cả</button>
          ${labels
            .map(
              (l) => `<button class="tab-btn ${String(filterLabel) === String(l.id) ? 'active' : ''}" data-mlab="${l.id}">${esc(l.name)}</button>`
            )
            .join('')}
        </div>

        <div class="list-stack">
          ${filtered
            .map(
              (m) => `
              <div class="list-row">
                <div class="list-row-left">
                  ${renderAvatarWithGender(renderAvatar, m.avatar_id, m.gender, 'avatar-sm')}
                  <div>
                    <div class="fw-700">
                      ${esc(m.full_name)}
                      ${renderGenderPill(m.gender)}
                      ${m.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : ''}
                      ${m.can_self_edit && m.role !== 'admin' ? '<span class="badge badge-open">✏️ Được tự sửa</span>' : ''}
                      ${m.pin_enabled ? '<span class="badge badge-confirmed">🔒 PIN</span>' : ''}
                      ${!m.is_active ? '<span class="badge badge-cancelled">Đã ẩn</span>' : ''}
                    </div>
                    ${renderLabels(m.labels, true)}
                    <div class="text-xs text-muted">
                      ${m.nickname ? `Nickname: <strong>${esc(m.nickname)}</strong> • ` : ''}
                      ${m.birth_year ? `NS: <strong>${esc(m.birth_year)}</strong> • ` : ''}
                      ${esc(m.department || 'Bộ phận Giải pháp Bảo hiểm')}
                      ${m.email ? ` • ${esc(m.email)}` : ''}
                      ${m.phone ? ` • ${esc(m.phone)}` : ''}
                    </div>
                  </div>
                </div>
                <div class="btn-row">
                  <button class="btn btn-sky btn-xs" data-view-member="${m.id}">👁️ Xem</button>
                  <button class="btn btn-outline btn-xs" data-edit-member="${m.id}">Sửa thông tin</button>
                  <button class="btn btn-soft btn-xs" data-reset-pin="${m.id}">Đặt lại PIN</button>
                  ${
                    m.id !== currentAdminId
                      ? `<button class="btn btn-danger btn-xs" data-delete-member="${m.id}">Xóa</button>`
                      : ''
                  }
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;

    body.querySelectorAll('[data-rev-editreq]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reqId = btn.dataset.revEditreq;
        const action = btn.dataset.act;
        const grantSelfEdit = btn.dataset.grant === '1';
        btn.disabled = true;
        try {
          const r = await api.post(`/admin/profile-edit-requests/${reqId}/review`, {
            action,
            grant_self_edit: grantSelfEdit,
          });
          showToast(r.message, action === 'approve' ? 'success' : 'info');
          reload();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });

    body.querySelectorAll('[data-mlab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterLabel = btn.dataset.mlab;
        draw();
      });
    });

    document.getElementById('btn-add-label')?.addEventListener('click', () => {
      openModal({
        title: 'Tạo nhãn phân loại mới',
        bodyHtml: `
          <form id="new-label-form" class="form-grid">
            <div class="field"><label>Tên nhãn *</label><input class="input" id="nl-name" placeholder="VD: Đánh giải / Team nữ / Ca sáng" required maxlength="50" /></div>
            <div class="field"><label>Màu hiển thị</label><input type="color" class="input" id="nl-color" value="#7c3aed" style="height:44px" /></div>
            <div class="field"><label>Mô tả ngắn</label><input class="input" id="nl-desc" maxlength="200" /></div>
            <button type="submit" class="btn btn-primary btn-block">Thêm nhãn</button>
          </form>
        `,
        onMount(el, close) {
          el.querySelector('#new-label-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              const r = await api.post('/admin/labels', {
                name: el.querySelector('#nl-name').value.trim(),
                color: el.querySelector('#nl-color').value,
                description: el.querySelector('#nl-desc').value.trim(),
              });
              showToast(r.message, 'success');
              close();
              reload();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });

    body.querySelectorAll('[data-del-label]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const r = await api.del(`/admin/labels/${btn.dataset.delLabel}`);
          showToast(r.message, 'info');
          reload();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    document.getElementById('btn-add-member')?.addEventListener('click', () => openMemberModal(null, labels, reload));
    body.querySelectorAll('[data-view-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = members.find((x) => x.id === Number(btn.dataset.viewMember));
        if (m) openMemberDetailModal(m, labels, reload);
      });
    });
    body.querySelectorAll('[data-edit-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = members.find((x) => x.id === Number(btn.dataset.editMember));
        if (m) openMemberModal(m, labels, reload);
      });
    });
    body.querySelectorAll('[data-reset-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = members.find((x) => x.id === Number(btn.dataset.resetPin));
        if (!m) return;
        openModal({
          title: `Đặt lại PIN cho ${m.full_name}`,
          bodyHtml: `
            <form id="reset-pin-form" class="form-grid">
              <div class="field">
                <label>Mã PIN mới (4–6 chữ số)</label>
                <input type="password" inputmode="numeric" maxlength="6" class="input pin-input" id="rp-pin" placeholder="••••" />
              </div>
              <div class="btn-row">
                <button type="submit" class="btn btn-primary">Lưu PIN mới</button>
                ${m.role !== 'admin' ? `<button type="button" class="btn btn-danger" id="rp-clear">Gỡ PIN bảo vệ</button>` : ''}
              </div>
            </form>
          `,
          onMount(el, close) {
            el.querySelector('#reset-pin-form')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              try {
                const r = await api.post(`/admin/members/${m.id}/reset-pin`, {
                  new_pin: el.querySelector('#rp-pin').value.trim(),
                });
                showToast(r.message, 'success');
                close();
                reload();
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
            el.querySelector('#rp-clear')?.addEventListener('click', async () => {
              try {
                const r = await api.post(`/admin/members/${m.id}/reset-pin`, { clear_pin: true });
                showToast(r.message, 'info');
                close();
                reload();
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          },
        });
      });
    });

    body.querySelectorAll('[data-delete-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = members.find((x) => x.id === Number(btn.dataset.deleteMember));
        if (!m) return;
        openModal({
          title: `Xóa thành viên • ${m.full_name}`,
          bodyHtml: `
            <div class="callout callout-warn mb-12 text-sm">
              <span>⚠️</span>
              <div>
                Bạn sắp xóa vĩnh viễn hồ sơ <strong>${esc(m.full_name)}</strong> (ID #${m.id}${m.nickname ? ` • Nickname: ${esc(m.nickname)}` : ''}${m.email ? ` • ${esc(m.email)}` : ''}) khỏi danh sách thành viên CLB.
              </div>
            </div>
            <p class="text-xs text-muted mb-16">
              Mã PIN, nhãn phân loại và các lượt đăng ký sân / khoản chưa nộp gắn với hồ sơ này sẽ được gỡ bỏ. Các giao dịch quỹ đã xác nhận trước đó vẫn được giữ nguyên trong tổng kết thu chi.
            </p>
            <div class="btn-row" style="justify-content:flex-end">
              <button type="button" class="btn btn-outline btn-sm" id="btn-cancel-del-member">Hủy</button>
              <button type="button" class="btn btn-danger btn-sm" id="btn-confirm-del-member">🗑️ Xác nhận xóa thành viên</button>
            </div>
          `,
          onMount(el, close) {
            el.querySelector('#btn-cancel-del-member')?.addEventListener('click', close);
            el.querySelector('#btn-confirm-del-member')?.addEventListener('click', async () => {
              const confirmBtn = el.querySelector('#btn-confirm-del-member');
              confirmBtn.disabled = true;
              confirmBtn.textContent = 'Đang xóa...';
              try {
                const r = await api.del(`/admin/members/${m.id}`);
                showToast(r.message || 'Đã xóa thành viên.', 'success');
                close();
                reload();
              } catch (err) {
                showToast(err.message, 'error');
                confirmBtn.disabled = false;
                confirmBtn.textContent = '🗑️ Xác nhận xóa thành viên';
              }
            });
          },
        });
      });
    });
  };

  draw();
}

function openMemberDetailModal(member, labels, reload) {
  openModal({
    title: `Hồ sơ thành viên • ${member.full_name}`,
    bodyHtml: `
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px">
        ${renderAvatarWithGender(renderAvatar, member.avatar_id, member.gender, 'avatar-lg')}
        <div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <strong style="font-size:18px">${esc(member.full_name)}</strong>
            ${renderGenderPill(member.gender)}
            ${member.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : '<span class="badge badge-open">Thành viên</span>'}
          </div>
          <div class="mt-8">${renderLabels(member.labels, true)}</div>
        </div>
      </div>

      <div class="bank-info-list mb-12">
        <div class="bank-row"><div><div class="bank-row-label">Nickname (hiển thị nhanh)</div><div class="bank-row-val">${esc(member.nickname || 'Chưa đặt')}</div></div></div>
        <div class="bank-row"><div><div class="bank-row-label">Năm sinh</div><div class="bank-row-val">${esc(member.birth_year ?? 'Chưa cập nhật')}</div></div></div>
        <div class="bank-row"><div><div class="bank-row-label">Đơn vị công tác</div><div class="bank-row-val">${esc(member.department || 'Chưa cập nhật')}</div></div></div>
        <div class="bank-row"><div><div class="bank-row-label">Email</div><div class="bank-row-val">${esc(member.email || 'Chưa cập nhật')}</div></div></div>
        <div class="bank-row"><div><div class="bank-row-label">Số điện thoại</div><div class="bank-row-val">${esc(member.phone || 'Chưa cập nhật')}</div></div></div>
        <div class="bank-row"><div><div class="bank-row-label">Bảo vệ PIN / Trạng thái</div><div class="bank-row-val">${member.pin_enabled ? '🔒 Đang bật PIN' : 'Không bật PIN'} • ${member.is_active ? 'Đang hoạt động' : 'Tạm ẩn'}</div></div></div>
      </div>

      <div class="btn-row">
        <button type="button" class="btn btn-primary btn-block" id="btn-adm-edit-from-view">✏️ Điều chỉnh thông tin thành viên</button>
      </div>
    `,
    onMount(el, close) {
      el.querySelector('#btn-adm-edit-from-view')?.addEventListener('click', () => {
        close();
        openMemberModal(member, labels, reload);
      });
    },
  });
}

function openMemberModal(member, labels, reload) {
  const isEdit = Boolean(member);
  const currentLabelIds = new Set((member?.labels || []).map((l) => l.id));
  openModal({
    title: isEdit ? `Chỉnh sửa: ${member.full_name}` : 'Thêm thành viên mới',
    bodyHtml: `
      <form id="member-form" class="form-grid">
        <div class="form-grid form-grid-2">
          <div class="field"><label>Họ và tên thật *</label><input class="input" id="m-name" value="${esc(member?.full_name || '')}" required /></div>
          <div class="field"><label>Nickname (hiển thị trên sân)</label><input class="input" id="m-nick" value="${esc(member?.nickname || '')}" placeholder="VD: Quân, Hà, Nam..." /></div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>Giới tính</label>
            <select class="select" id="m-gender">
              <option value="male" ${(member?.gender || 'male') === 'male' ? 'selected' : ''}>♂ Nam</option>
              <option value="female" ${member?.gender === 'female' ? 'selected' : ''}>♀ Nữ</option>
              <option value="other" ${member?.gender === 'other' ? 'selected' : ''}>Khác</option>
            </select>
          </div>
          <div class="field">
            <label>Năm sinh</label>
            <input type="number" min="1940" max="2020" class="input" id="m-birth-year" value="${esc(member?.birth_year ?? '')}" placeholder="VD: 1995" />
          </div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field"><label>Đơn vị công tác</label><input class="input" id="m-dept" value="${esc(member?.department || 'Bộ phận Giải pháp Bảo hiểm')}" /></div>
          <div class="field">
            <label>Vai trò</label>
            <select class="select" id="m-role">
              <option value="member" ${(member?.role || 'member') === 'member' ? 'selected' : ''}>Người chơi</option>
              <option value="admin" ${member?.role === 'admin' ? 'selected' : ''}>Admin</option>
            </select>
          </div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>Email đăng nhập (khai báo thay thành viên)</label>
            <input type="email" class="input" id="m-email" value="${esc(member?.email || '')}" placeholder="ten.ban@techcombank.com.vn" />
          </div>
          <div class="field"><label>Điện thoại</label><input class="input" id="m-phone" value="${esc(member?.phone || '')}" /></div>
        </div>
        <div class="field">
          <label>Avatar</label>
          <select class="select" id="m-avatar">
            ${AVATARS.map((a) => `<option value="${a.id}" ${(member?.avatar_id || 'duck-paddle') === a.id ? 'selected' : ''}>${esc(a.label)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Phân loại nhãn</label>
          <div class="btn-row">
            ${labels
              .map(
                (l) => `
                <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;cursor:pointer">
                  <input type="checkbox" name="m-label" value="${l.id}" ${currentLabelIds.has(l.id) ? 'checked' : ''} />
                  <span style="color:${esc(l.color)};font-weight:700;font-size:13px">${esc(l.name)}</span>
                </label>
              `
              )
              .join('')}
          </div>
        </div>
        <div class="field">
          <label>Mã PIN đăng nhập (4–6 chữ số — Admin cấp sẵn cho thành viên)</label>
          <input type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" class="input" id="m-pin" placeholder="${isEdit ? (member.pin_enabled ? 'Đã có PIN • Để trống để giữ nguyên hoặc nhập PIN mới' : 'Chưa có PIN • Nhập 4–6 chữ số để cấp PIN') : 'VD: 1234 (4–6 chữ số)'}" />
          <div class="text-xs text-muted" style="margin-top:4px">Thành viên chỉ cần chọn tên hồ sơ của mình (hoặc nhập Email) và gõ mã PIN này để xác nhận định danh.</div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13.5px">
          <input type="checkbox" id="m-self-edit" ${member?.can_self_edit ? 'checked' : ''} /> Cho phép thành viên tự chỉnh sửa thông tin cá nhân
        </label>
        ${
          isEdit
            ? `<label style="display:flex;align-items:center;gap:8px;font-weight:600"><input type="checkbox" id="m-active" ${member.is_active ? 'checked' : ''} /> Hồ sơ đang hoạt động</label>`
            : ''
        }
        <button type="submit" class="btn btn-primary btn-block" id="btn-submit-member-modal">${isEdit ? 'Lưu thay đổi' : 'Thêm thành viên'}</button>
      </form>
    `,
    onMount(el, close) {
      let submitting = false;
      el.querySelector('#member-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (submitting) return;
        const submitBtn = el.querySelector('#btn-submit-member-modal');
        submitting = true;
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Đang lưu...';
        }
        const selectedLabels = Array.from(el.querySelectorAll('input[name="m-label"]:checked')).map((i) =>
          Number(i.value)
        );
        const byRaw = el.querySelector('#m-birth-year').value.trim();
        const payload = {
          full_name: el.querySelector('#m-name').value.trim(),
          nickname: el.querySelector('#m-nick').value.trim(),
          gender: el.querySelector('#m-gender').value,
          birth_year: byRaw ? Number(byRaw) : null,
          department: el.querySelector('#m-dept').value.trim(),
          role: el.querySelector('#m-role').value,
          email: el.querySelector('#m-email').value.trim(),
          phone: el.querySelector('#m-phone').value.trim(),
          avatar_id: el.querySelector('#m-avatar').value,
          label_ids: selectedLabels,
          pin: el.querySelector('#m-pin').value.trim(),
          can_self_edit: el.querySelector('#m-self-edit').checked,
          is_active: isEdit ? el.querySelector('#m-active').checked : true,
        };
        try {
          const r = isEdit
            ? await api.put(`/admin/members/${member.id}`, payload)
            : await api.post('/admin/members', payload);
          showToast(r.message, 'success');
          close();
          reload();
        } catch (err) {
          showToast(err.message, 'error');
          submitting = false;
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = isEdit ? 'Lưu thay đổi' : 'Thêm thành viên';
          }
        }
      });
    },
  });
}

async function renderGuestLogsTab(body, reload) {
  const [logRes, labRes] = await Promise.all([api.get('/admin/guest-logs'), api.get('/admin/labels')]);
  const logs = logRes.logs || [];
  const labels = labRes.labels || [];

  body.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">Nhật ký đăng ký Khách mời (${logs.length})</h3>
          <p class="text-xs text-muted" style="margin:3px 0 0">Thêm khách mời hay tham gia vào danh sách thành viên để lần sau chọn nhanh.</p>
        </div>
      </div>

      ${
        logs.length === 0
          ? `<p class="text-sm text-muted">Chưa có lượt đăng ký khách mời nào.</p>`
          : `<div class="list-stack">
              ${logs
                .map(
                  (g) => `
                  <div class="list-row">
                    <div>
                      <div class="fw-700">
                        ${esc(g.guest_name)}
                        <span class="badge badge-guest">${g.visit_count} lượt</span>
                        ${g.promoted_member_id ? `<span class="badge badge-confirmed">Đã là thành viên</span>` : ''}
                      </div>
                      <div class="text-xs text-muted">Sự kiện: ${esc(g.event_title)} (${esc(formatDateShort(g.event_date))}) • Lúc ${esc(formatDateTimeVi(g.created_at))}</div>
                      ${g.note ? `<div class="text-xs text-muted">💬 ${esc(g.note)}</div>` : ''}
                    </div>
                    <div>
                      ${
                        g.promoted_member_id
                          ? `<span class="text-xs text-muted">→ ${esc(g.promoted_member_name || 'Thành viên')}</span>`
                          : `<button class="btn btn-court btn-xs" data-promote-guest="${g.id}">+ Thêm vào thành viên</button>`
                      }
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>`
      }
    </div>
  `;

  body.querySelectorAll('[data-promote-guest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const log = logs.find((x) => x.id === Number(btn.dataset.promoteGuest));
      if (!log) return;
      openModal({
        title: `Thêm "${log.guest_name}" thành thành viên`,
        bodyHtml: `
          <form id="promote-form" class="form-grid">
            <div class="field"><label>Họ và tên thành viên *</label><input class="input" id="pg-name" value="${esc(log.guest_name)}" required /></div>
            <div class="field">
              <label>Gán nhãn ban đầu</label>
              <div class="btn-row">
                ${labels
                  .map(
                    (l) => `
                    <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--border);border-radius:10px">
                      <input type="checkbox" name="pg-lab" value="${l.id}" ${l.name === 'Tham gia xé vé' ? 'checked' : ''} />
                      <span style="color:${esc(l.color)};font-weight:700;font-size:13px">${esc(l.name)}</span>
                    </label>
                  `
                  )
                  .join('')}
              </div>
            </div>
            <button type="submit" class="btn btn-court btn-block">Xác nhận thêm thành viên</button>
          </form>
        `,
        onMount(el, close) {
          el.querySelector('#promote-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const labelIds = Array.from(el.querySelectorAll('input[name="pg-lab"]:checked')).map((i) => Number(i.value));
            try {
              const r = await api.post(`/admin/guest-logs/${log.id}/promote`, {
                full_name: el.querySelector('#pg-name').value.trim(),
                label_ids: labelIds,
              });
              showToast(r.message, 'success');
              close();
              reload();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });
}

async function renderFinanceAdminTab(body, reload) {
  const [colRes, sumRes, memRes, labRes] = await Promise.all([
    api.get('/admin/collections'),
    api.get('/finance/summary'),
    api.get('/admin/members'),
    api.get('/admin/labels'),
  ]);
  const collections = colRes.collections || [];
  const summary = sumRes || {};
  const members = (memRes.members || []).filter((m) => m.is_active);
  const labels = labRes.labels || [];

  const totalUnpaidItems = collections
    .filter((c) => c.status === 'open')
    .reduce((acc, c) => acc + (c.unpaid_count || 0), 0);

  body.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Số dư quỹ chính thức</div>
        <div class="kpi-val ${(summary.official_balance || 0) >= 0 ? 'positive' : 'negative'}">${formatMoney(summary.official_balance || 0)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tổng thu đã xác nhận</div>
        <div class="kpi-val positive">+${formatMoney(summary.official_total_income || 0)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tổng chi từ quỹ</div>
        <div class="kpi-val negative">-${formatMoney(summary.official_total_expense || 0)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Lượt chưa nộp quỹ</div>
        <div class="kpi-val warning">${totalUnpaidItems} lượt</div>
        <div class="kpi-sub">Đang chờ Admin xác nhận</div>
      </div>
    </div>

    <div class="card mb-12">
      <div class="card-header" style="margin-bottom:0">
        <div>
          <h3 class="card-title">📋 Quản lý khoản phải thu quỹ (${collections.length})</h3>
          <p class="text-xs text-muted" style="margin:3px 0 0">Tạo khoản thu → tick chọn thành viên → bấm <strong>Xác nhận đã nộp</strong> cho từng người để tự cộng vào tổng kết thu chi.</p>
        </div>
        <div class="btn-row">
          <button class="btn btn-court btn-sm" id="btn-create-collection">+ Tạo khoản cần thu quỹ</button>
          <button class="btn btn-primary btn-sm" id="btn-admin-add-tx">+ Ghi khoản Chi / Thu lẻ</button>
        </div>
      </div>
    </div>

    ${
      collections.length === 0
        ? `<div class="card empty-state">
             <h3>Chưa có khoản cần thu quỹ nào</h3>
             <p class="text-sm">Bấm <strong>+ Tạo khoản cần thu quỹ</strong> để tạo đợt đóng quỹ và chọn danh sách thành viên cần nộp.</p>
           </div>`
        : collections
            .map((c) => {
              const pct = Math.min(100, Math.round(((c.paid_count || 0) / Math.max(1, c.total_count || 1)) * 100));
              const isClosed = c.status === 'closed';
              return `
                <div class="card">
                  <div class="card-header">
                    <div>
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                        <h3 class="card-title">${esc(c.title)}</h3>
                        <span class="badge ${isClosed ? 'badge-closed' : 'badge-open'}">${isClosed ? 'Đã đóng' : 'Đang thu'}</span>
                      </div>
                      <div class="text-xs text-muted mt-8">
                        ${
                          c.has_custom_amounts
                            ? `Cách chia: <strong>Chia riêng từng người</strong>`
                            : `Mức thu: <strong>${formatMoney(c.amount_per_member)}/người</strong>`
                        }
                        ${c.due_date ? ` • Hạn đóng: <strong>${esc(formatDateShort(c.due_date))}</strong>` : ''}
                        • Đã thu: <strong style="color:var(--court-dark)">${c.paid_count}/${c.total_count} người</strong> (${formatMoney(c.collected_amount)} / ${formatMoney(c.expected_amount)})
                      </div>
                      ${c.note ? `<div class="text-xs text-muted">💬 ${esc(c.note)}</div>` : ''}
                    </div>
                    <div class="btn-row">
                      <button class="btn btn-outline btn-xs" data-edit-col="${c.id}">Sửa DS / Trạng thái</button>
                      <button class="btn btn-danger btn-xs" data-del-col="${c.id}">${c.paid_count > 0 ? 'Đóng đợt' : 'Xóa'}</button>
                    </div>
                  </div>

                  <div class="slot-bar mb-12">
                    <div class="slot-bar-fill" style="width:${pct}%"></div>
                  </div>

                  <div class="list-stack">
                    ${(c.items || [])
                      .map((it) => {
                        const isPaid = it.status === 'paid';
                        return `
                          <div class="list-row" style="${isPaid ? 'background:var(--court-soft);border-color:var(--court-border)' : ''}">
                            <div class="list-row-left">
                              ${renderAvatarWithGender(renderAvatar, it.avatar_id, it.gender, 'avatar-sm')}
                              <div style="min-width:0">
                                <div class="fw-700">
                                  ${esc(it.full_name)}
                                  ${it.nickname && it.nickname !== it.full_name ? `<span class="text-xs text-muted">(${esc(it.nickname)})</span>` : ''}
                                </div>
                                <div class="text-xs text-muted">
                                  Phải nộp: <strong>${formatMoney(it.amount)}</strong>
                                  ${isPaid ? ` • Đã xác nhận lúc ${esc(formatDateTimeVi(it.paid_at))}${it.confirmed_by_name ? ` bởi ${esc(it.confirmed_by_name)}` : ''}` : ''}
                                </div>
                              </div>
                            </div>
                            <div class="btn-row">
                              ${
                                isPaid
                                  ? `<span class="badge badge-confirmed">✓ Đã nộp</span>
                                     <button class="btn btn-soft btn-xs" data-unconfirm-due="${c.id}:${it.id}">Hoàn tác</button>`
                                  : `<span class="badge badge-pending">Chưa nộp</span>
                                     <button class="btn btn-outline btn-xs" data-edit-due-amount="${c.id}:${it.id}" title="Sửa số tiền riêng cho ${esc(it.full_name)}">✏️ Sửa tiền</button>
                                     <button class="btn btn-court btn-sm" data-confirm-due="${c.id}:${it.id}">✓ Xác nhận đã nộp</button>`
                              }
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                </div>
              `;
            })
            .join('')
    }
  `;

  document.getElementById('btn-create-collection')?.addEventListener('click', () => {
    openCollectionModal(null, members, labels, reload);
  });

  body.querySelectorAll('[data-edit-col]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const col = collections.find((x) => x.id === Number(btn.dataset.editCol));
      if (col) openCollectionModal(col, members, labels, reload);
    });
  });

  body.querySelectorAll('[data-del-col]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const r = await api.del(`/admin/collections/${btn.dataset.delCol}`);
        showToast(r.message, 'info');
        reload();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  body.querySelectorAll('[data-edit-due-amount]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [colIdStr, itemIdStr] = btn.dataset.editDueAmount.split(':');
      const col = collections.find((x) => x.id === Number(colIdStr));
      const it = col?.items?.find((x) => x.id === Number(itemIdStr));
      if (!col || !it) return;
      openModal({
        title: `Sửa số tiền: ${it.full_name}`,
        bodyHtml: `
          <form id="edit-due-amt-form" class="form-grid">
            <div class="text-xs text-muted">Khoản thu: <strong>${esc(col.title)}</strong></div>
            <div class="field">
              <label for="eda-amount">Số tiền cần nộp (VNĐ) *</label>
              <input id="eda-amount" type="number" class="input" min="1000" step="1000" value="${it.amount}" required />
            </div>
            <div class="field">
              <label for="eda-note">Ghi chú riêng (tùy chọn)</label>
              <input id="eda-note" class="input" value="${esc(it.note || '')}" placeholder="VD: Đánh nửa buổi / trừ tiền ứng bóng..." maxlength="300" />
            </div>
            <button type="submit" class="btn btn-court btn-block">Lưu số tiền mới</button>
          </form>
        `,
        onMount(el, close) {
          setTimeout(() => el.querySelector('#eda-amount')?.focus(), 40);
          el.querySelector('#edit-due-amt-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const newAmt = Number(el.querySelector('#eda-amount').value);
            const newNote = el.querySelector('#eda-note').value.trim();
            try {
              const r = await api.put(`/admin/collections/${col.id}/items/${it.id}`, {
                amount: newAmt,
                note: newNote,
              });
              showToast(r.message, 'success');
              close();
              reload();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      });
    });
  });

  body.querySelectorAll('[data-confirm-due]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [colId, itemId] = btn.dataset.confirmDue.split(':');
      btn.disabled = true;
      try {
        const r = await api.post(`/admin/collections/${colId}/items/${itemId}/confirm`, {});
        showToast(r.message, 'success');
        reload();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  body.querySelectorAll('[data-unconfirm-due]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [colId, itemId] = btn.dataset.unconfirmDue.split(':');
      btn.disabled = true;
      try {
        const r = await api.post(`/admin/collections/${colId}/items/${itemId}/unconfirm`, {});
        showToast(r.message, 'info');
        reload();
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });
  });

  document.getElementById('btn-admin-add-tx')?.addEventListener('click', () => {
    openModal({
      title: 'Ghi nhận Chi từ quỹ / Thu lẻ',
      bodyHtml: `
        <form id="adm-tx-form" class="form-grid">
          <div class="form-grid form-grid-2">
            <div class="field">
              <label>Loại giao dịch *</label>
              <select class="select" id="at-type">
                <option value="fund_expense">Chi từ quỹ (Thuê sân, mua bóng...)</option>
                <option value="fund_income">Thu quỹ lẻ (Tài trợ, xé vé lẻ...)</option>
              </select>
            </div>
            <div class="field"><label>Số tiền (VNĐ) *</label><input type="number" class="input" id="at-amount" min="1000" step="1000" required /></div>
          </div>
          <div class="form-grid form-grid-2">
            <div class="field"><label>Ngày giao dịch *</label><input type="date" class="input" id="at-date" value="${todayIso()}" required /></div>
            <div class="field">
              <label>Người liên quan</label>
              <select class="select" id="at-member">
                <option value="">-- Quỹ chung --</option>
                ${members.map((m) => `<option value="${m.id}">${esc(m.full_name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field"><label>Nội dung *</label><input class="input" id="at-desc" placeholder="VD: Thanh toán tiền 2 sân Mỹ Đình tối Thứ 3" required maxlength="240" /></div>
          <div class="field"><label>Ghi chú</label><textarea class="textarea" id="at-note"></textarea></div>
          <button type="submit" class="btn btn-primary btn-block">Lưu giao dịch vào tổng kết thu chi</button>
        </form>
      `,
      onMount(el, close) {
        el.querySelector('#adm-tx-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const r = await api.post('/admin/transactions', {
              type: el.querySelector('#at-type').value,
              amount: Number(el.querySelector('#at-amount').value),
              transaction_date: el.querySelector('#at-date').value,
              member_id: el.querySelector('#at-member').value || null,
              description: el.querySelector('#at-desc').value.trim(),
              note: el.querySelector('#at-note').value.trim(),
            });
            showToast(r.message, 'success');
            close();
            reload();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  });
}

function openCollectionModal(col, members, labels, reload) {
  const isEdit = Boolean(col);
  const existingByMemberId = new Map((col?.items || []).map((i) => [i.member_id, i]));
  const paidMemberIds = new Set((col?.items || []).filter((i) => i.status === 'paid').map((i) => i.member_id));

  const initialDistinct = new Set((col?.items || []).map((i) => i.amount));
  const initialMode = isEdit && initialDistinct.size > 1 ? 'custom' : 'equal_per_person';
  const initialDefaultPerPerson = col?.amount_per_member || 100000;
  const initialTotalExpected =
    col?.expected_amount ||
    Math.max(initialDefaultPerPerson * Math.max(1, members.length), initialDefaultPerPerson);

  openModal({
    title: isEdit ? `Chỉnh sửa khoản thu: ${col.title}` : 'Tạo khoản cần thu quỹ mới',
    bodyHtml: `
      <form id="collection-form" class="form-grid">
        <div class="field">
          <label>Tên khoản cần thu *</label>
          <input class="input" id="col-title" value="${esc(col?.title || '')}" placeholder="VD: Quỹ cố định tháng 1 / Chia tiền sân Thứ 5" required maxlength="180" />
        </div>

        <div class="field">
          <label>Hình thức chia tiền</label>
          <div class="split-mode-tabs" id="col-split-modes">
            <button type="button" class="split-mode-btn ${initialMode === 'equal_per_person' ? 'active' : ''}" data-split-mode="equal_per_person">
              ⚖️ Mức chung / người
            </button>
            <button type="button" class="split-mode-btn ${initialMode === 'split_total' ? 'active' : ''}" data-split-mode="split_total">
              🧮 Chia đều tổng tiền
            </button>
            <button type="button" class="split-mode-btn ${initialMode === 'custom' ? 'active' : ''}" data-split-mode="custom">
              ✏️ Chia riêng từng người
            </button>
          </div>
        </div>

        <div class="form-grid form-grid-2">
          <div class="field" id="col-per-person-wrap" style="${initialMode === 'equal_per_person' ? '' : 'display:none'}">
            <label for="col-amount">Số tiền mỗi người (VNĐ) *</label>
            <input type="number" class="input" id="col-amount" min="1000" step="1000" value="${initialDefaultPerPerson}" />
          </div>

          <div class="field" id="col-total-wrap" style="${initialMode === 'split_total' ? '' : 'display:none'}">
            <label for="col-total-amount">Tổng số tiền cần chia (VNĐ) *</label>
            <input type="number" class="input" id="col-total-amount" min="1000" step="1000" value="${initialTotalExpected}" />
          </div>

          <div class="field" id="col-custom-hint-wrap" style="${initialMode === 'custom' ? '' : 'display:none'}">
            <label>Mức mặc định khi tick thêm người</label>
            <input type="number" class="input" id="col-custom-default" min="1000" step="1000" value="${initialDefaultPerPerson}" />
          </div>

          <div class="field">
            <label>Hạn thanh toán (tùy chọn)</label>
            <input type="date" class="input" id="col-due" value="${esc(col?.due_date || '')}" />
          </div>
        </div>

        <div class="field">
          <label>Ghi chú / Hướng dẫn</label>
          <input class="input" id="col-note" value="${esc(col?.note || '')}" placeholder="VD: Anh chị em CK xong báo trên group nhé" maxlength="500" />
        </div>

        ${
          isEdit
            ? `<div class="field">
                 <label>Trạng thái đợt thu</label>
                 <select class="select" id="col-status">
                   <option value="open" ${col.status === 'open' ? 'selected' : ''}>Đang thu</option>
                   <option value="closed" ${col.status === 'closed' ? 'selected' : ''}>Đã đóng</option>
                 </select>
               </div>`
            : ''
        }

        <div class="field">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <label style="margin:0">Chọn thành viên & số tiền cụ thể từng người *</label>
            <button type="button" class="btn btn-outline btn-xs" id="col-reapply-split" style="${initialMode === 'custom' ? 'display:none' : ''}">↻ Áp dụng chia đều lại</button>
          </div>

          <div class="btn-row mt-8 mb-12" style="gap:6px">
            <button type="button" class="btn btn-outline btn-xs" id="col-pick-all">✓ Chọn tất cả (${members.length})</button>
            ${labels
              .map(
                (l) => `<button type="button" class="btn btn-soft btn-xs" data-pick-label="${l.id}">Nhóm: ${esc(l.name)}</button>`
              )
              .join('')}
            <button type="button" class="btn btn-soft btn-xs" id="col-pick-none">Bỏ chọn</button>
          </div>

          ${
            members.length === 0
              ? `<div class="callout callout-warn text-xs">Chưa có thành viên nào đang hoạt động. Hãy thêm thành viên ở tab <strong>Thành viên & Nhãn</strong> trước.</div>`
              : `<div class="list-stack" style="max-height:280px;overflow-y:auto;padding:2px" id="col-member-list">
                  ${members
                    .map((m) => {
                      const existingItem = existingByMemberId.get(m.id);
                      const isPaid = paidMemberIds.has(m.id);
                      const checked = isEdit
                        ? Boolean(existingItem)
                        : members.length <= 1 || (m.labels || []).some((l) => l.name === 'Đánh cố định');
                      const itemAmount = existingItem ? existingItem.amount : initialDefaultPerPerson;
                      const labelIdsAttr = (m.labels || []).map((l) => l.id).join(',');
                      return `
                        <div class="list-row col-member-row ${isPaid ? 'is-paid' : ''}" data-row-member="${m.id}">
                          <label class="col-member-pick">
                            <input type="checkbox" name="col-member" value="${m.id}" data-label-ids="${labelIdsAttr}" ${checked ? 'checked' : ''} ${isPaid ? 'disabled' : ''} />
                            ${renderAvatar(m.avatar_id, 'avatar-xs')}
                            <div style="min-width:0">
                              <div class="fw-700 text-sm" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                                ${esc(m.full_name)}
                                ${isPaid ? '<span class="badge badge-confirmed" style="font-size:10px">Đã nộp</span>' : ''}
                              </div>
                              <div class="text-xs text-muted">${(m.labels || []).map((l) => esc(l.name)).join(' • ') || esc(m.nickname || '')}</div>
                            </div>
                          </label>
                          <div class="col-amount-wrap">
                            <input
                              type="number"
                              class="input col-amount-input"
                              data-member-amount="${m.id}"
                              min="1000"
                              step="1000"
                              value="${itemAmount}"
                              ${!checked || isPaid ? 'disabled' : ''}
                              aria-label="Số tiền của ${esc(m.full_name)}"
                            />
                            <span class="col-amount-unit">₫</span>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
        </div>

        <div class="col-summary-bar" id="col-summary-bar"></div>

        <button type="submit" class="btn btn-court btn-block" id="col-submit-btn">
          ${isEdit ? 'Lưu thay đổi khoản thu' : 'Tạo khoản cần thu quỹ'}
        </button>
      </form>
    `,
    onMount(el, close) {
      let splitMode = initialMode;
      const manuallyEdited = new Set();

      const allCheckboxes = () => Array.from(el.querySelectorAll('input[name="col-member"]'));
      const editableCheckboxes = () => Array.from(el.querySelectorAll('input[name="col-member"]:not(:disabled)'));
      const getAmountInput = (mid) => el.querySelector(`input[data-member-amount="${mid}"]`);

      const updateSummary = () => {
        const checked = allCheckboxes().filter((c) => c.checked);
        let sum = 0;
        for (const c of checked) {
          const inp = getAmountInput(c.value);
          const v = Number(inp?.value || 0);
          if (v > 0) sum += v;
        }
        const bar = el.querySelector('#col-summary-bar');
        if (!bar) return;

        let extraNote = '';
        if (splitMode === 'split_total') {
          const targetTotal = Number(el.querySelector('#col-total-amount')?.value || 0);
          const diff = sum - targetTotal;
          if (targetTotal > 0 && diff !== 0) {
            extraNote = `<div class="text-xs text-muted">Mục tiêu: ${formatMoney(targetTotal)} (${diff > 0 ? `+${formatMoney(diff)}` : formatMoney(diff)} do làm tròn / sửa tay)</div>`;
          }
        }
        bar.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <span>Đã chọn: <strong>${checked.length} người</strong></span>
            <span>Tổng dự thu: <strong style="color:var(--court-dark);font-size:15px">${formatMoney(sum)}</strong></span>
          </div>
          ${extraNote}
        `;
      };

      const syncInputEnabledStates = () => {
        for (const c of allCheckboxes()) {
          const inp = getAmountInput(c.value);
          if (!inp) continue;
          const isPaid = paidMemberIds.has(Number(c.value));
          inp.disabled = !c.checked || isPaid;
        }
      };

      const applySplitToUnpaid = ({ forceAll = false } = {}) => {
        syncInputEnabledStates();
        const checkedAll = allCheckboxes().filter((c) => c.checked);
        const checkedEditable = checkedAll.filter((c) => !paidMemberIds.has(Number(c.value)));

        if (splitMode === 'equal_per_person') {
          const perPerson = Number(el.querySelector('#col-amount')?.value || 0);
          if (perPerson >= 1000) {
            for (const c of checkedEditable) {
              if (!forceAll && manuallyEdited.has(c.value)) continue;
              const inp = getAmountInput(c.value);
              if (inp) inp.value = String(perPerson);
            }
          }
        } else if (splitMode === 'split_total') {
          const totalTarget = Number(el.querySelector('#col-total-amount')?.value || 0);
          const lockedSum = checkedAll
            .filter((c) => paidMemberIds.has(Number(c.value)) || (!forceAll && manuallyEdited.has(c.value)))
            .reduce((acc, c) => acc + Number(getAmountInput(c.value)?.value || 0), 0);
          const autoTargets = checkedEditable.filter((c) => forceAll || !manuallyEdited.has(c.value));
          if (totalTarget >= 1000 && autoTargets.length > 0) {
            const remaining = Math.max(1000 * autoTargets.length, totalTarget - lockedSum);
            const rawShare = remaining / autoTargets.length;
            const roundedShare = Math.max(1000, Math.round(rawShare / 1000) * 1000);
            for (const c of autoTargets) {
              const inp = getAmountInput(c.value);
              if (inp) inp.value = String(roundedShare);
            }
          }
        } else {
          // Custom mode: only fill empty/invalid newly checked inputs with default
          const def = Number(el.querySelector('#col-custom-default')?.value || initialDefaultPerPerson);
          for (const c of checkedEditable) {
            const inp = getAmountInput(c.value);
            if (inp && (!inp.value || Number(inp.value) < 1000)) {
              inp.value = String(Math.max(1000, def));
            }
          }
        }

        updateSummary();
      };

      const setMode = (nextMode) => {
        splitMode = nextMode;
        el.querySelectorAll('[data-split-mode]').forEach((b) => {
          b.classList.toggle('active', b.dataset.splitMode === splitMode);
        });
        el.querySelector('#col-per-person-wrap').style.display = splitMode === 'equal_per_person' ? '' : 'none';
        el.querySelector('#col-total-wrap').style.display = splitMode === 'split_total' ? '' : 'none';
        el.querySelector('#col-custom-hint-wrap').style.display = splitMode === 'custom' ? '' : 'none';
        el.querySelector('#col-reapply-split').style.display = splitMode === 'custom' ? 'none' : '';

        if (splitMode === 'equal_per_person' || splitMode === 'split_total') {
          manuallyEdited.clear();
          applySplitToUnpaid({ forceAll: true });
        } else {
          syncInputEnabledStates();
          updateSummary();
        }
      };

      el.querySelectorAll('[data-split-mode]').forEach((btn) => {
        btn.addEventListener('click', () => setMode(btn.dataset.splitMode));
      });

      el.querySelector('#col-amount')?.addEventListener('input', () => applySplitToUnpaid());
      el.querySelector('#col-total-amount')?.addEventListener('input', () => applySplitToUnpaid());
      el.querySelector('#col-reapply-split')?.addEventListener('click', () => {
        manuallyEdited.clear();
        applySplitToUnpaid({ forceAll: true });
      });

      el.querySelectorAll('input[name="col-member"]').forEach((chk) => {
        chk.addEventListener('change', () => {
          if (!chk.checked) {
            manuallyEdited.delete(chk.value);
          } else if (splitMode === 'custom') {
            const inp = getAmountInput(chk.value);
            const def = Number(el.querySelector('#col-custom-default')?.value || initialDefaultPerPerson);
            if (inp && (!inp.value || Number(inp.value) < 1000)) {
              inp.value = String(Math.max(1000, def));
            }
          }
          applySplitToUnpaid();
        });
      });

      el.querySelectorAll('input[data-member-amount]').forEach((inp) => {
        inp.addEventListener('input', () => {
          manuallyEdited.add(inp.dataset.memberAmount);
          if (splitMode === 'split_total') {
            applySplitToUnpaid();
          } else {
            updateSummary();
          }
        });
      });

      el.querySelector('#col-pick-all')?.addEventListener('click', () => {
        editableCheckboxes().forEach((c) => (c.checked = true));
        applySplitToUnpaid();
      });
      el.querySelector('#col-pick-none')?.addEventListener('click', () => {
        editableCheckboxes().forEach((c) => {
          c.checked = false;
          manuallyEdited.delete(c.value);
        });
        applySplitToUnpaid();
      });
      el.querySelectorAll('[data-pick-label]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lid = btn.dataset.pickLabel;
          editableCheckboxes().forEach((c) => {
            const ids = (c.dataset.labelIds || '').split(',');
            c.checked = ids.includes(lid);
            if (!c.checked) manuallyEdited.delete(c.value);
          });
          applySplitToUnpaid();
        });
      });

      syncInputEnabledStates();
      updateSummary();

      el.querySelector('#collection-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const checked = allCheckboxes().filter((c) => c.checked);
        if (checked.length === 0) {
          showToast('Vui lòng tick chọn ít nhất 1 thành viên cần thu quỹ.', 'error');
          return;
        }

        const items = [];
        for (const c of checked) {
          const mid = Number(c.value);
          const amt = Number(getAmountInput(c.value)?.value || 0);
          if (!Number.isFinite(amt) || amt < 1000 || amt > 500000000) {
            showToast('Số tiền của từng thành viên phải từ 1.000 đến 500.000.000 VNĐ.', 'error');
            getAmountInput(c.value)?.focus();
            return;
          }
          items.push({ member_id: mid, amount: Math.round(amt) });
        }

        const avgAmt = Math.max(
          1000,
          Math.round(items.reduce((acc, it) => acc + it.amount, 0) / items.length)
        );
        const nominalPerMember =
          splitMode === 'equal_per_person'
            ? Number(el.querySelector('#col-amount')?.value || avgAmt)
            : avgAmt;

        try {
          const payload = {
            title: el.querySelector('#col-title').value.trim(),
            amount_per_member: Math.round(nominalPerMember),
            due_date: el.querySelector('#col-due').value,
            note: el.querySelector('#col-note').value.trim(),
            items,
            ...(isEdit ? { status: el.querySelector('#col-status').value } : {}),
          };
          const r = isEdit
            ? await api.put(`/admin/collections/${col.id}`, payload)
            : await api.post('/admin/collections', payload);
          showToast(r.message, 'success');
          close();
          reload();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

async function renderAuditTab(body) {
  const res = await api.get('/admin/audit-logs');
  const logs = res.logs || [];
  body.innerHTML = `
    <div class="card">
      <h3 class="card-title mb-12">Nhật ký hoạt động & bảo mật (${logs.length})</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Thời điểm</th>
              <th>Người thực hiện</th>
              <th>Hành động</th>
              <th>Đối tượng</th>
              <th>Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            ${logs
              .map(
                (l) => `
                <tr>
                  <td class="text-xs">${esc(formatDateTimeVi(l.created_at))}</td>
                  <td class="fw-700">${esc(l.actor_name || 'Hệ thống')}</td>
                  <td><span class="badge badge-closed">${esc(l.action)}</span></td>
                  <td class="text-xs">${esc(l.target_type)} ${l.target_id ? `#${esc(l.target_id)}` : ''}</td>
                  <td class="text-xs text-muted">${esc(l.details_json || '')}</td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
