import { api } from '../api.js';
import { renderAvatar } from '../avatars.js';
import {
  ICONS,
  renderEmptyCourtState,
  renderPickleballLoader,
  triggerJoinCelebration,
} from '../illustrations.js';
import { openTwoStepJoinModal } from '../join_flow.js';
import {
  buildInviteUrl,
  copyToClipboard,
  esc,
  formatDateTimeVi,
  formatDateVi,
  getPlayerNickname,
  openModal,
  openPlayerPreviewModal,
  renderAvatarWithGender,
  renderEventStatusBadge,
  renderGenderPill,
  renderLabels,
  renderLineupHighlight,
  shareInviteLink,
  showToast,
} from '../utils.js';

export async function renderEventDetailView(container, ctx, eventId) {
  const { state, navigate, refreshBootstrap } = ctx;
  container.innerHTML = renderPickleballLoader('Đang tải chi tiết buổi chơi...');

  let event;
  let profiles = [];
  try {
    const [evRes, profRes] = await Promise.all([
      api.get(`/events/${eventId}`),
      api.get('/profiles'),
    ]);
    event = evRes.event;
    profiles = profRes.profiles || [];
  } catch (err) {
    container.innerHTML = `
      <div class="callout callout-warn">${esc(err.message)}</div>
      <div class="mt-12"><button class="btn btn-outline" id="back-home-err">${ICONS.arrowLeft} Về trang chủ</button></div>
    `;
    document.getElementById('back-home-err')?.addEventListener('click', () => navigate('#/'));
    return;
  }

  const me = state.me;
  const isAdmin = me?.role === 'admin';
  const labels = state.labels || [];
  let selectedLabelFilter = state.eventDetailLabelFilter || 'all';

  const filteredParticipants =
    selectedLabelFilter === 'all'
      ? event.participants
      : event.participants.filter((p) =>
          (p.labels || []).some((l) => String(l.id) === String(selectedLabelFilter))
        );

  container.innerHTML = `
    <div class="btn-row mb-12" style="justify-content:space-between">
      <button class="btn btn-outline btn-sm" id="btn-back-home">${ICONS.arrowLeft} Danh sách sự kiện</button>
      <div class="btn-row">
        ${isAdmin ? `<button class="btn btn-sky btn-sm" id="btn-share-invite">${ICONS.share} Lấy link gửi group</button>` : ''}
        ${isAdmin ? `<button class="btn btn-outline btn-sm" id="btn-edit-event">${ICONS.edit} Chỉnh sửa buổi</button>` : ''}
      </div>
    </div>

    <div class="card">
      <div class="event-date-row">
        <span class="event-date-pill">${ICONS.calendar} ${esc(formatDateVi(event.event_date))} • ${esc(event.start_time)} – ${esc(event.end_time)}</span>
        ${renderEventStatusBadge(event)}
      </div>
      <h1 style="margin:10px 0 12px;font-size:22px;font-weight:800;line-height:1.25">${esc(event.title)}</h1>

      ${renderLineupHighlight(event)}

      <div class="minimal-info-strip mt-12">
        <div class="meta-line">${ICONS.pin} <span><strong>Địa điểm:</strong> ${esc(event.venue.name)}</span></div>
        ${event.venue.address ? `<div class="text-sm text-muted" style="padding-left:25px">${esc(event.venue.address)}</div>` : ''}
        ${event.venue.directions ? `<div class="meta-line text-sm">${ICONS.compass} <span>${esc(event.venue.directions)}</span></div>` : ''}
        ${event.venue.note ? `<div class="text-xs text-muted" style="padding-left:25px">${esc(event.venue.note)}</div>` : ''}
        ${
          event.venue.map_url
            ? `<div style="padding-left:25px;margin-top:2px"><a class="btn btn-sky btn-xs" href="${esc(event.venue.map_url)}" target="_blank" rel="noopener noreferrer">${ICONS.map} Mở bản đồ chỉ đường</a></div>`
            : ''
        }
      </div>

      ${event.admin_note ? `<div class="admin-note-box mt-12">${ICONS.note} <span><strong>Ghi chú của Admin:</strong> ${esc(event.admin_note)}</span></div>` : ''}

      ${
        event.status === 'open'
          ? `
            <div class="mt-16">
              ${
                me && event.is_registered
                  ? `<div class="callout callout-success mb-12 just-joined-pop" style="justify-content:space-between;align-items:center;flex-wrap:wrap">
                       <span>✅ Bạn (<strong>${esc(me.full_name)}</strong>) đã đăng ký vào sân buổi chơi này.</span>
                       <button class="btn btn-danger btn-sm" id="btn-cancel-mine">Hủy đăng ký của tôi</button>
                     </div>`
                  : ''
              }

              <div class="reg-panel">
                <div class="btn-row" style="justify-content:space-between;align-items:center;margin-bottom:10px">
                  <div>
                    <div class="fw-700" style="font-size:15px">Đăng ký tham gia buổi đánh</div>
                    <div class="text-xs text-muted">Bước 1: Chọn từ danh sách hoặc tạo định danh mới → Bước 2: Nhập Nickname & Giới tính</div>
                  </div>
                </div>
                <div class="btn-row">
                  ${
                    me && !event.is_registered
                      ? `<button class="btn btn-court" style="flex:1" id="btn-register-me" ${event.is_full ? 'disabled' : ''}>
                           ${ICONS.paddle} ${event.is_full ? 'Sự kiện đã đủ chỗ' : `Vào sân ngay (${esc(me.nickname || me.full_name)})`}
                         </button>
                         <button class="btn btn-primary" id="btn-open-two-step" ${event.is_full ? 'disabled' : ''}>
                           ${ICONS.users} Chọn người khác / Người mới
                         </button>`
                      : `<button class="btn btn-court btn-block" id="btn-open-two-step" ${event.is_full ? 'disabled' : ''}>
                           ${ICONS.paddle} ${event.is_full ? 'Sự kiện đã đủ chỗ' : me ? 'Đăng ký hộ đồng đội / Tạo định danh mới' : 'Tham gia ngay (Chọn tên hoặc tạo định danh mới)'}
                         </button>`
                  }
                </div>
              </div>
            </div>
          `
          : `<div class="callout callout-warn mt-12">Sự kiện này hiện đang ở trạng thái <strong>${
              event.status === 'cancelled' ? 'Đã hủy' : 'Đã kết thúc'
            }</strong> và không nhận đăng ký mới.</div>`
      }
    </div>

    <div class="card mt-16">
      <div class="card-header">
        <h3 class="card-title">${ICONS.users} Thành viên tham gia (${event.participants.length})</h3>
        <div class="tabs" style="margin:0;padding:0">
          <button class="tab-btn ${selectedLabelFilter === 'all' ? 'active' : ''}" data-label-filter="all">Tất cả</button>
          ${labels
            .map(
              (l) =>
                `<button class="tab-btn ${String(selectedLabelFilter) === String(l.id) ? 'active' : ''}" data-label-filter="${l.id}">${esc(l.name)}</button>`
            )
            .join('')}
        </div>
      </div>

      ${
        filteredParticipants.length === 0
          ? renderEmptyCourtState({
              title: 'Chưa có thành viên nào trong bộ lọc này',
              subtitle: 'Chọn "Tất cả" hoặc bấm Tham gia ngay để mở hàng danh sách nhé!',
            })
          : `<div class="list-stack">
              ${filteredParticipants
                .map(
                  (p, idx) => `
                  <div class="list-row">
                    <div class="list-row-left" data-preview-player="${p.registration_id}" role="button" tabindex="0" style="cursor:pointer" title="Bấm xem họ tên thật, đơn vị & năm sinh">
                      <span class="text-xs text-muted fw-700" style="width:20px">${idx + 1}.</span>
                      ${renderAvatarWithGender(renderAvatar, p.avatar_id, p.gender, 'avatar-sm')}
                      <div style="min-width:0">
                        <div class="fw-700">${esc(getPlayerNickname(p))} ${renderGenderPill(p.gender)} ${p.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : ''}</div>
                        ${renderLabels(p.labels, true)}
                        ${p.note ? `<div class="text-xs text-muted mt-8">💬 ${esc(p.note)}</div>` : ''}
                      </div>
                    </div>
                    <div class="btn-row">
                      <span class="text-xs text-muted">${esc(formatDateTimeVi(p.created_at))}</span>
                      ${
                        isAdmin || (me && me.id === p.member_id)
                          ? `<button class="btn btn-danger btn-xs" data-remove-reg="${p.registration_id}">Hủy</button>`
                          : ''
                      }
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>`
      }
    </div>

    <div class="card mt-16">
      <div class="card-header">
        <h3 class="card-title">${ICONS.sparkle} Khách mời / Người mới (${event.guests.length})</h3>
        ${isAdmin ? `<button class="btn btn-outline btn-xs" id="btn-go-guest-logs">Xem nhật ký khách mời</button>` : ''}
      </div>
      ${
        event.guests.length === 0
          ? `<p class="text-sm text-muted">Chưa có khách mời nào đăng ký buổi này.</p>`
          : `<div class="list-stack">
              ${event.guests
                .map(
                  (g, idx) => `
                  <div class="list-row">
                    <div class="list-row-left" data-preview-player="${g.registration_id}" role="button" tabindex="0" style="cursor:pointer" title="Bấm xem thông tin cơ bản">
                      <span class="text-xs text-muted fw-700" style="width:20px">${idx + 1}.</span>
                      ${renderAvatarWithGender(renderAvatar, g.avatar_id || 'pickle-smile', g.gender, 'avatar-sm')}
                      <div>
                        <div class="fw-700">${esc(getPlayerNickname(g))} ${renderGenderPill(g.gender)} <span class="badge badge-guest">Khách mời</span></div>
                        ${g.note ? `<div class="text-xs text-muted">💬 ${esc(g.note)}</div>` : ''}
                      </div>
                    </div>
                    <div class="btn-row">
                      <span class="text-xs text-muted">${esc(formatDateTimeVi(g.created_at))}</span>
                      ${isAdmin ? `<button class="btn btn-danger btn-xs" data-remove-reg="${g.registration_id}">Xóa</button>` : ''}
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>`
      }
    </div>
  `;

  document.getElementById('btn-back-home')?.addEventListener('click', () => navigate('#/'));
  document.getElementById('btn-go-guest-logs')?.addEventListener('click', () => navigate('#/admin?tab=guests'));

  const allEventPlayers = [...(event.participants || []), ...(event.guests || [])];
  container.querySelectorAll('[data-preview-player]').forEach((el) => {
    el.addEventListener('click', () => {
      const regId = Number(el.dataset.previewPlayer);
      const found = allEventPlayers.find((p) => p.registration_id === regId);
      if (found) openPlayerPreviewModal(found);
    });
  });

  container.querySelectorAll('[data-label-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.eventDetailLabelFilter = btn.dataset.labelFilter;
      renderEventDetailView(container, ctx, eventId);
    });
  });

  document.getElementById('btn-register-me')?.addEventListener('click', async () => {
    try {
      const res = await api.post(`/events/${eventId}/register`, { member_id: me.id });
      triggerJoinCelebration();
      showToast(res.message, 'success');
      await refreshBootstrap();
      renderEventDetailView(container, ctx, eventId);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-open-two-step')?.addEventListener('click', () => {
    openTwoStepJoinModal({
      ev: event,
      profiles,
      currentMe: me,
      async onSuccess() {
        await refreshBootstrap();
        await renderEventDetailView(container, ctx, eventId);
      },
    });
  });

  document.getElementById('btn-cancel-mine')?.addEventListener('click', async () => {
    try {
      await api.post(`/events/${eventId}/cancel`, { registration_id: event.my_registration_id });
      showToast('Đã hủy đăng ký của bạn.', 'info');
      await refreshBootstrap();
      renderEventDetailView(container, ctx, eventId);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelectorAll('[data-remove-reg]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const regId = Number(btn.dataset.removeReg);
      try {
        if (isAdmin) {
          await api.post(`/admin/events/${eventId}/remove-registration`, { registration_id: regId });
        } else {
          await api.post(`/events/${eventId}/cancel`, { registration_id: regId });
        }
        showToast('Đã hủy lượt đăng ký.', 'info');
        await refreshBootstrap();
        renderEventDetailView(container, ctx, eventId);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.getElementById('btn-share-invite')?.addEventListener('click', () => {
    openCreateInviteModal(event, navigate);
  });

  document.getElementById('btn-edit-event')?.addEventListener('click', () => {
    openEditEventModal(event, state.venues || [], () => renderEventDetailView(container, ctx, eventId));
  });
}

function openCreateInviteModal(event, navigate) {
  openModal({
    title: 'Chia sẻ link buổi chơi vào group chat',
    bodyHtml: `
      <form id="invite-create-form" class="form-grid">
        <div class="field">
          <label>Tiêu đề lời mời</label>
          <input class="input" id="inv-title" value="Mời tham gia: ${esc(event.title)}" required maxlength="160" />
        </div>
        <div class="field">
          <label>Thời hạn hiệu lực</label>
          <select class="select" id="inv-expiry">
            <option value="24">24 giờ</option>
            <option value="72">3 ngày</option>
            <option value="168" selected>7 ngày</option>
            <option value="720">30 ngày</option>
          </select>
        </div>
        <div class="callout callout-info text-xs">
          Người nhận mở link sẽ thấy giao diện tối giản (ai đã đi, mấy Nam/Nữ, sân & giờ) và bấm Tham gia ngay. Không cấp quyền Admin.
        </div>
        <button type="submit" class="btn btn-court btn-block">${ICONS.share} Tạo liên kết mời</button>
      </form>
      <div id="invite-result" class="mt-12" style="display:none"></div>
    `,
    onMount(bodyEl, close) {
      bodyEl.querySelector('#invite-create-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api.post('/admin/invites', {
            event_id: event.id,
            title: bodyEl.querySelector('#inv-title').value.trim(),
            expires_in_hours: Number(bodyEl.querySelector('#inv-expiry').value),
          });
          const url = buildInviteUrl(res.token);
          const resultEl = bodyEl.querySelector('#invite-result');
          resultEl.style.display = 'block';
          resultEl.innerHTML = `
            <div class="callout callout-success just-joined-pop" style="flex-direction:column">
              <strong>Đã tạo liên kết lời mời!</strong>
              <input class="input mt-8" readonly value="${esc(url)}" id="generated-invite-url" />
              <div class="btn-row mt-8" style="width:100%">
                <button type="button" class="btn btn-outline btn-sm" id="btn-copy-inv">Sao chép link</button>
                <button type="button" class="btn btn-court btn-sm" id="btn-webshare-inv">${ICONS.share} Chia sẻ chat</button>
                <button type="button" class="btn btn-sky btn-sm" id="btn-preview-inv">Xem thử</button>
              </div>
            </div>
          `;
          resultEl.querySelector('#btn-copy-inv')?.addEventListener('click', () =>
            copyToClipboard(url, 'Đã sao chép liên kết mời!')
          );
          resultEl.querySelector('#btn-webshare-inv')?.addEventListener('click', () =>
            shareInviteLink({
              title: event.title,
              text: `🏸 Mời bạn tham gia buổi chơi Pickleball (${formatDateVi(event.event_date)}):`,
              url,
            })
          );
          resultEl.querySelector('#btn-preview-inv')?.addEventListener('click', () => {
            close();
            navigate(`#/invite/${encodeURIComponent(res.token)}`);
          });
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}

function openEditEventModal(event, venues, onSaved) {
  openModal({
    title: 'Chỉnh sửa sự kiện riêng',
    bodyHtml: `
      <div class="callout callout-info text-xs mb-12">
        Thay đổi ở đây chỉ áp dụng cho riêng buổi chơi này và không làm thay đổi lịch cố định hàng tuần.
      </div>
      <form id="edit-event-form" class="form-grid">
        <div class="field">
          <label>Tên buổi chơi</label>
          <input class="input" id="ee-title" value="${esc(event.title)}" required />
        </div>
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>Ngày diễn ra</label>
            <input type="date" class="input" id="ee-date" value="${esc(event.event_date)}" required />
          </div>
          <div class="field">
            <label>Số lượng tối đa</label>
            <input type="number" class="input" id="ee-max" min="2" max="100" value="${event.max_players}" required />
          </div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>Giờ bắt đầu</label>
            <input type="time" class="input" id="ee-start" value="${esc(event.start_time)}" required />
          </div>
          <div class="field">
            <label>Giờ kết thúc</label>
            <input type="time" class="input" id="ee-end" value="${esc(event.end_time)}" required />
          </div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>Địa điểm</label>
            <select class="select" id="ee-venue">
              ${venues
                .map(
                  (v) => `<option value="${v.id}" ${v.id === event.venue.id ? 'selected' : ''}>${esc(v.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="field">
            <label>Trạng thái</label>
            <select class="select" id="ee-status">
              <option value="open" ${event.status === 'open' ? 'selected' : ''}>Đang mở đăng ký</option>
              <option value="closed" ${event.status === 'closed' ? 'selected' : ''}>Đã kết thúc / Khóa sổ</option>
              <option value="cancelled" ${event.status === 'cancelled' ? 'selected' : ''}>Hủy buổi chơi</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>Ghi chú của Admin</label>
          <textarea class="textarea" id="ee-note">${esc(event.admin_note || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-block">Lưu thay đổi</button>
      </form>
    `,
    onMount(bodyEl, close) {
      bodyEl.querySelector('#edit-event-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api.put(`/admin/events/${event.id}`, {
            title: bodyEl.querySelector('#ee-title').value.trim(),
            event_date: bodyEl.querySelector('#ee-date').value,
            start_time: bodyEl.querySelector('#ee-start').value,
            end_time: bodyEl.querySelector('#ee-end').value,
            venue_id: Number(bodyEl.querySelector('#ee-venue').value),
            max_players: Number(bodyEl.querySelector('#ee-max').value),
            status: bodyEl.querySelector('#ee-status').value,
            admin_note: bodyEl.querySelector('#ee-note').value.trim(),
          });
          showToast(res.message, 'success');
          close();
          await onSaved();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}
