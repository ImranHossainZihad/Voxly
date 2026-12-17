import { useState } from "react";
import { ArrowRight, Check, Keyboard, Languages, Mic, MousePointerClick } from "lucide-react";
import { Button, Kbd } from "../components/ui";
import { ApiKeyRow } from "./AiSettings";
import { ipc } from "../services/ipc";
import type { Settings } from "../types";
import { prettyAccelerator } from "../utils/format";
import { isMac } from "../utils/platform";

const STEPS = ["welcome", "ai", "mic", "insert", "ready"] as const;

export function Onboarding({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  const [i, setI] = useState(0);
  const [mic, setMic] = useState<"idle" | "ok" | "denied">("idle");
  const [ax, setAx] = useState(false);
  const steps = STEPS.filter((s) => s !== "insert" || isMac); // Windows needs no extra permission to paste
  const step = steps[i];
  const next = () => setI((x) => Math.min(x + 1, steps.length - 1));

  const askMic = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop()); // permission check only; release at once
      setMic("ok");
    } catch {
      setMic("denied");
    }
  };

  return (
    <div className="flex h-full items-center justify-center px-6">
      <div key={step} className="vx-in w-full max-w-lg">
        <div className="mb-8 flex gap-1.5" aria-label={`Step ${i + 1} of ${steps.length}`}>
          {steps.map((s, n) => <span key={s} className={`h-1 flex-1 rounded-full transition-colors duration-200 ${n <= i ? "bg-accent" : "bg-line"}`} />)}
        </div>

        {step === "welcome" && (
          <>
            <h1 className="font-display text-[1.75rem] font-semibold leading-tight">Speak your language.<br />Write anywhere.</h1>
            <p className="mt-3 text-md leading-relaxed text-ink-2">Voxly turns your Bangla, spoken or typed, into natural English you can drop into any app.</p>
            <ol className="mt-8 space-y-4">
              {[
                [Mic, "Speak or type in Bangla", "Mixed Bangla and English is fine."],
                [Languages, "Get natural English", "In the tone you choose: professional, casual, formal and more."],
                [MousePointerClick, "Insert it anywhere", "Gmail, Slack, ChatGPT and most text fields. Or just copy it."],
              ].map(([Icon, t, d], n) => {
                const I = Icon as typeof Mic;
                return (
                  <li key={n} className="flex gap-4">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><I className="size-4" /></span>
                    <div><p className="font-medium">{t as string}</p><p className="text-sm text-ink-2">{d as string}</p></div>
                  </li>
                );
              })}
            </ol>
            <Button variant="primary" className="mt-10" onClick={next}>Set up Voxly <ArrowRight className="size-4" /></Button>
          </>
        )}

        {step === "ai" && (
          <>
            <h1 className="font-display text-[1.75rem] font-semibold leading-tight">Connect the AI</h1>
            <p className="mt-3 leading-relaxed text-ink-2">
              Voxly uses OpenAI to understand your voice and write English. Your text and audio are sent to OpenAI when you translate, and nowhere else.
            </p>
            <div className="mt-6 rounded-[14px] bg-surface"><ApiKeyRow provider="openai" onSaved={next} /></div>
            <p className="mt-4 text-sm text-ink-2">
              Prefer Claude, or free and private models that run on this computer? Choose them later in <b>Settings → AI</b>.
            </p>
            <Button variant="ghost" className="mt-6" onClick={next}>I'll do this later</Button>
          </>
        )}

        {step === "mic" && (
          <>
            <h1 className="font-display text-[1.75rem] font-semibold leading-tight">Allow the microphone</h1>
            <p className="mt-3 leading-relaxed text-ink-2">
              Voxly listens only after you press the shortcut or the mic button, and a red indicator shows while it does. Recordings are never saved.
            </p>
            <div className="mt-6 flex items-center gap-3">
              {mic === "ok" ? (
                <p className="flex items-center gap-2 font-medium text-success"><Check className="size-5" />Microphone ready</p>
              ) : (
                <Button variant="primary" onClick={askMic}><Mic className="size-4" />Allow microphone</Button>
              )}
              {mic === "denied" && <Button onClick={() => ipc.openPermissionSettings("microphone")}>Open system settings</Button>}
            </div>
            {mic === "denied" && <p className="mt-3 text-sm text-danger">Access was blocked. Turn on Voxly in your system's microphone settings, then come back.</p>}
            <Button variant={mic === "ok" ? "primary" : "ghost"} className="mt-8" onClick={next}>{mic === "ok" ? "Continue" : "Skip for now"}</Button>
          </>
        )}

        {step === "insert" && (
          <>
            <h1 className="font-display text-[1.75rem] font-semibold leading-tight">Let Voxly paste for you</h1>
            <p className="mt-3 leading-relaxed text-ink-2">
              To put the English straight into the app you're using, macOS needs you to allow Voxly under <b>Accessibility</b>. Voxly uses it only to press ⌘V for you after you click Insert. It does not read your screen or your typing.
            </p>
            <p className="mt-2 text-sm text-ink-3">Without it, Insert copies the text and you paste it yourself.</p>
            <div className="mt-6 flex items-center gap-3">
              {ax ? (
                <p className="flex items-center gap-2 font-medium text-success"><Check className="size-5" />Allowed</p>
              ) : (
                <>
                  <Button variant="primary" onClick={async () => { await ipc.accessibilityStatus(true); ipc.openPermissionSettings("accessibility"); }}>Open Accessibility settings</Button>
                  <Button onClick={async () => setAx(await ipc.accessibilityStatus())}>I've allowed it</Button>
                </>
              )}
            </div>
            <Button variant={ax ? "primary" : "ghost"} className="mt-8" onClick={next}>{ax ? "Continue" : "Skip for now"}</Button>
          </>
        )}

        {step === "ready" && (
          <>
            <span className="flex size-11 items-center justify-center rounded-full bg-accent-soft text-accent"><Keyboard className="size-5" /></span>
            <h1 className="mt-5 font-display text-[1.75rem] font-semibold leading-tight">You're ready</h1>
            <p className="mt-3 leading-relaxed text-ink-2">
              In any app, press <Kbd>{prettyAccelerator(settings.shortcutAssistant, isMac)}</Kbd> and start speaking. Press it again when you're done, then <Kbd>↵</Kbd> to insert.
            </p>
            <p className="mt-2 text-sm text-ink-3">You can change the shortcut in Settings → Shortcuts.</p>
            <Button variant="primary" className="mt-10" onClick={() => update({ onboarded: true })}>Get started <ArrowRight className="size-4" /></Button>
          </>
        )}
      </div>
    </div>
  );
}
