import { api_request, resolve_fetch } from '../fetch.js';
import type { ModelProvider, ProcessedImage } from './registry.js';
import type { RateLimitConfig } from '../rate_limiter.js';
import { RateLimiter } from '../rate_limiter.js';
import { format_output } from '../response.js';

const DEFAULT_API_VERSION = '2026-05-20';

export interface GoogleProviderOptions {
  api_key?: string;
  model?: string;
  rate_limit?: RateLimitConfig;
  need_proxy?: boolean;
  never_proxy?: boolean;
  config_proxy?: string;
}

export class GoogleProvider implements ModelProvider {
  private api_key: string;
  private model: string;
  private limiter: RateLimiter;
  private do_fetch: typeof fetch;

  constructor(options: GoogleProviderOptions = {}) {
    this.api_key = options.api_key ?? process.env['GOOGLE_API_KEY'] ?? '';
    this.model = options.model ?? process.env['GOOGLE_MODEL'] ?? 'gemini-2.0-flash-exp';
    this.limiter = new RateLimiter(options.rate_limit);
    this.do_fetch = resolve_fetch(options.need_proxy, options.never_proxy, options.config_proxy);
  }

  async chat_with_image(params: {
    images: ProcessedImage[];
    query: string;
    system_prompt?: string;
    response_format?: { type: 'json_object' | 'text' };
    json_extract?: string;
  }): Promise<string> {
    this.limiter.check();

    const input: Record<string, unknown>[] = [
      { type: 'text', text: params.query },
      ...params.images.map((img) => ({
        type: 'image',
        data: img.data.toString('base64'),
        mime_type: img.mime_type,
      })),
    ];

    const { data } = await api_request(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
      {
        headers: {
          'x-goog-api-key': this.api_key,
          'Api-Revision': DEFAULT_API_VERSION,
        },
        body: { model: this.model, input },
      },
      this.do_fetch,
    );

    // parse usage for tpm tracking
    const usage = (data as { usage?: { total_input_tokens?: number } }).usage;
    const input_tokens = usage?.total_input_tokens;
    this.limiter.record(input_tokens);

    const root = data as {
      steps?: { type: string; content: { type: string; text: string }[] }[];
    };

    const output_step = root.steps?.find((s) => s.type === 'model_output');
    const raw = output_step?.content?.[0]?.text ?? '';

    return format_output(raw, params.json_extract);
  }
}
