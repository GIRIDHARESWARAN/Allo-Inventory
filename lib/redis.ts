import { Redis } from "@upstash/redis";

// Redis is optional — only used for idempotency keys.
// If UPSTASH_REDIS_REST_URL is not set, idempotency is skipped gracefully.

let redis: Redis | null = null;

if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
  redis = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
  });
}

export { redis };

export const IDEMPOTENCY_TTL_SECONDS = 60 * 60 * 24; // 24 hours

/**
 * Get a cached idempotency response from Redis.
 * Returns null if Redis is unavailable or key not found.
 */
export async function getIdempotencyCache(key: string): Promise<unknown | null> {
  if (!redis) return null;
  try {
    return await redis.get(`idem:${key}`);
  } catch {
    return null;
  }
}

/**
 * Store an idempotency response in Redis with 24h TTL.
 * Fails silently if Redis is unavailable.
 */
export async function setIdempotencyCache(key: string, value: unknown): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(`idem:${key}`, value, { ex: IDEMPOTENCY_TTL_SECONDS });
  } catch {
    // Redis failure is non-fatal — idempotency degrades gracefully
  }
}
