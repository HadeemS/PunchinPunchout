"use client";

import { useEffect, useState } from "react";
import { formatDuration } from "@/lib/time";

export function ElapsedTimer({
  label,
  sinceIso,
  minusMs = 0,
}: {
  label: string;
  sinceIso: string;
  /** Time to leave out, such as finished unpaid breaks */
  minusMs?: number;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const since = new Date(sinceIso).getTime();
  const minutes = Math.max(0, Math.floor((now - since - minusMs) / 60000));

  return (
    <p className="text-center text-sm text-zinc-500">
      {label}:{" "}
      <span
        suppressHydrationWarning
        className="font-medium text-zinc-900 tabular-nums"
      >
        {formatDuration(minutes)}
      </span>
    </p>
  );
}
