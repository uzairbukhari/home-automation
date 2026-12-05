import { requireOwnerUser } from "@/lib/owner-auth";
import Dashboard from "../dashboard";

export const dynamic = "force-dynamic";

export default async function BatteryPage() {
  const user = await requireOwnerUser('/battery');
  return <Dashboard page="battery" viewerName={user?.fullName ?? user?.email ?? "Private preview"} />;
}
