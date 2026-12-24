import Link from "next/link";
import { addHours } from "date-fns";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { totalMinutes } from "@/lib/hours";
import { getOpenEntry } from "@/lib/punch";
import {
  MISSED_PUNCH_HOURS,
  endOfWeekInTz,
  formatDateTime,
  formatDuration,
  formatTimeWithDay,
  getBreaksPaid,
  getSetting,
  getTimezone,
  isMissedPunch,
  startOfDayInTz,
  startOfWeekInTz,
  toLocalDatetimeInputValue,
} from "@/lib/time";
import { LiveClock } from "@/components/clock/live-clock";
import { ElapsedTimer } from "@/components/clock/elapsed-timer";
import { PunchControls } from "@/components/clock/punch-controls";
import { logoutAction } from "@/actions/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default async function ClockPage() {
  const user = await requireUser();
  const now = new Date();

  const [timezone, kioskSetting, breaksPaid, openEntry] = await Promise.all([
    getTimezone(),
    getSetting("kioskAutoLogout", "true"),
    getBreaksPaid(),
    getOpenEntry(user.id),
  ]);

  const weekStart = startOfWeekInTz(now, timezone);
  const weekEntries = await prisma.timeEntry.findMany({
    where: {
      userId: user.id,
      clockIn: { lte: endOfWeekInTz(now, timezone) },
      OR: [{ clockOut: { gte: weekStart } }, { clockOut: null }],
    },
    include: { breaks: true },
  });
  // A forgotten punch out would keep adding hours until it's closed
  const countedEntries = weekEntries.filter(
    (e) => !isMissedPunch(e.clockIn, e.clockOut, now)
  );
  const week = totalMinutes(countedEntries, { now, breaksPaid, from: weekStart });
  const today = totalMinutes(countedEntries, {
    now,
    breaksPaid,
    from: startOfDayInTz(now, timezone),
  });

  const openBreak = openEntry?.breaks.find((b) => !b.endAt) ?? null;
  const missed = !!openEntry && isMissedPunch(openEntry.clockIn, null, now);
  const finishedBreakMs = (openEntry?.breaks ?? []).reduce(
    (sum, b) => sum + (b.endAt ? b.endAt.getTime() - b.startAt.getTime() : 0),
    0
  );

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-8">
      <div className="w-full max-w-md space-y-8">
        <LiveClock timezone={timezone} />

        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold text-zinc-900">
            Hello, {user.fullName}
          </h1>
          {!openEntry ? (
            <Badge variant="secondary" className="px-3 py-1 text-sm">
              Clocked Out
            </Badge>
          ) : openBreak ? (
            <Badge variant="warning" className="px-3 py-1 text-sm">
              On break since{" "}
              {formatTimeWithDay(openBreak.startAt, now, timezone)}
            </Badge>
          ) : (
            <Badge
              variant={missed ? "warning" : "success"}
              className="px-3 py-1 text-sm"
            >
              Clocked In since{" "}
              {formatTimeWithDay(openEntry.clockIn, now, timezone)}
            </Badge>
          )}
        </div>

        {openEntry &&
          !missed &&
          (openBreak ? (
            <ElapsedTimer
              key="break"
              label="Break so far"
              sinceIso={openBreak.startAt.toISOString()}
            />
          ) : (
            <ElapsedTimer
              key="shift"
              label="Worked this shift"
              sinceIso={openEntry.clockIn.toISOString()}
              minusMs={breaksPaid ? 0 : finishedBreakMs}
            />
          ))}

        <PunchControls
          userId={user.id}
          userName={user.fullName}
          status={!openEntry ? "out" : openBreak ? "break" : "in"}
          missedShift={
            openEntry && missed
              ? {
                  sinceLabel: formatDateTime(openEntry.clockIn, timezone),
                  min: toLocalDatetimeInputValue(openEntry.clockIn, timezone),
                  max: toLocalDatetimeInputValue(
                    addHours(openEntry.clockIn, MISSED_PUNCH_HOURS),
                    timezone
                  ),
                }
              : null
          }
          kioskAutoLogout={kioskSetting === "true"}
        />

        <section
          aria-label="My hours"
          className="rounded-xl border border-zinc-200 bg-white p-4"
        >
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              { label: "Today", minutes: today.worked },
              { label: "Break today", minutes: today.onBreak },
              { label: "This week", minutes: week.worked },
            ].map((item) => (
              <div key={item.label}>
                <dt className="text-xs text-zinc-500">{item.label}</dt>
                <dd className="mt-1 text-lg font-semibold text-zinc-900 tabular-nums">
                  {formatDuration(item.minutes)}
                </dd>
              </div>
            ))}
          </dl>
          <Button asChild variant="outline" className="mt-4 w-full">
            <Link href="/clock/hours">My hours and punch history</Link>
          </Button>
        </section>

        <div className="flex items-center justify-center gap-6 text-sm">
          <Link
            href="/change-password"
            className="text-zinc-500 underline-offset-4 hover:text-zinc-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 rounded"
          >
            Change password
          </Link>
          <form action={logoutAction}>
            <Button type="submit" variant="ghost" className="h-auto p-0 text-sm text-zinc-500 hover:bg-transparent hover:text-zinc-900 hover:underline">
              Log out
            </Button>
          </form>
        </div>
      </div>
    </main>
  );
}
