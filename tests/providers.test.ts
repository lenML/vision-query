import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { create_providers } from '../src/providers/registry.js';
import { OpenAIProvider } from '../src/providers/openai.js';
import { GoogleProvider } from '../src/providers/google.js';
import type { ModelConfig, Config } from '../src/config.js';

function make_cfg(models: ModelConfig[]): Config {
  return { models };
}

describe('Provider registry', () => {
  beforeEach(() => {
    process.env['OPENAI_API_KEY'] = 'test-key';
    process.env['GOOGLE_API_KEY'] = 'test-key';
  });

  afterEach(() => {
    delete process.env['OPENAI_API_KEY'];
    delete process.env['GOOGLE_API_KEY'];
  });

  it('should create OpenAIProvider from model config', () => {
    const models: ModelConfig[] = [
      { name: 'gpt-4o-mini', provider: 'openai' },
    ];
    const providers = create_providers(models, make_cfg(models));
    expect(providers).toHaveLength(1);
    expect(providers[0]).toBeInstanceOf(OpenAIProvider);
  });

  it('should create GoogleProvider from model config', () => {
    const models: ModelConfig[] = [
      { name: 'gemini-2.0-flash-exp', provider: 'google' },
    ];
    const providers = create_providers(models, make_cfg(models));
    expect(providers).toHaveLength(1);
    expect(providers[0]).toBeInstanceOf(GoogleProvider);
  });

  it('should create multiple providers from models array', () => {
    const models: ModelConfig[] = [
      { name: 'gpt-4o-mini', provider: 'openai' },
      { name: 'gemini-2.0-flash-exp', provider: 'google' },
    ];
    const providers = create_providers(models, make_cfg(models));
    expect(providers).toHaveLength(2);
    expect(providers[0]).toBeInstanceOf(OpenAIProvider);
    expect(providers[1]).toBeInstanceOf(GoogleProvider);
  });

  it('should throw for unknown provider type', () => {
    const models = [
      { name: 'x', provider: 'unknown' },
    ] as unknown as ModelConfig[];
    const cfg = make_cfg(models);
    expect(() => create_providers(models, cfg)).toThrow();
  });
});
