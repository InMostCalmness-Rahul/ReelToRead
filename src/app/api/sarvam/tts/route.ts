import { authorizeSarvamRequest, sarvamRequestHeaders } from "@/lib/sarvam-route";
import { isAppLanguage, LANGUAGE_CODES } from "@/lib/sarvam";

export async function POST(request: Request) {
  const auth = await authorizeSarvamRequest(request);
  if ("response" in auth) return auth.response;

  const headers = sarvamRequestHeaders();
  if (!headers) {
    return Response.json({ error: "Sarvam is not configured." }, { status: 503 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ error: "Invalid request." }, { status: 400 });
  }
  const { text, language } = body as Record<string, unknown>;
  if (
    typeof text !== "string" ||
    !text.trim() ||
    text.length > 2500 ||
    !isAppLanguage(language)
  ) {
    return Response.json({ error: "Provide up to 2,500 characters and a supported language." }, { status: 400 });
  }

  const response = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: LANGUAGE_CODES[language],
      model: "bulbul:v3",
    }),
  });
  if (!response.ok) {
    return Response.json({ error: "Audio is unavailable right now." }, { status: 502 });
  }
  const result = (await response.json()) as { audios?: string[] };
  if (!result.audios?.[0]) {
    return Response.json({ error: "Sarvam returned no audio." }, { status: 502 });
  }
  return Response.json({ audio: result.audios[0] });
}
