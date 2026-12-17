import { invoke } from "@tauri-apps/api/core";
import type { Settings } from "../types";
import { pcmToWav, splitAudio } from "../utils/chunk";
import { toAppError } from "./ipc";
import { mergeModel } from "./settings";

export type Transcriber = ReturnType<typeof transcriber>;

/**
 * Turns one recording into text. Local models get its pieces while the user still speaks, so little is left to
 * do at the end; for a cloud provider call only finish(), so a cancelled recording was never sent.
 * Long audio is cut at pauses: local Whisper models lose text past ~30 s in one pass, and cloud APIs cap file
 * size. Pieces that hold no speech are dropped.
 */
export function transcriber(s: Settings) {
  const local = s.sttProvider === "local", texts: string[] = [];
  let queue = Promise.resolve(), total = 0, done = 0, dropped = false;
  let report: (done: number, total: number) => void = () => {};
  let nothing: unknown = { kind: "invalid_input", message: "No speech was detected. Check the microphone in Settings → Voice." };

  const send = async (pcm: Float32Array, i: number) =>
    local
      ? invoke<string>("transcribe_local", new Uint8Array(pcm.slice().buffer), {
          headers: { "x-lang": s.sourceLang, "x-model": s.localSttModel, "x-merge-model": mergeModel(s), "x-piece": String(i) },
        })
      : invoke<string>("transcribe_audio", new Uint8Array(await pcmToWav(pcm, 16000).arrayBuffer()), {
          headers: { "x-mime": "audio/wav", "x-lang": s.sourceLang, "x-model": s.sttModel },
        });

  /** The next part of a recording that goes on. */
  const add = (pcm: Float32Array) => {
    for (const part of splitAudio(pcm, 16000, local ? 28 : 300)) {
      const i = total++;
      queue = queue.then(async () => {
        if (dropped) return;
        report(i, total);
        try {
          texts.push(await send(part, i));
        } catch (e) {
          if (toAppError(e).kind !== "invalid_input") throw e;
          nothing = e; // silence or a too-short tail
        }
        done++;
      });
    }
    queue.catch(() => {}); // finish() passes it on
  };

  return {
    local,
    add,
    /** The last part. Resolves to the text of the whole recording. */
    finish: async (pcm: Float32Array, onProgress: typeof report) => {
      report = onProgress;
      add(pcm);
      if (total) report(Math.min(done, total - 1), total);
      await queue;
      if (!texts.length) throw nothing;
      return texts.join(" ");
    },
    /** Sends nothing more. A piece already running ends unused. */
    drop: () => { dropped = true; },
  };
}
