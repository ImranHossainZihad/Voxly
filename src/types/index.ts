export type Tone = "professional" | "casual" | "formal" | "friendly" | "concise";
export type Theme = "system" | "light" | "dark";
export type InputType = "text" | "voice";
export type TranslateProvider = "openai" | "anthropic" | "ollama";
export type SttProvider = "openai" | "local";
export type KeyProvider = "openai" | "anthropic";

export const TONES: { id: Tone; label: string; hint: string }[] = [
  { id: "professional", label: "Professional", hint: "Work messages and client updates" },
  { id: "casual", label: "Casual", hint: "Everyday chat" },
  { id: "formal", label: "Formal", hint: "Official emails" },
  { id: "friendly", label: "Friendly", hint: "Warm and polite" },
  { id: "concise", label: "Concise", hint: "Short and direct" },
];

export const SOURCE_LANGS = [
  { id: "bn", label: "Bangla" },
  { id: "auto", label: "Auto" },
];
export const TARGET_LANGS = [{ id: "en", label: "English" }];

export interface Settings {
  onboarded: boolean;
  theme: Theme;
  sourceLang: string;
  targetLang: string;
  tone: Tone;
  translateProvider: TranslateProvider;
  sttProvider: SttProvider;
  translateModel: string; // OpenAI translation model
  sttModel: string; // OpenAI speech model
  anthropicModel: string;
  ollamaModel: string;
  localSttModel: string;
  micDeviceId: string;
  maxRecordSec: number;
  listenOnOpen: boolean;
  /** Voice in the assistant: paste the English into the previous app as soon as it is ready. */
  autoInsert: boolean;
  saveHistory: boolean;
  launchAtLogin: boolean;
  shortcutAssistant: string;
  shortcutTranslator: string;
}

export interface HistoryEntry {
  id: number;
  sourceText: string;
  resultText: string;
  inputType: InputType;
  tone: Tone;
  createdAt: number;
}

export interface AppError {
  kind: "no_api_key" | "invalid_input" | "network" | "provider" | "permission" | "internal";
  message: string;
}

export interface SystemInfo {
  os: string;
  arch: string;
  cpu: string;
  cores: number;
  ramGb: number;
  appleSilicon: boolean;
}

/** A downloadable local model, sized against this computer's RAM. */
export interface LocalModel {
  id: string;
  label: string;
  description: string;
  bytes: number;
  minRamGb: number;
  recRamGb: number;
}

export interface WhisperModelStatus extends LocalModel {
  /** Kept on disk; smaller than bytes when the download is converted after it arrives. */
  diskBytes: number;
  downloaded: boolean;
}

export interface DownloadProgress {
  id: string;
  status: string;
  completed: number;
  total: number;
}

export const CLAUDE_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (best quality)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (balanced)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fastest, cheapest)" },
];

/** Ollama translation models, lightest first. Sizes are the default (q4) downloads from ollama.com. */
export const OLLAMA_MODELS: LocalModel[] = [
  { id: "translategemma:4b", label: "TranslateGemma 4B", description: "Google's translation model (55 languages). Fast. Ignores the writing style.", bytes: 3.3e9, minRamGb: 8, recRamGb: 8 },
  { id: "gemma4:e2b-it-qat", label: "Gemma 4 E2B", description: "Writes English in the chosen style and fixes what the speech models misheard.", bytes: 4.3e9, minRamGb: 8, recRamGb: 8 },
  { id: "gemma4:e4b-it-qat", label: "Gemma 4 E4B", description: "Makes fewer mistakes than E2B, but takes 3 to 4 times as long.", bytes: 6.1e9, minRamGb: 8, recRamGb: 16 },
  { id: "translategemma:12b", label: "TranslateGemma 12B", description: "Higher-quality translation for long or tricky text. Ignores the writing style.", bytes: 8.1e9, minRamGb: 16, recRamGb: 24 },
  { id: "gemma4:12b", label: "Gemma 4 12B", description: "Natural, well-toned English. Needs a strong computer.", bytes: 7.7e9, minRamGb: 16, recRamGb: 24 },
  { id: "translategemma:27b", label: "TranslateGemma 27B", description: "Best local translation quality. Workstation class. Ignores the writing style.", bytes: 17e9, minRamGb: 32, recRamGb: 48 },
];
