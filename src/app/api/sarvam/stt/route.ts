import { authorizeSarvamRequest, sarvamRequestHeaders } from "@/lib/sarvam-route";
import { isAppLanguage, LANGUAGE_CODES } from "@/lib/sarvam";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  const auth = await authorizeSarvamRequest(request);
  if ("response" in auth) return auth.response;

  const headers = sarvamRequestHeaders();
  if (!headers) {
    return Response.json({ error: "Sarvam is not configured." }, { status: 503 });
  }

  const form = await request.formData().catch(() => null);
  const audio = form?.get("file");
  const language = form?.get("language");
  if (
    !(audio instanceof File) ||
    audio.size === 0 ||
    audio.size > MAX_AUDIO_BYTES ||
    !isAppLanguage(language)
  ) {
    return Response.json({ error: "Provide a valid audio recording under 10 MB." }, { status: 400 });
  }

  const sarvamForm = new FormData();
  sarvamForm.append("file", audio, audio.name || "answer.webm");
  sarvamForm.append("model", "saaras:v4");
  sarvamForm.append("mode", "transcribe");
  sarvamForm.append("language_code", LANGUAGE_CODES[language]);

  const response = await fetch("https://api.sarvam.ai/speech-to-text", {
    method: "POST",
    headers,
    body: sarvamForm,
  });
  if (!response.ok) {
    return Response.json({ error: "Speech recognition is unavailable right now." }, { status: 502 });
  }
  const result = (await response.json()) as { transcript?: string };
  if (typeof result.transcript !== "string") {
    return Response.json({ error: "Sarvam returned no transcript." }, { status: 502 });
  }
  return Response.json({ transcript: result.transcript });
}
