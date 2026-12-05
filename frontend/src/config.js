const TOKEN_KEY = 'twin_auth_token';
const USER_KEY = 'twin_auth_user';
const BACKEND_URL_KEY = 'twin_backend_url';

export function getDefaultBackendUrl() {
  return `http://${window.location.hostname}:5000`;
}

export function getBackendBaseUrl() {
  const saved = localStorage.getItem(BACKEND_URL_KEY);
  if (saved && saved.trim()) {
    return saved.trim().replace(/\/+$/, '');
  }
  return getDefaultBackendUrl();
}

export function setBackendBaseUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    localStorage.removeItem(BACKEND_URL_KEY);
  } else {
    localStorage.setItem(BACKEND_URL_KEY, cleaned);
  }
}

export function getWsUrl(token) {
  const base = getBackendBaseUrl();
  const wsBase = base.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  return `${wsBase}?token=${encodeURIComponent(token)}`;
}

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function apiFetch(path, options = {}, onUnauthorized = null) {
  const token = getAuthToken();
  const headers = {
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };

  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${getBackendBaseUrl()}${path}`, {
    ...options,
    headers
  });

  if (res.status === 401 && typeof onUnauthorized === 'function') {
    onUnauthorized();
  }

  return res;
}
