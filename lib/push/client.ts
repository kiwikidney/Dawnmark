import { clearEndpoint, readEndpoint, writeEndpoint } from "@/lib/push/local";
import type { Settings } from "@/lib/types";

export type DevicePush = {
  ios: boolean;
  standalone: boolean;
  supported: boolean;
  permission: NotificationPermission | "unsupported";
};

type SyncSnapshot = { error: string | null };

const listeners = new Set<() => void>();
const SYNC_OK = { error: null };
let syncSnapshot: { error: string | null } = SYNC_OK;
let syncTimer: ReturnType<typeof setTimeout> | null = null;

const deviceListeners = new Set<() => void>();
let deviceSnapshot: DevicePush | null = null;

const endpointListeners = new Set<() => void>();
let endpointVersion = 0;
let endpointCache: { version: number; value: string | null } | null = null;

export function subscribeDevice(listener: () => void) {
  deviceListeners.add(listener);
  return () => deviceListeners.delete(listener);
}

export function getDeviceSnapshot(): DevicePush | null {
  if (typeof window === "undefined") return null;
  if (!deviceSnapshot) deviceSnapshot = readDevice();
  return deviceSnapshot;
}

export function getDeviceServerSnapshot(): DevicePush | null {
  return null;
}

export function refreshDevice(): void {
  if (typeof window === "undefined") return;
  deviceSnapshot = readDevice();
  for (const listener of deviceListeners) listener();
}

export function subscribeEndpoint(listener: () => void) {
  endpointListeners.add(listener);
  return () => endpointListeners.delete(listener);
}

export function getEndpointSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  if (!endpointCache || endpointCache.version !== endpointVersion) {
    endpointCache = { version: endpointVersion, value: readEndpoint() };
  }
  return endpointCache.value;
}

export function getEndpointServerSnapshot(): string | null {
  return null;
}

export function publishEndpoint() {
  endpointVersion += 1;
  endpointCache = null;
  for (const listener of endpointListeners) listener();
}

export function subscribePushSync(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPushSyncSnapshot(): SyncSnapshot {
  return syncSnapshot;
}

export function getPushSyncServerSnapshot(): SyncSnapshot {
  return SYNC_OK;
}

function setSyncError(error: string | null) {
  if (syncSnapshot.error === error) return;
  syncSnapshot = error ? { error } : SYNC_OK;
  for (const listener of listeners) listener();
}

export function readDevice(): DevicePush {
  const ua = navigator.userAgent;
  const ios =
    /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const permission = "Notification" in window ? Notification.permission : "unsupported";
  return { ios, standalone, supported, permission };
}

export function schedulePushSync(settings: Settings): () => void {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    void pushSync(settings);
  }, 600);
  return () => {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = null;
  };
}

export async function enablePush(settings: Settings): Promise<string> {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("This browser cannot receive web push notifications.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notification permission was not granted.");
  }
  const keyResponse = await fetch("/api/push/key");
  if (!keyResponse.ok) {
    throw new Error("Push is not configured on the server yet.");
  }
  const { publicKey } = (await keyResponse.json()) as { publicKey?: string };
  if (!publicKey) throw new Error("Push is not configured on the server yet.");

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  await saveSubscription(subscription, settings);
  writeEndpoint(subscription.endpoint);
  publishEndpoint();
  refreshDevice();
  setSyncError(null);
  return subscription.endpoint;
}

export async function disablePush(): Promise<void> {
  const endpoint = readEndpoint();
  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (subscription) {
      await removeSubscription(subscription.endpoint);
      await subscription.unsubscribe();
      clearEndpoint();
      publishEndpoint();
      refreshDevice();
      setSyncError(null);
      return;
    }
  }
  if (endpoint) await removeSubscription(endpoint);
  clearEndpoint();
  publishEndpoint();
  refreshDevice();
  setSyncError(null);
}

export async function sendTestPush(): Promise<void> {
  const endpoint = readEndpoint();
  if (!endpoint) throw new Error("Turn on notifications before sending a test.");
  const response = await fetch("/api/push/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
  if (!response.ok) {
    const message = await readError(response);
    throw new Error(message || "The test notification could not be sent.");
  }
}

export async function forgetPushDevice(): Promise<void> {
  const endpoint = readEndpoint();
  clearEndpoint();
  publishEndpoint();
  if (!endpoint) return;
  await fetch("/api/push/subscribe", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint }),
  }).catch(() => undefined);
  if ("serviceWorker" in navigator) {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (subscription) await subscription.unsubscribe().catch(() => undefined);
  }
}

async function pushSync(settings: Settings): Promise<void> {
  const endpoint = readEndpoint();
  if (!endpoint || !("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (!subscription || subscription.endpoint !== endpoint) return;
    await saveSubscription(subscription, settings);
    setSyncError(null);
  } catch (error) {
    setSyncError(error instanceof Error ? error.message : "Could not update the alert subscription.");
  }
}

async function saveSubscription(subscription: PushSubscription, settings: Settings): Promise<void> {
  const json = subscription.toJSON();
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      subscription: {
        endpoint: subscription.endpoint,
        keys: json.keys,
      },
      prefs: {
        location: settings.location,
        minutesBeforeSunrise: settings.minutesBeforeSunrise,
        minutesAfterSunset: settings.minutesAfterSunset,
        rut: settings.rut,
        huntingDays: settings.huntingDays,
        includeGoodDays: settings.notifyIncludeGood,
        coldFronts: settings.notifyColdFronts,
      },
    }),
  });
  if (!response.ok) {
    throw new Error((await readError(response)) || "Could not save this phone for alerts.");
  }
}

async function removeSubscription(endpoint: string): Promise<void> {
  const response = await fetch("/api/push/subscribe", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint }),
  });
  if (!response.ok && response.status !== 404) {
    throw new Error((await readError(response)) || "Could not remove this phone.");
  }
}

async function readError(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error ?? null;
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}
