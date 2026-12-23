import { api } from '../api.js';
import { renderPickleballLoader } from '../illustrations.js';
import {
  buildInviteUrl,
  copyToClipboard,
  esc,
  formatDateShort,
  formatDateTimeVi,
  readImageFileAsBase64,
  shareInviteLink,
  showToast,
} from '../utils.js';

export async function renderSettingsView(container, ctx) {
  const { state, navigate, refreshBootstrap } = ctx;

  if (!state.me || state.me.role !== 'admin') {
    container.innerHTML = `
      <div class="card empty-state">
        <h3>⚙️ Cài đặt hệ thống (Dành cho Admin)</h3>
        <p class="text-sm">Chỉ Admin mới có thể thay đổi thông tin nhóm, ảnh QR đóng quỹ, quy tắc tạo lịch và quản lý liên kết mời.</p>
        <button class="btn btn-primary mt-12" id="set-go-login">Quay về trang chủ</button>
      </div>
    `;
    document.getElementById('set-go-login')?.addEventListener('click', () => navigate(state.me ? '#/' : '#/login'));
    return;
  }

  container.innerHTML = renderPickleballLoader('Đang tải cấu hình nhóm...');

  let settings = {};
  let invites = [];
  let upcomingEvents = [];
  try {
    const [setRes, invRes, evRes] = await Promise.all([
      api.get('/admin/settings'),
      api.get('/admin/invites'),
      api.get('/events?scope=upcoming'),
    ]);
    settings = setRes.settings || {};
    invites = invRes.invites || [];
    upcomingEvents = (evRes.events || []).filter((e) => e.status === 'open');
  } catch (err) {
    container.innerHTML = `<div class="callout callout-warn">${esc(err.message)}</div>`;
    return;
  }

  let pendingQrPayload = null;
  const currentQrSrc = settings.qr_url ? api.getMediaUrl(settings.qr_url) : null;

  container.innerHTML = `
    <div class="section-header" style="margin-top:0">
      <div>
        <h2>Cài đặt nhóm, QR & Lời mời</h2>
        <p class="text-sm text-muted" style="margin:3px 0 0">Cấu hình chung cho Bộ phận Giải pháp Bảo hiểm, Techcombank.</p>
      </div>
      <button class="btn btn-outline btn-sm" id="btn-back-admin">← Khu vực Admin</button>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="card-title mb-12">🏢 Thông tin nhóm & Quy tắc tạo lịch</h3>
        <form id="settings-general-form" class="form-grid">
          <div class="field">
            <label>Tên câu lạc bộ / nhóm *</label>
            <input class="input" id="st-group" value="${esc(settings.group_name || '')}" required />
          </div>
          <div class="field">
            <label>Đơn vị / Bộ phận</label>
            <input class="input" id="st-org" value="${esc(settings.organization_name || '')}" />
          </div>
          <div class="field">
            <label>Lời chào đầu trang chủ</label>
            <input class="input" id="st-welcome" value="${esc(settings.welcome_message || '')}" />
          </div>
          <div class="form-grid form-grid-2">
            <div class="field">
              <label>Ngày bắt đầu áp dụng lịch định kỳ</label>
              <input type="date" class="input" id="st-eff" value="${esc(settings.schedule_effective_from || '')}" />
            </div>
            <div class="field">
              <label>Số tuần tạo sự kiện trước mặc định</label>
              <input type="number" min="1" max="24" class="input" id="st-weeks" value="${esc(settings.default_weeks_ahead || '4')}" />
            </div>
          </div>
          <div class="field">
            <label>Thời hạn mặc định link lời mời (giờ)</label>
            <input type="number" min="1" max="2160" class="input" id="st-invhours" value="${esc(settings.default_invite_expiry_hours || '168')}" />
          </div>
          <hr style="border:none;border-top:1px solid var(--border);margin:4px 0" />
          <h4 style="margin:0;font-size:14.5px">🏦 Thông tin tài khoản nhận quỹ</h4>
          <div class="form-grid form-grid-2">
            <div class="field"><label>Ngân hàng</label><input class="input" id="st-bank" value="${esc(settings.bank_name || '')}" /></div>
            <div class="field"><label>Số tài khoản</label><input class="input" id="st-acc" value="${esc(settings.bank_account_number || '')}" /></div>
          </div>
          <div class="field"><label>Tên người nhận (Chủ tài khoản)</label><input class="input" id="st-holder" value="${esc(settings.bank_account_holder || '')}" /></div>
          <div class="field"><label>Nội dung chuyển khoản gợi ý</label><input class="input" id="st-memo" value="${esc(settings.transfer_note_template || '')}" /></div>
          <button type="submit" class="btn btn-primary">Lưu cài đặt</button>
        </form>
      </div>

      <div class="card">
        <h3 class="card-title mb-12">📱 Cập nhật ảnh QR đóng quỹ</h3>
        <div style="display:flex;flex-direction:column;align-items:center;gap:12px">
          <div class="qr-frame" id="qr-preview-frame">
            ${
              currentQrSrc
                ? `<img src="${esc(currentQrSrc)}" alt="QR hiện tại" id="qr-preview-img" />`
                : `<p class="text-xs text-muted">Chưa có ảnh QR</p>`
            }
          </div>
          <div id="qr-preview-badge" class="text-xs text-muted">Đang hiển thị QR hiện tại</div>
          <div class="field" style="width:100%">
            <label for="st-qr-file">Chọn ảnh QR mới (PNG, JPG, WEBP — tối đa 5MB)</label>
            <input type="file" id="st-qr-file" accept="image/png,image/jpeg,image/webp" class="input" />
            <span class="field-hint">Bạn sẽ xem trước ảnh QR mới ở khung phía trên trước khi bấm Lưu.</span>
          </div>
          <div class="btn-row" style="width:100%">
            <button type="button" class="btn btn-court btn-block" id="btn-save-qr" disabled>Lưu ảnh QR mới</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-cancel-qr" style="display:none">Hủy chọn</button>
          </div>
        </div>

        <hr style="border:none;border-top:1px solid var(--border);margin:18px 0" />

        <h3 class="card-title mb-12">💾 Sao lưu cơ sở dữ liệu (SQLite)</h3>
        <p class="text-xs text-muted mb-12">
          Tải bản sao lưu nhất quán của cơ sở dữ liệu SQLite (sử dụng lệnh <code>VACUUM INTO</code> an toàn ngay khi ứng dụng đang chạy).
        </p>
        ${
          api.isDemoMode
            ? `<div class="callout callout-warn text-xs">Chế độ Demo chỉ lưu dữ liệu trên trình duyệt (localStorage). Triển khai backend SQLite để tải file backup <code>.db</code>.</div>`
            : `<button type="button" class="btn btn-outline btn-sm" id="btn-download-backup">⬇️ Tải file sao lưu SQLite (.db)</button>`
        }
      </div>
    </div>

    <div class="card mt-16">
      <div class="card-header">
        <div>
          <h3 class="card-title">🔗 Quản lý liên kết mời tham gia</h3>
          <p class="text-xs text-muted" style="margin:3px 0 0">Chia sẻ qua Zalo/Teams để đồng nghiệp đăng ký khách mời. Liên kết có thời hạn và có thể thu hồi bất kỳ lúc nào.</p>
        </div>
      </div>

      <form id="settings-invite-form" class="form-grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr));margin-bottom:16px">
        <div class="field">
          <label>Tiêu đề lời mời</label>
          <input class="input" id="si-title" value="Mời giao lưu Pickleball Giải pháp Bảo hiểm" required />
        </div>
        <div class="field">
          <label>Phạm vi áp dụng</label>
          <select class="select" id="si-event">
            <option value="">Tất cả sự kiện sắp tới</option>
            ${upcomingEvents
              .map((ev) => `<option value="${ev.id}">${esc(formatDateShort(ev.event_date))} • ${esc(ev.title)}</option>`)
              .join('')}
          </select>
        </div>
        <div class="field">
          <label>Hết hạn sau</label>
          <select class="select" id="si-hours">
            <option value="24">24 giờ</option>
            <option value="72">3 ngày</option>
            <option value="168" selected>7 ngày</option>
            <option value="720">30 ngày</option>
          </select>
        </div>
        <div class="field" style="justify-content:flex-end">
          <button type="submit" class="btn btn-primary">+ Tạo link mời</button>
        </div>
      </form>

      <div class="list-stack">
        ${invites
          .map((inv) => {
            const url = buildInviteUrl(inv.token);
            const statusBadge = inv.is_revoked
              ? '<span class="badge badge-cancelled">Đã thu hồi</span>'
              : inv.is_expired
              ? '<span class="badge badge-closed">Đã hết hạn</span>'
              : '<span class="badge badge-open">Đang hiệu lực</span>';
            return `
              <div class="list-row" style="align-items:flex-start">
                <div style="min-width:0;flex:1">
                  <div class="fw-700">${esc(inv.title || 'Lời mời tham gia')} ${statusBadge}</div>
                  <div class="text-xs text-muted">
                    Phạm vi: ${inv.event_title ? `${esc(inv.event_title)} (${esc(formatDateShort(inv.event_date))})` : 'Danh sách sự kiện sắp tới'} •
                    Lượt đăng ký: <strong>${inv.uses_count || 0}</strong> •
                    Hết hạn: ${esc(formatDateTimeVi(inv.expires_at))}
                  </div>
                  <div class="text-xs text-muted" style="word-break:break-all;margin-top:3px">${esc(url)}</div>
                </div>
                <div class="btn-row">
                  ${
                    inv.is_active
                      ? `<button class="btn btn-outline btn-xs" data-copy-inv="${esc(url)}">📋 Sao chép</button>
                         <button class="btn btn-court btn-xs" data-share-inv="${esc(url)}" data-share-title="${esc(inv.title || '')}">📤 Chia sẻ</button>
                         <button class="btn btn-danger btn-xs" data-revoke-inv="${inv.id}">Thu hồi</button>`
                      : ''
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;

  document.getElementById('btn-back-admin')?.addEventListener('click', () => navigate('#/admin'));

  document.getElementById('settings-general-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api.put('/admin/settings', {
        group_name: document.getElementById('st-group').value.trim(),
        organization_name: document.getElementById('st-org').value.trim(),
        welcome_message: document.getElementById('st-welcome').value.trim(),
        schedule_effective_from: document.getElementById('st-eff').value,
        default_weeks_ahead: Number(document.getElementById('st-weeks').value),
        default_invite_expiry_hours: Number(document.getElementById('st-invhours').value),
        bank_name: document.getElementById('st-bank').value.trim(),
        bank_account_number: document.getElementById('st-acc').value.trim(),
        bank_account_holder: document.getElementById('st-holder').value.trim(),
        transfer_note_template: document.getElementById('st-memo').value.trim(),
      });
      showToast(r.message, 'success');
      await refreshBootstrap();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // QR upload with preview before saving
  const qrInput = document.getElementById('st-qr-file');
  const saveQrBtn = document.getElementById('btn-save-qr');
  const cancelQrBtn = document.getElementById('btn-cancel-qr');
  const qrFrame = document.getElementById('qr-preview-frame');
  const qrBadge = document.getElementById('qr-preview-badge');

  qrInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      pendingQrPayload = await readImageFileAsBase64(file);
      qrFrame.innerHTML = `<img src="${pendingQrPayload.base64}" alt="Xem trước ảnh QR mới" />`;
      qrBadge.innerHTML = `<span class="badge badge-pending">Xem trước QR mới (chưa lưu)</span>`;
      saveQrBtn.disabled = false;
      cancelQrBtn.style.display = 'inline-flex';
    } catch (err) {
      pendingQrPayload = null;
      qrInput.value = '';
      showToast(err.message, 'error');
    }
  });

  cancelQrBtn?.addEventListener('click', () => {
    pendingQrPayload = null;
    qrInput.value = '';
    qrFrame.innerHTML = currentQrSrc ? `<img src="${esc(currentQrSrc)}" alt="QR hiện tại" />` : '';
    qrBadge.textContent = 'Đang hiển thị QR hiện tại';
    saveQrBtn.disabled = true;
    cancelQrBtn.style.display = 'none';
  });

  saveQrBtn?.addEventListener('click', async () => {
    if (!pendingQrPayload) return;
    saveQrBtn.disabled = true;
    try {
      const r = await api.post('/admin/settings/qr', {
        image_base64: pendingQrPayload.base64,
        file_name: pendingQrPayload.name,
      });
      showToast(r.message, 'success');
      await refreshBootstrap();
      renderSettingsView(container, ctx);
    } catch (err) {
      showToast(err.message, 'error');
      saveQrBtn.disabled = false;
    }
  });

  document.getElementById('btn-download-backup')?.addEventListener('click', async () => {
    if (api.isSupabaseDirect) {
      showToast('Dữ liệu đang lưu an toàn trên Supabase Postgres (Dashboard → Database → Backups).', 'info');
      return;
    }
    try {
      const headers = api.token ? { Authorization: `Bearer ${api.token}` } : {};
      const res = await fetch('./api/admin/backup/download', { headers, credentials: 'same-origin' });
      if (!res.ok) throw new Error('Không thể tạo bản sao lưu cơ sở dữ liệu.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tcb-pickleball-backup-${new Date().toISOString().slice(0, 10)}.db`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã tải bản sao lưu SQLite thành công!', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('settings-invite-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api.post('/admin/invites', {
        title: document.getElementById('si-title').value.trim(),
        event_id: document.getElementById('si-event').value || null,
        expires_in_hours: Number(document.getElementById('si-hours').value),
      });
      showToast(r.message, 'success');
      renderSettingsView(container, ctx);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelectorAll('[data-copy-inv]').forEach((btn) => {
    btn.addEventListener('click', () => copyToClipboard(btn.dataset.copyInv, 'Đã sao chép liên kết mời!'));
  });
  container.querySelectorAll('[data-share-inv]').forEach((btn) => {
    btn.addEventListener('click', () =>
      shareInviteLink({
        title: btn.dataset.shareTitle || 'Mời chơi Pickleball',
        text: 'Mời bạn xem lịch và đăng ký giao lưu Pickleball cùng Bộ phận Giải pháp Bảo hiểm Techcombank:',
        url: btn.dataset.shareInv,
      })
    );
  });
  container.querySelectorAll('[data-revoke-inv]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const r = await api.post(`/admin/invites/${btn.dataset.revokeInv}/revoke`, {});
        showToast(r.message, 'info');
        renderSettingsView(container, ctx);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}
