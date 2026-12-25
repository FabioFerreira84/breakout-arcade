import { afterEach, describe, expect, it, vi } from 'vitest';
import { installErrorTelemetry, trackEvent, type TelemetryPayload } from './telemetry';

describe('telemetry', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('skips sending in Node when no custom endpoint is provided', () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    const sent = trackEvent('session_start', {}, { fetchFn });
    expect(sent).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('posts expected unified payload to Supabase game_events when custom endpoint is set', () => {
    vi.stubGlobal('navigator', { maxTouchPoints: 5 });
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });

    const sent = trackEvent(
      'run_end',
      { mode: 'classic', score: 1200, level: 3, perksCount: 2 },
      { endpoint: 'https://example.supabase.co/', apiKey: 'test-key', fetchFn },
    );

    expect(sent).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/rest/v1/game_events');
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      apikey: 'test-key',
      Authorization: 'Bearer test-key',
    });

    const body = JSON.parse(String(init.body)) as TelemetryPayload;
    expect(body.game_id).toBe('breakout-arcade');
    expect(body.version).toBe('1.1');
    expect(body.event_name).toBe('run_end');
    expect(body.device).toBe('mobile');
    expect(typeof body.session_id).toBe('string');
    expect(body.session_id.length).toBeGreaterThan(0);
    expect(body.meta).toEqual({ mode: 'classic', score: 1200, level: 3, perksCount: 2 });
  });

  it('detects desktop device when maxTouchPoints is 0', () => {
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });
    const fetchFn = vi.fn().mockResolvedValue({ ok: true });

    trackEvent('first_action', { mode: 'time_attack' }, { endpoint: 'https://example.supabase.co', fetchFn });
    const [, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as TelemetryPayload;
    expect(body.device).toBe('desktop');
  });

  it('never throws when fetch throws synchronously or rejects', () => {
    const syncThrow = vi.fn(() => {
      throw new Error('network down');
    });
    expect(() =>
      trackEvent('session_start', {}, { endpoint: 'https://example.supabase.co', fetchFn: syncThrow }),
    ).not.toThrow();
    expect(trackEvent('session_start', {}, { endpoint: 'https://example.supabase.co', fetchFn: syncThrow })).toBe(false);

    const asyncReject = vi.fn().mockRejectedValue(new Error('offline'));
    expect(() =>
      trackEvent('session_start', {}, { endpoint: 'https://example.supabase.co', fetchFn: asyncReject }),
    ).not.toThrow();
  });

  it('installs deduplicated window error and rejection listeners', () => {
    const listeners = new Map<string, Array<(ev: unknown) => void>>();
    vi.stubGlobal('window', {
      location: { hostname: 'example.com' },
      addEventListener: (type: string, cb: (ev: unknown) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(cb);
        listeners.set(type, list);
      },
    });
    vi.stubGlobal('navigator', { maxTouchPoints: 0 });

    const fetchFn = vi.fn().mockResolvedValue({ ok: true });
    installErrorTelemetry({ endpoint: 'https://example.supabase.co', fetchFn });
    // Calling twice is idempotent
    installErrorTelemetry({ endpoint: 'https://example.supabase.co', fetchFn });

    const errListeners = listeners.get('error') ?? [];
    const rejListeners = listeners.get('unhandledrejection') ?? [];
    expect(errListeners).toHaveLength(1);
    expect(rejListeners).toHaveLength(1);

    errListeners[0]({ message: 'Boom', filename: 'game.js', lineno: 10, colno: 2 });
    errListeners[0]({ message: 'Boom', filename: 'game.js', lineno: 10, colno: 2 });
    rejListeners[0]({ reason: new Error('Async fail') });
    rejListeners[0]({ reason: new Error('Async fail') });

    expect(fetchFn).toHaveBeenCalledTimes(2);
    const first = JSON.parse(String((fetchFn.mock.calls[0] as [string, RequestInit])[1].body)) as TelemetryPayload;
    const second = JSON.parse(String((fetchFn.mock.calls[1] as [string, RequestInit])[1].body)) as TelemetryPayload;
    expect(first.event_name).toBe('client_error');
    expect(first.meta.message).toBe('Boom');
    expect(second.event_name).toBe('client_error');
    expect(second.meta.message).toBe('Async fail');
  });
});
