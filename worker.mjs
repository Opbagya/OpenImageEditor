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
  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/api/auth/callback`;
  // Store intended destination in state param
  const url = new URL(request.url);
  const next = url.searchParams.get('next') || '/studio/';
  const state = toBase64url(next);
  const authUrl = googleAuthUrl(env, redirectUri) + `&state=${state}`;
  return Response.redirect(authUrl, 302);
}

async function handleAuthCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state') || '';
  const origin = url.origin;
  const redirectUri = `${origin}/api/auth/callback`;

  // Decode destination
  let next = '/studio/';
  try { next = fromBase64url(state) || '/studio/'; } catch {}
  if (!next.startsWith('/')) next = '/studio/';

  if (!code) {
    return Response.redirect(`${origin}/?auth=failed`, 302);
  }

  const user = await exchangeCodeForEmail(env, code, redirectUri);
  if (!user || !user.email) {
    return Response.redirect(`${origin}/?auth=failed`, 302);
  }

  // Store in KV: key = "email:<email>", value = JSON
  const kvKey = `email:${user.email}`;
  const existing = await env.USERS_KV.get(kvKey, 'json').catch(() => null);
  const record = {
    email: user.email,
    name: user.name,
    picture: user.picture,
    createdAt: existing?.createdAt || new Date().toISOString(),
    lastLogin: new Date().toISOString(),
    loginCount: (existing?.loginCount || 0) + 1,
  };
  await env.USERS_KV.put(kvKey, JSON.stringify(record));

  // Create session: store token → email in KV (expires 30 days)
  const token = await makeSessionToken(user.email);
  await env.USERS_KV.put(`session:${token}`, user.email, { expirationTtl: COOKIE_MAX_AGE });

  return new Response(null, {
    status: 302,
    headers: {
      Location: next,
      'Set-Cookie': setCookieHeader(token),
    },
  });
}

async function handleAuthSession(request, env) {
  const token = getCookie(request, COOKIE_NAME);
  if (!token) return jsonResponse({ loggedIn: false });

  const email = await env.USERS_KV.get(`session:${token}`).catch(() => null);
  if (!email) return jsonResponse({ loggedIn: false });

  const record = await env.USERS_KV.get(`email:${email}`, 'json').catch(() => null);
  return jsonResponse({
    loggedIn: true,
    email,
    name: record?.name || '',
    picture: record?.picture || '',
  });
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
    if (path === '/api/auth/callback') return handleAuthCallback(request, env);
    if (path === '/api/auth/session') return handleAuthSession(request, env);
    if (path === '/api/auth/logout') return handleAuthLogout(request, env);

    // Everything else → static assets (Cloudflare Assets handles it)
    return env.ASSETS.fetch(request);
  },
};
