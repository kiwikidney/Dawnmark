import { defaultSettings, mergeSettings } from "@/lib/defaults";
import { forgetPushDevice } from "@/lib/push/client";
import { localCollection, localDocument, removeKey, STORAGE_KEYS } from "@/lib/storage/repository";
import type { Hunt, Settings, Stand } from "@/lib/types";

export type AppSnapshot = {
  ready: boolean;
  settings: Settings;
  stands: Stand[];
  hunts: Hunt[];
};

const settingsRepo = localDocument(STORAGE_KEYS.settings, defaultSettings, mergeSettings);
const standsRepo = localCollection<Stand>(STORAGE_KEYS.stands);
const huntsRepo = localCollection<Hunt>(STORAGE_KEYS.hunts);

const SERVER_SNAPSHOT: AppSnapshot = {
  ready: false,
  settings: defaultSettings(),
  stands: [],
  hunts: [],
};

let snapshot: AppSnapshot = {
  ready: false,
  settings: defaultSettings(),
  stands: [],
  hunts: [],
};

const listeners = new Set<() => void>();

function emit(next: AppSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot() {
  return snapshot;
}

export function getServerSnapshot() {
  return SERVER_SNAPSHOT;
}

let hydration: Promise<void> | null = null;

export function whenHydrated(): Promise<void> {
  if (typeof window === "undefined") return new Promise(() => {});
  if (!hydration) {
    hydration = (async () => {
      const [settings, stands, hunts] = await Promise.all([
        settingsRepo.load(),
        standsRepo.list(),
        huntsRepo.list(),
      ]);
      emit({ ready: true, settings, stands, hunts });
    })();
  }
  return hydration;
}

export async function saveSettings(settings: Settings) {
  emit({ ...snapshot, settings });
  await settingsRepo.save(settings);
}

export async function saveStand(stand: Stand) {
  const stands = snapshot.stands.some((item) => item.id === stand.id)
    ? snapshot.stands.map((item) => (item.id === stand.id ? stand : item))
    : [...snapshot.stands, stand];
  emit({ ...snapshot, stands });
  await standsRepo.upsert(stand);
}

export async function deleteStand(id: string) {
  emit({ ...snapshot, stands: snapshot.stands.filter((stand) => stand.id !== id) });
  await standsRepo.remove(id);
}

export async function saveHunt(hunt: Hunt) {
  const hunts = snapshot.hunts.some((item) => item.id === hunt.id)
    ? snapshot.hunts.map((item) => (item.id === hunt.id ? hunt : item))
    : [hunt, ...snapshot.hunts];
  emit({ ...snapshot, hunts });
  await huntsRepo.upsert(hunt);
}

export async function deleteHunt(id: string) {
  emit({ ...snapshot, hunts: snapshot.hunts.filter((hunt) => hunt.id !== id) });
  await huntsRepo.remove(id);
}

export async function clearLocalData() {
  await forgetPushDevice().catch(() => undefined);
  removeKey(STORAGE_KEYS.settings);
  removeKey(STORAGE_KEYS.stands);
  removeKey(STORAGE_KEYS.hunts);
  removeKey(STORAGE_KEYS.weather);
  const settings = defaultSettings();
  emit({ ready: true, settings, stands: [], hunts: [] });
  await settingsRepo.save(settings);
}
