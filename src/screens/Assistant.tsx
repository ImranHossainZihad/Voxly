import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { hide as hideApp } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { Copy, CornerDownLeft, Keyboard, Maximize2, Mic, Minimize2, Pencil, RotateCcw, Square, X } from "lucide-react";
import { Button, IconButton, Kbd, Mark, Spinner, useToast } from "../components/ui";
import { ErrorNote, MicButton, StitchLine, ToneChips, fmtTime, stitchFor } from "../components/voice";
import { useVoxly } from "../hooks/useVoxly";
import { ipc } from "../services/ipc";
import { modKey } from "../services/settings";
import type { Settings } from "../types";
import { prettyAccelerator } from "../utils/format";
import { isMac } from "../utils/platform";

const SIZES = { bar: [248, 56], compact: [480, 340], expanded: [620, 500] } as const;

/** The floating assistant: shortcut → speak/type → English → Insert. A small bar while speaking; it grows only to type, review or explain an error. */
export function Assistant({ settings, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  const vx = useVoxly(settings);
  const toast = useToast();
  const win = useMemo(getCurrentWindow, []); // stable, so listeners are not re-subscribed every render
  const [typing, setTyping] = useState(false);
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { elapsed, level } = vx.recorder;
  const recording = vx.phase === "recording", starting = vx.phase === "starting";
  const vxRef = useRef(vx);
  vxRef.current = vx;
  const bar = !typing && !editing && !vx.error && !(vx.result && !(vx.inputType === "voice" && settings.autoInsert));
  const barRef = useRef(bar);
  barRef.current = bar;

  const clear = useCallback(() => {
    vxRef.current.reset();
    setTyping(false);
    setEditing(false);
    setCopied(false);
  }, []);

  // Esc or X: the user is done here, so nothing said or typed may still be pasted later. Back to the bar now,
  // so the next opening does not flash the large window.
  const hide = useCallback(() => {
    clear();
    win.hide();
  }, [clear, win]);

  const type = () => {
    vx.abort();
    setTyping(true);
    setTimeout(() => inputRef.current?.focus(), 30);
  };

  // Opened by the global shortcut: start fresh.
  useEffect(() => {
    const subs = [
      listen("assistant:open", () => {
        clear();
        if (settings.listenOnOpen) vxRef.current.toggleVoice();
        else { setTyping(true); setTimeout(() => inputRef.current?.focus(), 30); }
      }),
      // Clicked elsewhere, for example into the text field the English should go to: keep listening and working.
      listen("assistant:blur", () => {
        const v = vxRef.current;
        if (v.recorder.rec.state === "off") { if (!v.busy) hide(); }
        // Hidden with ⌘H instead: never keep the mic open where the user can't see it.
        else setTimeout(async () => { if (!(await win.isVisible())) vxRef.current.cancelListening(); }, 300);
      }),
      // Shortcut pressed again while open: finish the recording (ignored while the mic starts), or close and let running work finish.
      listen("assistant:toggle", () => {
        const v = vxRef.current;
        if (v.recorder.rec.state !== "off") v.toggleVoice();
        else if (v.busy) win.hide();
        else hide();
      }),
    ];
    return () => subs.forEach((p) => p.then((u) => u()));
  }, [settings.listenOnOpen, clear, hide, win]);

  const size = bar ? "bar" : expanded ? "expanded" : "compact";
  useEffect(() => { const [w, h] = SIZES[size]; ipc.resizeAssistant(w, h); }, [size]);

  const onInsert = useCallback(async () => {
    const r = await vxRef.current.insert();
    if (r !== "copied") return;
    if (barRef.current) setCopied(true);
    else toast(`Copied. Press ${modKey}V to paste.`);
    // Then out of the way, with the cursor back in the user's app ("copied" only happens on macOS).
    setTimeout(async () => {
      if (vxRef.current.phase !== "done") return; // speaking again already
      await win.hide();
      await hideApp();
    }, 1500);
  }, [toast, win]);

  // Speak → English → straight into the app the user was in. Typed text is still reviewed first.
  useEffect(() => {
    if (vx.phase === "done" && vx.inputType === "voice" && settings.autoInsert && !editing) onInsert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vx.phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); hide(); return; }
      const inText = (e.target as HTMLElement)?.tagName === "TEXTAREA";
      // Enter finishes speaking: stop the mic and translate.
      if (e.key === "Enter" && !e.shiftKey && !e.repeat && vxRef.current.recorder.rec.state === "on") {
        e.preventDefault();
        vxRef.current.toggleVoice();
        return;
      }
      if (e.key === "Enter" && !e.shiftKey && vxRef.current.result && vxRef.current.phase === "done" && (!inText || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onInsert();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hide, onInsert]);

  const status =
    starting ? "Starting"
    : recording ? "Listening"
    : vx.phase === "transcribing" ? "Transcribing"
    : vx.phase === "translating" ? "Writing English"
    : vx.phase === "done" ? "Ready"
    : "Voxly";

  const hasResult = !!vx.result && vx.phase !== "translating";

  if (bar) {
    const finish = `Finish (${settings.shortcutAssistant ? `${prettyAccelerator(settings.shortcutAssistant, isMac)} or ` : ""}Enter)`;
    return (
      <div className="h-full w-full p-2">
        <div data-tauri-drag-region className="flex h-full items-center gap-1 rounded-full border border-line/50 bg-bg pl-1.5 pr-1 shadow-md">
          {recording || (!vx.busy && vx.phase !== "done") ? (
            <>
              <button
                aria-label={recording ? finish : "Start recording"}
                title={recording ? finish : starting ? "Starting the mic" : "Speak"}
                disabled={starting}
                onClick={vx.toggleVoice}
                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full transition-colors active:scale-95 disabled:opacity-40 ${recording ? "bg-live text-white" : "bg-accent text-on-accent hover:bg-accent-hover"}`}
              >
                {recording ? <Square className="size-3 fill-current" /> : <Mic className="size-3.5" />}
              </button>
              <StitchLine mode={stitchFor(vx.phase)} level={level} className="pointer-events-none mx-1 min-w-0 flex-1" />
              {recording && <span className="tabular pointer-events-none text-xs text-ink-2">{fmtTime(elapsed)}</span>}
              <IconButton label="Type instead" className="size-7! rounded-full!" onClick={type}><Keyboard className="size-3.5" /></IconButton>
            </>
          ) : (
            <>
              <span className="pointer-events-none shrink-0 pl-2 text-xs font-medium text-ink">{copied ? `Copied. Press ${modKey}V to paste.` : `${status} ${vx.progress}`}</span>
              {!copied && <StitchLine mode={stitchFor(vx.phase)} className="pointer-events-none mx-1 min-w-0 flex-1" />}
              {copied && <span className="pointer-events-none flex-1" />}
            </>
          )}
          <IconButton label="Cancel (Esc)" className="size-7! rounded-full!" onClick={hide}><X className="size-3.5" /></IconButton>
          <span role="status" className="sr-only">{copied ? "Copied" : status}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full p-2">
      <div className="vx-in flex min-h-0 w-full flex-col overflow-hidden rounded-[16px] border border-line/50 bg-bg shadow-lg">
        {/* Title bar: drag anywhere on it */}
        <div data-tauri-drag-region className="flex h-10 shrink-0 items-center gap-2 pl-3 pr-1.5">
          <Mark className="size-5" />
          <span data-tauri-drag-region className={`text-sm font-medium ${vx.busy ? "text-work" : vx.phase === "done" ? "text-success" : "text-ink"}`}>{status}</span>
          <div data-tauri-drag-region className="flex-1" />
          <IconButton label={expanded ? "Compact" : "Expand"} onClick={() => setExpanded((x) => !x)}>
            {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </IconButton>
          <IconButton label="Close (Esc)" onClick={hide}><X className="size-4" /></IconButton>
        </div>

        <StitchLine mode={stitchFor(vx.phase)} level={level} className="shrink-0 px-3" />
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 py-3">
          {/* Result */}
          {hasResult ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
              {vx.source && <p className="line-clamp-2 text-sm text-ink-3" lang="bn" data-selectable>{vx.source}</p>}
              {editing ? (
                <textarea
                  autoFocus
                  value={vx.result}
                  onChange={(e) => vx.setResult(e.target.value)}
                  aria-label="Edit English result"
                  className="min-h-0 flex-1 resize-none rounded-[10px] bg-surface px-3 py-2 text-md leading-relaxed outline-none transition-colors focus:bg-surface-2"
                />
              ) : (
                <p data-selectable className="min-h-0 flex-1 overflow-auto text-md leading-relaxed text-ink">{vx.result}</p>
              )}
            </div>
          ) : vx.busy ? (
            <div className="flex flex-1 flex-col justify-center gap-3">
              {vx.source && <p className="line-clamp-3 text-sm text-ink-2" lang="bn">{vx.source}</p>}
              <div className="flex items-center gap-2 text-sm text-ink-2"><Spinner className="size-3.5" />{vx.phase === "transcribing" ? "Turning your voice into text…" : "Writing natural English…"} {vx.progress}</div>
            </div>
          ) : typing ? (
            <textarea
              ref={inputRef}
              value={vx.source}
              onChange={(e) => vx.setSource(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); vx.translate(); } }}
              lang="bn"
              placeholder="বাংলায় লিখুন… Enter to translate"
              className="min-h-0 flex-1 resize-none bg-transparent text-md leading-relaxed outline-none placeholder:text-ink-3"
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3">
              <MicButton recording={false} level={level} onClick={vx.toggleVoice} />
              <p className="text-sm text-ink-2">Tap the mic and speak in Bangla</p>
            </div>
          )}

          {vx.error && <ErrorNote error={vx.error} onRetry={vx.regenerate} onOpenSettings={() => ipc.showMainWindow()} />}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center gap-1.5 px-2.5 py-2">
          {hasResult ? (
            <>
              <IconButton label="Copy" onClick={async () => { await vx.copy(); toast("Copied"); }}><Copy className="size-4" /></IconButton>
              <IconButton label={editing ? "Done editing" : "Edit"} onClick={() => setEditing((x) => !x)}><Pencil className="size-4" /></IconButton>
              <IconButton label="Regenerate" onClick={() => { setEditing(false); vx.regenerate(); }}><RotateCcw className="size-4" /></IconButton>
              <IconButton label="Start over" onClick={() => { vx.reset(); setEditing(false); }}><X className="size-4" /></IconButton>
              <div className="flex-1" />
              <Button variant="primary" size="sm" onClick={onInsert}><CornerDownLeft className="size-3.5" />Insert <Kbd>↵</Kbd></Button>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1 overflow-x-auto no-scrollbar">
                <ToneChips compact value={settings.tone} onChange={(tone) => update({ tone })} />
              </div>
              {!vx.busy && (
                typing ? (
                  <>
                    <IconButton label="Speak instead" onClick={() => { setTyping(false); vx.toggleVoice(); }}><Mic className="size-4" /></IconButton>
                    <Button size="sm" variant="primary" disabled={!vx.source.trim()} onClick={() => vx.translate()}>Translate</Button>
                  </>
                ) : (
                  <IconButton label="Type instead" onClick={type}><Keyboard className="size-4" /></IconButton>
                )
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
