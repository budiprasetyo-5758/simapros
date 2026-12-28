import { corsHeaders, type EdgeAuth, json, requireUser } from "../_shared/edgeAuth.ts";
import {
  buildCalendarEvent,
  fetchWithRetry,
  GoogleAuthError,
  isTokenExpired,
  refreshGoogleAccessToken,
} from "../_shared/googleCalendar.ts";

type Db = EdgeAuth["db"];

const CALENDAR_API =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";

interface TokenRow {
  access_token: string | null;
  refresh_token: string | null;
  token_expiry: string | null;
  is_gcal_connected: boolean;
}

interface MeetingRow {
  id: string;
  project_id?: string | null;
  title: string;
  description: string | null;
  meeting_date: string;
  meeting_time: string | null;
  google_calendar_event_id: string | null;
  created_by?: string;
  projectTitle?: string | null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function appUrl(): string {
  return (Deno.env.get("APP_URL") || "https://simapros.my.id").replace(
    /\/+$/,
    "",
  );
}

function toMeetingRow(data: Record<string, unknown>): MeetingRow {
  const joinedProject = Array.isArray(data.project)
    ? data.project[0]
    : data.project;
  return {
    ...data,
    projectTitle: (joinedProject as { title?: string } | undefined)?.title ??
      null,
  } as unknown as MeetingRow;
}

async function userIsSuperAdmin(db: Db, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "super_admin")
    .limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}

async function markDisconnected(db: Db, userId: string): Promise<void> {
  const { error } = await db
    .from("google_calendar_tokens")
    .upsert({
      user_id: userId,
      access_token: null,
      refresh_token: null,
      token_expiry: null,
      is_gcal_connected: false,
    }, { onConflict: "user_id" });
  if (error) console.error("[sync-gcal-event] Failed to clear tokens:", error);
}

function oauthConfig() {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diatur.");
  }
  return { clientId, clientSecret };
}

async function getAccessToken(
  db: Db,
  userId: string,
  tokenRow: TokenRow,
): Promise<string | null> {
  if (!tokenRow.is_gcal_connected) return null;
  if (tokenRow.access_token && !isTokenExpired(tokenRow.token_expiry)) {
    return tokenRow.access_token;
  }
  if (!tokenRow.refresh_token) {
    await markDisconnected(db, userId);
    return null;
  }

  try {
    const refreshed = await refreshGoogleAccessToken(
      oauthConfig(),
      tokenRow.refresh_token,
    );
    const expiry = new Date(
      Date.now() + (refreshed.expires_in ?? 3600) * 1000,
    ).toISOString();
    const updates: Record<string, unknown> = {
      access_token: refreshed.access_token,
      token_expiry: expiry,
    };
    if (refreshed.refresh_token) {
      updates.refresh_token = refreshed.refresh_token;
    }
    const { error } = await db
      .from("google_calendar_tokens")
      .update(updates)
      .eq("user_id", userId);
    if (error) console.error("[sync-gcal-event] Failed to save tokens:", error);
    return refreshed.access_token;
  } catch (e) {
    if (e instanceof GoogleAuthError && e.code === "invalid_grant") {
      // User revoked access in Google settings; drop credentials so UI shows disconnected.
      await markDisconnected(db, userId);
      console.warn("[sync-gcal-event] Token revoked for user:", userId);
      return null;
    }
    throw e;
  }
}

async function resolveAccessToken(
  db: Db,
  userId: string,
): Promise<{ accessToken: string } | { skipped: true; reason: string }> {
  const { data: tokenRow, error: tokenError } = await db
    .from("google_calendar_tokens")
    .select(
      "access_token, refresh_token, token_expiry, is_gcal_connected",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (tokenError) throw tokenError;
  if (!tokenRow?.is_gcal_connected) {
    return { skipped: true, reason: "not_connected" };
  }

  const accessToken = await getAccessToken(db, userId, tokenRow as TokenRow);
  if (!accessToken) return { skipped: true, reason: "token_revoked" };
  return { accessToken };
}

interface UpsertResult {
  ok: boolean;
  eventId?: string | null;
  status?: number;
  detail?: string;
}

async function upsertGoogleEvent(
  accessToken: string,
  meeting: MeetingRow,
  baseUrl: string,
): Promise<UpsertResult> {
  const eventBody = buildCalendarEvent(meeting, baseUrl);
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  };
  const existingId = meeting.google_calendar_event_id;

  let res: Response;
  if (existingId) {
    res = await fetchWithRetry(
      `${CALENDAR_API}/${encodeURIComponent(existingId)}`,
      { method: "PUT", headers, body: JSON.stringify(eventBody) },
    );
    // Event was removed manually in Google Calendar: recreate it.
    if (res.status === 404 || res.status === 410) {
      res = await fetchWithRetry(CALENDAR_API, {
        method: "POST",
        headers,
        body: JSON.stringify(eventBody),
      });
    }
  } else {
    res = await fetchWithRetry(CALENDAR_API, {
      method: "POST",
      headers,
      body: JSON.stringify(eventBody),
    });
  }

  if (!res.ok) {
    return { ok: false, status: res.status, detail: await res.text() };
  }

  const event = await res.json();
  return {
    ok: true,
    eventId: typeof event?.id === "string" ? event.id : null,
  };
}

async function syncOneUpsert(
  db: Db,
  userId: string,
  accessToken: string,
  meeting: MeetingRow,
  baseUrl: string,
): Promise<
  { ok: true; eventId: string | null } | {
    ok: false;
    error: string;
    unauthorized?: boolean;
  }
> {
  const result = await upsertGoogleEvent(accessToken, meeting, baseUrl);
  if (!result.ok) {
    const status = result.status ?? 0;
    if (status === 401) await markDisconnected(db, userId);
    console.error(
      "[sync-gcal-event] Google error:",
      status,
      result.detail,
    );
    return {
      ok: false,
      error: `Google Calendar ${status}`,
      unauthorized: status === 401,
    };
  }

  if (result.eventId && result.eventId !== meeting.google_calendar_event_id) {
    const { error } = await db
      .from("meetings")
      .update({ google_calendar_event_id: result.eventId })
      .eq("id", meeting.id);
    if (error) {
      console.error("[sync-gcal-event] Failed to save event ID:", error);
    }
  }
  return { ok: true, eventId: result.eventId ?? null };
}

async function syncAllMeetings(
  db: Db,
  userId: string,
  accessToken: string,
  baseUrl: string,
): Promise<Response> {
  const isSuperAdmin = await userIsSuperAdmin(db, userId);
  let query = db
    .from("meetings")
    .select(
      "id, title, description, meeting_date, meeting_time, project_id, google_calendar_event_id, created_by, project:project_id(title)",
    );
  if (!isSuperAdmin) query = query.eq("created_by", userId);

  const { data, error } = await query;
  if (error) throw error;

  const meetings = (data ?? []).map((row) =>
    toMeetingRow(row as Record<string, unknown>)
  );
  let synced = 0;
  let disconnected = false;
  const errors: string[] = [];

  // Google rate-limits bursts, so pace batches below the per-minute quota.
  const batchSize = 2;
  for (let i = 0; i < meetings.length; i += batchSize) {
    const batch = meetings.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (meeting) => {
        try {
          const result = await syncOneUpsert(
            db,
            userId,
            accessToken,
            meeting,
            baseUrl,
          );
          if (!result.ok) {
            return {
              ok: false as const,
              title: meeting.title,
              error: result.error,
              unauthorized: result.unauthorized,
            };
          }
          return { ok: true as const };
        } catch (e) {
          return {
            ok: false as const,
            title: meeting.title,
            error: e instanceof Error ? e.message : String(e),
            unauthorized: false,
          };
        }
      }),
    );

    for (const result of results) {
      if (result.ok) synced++;
      else {
        if (result.unauthorized) disconnected = true;
        errors.push(`${result.title}: ${result.error}`);
      }
    }
    if (disconnected) break;
    if (i + batchSize < meetings.length) await sleep(300);
  }

  if (disconnected) {
    return json({
      ok: false,
      action: "sync_all",
      synced,
      total: meetings.length,
      error:
        "Koneksi Google Calendar dicabut. Hubungkan ulang di halaman Profil.",
    });
  }

  return json({
    ok: true,
    action: "sync_all",
    synced,
    total: meetings.length,
    ...(errors.length
      ? { errors: errors.slice(0, 10), errorCount: errors.length }
      : {}),
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireUser(req);
  if (auth instanceof Response) return auth;

  try {
    const body = await req.json();
    const action = body?.action;
    if (
      action !== "create" && action !== "update" && action !== "delete" &&
      action !== "sync_all"
    ) {
      return json({ error: "Aksi sync tidak valid." }, 400);
    }

    const tokenResult = await resolveAccessToken(auth.db, auth.userId);
    if ("skipped" in tokenResult) {
      return json({ ok: true, skipped: true, reason: tokenResult.reason });
    }
    const { accessToken } = tokenResult;
    const baseUrl = appUrl();

    if (action === "sync_all") {
      return await syncAllMeetings(
        auth.db,
        auth.userId,
        accessToken,
        baseUrl,
      );
    }

    let meeting: MeetingRow | null = null;
    if (action === "delete") {
      meeting = (body.meeting ?? null) as MeetingRow | null;
    } else {
      const meetingId = typeof body.meetingId === "string"
        ? body.meetingId
        : null;
      if (!meetingId) return json({ error: "meetingId diperlukan." }, 400);

      const { data, error } = await auth.db
        .from("meetings")
        .select(
          "id, title, description, meeting_date, meeting_time, project_id, google_calendar_event_id, created_by, project:project_id(title)",
        )
        .eq("id", meetingId)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        return json({ ok: true, skipped: true, reason: "meeting_not_found" });
      }
      if (
        data.created_by !== auth.userId &&
        !(await userIsSuperAdmin(auth.db, auth.userId))
      ) {
        return json({ error: "Akses ditolak." }, 403);
      }
      meeting = toMeetingRow(data as Record<string, unknown>);
    }

    if (!meeting) {
      return json({ ok: true, skipped: true, reason: "meeting_not_found" });
    }

    if (action === "delete") {
      const eventId = meeting.google_calendar_event_id;
      if (!eventId) {
        return json({ ok: true, skipped: true, reason: "no_event" });
      }
      const res = await fetchWithRetry(
        `${CALENDAR_API}/${encodeURIComponent(eventId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (res.ok || res.status === 404 || res.status === 410) {
        return json({ ok: true, action, eventId });
      }
      if (res.status === 401) {
        await markDisconnected(auth.db, auth.userId);
      }
      console.error(
        "[sync-gcal-event] Delete failed:",
        res.status,
        await res.text(),
      );
      return json({ ok: false, error: `Google Calendar ${res.status}` }, 502);
    }

    const result = await syncOneUpsert(
      auth.db,
      auth.userId,
      accessToken,
      meeting,
      baseUrl,
    );
    if (!result.ok) {
      return json({ ok: false, error: result.error }, 502);
    }
    return json({ ok: true, action, eventId: result.eventId });
  } catch (e) {
    console.error("[sync-gcal-event] Fatal error:", e);
    return json({
      error: e instanceof Error ? e.message : String(e),
    }, 500);
  }
});
