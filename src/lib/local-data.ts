export type TheoryRecord = {
  id: string;
  storyId: string;
  scene: number;
  theory: string;
  reply: string;
  createdAt: string;
};

export type SavedPreferences = {
  language: "en" | "hi" | "bn";
  callTime: string;
  timezone?: string;
};

export const THEORIES_STORAGE_KEY = "reeltoread-theories";
export const PREFERENCES_STORAGE_KEY = "reeltoread-preferences";
export const DEMO_SESSION_STORAGE_KEY = "reeltoread-demo-session";
export const UNLOCKED_SCENE_STORAGE_KEY = "reeltoread-unlocked-scene";

export function readLocalValue<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeLocalValue<T>(key: string, value: T) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(key, JSON.stringify(value));
  }
}
