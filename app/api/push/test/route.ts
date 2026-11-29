import { connection } from "next/server";
import { isPushEndpoint } from "@/lib/push/prefs";
import { sendPush } from "@/lib/push/send";
import { getPushStore, PushConfigError } from "@/lib/push/store";

export async function POST(request: Request) {
  await connection();
  let endpoint: unknown;
  try {
    const body = (await request.json()) as { endpoint?: unknown };
    endpoint = body.endpoint;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!isPushEndpoint(endpoint)) return Response.json({ error: "Invalid subscription" }, { status: 400 });

  try {
    const record = await getPushStore().get(endpoint);
    if (!record) return Response.json({ error: "This phone is not subscribed" }, { status: 404 });
    const status = await sendPush({
      endpoint: record.endpoint,
      keys: record.keys,
      payload: {
        title: "Dawnmark test",
        body: "Notifications are on. Excellent hunting days and cold fronts will show up here.",
        url: "/settings",
        tag: "dawnmark-test",
      },
    });
    if (status === "gone") {
      await getPushStore().remove(endpoint);
      return Response.json({ error: "This phone's push subscription expired. Turn notifications on again." }, { status: 410 });
    }
  } catch (error) {
    if (error instanceof PushConfigError) return Response.json({ error: error.message }, { status: 503 });
    console.error("test push failed", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Could not send the test notification" }, { status: 500 });
  }
  return Response.json({ ok: true });
}
