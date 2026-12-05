import { requireOwnerUser } from "@/lib/owner-auth";
import Dashboard from "../dashboard";

export const dynamic = "force-dynamic";

export default async function GridPage() {
  const user = await requireOwnerUser('/grid');
  return <Dashboard page="grid" viewerName={user?.fullName ?? user?.email ?? "Private preview"} />;
}
