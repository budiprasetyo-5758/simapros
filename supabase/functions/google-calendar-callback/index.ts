import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  exchangeCodeForTokens,
  sanitizeAppOrigin,
  verifyOAuthState,
} from "../_shared/googleCalendar.ts";

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location } });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const appUrl = sanitizeAppOrigin(
    Deno.env.get("APP_URL"),
    "https://simapros.my.id",
  );
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const state = url.searchParams.get("state") ?? "";

  const secret = Deno.env.get("GOOGLE_OAUTH_STATE_SECRET") ||
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const verified = await verifyOAuthState(state, secret);
  if (!verified) {
    return new Response("Sesi OAuth tidak valid atau sudah kedaluwarsa.", {
      status: 400,
    });
  }

  const origin = sanitizeAppOrigin(verified.origin, appUrl);
  if (error) {
    const reason = error === "access_denied" ? "denied" : "error";
    return redirect(`${origin}/profile?gcal=${reason}`);
  }
  if (!code) return redirect(`${origin}/profile?gcal=error`);

  try {
    const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
    const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const redirectUri = Deno.env.get("GOOGLE_REDIRECT_URI") ||
      `${supabaseUrl}/functions/v1/google-calendar-callback`;
    if (!clientId || !clientSecret) {
      throw new Error("GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diatur.");
    }

    const tokens = await exchangeCodeForTokens(
      { clientId, clientSecret, redirectUri },
      code,
    );
    const db = createClient(
      supabaseUrl,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    let refreshToken = tokens.refresh_token ?? null;
    if (!refreshToken) {
      const { data: existing } = await db
        .from("google_calendar_tokens")
        .select("refresh_token")
        .eq("user_id", verified.userId)
        .maybeSingle();
      refreshToken = existing?.refresh_token ?? null;
    }
    if (!refreshToken) {
      throw new Error(
        "Google tidak memberikan refresh token. Cabut akses aplikasi di akun Google lalu coba hubungkan lagi.",
      );
    }

    const expiry = new Date(
      Date.now() + (tokens.expires_in ?? 3600) * 1000,
    ).toISOString();
    const { error: upsertError } = await db
      .from("google_calendar_tokens")
      .upsert({
        user_id: verified.userId,
        access_token: tokens.access_token,
        refresh_token: refreshToken,
        token_expiry: expiry,
        is_gcal_connected: true,
      }, { onConflict: "user_id" });
    if (upsertError) throw upsertError;

    return redirect(`${origin}/profile?gcal=connected`);
  } catch (e) {
    console.error("[gcal-callback] Error:", e);
    return redirect(`${origin}/profile?gcal=error`);
  }
});
