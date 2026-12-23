import { api } from '../api.js';
import { renderAvatar } from '../avatars.js';
import { renderPickleballLoader } from '../illustrations.js';
import {
  esc,
  openModal,
  renderAvatarWithGender,
  renderGenderPill,
  renderLabels,
  showToast,
} from '../utils.js';

export async function renderProfileSelectView(container, ctx) {
  const { state, navigate, refreshBootstrap } = ctx;
  container.innerHTML = renderPickleballLoader('Đang tải danh sách thành viên...');

  let profiles = [];
  try {
    const res = await api.get('/profiles');
    profiles = res.profiles || [];
  } catch (err) {
    container.innerHTML = `<div class="callout callout-warn">${esc(err.message)}</div>`;
    return;
  }

  const labels = state.labels || [];
  const me = state.me;
  let filterLabel = 'all';
  let searchQuery = '';

  const draw = () => {
    const filtered = profiles.filter((p) => {
      const matchLabel =
        filterLabel === 'all' || (p.labels || []).some((l) => String(l.id) === String(filterLabel));
      const q = searchQuery.toLowerCase();
      const matchText =
        !q ||
        p.full_name.toLowerCase().includes(q) ||
        (p.nickname || '').toLowerCase().includes(q);
      return matchLabel && matchText;
    });

    container.innerHTML = `
      <div class="section-header" style="margin-top:0">
        <div>
          <h2>Chọn hồ sơ của bạn</h2>
          <p class="text-sm text-muted" style="margin:4px 0 0">Chọn tên của bạn trong Bộ phận Giải pháp Bảo hiểm hoặc tham gia nhanh với tư cách Khách mời.</p>
        </div>
        ${me ? `<button class="btn btn-outline btn-sm" id="btn-logout-profile">Thoát hồ sơ hiện tại</button>` : ''}
      </div>

      <div class="card mb-12">
        <div class="form-grid form-grid-2">
          <div class="field">
            <input id="profile-search" class="input" placeholder="🔍 Tìm theo tên hoặc biệt danh..." value="${esc(searchQuery)}" />
          </div>
          <div class="tabs" style="margin:0;align-items:center">
            <button class="tab-btn ${filterLabel === 'all' ? 'active' : ''}" data-plabel="all">Tất cả (${profiles.length})</button>
            ${labels
              .map(
                (l) =>
                  `<button class="tab-btn ${String(filterLabel) === String(l.id) ? 'active' : ''}" data-plabel="${l.id}">${esc(l.name)}</button>`
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="profile-grid">
        ${filtered
          .map(
            (p) => `
            <button type="button" class="profile-card ${me?.id === p.id ? 'current' : ''}" data-select-member="${p.id}">
              ${renderAvatarWithGender(renderAvatar, p.avatar_id, p.gender, 'avatar-md')}
              <div class="profile-card-name">${esc(p.full_name)}</div>
              <div class="btn-row" style="justify-content:center;gap:5px">
                ${renderGenderPill(p.gender)}
                ${p.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : ''}
                ${p.requires_pin ? '<span class="badge badge-pending">🔒 PIN</span>' : ''}
              </div>
              ${renderLabels(p.labels, false)}
            </button>
          `
          )
          .join('')}

        <button type="button" class="profile-card" id="btn-continue-guest" style="border-style:dashed;border-color:var(--court)">
          ${renderAvatar('pickle-smile', 'avatar-md')}
          <div class="profile-card-name">Tham gia tư cách Khách mời</div>
          <span class="badge badge-guest">Không cần tài khoản</span>
          <span class="text-xs text-muted">Xem lịch và đăng ký nhanh tên khách</span>
        </button>
      </div>

      <div class="callout callout-info mt-16 text-xs">
        ℹ️ <span>${esc(
          state.settings?.pin_notice ||
            'Mã PIN giúp bảo vệ hồ sơ khỏi chọn nhầm trong nhóm nội bộ và hạn chế truy cập nhầm quyền Admin. Hệ thống được thiết kế sẵn sàng để tích hợp đăng nhập SSO trong tương lai.'
        )}</span>
      </div>
    `;

    const searchInput = document.getElementById('profile-search');
    searchInput?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      draw();
      const el = document.getElementById('profile-search');
      if (el) {
        el.focus();
        el.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });

    container.querySelectorAll('[data-plabel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterLabel = btn.dataset.plabel;
        draw();
      });
    });

    document.getElementById('btn-logout-profile')?.addEventListener('click', async () => {
      try {
        await api.post('/auth/logout', {});
        api.setToken('');
        await refreshBootstrap();
        showToast('Đã thoát hồ sơ hiện tại.', 'info');
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('btn-continue-guest')?.addEventListener('click', async () => {
      if (me) {
        await api.post('/auth/logout', {}).catch(() => {});
        api.setToken('');
        await refreshBootstrap();
      }
      showToast('Bạn đang xem ở chế độ Khách mời. Chọn một buổi chơi để đăng ký nhé!', 'info');
      navigate('#/');
    });

    container.querySelectorAll('[data-select-member]').forEach((card) => {
      card.addEventListener('click', async () => {
        const memberId = Number(card.dataset.selectMember);
        const profile = profiles.find((p) => p.id === memberId);
        if (!profile) return;

        if (profile.requires_pin) {
          openPinPromptModal(profile, async () => {
            await refreshBootstrap();
            navigate(profile.role === 'admin' ? '#/admin' : '#/');
          });
          return;
        }

        try {
          const res = await api.post('/auth/select-profile', { member_id: memberId });
          if (res.token) api.setToken(res.token);
          await refreshBootstrap();
          showToast(res.message || `Xin chào ${profile.full_name}!`, 'success');
          navigate('#/');
        } catch (err) {
          if (err.data?.requires_pin) {
            openPinPromptModal(profile, async () => {
              await refreshBootstrap();
              navigate(profile.role === 'admin' ? '#/admin' : '#/');
            });
          } else {
            showToast(err.message, 'error');
          }
        }
      });
    });
  };

  draw();
}

function openPinPromptModal(profile, onSuccess) {
  openModal({
    title: profile.role === 'admin' ? 'Xác minh PIN Quản trị viên' : 'Nhập mã PIN hồ sơ',
    bodyHtml: `
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
        ${renderAvatar(profile.avatar_id, 'avatar-md')}
        <div>
          <div class="fw-700">${esc(profile.full_name)}</div>
          <div class="text-xs text-muted">${
            profile.role === 'admin'
              ? 'Hồ sơ Admin bắt buộc nhập PIN trước khi tiếp tục.'
              : 'Hồ sơ này đang bật mã PIN bảo vệ.'
          }</div>
        </div>
      </div>
      <form id="pin-verify-form" class="form-grid">
        <div class="field">
          <label for="pin-verify-input">Mã PIN (4–6 chữ số)</label>
          <input
            id="pin-verify-input"
            type="password"
            inputmode="numeric"
            pattern="[0-9]{4,6}"
            maxlength="6"
            autocomplete="one-time-code"
            class="input pin-input"
            placeholder="••••"
            required
          />
        </div>
        <div id="pin-error-box" style="display:none" class="callout callout-warn text-xs"></div>
        <button type="submit" class="btn btn-primary btn-block" id="pin-submit-btn">Xác nhận PIN</button>
      </form>
    `,
    onMount(bodyEl, close) {
      const input = bodyEl.querySelector('#pin-verify-input');
      const errBox = bodyEl.querySelector('#pin-error-box');
      const btn = bodyEl.querySelector('#pin-submit-btn');
      setTimeout(() => input?.focus(), 60);

      bodyEl.querySelector('#pin-verify-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const pin = input.value.trim();
        btn.disabled = true;
        errBox.style.display = 'none';
        try {
          const res = await api.post('/auth/select-profile', {
            member_id: profile.id,
            pin,
          });
          if (res.token) api.setToken(res.token);
          showToast(res.message || 'Xác minh PIN thành công!', 'success');
          close();
          await onSuccess();
        } catch (err) {
          errBox.textContent = err.message;
          errBox.style.display = 'flex';
          input.value = '';
          input.focus();
          btn.disabled = false;
        }
      });
    },
  });
}
