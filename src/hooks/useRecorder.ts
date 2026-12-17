import { useRef, useState, useSyncExternalStore } from "react";
import { Recorder, type MicError, type RecState } from "../services/recorder";

export type { MicError, RecState };

export function micErrorMessage(e: MicError): string {
  return {
    denied: "Microphone access is blocked. Allow Voxly in your system's privacy settings.",
    "no-device": "No microphone found. Connect one or pick another in Settings → Voice.",
    unsupported: "Voice recording isn't supported on this system.",
    failed: "The microphone couldn't start. Try again.",
  }[e];
}

/** The voice level (0-1), read by the components that draw it so the rest of the window does not re-render. */
export type Level = { get: () => number; subscribe: (f: () => void) => () => void };
export const useLevel = (l: Level) => useSyncExternalStore(l.subscribe, l.get);

/**
 * React mirror of the Recorder. onAudio fires for every 100 ms recorded, onEnded on the time limit and when the
 * mic goes away. The owner cancels rec when it unmounts.
 */
export function useRecorder(opts: { maxSec: number; onAudio?: () => void; onEnded?: () => void }) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const [state, setState] = useState<RecState>("off");
  const [elapsed, setElapsed] = useState(0);
  const [{ rec, level }] = useState(() => {
    let v = 0;
    const subs = new Set<() => void>();
    const setLevel = (x: number) => { if (x !== v) { v = x; subs.forEach((f) => f()); } };
    const level: Level = { get: () => v, subscribe: (f) => (subs.add(f), () => void subs.delete(f)) };
    const rec: Recorder = new Recorder({
      onState: (st) => {
        setState(st);
        if (st === "starting") setElapsed(0);
        if (st === "off") setLevel(0);
      },
      onLevel: (l, sec) => {
        setLevel(l);
        setElapsed(Math.floor(sec)); // whole seconds: one re-render a second
        optsRef.current.onAudio?.();
        if (sec >= optsRef.current.maxSec && rec.state === "on") optsRef.current.onEnded?.();
      },
      onEnded: () => optsRef.current.onEnded?.(),
    });
    return { rec, level };
  });

  return { rec, state, elapsed, level };
}
