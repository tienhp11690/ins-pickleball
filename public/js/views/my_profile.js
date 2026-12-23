import { api } from '../api.js';
import { AVATARS, renderAvatar } from '../avatars.js';
import { renderPickleballLoader } from '../illustrations.js';
import { openProfileEditRequestModal } from './club_info.js';
import {
  esc,
  formatDateShort,
  formatMoney,
  renderAvatarWithGender,
  renderGenderPill,
  renderLabels,
  renderTxStatusBadge,
  renderTxTypeLabel,
  showToast,
} from '../utils.js';

export async function renderMyProfileView(container, ctx) {
  const { state, navigate, refreshBootstrap, signOutAll } = ctx;
  if (!state.me) {
    navigate('#/login');
    return;
  }

  container.innerHTML = renderPickleballLoader('Đang tải hồ sơ cá nhân...');

  let me;
  try {
    const res = await api.get('/auth/me');
    me = res.member;
    if (!me) {
      navigate('#/login');
      return;
    }
    state.me = me;
  } catch (err) {
    container.innerHTML = `<div class="callout callout-warn">${esc(err.message)}</div>`;
    return;
  }

  let selectedAvatar = me.avatar_id || 'duck-paddle';
  const stats = me.stats || {};
  const myDues = me.my_dues || [];
  const myUnpaidDues = myDues.filter((d) => d.status === 'unpaid' && d.collection_status === 'open');
  const canSelfEdit = Boolean(me.can_self_edit || me.role === 'admin');
  const myEditRequests = me.my_edit_requests || [];

  container.innerHTML = `
    <div class="card">
      <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;justify-content:space-between">
        <div style="display:flex;align-items:center;gap:14px">
          ${renderAvatarWithGender(renderAvatar, me.avatar_id, me.gender, 'avatar-xl')}
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h1 style="margin:0;font-size:21px;font-weight:800">${esc(me.full_name)}</h1>
              ${renderGenderPill(me.gender)}
              ${me.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : ''}
              ${me.pin_enabled ? '<span class="badge badge-confirmed">🔐 Đã bật mã PIN</span>' : '<span class="badge badge-closed">Chưa đặt mã PIN</span>'}
            </div>
            <div class="text-sm text-muted">
              ${esc(me.department || 'Bộ phận Giải pháp Bảo hiểm')}
              ${me.email ? ` • <strong>${esc(me.email)}</strong>` : ''}
              ${me.birth_year ? ` • Năm sinh: <strong>${esc(me.birth_year)}</strong>` : ''}
            </div>
            <div class="mt-8">${renderLabels(me.labels, true)}</div>
          </div>
        </div>
        <div class="btn-row">
          <button class="btn btn-danger btn-sm" id="btn-logout-me">Đăng xuất</button>
        </div>
      </div>
    </div>

    <div class="kpi-grid mt-16">
      <div class="kpi-card">
        <div class="kpi-label">Số buổi đã đăng ký</div>
        <div class="kpi-val">${stats.registered_sessions || 0}</div>
        <div class="kpi-sub">Không tính buổi đã hủy</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Số buổi đã tham gia</div>
        <div class="kpi-val positive">${stats.attended_sessions || 0}</div>
        <div class="kpi-sub">Các buổi đã diễn ra</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Tổng quỹ đã đóng</div>
        <div class="kpi-val positive">${formatMoney(stats.total_paid_confirmed || 0)}</div>
        <div class="kpi-sub">Đã được Admin xác nhận</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Khoản cần thanh toán</div>
        <div class="kpi-val ${(stats.unpaid_dues_count || 0) > 0 ? 'warning' : 'positive'}">
          ${(stats.unpaid_dues_count || 0) > 0 ? formatMoney(stats.unpaid_dues_total || 0) : '0 ₫'}
        </div>
        <div class="kpi-sub">${(stats.unpaid_dues_count || 0) > 0 ? `${stats.unpaid_dues_count} khoản chưa đóng` : 'Đã đóng đủ'}</div>
      </div>
    </div>

    ${
      myUnpaidDues.length > 0
        ? `
          <div class="card mb-12" style="border-color:#fdba74;background:#fff7ed">
            <div class="card-header">
              <h3 class="card-title" style="color:#c2410c">🔔 Khoản quỹ bạn cần thanh toán (${myUnpaidDues.length})</h3>
              <button class="btn btn-primary btn-xs" id="mp-go-qr-pay">Xem QR chuyển khoản →</button>
            </div>
            <div class="list-stack">
              ${myUnpaidDues
                .map(
                  (d) => `
                  <div class="list-row" style="background:#ffffff;border-color:#fed7aa">
                    <div>
                      <div class="fw-700">${esc(d.collection_title)}</div>
                      <div class="text-xs text-muted">${d.due_date ? `Hạn đóng: ${esc(formatDateShort(d.due_date))}` : 'Đang mở thu'}</div>
                    </div>
                    <strong style="color:#c2410c">${formatMoney(d.amount)}</strong>
                  </div>
                `
                )
                .join('')}
            </div>
          </div>
        `
        : ''
    }

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🎨 Thông tin & Avatar đại diện</h3>
          ${
            canSelfEdit
              ? '<span class="badge badge-open">Được tự chỉnh sửa</span>'
              : '<span class="badge badge-closed">Do Admin quản lý</span>'
          }
        </div>
        ${
          !canSelfEdit
            ? `
              <div class="callout callout-info text-xs mb-12">
                Thông tin thành viên được Admin khai báo tập trung. Bạn có thể gửi <strong>Yêu cầu chỉnh sửa</strong> để Admin duyệt hoặc mở quyền tự chỉnh sửa cho bạn.
              </div>
              <div class="bank-info-list mb-12">
                <div class="bank-row"><div><div class="bank-row-label">Họ và tên thật</div><div class="bank-row-val">${esc(me.full_name)}</div></div></div>
                <div class="bank-row"><div><div class="bank-row-label">Nickname</div><div class="bank-row-val">${esc(me.nickname || 'Chưa đặt')}</div></div></div>
                <div class="bank-row"><div><div class="bank-row-label">Năm sinh</div><div class="bank-row-val">${esc(me.birth_year ?? 'Chưa cập nhật')}</div></div></div>
                <div class="bank-row"><div><div class="bank-row-label">Đơn vị công tác</div><div class="bank-row-val">${esc(me.department || 'Bộ phận Giải pháp Bảo hiểm')}</div></div></div>
              </div>
              <button type="button" class="btn btn-primary btn-block" id="btn-request-profile-edit">📩 Gửi yêu cầu chỉnh sửa thông tin</button>
              ${
                myEditRequests.length > 0
                  ? `
                    <div class="mt-12">
                      <div class="text-xs fw-700 text-muted mb-12">Yêu cầu chỉnh sửa gần đây</div>
                      <div class="list-stack">
                        ${myEditRequests
                          .slice(0, 3)
                          .map(
                            (r) => `
                            <div class="list-row" style="padding:8px 10px">
                              <div class="text-xs">
                                <strong>${esc(r.proposed_nickname || r.proposed_full_name)}</strong>
                                ${r.proposed_birth_year ? ` • NS ${esc(r.proposed_birth_year)}` : ''}
                                ${r.review_note ? ` • ${esc(r.review_note)}` : ''}
                              </div>
                              <span class="badge ${r.status === 'approved' ? 'badge-confirmed' : r.status === 'rejected' ? 'badge-rejected' : 'badge-pending'}">
                                ${r.status === 'approved' ? 'Đã duyệt' : r.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
                              </span>
                            </div>
                          `
                          )
                          .join('')}
                      </div>
                    </div>
                  `
                  : ''
              }
            `
            : `
              <form id="form-my-profile" class="form-grid">
                <div class="form-grid form-grid-2">
                  <div class="field">
                    <label>Họ và tên thật *</label>
                    <input id="mp-fullname" class="input" value="${esc(me.full_name)}" required maxlength="100" />
                  </div>
                  <div class="field">
                    <label>Nickname (hiển thị trên sân)</label>
                    <input id="mp-nickname" class="input" value="${esc(me.nickname || '')}" placeholder="VD: Quân, Hà, Nam..." maxlength="60" />
                  </div>
                </div>
                <div class="form-grid form-grid-2">
                  <div class="field">
                    <label>Giới tính</label>
                    <select id="mp-gender" class="select">
                      <option value="male" ${(me.gender || 'male') === 'male' ? 'selected' : ''}>♂ Nam</option>
                      <option value="female" ${me.gender === 'female' ? 'selected' : ''}>♀ Nữ</option>
                      <option value="other" ${me.gender === 'other' ? 'selected' : ''}>Khác</option>
                    </select>
                  </div>
                  <div class="field">
                    <label>Năm sinh</label>
                    <input id="mp-birth-year" type="number" min="1940" max="2020" class="input" value="${esc(me.birth_year ?? '')}" placeholder="VD: 1995" />
                  </div>
                </div>
                <div class="field">
                  <label>Đơn vị công tác</label>
                  <input id="mp-dept" class="input" value="${esc(me.department || 'Bộ phận Giải pháp Bảo hiểm')}" maxlength="120" />
                </div>
                <div class="form-grid form-grid-2">
                  <div class="field">
                    <label>Số điện thoại</label>
                    <input id="mp-phone" class="input" value="${esc(me.phone || '')}" maxlength="30" />
                  </div>
                  <div class="field">
                    <label>Email công việc</label>
                    <input id="mp-email" type="email" class="input" value="${esc(me.email || '')}" maxlength="120" />
                  </div>
                </div>
                <div class="field">
                  <label>Chọn Avatar phong cách Game / Quiz</label>
                  <div class="avatar-picker-grid" id="avatar-picker">
                    ${AVATARS.map(
                      (a) => `
                        <button type="button" class="avatar-choice ${a.id === selectedAvatar ? 'selected' : ''}" data-avatar-id="${a.id}">
                          ${renderAvatar(a.id, 'avatar-sm')}
                          <span>${esc(a.label)}</span>
                        </button>
                      `
                    ).join('')}
                  </div>
                </div>
                <button type="submit" class="btn btn-primary">Lưu thông tin hồ sơ</button>
              </form>
            `
        }
      </div>

      <div class="card">
        <h3 class="card-title mb-12">🔐 Mã PIN đăng nhập & Bảo mật</h3>
        <div class="callout callout-info text-xs mb-12">
          Tài khoản dùng <strong>Email / Hồ sơ + Mã PIN</strong> xác thực trực tiếp qua <strong>Supabase Auth</strong> (không bị giới hạn gửi email). Mã PIN được băm an toàn bằng bcrypt.
        </div>
        <form id="form-my-pin" class="form-grid mb-12">
          ${
            me.pin_enabled
              ? `<div class="field">
                   <label for="mp-cur-pin">Mã PIN hiện tại *</label>
                   <input id="mp-cur-pin" type="password" inputmode="numeric" maxlength="6" class="input pin-input" placeholder="••••" required />
                 </div>`
              : ''
          }
          <div class="form-grid form-grid-2">
            <div class="field">
              <label for="mp-new-pin">Mã PIN mới (4–6 chữ số) *</label>
              <input id="mp-new-pin" type="password" inputmode="numeric" maxlength="6" class="input pin-input" placeholder="••••" required />
            </div>
            <div class="field">
              <label for="mp-confirm-pin">Nhập lại PIN mới *</label>
              <input id="mp-confirm-pin" type="password" inputmode="numeric" maxlength="6" class="input pin-input" placeholder="••••" required />
            </div>
          </div>
          <button type="submit" class="btn btn-court btn-block">${me.pin_enabled ? 'Đổi mã PIN đăng nhập' : 'Thiết lập mã PIN đăng nhập'}</button>
        </form>
        <button type="button" class="btn btn-danger btn-block" id="btn-logout-security">Đăng xuất khỏi phiên hiện tại</button>
      </div>
    </div>

    <div class="grid-2 mt-16">
      <div class="card">
        <h3 class="card-title mb-12">🏸 Lịch sử buổi chơi gần đây</h3>
        ${
          (me.recent_events || []).length === 0
            ? `<p class="text-sm text-muted">Bạn chưa đăng ký buổi chơi nào.</p>`
            : `<div class="list-stack">
                ${me.recent_events
                  .map(
                    (e) => `
                    <div class="list-row">
                      <div>
                        <div class="fw-700">${esc(e.title)}</div>
                        <div class="text-xs text-muted">${esc(formatDateShort(e.event_date))} • ${esc(e.start_time)} • ${esc(e.venue_name)}</div>
                      </div>
                      <span class="badge ${e.registration_status === 'registered' ? 'badge-confirmed' : 'badge-cancelled'}">
                        ${e.registration_status === 'registered' ? 'Đã đăng ký' : 'Đã hủy'}
                      </span>
                    </div>
                  `
                  )
                  .join('')}
              </div>`
        }
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">💰 Giao dịch cá nhân gần đây</h3>
          <button class="btn btn-outline btn-xs" id="btn-go-submit-tx">+ Nộp quỹ / Ghi chi</button>
        </div>
        ${
          (me.recent_transactions || []).length === 0
            ? `<p class="text-sm text-muted">Chưa có giao dịch cá nhân nào.</p>`
            : `<div class="list-stack">
                ${me.recent_transactions
                  .map(
                    (t) => `
                    <div class="list-row">
                      <div>
                        <div class="fw-700">${esc(t.description)}</div>
                        <div class="text-xs text-muted">${esc(formatDateShort(t.transaction_date))} • ${esc(renderTxTypeLabel(t.type))}</div>
                      </div>
                      <div style="text-align:right">
                        <div class="fw-700">${formatMoney(t.amount)}</div>
                        ${renderTxStatusBadge(t.status)}
                      </div>
                    </div>
                  `
                  )
                  .join('')}
              </div>`
        }
      </div>
    </div>
  `;

  document.getElementById('btn-go-submit-tx')?.addEventListener('click', () => navigate('#/finance'));
  document.getElementById('mp-go-qr-pay')?.addEventListener('click', () => navigate('#/finance'));
  document.getElementById('btn-request-profile-edit')?.addEventListener('click', () => {
    openProfileEditRequestModal(me, async () => {
      await refreshBootstrap();
      renderMyProfileView(container, ctx);
    });
  });
  const doLogout = async () => {
    if (signOutAll) {
      await signOutAll({ redirectToLogin: true, message: 'Đã đăng xuất khỏi hệ thống.' });
      return;
    }
    await api.post('/auth/logout', {}).catch(() => {});
    api.setToken('');
    await refreshBootstrap();
    showToast('Đã đăng xuất khỏi hệ thống.', 'info');
    navigate('#/login');
  };
  document.getElementById('btn-logout-me')?.addEventListener('click', doLogout);
  document.getElementById('btn-logout-security')?.addEventListener('click', doLogout);

  container.querySelectorAll('[data-avatar-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedAvatar = btn.dataset.avatarId;
      container.querySelectorAll('[data-avatar-id]').forEach((b) => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
  });

  document.getElementById('form-my-profile')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const birthYearRaw = document.getElementById('mp-birth-year').value.trim();
      const res = await api.put('/me/profile', {
        full_name: document.getElementById('mp-fullname').value.trim(),
        nickname: document.getElementById('mp-nickname').value.trim(),
        gender: document.getElementById('mp-gender').value,
        birth_year: birthYearRaw ? Number(birthYearRaw) : null,
        department: document.getElementById('mp-dept').value.trim(),
        phone: document.getElementById('mp-phone').value.trim(),
        email: document.getElementById('mp-email').value.trim(),
        avatar_id: selectedAvatar,
      });
      showToast(res.message || 'Đã cập nhật hồ sơ!', 'success');
      await refreshBootstrap();
      renderMyProfileView(container, ctx);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('form-my-pin')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPin = document.getElementById('mp-cur-pin')?.value.trim() || '';
    const newPin = document.getElementById('mp-new-pin')?.value.trim() || '';
    const confirmPin = document.getElementById('mp-confirm-pin')?.value.trim() || '';
    if (!/^\d{4,6}$/.test(newPin)) {
      showToast('Mã PIN mới phải gồm 4 đến 6 chữ số.', 'error');
      return;
    }
    if (newPin !== confirmPin) {
      showToast('Mã PIN nhập lại không khớp.', 'error');
      return;
    }
    try {
      const res = await api.put('/me/pin', { current_pin: currentPin, new_pin: newPin });
      showToast(res.message || 'Đã cập nhật mã PIN!', 'success');
      await refreshBootstrap();
      renderMyProfileView(container, ctx);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
