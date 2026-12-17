import { useCallback, useEffect, useRef, useState } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ipc, toAppError } from "../services/ipc";
import { mergeModel } from "../services/settings";
import { transcriber, type Transcriber } from "../services/transcriber";
import type { AppError, InputType, Settings } from "../types";
import { micErrorMessage, useRecorder } from "./useRecorder";
import { pausePoint, splitText } from "../utils/chunk";

/** Per-request size; long text goes in pieces so models never truncate it. */
const PIECE_CHARS = 1200;

export type Phase = "idle" | "starting" | "recording" | "transcribing" | "translating" | "done" | "error";

/** The full speak/type → English pipeline shared by the dashboard and the floating assistant. */
export function useVoxly(settings: Settings) {
  const [source, setSource] = useState("");
  const [result, setResult] = useState("");
  // Phases after the mic; starting/recording come from the recorder itself so the two cannot disagree.
  const [work, setWorkState] = useState<Phase>("idle");
  const workRef = useRef<Phase>("idle");
  const setWork = (p: Phase) => { workRef.current = p; setWorkState(p); };
  const [error, setError] = useState<AppError | null>(null);
  /** "3/12" while a long input is processed in pieces, else "". */
  const [progress, setProgress] = useState("");
  const inputType = useRef<InputType>("text");
  const reqId = useRef(0);
  /** The current recording on its way to text. */
  const live = useRef<Transcriber>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const fail = (e: unknown) => {
    setProgress("");
    setError(toAppError(e));
    setWork("error");
  };

  const translate = useCallback(async (text?: string, type: InputType = "text", again = false) => {
    const s = settingsRef.current;
    const input = (text ?? source).trim();
    if (!input) return fail({ kind: "invalid_input", message: "Type or say something first." });
    const id = ++reqId.current;
    inputType.current = type;
    setError(null);
    setWork("translating");
    try {
      const pieces = splitText(input, PIECE_CHARS);
      const outs: string[] = [];
      for (const [i, piece] of pieces.entries()) {
        if (id !== reqId.current) return; // a newer request replaced this one
        setProgress(pieces.length > 1 ? `${i + 1}/${pieces.length}` : "");
        outs.push(await ipc.translate(piece, s, again));
      }
      const out = outs.join("\n\n");
      if (id !== reqId.current) return;
      setProgress("");
      setResult(out);
      setWork("done");
      if (s.saveHistory) {
        ipc.historyAdd({ sourceText: input, resultText: out, inputType: type, tone: s.tone }).catch(() => {});
      }
    } catch (e) {
      if (id === reqId.current) fail(e);
    }
  }, [source]);

  const stopAndProcess = async () => {
    if (rec.state !== "on") return;
    const id = ++reqId.current;
    setWork("transcribing"); // shown from the moment the user stops, through the last 300 ms of listening
    const pcm = await rec.stop();
    if (id !== reqId.current) return;
    if (!pcm) return setWork("idle"); // cancelled while stopping
    if (pcm.length < 16000 / 2) {
      return fail({ kind: "invalid_input", message: "That was too short. Hold on a moment longer and try again." });
    }
    try {
      const text = await live.current!.finish(pcm, (done, total) => {
        if (id === reqId.current) setProgress(total > 1 ? `${done + 1}/${total}` : "");
      });
      if (id !== reqId.current) return;
      setSource(text);
      await translate(text, "voice");
    } catch (e) {
      if (id === reqId.current) fail(e);
    }
  };
  const stopRef = useRef(stopAndProcess);
  stopRef.current = stopAndProcess;

  const recorder = useRecorder({
    maxSec: settings.maxRecordSec,
    onAudio: () => {
      if (live.current?.local && rec.waiting > 28 * 16000) live.current.add(rec.take(pausePoint));
    },
    onEnded: () => void stopRef.current(), // time limit, or the mic went away: keep what was said
  });
  const { rec } = recorder;

  const startListening = useCallback(async () => {
    const s = settingsRef.current;
    setError(null);
    setWork("idle");
    live.current = transcriber(s); // before the wait: a cancelled start that answers late must not replace a newer one
    const err = await rec.start(s.micDeviceId || undefined);
    if (err) return fail({ kind: "permission", message: micErrorMessage(err), mic: err });
    // After the mic is on: loading over 2 GB of models first would delay it and cost the first words.
    if (rec.state === "on" && (s.sttProvider === "local" || s.translateProvider === "ollama")) {
      ipc.warmUp(
        s.sttProvider === "local" ? s.localSttModel : "",
        s.translateProvider === "ollama" ? s.ollamaModel : s.sttProvider === "local" && s.localSttModel === "bangla-english-duo" ? mergeModel(s) : "",
      );
    }
  }, [rec]);

  /** Releases the mic and forgets what it heard. Work after a stop (transcribing, translating) goes on. */
  const cancelListening = useCallback(() => {
    if (rec.state !== "off") live.current?.drop();
    rec.cancel();
  }, [rec]);

  /** Reads the recorder and phase as they are now, not as of the last render. */
  const toggleVoice = useCallback(() => {
    if (rec.state === "on") return stopRef.current();
    if (rec.state !== "off" || workRef.current === "transcribing" || workRef.current === "translating") return;
    return startListening();
  }, [rec, startListening]);

  // Never keep the mic open in a hidden window (Rust says so just before it hides this one) or after leaving the page.
  useEffect(() => {
    const u = getCurrentWindow().listen("window:hidden", cancelListening);
    return () => { u.then((f) => f()); cancelListening(); };
  }, [cancelListening]);

  const copy = useCallback(async () => {
    if (result.trim()) await writeText(result);
  }, [result]);

  const insert = useCallback(async () => {
    if (!result.trim()) return null;
    try {
      return await ipc.insert(result);
    } catch (e) {
      fail(e);
      return null;
    }
  }, [result]);

  /** Drops everything in progress: the mic, and any transcription or translation still to come. */
  const abort = useCallback(() => {
    reqId.current++;
    live.current?.drop();
    rec.cancel();
    setProgress("");
    setWork("idle");
  }, [rec]);

  const reset = useCallback(() => {
    abort();
    setSource("");
    setResult("");
    setError(null);
  }, [abort]);

  const phase: Phase = recorder.state === "starting" ? "starting" : recorder.state === "on" ? "recording" : recorder.state === "stopping" ? "transcribing" : work;

  return {
    source, setSource, result, setResult, phase, error, recorder, progress,
    inputType: inputType.current,
    busy: phase === "transcribing" || phase === "translating",
    translate, regenerate: () => translate(source, inputType.current, !!result), // after a failed first try there is nothing to reword
    toggleVoice, cancelListening, abort, copy, insert, reset,
  };
}
