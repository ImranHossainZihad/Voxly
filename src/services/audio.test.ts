import { describe, expect, it } from "vitest";
import { concat, resampler } from "./audio";

const tone = (hz: number, rate: number, sec: number, amp = 0.5) =>
  Float32Array.from({ length: Math.round(rate * sec) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));
const run = (x: Float32Array, rate: number, block = x.length) => {
  const r = resampler(rate);
  const out: Float32Array[] = [];
  for (let i = 0; i < x.length; i += block) out.push(r(x.subarray(i, i + block)));
  out.push(r.flush());
  return concat(out);
};
// RMS of the middle, away from the zero-padded edges.
const rms = (x: Float32Array) => {
  const m = x.subarray(x.length >> 2, (3 * x.length) >> 2);
  return Math.sqrt(m.reduce((s, v) => s + v * v, 0) / m.length);
};

describe("resampler", () => {
  it("keeps a 1 kHz tone within 1%", () => {
    for (const rate of [48000, 44100, 24000]) expect(rms(run(tone(1000, rate, 1), rate)) / (0.5 / Math.SQRT2)).toBeCloseTo(1, 2);
  });
  it("removes 10 and 12 kHz from 48 kHz audio by at least 50 dB", () => {
    for (const hz of [10000, 12000]) expect(20 * Math.log10(rms(run(tone(hz, 48000, 1), 48000)) / (0.5 / Math.SQRT2))).toBeLessThan(-50);
  });
  it("gives the same samples for any block sizes", () => {
    const x = tone(440, 44100, 0.5).map((v, i) => v + 0.1 * Math.sin(i * 0.37));
    const whole = run(x, 44100);
    for (const b of [1, 7, 128, 4410, 10000]) expect(run(x, 44100, b)).toEqual(whole);
  });
  it("produces the right length", () => {
    for (const [rate, n] of [[48000, 48000], [44100, 44100], [24000, 24000], [48000, 1000], [44100, 1001]]) {
      expect(run(new Float32Array(n), rate, 333).length).toBe(Math.ceil((n * 16000) / rate));
    }
  });
  it("passes 16 kHz through", () => {
    const x = tone(1000, 16000, 0.1);
    expect(run(x, 16000, 100)).toEqual(x);
  });
  it("runs well under 5% of real time", () => {
    const x = tone(1000, 44100, 20);
    const t = performance.now();
    run(x, 44100, 4410);
    expect(performance.now() - t).toBeLessThan(20000 * 0.05);
  });
});
