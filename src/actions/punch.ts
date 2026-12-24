"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { endBreak, punchIn, punchOut, startBreak } from "@/lib/punch";
import {
  formatDateTime,
  formatTime,
  getTimezone,
  parseLocalDatetimeToUtc,
} from "@/lib/time";

export type PunchActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

const punchSchema = z.object({
  kind: z.enum(["in", "out", "break-start", "break-end"]),
  /** Who the screen says is punching */
  userId: z.string(),
  /** datetime-local value in the business timezone, for a forgotten punch out */
  leftAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    .optional(),
});

export type PunchInput = z.infer<typeof punchSchema>;
export type PunchKind = PunchInput["kind"];

export async function punchAction(
  input: PunchInput
): Promise<PunchActionResult> {
  const user = await requireUser();
  const parsed = punchSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Enter a valid date and time." };
  }
  const { kind, userId, leftAt } = parsed.data;

  // Another tab may have signed in as someone else since this screen loaded.
  if (userId !== user.id) {
    return {
      ok: false,
      error: `Nothing was recorded. This device is now signed in as ${user.fullName}.`,
    };
  }

  const tz = await getTimezone();

  switch (kind) {
    case "in": {
      const result = await punchIn(user.id);
      if (!result.ok) return result;
      return { ok: true, message: `Punched in at ${formatTime(result.at, tz)}` };
    }
    case "out": {
      const result = await punchOut(
        user.id,
        leftAt ? parseLocalDatetimeToUtc(leftAt, tz) : undefined
      );
      if (!result.ok) return result;
      const time = leftAt
        ? formatDateTime(result.at, tz)
        : formatTime(result.at, tz);
      return { ok: true, message: `Punched out at ${time}` };
    }
    case "break-start": {
      const result = await startBreak(user.id);
      if (!result.ok) return result;
      return {
        ok: true,
        message: `Break started at ${formatTime(result.at, tz)}`,
      };
    }
    case "break-end": {
      const result = await endBreak(user.id);
      if (!result.ok) return result;
      return {
        ok: true,
        message: `Break ended at ${formatTime(result.at, tz)}`,
      };
    }
  }
}
