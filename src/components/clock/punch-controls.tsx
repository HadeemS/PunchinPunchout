"use client";

import { useEffect, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Coffee, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { punchAction, type PunchKind } from "@/actions/punch";
import { signOutNow } from "@/components/clock/sign-out";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const SIGN_OUT_AFTER_MS = 10_000;

type Props = {
  userId: string;
  userName: string;
  status: "out" | "in" | "break";
  /** Set when the open shift looks like a forgotten punch out */
  missedShift: { sinceLabel: string; min: string; max: string } | null;
  kioskAutoLogout: boolean;
};

const CONFIRM: Record<
  PunchKind,
  { title: string; description: string; button: string }
> = {
  in: {
    title: "Punch in",
    description: "Your shift starts now.",
    button: "Punch In",
  },
  out: {
    title: "Punch out",
    description: "This ends your shift now.",
    button: "Punch Out",
  },
  "break-start": {
    title: "Start break",
    description: "You stay punched in. End your break when you're back.",
    button: "Start Break",
  },
  "break-end": {
    title: "End break",
    description: "This ends your break and you're back on the clock.",
    button: "End Break",
  },
};

export function PunchControls({
  userId,
  userName,
  status,
  missedShift,
  kioskAutoLogout,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // `kind` outlives `open` so the text doesn't change while the dialog closes
  const [confirm, setConfirm] = useState<{ open: boolean; kind: PunchKind }>({
    open: false,
    kind: "in",
  });
  const [leftAt, setLeftAt] = useState("");
  const [signOutAt, setSignOutAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (signOutAt === null) return;
    const id = setInterval(() => {
      const left = Math.ceil((signOutAt - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, left));
      if (left <= 0) {
        clearInterval(id);
        signOutNow();
      }
    }, 250);
    return () => clearInterval(id);
  }, [signOutAt]);

  function ask(kind: PunchKind) {
    setSignOutAt(null);
    setConfirm({ open: true, kind });
  }

  const needsLeftAt = confirm.kind === "out" && missedShift !== null;

  function submit() {
    const { kind } = confirm;
    startTransition(async () => {
      try {
        const result = await punchAction({
          kind,
          userId,
          ...(needsLeftAt ? { leftAt } : {}),
        });
        if (result.ok) {
          toast.success(result.message);
          setConfirm({ open: false, kind });
          if (kioskAutoLogout) {
            setSecondsLeft(SIGN_OUT_AFTER_MS / 1000);
            setSignOutAt(Date.now() + SIGN_OUT_AFTER_MS);
          }
        } else {
          toast.error(result.error);
          // Leave the form up so a wrong time can be corrected
          if (!needsLeftAt) setConfirm({ open: false, kind });
        }
      } catch (err) {
        unstable_rethrow(err);
        toast.error(
          "Couldn't reach the time clock. Reload to check your status before trying again."
        );
        setConfirm({ open: false, kind });
        // No refresh here: without a network it would replace the page with the
        // browser's error screen. ClockGuard refreshes once back online.
        return;
      }
      // Refresh after a refused punch too: the buttons may be out of date
      router.refresh();
    });
  }

  const text = CONFIRM[confirm.kind];

  return (
    <div className="space-y-4">
      {status === "out" ? (
        <Button
          type="button"
          variant="success"
          size="lg"
          className="h-16 w-full text-lg"
          disabled={pending}
          onClick={() => ask("in")}
        >
          Punch In
        </Button>
      ) : (
        <>
          {missedShift ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              You&apos;re still punched in from {missedShift.sinceLabel}. It
              looks like you forgot to punch out. Close that shift with the time
              you left, then punch in again.
            </p>
          ) : (
            <Button
              type="button"
              variant={status === "break" ? "success" : "outline"}
              size="lg"
              className="h-16 w-full text-lg"
              disabled={pending}
              onClick={() =>
                ask(status === "break" ? "break-end" : "break-start")
              }
            >
              <Coffee />
              {status === "break" ? "End Break" : "Start Break"}
            </Button>
          )}
          <Button
            type="button"
            size="lg"
            className="h-16 w-full text-lg"
            disabled={pending}
            onClick={() => ask("out")}
          >
            {missedShift ? "Enter time I left" : "Punch Out"}
          </Button>
        </>
      )}

      <AlertDialog
        open={confirm.open}
        onOpenChange={(open) => {
          if (!pending) setConfirm((c) => ({ ...c, open }));
        }}
      >
        <AlertDialogContent>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!pending) submit();
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>
                {text.title} as {userName}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {needsLeftAt
                  ? "Enter the date and time you finished that shift. Your manager can see that you entered it."
                  : text.description}{" "}
                Not {userName}? Cancel and log out.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {needsLeftAt && (
              <div className="space-y-2">
                <Label htmlFor="left-at">Time I left</Label>
                <Input
                  id="left-at"
                  type="datetime-local"
                  required
                  min={missedShift.min}
                  max={missedShift.max}
                  value={leftAt}
                  onChange={(event) => setLeftAt(event.target.value)}
                />
              </div>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                {text.button}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>

      {signOutAt !== null && (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-center">
          <p className="text-sm text-zinc-600">
            Signing out in{" "}
            <span className="font-semibold text-zinc-900 tabular-nums">
              {secondsLeft}s
            </span>{" "}
            for the next employee.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={() => setSignOutAt(null)}
          >
            I&apos;m still here
          </Button>
        </div>
      )}
    </div>
  );
}
