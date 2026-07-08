import { api_request, resolve_fetch } from '../fetch.js';
import type { ModelProvider, ProcessedImage } from './registry.js';
import type { RateLimitConfig } from '../rate_limiter.js';
import { RateLimiter } from '../rate_limiter.js';
import { format_output } from '../response.js';

export interface OpenAIProviderOptions {
  api_key?: string;
  base_url?: string;
  model?: string;
  rate_limit?: RateLimitConfig;
  need_proxy?: boolean;
  never_proxy?: boolean;
  config_proxy?: string;
  options?: Record<string, unknown>;
}

export class OpenAIProvider implements ModelProvider {
  private api_key: string;
  private base_url: string;
  private model: string;
  private limiter: RateLimiter;
  private do_fetch: typeof fetch;
  private options?: Record<string, unknown>;

  constructor(options: OpenAIProviderOptions = {}) {
    this.api_key = options.api_key ?? process.env['OPENAI_API_KEY'] ?? '';
    this.base_url = options.base_url ?? process.env['OPENAI_BASE_URL'] ?? 'https://api.openai.com/v1';
    this.model = options.model ?? process.env['OPENAI_MODEL'] ?? 'gpt-4o-mini';
    this.limiter = new RateLimiter(options.rate_limit);
    this.do_fetch = resolve_fetch(options.need_proxy, options.never_proxy, options.config_proxy);
    this.options = options.options;
  }

  async chat_with_image(params: {
    images: ProcessedImage[];
    query: string;
    system_prompt?: string;
    response_format?: { type: 'json_object' | 'text' };
    json_extract?: string;
  }): Promise<string> {
    this.limiter.check();

    const messages: Record<string, unknown>[] = [];

    if (params.system_prompt) {
      messages.push({ role: 'system', content: params.system_prompt });
    }

    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: params.query },
        ...params.images.map((img) => ({
          type: 'image_url',
          image_url: { url: `data:${img.mime_type};base64,${img.data.toString('base64')}` },
        })),
      ],
    });

    const body: Record<string, unknown> = { model: this.model, messages, ...this.options };

    if (params.response_format?.type === 'json_object') {
      body['response_format'] = { type: 'json_object' };
    }

    const { data } = await api_request(
      `${this.base_url}/chat/completions`,
      { headers: { Authorization: `Bearer ${this.api_key}` }, body },
      this.do_fetch,
    );

    this.limiter.record();

    const root = data as {
      choices: { message: { content: string | null } }[];
    };

    return format_output(root.choices[0]?.message?.content ?? '', params.json_extract);
  }
}
