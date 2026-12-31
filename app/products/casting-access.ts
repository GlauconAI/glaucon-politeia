import "server-only";
import { getCurrentObservatoryAdmin } from "@/lib/observatory/admin-auth";

export async function canViewCasting() {
  const owner = process.env.CASTING_OWNER_ID;
  if (!owner || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(owner)
    || !process.env.CASTING_READ_TOKEN || !process.env.CASTING_STORAGE_BASE
    || !/^[a-f0-9]{64}$/.test(process.env.CASTING_RELEASE ?? "")
    || (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production")) return false;
  try {
    const user = await getCurrentObservatoryAdmin();
    return user?.is_admin === true && user.user_id === owner;
  } catch { return false; }
}
