import story from "@/data/the-hungry-stones.json";
import { authorizeSarvamRequest, sarvamRequestHeaders } from "@/lib/sarvam-route";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await authorizeSarvamRequest(request);
  if ("response" in auth) return auth.response;

  const headers = sarvamRequestHeaders();
  if (!headers) {
    return Response.json({ error: "Sarvam is not configured." }, { status: 503 });
  }
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return Response.json({ error: "Sign-in is not configured." }, { status: 503 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  const { scene, theory } = body as Record<string, unknown>;
  if (
    typeof scene !== "number" ||
    !Number.isInteger(scene) ||
    typeof theory !== "string" ||
    !theory.trim() ||
    theory.length > 2000
  ) {
    return Response.json({ error: "Share a theory of up to 2,000 characters." }, { status: 400 });
  }

  const { data: progress, error } = await supabase
    .from("progress")
    .select("unlocked_scene")
    .eq("user_id", auth.userId)
    .eq("story_id", story.id)
    .maybeSingle();
  if (error) {
    return Response.json({ error: "Could not verify your story progress." }, { status: 503 });
  }
  const unlockedScene = progress?.unlocked_scene ?? 1;
  if (scene > unlockedScene || scene < 1) {
    return Response.json({ error: "That scene is still locked." }, { status: 403 });
  }

  const unlockedScenes = story.scenes
    .filter((item) => item.scene <= unlockedScene)
    .map(({ scene: sceneNumber, title, text }) => ({
      scene: sceneNumber,
      title,
      text,
    }));
  const endpoint =
    process.env.SARVAM_CHAT_COMPLETIONS_URL ??
    "https://api.sarvam.ai/v2/chat/completions";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      model: "sarvam-105b",
      messages: [
        {
          role: "system",
          content: `You are a character in the story. Respond warmly to the reader's theory in no more than two short sentences. Only use the story scenes included below. Never reveal, invent, or hint at events from later scenes. If the supplied scene text is empty, respond to the reader's idea without pretending to know story details. Unlocked scenes: ${JSON.stringify(unlockedScenes)}`,
        },
        { role: "user", content: theory.trim() },
      ],
      temperature: 0.7,
      max_tokens: 160,
    }),
  });
  if (!response.ok) {
    return Response.json({ error: "The character cannot answer right now." }, { status: 502 });
  }
  const result = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = result.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) {
    return Response.json({ error: "The character returned no reply." }, { status: 502 });
  }
  return Response.json({ reply: reply.trim() });
}
