import { useEffect, useState } from "react";
import { disable as autostartOff, enable as autostartOn, isEnabled as autostartIs } from "@tauri-apps/plugin-autostart";
import { CheckCircle2 } from "lucide-react";
import { Button, Select, Toggle, useToast } from "../components/ui";
import { Group, Row } from "../components/SettingsLayout";
import { AiSettings } from "./AiSettings";
import { ShortcutInput } from "../components/ShortcutInput";
import { ipc, toAppError } from "../services/ipc";
import { SOURCE_LANGS, TARGET_LANGS, TONES, type Settings as S } from "../types";
import { isMac } from "../utils/platform";

export function Settings({ settings: s, update }: { settings: S; update: (p: Partial<S>) => void }) {
  const toast = useToast();
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [axOk, setAxOk] = useState<boolean | null>(null);
  const [shortcutErr, setShortcutErr] = useState<Record<string, string>>({});

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices().then((d) => setMics(d.filter((x) => x.kind === "audioinput"))).catch(() => {});
    ipc.accessibilityStatus().then(setAxOk);
    autostartIs().then((on) => on !== s.launchAtLogin && update({ launchAtLogin: on })).catch(() => {});
    const f = () => ipc.accessibilityStatus().then(setAxOk);
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setShortcut = async (kind: "assistant" | "translator", acc: string) => {
    const field = kind === "assistant" ? "shortcutAssistant" : "shortcutTranslator";
    try {
      await ipc.setShortcut(kind, acc);
      setShortcutErr((x) => ({ ...x, [kind]: "" }));
      update({ [field]: acc });
    } catch (e) {
      setShortcutErr((x) => ({ ...x, [kind]: toAppError(e).message }));
      ipc.setShortcut(kind, s[field]).catch(() => {}); // keep the old one working
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-8 pb-12">
      <header>
        <h1 className="font-display text-[1.75rem] font-semibold leading-tight">Settings</h1>
      </header>

      <AiSettings settings={s} update={update} />

      <Group id="language" title="Language">
        <Row title="I speak"><Select label="Source language" value={s.sourceLang} options={SOURCE_LANGS} onChange={(v) => update({ sourceLang: v })} /></Row>
        <Row title="Write in"><Select label="Target language" value={s.targetLang} options={TARGET_LANGS} onChange={(v) => update({ targetLang: v })} /></Row>
        <Row title="Default writing style"><Select label="Default writing style" value={s.tone} options={TONES} onChange={(tone) => update({ tone })} /></Row>
      </Group>

      <Group id="voice" title="Voice">
        <Row title="Microphone">
          <Select
            label="Microphone"
            className="max-w-64"
            value={s.micDeviceId}
            options={[{ id: "", label: "System default" }, ...mics.filter((m) => m.deviceId && m.deviceId !== "default").map((m, i) => ({ id: m.deviceId, label: m.label || `Microphone ${i + 1}` }))]}
            onChange={(micDeviceId) => update({ micDeviceId })}
          />
        </Row>
        <Row title="Maximum recording length" desc="Recording stops on its own after this.">
          <Select
            label="Maximum recording length"
            value={String(s.maxRecordSec)}
            options={[30, 60, 120, 300, 600, 1800, 3600].map((n) => ({ id: String(n), label: n < 60 ? `${n} seconds` : n === 3600 ? "1 hour" : `${n / 60} minute${n > 60 ? "s" : ""}` }))}
            onChange={(v) => update({ maxRecordSec: Number(v) })}
          />
        </Row>
        <Row title="Start listening when the assistant opens" desc="Pressing the shortcut starts the mic right away. Turn off to type first.">
          <Toggle label="Start listening when the assistant opens" checked={s.listenOnOpen} onChange={(listenOnOpen) => update({ listenOnOpen })} />
        </Row>
        <Row title="Insert automatically" desc="After you speak, the English goes straight into the app you were using (WhatsApp, Messenger, a browser…). Turn off to review it first.">
          <Toggle label="Insert automatically" checked={s.autoInsert} onChange={(autoInsert) => update({ autoInsert })} />
        </Row>
      </Group>

      <Group id="shortcuts" title="Shortcuts">
        <Row title="Open assistant" desc={shortcutErr.assistant ? <span className="text-danger">{shortcutErr.assistant}</span> : "Works in any app. Press it again to finish speaking."}>
          <ShortcutInput label="Open assistant" value={s.shortcutAssistant} onChange={(a) => setShortcut("assistant", a)} />
        </Row>
        <Row title="Open translator window" desc={shortcutErr.translator ? <span className="text-danger">{shortcutErr.translator}</span> : "Brings up this window."}>
          <ShortcutInput label="Open translator window" value={s.shortcutTranslator} onChange={(a) => setShortcut("translator", a)} />
        </Row>
        <Row title="In the assistant" desc="Enter inserts the English · Esc closes" >{null}</Row>
        {isMac && (
          <Row
            title="Insert into other apps"
            desc={axOk ? "Accessibility is allowed. Voxly can paste into the app you were using." : "Needs Accessibility permission to paste for you. Without it, Voxly copies the text instead."}
          >
            {axOk ? <CheckCircle2 className="size-5 text-success" /> : (
              <Button size="sm" onClick={() => { ipc.accessibilityStatus(true); ipc.openPermissionSettings("accessibility"); }}>Allow</Button>
            )}
          </Row>
        )}
      </Group>

      <Group id="general" title="General">
        <Row title="Theme">
          <Select label="Theme" value={s.theme} options={[{ id: "system", label: "System" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }]} onChange={(theme) => update({ theme })} />
        </Row>
        <Row title="Launch at login" desc={`Voxly starts quietly in the ${isMac ? "menu bar" : "system tray"} so the shortcut is always ready.`}>
          <Toggle
            label="Launch at login"
            checked={s.launchAtLogin}
            onChange={async (on) => {
              try { await (on ? autostartOn() : autostartOff()); update({ launchAtLogin: on }); }
              catch { toast("Couldn't change the login item.", "error"); }
            }}
          />
        </Row>
        <Row title="Closing the window" desc={`Voxly keeps running in the ${isMac ? "menu bar" : "system tray"}. Quit from there.`}>{null}</Row>
      </Group>

      <Group id="privacy" title="Privacy">
        <Row title="Save translation history" desc="Kept only on this computer. Never uploaded.">
          <Toggle label="Save translation history" checked={s.saveHistory} onChange={(saveHistory) => update({ saveHistory })} />
        </Row>
        <Row title="Clear history" desc="Deletes every saved translation on this computer.">
          <Button size="sm" variant="danger" onClick={async () => { await ipc.historyClear(); toast("History cleared"); }}>Clear</Button>
        </Row>
        <div className="space-y-1.5 px-5 py-4 text-sm leading-relaxed text-ink-2">
          <p className="font-medium text-ink">What leaves your computer</p>
          <p>
            {s.translateProvider === "ollama" && s.sttProvider === "local"
              ? "Nothing. Your voice and text are processed by local models on this computer."
              : `${[s.sttProvider === "openai" ? "Your recorded audio goes to OpenAI" : null, s.translateProvider === "openai" ? "your text goes to OpenAI" : s.translateProvider === "anthropic" ? "your text goes to Anthropic (Claude)" : null].filter(Boolean).join("; ")} to be processed. Anything set to "On this computer" stays here.`}
          </p>
          <p>Audio is kept in memory only while it is processed and is never saved. The microphone is on only while the red indicator shows.</p>
          <p>Voxly asks OpenAI not to store responses (<code className="font-mono text-xs">store: false</code>). Each provider's own data retention policy still applies.</p>
        </div>
      </Group>
    </div>
  );
}
