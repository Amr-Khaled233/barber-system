import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

export const TOKEN_KEY = 'bs_access_token';
export const REFRESH_KEY = 'bs_refresh_token';
export const BRANCH_KEY = 'bs_active_branch';

export const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30_000,
});

// --------------------------------------------------------------- request
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;

  // The active branch travels as a header so every request is scoped
  // consistently without threading it through each call site.
  const branchId = sessionStorage.getItem(BRANCH_KEY);
  if (branchId && branchId !== 'all') config.headers['X-Branch-Id'] = branchId;

  return config;
});

// -------------------------------------------------------------- response
let refreshing = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;

    // Attempt a single silent refresh, then replay the original request.
    if (error.response?.status === 401 && !original._retried) {
      original._retried = true;
      const refreshToken = sessionStorage.getItem(REFRESH_KEY);

      if (refreshToken) {
        try {
          refreshing =
            refreshing ??
            axios.post(`${BASE_URL}/auth/refresh`, { refreshToken }).finally(() => {
              refreshing = null;
            });

          const { data } = await refreshing;
          sessionStorage.setItem(TOKEN_KEY, data.accessToken);
          sessionStorage.setItem(REFRESH_KEY, data.refreshToken);
          original.headers.Authorization = `Bearer ${data.accessToken}`;
          return api(original);
        } catch {
          sessionStorage.removeItem(TOKEN_KEY);
          sessionStorage.removeItem(REFRESH_KEY);

          // `/auth/me` is the silent probe the app runs on boot to see whether
          // a stored token is still good. A stale one there is not an expired
          // session the user should be warned about — it's just "not signed
          // in", so let AuthContext fall through to the login screen quietly.
          const isSessionProbe = original.url?.includes('/auth/me');

          if (!isSessionProbe && !window.location.pathname.startsWith('/login')) {
            window.location.href = '/login?expired=1';
          }
        }
      }
    }

    return Promise.reject(error);
  },
);

/** Normalise an axios error into a message the UI can show directly. */
export function errorMessage(error, fallback = 'Something went wrong') {
  if (!error?.response) return error?.message ?? fallback;
  const payload = error.response.data?.error;
  if (payload?.details?.length && Array.isArray(payload.details)) {
    return payload.details.map((d) => d.message ?? d).join(' · ');
  }
  return payload?.message ?? fallback;
}

/** Download a binary response (report exports) as a file. */
export async function downloadFile(url, params, filename) {
  const response = await api.get(url, { params, responseType: 'blob' });

  const disposition = response.headers['content-disposition'];
  const match = disposition?.match(/filename="?([^"]+)"?/);
  const name = match?.[1] ?? filename;

  const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}
