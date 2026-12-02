import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// The gateway only proves the caller sent a valid JWT (users get one, but so
// does the public anon key), so the role has to be checked here.
async function requireSuperAdmin(
  req: Request,
): Promise<Response | { email: string }> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Unauthorized" }, 401);

  const admin = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
  const { data: { user }, error } = await admin.auth.getUser(token);
  if (error || !user) return json({ error: "Unauthorized" }, 401);

  const { data: roles, error: roleError } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id)
    .eq("role", "super_admin");
  if (roleError) {
    console.error("[sync-gcal] Role check failed:", roleError);
    return json({ error: "Gagal memeriksa hak akses." }, 500);
  }
  if (!roles?.length) {
    return json({ error: "Akses hanya untuk super admin." }, 403);
  }
  if (!user.email) return json({ error: "Unauthorized" }, 401);
  return { email: user.email };
}

interface ServiceAccountKey {
  client_email: string;
  private_key: string;
  token_uri: string;
}

function base64UrlEncode(str: string): string {
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function getAccessToken(
  serviceAccount: ServiceAccountKey,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/calendar",
      aud: serviceAccount.token_uri || "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    }),
  );

  const textEncoder = new TextEncoder();
  const signingInput = `${header}.${payload}`;

  // Clean PEM key safely (handles both real newlines and escaped \n)
  const pemContents = serviceAccount.private_key
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\\n/g, "")
    .replace(/\s+/g, "");

  const binaryKey = Uint8Array.from(atob(pemContents), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    textEncoder.encode(signingInput),
  );

  const base64Signature = btoa(
    String.fromCharCode(...new Uint8Array(signature)),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const jwt = `${signingInput}.${base64Signature}`;

  const tokenRes = await fetch(
    serviceAccount.token_uri || "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
    },
  );

  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) {
    throw new Error(`Failed to get access token: ${JSON.stringify(tokenData)}`);
  }
  return tokenData.access_token;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Google returns 403 rateLimitExceeded for bursts, not only 429.
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 4,
): Promise<Response> {
  let res = await fetch(url, init);
  for (let i = 1; i < attempts; i++) {
    let reason = "";
    if (res.status === 403) {
      try {
        const body = JSON.parse(await res.clone().text());
        reason = body?.error?.errors?.[0]?.reason ?? "";
      } catch {
        // Non-JSON response; do not retry.
      }
    }
    const retryable = res.status === 429 || res.status >= 500 ||
      reason === "rateLimitExceeded" || reason === "userRateLimitExceeded" ||
      reason === "quotaExceeded";
    if (!retryable) break;
    await sleep(1000 * 2 ** (i - 1));
    res = await fetch(url, init);
  }
  return res;
}

// Helper to run async tasks in controlled batches (prevents Google API rate limits & Edge Function Timeout)
async function processInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>,
  delayMs = 0,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const batchResults = await Promise.all(batch.map(fn));
    results.push(...batchResults);
    if (delayMs > 0 && i + batchSize < items.length) await sleep(delayMs);
  }
  return results;
}

// Reader access is enough to open the calendar; 409 means it is already shared.
// Returns an empty string on success, otherwise the reason it failed.
async function shareCalendarWith(
  email: string,
  calendarId: string,
): Promise<string> {
  const serviceAccountJson = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_KEY");
  if (!serviceAccountJson) return "GOOGLE_SERVICE_ACCOUNT_KEY belum diisi";

  try {
    const accessToken = await getAccessToken(JSON.parse(serviceAccountJson));
    const res = await fetchWithRetry(
      `https://www.googleapis.com/calendar/v3/calendars/${
        encodeURIComponent(calendarId)
      }/acl`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role: "reader",
          scope: { type: "user", value: email },
        }),
      },
    );
    if (res.ok || res.status === 409) return "";
    const detail = await res.text();
    console.error("[sync-gcal] Share calendar failed:", res.status, detail);
    return res.status === 403
      ? "Service account belum punya izin mengatur akses kalender."
      : `Gagal membagikan kalender (${res.status}).`;
  } catch (e) {
    console.error("[sync-gcal] Share calendar error:", e);
    return e instanceof Error ? e.message : String(e);
  }
}

// Needed by the calendar owner to give the service account access rights.
function serviceAccountEmail(): string {
  try {
    return JSON.parse(Deno.env.get("GOOGLE_SERVICE_ACCOUNT_KEY") ?? "{}")
      .client_email ?? "";
  } catch {
    return "";
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireSuperAdmin(req);
  if (auth instanceof Response) return auth;

  // GET = return calendar URL
  if (req.method === "GET") {
    const calendarId = Deno.env.get("GOOGLE_CALENDAR_ID");
    if (!calendarId) {
      return new Response(
        JSON.stringify({ error: "GOOGLE_CALENDAR_ID not configured" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }
    // Open in the normal Google Calendar UI; embed URLs only work for public calendars.
    const url = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(calendarId)}`;
    // Grant the caller read access so the calendar opens without a manual share.
    const shareError = await shareCalendarWith(auth.email, calendarId);
    return json({
      url,
      calendarShared: !shareError,
      ...(shareError
        ? {
          calendarShareError: shareError,
          serviceAccountEmail: serviceAccountEmail(),
        }
        : {}),
    });
  }

  try {
    const serviceAccountJson = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_KEY");
    const calendarId = Deno.env.get("GOOGLE_CALENDAR_ID");

    if (!serviceAccountJson || !calendarId) {
      throw new Error(
        "Google Calendar credentials not configured. Please add GOOGLE_SERVICE_ACCOUNT_KEY and GOOGLE_CALENDAR_ID secrets.",
      );
    }

    const serviceAccount: ServiceAccountKey = JSON.parse(serviceAccountJson);
    const accessToken = await getAccessToken(serviceAccount);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const appUrl = Deno.env.get("APP_URL") || "https://simapros.my.id";
    const calendarApi = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;

    // ========================================================
    // STEP 1: Fetch all meetings (with joined project title)
    // ========================================================
    const { data: meetings, error } = await supabase
      .from("meetings")
      .select(
        "id, title, description, meeting_date, meeting_time, project_id, google_calendar_event_id, project:project_id(title)",
      )
      .not("meeting_date", "is", null);

    if (error) throw error;

    const validMeetings = meetings || [];
    const validEventIds = new Set(
      validMeetings
        .map((m) => m.google_calendar_event_id)
        .filter((id): id is string => Boolean(id)),
    );

    // ========================================================
    // STEP 2: Smart Cleanup — ONLY delete orphaned/old events
    // ========================================================
    let cleaned = 0;
    const cleanupErrors: string[] = [];

    try {
      const orphanedEventIds: string[] = [];
      let pageToken: string | undefined;

      do {
        const listUrl = pageToken
          ? `${calendarApi}?maxResults=2500&singleEvents=false&pageToken=${pageToken}`
          : `${calendarApi}?maxResults=2500&singleEvents=false`;

        const listRes = await fetch(listUrl, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (!listRes.ok) {
          const errText = await listRes.text();
          console.error("[sync-gcal] Failed to list events:", errText);
          cleanupErrors.push(`List events failed: ${listRes.status}`);
          break;
        }

        const listData = await listRes.json();
        const events = listData.items || [];

        for (const event of events) {
          // Only delete events created by SIMAPROS that no longer have a meeting.
          // Other events in the calendar (added manually) must stay untouched.
          const isSimaprosEvent = typeof event.description === "string" &&
            event.description.includes(`${appUrl}/timeline`);
          if (event.id && isSimaprosEvent && !validEventIds.has(event.id)) {
            orphanedEventIds.push(event.id);
          }
        }

        pageToken = listData.nextPageToken;
      } while (pageToken);

      // Delete orphaned events in parallel batches of 3
      await processInBatches(orphanedEventIds, 3, async (eventId) => {
        const delRes = await fetchWithRetry(`${calendarApi}/${eventId}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (delRes.ok || delRes.status === 404 || delRes.status === 410) {
          cleaned++;
        } else {
          cleanupErrors.push(`Delete ${eventId}: ${delRes.status}`);
        }
      });

      // Clear legacy project event IDs if any remain
      await supabase
        .from("projects")
        .update({ google_calendar_event_id: null })
        .not("google_calendar_event_id", "is", null);
    } catch (e) {
      console.error("[sync-gcal] Error during smart cleanup:", e);
      cleanupErrors.push(
        `Cleanup error: ${e instanceof Error ? e.message : String(e)}`,
      );
    }

    // ========================================================
    // STEP 3: Upsert meetings in small batches with backoff
    // Google rejects bursts with 403 rateLimitExceeded.
    // ========================================================
    let synced = 0;
    const syncErrors: string[] = [];

    await processInBatches(validMeetings, 3, async (meeting) => {
      try {
        let start, end;

        if (meeting.meeting_time) {
          const timeStr =
            meeting.meeting_time.length === 5
              ? `${meeting.meeting_time}:00`
              : meeting.meeting_time.slice(0, 8);
          const dateTimeStr = `${meeting.meeting_date}T${timeStr}+07:00`;
          start = { dateTime: dateTimeStr, timeZone: "Asia/Jakarta" };

          const startMs = new Date(dateTimeStr).getTime();
          const endDate = new Date(startMs + 60 * 60 * 1000);
          end = { dateTime: endDate.toISOString(), timeZone: "Asia/Jakarta" };
        } else {
          start = { date: meeting.meeting_date };
          const nextDay = new Date(
            new Date(`${meeting.meeting_date}T00:00:00Z`).getTime() +
              24 * 60 * 60 * 1000,
          );
          end = { date: nextDay.toISOString().split("T")[0] };
        }

        // @ts-ignore: Supabase joined relation
        const projectName = meeting.project?.title || "";

        const eventBody = {
          summary: `Meeting: ${meeting.title}`,
          description: [
            meeting.description || "",
            "",
            projectName ? `Proyek: ${projectName}` : "",
            `Lihat detail: ${appUrl}/timeline`,
          ]
            .filter(Boolean)
            .join("\n"),
          start,
          end,
        };

        let res: Response;
        if (meeting.google_calendar_event_id) {
          // Update existing event directly
          res = await fetchWithRetry(
            `${calendarApi}/${meeting.google_calendar_event_id}`,
            {
              method: "PUT",
              headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(eventBody),
            },
          );

          // If deleted manually on Google Calendar, recreate it
          if (res.status === 404 || res.status === 410) {
            res = await fetchWithRetry(calendarApi, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${accessToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(eventBody),
            });
          }
        } else {
          // Create new event
          res = await fetchWithRetry(calendarApi, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(eventBody),
          });
        }

        if (res.ok) {
          const eventData = await res.json();
          if (
            eventData.id &&
            eventData.id !== meeting.google_calendar_event_id
          ) {
            await supabase
              .from("meetings")
              .update({ google_calendar_event_id: eventData.id })
              .eq("id", meeting.id);
          }
          synced++;
        } else {
          const errText = await res.text();
          console.error(`[sync-gcal] Failed "${meeting.title}":`, errText);
          let reason = "";
          try {
            const parsed = JSON.parse(errText);
            reason = parsed?.error?.errors?.[0]?.reason ||
              parsed?.error?.message || "";
          } catch {
            // Non-JSON response; keep the status only.
          }
          syncErrors.push(
            `"${meeting.title}" (${meeting.meeting_date}): ${res.status}${
              reason ? ` ${reason}` : ""
            }`,
          );
        }
      } catch (e) {
        console.error(`[sync-gcal] Error "${meeting.title}":`, e);
        syncErrors.push(
          `"${meeting.title}": ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }, 150);

    return new Response(
      JSON.stringify({
        synced,
        total: validMeetings.length,
        cleaned,
        cleanupErrors: cleanupErrors.length > 0 ? cleanupErrors : undefined,
        syncErrors: syncErrors.length > 0 ? syncErrors : undefined,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (err) {
    console.error("[sync-gcal] Fatal error:", err);
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : String(err),
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
