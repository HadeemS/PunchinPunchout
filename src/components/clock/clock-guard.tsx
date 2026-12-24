"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { signOutNow } from "@/components/clock/sign-out";

const IDLE_LIMIT_MS = 2 * 60 * 1000;

/**
 * Keeps the clock screens honest: reloads the punch status whenever someone
 * comes back to the page or the network returns, and on a shared device signs out whoever walked away.
 */
export function ClockGuard({ idleSignOut }: { idleSignOut: boolean }) {
  const router = useRouter();

  useEffect(() => {
    function refreshIfVisible() {
      if (document.visibilityState === "visible" && navigator.onLine) {
        router.refresh();
      }
    }
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("pageshow", refreshIfVisible);
    window.addEventListener("online", refreshIfVisible);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("pageshow", refreshIfVisible);
      window.removeEventListener("online", refreshIfVisible);
    };
  }, [router]);

  useEffect(() => {
    if (!idleSignOut) return;
    let lastActive = Date.now();

    function signOutIfIdle(): boolean {
      if (Date.now() - lastActive < IDLE_LIMIT_MS) return false;
      signOutNow();
      return true;
    }
    // A device waking from sleep can deliver a tap before any timer runs, so
    // check first and swallow that tap instead of letting it reach a button.
    function onActivity(event: Event) {
      if (signOutIfIdle()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      lastActive = Date.now();
    }

    const activity = ["pointerdown", "keydown", "click", "scroll"] as const;
    for (const type of activity) {
      window.addEventListener(type, onActivity, { capture: true });
    }
    document.addEventListener("visibilitychange", signOutIfIdle);
    const id = setInterval(signOutIfIdle, 5000);
    return () => {
      for (const type of activity) {
        window.removeEventListener(type, onActivity, { capture: true });
      }
      document.removeEventListener("visibilitychange", signOutIfIdle);
      clearInterval(id);
    };
  }, [idleSignOut]);

  return null;
}
