import { sendNotification, setVapidDetails, WebPushError } from "web-push";
import type { PushKeys, PushPayload } from "@/lib/push/types";
import { PushConfigError } from "@/lib/push/store";

export function vapidConfigured(): boolean {
  return Boolean(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim() && process.env.VAPID_SUBJECT?.trim());
}

export function vapidPublicKey(): string | null {
  const key = process.env.VAPID_PUBLIC_KEY?.trim();
  return key || null;
}

export async function sendPush(input: { endpoint: string; keys: PushKeys; payload: PushPayload }): Promise<"sent" | "gone"> {
  const publicKey = vapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) {
    throw new PushConfigError("VAPID keys are not configured.");
  }
  setVapidDetails(subject, publicKey, privateKey);
  try {
    await sendNotification(
      {
        endpoint: input.endpoint,
        keys: input.keys,
      },
      JSON.stringify(input.payload),
      { TTL: 60 * 60 * 24, urgency: "high" },
    );
    return "sent";
  } catch (error) {
    if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) return "gone";
    throw error;
  }
}
