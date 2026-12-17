import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Recorder, type RecState } from "./recorder";

class Track {
  stopped = false;
  private ended: (() => void)[] = [];
  stop() { this.stopped = true; }
  addEventListener(_: "ended", f: () => void) { this.ended.push(f); }
  end() { this.ended.forEach((f) => f()); }
}
const deferred = <T,>() => {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
};

let tracks: Track[], calls: MediaStreamConstraints[], mics: ReturnType<typeof deferred<unknown>>[], nodes: Node[], ctxs: Ctx[];
let answerFlush = true;
class Ctx {
  state = "suspended";
  sampleRate = 48000;
  destination = {};
  audioWorklet = { addModule: async () => {} };
  constructor() { ctxs.push(this); }
  async resume() { if (this.state !== "closed") this.state = "running"; }
  async close() { this.state = "closed"; }
  createMediaStreamSource() { return { connect: (n: unknown) => n, disconnect: () => {} }; }
  createGain() { return { gain: { value: 1 }, connect: (n: unknown) => n }; }
}
class Node {
  port = {
    onmessage: null as ((e: { data: unknown }) => void) | null,
    postMessage: (m: string) => { if (m === "flush" && answerFlush) queueMicrotask(() => this.send("done")); },
  };
  constructor() { nodes.push(this); }
  connect(n: unknown) { return n; }
  send(data: unknown) { this.port.onmessage?.({ data }); }
}
const block = (peak = 0.02, n = 4800) => new Float32Array(n).fill(peak);
const flushAll = () => new Promise((r) => setTimeout(r, 0));

let rec: Recorder, states: RecState[], ended: number, levels: number[];
beforeEach(() => {
  tracks = []; calls = []; mics = []; nodes = []; ctxs = []; answerFlush = true;
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: (c: MediaStreamConstraints) => {
        calls.push(c);
        const d = deferred<unknown>();
        mics.push(d);
        return d.promise;
      },
    },
  });
  vi.stubGlobal("AudioContext", Ctx);
  vi.stubGlobal("AudioWorkletNode", Node);
  states = []; ended = 0; levels = [];
  rec = new Recorder({ onState: (s) => states.push(s), onLevel: (l) => levels.push(l), onEnded: () => ended++ });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const giveMic = (i = mics.length - 1) => {
  const t = new Track();
  tracks.push(t);
  mics[i].resolve({ getTracks: () => [t], getAudioTracks: () => [t] });
  return t;
};
/** Opens the mic and delivers the first block. */
async function startOn() {
  const p = rec.start();
  await flushAll();
  giveMic();
  await flushAll();
  nodes[0].send(block());
  expect(await p).toBeNull();
  expect(rec.state).toBe("on");
}

describe("Recorder", () => {
  it("asks for the plain signal, at the rate Mac mics run at", async () => {
    void rec.start("mic-1");
    expect(calls[0].audio).toEqual({ deviceId: { exact: "mic-1" }, channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false, sampleRate: 48000 });
    rec.cancel();
  });

  // 16 Dec 2026, macOS 14.5: a 48 kHz mic next to 44.1 kHz speakers opened without an error and gave only zeros.
  it("reopens a mic that stays silent with voice processing, and opens it that way from then on", async () => {
    vi.useFakeTimers();
    const p = rec.start("quiet-1");
    const t1 = giveMic();
    await vi.advanceTimersByTimeAsync(0);
    nodes[0].send(block(0)); // digital silence is not a working mic either
    await vi.advanceTimersByTimeAsync(2000);
    expect(t1.stopped).toBe(true);
    expect(rec.state).toBe("starting");
    expect(calls[1].audio).toEqual({ deviceId: { exact: "quiet-1" }, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    const t2 = giveMic();
    await vi.advanceTimersByTimeAsync(0);
    nodes[0].send(block(0.1));
    expect(await p).toBeNull();
    expect(rec.state).toBe("on");
    expect(t2.stopped).toBe(false);
    const s = rec.stop();
    await vi.advanceTimersByTimeAsync(300);
    expect(await s).toHaveLength(1600); // nothing of the silent try
    void rec.start("quiet-1");
    expect((calls[2].audio as MediaTrackConstraints).echoCancellation).toBe(true);
    rec.cancel();
  });

  it("tries voice processing when the plain mic cannot be opened", async () => {
    const p = rec.start("busy");
    mics[0].reject(new DOMException("", "NotReadableError"));
    await flushAll();
    expect((calls[1].audio as MediaTrackConstraints).echoCancellation).toBe(true);
    giveMic(1);
    await flushAll();
    nodes[0].send(block());
    expect(await p).toBeNull();
    expect(rec.state).toBe("on");
  });

  it("is not on while WebKit still sends the zeros before the sound", async () => {
    vi.useFakeTimers();
    const p = rec.start("quiet-3");
    giveMic();
    await vi.advanceTimersByTimeAsync(2000);
    giveMic();
    await vi.advanceTimersByTimeAsync(0);
    nodes[0].send(block(0));
    await vi.advanceTimersByTimeAsync(1900);
    expect(rec.state).toBe("starting");
    await vi.advanceTimersByTimeAsync(100);
    nodes[0].send(block(0)); // still zeros: voice processing makes them of a quiet room
    expect(await p).toBeNull();
    expect(rec.state).toBe("on");
    rec.cancel();
  });

  it("cancel while the mic is reopened stops it too", async () => {
    vi.useFakeTimers();
    const p = rec.start("quiet-2");
    giveMic();
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls).toHaveLength(2);
    rec.cancel();
    const t2 = giveMic();
    await vi.advanceTimersByTimeAsync(0);
    expect(await p).toBeNull();
    expect(t2.stopped).toBe(true);
    expect(rec.state).toBe("off");
  });

  it("cancel while the mic is opening stops the tracks and ends off", async () => {
    const p = rec.start();
    expect(rec.state).toBe("starting");
    rec.cancel();
    expect(rec.state).toBe("off");
    const t = giveMic();
    expect(await p).toBeNull();
    expect(t.stopped).toBe(true);
    expect(ctxs[0].state).toBe("closed");
    expect(rec.state).toBe("off");
  });

  it("two starts open one mic", async () => {
    const a = rec.start(), b = rec.start();
    expect(await b).toBeNull();
    expect(calls).toHaveLength(1);
    rec.cancel();
    giveMic();
    await a;
  });

  it("turns on only after the first audio block", async () => {
    const p = rec.start();
    giveMic();
    await flushAll();
    expect(rec.state).toBe("starting");
    nodes[0].send(block(0.02));
    expect(await p).toBeNull();
    expect(states).toEqual(["starting", "on"]);
    expect(levels[levels.length - 1]).toBeCloseTo((20 * Math.log10(0.02) + 55) / 45, 5);
  });

  it("fails and releases the mic when no audio arrives either way", async () => {
    vi.useFakeTimers();
    const p = rec.start("dead");
    giveMic();
    await vi.advanceTimersByTimeAsync(2000);
    giveMic();
    await vi.advanceTimersByTimeAsync(15000);
    expect(await p).toBe("failed");
    expect(tracks.map((t) => t.stopped)).toEqual([true, true]);
    expect(ctxs[0].state).toBe("closed");
    expect(rec.state).toBe("off");
  });

  it("a second stop returns null and changes nothing", async () => {
    await startOn();
    nodes[0].send(block(0.1));
    const a = rec.stop(), b = rec.stop();
    expect(await b).toBeNull();
    expect(rec.state).toBe("stopping");
    const pcm = await a;
    expect(pcm?.length).toBe(3200); // two 100 ms blocks at 16 kHz
    expect(tracks[0].stopped).toBe(true);
    expect(rec.state).toBe("off");
    expect(await rec.stop()).toBeNull();
  });

  it("take hands over the start of the recording and stop returns the rest", async () => {
    await startOn();
    const before = rec.waiting;
    expect(rec.take((pcm) => pcm.length - 600)).toHaveLength(before - 600);
    expect(rec.waiting).toBe(600);
    nodes[0].send(block(0.1));
    expect((await rec.stop())!.length + before - 600).toBe(3200); // no sample twice, none missing
    expect(rec.waiting).toBe(0);
  });

  it("stop does not hang when the worklet does not answer", async () => {
    vi.useFakeTimers();
    answerFlush = false;
    const p = rec.start();
    giveMic();
    await vi.advanceTimersByTimeAsync(0);
    nodes[0].send(block());
    await p;
    const s = rec.stop();
    await vi.advanceTimersByTimeAsync(1300);
    expect((await s)?.length).toBe(1600);
    expect(rec.state).toBe("off");
  });

  it("cancel during stop drops the audio", async () => {
    await startOn();
    const s = rec.stop();
    rec.cancel();
    expect(await s).toBeNull();
    expect(rec.state).toBe("off");
  });

  it("falls back to the default mic once when the chosen one is gone", async () => {
    const p = rec.start("gone");
    mics[0].reject(new DOMException("", "OverconstrainedError"));
    await flushAll();
    expect(calls).toHaveLength(2);
    expect((calls[1].audio as MediaTrackConstraints).deviceId).toBeUndefined();
    giveMic(1);
    await flushAll();
    nodes[0].send(block());
    expect(await p).toBeNull();
  });

  it("reports the error when the default mic also fails", async () => {
    const p = rec.start("gone");
    mics[0].reject(new DOMException("", "NotFoundError"));
    await flushAll();
    mics[1].reject(new DOMException("", "NotFoundError"));
    expect(await p).toBe("no-device");
    expect(ctxs[0].state).toBe("closed");
    expect(rec.state).toBe("off");
  });

  it("maps a denied mic", async () => {
    const p = rec.start();
    mics[0].reject(new DOMException("", "NotAllowedError"));
    expect(await p).toBe("denied");
    expect(calls).toHaveLength(1);
  });

  it("calls ended when the track ends by itself", async () => {
    await startOn();
    tracks[0].end();
    expect(ended).toBe(1);
    expect(rec.state).toBe("on"); // the owner stops it, so what was said is still processed
  });
});
