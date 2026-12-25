import { createHmac } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthorizedRequest = {
  userId: string;
};

export async function authorizeSarvamRequest(request: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { response: Response.json({ error: "Sign-in is not configured." }, { status: 503 }) };
  }

  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string") {
    return { response: Response.json({ error: "Sign in to continue." }, { status: 401 }) };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    return { response: Response.json({ error: "Server rate limiting is not configured." }, { status: 503 }) };
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip =
    request.headers.get("x-vercel-forwarded-for")?.trim().slice(0, 128) ??
    forwardedFor?.split(",").at(-1)?.trim().slice(0, 128) ??
    request.headers.get("x-real-ip")?.trim().slice(0, 128) ??
    "unknown";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return { response: Response.json({ error: "Server rate limiting is not configured." }, { status: 503 }) };
  }
  const ipHash = createHmac("sha256", serviceRoleKey).update(ip).digest("hex");
  const { data: allowed, error: rateLimitError } = await admin.rpc(
    "consume_rate_limit",
    {
      p_user_id: userId,
      p_ip_hash: ipHash,
      p_user_limit: 12,
      p_ip_limit: 30,
      p_window_seconds: 60,
    },
  );

  if (rateLimitError) {
    return { response: Response.json({ error: "Rate limiting is unavailable." }, { status: 503 }) };
  }
  if (!allowed) {
    return { response: Response.json({ error: "Too many requests. Try again shortly." }, { status: 429 }) };
  }

  return { userId } satisfies AuthorizedRequest;
}

export function sarvamRequestHeaders() {
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    return null;
  }
  return { "api-subscription-key": key };
}
