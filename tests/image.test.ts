import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Jimp } from 'jimp';

describe('Image processing', () => {
  let test_img_path: string;
  let tmp_dir: string;

  beforeAll(async () => {
    tmp_dir = mkdtempSync(join(tmpdir(), 'vision-query-test-'));
    const img = new Jimp({ width: 200, height: 100, color: 0xFF0000FF });
    const buf = await img.getBuffer('image/png');
    test_img_path = join(tmp_dir, 'test.png');
    writeFileSync(test_img_path, buf);
  });

  afterAll(() => {
    rmSync(tmp_dir, { recursive: true, force: true });
  });

  /**
   * 基本处理场景
   * Given 200x100 PNG 图片，不缩放不转码
   * When 执行 process_image
   * Then 返回 PNG 的 ProcessedImage
   */
  it('should process image without resize or transcode', async () => {
    const { process_image } = await import('../src/image');
    const result = await process_image(test_img_path, {
      resize: false,
      transcode: false,
    });
    expect(result.data).toBeInstanceOf(Buffer);
    expect(result.mime_type).toBe('image/png');
  });

  /**
   * 缩放场景
   * Given 200x100 图片，max_size=50
   * When 执行 process_image 开启缩放
   * Then 长边 50，宽高比保持 (50x25)
   */
  it('should resize image', async () => {
    const { process_image } = await import('../src/image');
    const result = await process_image(test_img_path, {
      resize: true,
      max_size: 50,
      max_reduction: 0,
      transcode: false,
    });
    const img = await Jimp.read(result.data);
    expect(img.bitmap.width).toBe(50);
    expect(img.bitmap.height).toBe(25);
  });

  /**
   * 转码场景
   * Given PNG 图片
   * When 开启转码（默认 jpeg）
   * Then 返回 image/jpeg
   */
  it('should transcode to JPEG', async () => {
    const { process_image } = await import('../src/image');
    const result = await process_image(test_img_path, {
      resize: false,
      transcode: true,
    });
    expect(result.mime_type).toBe('image/jpeg');
  });

  /**
   * 缩放上限场景
   * Given 200x100 图片，max_size=10，max_reduction=0.5
   * When process_image
   * Then 缩放不低于 0.5，结果为 100x50
   */
  it('should cap resize reduction at max_reduction', async () => {
    const { process_image } = await import('../src/image');
    const result = await process_image(test_img_path, {
      resize: true,
      max_size: 10,
      max_reduction: 0.5,
      transcode: false,
    });
    const img = await Jimp.read(result.data);
    expect(img.bitmap.width).toBe(100);
    expect(img.bitmap.height).toBe(50);
  });
});
