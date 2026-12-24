import type { BreakSpan } from "@/lib/hours";
import { parseLocalDatetimeToUtc } from "@/lib/time";

export type BreakInputResult =
  | { ok: true; breaks: BreakSpan[] }
  | { ok: false; error: string };

/**
 * Reads the paired breakStart / breakEnd fields from an entry form and checks
 * them against the shift. A break left without an end closes with the shift.
 */
export function parseBreaks(
  formData: FormData,
  shift: { clockIn: Date; clockOut: Date | null },
  timezone: string
): BreakInputResult {
  const starts = formData.getAll("breakStart").map(String);
  const ends = formData.getAll("breakEnd").map(String);

  const breaks = starts
    .map((start, i) => ({
      startAt: parseLocalDatetimeToUtc(start, timezone),
      endAt: ends[i]
        ? parseLocalDatetimeToUtc(ends[i], timezone)
        : shift.clockOut,
    }))
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

  for (const [i, b] of breaks.entries()) {
    if (
      Number.isNaN(b.startAt.getTime()) ||
      (b.endAt && Number.isNaN(b.endAt.getTime()))
    ) {
      return { ok: false, error: "Invalid break time." };
    }
    if (b.endAt && b.endAt < b.startAt) {
      return { ok: false, error: "A break must end after it starts." };
    }
    if (
      b.startAt < shift.clockIn ||
      (shift.clockOut && (b.endAt ?? b.startAt) > shift.clockOut)
    ) {
      return { ok: false, error: "Breaks must fall inside the shift." };
    }
    const next = breaks[i + 1];
    if (next && (!b.endAt || b.endAt > next.startAt)) {
      return { ok: false, error: "Breaks can't overlap each other." };
    }
  }
  return { ok: true, breaks };
}
