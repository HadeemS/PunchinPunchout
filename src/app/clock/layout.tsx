import { ClockGuard } from "@/components/clock/clock-guard";
import { getSetting } from "@/lib/time";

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
