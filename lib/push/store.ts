import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { AlertLevel, PushSubscriptionRecord, SentAlerts } from "@/lib/push/types";

const ID_SET = "dawnmark:push:ids";

export class PushConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PushConfigError";
  }
}

export interface PushSubscriptionStore {
  get(endpoint: string): Promise<PushSubscriptionRecord | null>;
  upsert(record: PushSubscriptionRecord): Promise<void>;
  remove(endpoint: string): Promise<void>;
  list(): Promise<PushSubscriptionRecord[]>;
}

type RedisRest = { url: string; token: string };

/** Upstash REST is the Marketplace default. Legacy Vercel KV names still work. */
export function redisRestConfig(): RedisRest | null {
  const url = firstEnv("UPSTASH_REDIS_REST_URL", "KV_REST_API_URL");
  const token = firstEnv("UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_TOKEN");
  if (!url || !token) return null;
  return { url, token };
}

let redisClient: Redis | null = null;

function redis(): Redis {
  const config = redisRestConfig();
  if (!config) {
    throw new PushConfigError("Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.");
  }
  if (!redisClient) redisClient = new Redis({ url: config.url, token: config.token });
  return redisClient;
}

export function getPushStore(): PushSubscriptionStore {
  return {
    async get(endpoint) {
      const value = await redis().get<unknown>(recordKey(endpoint));
      return coerceRecord(value);
    },
    async upsert(record) {
      const id = subscriptionId(record.endpoint);
      const client = redis();
      await client.set(recordKey(record.endpoint), record);
      await client.sadd(ID_SET, id);
    },
    async remove(endpoint) {
      const id = subscriptionId(endpoint);
      const client = redis();
      await client.del(recordKey(endpoint));
      await client.srem(ID_SET, id);
    },
    async list() {
      const ids = await redis().smembers(ID_SET);
      if (!ids.length) return [];
      const records: PushSubscriptionRecord[] = [];
      for (const id of ids) {
        const value = await redis().get<unknown>(`dawnmark:push:sub:${id}`);
        const record = coerceRecord(value);
        if (record) records.push(record);
      }
      return records;
    },
  };
}

function recordKey(endpoint: string): string {
  return `dawnmark:push:sub:${subscriptionId(endpoint)}`;
}

function subscriptionId(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex");
}

function firstEnv(...names: string[]): string | null {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

function coerceRecord(value: unknown): PushSubscriptionRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<PushSubscriptionRecord>;
  if (typeof record.endpoint !== "string" || !record.keys || !record.prefs || !record.sent) return null;
  if (typeof record.keys.p256dh !== "string" || typeof record.keys.auth !== "string") return null;
  return {
    endpoint: record.endpoint,
    keys: { p256dh: record.keys.p256dh, auth: record.keys.auth },
    prefs: record.prefs,
    sent: coerceSent(record.sent),
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : new Date(0).toISOString(),
  };
}

function coerceSent(sent: SentAlerts): SentAlerts {
  const days: SentAlerts["days"] = {};
  const fronts: SentAlerts["fronts"] = {};
  for (const [date, level] of Object.entries(sent.days ?? {})) {
    if (level === "excellent" || level === "good") days[date] = level satisfies AlertLevel;
  }
  for (const [date, rank] of Object.entries(sent.fronts ?? {})) {
    if (rank === 1 || rank === 2) fronts[date] = rank;
  }
  return { days, fronts };
}
