import { authorizeSarvamRequest, sarvamRequestHeaders } from "@/lib/sarvam-route";
import { isAppLanguage, LANGUAGE_CODES } from "@/lib/sarvam";

function splitInput(input: string, maxLength: number) {
  const chunks: string[] = [];
  let remaining = input.trim();
  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf(" ", maxLength);
    if (splitAt < maxLength * 0.6) splitAt = maxLength;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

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
  const { input, sourceLanguage, targetLanguage } = body as Record<string, unknown>;
  if (
    typeof input !== "string" ||
    !input.trim() ||
    input.length > 5000 ||
    !isAppLanguage(sourceLanguage) ||
    !isAppLanguage(targetLanguage) ||
    sourceLanguage === targetLanguage
  ) {
    return Response.json({ error: "Choose different languages and provide up to 5,000 characters." }, { status: 400 });
  }

  const translations: string[] = [];
  for (const chunk of splitInput(input, 1000)) {
    const response = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        input: chunk,
        source_language_code: LANGUAGE_CODES[sourceLanguage],
        target_language_code: LANGUAGE_CODES[targetLanguage],
        model: "mayura:v1",
      }),
    });

    if (!response.ok) {
      return Response.json({ error: "Translation is unavailable right now." }, { status: 502 });
    }
    const result = (await response.json()) as { translated_text?: string };
    if (!result.translated_text) {
      return Response.json({ error: "Sarvam returned no translation." }, { status: 502 });
    }
    translations.push(result.translated_text);
  }
  return Response.json({ translatedText: translations.join(" ") });
}
