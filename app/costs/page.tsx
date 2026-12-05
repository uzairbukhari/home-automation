import { requireOwnerUser } from "@/lib/owner-auth";
import Dashboard from "../dashboard";

export const dynamic = "force-dynamic";

export default async function CostsPage() {
  const user = await requireOwnerUser('/costs');
  return <Dashboard page="costs" viewerName={user?.fullName ?? user?.email ?? "Private preview"} />;
}
