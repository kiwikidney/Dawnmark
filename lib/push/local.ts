import { readJson, removeKey, writeJson } from "@/lib/storage/repository";

export const PUSH_ENDPOINT_KEY = "dawnmark.push";

type StoredEndpoint = { endpoint: string };

export function readEndpoint(): string | null {
  const stored = readJson<StoredEndpoint>(PUSH_ENDPOINT_KEY);
  return stored && typeof stored.endpoint === "string" ? stored.endpoint : null;
}

export function writeEndpoint(endpoint: string): void {
  writeJson(PUSH_ENDPOINT_KEY, { endpoint } satisfies StoredEndpoint);
}

export function clearEndpoint(): void {
  removeKey(PUSH_ENDPOINT_KEY);
}
