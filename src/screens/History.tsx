import { useEffect, useState } from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Copy, History as HistoryIcon, Mic, Search, Trash2, Type } from "lucide-react";
import { Button, IconButton, useToast } from "../components/ui";
import { ipc, toAppError } from "../services/ipc";
import type { HistoryEntry, Settings } from "../types";
import { groupByDay } from "../utils/format";

export function History({ settings, goSettings }: { settings: Settings; goSettings: () => void }) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const toast = useToast();

  const load = (q = query) => ipc.historyList(q).then(setItems).catch((e) => toast(toAppError(e).message, "error"));

  useEffect(() => {
    const t = setTimeout(() => load(query), 150);
    return () => clearTimeout(t);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh when the window regains focus (the assistant may have added entries).
  useEffect(() => {
    const f = () => load();
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  });

  const remove = async (id: number) => {
    await ipc.historyDelete(id);
    setItems((xs) => xs?.filter((x) => x.id !== id) ?? null);
  };

  const groups = groupByDay(items ?? []);

  return (
    <div className="mx-auto flex h-[calc(100%-2.5rem)] max-w-3xl flex-col gap-5 px-8 pb-8">
      <header className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight">History</h1>
          <p className="mt-1 text-ink-2">Stored only on this computer.</p>
        </div>
        {!!items?.length && (
          confirmClear ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-ink-2">Delete all history?</span>
              <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>Keep</Button>
              <Button size="sm" variant="danger" onClick={async () => { await ipc.historyClear(); setItems([]); setConfirmClear(false); toast("History cleared"); }}>Delete all</Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmClear(true)}><Trash2 className="size-3.5" />Clear all</Button>
          )
        )}
      </header>

      <label className="flex h-10 items-center gap-2 rounded-[10px] bg-surface px-3 transition-colors focus-within:bg-surface-2">
        <Search className="size-4 text-ink-3" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Bangla or English"
          aria-label="Search history"
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
        />
      </label>

      {!settings.saveHistory && (
        <p className="rounded-md bg-surface-2 px-3 py-2 text-sm text-ink-2">
          Saving is off, so new translations are not added. <button className="font-medium text-accent hover:underline" onClick={goSettings}>Change in Settings</button>
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        {items && items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-20 text-center">
            <HistoryIcon className="size-8 text-ink-3" />
            <p className="font-medium">{query ? "Nothing matches that search" : "No translations yet"}</p>
            <p className="max-w-xs text-sm text-ink-2">{query ? "Try a different word, in Bangla or English." : "Your translations will appear here so you can copy them again later."}</p>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.label} className="mb-6">
              <h2 className="sticky top-0 z-10 bg-bg py-2 text-sm font-medium text-ink-2">{g.label}</h2>
              <ul className="divide-soft overflow-hidden rounded-[14px] bg-surface">
                {g.items.map((it) => (
                  <li key={it.id} className="group flex gap-3 px-4 py-3">
                    <span className="mt-0.5 text-ink-3" title={it.inputType === "voice" ? "Voice" : "Text"}>
                      {it.inputType === "voice" ? <Mic className="size-4" /> : <Type className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1" data-selectable>
                      <p className="text-ink">{it.resultText}</p>
                      <p className="mt-1 line-clamp-2 text-sm text-ink-3" lang="bn">{it.sourceText}</p>
                      <p className="mt-1.5 text-xs text-ink-3">
                        {new Date(it.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · <span className="capitalize">{it.tone}</span>
                      </p>
                    </div>
                    <div className="flex items-start gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <IconButton label="Copy English" onClick={async () => { await writeText(it.resultText); toast("Copied"); }}><Copy className="size-4" /></IconButton>
                      <IconButton label="Delete" onClick={() => remove(it.id)}><Trash2 className="size-4" /></IconButton>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
