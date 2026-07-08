import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface RateLimitConfig {
  rpm?: number;
  rpd?: number;
  tpm?: number;
}

export class RateLimitError extends Error {
  retry_after_ms: number;

  constructor(retry_after_ms: number) {
    const seconds = Math.ceil(retry_after_ms / 1000);
    super(`Rate limit exceeded. Retry after ${seconds} seconds.`);
    this.name = 'RateLimitError';
    this.retry_after_ms = retry_after_ms;
  }
}

const EVENTS_PATH = join(homedir(), '.vision-query.events.jsonl');
const DAY_MS = 86_400_000;
const MIN_MS = 60_000;

interface Event {
  ts: number;
  tokens?: number;
}

function load_events(): Event[] {
  if (!existsSync(EVENTS_PATH)) return [];
  const cutoff = Date.now() - DAY_MS;
  const lines = readFileSync(EVENTS_PATH, 'utf-8').split('\n').filter(Boolean);
  const events: Event[] = [];
  let dropped = 0;
  for (const line of lines) {
    try {
      const e = JSON.parse(line) as Event;
      if (e.ts >= cutoff) { events.push(e); } else { dropped++; }
    } catch { /* skip corrupt lines */ }
  }
  // compact file if stale entries exist
  if (dropped > 0) {
    try {
      writeFileSync(EVENTS_PATH, events.map((e) => JSON.stringify(e)).join('\n') + '\n', 'utf-8');
    } catch { /* best effort */ }
  }
  return events;
}

function append_event(e: Event): void {
  try {
    appendFileSync(EVENTS_PATH, JSON.stringify(e) + '\n', 'utf-8');
  } catch { /* best effort */ }
}

/**
 * Sliding-window rate limiter.
 * check() throws RateLimitError if exceeded — triggers fallback.
 * record() marks a successful request.
 */
export class RateLimiter {
  private rpm?: number;
  private rpd?: number;
  private tpm?: number;

  private requests_min: number[] = [];
  private requests_day: number[] = [];
  private token_bucket: { time: number; tokens: number }[] = [];

  constructor(config: RateLimitConfig = {}) {
    this.rpm = config.rpm;
    this.rpd = config.rpd;
    this.tpm = config.tpm;
    this.replay_events();
  }

  /** Load persisted events from the last day into sliding windows. */
  private replay_events(): void {
    const now = Date.now();
    for (const e of load_events()) {
      if (now - e.ts < MIN_MS) this.requests_min.push(e.ts);
      if (now - e.ts < DAY_MS) this.requests_day.push(e.ts);
      if (e.tokens != null && e.tokens > 0) {
        this.token_bucket.push({ time: e.ts, tokens: e.tokens });
      }
    }
  }

  /** Throw RateLimitError if a new request would exceed limits. */
  check(tokens?: number): void {
    const now = Date.now();
    this.purge(now);

    if (this.rpm != null && this.requests_min.length >= this.rpm) {
      const wait = MIN_MS - (now - this.requests_min[0]!);
      throw new RateLimitError(Math.max(0, wait));
    }

    if (this.rpd != null && this.requests_day.length >= this.rpd) {
      const wait = DAY_MS - (now - this.requests_day[0]!);
      throw new RateLimitError(Math.max(0, wait));
    }

    if (this.tpm != null && tokens != null && tokens > 0) {
      const used = this.token_bucket.reduce((s, b) => s + b.tokens, 0);
      if (used + tokens > this.tpm) {
        const wait = MIN_MS - (now - this.token_bucket[0]!.time);
        throw new RateLimitError(Math.max(0, wait));
      }
    }
  }

  /** Record a successful API request. */
  record(tokens?: number): void {
    const now = Date.now();
    this.requests_min.push(now);
    this.requests_day.push(now);
    if (tokens != null && tokens > 0) {
      this.token_bucket.push({ time: now, tokens });
    }
    append_event({ ts: now, tokens });
  }

  private purge(now: number): void {
    this.requests_min = this.requests_min.filter((t) => now - t < MIN_MS);
    this.requests_day = this.requests_day.filter((t) => now - t < DAY_MS);
    this.token_bucket = this.token_bucket.filter((t) => now - t.time < MIN_MS);
  }
}
