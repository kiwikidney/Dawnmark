import { connection } from "next/server";
import { isPushEndpoint, isPushKey, parsePushPrefs } from "@/lib/push/prefs";
import { savePushSubscription } from "@/lib/push/save";
import { getPushStore, PushConfigError } from "@/lib/push/store";

export async function POST(request: Request) {
  await connection();
  const body = await readJson(request);
  if (!body) return Response.json({ error: "Invalid JSON" }, { status: 400 });
  const subscription = body.subscription;
  if (!subscription || typeof subscription !== "object") {
    return Response.json({ error: "Missing subscription" }, { status: 400 });
  }
  const sub = subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (!isPushEndpoint(sub.endpoint) || !isPushKey(sub.keys?.p256dh) || !isPushKey(sub.keys?.auth)) {
    return Response.json({ error: "Invalid push subscription" }, { status: 400 });
  }
  const prefs = parsePushPrefs(body.prefs);
  if (!prefs) return Response.json({ error: "Invalid alert preferences" }, { status: 400 });

  try {
    await savePushSubscription({
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      prefs,
    });
  } catch (error) {
    return storageError(error);
  }
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  await connection();
  const body = await readJson(request);
  const endpoint = body && typeof body.endpoint === "string" ? body.endpoint : null;
  if (!isPushEndpoint(endpoint)) return Response.json({ error: "Invalid subscription" }, { status: 400 });
  try {
    await getPushStore().remove(endpoint);
  } catch (error) {
    return storageError(error);
  }
  return Response.json({ ok: true });
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object") return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

function storageError(error: unknown): Response {
  if (error instanceof PushConfigError) {
    return Response.json({ error: error.message }, { status: 503 });
  }
  console.error("push subscription failed", error instanceof Error ? error.message : "unknown");
  return Response.json({ error: "Could not update the subscription" }, { status: 500 });
}
