import { CircleCheck, CircleMinus, CircleX } from "lucide-react";
import { ratingLabel } from "@/lib/format";
import type { Rating } from "@/lib/types";
import { cn } from "cn";

const styles: Record<Rating, string> = {
  good: "bg-good text-good-ink",
  fair: "bg-fair text-fair-ink",
  poor: "bg-poor text-poor-ink",
};

export function RatingPill({ rating, large = false }: { rating: Rating; large?: boolean }) {
  const Icon = rating === "good" ? CircleCheck : rating === "fair" ? CircleMinus : CircleX;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full font-semibold tracking-wide uppercase",
        large ? "px-3 py-1.5 text-sm" : "px-2.5 py-1 text-xs",
        styles[rating],
      )}
    >
      <Icon className={large ? "size-4" : "size-3.5"} aria-hidden />
      {ratingLabel(rating)}
    </span>
  );
}
