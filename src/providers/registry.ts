import type { Config, ModelConfig } from '../config.js';
import { OpenAIProvider } from './openai.js';
import { GoogleProvider } from './google.js';
import type { RateLimitConfig } from '../rate_limiter.js';

export interface ProcessedImage {
  data: Buffer;
  mime_type: string;
}

export interface ModelProvider {
  chat_with_image(params: {
    images: ProcessedImage[];
    query: string;
    system_prompt?: string;
    response_format?: { type: 'json_object' | 'text' };
    json_extract?: string;
  }): Promise<string>;
}

function build_provider(mc: ModelConfig, cfg: Config): ModelProvider {
  const rate_limit: RateLimitConfig = { rpm: mc.rpm, rpd: mc.rpd, tpm: mc.tpm };

  switch (mc.provider) {
    case 'openai': {
      return new OpenAIProvider({
        api_key: mc.api_key,
        base_url: mc.base_url,
        model: mc.name,
        rate_limit,
        need_proxy: mc.need_proxy,
        never_proxy: mc.never_proxy,
        config_proxy: cfg.proxy,
        options: mc.options,
      });
    }

    case 'google': {
      return new GoogleProvider({
        api_key: mc.api_key,
        model: mc.name,
        rate_limit,
        need_proxy: mc.need_proxy,
        never_proxy: mc.never_proxy,
        config_proxy: cfg.proxy,
      });
    }

    default: {
      throw new Error(`Unknown provider type: ${mc.provider satisfies never}`);
    }
  }
}

export function create_providers(models: ModelConfig[], cfg: Config): ModelProvider[] {
  return models.map((m) => build_provider(m, cfg));
}

export async function try_providers(
  providers: ModelProvider[],
  params: {
    images: ProcessedImage[];
    query: string;
    system_prompt?: string;
    response_format?: { type: 'json_object' | 'text' };
    json_extract?: string;
  },
): Promise<string> {
  for (const provider of providers) {
    try {
      return await provider.chat_with_image(params);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`Provider failed: ${msg}`);
    }
  }

  throw new Error('All providers failed');
}
