import type { Metadata } from "next";
import { DayScreen } from "@/components/forecast-screen";

export const metadata: Metadata = { title: "Day" };

export default async function DayPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  return <DayScreen date={date} />;
}
