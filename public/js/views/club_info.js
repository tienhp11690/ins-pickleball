import { api } from '../api.js';
import { AVATARS, renderAvatar } from '../avatars.js';
import { renderGameCourtBackdropSvg } from '../game_court.js';
import { ICONS, renderPickleballLoader } from '../illustrations.js';
import {
  dayOfWeekName,
  esc,
  formatDateTimeVi,
  genderIconSvg,
  getPlayerNickname,
  openModal,
  openPlayerPreviewModal,
  readImageFileAsBase64,
  renderAvatarWithGender,
  showToast,
} from '../utils.js';

export async function renderClubInfoView(container, ctx) {
  const { state, navigate, refreshBootstrap } = ctx;
  container.innerHTML = `<div class="club-poster-wrap">${renderPickleballLoader('Đang mở trang Câu lạc bộ...')}</div>`;

  let data;
  try {
    data = await api.get('/club');
  } catch (err) {
    container.innerHTML = `<div class="club-poster-wrap"><div class="callout callout-warn">${esc(err.message)}</div></div>`;
    return;
  }

  const club = data.club || {};
  const schedules = data.schedules || [];
  const venues = data.venues || [];
  const members = data.members || [];
  const labels = data.labels || [];
  const me = state.me;
  const isAdmin = me?.role === 'admin';
  const pendingEditCount = data.pending_edit_requests_count || 0;
  const myEditRequests = data.my_edit_requests || [];

  const hasLabel = (m, keyword) =>
    (m.labels || []).some((l) => String(l.name || '').toLowerCase().includes(keyword));

  // Categorize members like the concept poster:
  // 1) Đánh cố định (split Female & Male)
  // 2) Tham gia xé vé (Mixed — split Male & Female)
  const fixedMembers = members.filter((m) => hasLabel(m, 'cố định'));
  const fixedFemale = fixedMembers.filter((m) => m.gender === 'female');
  const fixedMale = fixedMembers.filter((m) => m.gender !== 'female');

  const dropInMembers = members.filter((m) => hasLabel(m, 'xé vé') || !hasLabel(m, 'cố định'));
  const dropInMale = dropInMembers.filter((m) => m.gender !== 'female');
  const dropInFemale = dropInMembers.filter((m) => m.gender === 'female');

  const coverSrc = club.cover_url ? api.getMediaUrl(club.cover_url) : null;
  const canSelfEdit = Boolean(me?.can_self_edit || isAdmin || club.allow_member_self_edit);

  container.innerHTML = `
    <div class="club-poster-wrap">
      <!-- 1. Facebook Group Style Cover + Info Card -->
      <section class="club-fb-header">
        <div class="club-fb-cover ${coverSrc ? 'has-photo' : ''}" id="club-cover-frame" ${coverSrc ? 'role="button" tabindex="0" title="Bấm để xem ảnh bìa kích thước đầy đủ"' : ''}>
          ${
            coverSrc
              ? `<img class="club-fb-cover-img" src="${esc(coverSrc)}" alt="Ảnh bìa ${esc(club.group_name)}" />`
              : `<div class="club-fb-cover-default">${renderGameCourtBackdropSvg()}</div>`
          }
          ${
            isAdmin
              ? `<button type="button" class="club-fb-edit-cover-btn" id="club-change-cover">📷 Đổi ảnh bìa</button>`
              : ''
          }
        </div>

        <div class="club-fb-body">
          <div class="club-fb-top">
            <div class="club-fb-identity">
              <h1 class="club-fb-title">${esc(club.group_name || 'CLB Pickleball Giải pháp Bảo hiểm')}</h1>
              <div class="club-fb-org">${esc(club.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank')}</div>
              ${
                club.welcome_message
                  ? `<p class="club-fb-tagline">${esc(club.welcome_message)}</p>`
                  : ''
              }
            </div>
            <div class="club-fb-actions">
              <button type="button" class="btn btn-outline btn-sm" id="club-back-current">
                ${ICONS.arrowLeft} Kèo tuần này
              </button>
              <button type="button" class="btn btn-court btn-sm" id="club-go-finance">
                ${ICONS.wallet} Quỹ CLB
              </button>
              ${
                isAdmin
                  ? `<button type="button" class="btn btn-outline btn-sm" id="club-edit-info">✏️ Sửa tên CLB</button>`
                  : ''
              }
            </div>
          </div>

          <div class="club-fb-meta">
            ${
              members.length > 0
                ? `<div class="club-fb-avatar-stack" aria-hidden="true">
                     ${members
                       .slice(0, 7)
                       .map((m) => `<span class="club-fb-stack-item">${renderAvatar(m.avatar_id, 'avatar-xs')}</span>`)
                       .join('')}
                     ${members.length > 7 ? `<span class="club-fb-stack-more">+${members.length - 7}</span>` : ''}
                   </div>`
                : ''
            }
            <div class="club-fb-stats">
              <span class="club-fb-stat-pill">👥 <strong>${members.length}</strong> thành viên</span>
              <span class="club-fb-stat-pill fixed">🏆 <strong>${fixedMembers.length}</strong> Đánh cố định</span>
              <span class="club-fb-stat-pill dropin">🎟️ <strong>${dropInMembers.length}</strong> Xé vé</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Admin or Member Profile Management Bar -->
      ${
        isAdmin
          ? `
            <div class="card" style="padding:13px 15px;border-color:var(--court-border);background:var(--bg-accent)">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                <div class="text-sm fw-700" style="color:var(--court-deeper)">🛡️ Quản trị thành viên CLB</div>
                <div class="btn-row">
                  <button type="button" class="btn btn-court btn-xs" id="club-adm-add-member">+ Khai báo thành viên</button>
                  <button type="button" class="btn ${pendingEditCount > 0 ? 'btn-primary' : 'btn-outline'} btn-xs" id="club-adm-edit-reqs">
                    📩 Yêu cầu sửa thông tin ${pendingEditCount > 0 ? `(${pendingEditCount})` : ''}
                  </button>
                  <button type="button" class="btn btn-outline btn-xs" id="club-adm-members">Quản lý chi tiết</button>
                </div>
              </div>
            </div>
          `
          : me
          ? `
            <div class="card" style="padding:13px 15px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
                <div class="text-xs text-muted">
                  ${
                    canSelfEdit
                      ? '✅ Admin đã mở quyền cho bạn tự cập nhật thông tin cá nhân.'
                      : 'ℹ️ Thông tin thành viên do Admin khai báo. Nếu cần cập nhật, hãy gửi yêu cầu riêng tới Admin.'
                  }
                </div>
                <button type="button" class="btn ${canSelfEdit ? 'btn-court' : 'btn-primary'} btn-xs" id="club-member-edit-action">
                  ${canSelfEdit ? '✏️ Cập nhật hồ sơ của tôi' : '📩 Yêu cầu sửa thông tin của tôi'}
                </button>
              </div>
              ${
                myEditRequests.length > 0
                  ? `<div class="mt-8 text-xs text-muted">
                       Yêu cầu gần nhất:
                       ${
                         myEditRequests[0].status === 'pending'
                           ? '<span class="badge badge-pending">Đang chờ Admin duyệt</span>'
                           : myEditRequests[0].status === 'approved'
                           ? '<span class="badge badge-confirmed">Đã được Admin duyệt</span>'
                           : `<span class="badge badge-rejected">Từ chối</span> ${esc(myEditRequests[0].review_note || '')}`
                       }
                     </div>`
                  : ''
              }
            </div>
          `
          : ''
      }

      <!-- 2. Thời gian & Địa điểm tập luyện -->
      <section>
        <div class="section-header" style="margin:4px 0 10px">
          <h2>📅 Thời gian & Địa điểm tập luyện</h2>
        </div>
        <div class="club-practice-grid">
          ${
            schedules.length > 0
              ? schedules
                  .map(
                    (s) => `
                    <div class="practice-card">
                      <span class="practice-time-badge">
                        ${ICONS.clock} ${esc(s.start_time)} – ${esc(s.end_time)} • ${esc(dayOfWeekName(s.day_of_week))} hàng tuần
                      </span>
                      <div class="fw-700" style="font-size:16px">${esc(s.venue_name)}</div>
                      ${s.venue_address ? `<div class="text-sm text-muted">${ICONS.pin} ${esc(s.venue_address)}</div>` : ''}
                      ${s.venue_directions ? `<div class="text-xs text-muted">🧭 ${esc(s.venue_directions)}</div>` : ''}
                      ${s.note ? `<div class="text-xs text-muted">📝 ${esc(s.note)}</div>` : ''}
                      <div class="btn-row mt-8" style="justify-content:space-between">
                        <span class="badge badge-open">Tối đa ${s.max_players} người/buổi</span>
                        ${
                          s.venue_map_url
                            ? `<a class="btn btn-sky btn-xs" href="${esc(s.venue_map_url)}" target="_blank" rel="noopener noreferrer">${ICONS.map} Chỉ đường</a>`
                            : ''
                        }
                      </div>
                    </div>
                  `
                  )
                  .join('')
              : venues
                  .map(
                    (v) => `
                    <div class="practice-card">
                      <div class="fw-700" style="font-size:16px">${esc(v.name)}</div>
                      ${v.address ? `<div class="text-sm text-muted">${ICONS.pin} ${esc(v.address)}</div>` : ''}
                      ${v.map_url ? `<a class="btn btn-sky btn-xs" href="${esc(v.map_url)}" target="_blank" rel="noopener noreferrer">${ICONS.map} Chỉ đường</a>` : ''}
                    </div>
                  `
                  )
                  .join('')
          }
        </div>
      </section>

      <!-- 3. THÀNH VIÊN ĐÁNH CỐ ĐỊNH (Đội Tuyển Thủ Nữ & Đội Tuyển Thủ Nam — concept poster!) -->
      <section>
        <div class="section-header" style="margin:4px 0 10px">
          <h2>🏆 Thành viên Đánh cố định (${fixedMembers.length})</h2>
          <span class="text-xs text-muted">Bấm vào nhân vật để xem thông tin cơ bản</span>
        </div>

        <div class="poster-fixed-grid">
          <div class="poster-team-box team-female">
            <span class="poster-team-ribbon">👑 ĐỘI TUYỂN THỦ NỮ (${fixedFemale.length})</span>
            ${
              fixedFemale.length === 0
                ? `<p class="text-sm text-muted">Chưa có thành viên nữ cố định.</p>`
                : `<div class="poster-char-grid">
                    ${fixedFemale
                      .map(
                        (m) => `
                        <button type="button" class="poster-char-card" data-club-member="${m.id}" title="Xem thông tin ${esc(m.full_name)}">
                          ${renderAvatarWithGender(renderAvatar, m.avatar_id, m.gender, 'avatar-md')}
                          <span class="poster-nameplate">${esc(getPlayerNickname(m))}</span>
                        </button>
                      `
                      )
                      .join('')}
                  </div>`
            }
          </div>

          <div class="poster-team-box team-male">
            <span class="poster-team-ribbon">⚡ ĐỘI TUYỂN THỦ NAM (${fixedMale.length})</span>
            ${
              fixedMale.length === 0
                ? `<p class="text-sm text-muted">Chưa có thành viên nam cố định.</p>`
                : `<div class="poster-char-grid">
                    ${fixedMale
                      .map(
                        (m) => `
                        <button type="button" class="poster-char-card" data-club-member="${m.id}" title="Xem thông tin ${esc(m.full_name)}">
                          ${renderAvatarWithGender(renderAvatar, m.avatar_id, m.gender, 'avatar-md')}
                          <span class="poster-nameplate">${esc(getPlayerNickname(m))}</span>
                        </button>
                      `
                      )
                      .join('')}
                  </div>`
            }
          </div>
        </div>
      </section>

      <!-- 4. THÀNH VIÊN XÉ VÉ (MIXED — ticket poster style!) -->
      <section class="poster-mixed-ticket">
        <div class="poster-mixed-head">
          <span class="poster-mixed-banner">🎟️ ĐỘI HÌNH XÉ VÉ (MIXED) • ${dropInMembers.length}</span>
        </div>

        <div class="squad-grid">
          <div class="squad-card squad-male">
            <div class="squad-head">
              <span class="squad-title">${genderIconSvg('male')} NAM</span>
              <span class="squad-count">${dropInMale.length}</span>
            </div>
            ${
              dropInMale.length === 0
                ? `<div class="squad-empty">Chưa có thành viên nam xé vé</div>`
                : `<ol class="squad-list">
                    ${dropInMale
                      .map(
                        (m, idx) => `
                        <li class="squad-row" data-club-member="${m.id}" role="button" tabindex="0" style="cursor:pointer">
                          <span class="squad-num">${idx + 1}</span>
                          ${renderAvatar(m.avatar_id, 'avatar-xs')}
                          <span class="squad-name">${esc(getPlayerNickname(m))}</span>
                        </li>
                      `
                      )
                      .join('')}
                  </ol>`
            }
          </div>

          <div class="squad-card squad-female">
            <div class="squad-head">
              <span class="squad-title">${genderIconSvg('female')} NỮ</span>
              <span class="squad-count">${dropInFemale.length}</span>
            </div>
            ${
              dropInFemale.length === 0
                ? `<div class="squad-empty">Chưa có thành viên nữ xé vé</div>`
                : `<ol class="squad-list">
                    ${dropInFemale
                      .map(
                        (m, idx) => `
                        <li class="squad-row" data-club-member="${m.id}" role="button" tabindex="0" style="cursor:pointer">
                          <span class="squad-num">${idx + 1}</span>
                          ${renderAvatar(m.avatar_id, 'avatar-xs')}
                          <span class="squad-name">${esc(getPlayerNickname(m))}</span>
                        </li>
                      `
                      )
                      .join('')}
                  </ol>`
            }
          </div>
        </div>
      </section>
    </div>
  `;

  document.getElementById('club-back-current')?.addEventListener('click', () => navigate('#/'));
  document.getElementById('club-go-finance')?.addEventListener('click', () => navigate('#/finance'));
  document.getElementById('club-adm-members')?.addEventListener('click', () => navigate('#/admin?tab=members'));
  document.getElementById('club-adm-edit-reqs')?.addEventListener('click', () => navigate('#/admin?tab=members'));

  // Admin: Quick edit Club Name, Organization & Tagline
  document.getElementById('club-edit-info')?.addEventListener('click', () => {
    openModal({
      title: 'Chỉnh sửa tên & thông tin Câu lạc bộ',
      bodyHtml: `
        <form id="club-edit-info-form" class="form-grid">
          <div class="field">
            <label for="cei-group">Tên câu lạc bộ *</label>
            <input class="input" id="cei-group" value="${esc(club.group_name || '')}" maxlength="120" required />
          </div>
          <div class="field">
            <label for="cei-org">Đơn vị / Bộ phận</label>
            <input class="input" id="cei-org" value="${esc(club.organization_name || '')}" maxlength="160" />
          </div>
          <div class="field">
            <label for="cei-welcome">Lời chào / Khẩu hiệu CLB</label>
            <input class="input" id="cei-welcome" value="${esc(club.welcome_message || '')}" maxlength="240" />
          </div>
          <div class="btn-row" style="justify-content:flex-end">
            <button type="button" class="btn btn-outline btn-sm" id="cei-cancel">Hủy</button>
            <button type="submit" class="btn btn-court btn-sm" id="cei-save">Lưu thông tin CLB</button>
          </div>
        </form>
      `,
      onMount(el, close) {
        el.querySelector('#cei-cancel')?.addEventListener('click', close);
        el.querySelector('#club-edit-info-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const saveBtn = el.querySelector('#cei-save');
          const groupNameVal = el.querySelector('#cei-group').value.trim();
          if (!groupNameVal) {
            showToast('Tên câu lạc bộ không được để trống.', 'error');
            return;
          }
          saveBtn.disabled = true;
          saveBtn.textContent = 'Đang lưu...';
          try {
            const r = await api.put('/admin/settings', {
              group_name: groupNameVal,
              organization_name: el.querySelector('#cei-org').value.trim(),
              welcome_message: el.querySelector('#cei-welcome').value.trim(),
            });
            showToast(r.message || 'Đã cập nhật tên câu lạc bộ!', 'success');
            close();
            await refreshBootstrap();
            await renderClubInfoView(container, ctx);
          } catch (err) {
            showToast(err.message, 'error');
            saveBtn.disabled = false;
            saveBtn.textContent = 'Lưu thông tin CLB';
          }
        });
      },
    });
  });

  // Clicking any member opens basic info preview (Nickname, Họ tên thật, Đơn vị, Năm sinh)
  container.querySelectorAll('[data-club-member]').forEach((el) => {
    el.addEventListener('click', () => {
      const m = members.find((x) => x.id === Number(el.dataset.clubMember));
      if (m) openPlayerPreviewModal(m);
    });
  });

  // Clicking custom cover image opens full-size lightbox preview
  if (coverSrc) {
    document.getElementById('club-cover-frame')?.addEventListener('click', (e) => {
      if (e.target.closest('#club-change-cover')) return;
      openModal({
        title: `Ảnh bìa • ${club.group_name || 'CLB Pickleball'}`,
        bodyHtml: `<img src="${esc(coverSrc)}" alt="Ảnh bìa câu lạc bộ" style="width:100%;max-height:74vh;object-fit:contain;border-radius:12px;display:block;background:#0f172a" />`,
      });
    });
  }

  // Admin: Upload Club Cover Image with Live Preview
  document.getElementById('club-change-cover')?.addEventListener('click', (e) => {
    e.stopPropagation();
    let payload = null;
    openModal({
      title: 'Cập nhật ảnh bìa Câu lạc bộ',
      bodyHtml: `
        <div style="display:flex;flex-direction:column;gap:12px">
          <div id="cover-preview-box" style="border-radius:16px;overflow:hidden;border:1.5px solid var(--border);min-height:150px;display:grid;place-items:center;background:var(--bg)">
            ${coverSrc ? `<img src="${esc(coverSrc)}" style="width:100%;max-height:220px;object-fit:cover;display:block" alt="Ảnh bìa hiện tại" />` : `<span class="text-xs text-muted">Đang dùng ảnh bìa sân Pickleball minh họa mặc định</span>`}
          </div>
          <div class="field">
            <label for="club-cover-file">Chọn ảnh bìa mới (PNG, JPG, WEBP — tối đa 5MB)</label>
            <input type="file" id="club-cover-file" accept="image/png,image/jpeg,image/webp" class="input" />
            <span class="field-hint">Nên dùng ảnh ngang (tỷ lệ 16:9 hoặc 2:1) chụp tập thể CLB hoặc poster nhóm.</span>
          </div>
          <button type="button" class="btn btn-court btn-block" id="btn-save-club-cover" disabled>Lưu ảnh bìa CLB</button>
        </div>
      `,
      onMount(bodyEl, close) {
        const fileEl = bodyEl.querySelector('#club-cover-file');
        const previewEl = bodyEl.querySelector('#cover-preview-box');
        const saveBtn = bodyEl.querySelector('#btn-save-club-cover');

        fileEl?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            payload = await readImageFileAsBase64(f);
            previewEl.innerHTML = `<img src="${payload.base64}" style="width:100%;max-height:220px;object-fit:cover;display:block" alt="Xem trước ảnh bìa" />`;
            saveBtn.disabled = false;
          } catch (err) {
            payload = null;
            fileEl.value = '';
            showToast(err.message, 'error');
          }
        });

        saveBtn?.addEventListener('click', async () => {
          if (!payload) return;
          saveBtn.disabled = true;
          try {
            const res = await api.post('/admin/settings/cover', {
              image_base64: payload.base64,
              file_name: payload.name,
            });
            showToast(res.message, 'success');
            close();
            await refreshBootstrap();
            renderClubInfoView(container, ctx);
          } catch (err) {
            showToast(err.message, 'error');
            saveBtn.disabled = false;
          }
        });
      },
    });
  });

  // Admin: Quick Add Member directly from Club View
  document.getElementById('club-adm-add-member')?.addEventListener('click', () => {
    openModal({
      title: 'Khai báo thành viên CLB mới',
      bodyHtml: `
        <form id="club-quick-add-member" class="form-grid">
          <div class="form-grid form-grid-2">
            <div class="field"><label>Họ và tên thật *</label><input class="input" id="cm-name" required /></div>
            <div class="field"><label>Nickname hiển thị</label><input class="input" id="cm-nick" placeholder="VD: Hiền Hà, Tiến..." /></div>
          </div>
          <div class="form-grid form-grid-2">
            <div class="field">
              <label>Giới tính</label>
              <select class="select" id="cm-gender">
                <option value="male">♂ Nam</option>
                <option value="female">♀ Nữ</option>
              </select>
            </div>
            <div class="field"><label>Năm sinh</label><input type="number" min="1940" max="2020" class="input" id="cm-by" placeholder="VD: 1995" /></div>
          </div>
          <div class="field"><label>Đơn vị công tác</label><input class="input" id="cm-dept" value="Bộ phận Giải pháp Bảo hiểm" /></div>
          <div class="form-grid form-grid-2">
            <div class="field">
              <label>Email đăng nhập (khai báo thay thành viên)</label>
              <input type="email" class="input" id="cm-email" placeholder="ten.ban@techcombank.com.vn" />
            </div>
            <div class="field">
              <label>Mã PIN xác thực (4–6 chữ số)</label>
              <input type="password" inputmode="numeric" pattern="[0-9]{4,6}" maxlength="6" class="input" id="cm-pin" placeholder="VD: 1234 (4–6 chữ số)" />
            </div>
          </div>
          <div class="text-xs text-muted" style="margin-top:-6px">
            Admin cấp sẵn Email & Mã PIN để thành viên chọn hồ sơ tạo sẵn và xác nhận định danh tức thì (không cần chờ Magic Link).
          </div>
          <div class="field">
            <label>Avatar đại diện</label>
            <select class="select" id="cm-avatar">
              ${AVATARS.map((a) => `<option value="${a.id}">${esc(a.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Phân loại đội hình</label>
            <div class="btn-row">
              ${labels
                .map(
                  (l) => `
                  <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--border);border-radius:10px;cursor:pointer">
                    <input type="checkbox" name="cm-lab" value="${l.id}" ${l.name === 'Đánh cố định' ? 'checked' : ''} />
                    <span style="color:${esc(l.color)};font-weight:700;font-size:13px">${esc(l.name)}</span>
                  </label>
                `
                )
                .join('')}
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13.5px">
            <input type="checkbox" id="cm-selfedit" /> Cho phép thành viên tự chỉnh sửa thông tin cá nhân
          </label>
          <button type="submit" class="btn btn-court btn-block" id="btn-submit-quick-member">Lưu thành viên vào CLB</button>
        </form>
      `,
      onMount(el, close) {
        let submitting = false;
        el.querySelector('#club-quick-add-member')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (submitting) return;
          const pin = el.querySelector('#cm-pin').value.trim();
          if (pin && !/^\d{4,6}$/.test(pin)) {
            showToast('Mã PIN phải gồm 4 đến 6 chữ số.', 'error');
            return;
          }
          const submitBtn = el.querySelector('#btn-submit-quick-member');
          submitting = true;
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Đang lưu thành viên...';
          }
          const labelIds = Array.from(el.querySelectorAll('input[name="cm-lab"]:checked')).map((i) => Number(i.value));
          const byRaw = el.querySelector('#cm-by').value.trim();
          try {
            const res = await api.post('/admin/members', {
              full_name: el.querySelector('#cm-name').value.trim(),
              nickname: el.querySelector('#cm-nick').value.trim(),
              gender: el.querySelector('#cm-gender').value,
              birth_year: byRaw ? Number(byRaw) : null,
              department: el.querySelector('#cm-dept').value.trim(),
              email: el.querySelector('#cm-email').value.trim().toLowerCase(),
              pin,
              avatar_id: el.querySelector('#cm-avatar').value,
              label_ids: labelIds,
              can_self_edit: el.querySelector('#cm-selfedit').checked,
              role: 'member',
            });
            showToast(res.message, 'success');
            close();
            renderClubInfoView(container, ctx);
          } catch (err) {
            showToast(err.message, 'error');
            submitting = false;
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = 'Lưu thành viên vào CLB';
            }
          }
        });
      },
    });
  });

  // Member: Either edit directly (if permitted) OR open Request Edit modal
  document.getElementById('club-member-edit-action')?.addEventListener('click', () => {
    if (canSelfEdit) {
      navigate('#/my-profile');
      return;
    }
    openProfileEditRequestModal(me, () => renderClubInfoView(container, ctx));
  });
}

export function openProfileEditRequestModal(me, onSubmitted) {
  let chosenAvatar = me.avatar_id || 'duck-paddle';
  openModal({
    title: 'Gửi yêu cầu chỉnh sửa thông tin',
    bodyHtml: `
      <div class="callout callout-info text-xs mb-12">
        Thông tin thành viên hiện do Admin quản lý. Hãy điền thông tin bạn muốn cập nhật để Admin xem và duyệt (hoặc mở quyền tự chỉnh sửa cho bạn).
      </div>
      <form id="per-form" class="form-grid">
        <div class="form-grid form-grid-2">
          <div class="field"><label>Họ và tên thật *</label><input class="input" id="per-name" value="${esc(me.full_name)}" required /></div>
          <div class="field"><label>Nickname hiển thị</label><input class="input" id="per-nick" value="${esc(me.nickname || '')}" /></div>
        </div>
        <div class="form-grid form-grid-2">
          <div class="field">
            <label>Giới tính</label>
            <select class="select" id="per-gender">
              <option value="male" ${(me.gender || 'male') === 'male' ? 'selected' : ''}>♂ Nam</option>
              <option value="female" ${me.gender === 'female' ? 'selected' : ''}>♀ Nữ</option>
              <option value="other" ${me.gender === 'other' ? 'selected' : ''}>Khác</option>
            </select>
          </div>
          <div class="field"><label>Năm sinh</label><input type="number" min="1940" max="2020" class="input" id="per-by" value="${esc(me.birth_year ?? '')}" placeholder="VD: 1995" /></div>
        </div>
        <div class="field"><label>Đơn vị công tác</label><input class="input" id="per-dept" value="${esc(me.department || 'Bộ phận Giải pháp Bảo hiểm')}" /></div>
        <div class="form-grid form-grid-2">
          <div class="field"><label>Điện thoại</label><input class="input" id="per-phone" value="${esc(me.phone || '')}" /></div>
          <div class="field"><label>Email</label><input class="input" id="per-email" value="${esc(me.email || '')}" /></div>
        </div>
        <div class="field">
          <label>Avatar đại diện mong muốn</label>
          <div class="avatar-picker-grid" style="max-height:150px;overflow-y:auto">
            ${AVATARS.map(
              (a) => `
                <button type="button" class="avatar-choice ${a.id === chosenAvatar ? 'selected' : ''}" data-per-av="${a.id}">
                  ${renderAvatar(a.id, 'avatar-sm')}
                  <span>${esc(a.label)}</span>
                </button>
              `
            ).join('')}
          </div>
        </div>
        <div class="field"><label>Lời nhắn / Lý do gửi Admin</label><input class="input" id="per-reason" placeholder="VD: Cập nhật năm sinh và nickname mới" maxlength="400" /></div>
        <button type="submit" class="btn btn-primary btn-block">📩 Gửi yêu cầu cho Admin duyệt</button>
      </form>
    `,
    onMount(el, close) {
      el.querySelectorAll('[data-per-av]').forEach((btn) => {
        btn.addEventListener('click', () => {
          chosenAvatar = btn.dataset.perAv;
          el.querySelectorAll('[data-per-av]').forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
        });
      });

      el.querySelector('#per-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const byRaw = el.querySelector('#per-by').value.trim();
        try {
          const res = await api.post('/me/profile-edit-requests', {
            full_name: el.querySelector('#per-name').value.trim(),
            nickname: el.querySelector('#per-nick').value.trim(),
            gender: el.querySelector('#per-gender').value,
            birth_year: byRaw ? Number(byRaw) : null,
            department: el.querySelector('#per-dept').value.trim(),
            phone: el.querySelector('#per-phone').value.trim(),
            email: el.querySelector('#per-email').value.trim(),
            avatar_id: chosenAvatar,
            reason: el.querySelector('#per-reason').value.trim(),
          });
          showToast(res.message, 'success', 4200);
          close();
          if (onSubmitted) onSubmitted();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    },
  });
}
