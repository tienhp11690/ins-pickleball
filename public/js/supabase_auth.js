// Supabase Auth browser client (Passwordless Email Magic Link + PKCE/Implicit callback support)
// Uses pinned @supabase/supabase-js@2.120.1 with publishable key only (NEVER secret/service_role key).

const SUPABASE_JS_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
const POST_LOGIN_ROUTE_KEY = 'tcb_pb_post_login_route';

let supabaseClient = null;
let initializedKey = '';
let authConfigState = {
  configured: false,
  supabase_url: '',
  supabase_publishable_key: '',
  allow_signup: true,
};

export function getAuthConfig() {
  return authConfigState;
}

export function savePostLoginRoute(hash) {
  if (typeof hash !== 'string') return;
  const trimmed = hash.trim();
  if (!trimmed.startsWith('#/') || trimmed.startsWith('#/login') || trimmed.startsWith('#/invite/')) {
    return;
  }
  sessionStorage.setItem(POST_LOGIN_ROUTE_KEY, trimmed);
}

export function consumePostLoginRoute() {
  const saved = sessionStorage.getItem(POST_LOGIN_ROUTE_KEY) || '';
  sessionStorage.removeItem(POST_LOGIN_ROUTE_KEY);
  if (saved.startsWith('#/') && !saved.startsWith('#/login')) {
    return saved;
  }
  return '#/';
}

export async function initSupabaseAuth(authConfig) {
  authConfigState = {
    configured: Boolean(authConfig?.configured),
    supabase_url: (authConfig?.supabase_url || '').trim(),
    supabase_publishable_key: (authConfig?.supabase_publishable_key || '').trim(),
    allow_signup: authConfig?.allow_signup !== false,
  };

  if (!authConfigState.configured || !authConfigState.supabase_url || !authConfigState.supabase_publishable_key) {
    supabaseClient = null;
    initializedKey = '';
    return null;
  }

  const nextKey = `${authConfigState.supabase_url}|${authConfigState.supabase_publishable_key}`;
  if (supabaseClient && initializedKey === nextKey) {
    return supabaseClient;
  }

  const { createClient } = await import(SUPABASE_JS_CDN);
  supabaseClient = createClient(
    authConfigState.supabase_url,
    authConfigState.supabase_publishable_key,
    {
      auth: {
        flowType: 'pkce',
        autoRefreshToken: true,
        persistSession: true,
        // Handled explicitly before hash-router executes so #access_token=... is never overwritten by #/
        detectSessionInUrl: false,
      },
    }
  );
  initializedKey = nextKey;
  return supabaseClient;
}

export function getSupabaseClient() {
  return supabaseClient;
}

/**
 * Builds the redirect URL sent to Supabase for Magic Link callbacks.
 * Uses origin + pathname (without hash) so Supabase appends ?code=... or #access_token=... cleanly.
 */
export function buildMagicLinkRedirectUrl() {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}`;
}

/**
 * Signs in instantly via Email + PIN or Profile ID + PIN using the `pin-auth` Edge Function.
 * Zero SMTP emails sent; receives a real signed Supabase Auth session so all Postgres RLS policies apply.
 */
export async function signInWithPin({ memberId = null, email = '', pin = '' } = {}) {
  if (!supabaseClient || !authConfigState.supabase_url || !authConfigState.supabase_publishable_key) {
    throw new Error('Supabase Auth chưa được cấu hình.');
  }
  const cleanPin = String(pin || '').trim();
  if (!/^\d{4,6}$/.test(cleanPin)) {
    throw new Error('Mã PIN phải gồm 4 đến 6 chữ số.');
  }

  const payload = { pin: cleanPin };
  if (memberId != null && memberId !== '') {
    payload.member_id = Number(memberId);
  } else {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Vui lòng nhập địa chỉ email hợp lệ.');
    }
    payload.email = cleanEmail;
  }

  const res = await fetch(`${authConfigState.supabase_url}/functions/v1/pin-auth`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: authConfigState.supabase_publishable_key,
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || `Đăng nhập thất bại (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  if (!data?.session?.access_token || !data?.session?.refresh_token) {
    throw new Error('Không nhận được phiên đăng nhập từ máy chủ.');
  }

  const { error: setErr } = await supabaseClient.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (setErr) {
    throw new Error(translateSupabaseAuthError(setErr.message));
  }

  return data;
}

/**
 * Sends a passwordless Email Magic Link via Supabase Auth (`signInWithOtp`).
 */
export async function sendMagicLink(email) {
  if (!supabaseClient) {
    throw new Error('Supabase Auth chưa được cấu hình trên máy chủ.');
  }
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Vui lòng nhập địa chỉ email hợp lệ.');
  }

  const { error } = await supabaseClient.auth.signInWithOtp({
    email: cleanEmail,
    options: {
      shouldCreateUser: authConfigState.allow_signup,
      emailRedirectTo: buildMagicLinkRedirectUrl(),
    },
  });

  if (error) {
    throw new Error(translateSupabaseAuthError(error.message));
  }
  return { email: cleanEmail };
}

/**
 * Processes Magic Link redirect callbacks BEFORE the SPA hash router runs.
 * Supports:
 * 1. PKCE query code: `?code=...`
 * 2. PKCE email template token_hash: `?token_hash=...&type=email|magiclink`
 * 3. Implicit hash tokens: `#access_token=...&refresh_token=...`
 * 4. Auth errors in query or hash: `?error=...` or `#error=...`
 */
export async function handleAuthCallbackIfPresent() {
  const searchParams = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash || '';
  const hashLooksLikeAuthCallback =
    rawHash.includes('access_token=') ||
    rawHash.includes('refresh_token=') ||
    rawHash.includes('error_description=') ||
    rawHash.startsWith('#error=');

  const hashParams = hashLooksLikeAuthCallback
    ? new URLSearchParams(rawHash.replace(/^#/, ''))
    : new URLSearchParams();

  const authError =
    searchParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error_description') ||
    hashParams.get('error');

  if (authError) {
    cleanAuthUrlParams();
    return {
      handled: true,
      accessToken: null,
      error: translateSupabaseAuthError(authError),
    };
  }

  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const otpType = searchParams.get('type') || 'email';
  const implicitAccessToken = hashParams.get('access_token');
  const implicitRefreshToken = hashParams.get('refresh_token');

  if (!code && !tokenHash && !implicitAccessToken) {
    return { handled: false, accessToken: null, error: null };
  }

  if (!supabaseClient) {
    cleanAuthUrlParams();
    return {
      handled: true,
      accessToken: null,
      error: 'Không thể xác thực Magic Link vì Supabase Auth chưa được cấu hình.',
    };
  }

  try {
    let session = null;

    if (code) {
      const { data, error } = await supabaseClient.auth.exchangeCodeForSession(code);
      if (error) throw error;
      session = data?.session || null;
    } else if (tokenHash) {
      const { data, error } = await supabaseClient.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });
      if (error) throw error;
      session = data?.session || null;
    } else if (implicitAccessToken && implicitRefreshToken) {
      const { data, error } = await supabaseClient.auth.setSession({
        access_token: implicitAccessToken,
        refresh_token: implicitRefreshToken,
      });
      if (error) throw error;
      session = data?.session || null;
    } else if (implicitAccessToken) {
      session = { access_token: implicitAccessToken };
    }

    cleanAuthUrlParams();
    if (!session?.access_token) {
      return {
        handled: true,
        accessToken: null,
        error: 'Liên kết đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng yêu cầu Magic Link mới.',
      };
    }

    return { handled: true, accessToken: session.access_token, error: null };
  } catch (err) {
    cleanAuthUrlParams();
    return {
      handled: true,
      accessToken: null,
      error: translateSupabaseAuthError(err?.message || 'Xác thực Magic Link thất bại.'),
    };
  }
}

export async function getExistingSupabaseAccessToken() {
  if (!supabaseClient) return null;
  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) return null;
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

export function subscribeSupabaseAuthChanges(callback) {
  if (!supabaseClient) return () => {};
  const { data } = supabaseClient.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return () => data?.subscription?.unsubscribe?.();
}

export async function signOutSupabase() {
  if (!supabaseClient) return;
  try {
    await supabaseClient.auth.signOut();
  } catch {
    // Ignore local sign-out errors if offline
  }
}

function cleanAuthUrlParams() {
  const url = new URL(window.location.href);
  for (const key of ['code', 'token_hash', 'type', 'error', 'error_code', 'error_description']) {
    url.searchParams.delete(key);
  }
  const cleanSearch = url.searchParams.toString();
  const nextUrl = `${url.pathname}${cleanSearch ? `?${cleanSearch}` : ''}#/`;
  window.history.replaceState({}, document.title, nextUrl);
}

function translateSupabaseAuthError(message) {
  const m = String(message || '').trim();
  const lower = m.toLowerCase();
  if (lower.includes('rate limit') || lower.includes('security purposes') || lower.includes('once every')) {
    return 'Bạn vừa yêu cầu Magic Link. Vui lòng chờ 60 giây trước khi gửi lại.';
  }
  if (lower.includes('expired') || lower.includes('otp_expired')) {
    return 'Liên kết Magic Link đã hết hạn hoặc đã được sử dụng. Vui lòng yêu cầu liên kết mới.';
  }
  if (lower.includes('signups not allowed')) {
    return 'Email này chưa được đăng ký trong hệ thống. Vui lòng liên hệ Admin CLB.';
  }
  if (lower.includes('redirect_to') || lower.includes('redirect url')) {
    return 'URL chuyển hướng chưa được khai báo trong Supabase Dashboard → Authentication → URL Configuration.';
  }
  return m || 'Đăng nhập Supabase thất bại. Vui lòng thử lại.';
}
