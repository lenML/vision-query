import { Jimp, JimpMime } from 'jimp';
import { readFile } from 'node:fs/promises';
import type { ProcessedImage } from './providers/registry.js';

export interface ProcessOptions {
  resize?: boolean;
  max_size?: number;
  max_reduction?: number;
  transcode?: boolean;
  format?: string;
}

type JimpMimeType = 'image/bmp' | 'image/gif' | 'image/jpeg' | 'image/png' | 'image/tiff';

const DEFAULT_MAX_SIZE = 1024;
const DEFAULT_MAX_REDUCTION = 0.5;

function is_url(path: string): boolean {
  return path.startsWith('http://') || path.startsWith('https://');
}

async function download_image(url: string): Promise<Buffer> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Download failed: ${response.statusText}`);
  }

  return Buffer.from(await response.arrayBuffer());
}

/**
 * Process a single image: download if URL, resize, and optionally transcode.
 * @param path - Local file path or HTTP(S) URL
 * @param options - Processing options
 * @returns Processed image buffer with MIME type
 */
export async function process_image(
  path: string,
  options: ProcessOptions = {},
): Promise<ProcessedImage> {
  const do_resize = options.resize ?? true;
  const max_size = options.max_size ?? DEFAULT_MAX_SIZE;
  const max_reduction = options.max_reduction ?? DEFAULT_MAX_REDUCTION;
  const do_transcode = options.transcode ?? true;
  const format = options.format ?? 'jpeg';

  // read or download image
  const input_buffer = is_url(path)
    ? await download_image(path)
    : await readFile(path);

  const image = await Jimp.read(input_buffer);

  // resize if needed, cap reduction at max_reduction
  if (do_resize) {
    const orig_width = image.bitmap.width;
    const orig_height = image.bitmap.height;
    const max_dim = Math.max(orig_width, orig_height);

    if (max_dim > max_size) {
      const raw_scale = max_size / max_dim;
      const scale = Math.max(max_reduction, raw_scale);
      const new_width = Math.round(orig_width * scale);
      const new_height = Math.round(orig_height * scale);
      image.resize({ w: new_width, h: new_height });
    }
  }

  if (do_transcode) {
    const mime: JimpMimeType = format === 'png' ? 'image/png' : 'image/jpeg';
    const data = await image.getBuffer(mime);

    return { data, mime_type: mime };
  }

  // keep original format
  const mime: JimpMimeType = (image.mime ?? JimpMime.png) as JimpMimeType;
  const data = await image.getBuffer(mime);

  return { data, mime_type: mime };
}
