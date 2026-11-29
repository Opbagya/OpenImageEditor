/**
 * OpenImageEditor – Cloudflare Worker
 * Handles Google OAuth login, session cookies, KV email storage.
 * All other routes fall through to static assets (website/).
 */

const COOKIE_NAME = 'oie_session';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

// ─── Helpers ────────────────────────────────────────────────────────────────

function setCookieHeader(value, maxAge = COOKIE_MAX_AGE) {
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function getCookie(request, name) {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

function htmlResponse(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html;charset=UTF-8', ...extraHeaders },
  });
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}

// Only allow the three post-login destinations this site actually uses.
// A strict allowlist is safer than trying to blacklist URL tricks.
function safeNextPath(value, fallback = '/studio/') {
  if (typeof value !== 'string') return fallback;
  if (value === '/studio' || value === '/studio/' || value === '/studio/index.html') {
    return '/studio/';
  }
  if (value === '/#downloads' || value === '/index.html#downloads') return value;
  if (/^\/downloads\/[A-Za-z0-9][A-Za-z0-9._-]*\.(zip|dmg)$/i.test(value)) return value;
  return fallback;
}

// Simple base64url encode/decode for session token
function toBase64url(str) {
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}
function fromBase64url(str) {
  return atob(str.replace(/-/g, '+').replace(/_/g, '/'));
}

// Build a session token: base64url(email|timestamp|randomhex)
async function makeSessionToken(email) {
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
  return toBase64url(`${email}|${Date.now()}|${rand}`);
}

// Decode session token (no HMAC needed – KV validates it)
function parseSessionToken(token) {
  try {
    const [email] = fromBase64url(token).split('|');
    return email || null;
  } catch {
    return null;
  }
}

// Persist the signed-in person in KV. Keyed by email so repeat logins update
// the same record instead of creating duplicates.
async function storeUser(env, user) {
  const kvKey = `email:${user.email}`;
  const existing = await env.USERS_KV.get(kvKey, 'json').catch(() => null);
  const record = {
    email: user.email,
    name: user.name || '',
    picture: user.picture || '',
    createdAt: existing?.createdAt || new Date().toISOString(),
    lastLogin: new Date().toISOString(),
    loginCount: (existing?.loginCount || 0) + 1,
  };
  await env.USERS_KV.put(kvKey, JSON.stringify(record));
  return record;
}

async function createSession(env, email) {
  const token = await makeSessionToken(email);
  await env.USERS_KV.put(`session:${token}`, email, { expirationTtl: COOKIE_MAX_AGE });
  return token;
}

async function getSessionEmail(request, env) {
  const token = getCookie(request, COOKIE_NAME);
  if (!token) return null;
  return env.USERS_KV.get(`session:${token}`).catch(() => null);
}

// ─── Google ID token verification (secretless GIS flow) ─────────────────────

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let googleCerts = { fetchedAt: 0, keys: [] };

function base64urlToBytes(value) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function getGoogleKeys() {
  const fresh = Date.now() - googleCerts.fetchedAt < 60 * 60 * 1000;
  if (fresh && googleCerts.keys.length) return googleCerts.keys;

  const res = await fetch(GOOGLE_CERTS_URL, {
    cf: { cacheTtl: 3600, cacheEverything: true },
  });
  if (!res.ok) throw new Error('Unable to fetch Google signing keys');
  const data = await res.json();
  googleCerts = { fetchedAt: Date.now(), keys: data.keys || [] };
  return googleCerts.keys;
}

async function verifyGoogleIdToken(idToken, clientId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Malformed Google credential');

  const header = JSON.parse(new TextDecoder().decode(base64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(base64urlToBytes(parts[1])));

  if (header.alg !== 'RS256' || !header.kid) throw new Error('Unexpected token algorithm');

  const keys = await getGoogleKeys();
  const jwk = keys.find((key) => key.kid === header.kid);
  if (!jwk) throw new Error('Unknown Google signing key');

  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );

  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    base64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw new Error('Invalid Google signature');

  const now = Math.floor(Date.now() / 1000);
  const issuerOk = payload.iss === 'https://accounts.google.com' || payload.iss === 'accounts.google.com';
  if (!issuerOk) throw new Error('Unexpected Google issuer');
  if (payload.aud !== clientId) throw new Error('Google token was issued for another app');
  if (!payload.exp || payload.exp <= now) throw new Error('Google token has expired');
  if (payload.email_verified !== true) throw new Error('Google email is not verified');
  if (!payload.email) throw new Error('Google account has no email');

  return payload;
}

// ─── OAuth Flow ─────────────────────────────────────────────────────────────

function googleAuthUrl(env, redirectUri) {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
  });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString();
}

async function exchangeCodeForEmail(env, code, redirectUri) {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) return null;
  const tokens = await tokenRes.json();

  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!userRes.ok) return null;
  const user = await userRes.json();
  return { email: user.email, name: user.name || '', picture: user.picture || '' };
}

// ─── Route Handlers ─────────────────────────────────────────────────────────

async function handleAuthGoogle(request, env) {
  // The redirect-code flow needs a client secret; fall back to the secretless
  // implicit flow when it has not been configured.
  if (!env.GOOGLE_CLIENT_SECRET) return handleAuthImplicit(request, env);

  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/api/auth/callback`;
  // Store intended destination in state param
  const url = new URL(request.url);
  const next = safeNextPath(url.searchParams.get('next'));
  const state = toBase64url(next);
  const authUrl = googleAuthUrl(env, redirectUri) + `&state=${state}`;
  return Response.redirect(authUrl, 302);
}

// Secretless redirect flow. The access token comes back in the URL fragment,
// which never reaches the server; the callback page posts it to the worker.
function handleAuthImplicit(request, env) {
  const url = new URL(request.url);
  const origin = url.origin;
  const next = safeNextPath(url.searchParams.get('next'));
  const state = toBase64url(next);

  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${origin}/api/auth/callback`,
    response_type: 'token',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return Response.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params.toString(), 302);
}

function implicitCallbackPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Signing in · OpenImageEditor</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100dvh; display: grid; place-items: center;
    background: #fbfbfa; color: #141416;
    font: 400 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  }
  @media (prefers-color-scheme: dark) {
    body { background: #0e0e10; color: #ededef; }
    .card { background: #161619 !important; border-color: #27272c !important; }
    .muted { color: #8e8e98 !important; }
    a { color: #ededef !important; }
  }
  .card {
    width: min(380px, calc(100vw - 32px)); padding: 34px 28px;
    border: 1px solid #e6e5e2; border-radius: 16px; background: #fff;
    text-align: center; box-shadow: 0 24px 64px -24px rgba(0,0,0,.28);
  }
  img { width: 34px; height: 34px; border-radius: 8px; margin-bottom: 16px; }
  h1 { margin: 0 0 7px; font-size: 20px; letter-spacing: -.03em; }
  p { margin: 0; font-size: 13px; color: #66666e; }
  .spinner {
    width: 20px; height: 20px; margin: 20px auto 0;
    border: 2px solid #d4d2cd; border-top-color: #ff5a1f;
    border-radius: 999px; animation: spin .7s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  a { display: inline-block; margin-top: 22px; font-size: 12px; color: #141416; }
</style>
</head>
<body>
  <main class="card">
    <img src="/icon.svg" alt="" />
    <h1>Signing you in</h1>
    <p class="muted" id="status">Connecting to Google…</p>
    <div class="spinner" aria-hidden="true"></div>
    <a href="/">Back to OpenImageEditor</a>
  </main>
<script>
(function () {
  var hash = new URLSearchParams(location.hash.slice(1));
  var error = hash.get('error');
  var token = hash.get('access_token');
  var state = hash.get('state') || '';
  var next = '/studio/';

  function safeNext(value) {
    if (typeof value !== 'string') return '/studio/';
    if (value === '/studio' || value === '/studio/' || value === '/studio/index.html') return '/studio/';
    if (value === '/#downloads' || value === '/index.html#downloads') return value;
    if (/^\\/downloads\\/[A-Za-z0-9][A-Za-z0-9._-]*\\.(zip|dmg)$/i.test(value)) return value;
    return '/studio/';
  }

  try {
    var decoded = atob(state.replace(/-/g, '+').replace(/_/g, '/'));
    if (decoded) next = safeNext(decoded);
  } catch (e) {}

  // Keep the short-lived access token out of the address bar and history.
  try { history.replaceState(null, '', '/api/auth/callback'); } catch (e) {}

  function fail() {
    var status = document.getElementById('status');
    if (status) status.textContent = 'Sign-in failed. Returning…';
    if (window.opener && !window.opener.closed) {
      try {
        window.opener.postMessage({
          type: 'oie-auth-failed',
          message: error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in did not finish. Please try again.'
        }, location.origin);
      } catch (e) {}
      setTimeout(function () { window.close(); }, 250);
      return;
    }
    setTimeout(function () { location.replace('/?auth=failed'); }, 900);
  }

  if (error || !token) { fail(); return; }

  fetch('/api/auth/google-access-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ access_token: token })
  })
    .then(function (response) {
      return response.json().then(function (data) {
        return { ok: response.ok, data: data || {} };
      });
    })
    .then(function (result) {
      if (!result.ok || !result.data.ok) throw new Error(result.data.detail || 'Sign-in failed');
      if (window.opener && !window.opener.closed) {
        try { window.opener.postMessage({ type: 'oie-auth-success', next: next }, location.origin); } catch (e) {}
      }
      // Close the popup if we can; otherwise continue in this tab. The opener
      // also polls the session, so either path lands in the studio.
      setTimeout(function () { window.close(); }, 250);
      setTimeout(function () { location.replace(next); }, 900);
    })
    .catch(fail);
})();
</script>
</body>
</html>`;
}

async function handleAuthGoogleAccessToken(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_body' }, 400);
  }

  const accessToken = String(body.access_token || '');
  if (!accessToken || accessToken.length > 4096) {
    return jsonResponse({ ok: false, error: 'missing_token' }, 400);
  }

  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!userRes.ok) {
    return jsonResponse({ ok: false, error: 'google_token_rejected' }, 401, { 'Cache-Control': 'no-store' });
  }

  const profile = await userRes.json();
  if (!profile.email || profile.email_verified !== true) {
    return jsonResponse({ ok: false, error: 'google_email_unverified' }, 401, { 'Cache-Control': 'no-store' });
  }

  const record = await storeUser(env, {
    email: profile.email,
    name: profile.name || '',
    picture: profile.picture || '',
  });
  const token = await createSession(env, profile.email);

  return jsonResponse(
    { ok: true, email: record.email, name: record.name, picture: record.picture },
    200,
    { 'Set-Cookie': setCookieHeader(token), 'Cache-Control': 'no-store' },
  );
}

async function handleAuthCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state') || '';
  const origin = url.origin;
  const redirectUri = `${origin}/api/auth/callback`;

  // Decode destination
  let next = '/studio/';
  try { next = safeNextPath(fromBase64url(state)); } catch {}

  // Implicit flow: no query code, token arrives in the fragment and is
  // handled by the small callback page below.
  if (url.searchParams.get('error')) {
    return Response.redirect(`${origin}/?auth=failed`, 302);
  }
  if (!code) {
    return htmlResponse(implicitCallbackPage());
  }

  const user = await exchangeCodeForEmail(env, code, redirectUri);
  if (!user || !user.email) {
    return Response.redirect(`${origin}/?auth=failed`, 302);
  }

  await storeUser(env, user);
  const token = await createSession(env, user.email);

  return new Response(null, {
    status: 302,
    headers: {
      Location: next,
      'Set-Cookie': setCookieHeader(token),
    },
  });
}

// Optional GIS endpoint. It requires the OAuth client to list this site under
// "Authorized JavaScript origins". The live site uses the implicit redirect
// flow below because that only needs the already-authorized redirect URI.
async function handleAuthGoogleToken(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_body' }, 400);
  }

  try {
    const payload = await verifyGoogleIdToken(body.credential, env.GOOGLE_CLIENT_ID);
    const user = {
      email: payload.email,
      name: payload.name || '',
      picture: payload.picture || '',
    };
    const record = await storeUser(env, user);
    const token = await createSession(env, user.email);

    return jsonResponse(
      {
        ok: true,
        email: record.email,
        name: record.name,
        picture: record.picture,
      },
      200,
      { 'Set-Cookie': setCookieHeader(token), 'Cache-Control': 'no-store' },
    );
  } catch (error) {
    return jsonResponse(
      { ok: false, error: 'google_token_rejected', detail: String(error?.message || error) },
      401,
      { 'Cache-Control': 'no-store' },
    );
  }
}

async function handleAuthSession(request, env) {
  const email = await getSessionEmail(request, env);
  if (!email) return jsonResponse({ loggedIn: false }, 200, { 'Cache-Control': 'no-store' });

  const record = await env.USERS_KV.get(`email:${email}`, 'json').catch(() => null);
  return jsonResponse(
    {
      loggedIn: true,
      email,
      name: record?.name || '',
      picture: record?.picture || '',
    },
    200,
    { 'Cache-Control': 'no-store' },
  );
}

async function handleAuthLogout(request, env) {
  const token = getCookie(request, COOKIE_NAME);
  if (token) {
    await env.USERS_KV.delete(`session:${token}`).catch(() => {});
  }
  const origin = new URL(request.url).origin;
  return new Response(null, {
    status: 302,
    headers: {
      Location: `${origin}/`,
      'Set-Cookie': setCookieHeader('', 0), // expire immediately
    },
  });
}

// ─── Main Fetch ─────────────────────────────────────────────────────────────

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // API routes
    if (path === '/api/auth/google') return handleAuthGoogle(request, env);
    if (path === '/api/auth/google-implicit') return handleAuthImplicit(request, env);
    if (path === '/api/auth/google-token') return handleAuthGoogleToken(request, env);
    if (path === '/api/auth/google-access-token') return handleAuthGoogleAccessToken(request, env);
    if (path === '/api/auth/callback') return handleAuthCallback(request, env);
    if (path === '/api/auth/session') return handleAuthSession(request, env);
    if (path === '/api/auth/logout') return handleAuthLogout(request, env);

    // Server-side gates for the studio entry point and binary downloads.
    // Client-side button gating is not enough: direct URLs must not bypass it.
    const isStudioEntry = path === '/studio' || path === '/studio/' || path === '/studio/index.html';
    const isDownload = /^\/downloads\/[^/]+\.(zip|dmg)$/i.test(path);

    if (isStudioEntry || isDownload) {
      const email = await getSessionEmail(request, env);
      if (!email) {
        const nextPath = isStudioEntry ? '/studio/' : path;
        const next = encodeURIComponent(nextPath);
        return new Response(null, {
          status: 302,
          headers: {
            Location: `${url.origin}/?auth=required&next=${next}`,
            'Cache-Control': 'no-store',
          },
        });
      }
    }

    // Everything else → static assets (Cloudflare Assets handles it)
    return env.ASSETS.fetch(request);
  },
};
