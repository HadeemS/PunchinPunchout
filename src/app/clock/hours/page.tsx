import Link from "next/link";
import { addDays, isValid } from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { shiftMinutes, totalMinutes } from "@/lib/hours";
import {
  endOfWeekInTz,
  formatDate,
  formatDuration,
  formatTime,
  formatTimeWithDay,
  getBreaksPaid,
  getTimezone,
  isMissedPunch,
  minutesToDecimalHours,
  startOfWeekInTz,
  weekRangesLastN,
} from "@/lib/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const RECENT_WEEKS = 8;

/** Any instant inside the requested week, or now if the link is bad */
function parseWeek(value: unknown, timezone: string, now: Date): Date {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return now;
  }
  const date = fromZonedTime(`${value}T12:00:00`, timezone);
  return isValid(date) && date < now ? date : now;
}

export default async function MyHoursPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const { week } = await searchParams;
  const now = new Date();
  const [timezone, breaksPaid] = await Promise.all([
    getTimezone(),
    getBreaksPaid(),
  ]);

  const selected = parseWeek(week, timezone, now);
  const start = startOfWeekInTz(selected, timezone);
  const end = endOfWeekInTz(selected, timezone);
  const recentWeeks = weekRangesLastN(RECENT_WEEKS, timezone, now);

  const entriesBetween = (from: Date, to: Date) =>
    prisma.timeEntry.findMany({
      where: {
        userId: user.id,
        clockIn: { lte: to },
        OR: [{ clockOut: { gte: from } }, { clockOut: null }],
      },
      include: { breaks: { orderBy: { startAt: "asc" } } },
      orderBy: { clockIn: "desc" },
    });
  const [entries, recentEntries] = await Promise.all([
    entriesBetween(start, end),
    entriesBetween(recentWeeks[RECENT_WEEKS - 1]!.start, now),
  ]);

  const options = { now, breaksPaid, from: start, to: end };
  // A forgotten punch out would keep adding hours until it's closed
  const isCounted = (e: (typeof entries)[number]) =>
    !isMissedPunch(e.clockIn, e.clockOut, now);
  const total = totalMinutes(entries.filter(isCounted), options);

  const weekHref = (day: Date) =>
    `/clock/hours?week=${formatInTimeZone(day, timezone, "yyyy-MM-dd")}`;
  const isCurrentWeek = end >= now;

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div>
          <Link
            href="/clock"
            className="text-sm text-zinc-500 hover:text-zinc-900 hover:underline"
          >
            ← Back to clock
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-zinc-900">
            My hours
          </h1>
          <p className="mt-1 text-sm text-zinc-500">{user.fullName}</p>
        </div>

        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="flex items-center justify-between gap-2">
              <Button asChild variant="outline" size="icon">
                <Link
                  href={weekHref(addDays(start, -3))}
                  aria-label="Previous week"
                >
                  <ChevronLeft />
                </Link>
              </Button>
              <p className="text-center text-sm font-medium text-zinc-900">
                {formatInTimeZone(start, timezone, "MMM d")} –{" "}
                {formatInTimeZone(end, timezone, "MMM d, yyyy")}
              </p>
              {isCurrentWeek ? (
                <span className="h-10 w-10" />
              ) : (
                <Button asChild variant="outline" size="icon">
                  <Link
                    href={weekHref(addDays(end, 3))}
                    aria-label="Next week"
                  >
                    <ChevronRight />
                  </Link>
                </Button>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-center">
              <div>
                <dt className="text-xs text-zinc-500">Worked</dt>
                <dd className="mt-1 text-2xl font-semibold text-zinc-900 tabular-nums">
                  {formatDuration(total.worked)}
                </dd>
                <dd className="text-xs text-zinc-500 tabular-nums">
                  {minutesToDecimalHours(total.worked).toFixed(2)} hours
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Breaks</dt>
                <dd className="mt-1 text-2xl font-semibold text-zinc-900 tabular-nums">
                  {formatDuration(total.onBreak)}
                </dd>
                <dd className="text-xs text-zinc-500">
                  {breaksPaid ? "Counted as worked" : "Not counted as worked"}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Punch history</CardTitle>
          </CardHeader>
          <CardContent>
            {entries.length === 0 ? (
              <p className="py-6 text-center text-sm text-zinc-500">
                No punches this week.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {entries.map((entry) => {
                  const minutes = shiftMinutes(entry, options);
                  return (
                    <li key={entry.id} className="space-y-1 py-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-zinc-900">
                          {formatDate(entry.clockIn, timezone)}
                        </span>
                        <span className="font-medium text-zinc-900 tabular-nums">
                          {isCounted(entry) ? formatDuration(minutes.worked) : "—"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-zinc-600">
                        <span>
                          In {formatTime(entry.clockIn, timezone)} · Out{" "}
                          {entry.clockOut
                            ? formatTimeWithDay(
                                entry.clockOut,
                                entry.clockIn,
                                timezone
                              )
                            : "—"}
                        </span>
                        {!entry.clockOut &&
                          (isCounted(entry) ? (
                            <Badge variant="success">Still in</Badge>
                          ) : (
                            <Badge variant="warning">Missed punch out?</Badge>
                          ))}
                        {entry.editNote && (
                          <Badge variant="secondary">Edited</Badge>
                        )}
                      </div>
                      {entry.breaks.map((b) => (
                        <p key={b.id} className="text-zinc-500">
                          Break {formatTime(b.startAt, timezone)} –{" "}
                          {b.endAt ? formatTime(b.endAt, timezone) : "now"}
                        </p>
                      ))}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Last {RECENT_WEEKS} weeks</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-zinc-100 text-sm">
              {recentWeeks.map((w) => {
                const minutes = totalMinutes(recentEntries.filter(isCounted), {
                  now,
                  breaksPaid,
                  from: w.start,
                  to: w.end,
                });
                return (
                  <li key={w.label}>
                    <Link
                      href={weekHref(addDays(w.start, 3))}
                      className="flex justify-between gap-2 py-3 text-zinc-600 hover:text-zinc-900 hover:underline"
                    >
                      <span>{w.label}</span>
                      <span className="tabular-nums">
                        {formatDuration(minutes.worked)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
