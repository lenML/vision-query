import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ProcessedImage } from './providers/registry.js';

const CACHE_PATH = join(homedir(), '.vision-query.cache.json');
const CACHE_TTL_MS = 7 * 86_400_000; // 7 days

interface CacheRecord {
  result: string;
  ts: number;
}

type CacheStore = Record<string, CacheRecord>;

function load_cache(): CacheStore {
  if (!existsSync(CACHE_PATH)) return {};
  try {
    return JSON.parse(readFileSync(CACHE_PATH, 'utf-8'));
  } catch {
    return {};
  }
}

function save_cache(store: CacheStore): void {
  try {
    writeFileSync(CACHE_PATH, JSON.stringify(store) + String.fromCharCode(10), 'utf-8');
  } catch { /* best effort */ }
}

function prune(store: CacheStore): void {
  const cutoff = Date.now() - CACHE_TTL_MS;
  for (const key of Object.keys(store)) {
    if (store[key].ts < cutoff) delete store[key];
  }
}

export function cache_key(images: ProcessedImage[], query: string, mode: string): string {
  const h = createHash('sha256');
  for (const img of images) {
    h.update(img.data);
  }
  h.update(query);
  h.update(mode);
  return h.digest('hex');
}

export function cache_get(key: string): string | undefined {
  const store = load_cache();
  const rec = store[key];
  if (rec == null) return;
  if (Date.now() - rec.ts > CACHE_TTL_MS) {
    delete store[key];
    save_cache(store);
    return;
  }
  return rec.result;
}

export function cache_set(key: string, result: string): void {
  const store = load_cache();
  store[key] = { result, ts: Date.now() };
  prune(store);
  save_cache(store);
}
