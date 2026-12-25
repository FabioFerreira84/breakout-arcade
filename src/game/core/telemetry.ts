export interface TelemetryOptions {
  endpoint?: string;
  apiKey?: string;
  fetchFn?: typeof fetch;
}

export interface TelemetryPayload {
  game_id: string;
  version: string;
  session_id: string;
  platform: string;
  device: string;
  event_name: string;
  meta: Record<string, unknown>;
}

const GAME_ID = 'breakout-arcade';
const GAME_VERSION = '1.1';
const DEFAULT_SUPABASE_URL = 'https://erciivvuezroikacpjuy.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_vjWG3ff75cbWmgExiSCCqQ_-BPmJhzx';

function readEnv(key: string): string | undefined {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    const value = env?.[key];
    return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

function createSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to timestamp + random fallback
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

let cachedSessionId: string | null = null;
let errorTelemetryInstalled = false;
const seenErrors = new Set<string>();

function getSessionId(): string {
  if (!cachedSessionId) cachedSessionId = createSessionId();
  return cachedSessionId;
}

function isLocalOrHeadless(): boolean {
  if (typeof window === 'undefined') return true;
  const host = (window.location?.hostname ?? '').toLowerCase();
  return host === '' || host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.local');
}

function detectPlatform(): string {
  if (typeof window === 'undefined') return 'unknown';
  const source = `${window.location?.hostname ?? ''} ${typeof document !== 'undefined' ? document.referrer : ''}`.toLowerCase();
  if (source.includes('itch.io') || source.includes('itch.zone') || source.includes('hwcdn.net')) return 'itch';
  return 'web';
}

function detectDevice(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  return (navigator.maxTouchPoints ?? 0) > 0 ? 'mobile' : 'desktop';
}

export function trackEvent(
  eventName: string,
  meta: Record<string, unknown> = {},
  options: TelemetryOptions = {},
): boolean {
  try {
    const customEndpoint = options.endpoint?.trim();
    if (!customEndpoint && isLocalOrHeadless()) return false;

    const baseUrl = (customEndpoint || readEnv('VITE_SUPABASE_URL') || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    const apiKey = options.apiKey?.trim() || readEnv('VITE_SUPABASE_ANON_KEY') || DEFAULT_SUPABASE_KEY;
    const fetchImpl = options.fetchFn ?? (typeof fetch === 'function' ? fetch : null);
    if (!fetchImpl) return false;

    const payload: TelemetryPayload = {
      game_id: GAME_ID,
      version: GAME_VERSION,
      session_id: getSessionId(),
      platform: detectPlatform(),
      device: detectDevice(),
      event_name: eventName,
      meta,
    };

    const result = fetchImpl(`${baseUrl}/rest/v1/game_events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: apiKey,
        Authorization: `Bearer ${apiKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export function installErrorTelemetry(options: TelemetryOptions = {}): void {
  if (errorTelemetryInstalled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return;
  }
  errorTelemetryInstalled = true;

  const emitError = (key: string, meta: Record<string, unknown>): void => {
    if (seenErrors.has(key) || seenErrors.size >= 25) return;
    seenErrors.add(key);
    trackEvent('client_error', meta, options);
  };

  window.addEventListener('error', (event: ErrorEvent) => {
    const message = String(event.message || 'Unknown error').slice(0, 200);
    const source = String(event.filename || '').slice(0, 120);
    emitError(`err:${message}:${source}:${event.lineno ?? 0}`, {
      message,
      source,
      lineno: event.lineno ?? 0,
      colno: event.colno ?? 0,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason ?? 'Unhandled rejection');
    const message = reason.slice(0, 200);
    emitError(`rej:${message}`, { message, kind: 'unhandledrejection' });
  });
}
