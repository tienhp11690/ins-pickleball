import { api } from '../api.js';
import { renderAvatar } from '../avatars.js';
import { ICONS, renderBrandLogoSvg } from '../illustrations.js';
import {
  consumePostLoginRoute,
  sendMagicLink,
  signInWithPin,
} from '../supabase_auth.js';
import { esc, renderAvatarWithGender, renderGenderPill, showToast } from '../utils.js';

export async function renderLoginView(container, ctx) {
  const { state, navigate, refreshBootstrap } = ctx;
  const auth = state.auth || {};
  const groupName = state.settings?.group_name || auth.group_name || 'CLB Pickleball Giải pháp Bảo hiểm';
  const orgName = state.settings?.organization_name || auth.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank';
  const isDemo = api.isDemoMode;
  const isConfigured = isDemo || Boolean(auth.configured);

  let mode = 'profile_pin'; // 'profile_pin' | 'email_pin' | 'magic_link'
  let profiles = [];
  let loadingProfiles = isConfigured && !isDemo;
  let searchQuery = '';
  let selectedProfile = null;
  let localError = state.authError || '';
  let magicSentEmail = '';
  state.authError = '';

  const loadProfiles = async () => {
    if (!isConfigured || isDemo) {
      loadingProfiles = false;
      return;
    }
    try {
      const res = await api.get('/auth/login-profiles');
      profiles = res.profiles || [];
      // Auto-select if there is only 1 member profile in the club
      if (profiles.length === 1 && !selectedProfile) {
        selectedProfile = profiles[0];
      }
    } catch {
      profiles = [];
    } finally {
      loadingProfiles = false;
      draw();
    }
  };

  const completePinSignIn = async ({ memberId = null, email = '', pin = '' }) => {
    const res = await signInWithPin({ memberId, email, pin });
    await refreshBootstrap();
    showToast(res.message || 'Đăng nhập thành công!', 'success');
    navigate(consumePostLoginRoute());
  };

  const draw = () => {
    const q = searchQuery.trim().toLowerCase();
    const filteredProfiles = profiles.filter(
      (p) =>
        !q ||
        p.full_name.toLowerCase().includes(q) ||
        (p.nickname || '').toLowerCase().includes(q)
    );

    container.innerHTML = `
      <div class="auth-gate-wrap">
        <div class="card auth-gate-card" style="max-width:500px">
          <div class="auth-brand-header">
            <div class="brand-badge auth-brand-badge">${renderBrandLogoSvg()}</div>
            <h1 class="auth-title">${esc(groupName)}</h1>
            <p class="auth-subtitle">${esc(orgName)}</p>
          </div>

          ${
            localError
              ? `<div class="callout callout-warn mb-12 text-sm">⚠️ <span>${esc(localError)}</span></div>`
              : ''
          }

          ${
            !isConfigured
              ? `
                <div class="callout callout-warn mb-12 text-sm">
                  <span>⚠️</span>
                  <div>
                    <strong>Supabase Auth chưa được cấu hình.</strong>
                    Vui lòng kiểm tra <code>SUPABASE_URL</code> và <code>SUPABASE_PUBLISHABLE_KEY</code>.
                  </div>
                </div>
              `
              : `
                <div class="split-mode-tabs mb-16" style="grid-template-columns:repeat(2,minmax(0,1fr))">
                  <button type="button" class="split-mode-btn ${mode === 'profile_pin' ? 'active' : ''}" data-login-mode="profile_pin">
                    👤 Chọn hồ sơ + PIN
                  </button>
                  <button type="button" class="split-mode-btn ${mode === 'email_pin' ? 'active' : ''}" data-login-mode="email_pin">
                    ✉️ Email + Mã PIN
                  </button>
                </div>

                ${
                  mode === 'profile_pin'
                    ? `
                      ${
                        selectedProfile
                          ? `
                            <div class="auth-selected-profile mb-12">
                              <div style="display:flex;align-items:center;gap:12px">
                                ${renderAvatarWithGender(renderAvatar, selectedProfile.avatar_id, selectedProfile.gender, 'avatar-md')}
                                <div style="min-width:0;flex:1">
                                  <div class="fw-700">${esc(selectedProfile.full_name)} ${selectedProfile.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : ''}</div>
                                  <div class="text-xs text-muted">
                                    ${esc(selectedProfile.department || 'Bộ phận Giải pháp Bảo hiểm')}
                                  </div>
                                </div>
                                ${
                                  profiles.length > 1
                                    ? `<button type="button" class="btn btn-outline btn-xs" id="btn-back-pick-profile">Đổi tên</button>`
                                    : ''
                                }
                              </div>
                            </div>

                            ${
                              selectedProfile.pin_enabled
                                ? `
                                  <form id="profile-pin-form" class="form-grid">
                                    <div class="field">
                                      <label for="profile-pin-input">Nhập mã PIN xác thực (4–6 chữ số) *</label>
                                      <input
                                        id="profile-pin-input"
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
                                    <button type="submit" class="btn btn-court btn-block" id="btn-submit-profile-pin">
                                      ${ICONS.paddle} Xác nhận định danh & Vào sân
                                    </button>
                                  </form>
                                `
                                : `
                                  <div class="callout callout-warn text-xs mb-12">
                                    <span>🔒</span>
                                    <div>Hồ sơ <strong>${esc(selectedProfile.full_name)}</strong> chưa được Admin cấp mã PIN. Vui lòng liên hệ Admin CLB để thiết lập PIN cho hồ sơ của bạn.</div>
                                  </div>
                                `
                            }
                          `
                          : `
                            <div class="text-sm text-muted mb-12">
                              Chọn hồ sơ đã được Admin tạo sẵn bên dưới rồi nhập <strong>mã PIN</strong> để xác nhận định danh tức thì (không cần chờ email).
                            </div>
                            ${
                              loadingProfiles
                                ? `<div class="text-center text-sm text-muted" style="padding:18px 0">Đang tải danh sách thành viên CLB...</div>`
                                : profiles.length === 0
                                  ? `<div class="callout callout-info text-xs"><span>ℹ️</span><div>Chưa có hồ sơ thành viên nào. Hãy chuyển sang tab <strong>Email + Mã PIN</strong> để đăng nhập.</div></div>`
                                  : `
                                    ${
                                      profiles.length > 5
                                        ? `<div class="field mb-12">
                                             <input id="login-profile-search" class="input" placeholder="🔍 Tìm nhanh tên hoặc nickname của bạn..." value="${esc(searchQuery)}" />
                                           </div>`
                                        : ''
                                    }
                                    <div class="list-stack" style="max-height:280px;overflow-y:auto;padding:2px">
                                      ${filteredProfiles
                                        .map(
                                          (p) => `
                                          <button type="button" class="list-row login-profile-btn" data-pick-login-profile="${p.id}">
                                            <div class="list-row-left" style="min-width:0">
                                              ${renderAvatarWithGender(renderAvatar, p.avatar_id, p.gender, 'avatar-sm')}
                                              <div style="text-align:left;min-width:0">
                                                <div class="fw-700 text-sm">
                                                  ${esc(p.full_name)}
                                                  ${renderGenderPill(p.gender)}
                                                  ${p.role === 'admin' ? '<span class="badge badge-admin">Admin</span>' : ''}
                                                </div>
                                                <div class="text-xs text-muted">${esc(p.nickname && p.nickname !== p.full_name ? p.nickname : p.department || '')}</div>
                                              </div>
                                            </div>
                                            <span class="badge ${p.pin_enabled ? 'badge-open' : 'badge-closed'}">
                                              ${p.pin_enabled ? '🔐 Nhập PIN →' : 'Chưa có PIN'}
                                            </span>
                                          </button>
                                        `
                                        )
                                        .join('')}
                                    </div>
                                  `
                            }
                          `
                      }
                    `
                    : mode === 'email_pin'
                      ? `
                        <form id="email-pin-form" class="form-grid">
                          <div class="field">
                            <label for="login-email-pin">Email đã được Admin khai báo *</label>
                            <input
                              id="login-email-pin"
                              type="email"
                              class="input"
                              autocomplete="email"
                              placeholder="ten.ban@techcombank.com.vn"
                              required
                            />
                          </div>
                          <div class="field">
                            <label for="login-pin-code">Mã PIN (4–6 chữ số) *</label>
                            <input
                              id="login-pin-code"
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
                          <button type="submit" class="btn btn-court btn-block" id="btn-submit-email-pin">
                            ${ICONS.paddle} Đăng nhập ngay
                          </button>
                        </form>
                      `
                      : `
                        ${
                          magicSentEmail
                            ? `
                              <div class="auth-sent-box">
                                <div class="auth-sent-icon">✉️</div>
                                <h2 style="margin:0 0 6px;font-size:17px">Đã gửi Magic Link!</h2>
                                <p class="text-sm text-muted">Kiểm tra email <strong>${esc(magicSentEmail)}</strong> và bấm vào liên kết.</p>
                                <button type="button" class="btn btn-outline btn-sm mt-8" id="btn-back-to-pin">Quay lại đăng nhập bằng PIN</button>
                              </div>
                            `
                            : `
                              <form id="magic-fallback-form" class="form-grid">
                                <div class="field">
                                  <label for="magic-email-input">Email nhận Magic Link *</label>
                                  <input id="magic-email-input" type="email" class="input" placeholder="ten.ban@techcombank.com.vn" required />
                                </div>
                                <button type="submit" class="btn btn-outline btn-block" id="btn-send-magic-fallback">
                                  ✉️ Gửi Magic Link qua email
                                </button>
                              </form>
                            `
                        }
                      `
                }

                <div class="text-center mt-12">
                  ${
                    mode !== 'magic_link'
                      ? `<button type="button" class="btn-link-subtle text-xs" id="btn-toggle-magic">Hoặc đăng nhập dự phòng bằng Magic Link qua email</button>`
                      : `<button type="button" class="btn-link-subtle text-xs" id="btn-toggle-back-pin">← Quay lại đăng nhập nhanh bằng Mã PIN</button>`
                  }
                </div>
              `
          }

          <div class="callout callout-info mt-16 text-xs">
            🔒 <span>Mã PIN được mã hóa an toàn bằng bcrypt trên Supabase và xác thực phiên thực qua <strong>Supabase Auth + RLS</strong>. Khách mời vẫn truy cập trực tiếp qua <strong>Liên kết mời</strong> do Admin chia sẻ.</span>
          </div>
        </div>
      </div>
    `;

    // Focus PIN or email input cleanly
    if (mode === 'profile_pin' && selectedProfile?.pin_enabled) {
      setTimeout(() => document.getElementById('profile-pin-input')?.focus(), 40);
    } else if (mode === 'email_pin') {
      setTimeout(() => document.getElementById('login-email-pin')?.focus(), 40);
    }

    container.querySelectorAll('[data-login-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.loginMode;
        localError = '';
        draw();
      });
    });

    document.getElementById('btn-toggle-magic')?.addEventListener('click', () => {
      mode = 'magic_link';
      localError = '';
      draw();
    });
    document.getElementById('btn-toggle-back-pin')?.addEventListener('click', () => {
      mode = 'profile_pin';
      localError = '';
      draw();
    });
    document.getElementById('btn-back-to-pin')?.addEventListener('click', () => {
      magicSentEmail = '';
      mode = 'profile_pin';
      draw();
    });

    document.getElementById('login-profile-search')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      draw();
      const el = document.getElementById('login-profile-search');
      if (el) {
        el.focus();
        el.setSelectionRange(searchQuery.length, searchQuery.length);
      }
    });

    container.querySelectorAll('[data-pick-login-profile]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = Number(btn.dataset.pickLoginProfile);
        selectedProfile = profiles.find((p) => p.id === pid) || null;
        localError = '';
        draw();
      });
    });

    document.getElementById('btn-back-pick-profile')?.addEventListener('click', () => {
      selectedProfile = null;
      localError = '';
      draw();
    });

    document.getElementById('profile-pin-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!selectedProfile) return;
      const pinEl = document.getElementById('profile-pin-input');
      const submitBtn = document.getElementById('btn-submit-profile-pin');
      const pin = (pinEl?.value || '').trim();
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang xác thực PIN...';
      localError = '';
      try {
        await completePinSignIn({ memberId: selectedProfile.id, pin });
      } catch (err) {
        localError = err.message || 'Đăng nhập thất bại.';
        draw();
      }
    });

    document.getElementById('email-pin-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = (document.getElementById('login-email-pin')?.value || '').trim().toLowerCase();
      const pin = (document.getElementById('login-pin-code')?.value || '').trim();
      const submitBtn = document.getElementById('btn-submit-email-pin');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang xác thực...';
      localError = '';
      try {
        await completePinSignIn({ email, pin });
      } catch (err) {
        localError = err.message || 'Đăng nhập thất bại.';
        draw();
      }
    });

    document.getElementById('magic-fallback-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = (document.getElementById('magic-email-input')?.value || '').trim().toLowerCase();
      const btn = document.getElementById('btn-send-magic-fallback');
      btn.disabled = true;
      btn.textContent = 'Đang gửi...';
      localError = '';
      try {
        await sendMagicLink(email);
        magicSentEmail = email;
        showToast('Đã gửi Magic Link tới email của bạn!', 'success');
        draw();
      } catch (err) {
        localError = err.message || 'Không thể gửi Magic Link.';
        draw();
      }
    });
  };

  draw();
  loadProfiles();
}
