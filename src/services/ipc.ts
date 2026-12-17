import { invoke } from "@tauri-apps/api/core";
import type { AppError, DownloadProgress, HistoryEntry, KeyProvider, Settings, SystemInfo, WhisperModelStatus } from "../types";
import { activeTranslateModel } from "./settings";
import { listen } from "@tauri-apps/api/event";

export function toAppError(e: unknown): AppError {
  if (e && typeof e === "object" && "kind" in e && "message" in e) return e as AppError;
  return { kind: "internal", message: typeof e === "string" ? e : "Something went wrong." };
}

export const ipc = {
  hasApiKey: (provider: KeyProvider) => invoke<boolean>("has_api_key", { provider }),
  setApiKey: (provider: KeyProvider, key: string) => invoke<void>("set_api_key", { provider, key }),
  deleteApiKey: (provider: KeyProvider) => invoke<void>("delete_api_key", { provider }),
  testConnection: (provider: KeyProvider) => invoke<string[]>("test_connection", { provider }),

  /** again: the user pressed Regenerate and wants different wording. */
  translate: (text: string, s: Settings, again = false) =>
    invoke<string>("translate_text", {
      req: { text, sourceLang: s.sourceLang, targetLang: s.targetLang, tone: s.tone, provider: s.translateProvider, model: activeTranslateModel(s), again },
    }),
  /** Loads local models in the background so the first request after speaking is not slowed by loading. */
  warmUp: (sttModel: string, ollamaModel: string) => void invoke("warm_up", { sttModel, ollamaModel }).catch(() => {}),

  systemInfo: () => invoke<SystemInfo>("system_info"),
  ollamaStatus: () => invoke<{ running: boolean; version: string | null }>("ollama_status"),
  ollamaInstalled: () => invoke<{ name: string; size: number }[]>("ollama_installed"),
  ollamaPull: (name: string) => invoke<void>("ollama_pull", { name }),
  ollamaDelete: (name: string) => invoke<void>("ollama_delete", { name }),
  whisperModels: () => invoke<WhisperModelStatus[]>("whisper_models"),
  whisperDownload: (id: string) => invoke<void>("whisper_download", { id }),
  whisperDelete: (id: string) => invoke<void>("whisper_delete", { id }),
  cancelDownload: (id: string) => invoke<void>("cancel_download", { id }),
  onDownloadProgress: (f: (p: DownloadProgress) => void) => listen<DownloadProgress>("download-progress", (e) => f(e.payload)),
  openUrl: (url: string) => invoke<void>("open_url", { url }),

  historyAdd: (e: Omit<HistoryEntry, "id" | "createdAt">) => invoke<number>("history_add", { entry: e }),
  historyList: (query = "") => invoke<HistoryEntry[]>("history_list", { query }),
  historyDelete: (id: number) => invoke<void>("history_delete", { id }),
  historyClear: () => invoke<void>("history_clear"),

  insert: (text: string) => invoke<"inserted" | "copied">("insert_text", { text }),
  accessibilityStatus: (prompt = false) => invoke<boolean>("accessibility_status", { prompt }),
  openPermissionSettings: (kind: "accessibility" | "microphone") => invoke<void>("open_permission_settings", { kind }),
  setShortcut: (kind: "assistant" | "translator", accelerator: string) =>
    invoke<void>("set_shortcut", { kind, accelerator }),
  resizeAssistant: (width: number, height: number) => invoke<void>("resize_assistant", { width, height }),
  showMainWindow: () => invoke<void>("show_main_window"),
};
