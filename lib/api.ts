import * as Sentry from '@sentry/react-native';
import NetInfo from '@react-native-community/netinfo';
import { useAuthStore } from '../store/authStore';

const SERVER_URL = process.env.EXPO_PUBLIC_SERVER_URL ?? 'http://localhost:3001';

type ApiOptions = {
  method?: 'GET' | 'POST';
  body?: unknown;
  retries?: number;
  timeoutMs?: number;
};

/**
 * fetch wrapper for the game backend. Adds the base URL, JSON + Firebase auth
 * headers, a per-attempt timeout, and retries on transient network failures.
 *
 * Mobile networks (and Android's OkHttp connection pool reusing stale keep-alive
 * connections behind Railway's proxy) intermittently throw "Network request
 * failed". A couple of quick retries on a fresh connection clears it. HTTP error
 * responses (4xx/5xx) are NOT retried — they're returned for the caller to handle.
 */
export async function apiFetch(path: string, opts: ApiOptions = {}): Promise<Response> {
  // 5 attempts with exponential backoff (~7s worst-case window): transient
  // DNS failures (flaky carrier Private-DNS resolvers) outlast a short retry
  // burst, but one successful resolve is cached by the OS for the record's
  // TTL — so the goal is simply to straddle the blip until a resolve lands.
  const { method = 'GET', body, retries = 4, timeoutMs = 15000 } = opts;
  const token = useAuthStore.getState().token;

  // A Sentry event on a flagship device (Galaxy S24 Ultra, Android 16) showed
  // /ratings/me AND /lobby/create both failing all 5 retries back-to-back —
  // consistent with the device having no real connectivity that whole
  // session, not a server/DNS blip a retry burst can outlast. Checking NetInfo
  // first skips ~12s of guaranteed-to-fail retries and Sentry noise for what's
  // an expected offline state, and surfaces a clear message immediately
  // instead of a generic "Network request failed" after a long wait.
  const net = await NetInfo.fetch();
  if (net.isConnected === false || net.isInternetReachable === false) {
    throw new Error('No internet connection');
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${SERVER_URL}${path}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          // Don't keep-alive: OkHttp pools sockets for ~5min but Railway's
          // edge proxy closes idle ones much sooner, so a pooled socket is
          // often already dead → instant "Network request failed" (and the
          // retry grabs the next dead socket from the same pool). Our REST
          // calls are rare enough that a fresh connection per call is cheap.
          Connection: 'close',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timer);
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      Sentry.addBreadcrumb({
        category: 'apiFetch',
        message: `attempt ${attempt + 1}/${retries + 1} failed: ${path}`,
        level: 'warning',
        data: { path, method, errName: err instanceof Error ? err.name : typeof err },
      });
      // Exponential backoff before retrying a transient failure: 0.4/0.8/1.6/3.2s.
      if (attempt < retries) await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
    }
  }
  // Every attempt failed. Previously this error only ever reached a UI state
  // variable (setCreateError) and vanished — nothing was logged or reported,
  // so "Network request failed" reports had no exception detail to diagnose
  // from (confirmed via a live logcat capture that showed nothing, because
  // there was truly nothing to show). Report with the retry breadcrumbs
  // attached so the real underlying error class/message is visible in Sentry.
  Sentry.captureException(lastErr, { tags: { apiPath: path }, extra: { retries, timeoutMs } });
  throw lastErr;
}

/**
 * Fire-and-forget connectivity warm-up, called once when the app reaches the
 * home screen. Retries a cheap unauthenticated /health GET until one succeeds
 * (up to ~30s). The point isn't the response — it's that the first successful
 * request populates the OS DNS cache and validates the route, so the user's
 * first real action (create room, load profile) doesn't eat the DNS blip.
 */
let warmedUp = false;
export function warmUpApi(): void {
  if (warmedUp) return;
  warmedUp = true;
  (async () => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        await fetch(`${SERVER_URL}/health`, { signal: controller.signal });
        clearTimeout(timer);
        return; // route + DNS confirmed working
      } catch {
        clearTimeout(timer);
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  })();
}
