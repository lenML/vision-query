import { describe, it, expect } from 'vitest';

describe('CLI argument parsing', () => {
  it('should throw when no args', async () => {
    const { parse_args, CliError } = await import('../src/cli.js');
    expect(() => parse_args([])).toThrow(CliError);
  });

  it('should parse single image path', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args(['photo.png']);
    expect(opts.image_paths).toEqual(['photo.png']);
    expect(opts.query).toBe('');
    expect(opts.no_compress).toBe(false);
    expect(opts.no_transcode).toBe(false);
    expect(opts.mode).toBeUndefined();
  });

  it('should parse multiple image paths', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args(['a.png', 'b.jpg']);
    expect(opts.image_paths).toEqual(['a.png', 'b.jpg']);
  });

  it('should parse -q flag', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args(['-q', 'what is this', 'img.png']);
    expect(opts.query).toBe('what is this');
    expect(opts.image_paths).toEqual(['img.png']);
  });

  it('should parse --mode flag', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args(['--mode', 'high', 'img.png']);
    expect(opts.mode).toBe('high');
  });

  it('should parse --no-compress', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args(['--no-compress', 'img.png']);
    expect(opts.no_compress).toBe(true);
  });

  it('should parse --no-transcode', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args(['--no-transcode', 'img.png']);
    expect(opts.no_transcode).toBe(true);
  });

  it('should parse all flags together', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args([
      '--no-compress', '--no-transcode',
      '--mode', 'lite',
      '-q', 'analyze',
      'a.png', 'b.png',
    ]);
    expect(opts.no_compress).toBe(true);
    expect(opts.no_transcode).toBe(true);
    expect(opts.mode).toBe('lite');
    expect(opts.query).toBe('analyze');
    expect(opts.image_paths).toEqual(['a.png', 'b.png']);
  });

  it('should throw on unknown flag', async () => {
    const { parse_args, CliError } = await import('../src/cli.js');
    expect(() => parse_args(['--unknown', 'img.png'])).toThrow(CliError);
  });

  it('should throw when --query missing value', async () => {
    const { parse_args, CliError } = await import('../src/cli.js');
    expect(() => parse_args(['-q'])).toThrow(CliError);
  });

  it('should accept URLs as image paths', async () => {
    const { parse_args } = await import('../src/cli.js');
    const opts = parse_args(['https://example.com/img.jpg']);
    expect(opts.image_paths).toEqual(['https://example.com/img.jpg']);
  });
});
