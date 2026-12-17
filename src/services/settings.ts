import { LazyStore } from "@tauri-apps/plugin-store";
import { useEffect, useState, useCallback } from "react";
import type { Settings } from "../types";
import { isMac } from "../utils/platform";

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  theme: "system",
  sourceLang: "bn",
  targetLang: "en",
  tone: "professional",
  translateProvider: "openai",
  sttProvider: "openai",
  translateModel: "gpt-6-luna",
  sttModel: "gpt-transcribe",
  anthropicModel: "claude-opus-5-5",
  ollamaModel: "gemma4:e2b-it-qat",
  localSttModel: "bangla-english-duo",
  micDeviceId: "",
  maxRecordSec: 3600,
  listenOnOpen: true,
  autoInsert: true,
  saveHistory: true,
  launchAtLogin: false,
  // ⌥Space is taken by ChatGPT/Alfred on macOS; Alt+Space opens the window menu on Windows.
  shortcutAssistant: "Alt+Shift+Space",
  shortcutTranslator: "Alt+Shift+T",
};

/** Fills missing keys and drops values of the wrong type (settings files from older versions). */
export function normalizeSettings(raw: unknown): Settings {
  const out = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === "object") {
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      const v = (raw as Record<string, unknown>)[k];
      if (v !== undefined && typeof v === typeof DEFAULT_SETTINGS[k]) (out as Record<string, unknown>)[k] = v;
    }
  }
  out.maxRecordSec = Math.min(3600, Math.max(10, out.maxRecordSec));
  if (!["openai", "anthropic", "ollama"].includes(out.translateProvider)) out.translateProvider = DEFAULT_SETTINGS.translateProvider;
  if (!["openai", "local"].includes(out.sttProvider)) out.sttProvider = DEFAULT_SETTINGS.sttProvider;
  return out;
}

const store = new LazyStore("settings.json");
const KEY = "settings";

export async function loadSettings(): Promise<Settings> {
  return normalizeSettings(await store.get(KEY));
}

/** Shared by both windows; changes in one window reach the other through the store's change event. */
export function useSettings() {
  const [settings, setState] = useState<Settings | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    loadSettings().then(setState);
    store.onKeyChange(KEY, (v) => setState(normalizeSettings(v))).then((u) => (unlisten = u));
    return () => unlisten?.();
  }, []);

  const update = useCallback(async (patch: Partial<Settings>) => {
    const next = { ...(await loadSettings()), ...patch };
    setState(next);
    await store.set(KEY, next);
    await store.save();
  }, []);

  return { settings, update };
}

export function applyTheme(theme: Settings["theme"]) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export const modKey = isMac ? "⌘" : "Ctrl";

/** The Ollama model that settles where the two speech transcripts differ: only Gemma 4 E2B/E4B hear audio. */
export const mergeModel = (s: Settings) => (/^gemma4:e[24]b/.test(s.ollamaModel) ? s.ollamaModel : "gemma4:e2b-it-qat");

/** The model id the chosen writing engine should use. */
export function activeTranslateModel(s: Settings): string {
  return s.translateProvider === "anthropic" ? s.anthropicModel : s.translateProvider === "ollama" ? s.ollamaModel : s.translateModel;
}
