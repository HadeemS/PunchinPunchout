import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { MISSED_PUNCH_HOURS, isMissedPunch } from "@/lib/time";

export type PunchResult = { ok: true; at: Date } | { ok: false; error: string };

/** A rule the employee ran into; the message is shown to them as is. */
class PunchError extends Error {}

/**
 * Makes everyone changing this person's shifts take turns, so two taps or two
 * devices at the same moment can't both pass the "already punched in?" check.
 */
export async function lockUser(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

async function runPunch(
  userId: string,
  punch: (tx: Prisma.TransactionClient, now: Date) => Promise<Date>
): Promise<PunchResult> {
  try {
    const at = await prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      return punch(tx, new Date());
    });
    return { ok: true, at };
  } catch (err) {
    if (err instanceof PunchError) return { ok: false, error: err.message };
    throw err;
  }
}

function findOpenEntry(db: Prisma.TransactionClient, userId: string) {
  return db.timeEntry.findFirst({
    where: { userId, clockOut: null },
    orderBy: { clockIn: "desc" },
    include: { breaks: { orderBy: { startAt: "asc" } } },
  });
}

export async function getOpenEntry(userId: string) {
  return findOpenEntry(prisma, userId);
}

async function requireOpenEntry(tx: Prisma.TransactionClient, userId: string) {
  const open = await findOpenEntry(tx, userId);
  if (!open) throw new PunchError("You are not punched in.");
  return open;
}

export function punchIn(userId: string): Promise<PunchResult> {
  return runPunch(userId, async (tx, now) => {
    if (await findOpenEntry(tx, userId)) {
      throw new PunchError("You are already punched in.");
    }
    await tx.timeEntry.create({ data: { userId, clockIn: now } });
    return now;
  });
}

/**
 * Ends the shift now, along with any break still running. A shift left open
 * for more than MISSED_PUNCH_HOURS needs `leftAt`, the time the person really
 * left, so a forgotten punch doesn't turn into a day of extra hours.
 */
export function punchOut(userId: string, leftAt?: Date): Promise<PunchResult> {
  return runPunch(userId, async (tx, now) => {
    const open = await requireOpenEntry(tx, userId);
    const missed = isMissedPunch(open.clockIn, null, now);

    if (missed && !leftAt) {
      throw new PunchError("Enter the time you left to close this shift.");
    }
    const clockOut = missed && leftAt ? leftAt : now;

    if (missed) {
      const latest = open.clockIn.getTime() + MISSED_PUNCH_HOURS * 3600_000;
      if (clockOut <= open.clockIn || clockOut.getTime() > latest) {
        throw new PunchError(
          `The time you left must be within ${MISSED_PUNCH_HOURS} hours after you punched in.`
        );
      }
      if (open.breaks.some((b) => (b.endAt ?? b.startAt) > clockOut)) {
        throw new PunchError("The time you left must be after your last break.");
      }
    }

    await tx.break.updateMany({
      where: { timeEntryId: open.id, endAt: null },
      data: { endAt: clockOut },
    });
    await tx.timeEntry.update({
      where: { id: open.id },
      data: {
        clockOut,
        ...(missed
          ? {
              editedById: userId,
              editNote: "Forgot to punch out; employee entered the time they left",
            }
          : {}),
      },
    });
    if (missed) {
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: "MISSED_PUNCH_CLOSED",
          targetId: open.id,
          details: JSON.stringify({
            userId,
            clockIn: open.clockIn.toISOString(),
            clockOut: clockOut.toISOString(),
          }),
        },
      });
    }
    return clockOut;
  });
}

export function startBreak(userId: string): Promise<PunchResult> {
  return runPunch(userId, async (tx, now) => {
    const open = await requireOpenEntry(tx, userId);
    if (isMissedPunch(open.clockIn, null, now)) {
      throw new PunchError("Close your last shift first.");
    }
    if (open.breaks.some((b) => !b.endAt)) {
      throw new PunchError("You are already on break.");
    }
    await tx.break.create({ data: { timeEntryId: open.id, startAt: now } });
    return now;
  });
}

export function endBreak(userId: string): Promise<PunchResult> {
  return runPunch(userId, async (tx, now) => {
    const open = await requireOpenEntry(tx, userId);
    const running = open.breaks.find((b) => !b.endAt);
    if (!running) throw new PunchError("You are not on break.");
    await tx.break.update({ where: { id: running.id }, data: { endAt: now } });
    return now;
  });
}

/**
 * Check whether a proposed [clockIn, clockOut] interval overlaps any other
 * entry for the same user. Open entries are treated as extending to `now`
 * for comparison when the other entry is open; for the proposed entry, if
 * clockOut is null it is treated as open until far future for overlap checks
 * against closed entries, and as now for display purposes — for admin
 * validation we treat null clockOut as "open" which conflicts with any
 * overlapping open/closed window.
 */
export async function hasOverlap(
  db: Prisma.TransactionClient,
  params: {
    userId: string;
    clockIn: Date;
    clockOut: Date | null;
    excludeId?: string;
  }
): Promise<boolean> {
  const { userId, clockIn, clockOut, excludeId } = params;
  const proposedEnd = clockOut ?? new Date(8640000000000000); // far future if open

  const others = await db.timeEntry.findMany({
    where: {
      userId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
  });

  for (const other of others) {
    const otherEnd = other.clockOut ?? new Date(8640000000000000);
    // Overlap if start < otherEnd AND end > other.clockIn
    if (clockIn < otherEnd && proposedEnd > other.clockIn) {
      return true;
    }
  }
  return false;
}
