import { useEffect, useRef } from "react";
import { ArrowRight, Copy, CornerDownLeft, RotateCcw, X } from "lucide-react";
import { Button, IconButton, Kbd, Select, Spinner, useToast } from "../components/ui";
import { ErrorNote, MicButton, StitchLine, ToneChips, fmtTime, stitchFor } from "../components/voice";
import { useVoxly } from "../hooks/useVoxly";
import { SOURCE_LANGS, TARGET_LANGS, type Settings } from "../types";
import { modKey } from "../services/settings";
import { prettyAccelerator } from "../utils/format";
import { isMac } from "../utils/platform";

export function Dashboard({ settings, update, goSettings }: {
  settings: Settings; update: (p: Partial<Settings>) => void; goSettings: () => void;
}) {
  const vx = useVoxly(settings);
  const toast = useToast();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { elapsed, level } = vx.recorder;
  const recording = vx.phase === "recording", starting = vx.phase === "starting";

  useEffect(() => inputRef.current?.focus(), []);

  // Enter finishes speaking: stop the mic and translate.
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey || e.repeat) return;
      e.preventDefault();
      vx.toggleVoice();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recording, vx.toggleVoice]);

  const onCopy = async () => {
    await vx.copy();
    toast("Copied to clipboard");
  };
  const onInsert = async () => {
    const r = await vx.insert();
    if (r === "copied") toast(`Copied. Press ${modKey}V to paste. Allow Accessibility in Settings to insert directly.`);
  };

  const status =
    starting ? "Starting the mic… not listening yet"
    : recording ? `Listening… ${fmtTime(elapsed)}`
    : vx.phase === "transcribing" ? `Transcribing your voice… ${vx.progress}`
    : vx.phase === "translating" ? `Writing your English… ${vx.progress}`
    : null;

  const translating = vx.phase === "translating";

  return (
    <div className="mx-auto flex h-[calc(100%-2.5rem)] max-w-6xl flex-col overflow-hidden px-10 pb-3">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight" lang="bn">বলুন, ইংরেজি হয়ে যাবে</h1>
          <p className="mt-1 text-ink-2">
            Speak or type Bangla, get natural English. In any app, press <Kbd>{prettyAccelerator(settings.shortcutAssistant, isMac)}</Kbd>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select label="Source language" value={settings.sourceLang} options={SOURCE_LANGS} onChange={(v) => update({ sourceLang: v })} />
          <ArrowRight className="size-4 text-ink-3" />
          <Select label="Target language" value={settings.targetLang} options={TARGET_LANGS} onChange={(v) => update({ targetLang: v })} />
        </div>
      </header>

      <StitchLine mode={stitchFor(vx.phase)} level={level} className="mt-4 mb-4" />

      <ToneChips value={settings.tone} onChange={(tone) => update({ tone })} />

      <div className="mt-5 grid min-h-0 flex-1 grid-cols-2 gap-4 lg:gap-5">
        <section className={`flex min-h-0 flex-col rounded-[14px] bg-surface transition-colors duration-200 ${recording ? "bg-live/10" : ""}`}>
          <div className="flex h-11 items-center justify-between px-5">
            <span className="text-sm font-medium text-ink-2">Bangla</span>
            {vx.source && !vx.busy && (
              <IconButton label="Clear" onClick={() => { vx.reset(); inputRef.current?.focus(); }}><X className="size-4" /></IconButton>
            )}
          </div>
          <textarea
            ref={inputRef}
            value={vx.source}
            onChange={(e) => vx.setSource(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); vx.translate(); }
            }}
            lang="bn"
            placeholder="বাংলায় লিখুন, অথবা মাইক চেপে বলুন…"
            className="min-h-0 flex-1 resize-none bg-transparent px-5 pb-4 text-lg leading-[1.7] text-ink outline-none placeholder:text-ink-3"
            maxLength={200000}
          />
        </section>

        <section className={`flex min-h-0 flex-col rounded-[14px] bg-surface transition-colors duration-200 ${vx.phase === "done" ? "bg-success/10" : ""}`}>
          <div className="flex h-11 items-center px-5">
            <span className="text-sm font-medium text-ink-2">English</span>
            <span className="ml-2 text-sm text-ink-3 capitalize">· {settings.tone}</span>
          </div>
          <div className="relative flex min-h-0 flex-1 flex-col">
            {translating && !vx.result && (
              <div className="space-y-3 px-5 pt-1" aria-hidden>
                {[92, 78, 54].map((w) => <div key={w} className="h-4 animate-pulse rounded bg-surface-2" style={{ width: `${w}%` }} />)}
              </div>
            )}
            {vx.result || !translating ? (
              <textarea
                value={vx.result}
                onChange={(e) => vx.setResult(e.target.value)}
                aria-label="English result, editable"
                placeholder="Your English appears here. You can edit it before you use it."
                className={`min-h-0 flex-1 resize-none bg-transparent px-5 pb-4 text-lg leading-relaxed text-ink outline-none placeholder:text-ink-3 transition-opacity duration-200 ${translating ? "opacity-50" : ""}`}
              />
            ) : null}
            {vx.error && <div className="px-5 pb-4"><ErrorNote error={vx.error} onRetry={vx.regenerate} onOpenSettings={goSettings} /></div>}
          </div>
        </section>
      </div>

      <div className="mt-3 flex shrink-0 items-center gap-3 py-2 pl-2 [&>button]:shrink-0">
        <MicButton size="md" recording={recording} level={level} disabled={vx.busy || starting} onClick={vx.toggleVoice} quiet={!!vx.result} />
        <div className="min-w-0 flex-1" aria-live="polite">
          {status ? (
            <p className={`flex items-center gap-2 text-sm font-medium ${recording ? "text-live" : "text-work"}`}>
              {recording ? <><span className="tabular">{status}</span><span className="font-normal text-ink-3">· Press Enter to finish</span></> : <><Spinner className="size-3.5" />{status}</>}
            </p>
          ) : (
            <p className="truncate text-sm text-ink-3">{vx.result ? "Edit if you like, then Insert or Copy." : "Press the mic and speak, or type and press " + modKey + "↵"}</p>
          )}
        </div>
        {recording || starting ? (
          <Button variant="ghost" onClick={vx.cancelListening}>Cancel</Button>
        ) : (
          <>
            {vx.result ? (
              <>
                <Button variant="ghost" disabled={vx.busy} onClick={vx.regenerate} aria-label="Regenerate" title="Regenerate"><RotateCcw className="size-4" /><span className="hidden md:inline">Regenerate</span></Button>
                <Button disabled={vx.busy} onClick={onCopy}><Copy className="size-4" />Copy</Button>
                <Button variant="primary" disabled={vx.busy} onClick={onInsert} title="Paste into the app you were using before Voxly">
                  <CornerDownLeft className="size-4" />Insert
                </Button>
              </>
            ) : (
              <Button variant="primary" disabled={!vx.source.trim() || vx.busy} onClick={() => vx.translate()}>
                Translate <span className="opacity-70">{modKey}↵</span>
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
