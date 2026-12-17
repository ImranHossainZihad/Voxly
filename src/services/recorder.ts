import { concat, resampler, type Resampler } from "./audio";

export type RecState = "off" | "starting" | "on" | "stopping";
export type MicError = "denied" | "no-device" | "unsupported" | "failed";

type Session = {
  ctx: AudioContext;
  stream?: MediaStream;
  source?: AudioNode;
  node?: AudioWorkletNode;
  zerosFrom?: number;
  rs?: Resampler;
  out: Float32Array[];
  samples: number;
  first?: () => void;
  flushed?: () => void;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const within = (ms: number, p: Promise<boolean>) => Promise.race([p, sleep(ms).then(() => false)]);
const close = (stream?: MediaStream) => stream?.getTracks().forEach((t) => t.stop());
const release = (s: Session) => {
  if (s.node) s.node.port.onmessage = null;
  close(s.stream);
  s.ctx.close().catch(() => {});
};
/**
 * Plain: the signal as the mic gives it, which the speech models do better with (Rust sets the loudness).
 * Otherwise through Apple's voice processing, which WebKit's echo cancellation turns on: slower to start, but it
 * takes any sample rate. WebKit reads a plain mic at the speakers' rate unless told otherwise, and then gets
 * nothing but zeros if the mic runs at another one. Mac and iPhone mics run at 48 kHz.
 */
const constraints = (id: string | undefined, plain: boolean): MediaStreamConstraints => ({
  audio: {
    ...(id ? { deviceId: { exact: id } } : {}), channelCount: 1,
    echoCancellation: !plain, noiseSuppression: !plain, autoGainControl: !plain, ...(plain ? { sampleRate: 48000 } : {}),
  },
});
/** Mics that gave no plain sound since the window opened. */
const needProcessing = new Set<string>();

/**
 * Microphone recorder. Captures raw samples and keeps them as 16 kHz mono in memory only.
 * The mic is open only between start() and stop()/cancel(); "on" means audio is actually arriving.
 */
export class Recorder {
  state: RecState = "off";
  private s: Session | null = null;

  constructor(private cb: { onState?: (s: RecState) => void; onLevel?: (level: number, sec: number) => void; onEnded?: () => void } = {}) {}

  private set(st: RecState) {
    if (this.state === st) return;
    this.state = st;
    this.cb.onState?.(st);
  }

  async start(deviceId?: string): Promise<MicError | null> {
    if (this.state !== "off") return null;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") return "unsupported";
    const s: Session = { ctx: new AudioContext(), out: [], samples: 0 };
    this.s = s;
    this.set("starting");
    const stale = () => this.s !== s;
    const fail = (e: MicError) => { if (stale()) return null; this.cancel(); return e; };
    // The worklet loads while the mic opens, so the first words are not lost.
    const ready = s.ctx.audioWorklet.addModule("/pcm-worklet.js");
    ready.catch(() => {});
    const mic = deviceId ?? "";
    for (const plain of needProcessing.has(mic) ? [false] : [true, false]) {
      let stream: MediaStream;
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints(deviceId, plain));
        } catch (e) {
          const name = (e as DOMException)?.name;
          if (stale() || !deviceId || (name !== "NotFoundError" && name !== "OverconstrainedError")) throw e;
          deviceId = undefined; // the chosen mic is gone: use the default
          stream = await navigator.mediaDevices.getUserMedia(constraints(deviceId, plain));
        }
      } catch (e) {
        const name = (e as DOMException)?.name;
        const err = name === "NotAllowedError" || name === "SecurityError" ? "denied"
          : name === "NotFoundError" || name === "OverconstrainedError" ? "no-device" : "failed";
        if (plain && err === "failed" && !stale()) continue;
        return fail(err);
      }
      if (stale()) return close(stream), null;
      s.stream = stream;
      stream.getAudioTracks()[0]?.addEventListener("ended", () => { if (this.s === s && this.state === "on") this.cb.onEnded?.(); });
      // A fully busy Mac took 4.8 s here, and the user can cancel at any time.
      if (!(await within(15000, this.engine(s, ready)))) return fail("failed");
      const heard = await within(plain ? 2000 : 15000, this.sound(s, plain));
      if (stale()) return null;
      if (heard) {
        if (!plain) needProcessing.add(mic);
        this.set("on");
        return null;
      }
      close(stream);
    }
    return fail("failed");
  }

  /** Starts the audio engine with the capture worklet, once per session. */
  private async engine(s: Session, ready: Promise<void>): Promise<boolean> {
    if (s.node) return true;
    try {
      await ready;
      if (this.s !== s) return false;
      await s.ctx.resume();
      if (this.s !== s || s.ctx.state !== "running") return false;
      const node = (s.node = new AudioWorkletNode(s.ctx, "pcm-capture"));
      s.rs = resampler(s.ctx.sampleRate);
      node.port.onmessage = (e: MessageEvent<Float32Array | "done">) => {
        if (e.data === "done") return s.flushed?.();
        const b = e.data;
        let peak = 0;
        for (let i = 0; i < b.length; i++) peak = Math.max(peak, Math.abs(b[i]));
        if (!peak && this.state === "starting" && performance.now() < s.zerosFrom!) return;
        const out = s.rs!(b);
        s.out.push(out);
        s.samples += b.length;
        s.first?.();
        // Decibels, because quiet speech here peaks near 2% of full scale.
        this.cb.onLevel?.(Math.min(1, Math.max(0, (20 * Math.log10(peak) + 55) / 45)), s.samples / s.ctx.sampleRate);
      };
      // A silent path to the output keeps WebKit pulling audio through the capture node.
      const mute = s.ctx.createGain();
      mute.gain.value = 0;
      node.connect(mute).connect(s.ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  /** Connects the open mic to the worklet and resolves true once it gives sound. */
  private async sound(s: Session, plain: boolean): Promise<boolean> {
    try {
      s.source?.disconnect();
      // WebKit sends zeros until the mic delivers. A plain mic that works never does; voice processing may, in a quiet room.
      s.zerosFrom = plain ? Infinity : performance.now() + 2000;
      const first = new Promise<void>((r) => (s.first = r));
      s.source = s.ctx.createMediaStreamSource(s.stream!);
      s.source.connect(s.node!);
      await first;
      return true;
    } catch {
      return false;
    }
  }

  /** 16 kHz samples recorded and not taken yet. */
  get waiting() { return this.s?.out.reduce((n, b) => n + b.length, 0) ?? 0; }

  /** Hands over the start of what is waiting, up to the sample that cut picks; stop() returns the rest. */
  take(cut: (pcm: Float32Array) => number): Float32Array {
    const all = concat(this.s?.out ?? []), n = cut(all);
    if (this.s) this.s.out = [all.slice(n)];
    return all.subarray(0, n);
  }

  /** Stops and returns the 16 kHz mono samples not taken yet; null if not on (a second call) or cancelled meanwhile. */
  async stop(): Promise<Float32Array | null> {
    const s = this.s;
    if (!s || this.state !== "on") return null;
    this.set("stopping");
    // People let go as they finish the last word: keep listening a moment longer.
    await sleep(300);
    if (this.s !== s) return null;
    await Promise.race([new Promise<void>((r) => { s.flushed = r; s.node!.port.postMessage("flush"); }), sleep(1000)]);
    if (this.s !== s) return null;
    const pcm = concat([...s.out, s.rs!.flush()]);
    this.cancel();
    return pcm;
  }

  /** Releases the mic at once, in any state, and throws the audio away. */
  cancel() {
    const s = this.s;
    this.s = null;
    if (s) release(s);
    this.set("off");
  }
}
