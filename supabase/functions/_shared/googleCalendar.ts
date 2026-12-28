export const CALENDAR_SCOPE =
  "https://www.googleapis.com/auth/calendar.events";
export const JAKARTA_TIMEZONE = "Asia/Jakarta";
const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export interface GoogleClientConfig {
  clientId: string;
  clientSecret: string;
}

export interface GoogleOAuthConfig extends GoogleClientConfig {
  redirectUri: string;
}

export interface GoogleTokenResponse {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
}

export interface CalendarMeeting {
  title: string;
  description?: string | null;
  meeting_date: string;
  meeting_time?: string | null;
  projectTitle?: string | null;
}

export class GoogleAuthError extends Error {
  code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "GoogleAuthError";
    this.code = code;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodePayload(value: unknown): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function decodePayload<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(fromBase64Url(value))) as T;
}

function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function createOAuthState(
  userId: string,
  origin: string,
  secret: string,
  ttlSeconds = 600,
  nowMs = Date.now(),
): Promise<string> {
  const payload = encodePayload({
    userId,
    origin,
    exp: Math.floor(nowMs / 1000) + ttlSeconds,
  });
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    new TextEncoder().encode(payload),
  );
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifyOAuthState(
  state: string,
  secret: string,
  nowMs = Date.now(),
): Promise<{ userId: string; origin: string } | null> {
  const [payload, signature] = state.split(".");
  if (!payload || !signature) return null;

  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      fromBase64Url(signature),
      new TextEncoder().encode(payload),
    );
    if (!valid) return null;

    const data = decodePayload<{
      userId?: unknown;
      origin?: unknown;
      exp?: unknown;
    }>(payload);
    if (
      typeof data.userId !== "string" ||
      typeof data.origin !== "string" ||
      typeof data.exp !== "number" ||
      data.exp <= Math.floor(nowMs / 1000)
    ) {
      return null;
    }
    return { userId: data.userId, origin: data.origin };
  } catch {
    return null;
  }
}

export function sanitizeAppOrigin(
  value: string | null | undefined,
  fallback: string,
): string {
  try {
    const url = new URL(value ?? "");
    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.origin;
    }
  } catch {
    // Use fallback below.
  }
  return fallback.replace(/\/+$/, "");
}

export function buildGoogleAuthUrl(
  config: GoogleOAuthConfig,
  state: string,
): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: CALENDAR_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function googleError(res: Response): Promise<GoogleAuthError> {
  let code = `http_${res.status}`;
  let message = `Google OAuth error (${res.status})`;
  try {
    const body = await res.json();
    if (typeof body?.error === "string") code = body.error;
    if (typeof body?.error_description === "string") {
      message = body.error_description;
    }
  } catch {
    // Keep the HTTP-based fallback message.
  }
  return new GoogleAuthError(message, code);
}

export async function exchangeCodeForTokens(
  config: GoogleOAuthConfig,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleTokenResponse> {
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
  });
  if (!res.ok) throw await googleError(res);

  const data = await res.json();
  if (!data?.access_token) {
    throw new GoogleAuthError("Respons token Google tidak valid.", "invalid_response");
  }
  return data as GoogleTokenResponse;
}

export async function refreshGoogleAccessToken(
  config: GoogleClientConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GoogleTokenResponse> {
  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
    }).toString(),
  });
  if (!res.ok) throw await googleError(res);

  const data = await res.json();
  if (!data?.access_token) {
    throw new GoogleAuthError("Respons refresh token Google tidak valid.", "invalid_response");
  }
  return data as GoogleTokenResponse;
}

export function isTokenExpired(
  tokenExpiry: string | null | undefined,
  nowMs = Date.now(),
  skewMs = 60_000,
): boolean {
  if (!tokenExpiry) return true;
  const expiry = Date.parse(tokenExpiry);
  return !Number.isFinite(expiry) || expiry - skewMs <= nowMs;
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
}

async function isRetryableResponse(res: Response): Promise<boolean> {
  if (res.status === 429 || res.status >= 500) return true;
  if (res.status === 403) {
    try {
      const body = await res.clone().json();
      const reason = body?.error?.errors?.[0]?.reason ?? "";
      return reason === "rateLimitExceeded" ||
        reason === "userRateLimitExceeded" ||
        reason === "quotaExceeded";
    } catch {
      return false;
    }
  }
  return false;
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options: RetryOptions = {},
): Promise<Response> {
  const attempts = options.attempts ?? 4;
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleepImpl ??
    ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));

  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await fetchImpl(url, init);
      if (!(await isRetryableResponse(res)) || attempt === attempts - 1) {
        return res;
      }
      await res.text().catch(() => undefined);
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1) throw error;
    }
    await sleep(baseDelayMs * 2 ** attempt);
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Google request failed after retries");
}

const JAKARTA_OFFSET = "+07:00";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatJakarta(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:00${JAKARTA_OFFSET}`;
}

function normalizeTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

export function buildCalendarEvent(meeting: CalendarMeeting, appUrl: string) {
  const [year, month, day] = meeting.meeting_date.split("-").map(Number);
  const time = normalizeTime(meeting.meeting_time);
  const baseDate = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(baseDate.getTime())) {
    throw new Error(`Tanggal meeting tidak valid: ${meeting.meeting_date}`);
  }

  let start: { dateTime: string; timeZone: string } | { date: string };
  let end: { dateTime: string; timeZone: string } | { date: string };

  if (time) {
    const [hours, minutes] = time.split(":").map(Number);
    const startTime = new Date(
      Date.UTC(year, month - 1, day, hours, minutes),
    );
    const endTime = new Date(startTime.getTime() + 60 * 60 * 1000);
    start = { dateTime: formatJakarta(startTime), timeZone: JAKARTA_TIMEZONE };
    end = { dateTime: formatJakarta(endTime), timeZone: JAKARTA_TIMEZONE };
  } else {
    const endDate = new Date(baseDate.getTime() + 24 * 60 * 60 * 1000);
    start = { date: baseDate.toISOString().split("T")[0] };
    end = { date: endDate.toISOString().split("T")[0] };
  }

  const description = [
    meeting.description?.trim() ?? "",
    "",
    meeting.projectTitle ? `Proyek: ${meeting.projectTitle}` : "",
    `Lihat detail: ${appUrl.replace(/\/+$/, "")}/timeline`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    summary: `Meeting: ${meeting.title}`,
    description,
    start,
    end,
  };
}
