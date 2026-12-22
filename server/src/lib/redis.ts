// Upstash Redis (REST) — serverless-friendly, used for rate limiting and any
// short-lived caching (e.g. search result caching, OTP throttles).
import { Redis } from '@upstash/redis';
import { env } from '../config/env.js';

export const redis = new Redis({
  url: env.UPSTASH_REDIS_REST_URL,
  token: env.UPSTASH_REDIS_REST_TOKEN,
});

/** Bound a Redis call where the caller has a safe answer without it. */
export function withinTime<T>(work: Promise<T>, ms = 1500): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Redis timeout')), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
