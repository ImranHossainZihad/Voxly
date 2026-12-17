import { describe, expect, it } from "vitest";
import { acceleratorFromEvent, groupByDay, prettyAccelerator } from "./format";
import { normalizeSettings, DEFAULT_SETTINGS } from "../services/settings";

const ev = (code: string, m: Partial<Record<"metaKey" | "ctrlKey" | "altKey" | "shiftKey", boolean>> = {}) => ({
  code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...m,
});

describe("acceleratorFromEvent", () => {
  it("builds accelerators", () => {
    expect(acceleratorFromEvent(ev("Space", { altKey: true, shiftKey: true }))).toBe("Alt+Shift+Space");
    expect(acceleratorFromEvent(ev("KeyT", { metaKey: true }))).toBe("Super+T");
    expect(acceleratorFromEvent(ev("F5"))).toBe("F5");
  });
  it("rejects shortcuts that would block typing", () => {
    expect(acceleratorFromEvent(ev("KeyA"))).toBeNull();
    expect(acceleratorFromEvent(ev("KeyA", { shiftKey: true }))).toBeNull();
    expect(acceleratorFromEvent(ev("ShiftLeft", { shiftKey: true }))).toBeNull();
  });
});

describe("prettyAccelerator", () => {
  it("formats per platform", () => {
    expect(prettyAccelerator("Alt+Shift+Space", true)).toBe("⌥⇧Space");
    expect(prettyAccelerator("Super+T", false)).toBe("Win + T");
    expect(prettyAccelerator("", true)).toBe("Not set");
  });
});

describe("groupByDay", () => {
  it("groups newest-first items", () => {
    const now = new Date(2026, 11, 10, 15);
    const g = groupByDay(
      [
        { createdAt: new Date(2026, 11, 10, 9).getTime() },
        { createdAt: new Date(2026, 11, 10, 1).getTime() },
        { createdAt: new Date(2026, 11, 9, 22).getTime() },
        { createdAt: new Date(2026, 10, 1).getTime() },
      ],
      now,
    );
    expect(g.map((x) => [x.label, x.items.length])).toEqual([["Today", 2], ["Yesterday", 1], [expect.any(String), 1]]);
  });
});

describe("normalizeSettings", () => {
  it("fills defaults and ignores bad types", () => {
    const s = normalizeSettings({ tone: "casual", maxRecordSec: "x", saveHistory: false, junk: 1 });
    expect(s.tone).toBe("casual");
    expect(s.saveHistory).toBe(false);
    expect(s.maxRecordSec).toBe(DEFAULT_SETTINGS.maxRecordSec);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ maxRecordSec: 9999 }).maxRecordSec).toBe(3600);
  });
});
