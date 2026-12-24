"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-50 px-4 text-center">
      <h1 className="text-xl font-semibold text-zinc-900">
        Something went wrong
      </h1>
      <p className="text-sm text-zinc-500">
        Reload to see your current punch status before punching again.
      </p>
      <Button type="button" onClick={() => window.location.reload()}>
        Reload
      </Button>
    </main>
  );
}
