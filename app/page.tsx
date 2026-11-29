import type { Metadata } from "next";
import { ForecastScreen } from "@/components/forecast-screen";

export const metadata: Metadata = { title: "Forecast" };

export default function Page() {
  return <ForecastScreen />;
}
