import type { Metadata, Viewport } from "next";
import { Fraunces, Outfit } from "next/font/google";
import { Suspense } from "react";
import { ClientShell } from "@/components/app-shell";
import { BootScreen } from "@/components/boot-screen";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
});

const themeScript = `(function(){try{var raw=localStorage.getItem("dawnmark.settings");var theme="dark";if(raw){var parsed=JSON.parse(raw);if(parsed&&parsed.theme==="light")theme="light";}document.documentElement.classList.toggle("dark",theme!=="light");document.documentElement.style.colorScheme=theme;}catch(e){}})();`;

export const metadata: Metadata = {
  title: {
    default: "Dawnmark",
    template: "%s · Dawnmark",
  },
  description: "Deer movement during legal shooting light. Solunar, weather, and rut, scored only while you can hunt.",
  applicationName: "Dawnmark",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Dawnmark",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#121916",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${outfit.variable} ${fraunces.variable} dark h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <Suspense fallback={<BootScreen />}>
          <ClientShell>{children}</ClientShell>
        </Suspense>
      </body>
    </html>
  );
}
