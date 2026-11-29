import type { Metadata } from "next";
import { StandsScreen } from "@/components/stands-screen";

export const metadata: Metadata = { title: "Stands" };

export default function Page() {
  return <StandsScreen />;
}
