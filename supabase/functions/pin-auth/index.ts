import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: "Thiếu cấu hình môi trường Edge Function." }, 500);
    }

    const body = await req.json().catch(() => ({}));
    const memberId = body?.member_id != null && body.member_id !== ""
      ? Number(body.member_id)
      : null;
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : null;
    const pin = typeof body?.pin === "string" ? body.pin.trim() : "";

    const forwarded = req.headers.get("x-forwarded-for") || "";
    const clientIp = forwarded.split(",")[0]?.trim() || "0.0.0.0";

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: verifyRes, error: rpcErr } = await supabaseAdmin.rpc(
      "service_verify_pin_login",
      {
        p_member_id: Number.isFinite(memberId) ? memberId : null,
        p_email: email || null,
        p_pin: pin,
        p_ip: clientIp,
      },
    );

    if (rpcErr) {
      return jsonResponse({ error: rpcErr.message || "Lỗi xác minh PIN." }, 500);
    }
    if (!verifyRes?.ok) {
      return jsonResponse(
        {
          error: verifyRes?.message || "Mã PIN không đúng.",
          locked: Boolean(verifyRes?.locked),
          remaining_attempts: verifyRes?.remaining_attempts ?? null,
          retry_after_seconds: verifyRes?.retry_after_seconds ?? null,
        },
        Number(verifyRes?.status || 401),
      );
    }

    let authEmail = typeof verifyRes.email === "string" && verifyRes.email.includes("@")
      ? verifyRes.email.trim().toLowerCase()
      : `member-${verifyRes.member_id}@pickleball.local`;

    if (verifyRes.auth_user_id) {
      const { data: existingUser } = await supabaseAdmin.auth.admin.getUserById(
        verifyRes.auth_user_id,
      );
      if (existingUser?.user?.email) {
        authEmail = existingUser.user.email;
      }
    }

    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: authEmail,
    });

    if (linkErr || !linkData?.properties?.hashed_token || !linkData?.user?.id) {
      return jsonResponse(
        { error: linkErr?.message || "Không thể khởi tạo phiên Supabase Auth." },
        500,
      );
    }

    if (!verifyRes.auth_user_id || verifyRes.auth_user_id !== linkData.user.id) {
      await supabaseAdmin
        .from("members")
        .update({ auth_user_id: linkData.user.id, updated_at: new Date().toISOString() })
        .eq("id", verifyRes.member_id);
    }

    const supabaseAnon = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: otpData, error: otpErr } = await supabaseAnon.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: "magiclink",
    });

    if (otpErr || !otpData?.session?.access_token || !otpData?.session?.refresh_token) {
      return jsonResponse(
        { error: otpErr?.message || "Không thể cấp phiên đăng nhập." },
        500,
      );
    }

    return jsonResponse({
      session: {
        access_token: otpData.session.access_token,
        refresh_token: otpData.session.refresh_token,
        expires_at: otpData.session.expires_at,
      },
      member_id: verifyRes.member_id,
      full_name: verifyRes.full_name,
      role: verifyRes.role,
      message: `Đăng nhập thành công. Xin chào ${verifyRes.full_name}!`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Đã xảy ra lỗi hệ thống.";
    return jsonResponse({ error: message }, 500);
  }
});
