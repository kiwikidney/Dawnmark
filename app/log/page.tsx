import type { Metadata } from "next";
import { HuntLogScreen } from "@/components/hunt-log-screen";

export const metadata: Metadata = { title: "Hunt log" };

export default function Page() {
  return <HuntLogScreen />;
}
