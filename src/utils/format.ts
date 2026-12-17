/** Turns a keydown into a Tauri accelerator like "Alt+Shift+Space". Returns null until a non-modifier key is pressed with a modifier. */
export function acceleratorFromEvent(e: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): string | null {
  const key = keyName(e.code);
  if (!key) return null;
  const mods = [e.metaKey && "Super", e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean) as string[];
  const isFn = /^F\d{1,2}$/.test(key);
  if (mods.length === 0 && !isFn) return null;
  if (mods.length === 1 && mods[0] === "Shift" && !isFn) return null; // Shift+letter would block typing capitals
  return [...mods, key].join("+");
}

function keyName(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F\d{1,2}$/.test(code)) return code;
  const map: Record<string, string> = {
    Space: "Space", Enter: "Enter", Backquote: "`", Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/",
    Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
  };
  return map[code] ?? null;
}

/** "Alt+Shift+Space" → "⌥⇧Space" on macOS, "Alt + Shift + Space" elsewhere. */
export function prettyAccelerator(acc: string, mac: boolean): string {
  if (!acc) return "Not set";
  const parts = acc.split("+");
  if (!mac) return parts.map((p) => (p === "Super" ? "Win" : p === "CommandOrControl" ? "Ctrl" : p)).join(" + ");
  const sym: Record<string, string> = { Super: "⌘", Cmd: "⌘", CommandOrControl: "⌘", Ctrl: "⌃", Alt: "⌥", Option: "⌥", Shift: "⇧" };
  return parts.map((p) => sym[p] ?? p).join("");
}

/** Groups newest-first items into Today / Yesterday / weekday / date buckets. */
export function groupByDay<T extends { createdAt: number }>(items: T[], now = new Date()): { label: string; items: T[] }[] {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOfDay(now);
  const DAY = 86_400_000;
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const day = startOfDay(new Date(item.createdAt));
    const diff = Math.round((today - day) / DAY);
    const label =
      diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : diff < 7
        ? new Date(day).toLocaleDateString(undefined, { weekday: "long" })
        : new Date(day).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}
