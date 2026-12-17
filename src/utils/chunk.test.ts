import { describe, expect, it } from "vitest";
import { pausePoint, pcmToWav, splitAudio, splitText } from "./chunk";

// Deterministic noise, and "speech": 4 Hz syllables over room noise, with pauses where asked.
const noise = (seed = 1) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 30 - 1);
const RATE = 16000;
function talk(sec: number, pauses: [number, number][] = [], room = 0.002, voice = 0.03, seed = 1) {
  const rnd = noise(seed);
  return Float32Array.from({ length: Math.round(sec * RATE) }, (_, i) => {
    const t = i / RATE;
    const quiet = pauses.some(([a, b]) => t >= a && t < b);
    return room * rnd() + (quiet ? 0 : voice * Math.max(0, Math.sin(2 * Math.PI * 4 * t)) * rnd());
  });
}
const total = (p: Float32Array[]) => p.reduce((n, x) => n + x.length, 0);

describe("splitAudio", () => {
  it("keeps every sample when nothing is silent", () => {
    const s = talk(70, [[25, 25.5], [50, 50.4]]);
    const parts = splitAudio(s, RATE, 28);
    expect(parts.length).toBeGreaterThan(1);
    expect(total(parts)).toBe(s.length);
    expect(parts[0].buffer).toBe(s.buffer); // views, not copies
  });
  it("never makes a piece over the limit, nor one under 8 s from 30-120 s with pauses", () => {
    for (const sec of [30, 31, 45, 57, 60, 84, 90, 119, 120]) {
      const pauses: [number, number][] = Array.from({ length: Math.floor(sec / 7) }, (_, k) => [k * 7 + 3, k * 7 + 3.4]);
      const parts = splitAudio(talk(sec, pauses, 0.002, 0.03, sec), RATE, 28);
      expect(total(parts)).toBe(sec * RATE);
      for (const p of parts) {
        expect(p.length).toBeLessThanOrEqual(28 * RATE);
        expect(p.length).toBeGreaterThanOrEqual(8 * RATE);
      }
    }
    expect(splitAudio(talk(1000), RATE, 300).every((p) => p.length <= 300 * RATE)).toBe(true);
  }, 60_000); // building 28 minutes of sound is slow on a busy computer
  it("drops a silent tail", () => {
    const parts = splitAudio(talk(60, [[20, 60]]), RATE, 28);
    expect(parts.length).toBe(1);
    expect(parts[0].length).toBeLessThan(28 * RATE);
  });
  it("keeps a one-second spoken message", () => {
    for (let seed = 1; seed < 20; seed++) expect(splitAudio(talk(1, [[0, 0.15], [0.85, 1]], 0.002, 0.03, seed), RATE, 28)).toHaveLength(1);
  });
  it("drops steady noise and digital silence", () => {
    expect(splitAudio(talk(5, [[0, 5]]), RATE, 28)).toHaveLength(0);
    expect(splitAudio(talk(60, [[0, 60]]), RATE, 28)).toHaveLength(0);
    expect(splitAudio(new Float32Array(RATE * 3), RATE, 28)).toHaveLength(0);
  });
  it("leaves audio under 300 ms whole", () => {
    expect(splitAudio(new Float32Array(20), 100, 28)).toHaveLength(1);
  });
});

it("pausePoint cuts a running recording in a pause between 14 and 24 s", () => {
  for (const at of [14.2, 18, 23.2]) {
    const cut = pausePoint(talk(28.1, [[5, 6], [at, at + 0.5], [26, 27]])) / RATE;
    expect(cut).toBeGreaterThanOrEqual(at);
    expect(cut).toBeLessThanOrEqual(at + 0.5);
  }
  const none = pausePoint(talk(28.1)) / RATE; // no pause at all: still within the range
  expect(none).toBeGreaterThanOrEqual(14);
  expect(none).toBeLessThanOrEqual(24);
});

describe("splitText", () => {
  it("keeps all words and respects the limit", () => {
    const t = Array.from({ length: 300 }, (_, i) => `শব্দ${i}`).join(" ");
    const parts = splitText(t, 200);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
    expect(parts.join(" ")).toBe(t);
  });
  it("prefers sentence ends", () => {
    expect(splitText("আমি যাব। তুমি এসো।", 12)).toEqual(["আমি যাব।", "তুমি এসো।"]);
  });
});

it("pcmToWav writes a valid header", async () => {
  const b = new Uint8Array(await pcmToWav(new Float32Array(10), 16000).arrayBuffer());
  expect(b.length).toBe(64);
  expect(new TextDecoder().decode(b.slice(0, 4))).toBe("RIFF");
});
