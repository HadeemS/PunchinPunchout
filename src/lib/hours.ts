export type BreakSpan = { startAt: Date; endAt: Date | null };

export type ShiftSpan = {
  clockIn: Date;
  clockOut: Date | null;
  breaks: BreakSpan[];
};

export type HoursOptions = {
  now: Date;
  breaksPaid: boolean;
  /** Only count time inside this window */
  from?: Date;
  to?: Date;
};

export type ShiftMinutes = { worked: number; onBreak: number };

/** Worked and break minutes for one shift. Open shifts and breaks run to `now`. */
export function shiftMinutes(
  shift: ShiftSpan,
  { now, breaksPaid, from, to }: HoursOptions
): ShiftMinutes {
  const start = Math.max(shift.clockIn.getTime(), from?.getTime() ?? -Infinity);
  const end = Math.min(
    (shift.clockOut ?? now).getTime(),
    to?.getTime() ?? Infinity
  );

  let breakMs = 0;
  for (const b of shift.breaks) {
    const breakStart = Math.max(b.startAt.getTime(), start);
    const breakEnd = Math.min((b.endAt ?? now).getTime(), end);
    breakMs += Math.max(0, breakEnd - breakStart);
  }

  const totalMs = Math.max(0, end - start);
  const workedMs = breaksPaid ? totalMs : Math.max(0, totalMs - breakMs);
  return {
    worked: Math.floor(workedMs / 60000),
    onBreak: Math.floor(breakMs / 60000),
  };
}

export function totalMinutes(
  shifts: ShiftSpan[],
  options: HoursOptions
): ShiftMinutes {
  const total = { worked: 0, onBreak: 0 };
  for (const shift of shifts) {
    const { worked, onBreak } = shiftMinutes(shift, options);
    total.worked += worked;
    total.onBreak += onBreak;
  }
  return total;
}
