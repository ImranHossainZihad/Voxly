import { beforeEach, expect, it, vi } from "vitest";

type Call = { cmd: string; samples: number; headers: Record<string, string>; ok: (t: string) => void; fail: (e: unknown) => void };
const calls: Call[] = [];
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, body: Uint8Array, o: { headers: Record<string, string> }) =>
    new Promise((ok, fail) => calls.push({ cmd, samples: body.byteLength / 4, headers: o.headers, ok, fail })),
}));
import { DEFAULT_SETTINGS } from "./settings";
import { transcriber } from "./transcriber";

const RATE = 16000;
const tick = () => new Promise((r) => setTimeout(r));
/** 4 Hz syllables, or a steady hum. */
const talk = (sec: number) => Float32Array.from({ length: sec * RATE }, (_, i) => 0.03 * Math.max(0, Math.sin((2 * Math.PI * 4 * i) / RATE)) * Math.sin(i));
const hum = (sec: number) => Float32Array.from({ length: sec * RATE }, (_, i) => 0.002 * Math.sin(i));
const local = { ...DEFAULT_SETTINGS, sttProvider: "local" as const };

beforeEach(() => void (calls.length = 0));

it("works while the user still speaks, one piece at a time and in order", async () => {
  const t = transcriber(local), progress: string[] = [];
  expect(t.local).toBe(true);
  t.add(talk(20));
  t.add(talk(15));
  await tick();
  expect(calls.map((c) => [c.cmd, c.samples, c.headers["x-piece"]])).toEqual([["transcribe_local", 20 * RATE, "0"]]);
  calls[0].ok("এক");
  await tick();
  expect(calls[1].headers["x-piece"]).toBe("1");
  const all = t.finish(talk(10), (d, n) => progress.push(`${d}/${n}`));
  await tick();
  expect(calls).toHaveLength(2);
  calls[1].ok("দুই");
  await tick();
  calls[2].ok("তিন");
  expect(await all).toBe("এক দুই তিন");
  expect(progress).toEqual(["1/3", "2/3"]);
});

it("drop sends nothing more", async () => {
  const t = transcriber(local);
  t.add(talk(20));
  t.add(talk(20));
  await tick();
  t.drop();
  calls[0].ok("এক");
  await tick();
  expect(calls).toHaveLength(1);
});

it("leaves out silence, and pieces in which the model hears nothing", async () => {
  const t = transcriber(local);
  t.add(hum(20));
  t.add(talk(20));
  await tick();
  expect(calls).toHaveLength(1);
  calls[0].fail({ kind: "invalid_input", message: "nothing" });
  const all = t.finish(talk(5), () => {});
  await tick();
  calls[1].ok("কথা");
  expect(await all).toBe("কথা");
  await expect(transcriber(local).finish(hum(5), () => {})).rejects.toMatchObject({ kind: "invalid_input" });
});

it("shows at the end what failed on the way, and stops there", async () => {
  const t = transcriber(local);
  t.add(talk(20));
  t.add(talk(20));
  await tick();
  calls[0].fail({ kind: "setup", message: "no model" });
  await tick();
  await expect(t.finish(talk(5), () => {})).rejects.toMatchObject({ message: "no model" });
  expect(calls).toHaveLength(1);
});

it("a cloud provider gets one WAV file, only at the end", async () => {
  const t = transcriber({ ...DEFAULT_SETTINGS, sttProvider: "openai" });
  expect(t.local).toBe(false);
  const all = t.finish(talk(60), () => {});
  await vi.waitFor(() => expect(calls).toHaveLength(1));
  expect(calls[0].cmd).toBe("transcribe_audio");
  expect(calls[0].headers["x-mime"]).toBe("audio/wav");
  calls[0].ok("সব");
  expect(await all).toBe("সব");
});
