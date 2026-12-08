import Redis from "ioredis";
import { env } from "./env";
import { logger } from "./logger";

const globalForRedis = globalThis as unknown as { redis?: Redis };

/** Shared Redis connection (lazy — only created when first used). */
export function getRedis(): Redis {
  if (!globalForRedis.redis) {
    globalForRedis.redis = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });
    globalForRedis.redis.on("error", (error) => {
      logger.error({ err: error }, "Redis connection error");
    });
  }
  return globalForRedis.redis;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  limit: number;
}

/**
 * Fixed-window rate limiter backed by Redis. Fail-CLOSED: if Redis is
 * unreachable we deny the request rather than let an unbounded burst
 * through — availability of the limiter is a security property.
 */
export class RateLimiter {
  private redis: Redis;

  constructor(redis: Redis = getRedis()) {
    this.redis = redis;
  }

  async checkLimit(key: string, limit: number, windowSec: number): Promise<RateLimitResult> {
    const redisKey = `ratelimit:${key}`;
    const now = Date.now();
    const windowMs = windowSec * 1000;
    try {
      const count = await this.redis.incr(redisKey);
      if (count === 1) {
        await this.redis.pexpire(redisKey, windowMs);
      }
      const ttlMs = await this.redis.pttl(redisKey);
      const resetAt = new Date(now + (ttlMs > 0 ? ttlMs : windowMs));
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetAt, limit };
    } catch (error) {
      logger.error({ err: error, key }, "Rate limiter Redis failure — failing closed");
      return { allowed: false, remaining: 0, resetAt: new Date(now + windowMs), limit };
    }
  }
}

export const rateLimiter = new RateLimiter();
