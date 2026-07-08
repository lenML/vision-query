import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { cwd } from 'node:process';

export type ProviderType = 'openai' | 'google';

export interface ModeConfig {
  desc?: string;
  system_prompt?: string;
  query?: string;
  response_format?: { type: 'json_object' | 'text' };
  json_extract?: string;
}

export interface ModelConfig {
  name: string;
  provider: ProviderType;
  api_key?: string;
  base_url?: string;
  rpm?: number;
  rpd?: number;
  tpm?: number;
  default_mode?: string;
  need_proxy?: boolean;
  never_proxy?: boolean;
  options?: Record<string, unknown>;
}

export interface Config {
  modes?: Record<string, ModeConfig>;
  models: ModelConfig[];
  image?: {
    resize?: boolean;
    max_size?: number;
    max_reduction?: number;
    transcode?: boolean;
    format?: 'jpeg' | 'png';
  };
  proxy?: string;
}

const BUILTIN_MODES: Record<string, ModeConfig> = {
  lite: {
    desc: 'Brief one-sentence response',
    system_prompt: 'You are a concise image analyst. Keep responses brief.',
  },
  default: {
    desc: 'Detailed Chinese description',
    system_prompt: 'You are a vision analysis assistant. Analyze the image and respond to the user query accurately.',
    query: '请详细描述这张图片的内容。',
  },
  high: {
    desc: 'Comprehensive analysis (composition, subject, colors, context)',
    system_prompt: 'You are a professional image analyst. Provide a comprehensive, detailed analysis covering composition, subject, colors, and context.',
    query: '请详细分析这张图片的各个方面。',
  },
  high_json: {
    desc: 'JSON output with description, composition, colors, mood',
    system_prompt: 'You are an image analysis assistant. Always respond in valid JSON format.',
    query: 'Analyze this image and return JSON with keys: description, composition, colors, mood.',
    response_format: { type: 'json_object' },
    json_extract: 'description',
  },
};

let _cached_config: Config | undefined;

function find_config(): string | undefined {
  const env_path = process.env['VISION_QUERY_CONFIG_PATH'];
  if (env_path != null) { return env_path; }
  const local = join(cwd(), 'vision-query.config.json');
  if (existsSync(local)) { return local; }
  const home = join(homedir(), '.vision-query.config.json');
  if (existsSync(home)) { return home; }
  return undefined;
}

function build_default_models(): ModelConfig[] {
  const models: ModelConfig[] = [];
  if (process.env['OPENAI_API_KEY']) {
    models.push({
      name: process.env['OPENAI_MODEL'] ?? 'gpt-4o-mini',
      provider: 'openai',
      api_key: process.env['OPENAI_API_KEY'],
      base_url: process.env['OPENAI_BASE_URL'],
    });
  }
  if (process.env['GOOGLE_API_KEY']) {
    models.push({
      name: process.env['GOOGLE_MODEL'] ?? 'gemini-2.0-flash-exp',
      provider: 'google',
      api_key: process.env['GOOGLE_API_KEY'],
    });
  }
  return models;
}

export function load_config(): Config {
  if (_cached_config != null) { return _cached_config; }
  const config_path = find_config();
  let raw: Record<string, unknown> = {};
  if (config_path != null) {
    raw = JSON.parse(readFileSync(config_path, 'utf-8'));
  }
  const config = raw as unknown as Config;
  if (!config.models || config.models.length === 0) {
    config.models = build_default_models();
  }
  _cached_config = config;
  return _cached_config;
}

export function resolve_mode(
  mode_name: string | undefined,
  user_modes: Record<string, ModeConfig> | undefined,
): ModeConfig {
  const name = mode_name ?? 'default';
  const builtin = BUILTIN_MODES[name];
  const user = user_modes?.[name];
  if (builtin == null && user == null) {
    return { ...BUILTIN_MODES['default'] };
  }
  return { ...builtin, ...user };
}

export function list_modes(): { name: string; desc: string }[] {
  const cfg = load_config();
  const result: { name: string; desc: string }[] = [];
  for (const [name, mode] of Object.entries(BUILTIN_MODES)) {
    result.push({ name, desc: mode.desc ?? '' });
  }
  if (cfg.modes) {
    for (const [name, mode] of Object.entries(cfg.modes)) {
      const existing = result.find((r) => r.name === name);
      if (existing) {
        existing.desc = mode.desc ?? existing.desc;
      } else {
        result.push({ name, desc: mode.desc ?? '' });
      }
    }
  }
  return result;
}
