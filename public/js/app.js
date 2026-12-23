import { api } from './api.js';
import { renderAvatar } from './avatars.js';
import { resetDemoData } from './demo_adapter.js';
import { ICONS, renderBrandLogoSvg } from './illustrations.js';
import {
  consumePostLoginRoute,
  getAuthConfig,
  getExistingSupabaseAccessToken,
  handleAuthCallbackIfPresent,
  initSupabaseAuth,
  savePostLoginRoute,
  signOutSupabase,
  subscribeSupabaseAuthChanges,
} from './supabase_auth.js';
import { esc, genderIconSvg, showToast } from './utils.js';
import { renderAdminView } from './views/admin.js';
import { renderClubInfoView } from './views/club_info.js';
import { renderEventDetailView } from './views/event_detail.js';
import { renderEventsListView } from './views/events_list.js';
import { renderFinanceView } from './views/finance.js';
import { renderFinanceSubmitView } from './views/finance_submit.js';
import { renderHomeView } from './views/home.js';
import { renderInviteView } from './views/invite.js';
import { renderLoginView } from './views/login.js';
import { renderMyProfileView } from './views/my_profile.js';
import { renderSettingsView } from './views/settings.js';

const state = {
  mode: 'live',
  auth: {
    provider: 'supabase',
    configured: false,
    supabase_url: '',
    supabase_publishable_key: '',
    allow_signup: true,
  },
  authError: '',
  settings: {},
  me: null,
  labels: [],
  venues: [],
  quickStats: {},
  homeScope: 'upcoming',
  drawerOpen: false,
  financeFilter: { from: '', to: '', type: 'all', status: 'all', member_id: '' },
};

let unsubscribeSupabaseAuth = null;

function navigate(hash) {
  setDrawerOpen(false);
  if (window.location.hash === hash) {
    renderRoute();
  } else {
    window.location.hash = hash;
  }
}

function setDrawerOpen(open) {
  state.drawerOpen = Boolean(open);
  document.getElementById('drawer-backdrop')?.classList.toggle('open', state.drawerOpen);
  document.getElementById('side-drawer')?.classList.toggle('open', state.drawerOpen);
}

async function signOutAll({ redirectToLogin = true, message = 'Đã đăng xuất khỏi hệ thống.' } = {}) {
  await api.post('/auth/logout', {}).catch(() => {});
  await signOutSupabase();
  api.setToken('');
  state.me = null;
  await refreshBootstrap().catch(() => {});
  if (message) showToast(message, 'info');
  if (redirectToLogin) navigate('#/login');
}

async function exchangeSupabaseAccessToken(accessToken) {
  const res = await api.post('/auth/supabase/session', { access_token: accessToken });
  if (res.token) api.setToken(res.token);
  await refreshBootstrap();
  return res;
}

async function refreshBootstrap() {
  const data = await api.get('/bootstrap');
  state.auth = data.auth || state.auth;
  state.settings = data.settings || {};
  state.me = data.me || null;
  state.labels = data.labels || [];
  state.venues = data.venues || [];
  state.quickStats = data.quick_stats || {};
  renderChrome();
}

function getCurrentRouteInfo() {
  const raw = (window.location.hash || '#/').replace(/^#/, '');
  const [pathPart, queryPart] = raw.split('?');
  const path = pathPart || '/';
  const query = new URLSearchParams(queryPart || '');
  return { path, query, rawHash: window.location.hash || '#/' };
}

function isPublicInvitePath(path) {
  return /^\/invite\/([^/]+)$/.test(path);
}

function getActiveNavKey(path) {
  if (path === '/') return 'home';
  if (path === '/events' || path.startsWith('/events/')) return 'events';
  if (path === '/club') return 'club';
  if (path === '/finance') return 'finance';
  if (path === '/finance/submit') return 'submit';
  if (path === '/my-profile') return 'profile';
  if (path.startsWith('/admin')) return 'admin';
  if (path.startsWith('/settings')) return 'settings';
  if (path === '/login') return 'login';
  return 'home';
}

function renderChrome() {
  const app = document.getElementById('app');
  const { path } = getCurrentRouteInfo();
  const activeKey = getActiveNavKey(path);
  const me = state.me;
  const isAdmin = me?.role === 'admin';
  const groupName = state.settings.group_name || state.auth?.group_name || 'CLB Pickleball Giải pháp Bảo hiểm';
  const orgName = state.settings.organization_name || state.auth?.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank';
  document.title = groupName;
  const isAuthScreen = path === '/login' || (!me && !isPublicInvitePath(path));

  const existingMain = document.getElementById('view-container');

  app.innerHTML = `
    <div class="app-shell">
      ${
        api.isDemoMode
          ? `<div class="demo-banner">
               <span>⚠️ <strong>Chế độ Demo cục bộ trình duyệt:</strong> Dữ liệu lưu trên thiết bị này, <strong>không đồng bộ giữa thành viên</strong>. (Magic Link mô phỏng)</span>
               <button class="btn btn-outline btn-xs" id="btn-reset-demo">Khôi phục mẫu</button>
             </div>`
          : ''
      }

      ${
        isAuthScreen
          ? ''
          : `
            <header class="topbar">
              <div class="topbar-left">
                ${
                  me
                    ? `<button type="button" class="menu-toggle-btn" id="btn-open-drawer" aria-label="Mở menu câu lạc bộ" title="Menu CLB, Quỹ & Lịch sử">
                         ${ICONS.menu}
                       </button>`
                    : ''
                }
                <div class="brand-lockup" id="brand-home-btn" role="button" tabindex="0" title="${me ? 'Bấm để xem Thông tin Câu lạc bộ' : 'Đăng nhập CLB'}">
                  <div class="brand-badge">${renderBrandLogoSvg()}</div>
                  <div style="min-width:0">
                    <div class="brand-title">${esc(groupName)}</div>
                    <div class="brand-sub">${esc(orgName)}</div>
                  </div>
                </div>
              </div>

              <button class="profile-chip" id="topbar-profile-btn" title="${me ? 'Xem hồ sơ của bạn' : 'Đăng nhập bằng Email Magic Link'}">
                ${
                  me
                    ? `${renderAvatar(me.avatar_id, 'avatar-xs')}
                       <span class="chip-name">${esc(me.nickname || me.full_name)}</span>
                       <span class="roster-gender-tag ${esc(me.gender || 'male')}" title="${me.gender === 'female' ? 'Nữ' : 'Nam'}">${genderIconSvg(me.gender)}</span>
                       ${isAdmin ? '<span class="badge badge-admin" style="padding:2px 7px;font-size:10px">Admin</span>' : ''}`
                    : `${ICONS.user}<span class="chip-name">Đăng nhập</span>`
                }
              </button>
            </header>
          `
      }

      ${
        me
          ? `
            <!-- Slide-Over Side Menu Drawer (Authenticated only) -->
            <div class="drawer-backdrop ${state.drawerOpen ? 'open' : ''}" id="drawer-backdrop"></div>
            <aside class="side-drawer ${state.drawerOpen ? 'open' : ''}" id="side-drawer" aria-label="Menu câu lạc bộ">
              <div class="drawer-head">
                <div style="display:flex;align-items:center;gap:9px;min-width:0">
                  <div class="brand-badge" style="width:34px;height:34px;border-radius:11px">${renderBrandLogoSvg()}</div>
                  <div style="min-width:0">
                    <div class="fw-700" style="font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(groupName)}</div>
                    <div class="text-xs text-muted">Menu mở rộng</div>
                  </div>
                </div>
                <button type="button" class="modal-close" id="btn-close-drawer" aria-label="Đóng menu">×</button>
              </div>

              <div class="drawer-profile-box" id="drawer-profile-card" role="button" tabindex="0">
                ${renderAvatar(me.avatar_id, 'avatar-sm')}
                <div style="min-width:0;flex:1">
                  <div class="fw-700" style="font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(me.full_name)}</div>
                  <div class="text-xs text-muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(me.email || (isAdmin ? 'Quản trị viên' : 'Thành viên'))}</div>
                </div>
              </div>

              <nav class="drawer-nav">
                <button class="nav-item ${activeKey === 'home' ? 'active' : ''}" data-nav="#/">${ICONS.paddle}<span>Kèo tuần này</span></button>
                <button class="nav-item ${activeKey === 'events' ? 'active' : ''}" data-nav="#/events">${ICONS.history}<span>Tất cả lịch & Lịch sử sự kiện</span></button>
                <button class="nav-item ${activeKey === 'finance' ? 'active' : ''}" data-nav="#/finance">
                  ${ICONS.wallet}
                  <span style="flex:1">Quỹ CLB & Khoản cần đóng</span>
                  ${(me?.stats?.unpaid_dues_count || 0) > 0 ? `<span class="badge badge-full">${me.stats.unpaid_dues_count}</span>` : ''}
                </button>
                <button class="nav-item ${activeKey === 'club' ? 'active' : ''}" data-nav="#/club">${ICONS.info}<span>Thông tin câu lạc bộ</span></button>

                <div class="nav-divider"></div>
                <div class="nav-section-label">Tài khoản</div>
                <button class="nav-item ${activeKey === 'profile' ? 'active' : ''}" data-nav="#/my-profile">
                  ${ICONS.user}<span>Hồ sơ & Avatar của tôi</span>
                </button>
                <button class="nav-item" id="btn-drawer-logout">${ICONS.switchUser}<span>Đăng xuất</span></button>

                ${
                  isAdmin
                    ? `
                      <div class="nav-divider"></div>
                      <div class="nav-section-label">Quản trị viên</div>
                      <button class="nav-item ${activeKey === 'admin' ? 'active' : ''}" data-nav="#/admin">${ICONS.shield}<span>Khu vực Admin</span></button>
                      <button class="nav-item ${activeKey === 'settings' ? 'active' : ''}" data-nav="#/settings">${ICONS.settings}<span>Cài đặt, QR & Lời mời</span></button>
                    `
                    : ''
                }
              </nav>

              <div class="drawer-footer">
                Bộ phận Giải pháp Bảo hiểm • Techcombank
              </div>
            </aside>
          `
          : ''
      }

      <main class="main-content-focused" id="view-container"></main>
    </div>
  `;

  // Preserve the live <main id="view-container"> DOM node so active views calling
  // refreshBootstrap() before re-rendering never write into a detached element!
  if (existingMain) {
    document.getElementById('view-container')?.replaceWith(existingMain);
  }

  document.getElementById('btn-open-drawer')?.addEventListener('click', () => setDrawerOpen(true));
  document.getElementById('btn-close-drawer')?.addEventListener('click', () => setDrawerOpen(false));
  document.getElementById('drawer-backdrop')?.addEventListener('click', () => setDrawerOpen(false));
  document.getElementById('brand-home-btn')?.addEventListener('click', () => navigate(me ? '#/club' : '#/login'));
  document.getElementById('topbar-profile-btn')?.addEventListener('click', () => {
    navigate(me ? '#/my-profile' : '#/login');
  });
  document.getElementById('drawer-profile-card')?.addEventListener('click', () => {
    navigate('#/my-profile');
  });
  document.getElementById('btn-drawer-logout')?.addEventListener('click', () => {
    signOutAll();
  });
  document.getElementById('btn-reset-demo')?.addEventListener('click', async () => {
    resetDemoData();
    api.setToken('');
    state.me = null;
    await refreshBootstrap();
    showToast('Đã khôi phục dữ liệu mẫu Demo trên trình duyệt!', 'info');
    navigate('#/login');
  });

  app.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.nav));
  });
}

function renderAdminForbidden(container) {
  container.innerHTML = `
    <div class="card empty-state">
      <h3>🔒 Khu vực dành riêng cho Quản trị viên (Admin)</h3>
      <p class="text-sm text-muted">
        Tài khoản <strong>${esc(state.me?.email || state.me?.full_name || '')}</strong> hiện đang ở quyền Thành viên.
        Vui lòng liên hệ Admin CLB nếu bạn cần cấp quyền quản trị.
      </p>
      <button class="btn btn-court mt-12" id="btn-forbidden-home">Quay về trang chủ</button>
    </div>
  `;
  document.getElementById('btn-forbidden-home')?.addEventListener('click', () => navigate('#/'));
}

async function renderRoute() {
  const { path, query, rawHash } = getCurrentRouteInfo();
  const ctx = {
    state,
    navigate,
    refreshBootstrap,
    signOutAll,
    openDrawer: () => setDrawerOpen(true),
  };

  // 1. Public Invite Link route — ALWAYS accessible without login
  const inviteMatch = path.match(/^\/invite\/([^/]+)$/);
  if (inviteMatch) {
    renderChrome();
    const container = document.getElementById('view-container');
    if (container) {
      await renderInviteView(container, ctx, decodeURIComponent(inviteMatch[1]));
    }
    return;
  }

  // 2. Login route
  if (path === '/login') {
    if (state.me) {
      navigate(consumePostLoginRoute());
      return;
    }
    renderChrome();
    const container = document.getElementById('view-container');
    if (container) {
      await renderLoginView(container, ctx);
    }
    return;
  }

  // 3. Global Auth Guard — ALL other routes require Supabase Auth
  if (!state.me) {
    savePostLoginRoute(rawHash);
    if (window.location.hash !== '#/login') {
      window.location.hash = '#/login';
      return;
    }
    renderChrome();
    const container = document.getElementById('view-container');
    if (container) {
      await renderLoginView(container, ctx);
    }
    return;
  }

  // 4. Legacy /profiles redirect -> /my-profile
  if (path === '/profiles') {
    navigate('#/my-profile');
    return;
  }

  renderChrome();
  const container = document.getElementById('view-container');
  if (!container) return;

  // 5. Admin-Only Route Guards
  if (path === '/admin') {
    if (state.me.role !== 'admin') {
      renderAdminForbidden(container);
      return;
    }
    await renderAdminView(container, ctx, query.get('tab') || state.adminTab || 'overview');
    return;
  }

  if (path === '/settings') {
    if (state.me.role !== 'admin') {
      renderAdminForbidden(container);
      return;
    }
    await renderSettingsView(container, ctx);
    return;
  }

  // 6. Authenticated Member Routes
  if (path === '/' || path === '') {
    await renderHomeView(container, ctx);
    return;
  }

  if (path === '/events') {
    await renderEventsListView(container, ctx);
    return;
  }

  const eventMatch = path.match(/^\/events\/(\d+)$/);
  if (eventMatch) {
    await renderEventDetailView(container, ctx, Number(eventMatch[1]));
    return;
  }

  if (path === '/club') {
    await renderClubInfoView(container, ctx);
    return;
  }

  if (path === '/my-profile') {
    await renderMyProfileView(container, ctx);
    return;
  }

  if (path === '/finance') {
    await renderFinanceView(container, ctx);
    return;
  }

  if (path === '/finance/submit') {
    await renderFinanceSubmitView(container, ctx);
    return;
  }

  navigate('#/');
}

async function boot() {
  state.mode = await api.detectMode();

  // Global 401 handler: clear expired/revoked session and redirect to #/login
  api.onUnauthorized = (apiPath) => {
    if (apiPath.startsWith('/invites/') || apiPath.startsWith('/auth/')) return;
    api.setToken('');
    state.me = null;
    const { path, rawHash } = getCurrentRouteInfo();
    if (path !== '/login' && !isPublicInvitePath(path)) {
      savePostLoginRoute(rawHash);
      navigate('#/login');
    }
  };

  // In Serverless Supabase Direct Mode, process Magic Link callbacks BEFORE bootstrap!
  if (api.isSupabaseDirect) {
    // Populate auth config immediately so a transient bootstrap error never falsely reports "not configured"
    state.auth = { ...state.auth, ...getAuthConfig() };

    try {
      const cb = await handleAuthCallbackIfPresent();
      if (cb.handled) {
        if (cb.error) {
          state.authError = cb.error;
          window.location.hash = '#/login';
        } else if (cb.accessToken) {
          try {
            const loginRes = await api.post('/auth/supabase/session', { access_token: cb.accessToken });
            showToast(loginRes.message || 'Đăng nhập thành công!', 'success');
            window.location.hash = consumePostLoginRoute();
          } catch (err) {
            state.authError = err.message || 'Không thể liên kết tài khoản thành viên.';
            await signOutSupabase();
            window.location.hash = '#/login';
          }
        }
      }
    } catch (err) {
      state.authError = err.message || 'Xác thực Magic Link thất bại.';
    }

    try {
      await refreshBootstrap();
    } catch (err) {
      const msg = err?.message || 'Không thể kết nối Supabase.';
      state.authError = state.authError || msg;
      showToast(msg, 'error');
    }

    if (unsubscribeSupabaseAuth) unsubscribeSupabaseAuth();
    unsubscribeSupabaseAuth = subscribeSupabaseAuthChanges(async (event) => {
      if (event === 'SIGNED_OUT') {
        api.setToken('');
        state.me = null;
        const { path } = getCurrentRouteInfo();
        if (path !== '/login' && !isPublicInvitePath(path)) {
          navigate('#/login');
        }
      }
    });
  } else {
    try {
      await refreshBootstrap();
    } catch (err) {
      showToast(err.message || 'Không thể kết nối máy chủ.', 'error');
    }

    // Initialize Supabase JS client (Dart Live mode; Demo mode simulates Magic Links locally)
    if (!api.isDemoMode && state.auth?.configured) {
      try {
        await initSupabaseAuth(state.auth);

        // Process Magic Link callback (?code=..., ?token_hash=..., or #access_token=...) BEFORE routing!
        const cb = await handleAuthCallbackIfPresent();
        if (cb.handled) {
          if (cb.error) {
            state.authError = cb.error;
            window.location.hash = '#/login';
          } else if (cb.accessToken) {
            try {
              const loginRes = await exchangeSupabaseAccessToken(cb.accessToken);
              showToast(loginRes.message || 'Đăng nhập thành công!', 'success');
              window.location.hash = consumePostLoginRoute();
            } catch (err) {
              state.authError = err.message || 'Không thể xác thực tài khoản với máy chủ.';
              await signOutSupabase();
              window.location.hash = '#/login';
            }
          }
        } else if (!state.me) {
          // Silent restore if Supabase has an active browser session while server cookie expired
          const existingToken = await getExistingSupabaseAccessToken();
          if (existingToken) {
            try {
              await exchangeSupabaseAccessToken(existingToken);
            } catch {
              await signOutSupabase();
            }
          }
        }

        if (unsubscribeSupabaseAuth) unsubscribeSupabaseAuth();
        unsubscribeSupabaseAuth = subscribeSupabaseAuthChanges(async (event, session) => {
          if (event === 'SIGNED_OUT') {
            api.setToken('');
            state.me = null;
            const { path } = getCurrentRouteInfo();
            if (path !== '/login' && !isPublicInvitePath(path)) {
              navigate('#/login');
            }
          } else if (event === 'TOKEN_REFRESHED' && session?.access_token && !state.me) {
            try {
              await exchangeSupabaseAccessToken(session.access_token);
              renderRoute();
            } catch {
              // Ignore background refresh error
            }
          }
        });
      } catch (err) {
        state.authError = err.message || 'Không thể khởi tạo thư viện Supabase Auth.';
      }
    }
  }

  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.drawerOpen) setDrawerOpen(false);
  });
  await renderRoute();
}

boot();
