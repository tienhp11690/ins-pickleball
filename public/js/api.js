import { handleDemoRequest, isDemoForced } from './demo_adapter.js';
import { handleSupabaseRequest } from './supabase_adapter.js';
import { initSupabaseAuth } from './supabase_auth.js';
import { SUPABASE_PUBLIC_CONFIG } from './supabase_config.js';

const TOKEN_KEY = 'tcb_pb_session_token';

function isLocalForced() {
  return new URLSearchParams(window.location.search).get('local') === '1';
}

function hasPublicSupabaseConfig() {
  return Boolean(
    SUPABASE_PUBLIC_CONFIG?.supabaseUrl &&
      SUPABASE_PUBLIC_CONFIG?.publishableKey &&
      !SUPABASE_PUBLIC_CONFIG.supabaseUrl.includes('your-project-ref')
  );
}

class ApiClient {
  constructor() {
    this.isDemoMode = false;
    this.isSupabaseDirect = false;
    this.token = sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '';
    this.onUnauthorized = null;
  }

  setToken(token) {
    this.token = token || '';
    if (this.token) {
      sessionStorage.setItem(TOKEN_KEY, this.token);
      localStorage.setItem(TOKEN_KEY, this.token);
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
    }
  }

  async _activateSupabaseDirect() {
    await initSupabaseAuth({
      configured: true,
      supabase_url: SUPABASE_PUBLIC_CONFIG.supabaseUrl,
      supabase_publishable_key: SUPABASE_PUBLIC_CONFIG.publishableKey,
      allow_signup: SUPABASE_PUBLIC_CONFIG.allowSignup !== false,
    });
    this.isSupabaseDirect = true;
    this.isDemoMode = false;
    return 'supabase';
  }

  async detectMode() {
    if (isDemoForced()) {
      this.isDemoMode = true;
      this.isSupabaseDirect = false;
      return 'demo';
    }

    // Prefer Serverless Supabase Direct Mode when configured (works on Vercel / Cloudflare Pages / GitHub Pages & localhost)
    if (!isLocalForced() && SUPABASE_PUBLIC_CONFIG.useSupabaseDirect && hasPublicSupabaseConfig()) {
      try {
        return await this._activateSupabaseDirect();
      } catch {
        // Fall through to local Dart backend probe if CDN blocked
      }
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch('./api/health', {
        method: 'GET',
        credentials: 'same-origin',
        signal: controller.signal,
      });
      clearTimeout(timer);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        this.isDemoMode = false;
        this.isSupabaseDirect = false;
        return 'live';
      }
    } catch {
      // No Dart backend running (static host like Vercel / Cloudflare Pages / GitHub Pages)
    }

    if (hasPublicSupabaseConfig()) {
      try {
        return await this._activateSupabaseDirect();
      } catch {
        // Fall back to Demo mode if offline
      }
    }

    this.isDemoMode = true;
    this.isSupabaseDirect = false;
    return 'demo';
  }

  async request(method, path, body = null) {
    if (this.isDemoMode) {
      return handleDemoRequest(method, path, body, this.token);
    }

    if (this.isSupabaseDirect) {
      try {
        return await handleSupabaseRequest(method, path, body);
      } catch (err) {
        if (err?.status === 401 && typeof this.onUnauthorized === 'function') {
          this.onUnauthorized(path, err.data);
        }
        throw err;
      }
    }

    const headers = { Accept: 'application/json' };
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const res = await fetch(`./api${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body !== null ? JSON.stringify(body) : undefined,
    });

    const contentType = res.headers.get('content-type') || '';
    let data = null;
    if (contentType.includes('application/json')) {
      data = await res.json();
    } else {
      const txt = await res.text();
      data = { error: txt || `Lỗi HTTP ${res.status}` };
    }

    if (!res.ok) {
      if (res.status === 401 && typeof this.onUnauthorized === 'function') {
        this.onUnauthorized(path, data);
      }
      const err = new Error(data?.error || `Yêu cầu thất bại (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  get(path) {
    return this.request('GET', path);
  }
  post(path, body = {}) {
    return this.request('POST', path, body);
  }
  put(path, body = {}) {
    return this.request('PUT', path, body);
  }
  del(path) {
    return this.request('DELETE', path);
  }

  getMediaUrl(relativeOrAbsoluteUrl) {
    if (!relativeOrAbsoluteUrl) return null;
    const str = String(relativeOrAbsoluteUrl);
    if (str.startsWith('http://') || str.startsWith('https://') || str.startsWith('data:')) {
      return str;
    }
    if (this.isDemoMode) {
      return str;
    }
    return `.${str}`;
  }
}

export const api = new ApiClient();
