import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { History as HistoryIcon, Languages, Settings as SettingsIcon } from "lucide-react";
import { ToastProvider, Kbd, Mark } from "./components/ui";
import { applyTheme, useSettings } from "./services/settings";
import { ipc } from "./services/ipc";
import { Dashboard } from "./screens/Dashboard";
import { History } from "./screens/History";
import { Settings } from "./screens/Settings";
import { Onboarding } from "./screens/Onboarding";
import { Assistant } from "./screens/Assistant";
import { prettyAccelerator } from "./utils/format";
import { isMac } from "./utils/platform";

type Route = "translate" | "history" | "settings";
const isAssistant = getCurrentWindow().label === "assistant";

export default function App() {
  const { settings, update } = useSettings();

  useEffect(() => {
    if (!settings) return;
    applyTheme(settings.theme);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => applyTheme(settings.theme);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [settings?.theme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Only the main window registers global shortcuts, once settings are loaded.
  const loaded = !!settings;
  useEffect(() => {
    if (!settings || isAssistant) return;
    ipc.setShortcut("assistant", settings.shortcutAssistant).catch(() => {});
    ipc.setShortcut("translator", settings.shortcutTranslator).catch(() => {});
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings) return null;

  return (
    <ToastProvider>
      {isAssistant ? <Assistant settings={settings} update={update} /> : <MainShell settings={settings} update={update} />}
    </ToastProvider>
  );
}

function MainShell({ settings, update }: { settings: NonNullable<ReturnType<typeof useSettings>["settings"]>; update: ReturnType<typeof useSettings>["update"] }) {
  const [route, setRoute] = useState<Route>("translate");

  if (!settings.onboarded) {
    return (
      <div className="h-full">
        <div data-tauri-drag-region className="h-8" />
        <div className="h-[calc(100%-2rem)]"><Onboarding settings={settings} update={update} /></div>
      </div>
    );
  }

  const nav: { id: Route; label: string; Icon: typeof Languages }[] = [
    { id: "translate", label: "Translate", Icon: Languages },
    { id: "history", label: "History", Icon: HistoryIcon },
    { id: "settings", label: "Settings", Icon: SettingsIcon },
  ];

  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col bg-sidebar">
        <div data-tauri-drag-region className={isMac ? "h-12" : "h-4"} />
        <div data-tauri-drag-region className="flex items-center gap-2.5 px-4 pb-6">
          <Mark className="size-8" />
          <span className="font-display text-lg font-semibold leading-none">Voxly</span>
        </div>
        <nav className="flex flex-col gap-1 px-2.5">
          {nav.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => setRoute(id)}
              aria-current={route === id ? "page" : undefined}
              className={`flex h-9 items-center gap-2.5 rounded-[9px] px-3 text-sm transition-colors duration-150 ${
                route === id ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:bg-surface hover:text-ink"
              }`}
            >
              <Icon className={`size-4 ${route === id ? "text-accent" : ""}`} />{label}
            </button>
          ))}
        </nav>
        <div className="mx-3 mt-auto space-y-2 py-4 text-xs text-ink-2">
          <p className="flex items-center gap-2">
            <span className={`size-1.5 rounded-full ${settings.translateProvider === "ollama" && settings.sttProvider === "local" ? "bg-success" : "bg-work"}`} />
            {settings.translateProvider === "ollama" && settings.sttProvider === "local" ? "Everything on this computer" : "Uses a cloud engine"}
          </p>
          <p className="flex items-center gap-1.5">Speak anywhere <Kbd>{prettyAccelerator(settings.shortcutAssistant, isMac)}</Kbd></p>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-auto">
        <div data-tauri-drag-region className="h-10" />
        {route === "translate" && <Dashboard settings={settings} update={update} goSettings={() => setRoute("settings")} />}
        {route === "history" && <History settings={settings} goSettings={() => setRoute("settings")} />}
        {route === "settings" && <Settings settings={settings} update={update} />}
      </main>
    </div>
  );
}
