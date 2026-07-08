import { connect } from 'node:net';
import { ProxyAgent as UndiciProxyAgent, Socks5ProxyAgent, request as undici_request, type Dispatcher } from 'undici';

const proxy_cache = new Map<string, typeof fetch>();

function get_proxied_fetch(proxy_url: string): typeof fetch {
  const cached = proxy_cache.get(proxy_url);
  if (cached != null) { return cached; }

  if (proxy_url.startsWith('socks5://') || proxy_url.startsWith('socks5h://')) {
    const agent = new Socks5ProxyAgent(proxy_url);
    const proxied: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : (input instanceof URL ? input.href : input.url);
      const method = init?.method ?? 'POST';
      const headers = init?.headers as Record<string, string> | undefined;
      const body = init?.body as string | undefined;
      const signal = init?.signal;

      try {
        const res = await undici_request(url, {
          method,
          headers: { ...headers },
          body,
          dispatcher: agent,
          signal,
        });
        const text = await res.body.text();
        return {
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          headers: new Headers(),
          text: () => Promise.resolve(text),
          json: () => Promise.resolve(JSON.parse(text)),
        } as Response;
      } catch (err) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        throw err;
      }
    };
    proxy_cache.set(proxy_url, proxied);
    return proxied;
  }

  const agent = new UndiciProxyAgent(proxy_url);
  const proxied: typeof fetch = (input, init) =>
    fetch(input, { ...init, dispatcher: agent } as RequestInit & { dispatcher: Dispatcher });
  proxy_cache.set(proxy_url, proxied);
  return proxied;
}

function env_proxy_url(): string | undefined {
  return process.env['https_proxy']
    ?? process.env['HTTPS_PROXY']
    ?? process.env['http_proxy']
    ?? process.env['HTTP_PROXY']
    ?? process.env['all_proxy']
    ?? process.env['ALL_PROXY'];
}

// Common proxy candidates for auto-discovery
const PROXY_CANDIDATES = [
  { host: '127.0.0.1', port: 10808, url: 'socks5://127.0.0.1:10808' },
  { host: '127.0.0.1', port: 7890,  url: 'http://127.0.0.1:7890' },
  { host: '127.0.0.1', port: 7891,  url: 'http://127.0.0.1:7891' },
];

/** Quick TCP port check (1s timeout). */
function check_port(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = connect(port, host, () => { sock.destroy(); resolve(true); });
    sock.on('error', () => { sock.destroy(); resolve(false); });
    sock.setTimeout(1000, () => { sock.destroy(); resolve(false); });
  });
}

/**
 * Auto-discover proxy: env vars first, then try common local proxy ports.
 * Returns first working proxy URL, or undefined.
 */
async function discover_proxy_url(): Promise<string | undefined> {
  const env_url = env_proxy_url();
  if (env_url != null) return env_url;

  const results = await Promise.all(
    PROXY_CANDIDATES.map(async (c) => ({
      url: c.url,
      ok: await check_port(c.host, c.port),
    })),
  );

  return results.find((r) => r.ok)?.url;
}

/**
 * Create a smart fetch wrapper that:
 * 1. Tries direct fetch first
 * 2. On failure, discovers proxy (env / common ports) and retries
 * 3. Caches the discovered proxy for subsequent calls
 */
function make_auto_discovering_fetch(): typeof fetch {
  let discovered: { url: string; fetch: typeof fetch } | undefined;
  let discovering = false;

  const wrapper: typeof fetch = async (input, init) => {
    // try direct first
    try {
      return await globalThis.fetch(input, init);
    } catch { /* direct failed, try proxy */ }

    // discover once
    if (!discovered && !discovering) {
      discovering = true;
      try {
        const url = await discover_proxy_url();
        if (url != null) discovered = { url, fetch: get_proxied_fetch(url) };
      } finally { discovering = false; }
    }

    if (discovered) return await discovered.fetch(input, init);
    // no proxy found, rethrow original error by trying direct one more time
    return await globalThis.fetch(input, init);
  };

  return wrapper;
}

/**
 * Determine the fetch function based on model proxy preferences and global config.
 * Falls back to auto-discovery when no explicit proxy is configured.
 */
export function resolve_fetch(
  need_proxy: boolean | undefined,
  never_proxy: boolean | undefined,
  config_proxy: string | undefined,
): typeof fetch {
  if (need_proxy) {
    const url = config_proxy ?? env_proxy_url();
    if (url != null) return get_proxied_fetch(url);
    // auto-discover on first use instead of throwing
    const wrapper: typeof fetch = async (input, init) => {
      const proxy_url = await discover_proxy_url();
      if (proxy_url == null) throw new Error('need_proxy=true but no proxy found');
      return get_proxied_fetch(proxy_url)(input, init);
    };
    return wrapper;
  }

  if (never_proxy) return globalThis.fetch;

  const url = config_proxy ?? env_proxy_url();
  if (url != null) return get_proxied_fetch(url);

  // no proxy configured, try direct with auto-fallback
  return make_auto_discovering_fetch();
}

export interface ApiRequestOpts {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  retry?: number;
  timeout_ms?: number;
}

export interface ApiResponse {
  status: number;
  data: unknown;
}

export class ApiError extends Error {
  status: number;
  body: string;

  constructor(status: number, body: string) {
    super(`API ${status}: ${body}`);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Unified API request with retry, timeout, and optional custom fetch. */
export async function api_request(
  url: string,
  opts: ApiRequestOpts = {},
  custom_fetch?: typeof fetch,
): Promise<ApiResponse> {
  const do_fetch = custom_fetch ?? globalThis.fetch;
  const retry = opts.retry ?? 3;
  const timeout_ms = opts.timeout_ms ?? 60_000;

  for (let attempt = 0; attempt < retry; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout_ms);

    try {
      const response = await do_fetch(url, {
        method: opts.method ?? 'POST',
        headers: { 'Content-Type': 'application/json', ...opts.headers },
        body: opts.body != null ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
      });

      const text = await response.text();

      if (!response.ok) {
        throw new ApiError(response.status, text);
      }

      return { status: response.status, data: JSON.parse(text) };
    } catch (err) {
      if (attempt < retry - 1) {
        const backoff = Math.min(1000 * 2 ** attempt, 10_000);
        await delay(backoff);
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('unreachable');
}
