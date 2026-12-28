import { corsHeaders, json, requireUser } from "../_shared/edgeAuth.ts";
import {
  buildGoogleAuthUrl,
  createOAuthState,
  sanitizeAppOrigin,
} from "../_shared/googleCalendar.ts";

function oauthConfig() {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const redirectUri = Deno.env.get("GOOGLE_REDIRECT_URI") ||
    `${supabaseUrl}/functions/v1/google-calendar-callback`;

  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diatur.");
  }
  return { clientId, clientSecret, redirectUri };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  try {
    const body = req.method === "POST"
      ? await req.json().catch(() => ({}))
      : {};
    const action = body.action ?? "status";

    if (action === "status") {
      const { data, error } = await auth.db
        .from("google_calendar_tokens")
        .select("is_gcal_connected, token_expiry")
        .eq("user_id", auth.userId)
        .maybeSingle();
      if (error) throw error;
      return json({
        connected: Boolean(data?.is_gcal_connected),
        tokenExpiry: data?.token_expiry ?? null,
      });
    }

    if (action === "connect") {
      const config = oauthConfig();
      const fallbackOrigin = sanitizeAppOrigin(
        Deno.env.get("APP_URL"),
        new URL(req.url).origin,
      );
      const origin = sanitizeAppOrigin(
        body.origin ?? req.headers.get("origin"),
        fallbackOrigin,
      );
      const secret = Deno.env.get("GOOGLE_OAUTH_STATE_SECRET") ||
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const state = await createOAuthState(auth.userId, origin, secret);
      return json({ url: buildGoogleAuthUrl(config, state) });
    }

    if (action === "disconnect") {
      const { data: tokenRow } = await auth.db
        .from("google_calendar_tokens")
        .select("refresh_token")
        .eq("user_id", auth.userId)
        .maybeSingle();

      // Best effort: revoke at Google so the stored refresh token is useless.
      if (tokenRow?.refresh_token) {
        try {
          await fetch(
            `https://oauth2.googleapis.com/revoke?token=${
              encodeURIComponent(tokenRow.refresh_token)
            }`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/x-www-form-urlencoded",
              },
            },
          );
        } catch (e) {
          console.error("[gcal-oauth] Revoke failed:", e);
        }
      }

      const { error } = await auth.db
        .from("google_calendar_tokens")
        .upsert({
          user_id: auth.userId,
          access_token: null,
          refresh_token: null,
          token_expiry: null,
          is_gcal_connected: false,
        }, { onConflict: "user_id" });
      if (error) throw error;
      return json({ connected: false });
    }

    return json({ error: "Aksi tidak dikenal." }, 400);
  } catch (e) {
    console.error("[gcal-oauth] Error:", e);
    return json({
      error: e instanceof Error ? e.message : String(e),
    }, 500);
  }
});
