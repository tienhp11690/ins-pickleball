import { api } from '../api.js';
import { ICONS, renderBrandLogoSvg } from '../illustrations.js';
import {
  consumePostLoginRoute,
  sendMagicLink,
} from '../supabase_auth.js';
import { esc, showToast } from '../utils.js';

export async function renderLoginView(container, ctx) {
  const { state, navigate, refreshBootstrap } = ctx;
  const auth = state.auth || {};
  const groupName = state.settings?.group_name || auth.group_name || 'CLB Pickleball Giải pháp Bảo hiểm';
  const orgName = state.settings?.organization_name || auth.organization_name || 'Bộ phận Giải pháp Bảo hiểm • Techcombank';
  const isDemo = api.isDemoMode;
  const isConfigured = isDemo || Boolean(auth.configured);

  let sentEmail = '';
  let demoMagicToken = '';
  let cooldownSeconds = 0;
  let cooldownTimer = null;
  let localError = state.authError || '';
  state.authError = '';

  const startCooldown = (seconds = 60) => {
    cooldownSeconds = seconds;
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      cooldownSeconds -= 1;
      const resendBtn = document.getElementById('btn-resend-magic');
      if (cooldownSeconds <= 0) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
        if (resendBtn) {
          resendBtn.disabled = false;
          resendBtn.textContent = 'Gửi lại Magic Link';
        }
      } else if (resendBtn) {
        resendBtn.disabled = true;
        resendBtn.textContent = `Gửi lại sau ${cooldownSeconds}s`;
      }
    }, 1000);
  };

  const draw = () => {
    const currentOrigin = `${window.location.origin}${window.location.pathname}`;

    container.innerHTML = `
      <div class="auth-gate-wrap">
        <div class="card auth-gate-card">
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
                  <div>
                    <strong>Supabase Auth chưa được cấu hình trên máy chủ.</strong>
                    <p style="margin:6px 0 0">Hãy tạo file <code>.env</code> từ <code>.env.example</code> và thiết lập các biến sau rồi khởi động lại server:</p>
                    <pre class="auth-code-box">SUPABASE_URL=https://&lt;project-ref&gt;.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
ADMIN_EMAILS=quan.nm@techcombank.com.vn</pre>
                    <p class="text-xs text-muted" style="margin:8px 0 0">
                      Trong Supabase Dashboard → <strong>Authentication → URL Configuration</strong>, thêm Redirect URL:
                      <code>${esc(currentOrigin)}</code>
                    </p>
                  </div>
                </div>
              `
              : sentEmail
                ? `
                  <div class="auth-sent-box">
                    <div class="auth-sent-icon">✉️</div>
                    <h2 style="margin:0 0 6px;font-size:18px">Kiểm tra hộp thư của bạn!</h2>
                    <p class="text-sm text-muted" style="margin:0 0 14px">
                      Chúng tôi đã gửi <strong>Magic Link</strong> đăng nhập tới <strong>${esc(sentEmail)}</strong>.
                      Hãy mở email và bấm vào liên kết để vào ứng dụng (liên kết có hiệu lực trong 1 giờ).
                    </p>

                    ${
                      isDemo && demoMagicToken
                        ? `
                          <div class="callout callout-info text-xs mb-12">
                            🧪 <span><strong>Chế độ Demo:</strong> Không gửi email thật. Bấm nút bên dưới để mô phỏng việc bấm vào Magic Link trong email:</span>
                          </div>
                          <button type="button" class="btn btn-court btn-block mb-12" id="btn-demo-complete-magic">
                            ✨ Mở Magic Link (Demo) để đăng nhập ngay
                          </button>
                        `
                        : ''
                    }

                    <div class="btn-row" style="justify-content:center">
                      <button type="button" class="btn btn-outline btn-sm" id="btn-resend-magic" ${cooldownSeconds > 0 ? 'disabled' : ''}>
                        ${cooldownSeconds > 0 ? `Gửi lại sau ${cooldownSeconds}s` : 'Gửi lại Magic Link'}
                      </button>
                      <button type="button" class="btn btn-outline btn-sm" id="btn-change-email">Đổi email khác</button>
                    </div>
                  </div>
                `
                : `
                  <div class="auth-intro mb-12">
                    <div class="fw-700" style="font-size:16px">Đăng nhập bằng Email Magic Link</div>
                    <div class="text-sm text-muted" style="margin-top:3px">
                      Không cần mật khẩu hay mã PIN. Nhập email của bạn để nhận liên kết đăng nhập một chạm qua Supabase Auth.
                    </div>
                  </div>

                  <form id="magic-link-form" class="form-grid">
                    <div class="field">
                      <label for="login-email">Email thành viên *</label>
                      <input
                        id="login-email"
                        type="email"
                        class="input"
                        autocomplete="email"
                        placeholder="ten.ban@techcombank.com.vn"
                        required
                      />
                    </div>
                    <button type="submit" class="btn btn-court btn-block" id="btn-send-magic">
                      ${ICONS.sparkle} Gửi Magic Link đăng nhập
                    </button>
                  </form>

                  ${
                    isDemo
                      ? `
                        <div class="auth-demo-quick mt-16">
                          <div class="text-xs fw-700 text-muted mb-12">Hoặc chọn nhanh tài khoản Demo:</div>
                          <div class="btn-row">
                            <button type="button" class="btn btn-outline btn-xs" data-demo-email="quan.nm@techcombank.com.vn">🛡️ Admin (quan.nm@techcombank.com.vn)</button>
                            <button type="button" class="btn btn-outline btn-xs" data-demo-email="ha.tt@techcombank.com.vn">🏸 Thành viên (ha.tt@techcombank.com.vn)</button>
                          </div>
                        </div>
                      `
                      : ''
                  }
                `
          }

          <div class="callout callout-info mt-16 text-xs">
            🔒 <span>Toàn bộ lịch chơi, danh sách thành viên và quỹ CLB được bảo vệ bởi <strong>Supabase Auth</strong>. Khách mời vẫn có thể truy cập trực tiếp qua <strong>Liên kết mời</strong> do Admin chia sẻ.</span>
          </div>
        </div>
      </div>
    `;

    const emailInput = document.getElementById('login-email');
    if (emailInput) setTimeout(() => emailInput.focus(), 40);

    container.querySelectorAll('[data-demo-email]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('login-email');
        if (input) input.value = btn.dataset.demoEmail;
        document.getElementById('magic-link-form')?.requestSubmit();
      });
    });

    const handleSend = async (email) => {
      localError = '';
      if (isDemo) {
        const res = await api.post('/auth/demo-magic-link', { email });
        sentEmail = res.email || email;
        demoMagicToken = res.demo_access_token || '';
        startCooldown(10);
        showToast('Đã tạo Magic Link mẫu (Demo)!', 'success');
        draw();
        return;
      }

      await sendMagicLink(email);
      sentEmail = email;
      startCooldown(60);
      showToast('Đã gửi Magic Link tới email của bạn!', 'success');
      draw();
    };

    document.getElementById('magic-link-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('login-email');
      const submitBtn = document.getElementById('btn-send-magic');
      const email = (input?.value || '').trim().toLowerCase();
      if (!email) return;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang gửi Magic Link...';
      try {
        await handleSend(email);
      } catch (err) {
        localError = err.message || 'Không thể gửi Magic Link.';
        draw();
      }
    });

    document.getElementById('btn-resend-magic')?.addEventListener('click', async () => {
      if (!sentEmail || cooldownSeconds > 0) return;
      try {
        await handleSend(sentEmail);
      } catch (err) {
        localError = err.message || 'Không thể gửi lại Magic Link.';
        draw();
      }
    });

    document.getElementById('btn-change-email')?.addEventListener('click', () => {
      if (cooldownTimer) {
        clearInterval(cooldownTimer);
        cooldownTimer = null;
      }
      sentEmail = '';
      demoMagicToken = '';
      cooldownSeconds = 0;
      localError = '';
      draw();
    });

    document.getElementById('btn-demo-complete-magic')?.addEventListener('click', async () => {
      if (!demoMagicToken) return;
      try {
        const res = await api.post('/auth/supabase/session', { access_token: demoMagicToken });
        if (res.token) api.setToken(res.token);
        await refreshBootstrap();
        showToast(res.message || 'Đăng nhập thành công!', 'success');
        navigate(consumePostLoginRoute());
      } catch (err) {
        localError = err.message || 'Đăng nhập Demo thất bại.';
        draw();
      }
    });
  };

  draw();
}
