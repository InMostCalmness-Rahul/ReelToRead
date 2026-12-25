"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import story from "@/data/the-hungry-stones.json";
import {
  DEMO_SESSION_STORAGE_KEY,
  PREFERENCES_STORAGE_KEY,
  readLocalValue,
  THEORIES_STORAGE_KEY,
  UNLOCKED_SCENE_STORAGE_KEY,
  writeLocalValue,
  type SavedPreferences,
  type TheoryRecord,
} from "@/lib/local-data";
import {
  createSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";

type View = "signin" | "home" | "reader" | "call" | "theories" | "settings";
type Language = SavedPreferences["language"];
type ReaderUser = {
  id: string;
  isAnonymous: boolean;
  isDemo: boolean;
};

const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  hi: "हिन्दी",
  bn: "বাংলা",
};

const DEFAULT_PREFERENCES: SavedPreferences = {
  language: "en",
  callTime: "20:00",
};

const CALL_QUESTION =
  "You’ve reached the end of this scene. What do you think is really going on?";

function LanguageSwitch({
  language,
  onChange,
}: {
  language: Language;
  onChange: (language: Language) => void;
}) {
  return (
    <div aria-label="Preferred language" className="language-switch" role="group">
      {(["en", "hi", "bn"] as const).map((item) => (
        <button
          aria-pressed={language === item}
          className={language === item ? "selected" : ""}
          key={item}
          onClick={() => onChange(item)}
          type="button"
        >
          {item.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

function Navigation({
  active,
  onNavigate,
}: {
  active: View;
  onNavigate: (view: View) => void;
}) {
  const items = [
    { view: "home" as const, icon: "⌂", label: "Home" },
    { view: "reader" as const, icon: "▤", label: "Read" },
    { view: "theories" as const, icon: "✳", label: "Theories" },
    { view: "settings" as const, icon: "⚙", label: "Settings" },
  ];
  return (
    <>
      <aside aria-label="Main navigation" className="sidebar">
        <button className="brand-lockup" onClick={() => onNavigate("home")} type="button">
          <span aria-hidden="true" className="brand-mark">R</span>
          ReelToRead
        </button>
        <nav className="sidebar-nav">
          {items.map((item) => (
            <button
              aria-current={active === item.view ? "page" : undefined}
              className={`nav-item ${active === item.view ? "active" : ""}`}
              key={item.view}
              onClick={() => onNavigate(item.view)}
              type="button"
            >
              <span aria-hidden="true" className="nav-symbol">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-note">
          <strong>A little less scroll.</strong>
          One scene at a time. Your next chapter is earned by sharing a theory.
        </div>
      </aside>
      <nav aria-label="Main navigation" className="bottom-nav">
        {items.map((item) => (
          <button
            aria-current={active === item.view ? "page" : undefined}
            className={`nav-item ${active === item.view ? "active" : ""}`}
            key={item.view}
            onClick={() => onNavigate(item.view)}
            type="button"
          >
            <span aria-hidden="true" className="nav-symbol">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </>
  );
}

export function AppShell() {
  const [user, setUser] = useState<ReaderUser | null>(() => {
    if (
      typeof window !== "undefined" &&
      !isSupabaseConfigured() &&
      window.localStorage.getItem(DEMO_SESSION_STORAGE_KEY) === "true"
    ) {
      return { id: "demo-reader", isAnonymous: true, isDemo: true };
    }
    return null;
  });
  const [view, setView] = useState<View>(() =>
    typeof window !== "undefined" &&
    !isSupabaseConfigured() &&
    window.localStorage.getItem(DEMO_SESSION_STORAGE_KEY) === "true"
      ? "home"
      : "signin",
  );
  const [preferences, setPreferences] = useState<SavedPreferences>(() =>
    readLocalValue(PREFERENCES_STORAGE_KEY, DEFAULT_PREFERENCES),
  );
  const [unlockedScene, setUnlockedScene] = useState(() =>
    readLocalValue(UNLOCKED_SCENE_STORAGE_KEY, 1),
  );
  const [theories, setTheories] = useState<TheoryRecord[]>(() =>
    readLocalValue(THEORIES_STORAGE_KEY, []),
  );
  const [email, setEmail] = useState("");
  const [theory, setTheory] = useState("");
  const [reply, setReply] = useState("");
  const [transcript, setTranscript] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [translatedText, setTranslatedText] = useState("");
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(false);
  const mediaRecorder = useRef<MediaRecorder | null>(null);
  const recordingChunks = useRef<Blob[]>([]);

  const currentScene =
    story.scenes.find((scene) => scene.scene === unlockedScene) ??
    story.scenes[story.scenes.length - 1];

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      void Promise.resolve().then(() => setLoaded(true));
      return;
    }

    void supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUser({
          id: data.user.id,
          isAnonymous: Boolean(data.user.is_anonymous),
          isDemo: false,
        });
        setView("home");
      }
      setLoaded(true);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser({
          id: session.user.id,
          isAnonymous: Boolean(session.user.is_anonymous),
          isDemo: false,
        });
        setView("home");
        return;
      }
      setUser(null);
      setView("signin");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || user.isDemo) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    void Promise.all([
      supabase
        .from("progress")
        .select("unlocked_scene")
        .eq("user_id", user.id)
        .eq("story_id", story.id)
        .maybeSingle(),
      supabase
        .from("theories")
        .select("id, story_id, scene, theory, reply, created_at")
        .eq("user_id", user.id)
        .eq("story_id", story.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("preferred_language")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("call_schedule")
        .select("call_time, timezone")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]).then(([progressResult, theoriesResult, profileResult, scheduleResult]) => {
      if (cancelled) return;
      if (progressResult.data?.unlocked_scene) {
        setUnlockedScene(progressResult.data.unlocked_scene);
      }
      if (theoriesResult.data) {
        setTheories(
          theoriesResult.data.map((item) => ({
            id: item.id,
            storyId: item.story_id,
            scene: item.scene,
            theory: item.theory,
            reply: item.reply,
            createdAt: item.created_at,
          })),
        );
      }
      if (profileResult?.data || scheduleResult?.data) {
        setPreferences((current) => {
          const next = {
            ...current,
            ...(profileResult?.data?.preferred_language
              ? { language: profileResult.data.preferred_language as Language }
              : {}),
            ...(scheduleResult?.data
              ? {
                  callTime: scheduleResult.data.call_time.slice(0, 5),
                  timezone: scheduleResult.data.timezone,
                }
              : {}),
          };
          writeLocalValue(PREFERENCES_STORAGE_KEY, next);
          return next;
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user || view === "signin") return;
    const checkCallTime = () => {
      const now = new Date();
      const timeZone =
        preferences.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      let today: string;
      let time: string;
      try {
        today = new Intl.DateTimeFormat("en-CA", {
          timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(now);
        time = new Intl.DateTimeFormat("en-GB", {
          timeZone,
          hour: "2-digit",
          minute: "2-digit",
          hourCycle: "h23",
        }).format(now);
      } catch {
        today = now.toISOString().slice(0, 10);
        time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      }
      if (
        time === preferences.callTime &&
        window.localStorage.getItem("reeltoread-last-call") !== today
      ) {
        window.localStorage.setItem("reeltoread-last-call", today);
        setView("call");
      }
    };
    checkCallTime();
    const interval = window.setInterval(checkCallTime, 30_000);
    return () => window.clearInterval(interval);
  }, [preferences.callTime, preferences.timezone, user, view]);

  const setLanguage = useCallback((language: Language) => {
    setPreferences((current) => {
      const next = { ...current, language };
      writeLocalValue(PREFERENCES_STORAGE_KEY, next);
      return next;
    });
  }, []);

  async function startGuestSession() {
    setMessage("");
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      window.localStorage.setItem(DEMO_SESSION_STORAGE_KEY, "true");
      setUser({ id: "demo-reader", isAnonymous: true, isDemo: true });
      setView("home");
      return;
    }
    setIsBusy(true);
    const { error } = await supabase.auth.signInAnonymously();
    setIsBusy(false);
    if (error) {
      setMessage(error.message);
      return;
    }
  }

  async function continueWithGoogle() {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setMessage("Add Supabase settings to enable Google sign-in.");
      return;
    }
    const redirectTo = `${window.location.origin}/auth/callback`;
    const result =
      user?.isAnonymous && !user.isDemo
        ? await supabase.auth.linkIdentity({
            provider: "google",
            options: { redirectTo },
          })
        : await supabase.auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo },
          });
    if (result.error) setMessage(result.error.message);
  }

  async function sendMagicLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setMessage("Add Supabase settings to enable email sign-in.");
      return;
    }
    setIsBusy(true);
    const result =
      user?.isAnonymous && !user.isDemo
        ? await supabase.auth.updateUser({
            email,
          }, { emailRedirectTo: `${window.location.origin}/auth/callback` })
        : await supabase.auth.signInWithOtp({
            email,
            options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
          });
    setIsBusy(false);
    setMessage(
      result.error
        ? result.error.message
        : "Check your inbox for a secure sign-in link.",
    );
  }

  async function signOut() {
    if (user?.isDemo) {
      window.localStorage.removeItem(DEMO_SESSION_STORAGE_KEY);
    } else {
      await createSupabaseBrowserClient()?.auth.signOut();
    }
    setUser(null);
    setView("signin");
  }

  async function speakText(text: string) {
    if (!text.trim()) return;
    setMessage("");
    setIsPlaying(true);
    try {
      const response = await fetch("/api/sarvam/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, language: preferences.language }),
      });
      const data = (await response.json()) as { audio?: string; error?: string };
      if (!response.ok || !data.audio) throw new Error(data.error ?? "Audio is unavailable.");
      const audio = new Audio(`data:audio/wav;base64,${data.audio}`);
      audio.onended = () => setIsPlaying(false);
      audio.onerror = () => {
        setIsPlaying(false);
        setMessage("Could not play the audio.");
      };
      await audio.play();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Audio is unavailable.");
      setIsPlaying(false);
    }
  }

  async function toggleRecording() {
    if (mediaRecorder.current?.state === "recording") {
      mediaRecorder.current.stop();
      setIsRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMessage("Audio recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordingChunks.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorder.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordingChunks.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const recording = new Blob(recordingChunks.current, {
          type: recorder.mimeType || "audio/webm",
        });
        const form = new FormData();
        form.append("file", recording, "answer.webm");
        form.append("language", preferences.language);
        setIsBusy(true);
        try {
          const response = await fetch("/api/sarvam/stt", {
            method: "POST",
            body: form,
          });
          const data = (await response.json()) as {
            transcript?: string;
            error?: string;
          };
          if (!response.ok || !data.transcript) {
            throw new Error(data.error ?? "Could not transcribe this recording.");
          }
          setTranscript(data.transcript);
          setTheory(data.transcript);
          setMessage("");
        } catch (error) {
          setMessage(
            error instanceof Error ? error.message : "Could not transcribe this recording.",
          );
        } finally {
          setIsBusy(false);
        }
      };
      recorder.start();
      setIsRecording(true);
      setMessage("Recording on this device. Your audio is sent for transcription, not stored.");
    } catch {
      setMessage("Allow microphone access to record your answer.");
    }
  }

  async function submitTheory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const answer = theory.trim() || transcript.trim();
    if (!answer) {
      setMessage("Add a theory before sending your answer.");
      return;
    }
    setIsBusy(true);
    setMessage("");
    let characterReply =
      "That’s an interesting thought. I’ll be curious to see where your imagination takes this.";
    if (user && !user.isDemo) {
      try {
        const response = await fetch("/api/sarvam/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ scene: unlockedScene, theory: answer }),
        });
        const data = (await response.json()) as { reply?: string; error?: string };
        if (!response.ok || !data.reply) {
          throw new Error(data.error ?? "The character cannot answer right now.");
        }
        characterReply = data.reply;
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "The character cannot answer right now.");
      }
    }

    const record: TheoryRecord = {
      id: crypto.randomUUID(),
      storyId: story.id,
      scene: unlockedScene,
      theory: answer,
      reply: characterReply,
      createdAt: new Date().toISOString(),
    };
    if (user?.isDemo) {
      const nextTheories = [record, ...theories];
      setTheories(nextTheories);
      writeLocalValue(THEORIES_STORAGE_KEY, nextTheories);
    } else if (user) {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase!.from("theories").insert({
        user_id: user.id,
        story_id: story.id,
        scene: unlockedScene,
        theory: answer,
        reply: characterReply,
      });
      if (error) setMessage("Your reply was received, but could not be saved.");
      setTheories((current) => [record, ...current]);
    }
    setReply(characterReply);
    setTheory(answer);
    setTranscript("");
    setIsBusy(false);
  }

  async function shareAndUnlock() {
    const shareUrl = `${window.location.origin}/?story=${story.id}&scene=${unlockedScene}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${story.title} — my theory`,
          text: theory,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(
          `${theory}\n\nRead ${story.title} with me: ${shareUrl}`,
        );
        setMessage("Your theory was copied. Share it to unlock the next scene.");
      } else {
        setMessage("Sharing is not supported on this device.");
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setMessage("Could not share your theory. Try again.");
      return;
    }

    const nextScene = Math.min(unlockedScene + 1, story.scenes.length);
    if (nextScene === unlockedScene) {
      setReply("");
      setMessage("Thanks for sharing your theory.");
      return;
    }
    if (user && !user.isDemo) {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase!.from("progress").upsert(
        {
          user_id: user.id,
          story_id: story.id,
          unlocked_scene: nextScene,
        },
        { onConflict: "user_id,story_id" },
      );
      if (error) {
        setMessage("Shared successfully, but progress could not be saved.");
        return;
      }
    } else {
      writeLocalValue(UNLOCKED_SCENE_STORAGE_KEY, nextScene);
    }
    setUnlockedScene(nextScene);
    setReply("");
    setMessage("Thanks for sharing — the next scene is unlocked.");
  }

  async function translateScene() {
    if (!currentScene.text.trim()) {
      setMessage("The public-domain story text has not been added yet.");
      return;
    }
    const response = await fetch("/api/sarvam/translate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        input: currentScene.text,
        sourceLanguage: "en",
        targetLanguage: preferences.language,
      }),
    });
    const data = (await response.json()) as {
      translatedText?: string;
      error?: string;
    };
    if (!response.ok || !data.translatedText) {
      setMessage(data.error ?? "Translation is unavailable.");
      return;
    }
    setTranslatedText(data.translatedText);
    setMessage("");
  }

  async function saveSettings() {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const savedPreferences = { ...preferences, timezone };
    setPreferences(savedPreferences);
    writeLocalValue(PREFERENCES_STORAGE_KEY, savedPreferences);
    if (user && !user.isDemo) {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) return;
      const [profileResult, scheduleResult] = await Promise.all([
        supabase.from("profiles").upsert({
          user_id: user.id,
          preferred_language: savedPreferences.language,
        }),
        supabase.from("call_schedule").upsert(
          {
            user_id: user.id,
            call_time: savedPreferences.callTime,
            timezone: savedPreferences.timezone,
          },
          { onConflict: "user_id" },
        ),
      ]);
      if (profileResult.error || scheduleResult.error) {
        setMessage("Settings saved on this device, but could not sync to your account.");
        return;
      }
    }
    setMessage("Your preferences are saved. Calls only appear while ReelToRead is open.");
  }

  if (!loaded) {
    return (
      <main className="signin-wrap">
        <p className="muted">Opening your reading nook…</p>
      </main>
    );
  }

  if (!user || view === "signin") {
    return (
      <main className="signin-wrap">
        <section aria-labelledby="signin-title" className="signin-card">
          <Link className="brand-lockup" href="/">
            <span aria-hidden="true" className="brand-mark">R</span>
            ReelToRead
          </Link>
          <h1 id="signin-title">A story break that sticks.</h1>
          <p className="subheading">
            Read a scene. Pick up the phone. Tell the character what you think happens next.
          </p>
          {message && <p aria-live="polite" className="inline-message">{message}</p>}
          <div className="signin-actions">
            <button className="button-secondary" onClick={() => void continueWithGoogle()} type="button">
              <span aria-hidden="true">◉</span> Continue with Google
            </button>
          </div>
          <div className="divider">OR USE EMAIL</div>
          <form onSubmit={(event) => void sendMagicLink(event)}>
            <label className="form-label" htmlFor="email">Email address</label>
            <input
              autoComplete="email"
              className="field-input"
              id="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={email}
            />
            <div className="signin-actions">
              <button className="button-primary" disabled={isBusy} type="submit">
                {isBusy ? "Sending link…" : "Email me a sign-in link"}
              </button>
              <button
                className="button-secondary"
                disabled={isBusy}
                onClick={() => void startGuestSession()}
                type="button"
              >
                Try as guest
              </button>
            </div>
          </form>
          <p className="signin-footnote">
            Guest progress stays on this device until you link an account. No push notifications or phone calls.
            {!isSupabaseConfigured() && " Demo mode is active until Supabase is configured."}
          </p>
        </section>
      </main>
    );
  }

  const activeNavigation: View =
    view === "reader" ? "reader" : view === "theories" ? "theories" : view === "settings" ? "settings" : "home";

  function navigate(next: View) {
    setMessage("");
    setView(next);
  }

  return (
    <div className="app-frame">
      <Navigation active={activeNavigation} onNavigate={navigate} />
      <div className="main-column">
        <header className="topbar">
          <span className="mobile-title">ReelToRead</span>
          <div className="user-chip">
            <span aria-hidden="true" className="status-dot" />
            {user.isDemo ? "Demo guest" : user.isAnonymous ? "Guest reader" : "Reader"}
          </div>
          <LanguageSwitch language={preferences.language} onChange={setLanguage} />
        </header>

        {message && (
          <div aria-live="polite" className="content" style={{ paddingBottom: 0 }}>
            <div className="inline-message">{message}</div>
          </div>
        )}

        {view === "home" && (
          <main className="content">
            <div className="welcome-row">
              <div>
                <span className="eyebrow">YOUR NEXT GOOD HABIT</span>
                <h1 className="greeting">About to doomscroll?</h1>
                <p className="subheading">Trade three minutes of scrolling for a story.</p>
              </div>
              <button aria-label="Open settings" className="icon-button" onClick={() => navigate("settings")} type="button">
                ⚙
              </button>
            </div>

            <section aria-labelledby="story-title" className="hero-card">
              <div className="hero-art" aria-hidden="true"><span className="art-book">▤</span></div>
              <div className="hero-copy">
                <span className="eyebrow">TONIGHT&apos;S STORY · SCENE {unlockedScene}</span>
                <h2 className="story-title" id="story-title">{story.title}</h2>
                <p className="story-author">{story.author} · about 3 minutes</p>
                <p className="subheading">{story.description}</p>
              </div>
              <div className="hero-bottom">
                <span className="pill">One scene at a time</span>
                <button className="button-primary" onClick={() => navigate("call")} type="button">
                  ☎ <span>Answer the Call</span>
                </button>
              </div>
            </section>

            <div className="stat-row">
              <div className="stat-card"><div className="stat-value">{unlockedScene}</div><div className="stat-label">Scenes unlocked</div></div>
              <div className="stat-card"><div className="stat-value">{theories.length}</div><div className="stat-label">Theories shared</div></div>
              <div className="stat-card"><div className="stat-value">3 min</div><div className="stat-label">A small reading break</div></div>
              <div className="stat-card"><div className="stat-value">{preferences.callTime}</div><div className="stat-label">Your call time</div></div>
            </div>

            <div className="section-heading">
              <h2>Keep the story going</h2>
              <button className="text-link" onClick={() => navigate("reader")} type="button">Open reader →</button>
            </div>
            <div className="locked-card">
              <div aria-hidden="true" className="lock-icon">⌑</div>
              <div className="locked-copy">
                <strong>{unlockedScene < story.scenes.length ? `Scene ${unlockedScene + 1} is waiting` : "You’re all caught up"}</strong>
                <span>{unlockedScene < story.scenes.length ? "Share your theory after the call to unlock what comes next." : "You’ve reached the last prepared scene."}</span>
              </div>
              {unlockedScene < story.scenes.length && <span className="pill">LOCKED</span>}
            </div>
          </main>
        )}

        {view === "reader" && (
          <main className="content">
            <section aria-labelledby="reader-heading" className="reader-panel">
              <div className="reader-toolbar">
                <button className="quiet-button" onClick={() => navigate("home")} type="button">← Home</button>
                <span className="pill">SCENE {currentScene.scene} OF {story.scenes.length}</span>
                <button
                  className="quiet-button"
                  disabled={!currentScene.text || isPlaying}
                  onClick={() => void speakText(currentScene.text)}
                  type="button"
                >
                  {isPlaying ? "Playing…" : "▶ Listen"}
                </button>
              </div>
              <span className="eyebrow">{story.author}</span>
              <h1 className="reader-title" id="reader-heading">{story.title}</h1>
              <p className="reader-meta">{currentScene.title} · about 3 minutes</p>
              <div className="reader-text">
                {translatedText ? (
                  <p>{translatedText}</p>
                ) : currentScene.text ? (
                  <p>{currentScene.text}</p>
                ) : (
                  <div className="text-placeholder">
                    The public-domain text for this scene will be added here by the project owner.
                    No story text has been generated or reproduced.
                  </div>
                )}
              </div>
              <div className="reader-footer">
                <div className="action-row">
                  <button className="button-secondary" disabled={!currentScene.text || preferences.language === "en"} onClick={() => void translateScene()} type="button">
                    Translate {LANGUAGE_NAMES[preferences.language]}
                  </button>
                  <button className="button-primary" onClick={() => navigate("call")} type="button">
                    ☎ Answer the Call
                  </button>
                </div>
              </div>
            </section>
          </main>
        )}

        {view === "call" && (
          <main className="content">
            <section aria-labelledby="call-heading" className="call-screen">
              <div aria-hidden="true" className="call-orb ringing">☎</div>
              <span className="call-state">INCOMING STORY CALL</span>
              <h1 className="call-name" id="call-heading">The narrator</h1>
              <p className="call-question">{CALL_QUESTION}</p>
              {!reply ? (
                <>
                  <div className="action-row" style={{ justifyContent: "center", marginBottom: 20 }}>
                    <button className="button-secondary" disabled={isPlaying} onClick={() => void speakText(CALL_QUESTION)} type="button">
                      {isPlaying ? "Speaking…" : "▶ Hear the question"}
                    </button>
                  </div>
                  <form onSubmit={(event) => void submitTheory(event)} style={{ width: "100%" }}>
                    <button
                      aria-label={isRecording ? "Stop recording" : "Record your theory"}
                      className={`record-button ${isRecording ? "recording" : ""}`}
                      onClick={(event) => {
                        event.preventDefault();
                        void toggleRecording();
                      }}
                      type="button"
                    >
                      <span />
                    </button>
                    <p className="muted" style={{ fontSize: 11, margin: "12px 0" }}>
                      {isRecording ? "Recording… tap to stop" : "Tap to record, or type your answer"}
                    </p>
                    <div className="transcript-box">
                      <label className="form-label" htmlFor="theory-answer">Your theory</label>
                      <textarea
                        id="theory-answer"
                        onChange={(event) => setTheory(event.target.value)}
                        placeholder="What do you think is happening?"
                        value={theory}
                      />
                    </div>
                    <div className="action-row" style={{ justifyContent: "center" }}>
                      <button className="button-secondary" onClick={() => navigate("home")} type="button">Not now</button>
                      <button className="button-primary" disabled={isBusy} type="submit">
                        {isBusy ? "Connecting…" : "Send my theory"}
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <div className="call-card" style={{ padding: 20, width: "100%" }}>
                  <p className="muted" style={{ fontSize: 11 }}>THE CHARACTER REPLIES</p>
                  <p className="call-question">{reply}</p>
                  <div className="action-row" style={{ justifyContent: "center" }}>
                    <button className="button-secondary" onClick={() => void speakText(reply)} type="button">▶ Listen</button>
                    <button className="button-primary" onClick={() => void shareAndUnlock()} type="button">
                      ↗ {unlockedScene < story.scenes.length ? "Share & unlock" : "Share theory"}
                    </button>
                  </div>
                  <p className="muted" style={{ fontSize: 11, marginBottom: 0 }}>Your story unlocks after the share sheet completes.</p>
                </div>
              )}
            </section>
          </main>
        )}

        {view === "theories" && (
          <main className="content">
            <div className="view-header">
              <span className="eyebrow">YOUR STORY JOURNAL</span>
              <h1 className="section-title">My Theories</h1>
              <p className="subheading">Every hunch, saved by scene.</p>
            </div>
            {theories.length ? theories.map((item) => (
              <article className="theory-card" key={item.id}>
                <div className="card-heading">
                  <span className="pill">{story.title} · SCENE {item.scene}</span>
                  <time className="muted" dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </time>
                </div>
                <blockquote>{item.theory}</blockquote>
                <p className="theory-reply">{item.reply}</p>
                <div className="theory-footer"><span>{story.author}</span><span>Saved to your journal</span></div>
              </article>
            )) : (
              <div className="empty-state">
                <p>Your theories will find a home here.</p>
                <button className="button-primary" onClick={() => navigate("call")} type="button">Answer the Call</button>
              </div>
            )}
          </main>
        )}

        {view === "settings" && (
          <main className="content">
            <div className="view-header">
              <span className="eyebrow">MAKE IT YOURS</span>
              <h1 className="section-title">Settings</h1>
              <p className="subheading">A story should meet you where you are.</p>
            </div>
            <section className="panel settings-panel">
              <div className="setting-row">
                <div className="setting-label">
                  <strong>Preferred language</strong>
                  <span>Used for story translation and character audio.</span>
                </div>
                <select
                  aria-label="Preferred language"
                  className="field-select settings-control"
                  onChange={(event) => setLanguage(event.target.value as Language)}
                  value={preferences.language}
                >
                  {Object.entries(LANGUAGE_NAMES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                </select>
              </div>
              <div className="setting-row">
                <div className="setting-label">
                  <strong>Preferred call time</strong>
                  <span>Only opens an in-app call while you’re using ReelToRead. No push or phone calls.</span>
                </div>
                <input
                  aria-label="Preferred call time"
                  className="field-input settings-control"
                  onChange={(event) => setPreferences((current) => ({ ...current, callTime: event.target.value }))}
                  type="time"
                  value={preferences.callTime}
                />
              </div>
              <button className="button-primary" onClick={() => void saveSettings()} type="button">Save preferences</button>
            </section>
            <section className="panel settings-panel">
              <div className="setting-label">
                <strong>Account</strong>
                <span>{user.isDemo ? "Demo guest · progress saved on this device." : user.isAnonymous ? "Guest account · link an account to keep your progress." : "Your account is linked."}</span>
              </div>
              {(user.isAnonymous || user.isDemo) && isSupabaseConfigured() && (
                <div className="action-row" style={{ marginTop: 15 }}>
                  <button className="button-secondary" onClick={() => void continueWithGoogle()} type="button">Link Google</button>
                  <button className="button-secondary" onClick={() => navigate("signin")} type="button">Link email</button>
                </div>
              )}
              {user.isDemo && !isSupabaseConfigured() && (
                <p className="muted" style={{ fontSize: 11 }}>
                  Configure Supabase to link this demo session to a permanent account.
                </p>
              )}
              <div className="subtle-separator" />
              <button className="button-danger" onClick={() => void signOut()} type="button">Sign out</button>
            </section>
          </main>
        )}
      </div>
    </div>
  );
}
