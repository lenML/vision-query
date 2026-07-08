import { ProxyAgent as UndiciProxyAgent, Socks5ProxyAgent, request as undici_request, type Dispatcher } from 'undici';

const proxy_cache = new Map<string, typeof fetch>();

function get_proxied_fetch(proxy_url: string): typeof fetch {
  const cached = proxy_cache.get(proxy_url);
  if (cached != null) { return cached; }

  // SOCKS5 proxy: undici fetch + Socks5ProxyAgent broken in v8.7.0, use undici.request directly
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
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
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

/** 根据模型偏好 + 全局配置，决定用代理还是直连。 */
export function resolve_fetch(
  need_proxy: boolean | undefined,
  never_proxy: boolean | undefined,
  config_proxy: string | undefined,
): typeof fetch {
  // need_proxy: 强制代理，没有则报错
  if (need_proxy) {
    const url = config_proxy ?? env_proxy_url();
    if (url == null) { throw new Error('need_proxy=true but no proxy configured'); }
    return get_proxied_fetch(url);
  }

  // never_proxy: 强制直连
  if (never_proxy) { return globalThis.fetch; }

  // 默认：有配置就用代理，否则直连
  const url = config_proxy ?? env_proxy_url();
  if (url != null) { return get_proxied_fetch(url); }

  return globalThis.fetch;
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
