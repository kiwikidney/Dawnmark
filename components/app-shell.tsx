"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Map, NotebookPen, Settings, SunMedium } from "lucide-react";
import { BootScreen } from "@/components/boot-screen";
import { ForecastProvider } from "@/components/forecast-provider";
import { LocationDialog } from "@/components/location-dialog";
import { Wordmark } from "@/components/wordmark";
import { schedulePushSync } from "@/lib/push/client";
import { getServerSnapshot, getSnapshot, subscribe, whenHydrated } from "@/lib/store";
import { cn } from "cn";

const NAV = [
  { href: "/", label: "Forecast", icon: SunMedium },
  { href: "/stands", label: "Stands", icon: Map },
  { href: "/log", label: "Hunt log", icon: NotebookPen },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/day");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function ClientShell({ children }: { children: React.ReactNode }) {
  if (typeof window !== "undefined") void whenHydrated();
  const app = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (!app.ready) return <BootScreen />;
  return <ReadyShell>{children}</ReadyShell>;
}

function ReadyShell({ children }: { children: React.ReactNode }) {
  const app = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const pathname = usePathname();
  const [locationOpen, setLocationOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", app.settings.theme !== "light");
    document.documentElement.style.colorScheme = app.settings.theme === "light" ? "light" : "dark";
    const theme = document.querySelector('meta[name="theme-color"]');
    theme?.setAttribute("content", app.settings.theme === "light" ? "#f6f1e6" : "#121916");
  }, [app.settings.theme]);

  useEffect(() => {
    if (process.env.NODE_ENV === "test") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Install still works from the manifest if the worker fails.
    });
  }, []);

  useEffect(() => {
    return schedulePushSync(app.settings);
  }, [app.settings]);

  return (
    <ForecastProvider settings={app.settings}>
      <div className="md:grid md:min-h-dvh md:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-sidebar px-4 py-6 md:flex">
          <Wordmark />
          <nav className="mt-8 flex flex-col gap-1" aria-label="Primary">
            {NAV.map((item) => {
              const Icon = item.icon;
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex h-12 items-center gap-3 rounded-lg px-3 text-base",
                    active ? "bg-dawn text-[#1c1406]" : "text-foreground hover:bg-muted",
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className="size-5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <button
            type="button"
            onClick={() => setLocationOpen(true)}
            className="mt-auto rounded-lg border px-3 py-3 text-left hover:bg-muted"
          >
            <span className="block text-xs tracking-wide text-muted-foreground uppercase">Hunting area</span>
            <span className="mt-1 block font-medium">{app.settings.location.name}</span>
          </button>
          <p className="mt-4 text-sm leading-snug text-muted-foreground">
            Night peaks stay poor. A day is green only when the best movement is in legal light.
          </p>
        </aside>
        <div className="min-w-0">
          <header className="safe-top sticky top-0 z-30 border-b bg-background/95 px-4 pb-3 backdrop-blur md:hidden">
            <Wordmark compact />
            <button
              type="button"
              onClick={() => setLocationOpen(true)}
              className="mt-3 flex h-11 w-full items-center justify-between rounded-full border px-3 text-left text-sm font-medium"
            >
              <span className="truncate">{app.settings.location.name}</span>
              <span className="shrink-0 text-muted-foreground">Change</span>
            </button>
          </header>
          <main className="px-4 pt-4 pb-28 md:px-8 md:pt-8 md:pb-12">{children}</main>
        </div>
      </div>
      <nav
        className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur md:hidden"
        aria-label="Primary"
      >
        <ul className="grid grid-cols-4">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={cn(
                    "flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs",
                    active ? "text-dawn" : "text-muted-foreground",
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon className="size-5" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <LocationDialog open={locationOpen} onOpenChange={setLocationOpen} settings={app.settings} />
    </ForecastProvider>
  );
}
