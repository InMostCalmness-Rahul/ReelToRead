export const LANGUAGE_CODES = {
  en: "en-IN",
  hi: "hi-IN",
  bn: "bn-IN",
} as const;

export type AppLanguage = keyof typeof LANGUAGE_CODES;

export function isAppLanguage(value: unknown): value is AppLanguage {
  return typeof value === "string" && value in LANGUAGE_CODES;
}

export function sarvamHeaders() {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) throw new Error("Sarvam is not configured");

  return {
    "api-subscription-key": apiKey,
    "content-type": "application/json",
  };
}
