import { Redis } from '@upstash/redis';
import dotenv from 'dotenv';

dotenv.config();

const cleanEnv = (val?: string) => (val || '').trim().replace(/^["']|["']$/g, '').trim();
const REDIS_URL = cleanEnv(process.env.UPSTASH_REDIS_REST_URL);
const REDIS_TOKEN = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
const KEY_PREFIX = 'driveflow:';

export const isRedisConfigured = (): boolean => Boolean(REDIS_URL && REDIS_TOKEN);

export const redis = isRedisConfigured()
  ? new Redis({ url: REDIS_URL, token: REDIS_TOKEN })
  : null;

export async function redisGet<T>(key: string): Promise<T | null> {
  if (!redis) return null;
  try {
    const val = await redis.get<T>(`${KEY_PREFIX}${key}`);
    return val ?? null;
  } catch (err) {
    console.warn('[Redis] GET fallback:', (err as Error).message);
    return null;
  }
}

export async function redisSet(key: string, value: unknown, ttlSeconds = 120): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(`${KEY_PREFIX}${key}`, value, { ex: ttlSeconds });
  } catch (err) {
    console.warn('[Redis] SET warning:', (err as Error).message);
  }
}

export async function redisDel(key: string): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(`${KEY_PREFIX}${key}`);
  } catch (err) {
    console.warn('[Redis] DEL warning:', (err as Error).message);
  }
}

export async function getFileCacheVersion(): Promise<string> {
  if (!redis) return '1';
  try {
    const ver = await redis.get<number | string>(`${KEY_PREFIX}files:ver`);
    return ver ? String(ver) : '1';
  } catch {
    return '1';
  }
}

export async function invalidateFileCache(): Promise<void> {
  if (!redis) return;
  try {
    await redis.incr(`${KEY_PREFIX}files:ver`);
  } catch (err) {
    console.warn('[Redis] INCR warning:', (err as Error).message);
  }
}
