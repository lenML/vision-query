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
  }

  /** Throw RateLimitError if a new request would exceed limits. */
  check(tokens?: number): void {
    const now = Date.now();
    this.purge(now);

    if (this.rpm != null && this.requests_min.length >= this.rpm) {
      const wait = 60_000 - (now - this.requests_min[0]!);
      throw new RateLimitError(Math.max(0, wait));
    }

    if (this.rpd != null && this.requests_day.length >= this.rpd) {
      const wait = 86_400_000 - (now - this.requests_day[0]!);
      throw new RateLimitError(Math.max(0, wait));
    }

    if (this.tpm != null && tokens != null && tokens > 0) {
      const used = this.token_bucket.reduce((s, b) => s + b.tokens, 0);
      if (used + tokens > this.tpm) {
        const wait = 60_000 - (now - this.token_bucket[0]!.time);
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
  }

  private purge(now: number): void {
    this.requests_min = this.requests_min.filter((t) => now - t < 60_000);
    this.requests_day = this.requests_day.filter((t) => now - t < 86_400_000);
    this.token_bucket = this.token_bucket.filter((t) => now - t.time < 60_000);
  }
}
