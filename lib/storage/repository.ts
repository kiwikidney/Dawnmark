/**
 * Small persistence seam.
 *
 * Screens talk to these interfaces, not to localStorage. A later API-backed
 * implementation can replace `localCollection` / `localDocument` without
 * changing stands, hunts, or settings.
 */

export interface CollectionRepository<T extends { id: string }> {
  list(): Promise<T[]>;
  get(id: string): Promise<T | null>;
  upsert(item: T): Promise<T>;
  remove(id: string): Promise<void>;
}

export interface DocumentRepository<T> {
  load(): Promise<T>;
  save(value: T): Promise<void>;
}

export function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function removeKey(key: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(key);
}

export function localCollection<T extends { id: string }>(key: string): CollectionRepository<T> {
  return {
    async list() {
      const stored = readJson<T[]>(key);
      return Array.isArray(stored) ? stored : [];
    },
    async get(id) {
      const all = await this.list();
      return all.find((item) => item.id === id) ?? null;
    },
    async upsert(item) {
      const all = await this.list();
      const index = all.findIndex((existing) => existing.id === item.id);
      if (index >= 0) all[index] = item;
      else all.push(item);
      writeJson(key, all);
      return item;
    },
    async remove(id) {
      const all = await this.list();
      writeJson(
        key,
        all.filter((item) => item.id !== id),
      );
    },
  };
}

export function localDocument<T>(key: string, fallback: () => T, merge: (raw: unknown) => T): DocumentRepository<T> {
  return {
    async load() {
      const stored = readJson<unknown>(key);
      if (stored == null) return fallback();
      return merge(stored);
    },
    async save(value) {
      writeJson(key, value);
    },
  };
}

export const STORAGE_KEYS = {
  settings: "dawnmark.settings",
  stands: "dawnmark.stands",
  hunts: "dawnmark.hunts",
  weather: "dawnmark.weatherCache",
} as const;
