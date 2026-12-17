import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { TONES, type Tone, type AppError } from "../types";
import { Button } from "./ui";
import { ipc } from "../services/ipc";
import { useLevel, type Level } from "../hooks/useRecorder";

/** The mic. Idle it is the turmeric primary action; recording it turns madder with a soft halo that swells with the voice. */
export function MicButton({ recording, level, disabled, onClick, size = "lg", quiet }: {
  recording: boolean; level: Level; disabled?: boolean; onClick: () => void; size?: "md" | "lg";
  /** Outline style, when another button (Insert) is the primary action. */
  quiet?: boolean;
}) {
  const dim = size === "lg" ? "size-16" : "size-12";
  const lv = useLevel(level);
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={recording ? "Stop recording and translate" : "Start recording"}
      aria-pressed={recording}
      className={`relative isolate inline-flex ${dim} shrink-0 items-center justify-center rounded-full transition-[background,transform,box-shadow] duration-200 ease-out active:scale-95 disabled:opacity-40 ${
        recording ? "bg-live text-white" : quiet ? "bg-surface-2 text-ink-2 hover:bg-line hover:text-ink" : "bg-accent text-on-accent shadow-md hover:bg-accent-hover"
      }`}
    >
      {recording && (
        <span
          aria-hidden
          className="absolute -inset-1.5 -z-10 rounded-full bg-live/25 transition-transform duration-100"
          style={{ transform: `scale(${1 + lv * 0.18})` }}
        />
      )}
      <span className="relative">
        {recording ? <Square className="size-5 fill-current" /> : <Mic className={size === "lg" ? "size-6" : "size-5"} />}
      </span>
    </button>
  );
}

export type StitchMode = "idle" | "live" | "work" | "done" | "error";
export const stitchFor = (phase: string): StitchMode =>
  phase === "recording" ? "live" : phase === "starting" || phase === "transcribing" || phase === "translating" ? "work" : phase === "done" ? "done" : phase === "error" ? "error" : "idle";
const PITCH = 16; // one stitch + gap, px

/**
 * The running stitch: Voxly's status line. Live, each new stitch is sewn with the voice level at that
 * moment, so the line is a record of what you said; working, the stitches travel; done, the line closes in leaf.
 */
export function StitchLine({ mode, level, className = "" }: { mode: StitchMode; level?: Level; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (mode !== "live") return;
    setLevels([]);
    const t = setInterval(() => setLevels((l) => [...l.slice(-199), level?.get() ?? 0]), 140);
    return () => clearInterval(t);
  }, [mode, level]);

  const color = { idle: "var(--border)", live: "var(--live)", work: "var(--work)", done: "var(--success)", error: "var(--live)" }[mode];
  const shown = levels.slice(-Math.max(1, Math.floor(width / PITCH)));

  return (
    <div ref={box} aria-hidden className={`h-7 w-full overflow-hidden ${className}`}>
      <svg width="100%" height="28" className="block">
        {mode === "live" ? (
          <>
            <line x1="0" y1="14" x2="100%" y2="14" stroke="var(--border)" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="9 7" />
            {shown.map((lv, i) => {
              const x = i * PITCH;
              const dy = (i % 2 ? -1 : 1) * Math.min(11, lv * 16);
              return <line key={levels.length - shown.length + i} x1={x} y1={14 - dy / 2} x2={x + 9} y2={14 + dy / 2} stroke={color} strokeWidth={2 + lv * 2.5} strokeLinecap="round" />;
            })}
          </>
        ) : (
          <line
            x1="0" y1="14" x2="100%" y2="14" stroke={color} strokeLinecap="round"
            strokeWidth={mode === "idle" ? 1.5 : 2.5} strokeOpacity={mode === "idle" ? 0.45 : 1} strokeDasharray={mode === "idle" ? "9 7" : "10 7"}
            style={{ animation: mode === "work" ? "vx-sew 600ms linear infinite" : mode === "done" ? "vx-close 450ms cubic-bezier(0.22,1,0.36,1) 120ms both" : undefined, transition: "stroke 200ms ease-out" }}
          />
        )}
      </svg>
    </div>
  );
}

export function ToneChips({ value, onChange, compact }: { value: Tone; onChange: (t: Tone) => void; compact?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Writing style" className={`flex gap-1.5 ${compact ? "flex-nowrap" : "flex-wrap"}`}>
      {TONES.map((t) => (
        <button
          key={t.id}
          role="radio"
          aria-checked={value === t.id}
          title={t.hint}
          onClick={() => onChange(t.id)}
          className={`shrink-0 rounded-full px-3 ${compact ? "h-6 text-xs" : "h-8 text-sm"} font-medium transition-colors duration-150 ${
            value === t.id ? "bg-accent-soft text-accent" : "bg-surface-2 text-ink-2 hover:bg-line hover:text-ink"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

/** Inline error with the one action that fixes it. */
export function ErrorNote({ error, onRetry, onOpenSettings }: { error: AppError & { mic?: string }; onRetry?: () => void; onOpenSettings?: () => void }) {
  return (
    <div role="alert" className="vx-in flex items-start gap-3 rounded-[10px] bg-danger-soft px-3 py-2.5 text-sm text-ink">
      <p className="flex-1 leading-relaxed">{error.message}</p>
      {error.kind === "no_api_key" && onOpenSettings && <Button size="sm" onClick={onOpenSettings}>Open settings</Button>}
      {error.mic === "denied" && (
        <Button size="sm" onClick={() => ipc.openPermissionSettings("microphone")}>Allow microphone</Button>
      )}
      {(error.kind === "network" || error.kind === "provider") && onRetry && <Button size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  );
}
