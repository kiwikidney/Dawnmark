export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-lg bg-dawn text-[#1c1406]" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-5">
          <path
            d="M4 16.5h16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M5 16.5c2.2-4.8 4.2-7 7-7s4.8 2.2 7 7" fill="currentColor" opacity="0.9" />
          <path
            d="M16.2 6.2a3.2 3.2 0 1 0 0 5.2 2.6 2.6 0 1 1 0-5.2z"
            fill="currentColor"
          />
        </svg>
      </span>
      <span>
        <span className="font-heading block text-[1.35rem] leading-none tracking-tight">Dawnmark</span>
        {compact ? null : (
          <span className="mt-1 block text-xs tracking-wide text-muted-foreground uppercase">Legal light only</span>
        )}
      </span>
    </div>
  );
}
