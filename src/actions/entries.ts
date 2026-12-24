"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { parseBreaks } from "@/lib/break-input";
import type { BreakSpan } from "@/lib/hours";
import { hasOverlap, lockUser } from "@/lib/punch";
import {
  entryCreateSchema,
  entryDeleteSchema,
  entryEditSchema,
} from "@/lib/validators";
import { getTimezone, parseLocalDatetimeToUtc } from "@/lib/time";
import { zodFieldErrors } from "@/lib/zod-errors";

export type EntryActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const OVERLAP_ERROR: EntryActionResult = {
  ok: false,
  error: "This time range overlaps another entry for this employee.",
};

function breaksForAudit(breaks: BreakSpan[]) {
  return breaks.map((b) => ({
    start: b.startAt.toISOString(),
    end: b.endAt?.toISOString() ?? null,
  }));
}

export async function editEntryAction(
  _prev: EntryActionResult | null,
  formData: FormData
): Promise<EntryActionResult> {
  const admin = await requireAdmin();
  const parsed = entryEditSchema.safeParse({
    id: formData.get("id"),
    clockIn: formData.get("clockIn"),
    clockOut: formData.get("clockOut") || null,
    note: formData.get("note"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the errors below.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }

  const tz = await getTimezone();
  const clockIn = parseLocalDatetimeToUtc(parsed.data.clockIn, tz);
  const clockOut = parsed.data.clockOut
    ? parseLocalDatetimeToUtc(parsed.data.clockOut, tz)
    : null;

  const existing = await prisma.timeEntry.findUnique({
    where: { id: parsed.data.id },
    include: { breaks: { orderBy: { startAt: "asc" } } },
  });
  if (!existing) {
    return { ok: false, error: "Time entry not found." };
  }

  const breakInput = parseBreaks(formData, { clockIn, clockOut }, tz);
  if (!breakInput.ok) {
    return {
      ok: false,
      error: "Please fix the errors below.",
      fieldErrors: { breaks: [breakInput.error] },
    };
  }
  const { breaks } = breakInput;

  const before = {
    clockIn: existing.clockIn.toISOString(),
    clockOut: existing.clockOut?.toISOString() ?? null,
    editNote: existing.editNote,
    breaks: breaksForAudit(existing.breaks),
  };

  const updated = await prisma.$transaction(async (tx) => {
    await lockUser(tx, existing.userId);
    if (
      await hasOverlap(tx, {
        userId: existing.userId,
        clockIn,
        clockOut,
        excludeId: existing.id,
      })
    ) {
      return null;
    }
    return tx.timeEntry.update({
      where: { id: existing.id },
      data: {
        clockIn,
        clockOut,
        editedById: admin.id,
        editNote: parsed.data.note,
        breaks: { deleteMany: {}, create: breaks },
      },
    });
  });
  if (!updated) return OVERLAP_ERROR;

  await writeAuditLog({
    actorId: admin.id,
    action: "ENTRY_EDITED",
    targetId: updated.id,
    details: {
      before,
      after: {
        clockIn: updated.clockIn.toISOString(),
        clockOut: updated.clockOut?.toISOString() ?? null,
        editNote: updated.editNote,
        breaks: breaksForAudit(breaks),
      },
      userId: existing.userId,
    },
  });

  revalidatePath("/admin/time-entries");
  revalidatePath("/admin");
  revalidatePath(`/admin/employees/${existing.userId}`);
  return { ok: true };
}

export async function createEntryAction(
  _prev: EntryActionResult | null,
  formData: FormData
): Promise<EntryActionResult> {
  const admin = await requireAdmin();
  const parsed = entryCreateSchema.safeParse({
    userId: formData.get("userId"),
    clockIn: formData.get("clockIn"),
    clockOut: formData.get("clockOut") || null,
    note: formData.get("note"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the errors below.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: parsed.data.userId },
  });
  if (!user) {
    return { ok: false, error: "Employee not found." };
  }

  const tz = await getTimezone();
  const clockIn = parseLocalDatetimeToUtc(parsed.data.clockIn, tz);
  const clockOut = parsed.data.clockOut
    ? parseLocalDatetimeToUtc(parsed.data.clockOut, tz)
    : null;

  const breakInput = parseBreaks(formData, { clockIn, clockOut }, tz);
  if (!breakInput.ok) {
    return {
      ok: false,
      error: "Please fix the errors below.",
      fieldErrors: { breaks: [breakInput.error] },
    };
  }
  const { breaks } = breakInput;

  const created = await prisma.$transaction(async (tx) => {
    await lockUser(tx, user.id);
    if (await hasOverlap(tx, { userId: user.id, clockIn, clockOut })) {
      return null;
    }
    return tx.timeEntry.create({
      data: {
        userId: user.id,
        clockIn,
        clockOut,
        editedById: admin.id,
        editNote: parsed.data.note,
        breaks: { create: breaks },
      },
    });
  });
  if (!created) return OVERLAP_ERROR;

  await writeAuditLog({
    actorId: admin.id,
    action: "ENTRY_CREATED",
    targetId: created.id,
    details: {
      after: {
        userId: user.id,
        clockIn: created.clockIn.toISOString(),
        clockOut: created.clockOut?.toISOString() ?? null,
        editNote: created.editNote,
        breaks: breaksForAudit(breaks),
      },
    },
  });

  revalidatePath("/admin/time-entries");
  revalidatePath("/admin");
  revalidatePath(`/admin/employees/${user.id}`);
  return { ok: true };
}

export async function deleteEntryAction(
  _prev: EntryActionResult | null,
  formData: FormData
): Promise<EntryActionResult> {
  const admin = await requireAdmin();
  const parsed = entryDeleteSchema.safeParse({
    id: formData.get("id"),
    note: formData.get("note"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: "Please fix the errors below.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }

  const existing = await prisma.timeEntry.findUnique({
    where: { id: parsed.data.id },
    include: { breaks: { orderBy: { startAt: "asc" } } },
  });
  if (!existing) {
    return { ok: false, error: "Time entry not found." };
  }

  await prisma.timeEntry.delete({ where: { id: existing.id } });

  await writeAuditLog({
    actorId: admin.id,
    action: "ENTRY_DELETED",
    targetId: existing.id,
    details: {
      before: {
        userId: existing.userId,
        clockIn: existing.clockIn.toISOString(),
        clockOut: existing.clockOut?.toISOString() ?? null,
        editNote: existing.editNote,
        breaks: breaksForAudit(existing.breaks),
      },
      reason: parsed.data.note,
    },
  });

  revalidatePath("/admin/time-entries");
  revalidatePath("/admin");
  revalidatePath(`/admin/employees/${existing.userId}`);
  return { ok: true };
}
