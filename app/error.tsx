"use client";

import { Button } from "@/components/ui/button";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="font-heading text-3xl">This screen hit a snag</h1>
      <p className="mt-2 text-muted-foreground">The forecast data is still on this phone. Try the screen again.</p>
      <Button type="button" className="mt-4 h-11" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
