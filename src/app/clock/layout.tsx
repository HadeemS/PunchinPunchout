import { ClockGuard } from "@/components/clock/clock-guard";
import { getSetting } from "@/lib/time";

// Reads settings per request; without this the build tries to reach the database
export const dynamic = "force-dynamic";

export default async function ClockLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const kiosk = await getSetting("kioskAutoLogout", "true");
  return (
    <>
      <ClockGuard idleSignOut={kiosk === "true"} />
      {children}
    </>
  );
}
