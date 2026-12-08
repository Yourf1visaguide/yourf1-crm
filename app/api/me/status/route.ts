import { getCurrentUserId } from "@/lib/auth/get-current-user-id";

export async function GET() {
  const id = await getCurrentUserId();
  return new Response(null, {
    status: id ? 204 : 401,
    headers: { "Cache-Control": "private, no-store" },
  });
}
