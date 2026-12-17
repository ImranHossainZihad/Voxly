import { useState } from "react";
import { acceleratorFromEvent, prettyAccelerator } from "../utils/format";
import { isMac } from "../utils/platform";

/** Click, then press a key combination. Esc cancels; Backspace clears. */
export function ShortcutInput({ value, onChange, label }: { value: string; onChange: (acc: string) => void; label: string }) {
  const [listening, setListening] = useState(false);
  const [refused, setRefused] = useState(false);
  return (
    <button
      aria-label={`${label}: ${prettyAccelerator(value, isMac)}. Click to change.`}
      // focus(): WebKit on macOS does not focus a clicked button, and without focus no key arrives.
      onClick={(e) => { e.currentTarget.focus(); setRefused(false); setListening(true); }}
      onBlur={() => setListening(false)}
      onKeyDown={(e) => {
        if (!listening) return;
        e.preventDefault();
        if (e.key === "Escape") return setListening(false);
        if (e.key === "Backspace") { setListening(false); return onChange(""); }
        const acc = acceleratorFromEvent(e.nativeEvent);
        if (acc) { setListening(false); onChange(acc); }
        else if (!["Shift", "Control", "Alt", "Meta"].includes(e.key)) setRefused(true);
      }}
      className={`h-9 min-w-36 rounded-md px-3 text-sm font-medium transition-colors ${
        listening ? "bg-accent-soft text-ink" : "bg-surface-2 text-ink hover:bg-line"
      }`}
    >
      {listening ? (refused ? `Hold ${isMac ? "⌘, ⌥ or ⌃" : "Ctrl or Alt"} + a key` : "Press keys…") : prettyAccelerator(value, isMac)}
    </button>
  );
}
