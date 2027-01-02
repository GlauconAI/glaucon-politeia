import "server-only";

export function localGoPreview() {
  return !process.env.VERCEL && process.env.GO_ROOM_LOCAL === "1" && !process.env.NEXT_PUBLIC_SUPABASE_URL;
}

// Public lessons only. Never load personal notes or media from this route.
export function canViewGo() {
  return process.env.GO_ROOM_ACCESS !== "disabled";
}
