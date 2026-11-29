"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { clearEndpoint, readEndpoint, writeEndpoint } from "@/lib/push/local";
import {
  disablePush,
  enablePush,
  getDeviceServerSnapshot,
  getDeviceSnapshot,
  getEndpointServerSnapshot,
  getEndpointSnapshot,
  getPushSyncServerSnapshot,
  getPushSyncSnapshot,
  publishEndpoint,
  sendTestPush,
  subscribeDevice,
  subscribeEndpoint,
  subscribePushSync,
  type DevicePush,
} from "@/lib/push/client";
import type { Settings, WeekdayIndex } from "@/lib/types";

const DAYS: { index: WeekdayIndex; short: string; long: string }[] = [
  { index: 0, short: "Sun", long: "Sunday" },
  { index: 1, short: "Mon", long: "Monday" },
  { index: 2, short: "Tue", long: "Tuesday" },
  { index: 3, short: "Wed", long: "Wednesday" },
  { index: 4, short: "Thu", long: "Thursday" },
  { index: 5, short: "Fri", long: "Friday" },
  { index: 6, short: "Sat", long: "Saturday" },
];

export function NotificationSettings({
  settings,
  onChange,
}: {
  settings: Settings;
  onChange: (next: Partial<Settings>) => void;
}) {
  const sync = useSyncExternalStore(subscribePushSync, getPushSyncSnapshot, getPushSyncServerSnapshot);
  const device = useSyncExternalStore(subscribeDevice, getDeviceSnapshot, getDeviceServerSnapshot);
  const endpoint = useSyncExternalStore(subscribeEndpoint, getEndpointSnapshot, getEndpointServerSnapshot);
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<"enable" | "disable" | "test" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    void (async () => {
      if (!("serviceWorker" in navigator)) return;
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      if (cancel) return;
      if (subscription && subscription.endpoint !== readEndpoint()) {
        writeEndpoint(subscription.endpoint);
        publishEndpoint();
      } else if (!subscription && readEndpoint()) {
        clearEndpoint();
        publishEndpoint();
      }
    })();
    void fetch("/api/push/key")
      .then((response) => {
        if (!cancel) setServerReady(response.ok);
      })
      .catch(() => {
        if (!cancel) setServerReady(false);
      });
    return () => {
      cancel = true;
    };
  }, []);

  const subscribed = Boolean(endpoint);

  async function turnOn() {
    setBusy("enable");
    setMessage(null);
    try {
      await enablePush(settings);
      setMessage("Notifications are on for this phone.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not turn notifications on.");
    } finally {
      setBusy(null);
    }
  }

  async function turnOff() {
    setBusy("disable");
    setMessage(null);
    try {
      await disablePush();
      setMessage("Notifications are off on this phone.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not turn notifications off.");
    } finally {
      setBusy(null);
    }
  }

  async function sendTest() {
    setBusy("test");
    setMessage(null);
    try {
      await sendTestPush();
      setMessage("Test sent. If the phone is nearby, it should arrive in a few seconds.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not send the test.");
    } finally {
      setBusy(null);
    }
  }

  function toggleDay(day: WeekdayIndex) {
    const selected = settings.huntingDays.includes(day);
    const huntingDays = selected
      ? settings.huntingDays.filter((item) => item !== day)
      : [...settings.huntingDays, day].sort((a, b) => a - b);
    onChange({ huntingDays });
  }

  return (
    <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-heading text-2xl">Notifications</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Once a day, around 6 PM Central, Dawnmark checks the next week. An Excellent hunting day sends the day, the rating, the reason, and the best legal sit. The same day is not sent again unless the rating improves. A cold front, or a sharp cool-down with a barometer change, sends its own alert when it lands on a hunting day or the day before.
      </p>

      <div className="mt-4">
        <p className="text-sm font-medium">Hunting days</p>
        <p className="mt-1 text-sm text-muted-foreground">Friday, Saturday, and Sunday to start. Weekdays stay quiet while you are at work.</p>
        <div className="mt-3 grid grid-cols-7 gap-1">
          {DAYS.map((day) => {
            const selected = settings.huntingDays.includes(day.index);
            return (
              <button
                key={day.long}
                type="button"
                aria-pressed={selected}
                aria-label={`Hunt on ${day.long}`}
                onClick={() => toggleDay(day.index)}
                className={`h-11 rounded-lg text-xs font-medium ${selected ? "bg-dawn text-[#1c1406]" : "bg-muted text-muted-foreground"}`}
              >
                {day.short}
              </button>
            );
          })}
        </div>
      </div>

      <ToggleRow
        label="Also include Good days"
        description="Excellent days always notify. Those are the strongest green days, a legal-light score of 80 or higher. Good is every other green day, and it stays off until you turn this on."
        checked={settings.notifyIncludeGood}
        onCheckedChange={(notifyIncludeGood) => onChange({ notifyIncludeGood })}
      />
      <ToggleRow
        label="Cold-front alerts"
        description="A drop of about 14° from yesterday, or a smaller drop when the barometer is also moving. Same rules as the day score."
        checked={settings.notifyColdFronts}
        onCheckedChange={(notifyColdFronts) => onChange({ notifyColdFronts })}
      />

      <div className="mt-4 space-y-3">
        {device ? <InstallNote device={device} serverReady={serverReady} /> : <p className="text-sm text-muted-foreground">Checking this phone…</p>}
        {subscribed ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="h-11" disabled={busy !== null} onClick={() => void turnOff()}>
              {busy === "disable" ? "Turning off…" : "Turn off notifications"}
            </Button>
            <Button type="button" className="h-11" disabled={busy !== null} onClick={() => void sendTest()}>
              {busy === "test" ? "Sending…" : "Send test notification"}
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            className="h-11"
            disabled={busy !== null || !canEnable(device, serverReady)}
            onClick={() => void turnOn()}
          >
            {busy === "enable" ? "Turning on…" : "Turn on notifications"}
          </Button>
        )}
        {message ? <p className="text-sm">{message}</p> : null}
        {sync.error ? <p className="text-sm text-poor">Could not save alert settings to the server. {sync.error}</p> : null}
      </div>
    </section>
  );
}

function canEnable(device: DevicePush | null, serverReady: boolean | null): boolean {
  if (!device || serverReady === false) return false;
  if (!device.supported) return false;
  if (device.ios && !device.standalone) return false;
  if (device.permission === "denied") return false;
  return true;
}

function InstallNote({ device, serverReady }: { device: DevicePush; serverReady: boolean | null }) {
  if (device.ios && !device.standalone) {
    return (
      <p className="text-sm leading-relaxed text-muted-foreground">
        On an iPhone, notifications work only after Dawnmark is on the Home Screen, and only on iOS 16.4 or newer. Open this page in Safari, tap Share, then Add to Home Screen. Launch Dawnmark from that icon and come back here. The permission prompt has to be a tap you make yourself.
      </p>
    );
  }
  if (!device.supported) {
    return <p className="text-sm text-muted-foreground">This browser cannot receive web push notifications.</p>;
  }
  if (device.permission === "denied") {
    return (
      <p className="text-sm leading-relaxed text-muted-foreground">
        Notifications are blocked for Dawnmark. On an iPhone, open Settings, then Notifications, then Dawnmark, and allow them. In other browsers, allow notifications for this site and try again.
      </p>
    );
  }
  if (serverReady === false) {
    return (
      <p className="text-sm text-muted-foreground">
        The server does not have push keys yet, so this phone cannot subscribe. Hunting days are still saved on the phone.
      </p>
    );
  }
  if (device.ios) {
    return (
      <p className="text-sm text-muted-foreground">
        This is the Home Screen app. Turning notifications on will ask the system for permission.
      </p>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">
      Turning notifications on will ask this browser for permission. You can send yourself a test after that.
    </p>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="mt-4 flex items-start justify-between gap-4">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={label} className="mt-1" />
    </div>
  );
}
