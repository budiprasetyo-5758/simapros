import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  buildCalendarEvent,
  buildGoogleAuthUrl,
  createOAuthState,
  fetchWithRetry,
  GoogleAuthError,
  isTokenExpired,
  refreshGoogleAccessToken,
  verifyOAuthState,
} from '../supabase/functions/_shared/googleCalendar.ts';

test('buildGoogleAuthUrl requests offline consent with calendar events scope', () => {
  const url = new URL(buildGoogleAuthUrl(
    { clientId: 'cid', clientSecret: 'secret', redirectUri: 'https://example.test/cb' },
    'state123',
  ));
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('prompt'), 'consent');
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/calendar.events');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://example.test/cb');
  assert.equal(url.searchParams.get('state'), 'state123');
});

test('OAuth state verifies signature, origin, and expiry', async () => {
  const secret = 'test-secret';
  const now = 1_700_000_000_000;
  const state = await createOAuthState('user-1', 'https://app.example', secret, 600, now);
  assert.deepEqual(await verifyOAuthState(state, secret, now), {
    userId: 'user-1',
    origin: 'https://app.example',
  });
  assert.equal(await verifyOAuthState(`${state}x`, secret, now), null);
  assert.equal(await verifyOAuthState(state, 'wrong-secret', now), null);
  assert.equal(await verifyOAuthState(state, secret, now + 600_001), null);
});

test('buildCalendarEvent uses Asia/Jakarta timezone and rolls over midnight', () => {
  const event = buildCalendarEvent(
    {
      title: 'Rapat koordinasi',
      description: 'Agenda',
      meeting_date: '2026-01-10',
      meeting_time: '09:00',
      projectTitle: 'Proyek A',
    },
    'https://simapros.my.id/',
  );
  assert.equal(event.summary, 'Meeting: Rapat koordinasi');
  assert.deepEqual(event.start, { dateTime: '2026-01-10T09:00:00+07:00', timeZone: 'Asia/Jakarta' });
  assert.deepEqual(event.end, { dateTime: '2026-01-10T10:00:00+07:00', timeZone: 'Asia/Jakarta' });
  assert.match(event.description, /Proyek: Proyek A/);
  assert.match(event.description, /Lihat detail: https:\/\/simapros\.my\.id\/timeline/);

  const late = buildCalendarEvent(
    { title: 'Malam', description: '', meeting_date: '2026-12-31', meeting_time: '23:30:00' },
    'https://simapros.my.id',
  );
  assert.equal(late.end.dateTime, '2027-01-01T00:30:00+07:00');

  const allDay = buildCalendarEvent(
    { title: 'Seharian', description: '', meeting_date: '2026-01-10', meeting_time: '' },
    'https://simapros.my.id',
  );
  assert.deepEqual(allDay.start, { date: '2026-01-10' });
  assert.deepEqual(allDay.end, { date: '2026-01-11' });
});

test('isTokenExpired refreshes within the expiry buffer', () => {
  const now = 1_700_000_000_000;
  assert.equal(isTokenExpired(null, now), true);
  assert.equal(isTokenExpired(new Date(now + 30_000).toISOString(), now), true);
  assert.equal(isTokenExpired(new Date(now + 120_000).toISOString(), now), false);
});

test('Timeline sync button uses per-user sync_all and opens primary calendar', () => {
  const timeline = readFileSync(new URL('../src/pages/Timeline.tsx', import.meta.url), 'utf8');
  assert.match(timeline, /sync-google-calendar-event/);
  assert.match(timeline, /action:\s*"sync_all"/);
  assert.doesNotMatch(timeline, /invoke\(\s*"sync-google-calendar"/);
  assert.match(timeline, /calendar\.google\.com\/calendar\/r/);

  const fn = readFileSync(
    new URL('../supabase/functions/sync-google-calendar-event/index.ts', import.meta.url),
    'utf8',
  );
  assert.match(fn, /sync_all/);
});

test('fetchWithRetry retries rate-limited and server errors', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls === 1) {
      return new Response(
        JSON.stringify({ error: { errors: [{ reason: 'rateLimitExceeded' }] } }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (calls === 2) return new Response('', { status: 503 });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const res = await fetchWithRetry('https://example.test/events', {}, {
    fetchImpl: fakeFetch,
    sleepImpl: async () => {},
    attempts: 4,
  });
  assert.equal(res.status, 200);
  assert.equal(calls, 3);
});

test('fetchWithRetry does not retry a non-rate-limit 400', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    return new Response('bad request', { status: 400 });
  };
  const res = await fetchWithRetry('https://example.test/events', {}, {
    fetchImpl: fakeFetch,
    sleepImpl: async () => {},
  });
  assert.equal(res.status, 400);
  assert.equal(calls, 1);
});

test('refreshGoogleAccessToken flags invalid_grant and returns refreshed tokens', async () => {
  const revokedFetch = async () =>
    new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  await assert.rejects(
    () => refreshGoogleAccessToken({ clientId: 'cid', clientSecret: 'secret' }, 'refresh-token', revokedFetch),
    (error) => error instanceof GoogleAuthError && error.code === 'invalid_grant',
  );

  const okFetch = async (url, init) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    assert.match(String(init.body), /grant_type=refresh_token/);
    assert.match(String(init.body), /refresh_token=refresh-token/);
    return new Response(JSON.stringify({ access_token: 'new-access', expires_in: 3600 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const tokens = await refreshGoogleAccessToken(
    { clientId: 'cid', clientSecret: 'secret' },
    'refresh-token',
    okFetch,
  );
  assert.equal(tokens.access_token, 'new-access');
});
