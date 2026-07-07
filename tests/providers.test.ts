import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { create_providers } from '../src/providers/registry.js';
import { OpenAIProvider } from '../src/providers/openai.js';
import { GoogleProvider } from '../src/providers/google.js';
import type { ModelConfig } from '../src/config.js';

describe('Provider registry', () => {
  beforeEach(() => {
    process.env['OPENAI_API_KEY'] = 'test-key';
    process.env['GOOGLE_API_KEY'] = 'test-key';
  });

  afterEach(() => {
    delete process.env['OPENAI_API_KEY'];
    delete process.env['GOOGLE_API_KEY'];
  });

  /**
   * openai model 场景
   * Given 一个 openai 类型的 model 配置
   * When create_providers
   * Then 返回 OpenAIProvider
   */
  it('should create OpenAIProvider from model config', () => {
    const models: ModelConfig[] = [
      { name: 'gpt-4o-mini', provider: 'openai' },
    ];
    const providers = create_providers(models);
    expect(providers).toHaveLength(1);
    expect(providers[0]).toBeInstanceOf(OpenAIProvider);
  });

  /**
   * google model 场景
   * Given 一个 google 类型的 model 配置
   * When create_providers
   * Then 返回 GoogleProvider
   */
  it('should create GoogleProvider from model config', () => {
    const models: ModelConfig[] = [
      { name: 'gemini-2.0-flash-exp', provider: 'google' },
    ];
    const providers = create_providers(models);
    expect(providers).toHaveLength(1);
    expect(providers[0]).toBeInstanceOf(GoogleProvider);
  });

  /**
   * 多 model 场景
   * Given models 数组包含两个 model
   * When create_providers
   * Then 返回对应数量的 provider
   */
  it('should create multiple providers from models array', () => {
    const models: ModelConfig[] = [
      { name: 'gpt-4o-mini', provider: 'openai' },
      { name: 'gemini-2.0-flash-exp', provider: 'google' },
    ];
    const providers = create_providers(models);
    expect(providers).toHaveLength(2);
    expect(providers[0]).toBeInstanceOf(OpenAIProvider);
    expect(providers[1]).toBeInstanceOf(GoogleProvider);
  });

  /**
   * 未知 provider 场景
   * Given provider 类型为 'unknown'
   * When create_providers
   * Then 抛出错误
   */
  it('should throw for unknown provider type', () => {
    const models = [
      { name: 'x', provider: 'unknown' },
    ] as unknown as ModelConfig[];
    expect(() => create_providers(models)).toThrow();
  });
});
