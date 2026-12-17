import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, Cloud, Cpu, Download, ExternalLink, HardDrive, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { Button, IconButton, Select, Spinner, useToast } from "../components/ui";
import { Group, Row } from "../components/SettingsLayout";
import { ipc, toAppError } from "../services/ipc";
import {
  CLAUDE_MODELS, OLLAMA_MODELS,
  type DownloadProgress, type KeyProvider, type LocalModel, type Settings, type SystemInfo, type WhisperModelStatus,
} from "../types";
import { fitFor, fmtBytes, pickRecommended, type Fit } from "../utils/recommend";
import { isMac } from "../utils/platform";

const KEY_INFO: Record<KeyProvider, { name: string; placeholder: string; url: string; where: string }> = {
  openai: { name: "OpenAI API key", placeholder: "sk-…", url: "https://platform.openai.com/api-keys", where: "platform.openai.com" },
  anthropic: { name: "Claude API key", placeholder: "sk-ant-…", url: "https://platform.claude.com/settings/keys", where: "the Claude Console" },
};

export function ApiKeyRow({ provider, onSaved }: { provider: KeyProvider; onSaved?: () => void }) {
  const info = KEY_INFO[provider];
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const toast = useToast();

  useEffect(() => { ipc.hasApiKey(provider).then(setHasKey); }, [provider]);

  const test = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const models = await ipc.testConnection(provider);
      setStatus({ ok: true, text: `Connected. ${models.length} models available.` });
      return true;
    } catch (e) {
      setStatus({ ok: false, text: toAppError(e).message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    try {
      await ipc.setApiKey(provider, key);
      setKey("");
      setHasKey(true);
      if (await test()) onSaved?.();
    } catch (e) {
      toast(toAppError(e).message, "error");
    }
  };

  return (
    <div className="px-5 py-4">
      <p className="font-medium text-ink">{info.name}</p>
      <p className="mt-0.5 text-sm text-ink-2">
        Stored in your system's {isMac ? "Keychain" : "Credential Manager"}, never in a file.{" "}
        <button className="inline-flex items-center gap-1 font-medium text-accent hover:underline" onClick={() => ipc.openUrl(info.url)}>
          Get a key at {info.where}<ExternalLink className="size-3" />
        </button>
      </p>
      <div className="mt-3 flex gap-2">
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && key && save()}
          placeholder={hasKey ? "•••••••••••• saved. Paste a new key to replace it" : info.placeholder}
          aria-label={info.name}
          autoComplete="off"
          spellCheck={false}
          className="h-9 min-w-0 flex-1 rounded-[9px] bg-bg px-3 font-mono text-sm outline-none transition-colors focus:bg-surface-2"
        />
        <Button variant="primary" disabled={!key.trim() || busy} onClick={save}>Save</Button>
        {hasKey && <Button disabled={busy} onClick={test}>{busy ? <Spinner className="size-3.5" /> : null}Test</Button>}
        {hasKey && <Button variant="ghost" onClick={async () => { await ipc.deleteApiKey(provider); setHasKey(false); setStatus(null); }}>Remove</Button>}
      </div>
      {status && (
        <p role="status" className={`mt-2 flex items-center gap-1.5 text-sm ${status.ok ? "text-success" : "text-danger"}`}>
          {status.ok && <CheckCircle2 className="size-4" />}{status.text}
        </p>
      )}
    </div>
  );
}

function EngineCards<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; label: string;
  options: { id: T; title: string; sub: string; icon: ReactNode }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-2 p-3 ${options.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={`flex items-start gap-2.5 rounded-[10px] px-3 py-2.5 text-left transition-colors duration-150 ${
            value === o.id ? "bg-accent-soft" : "bg-surface-2 hover:bg-line"
          }`}
        >
          <span className={`mt-0.5 ${value === o.id ? "text-accent" : "text-ink-3"}`}>{o.icon}</span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-ink">{o.title}</span>
            <span className="block text-xs text-ink-2">{o.sub}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

const FIT_LABEL: Record<Fit, { text: string; cls: string }> = {
  best: { text: "Runs well here", cls: "text-success" },
  ok: { text: "May be slow here", cls: "text-ink-2" },
  heavy: { text: "Too heavy for this computer", cls: "text-danger" },
  unknown: { text: "", cls: "" },
};

function ModelRow({ model, fit, recommended, downloaded, inUse, progress, disabled, onDownload, onCancel, onUse, onDelete }: {
  model: LocalModel & { diskBytes?: number }; fit: Fit; recommended: boolean; downloaded: boolean; inUse: boolean;
  progress?: DownloadProgress; disabled?: boolean;
  onDownload: () => void; onCancel: () => void; onUse: () => void; onDelete: () => void;
}) {
  const pct = progress && progress.total ? Math.round((progress.completed / progress.total) * 100) : null;
  return (
    <div className="flex items-center gap-4 px-5 py-3.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-ink">{model.label}</p>
          {recommended && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-ink">
              <Sparkles className="size-3 text-accent" />Recommended for this computer
            </span>
          )}
          {inUse && <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success">In use</span>}
        </div>
        <p className="mt-0.5 text-sm text-ink-2">{model.description}</p>
        <p className="mt-1 text-xs text-ink-3">
          {model.diskBytes && model.diskBytes < model.bytes ? `${fmtBytes(model.bytes)} download, ${fmtBytes(model.diskBytes)} on disk` : fmtBytes(model.bytes)} · needs {model.minRamGb} GB RAM{fit !== "unknown" && <> · <span className={FIT_LABEL[fit].cls}>{FIT_LABEL[fit].text}</span></>}
        </p>
        {progress && (
          <div className="mt-2 flex items-center gap-2" aria-live="polite">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-work transition-[width] duration-300" style={{ width: `${pct ?? 3}%` }} />
            </div>
            <span className="w-28 text-right font-mono text-xs text-ink-2">
              {pct !== null ? `${pct}% of ${fmtBytes(progress.total)}` : progress.status || "Starting…"}
            </span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {progress ? (
          <Button size="sm" variant="ghost" onClick={onCancel}><X className="size-3.5" />Cancel</Button>
        ) : downloaded ? (
          <>
            {!inUse && <Button size="sm" variant="primary" onClick={onUse}>Use</Button>}
            <IconButton label={`Delete ${model.label}`} onClick={onDelete}><Trash2 className="size-4" /></IconButton>
          </>
        ) : (
          <Button size="sm" disabled={disabled || fit === "heavy"} onClick={onDownload} title={fit === "heavy" ? "Not enough memory on this computer" : undefined}>
            <Download className="size-3.5" />Download
          </Button>
        )}
      </div>
    </div>
  );
}

export function AiSettings({ settings: s, update }: { settings: Settings; update: (p: Partial<Settings>) => void }) {
  const toast = useToast();
  const [sys, setSys] = useState<SystemInfo | null>(null);
  const [ollama, setOllama] = useState<{ running: boolean; version: string | null } | null>(null);
  const [installed, setInstalled] = useState<string[]>([]);
  const [whisper, setWhisper] = useState<WhisperModelStatus[]>([]);
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({});

  const refreshOllama = useCallback(async () => {
    const st = await ipc.ollamaStatus();
    setOllama(st);
    setInstalled(st.running ? (await ipc.ollamaInstalled().catch(() => [])).map((m) => m.name) : []);
  }, []);
  const refreshWhisper = useCallback(() => ipc.whisperModels().then(setWhisper).catch(() => {}), []);

  useEffect(() => {
    ipc.systemInfo().then(setSys);
    refreshOllama();
    refreshWhisper();
    const sub = ipc.onDownloadProgress((p) => setProgress((x) => (x[p.id] ? { ...x, [p.id]: p } : x)));
    return () => { sub.then((u) => u()); };
  }, [refreshOllama, refreshWhisper]);

  const ram = sys?.ramGb ?? 0;
  const isInstalled = (name: string) => installed.some((n) => n === name || n === `${name}:latest`);

  const run = async (key: string, task: () => Promise<void>, onDone: () => void) => {
    setProgress((x) => ({ ...x, [key]: { id: key, status: "Starting…", completed: 0, total: 0 } }));
    try {
      await task();
      onDone();
    } catch (e) {
      const err = toAppError(e);
      if (err.message !== "Download cancelled.") toast(err.message, "error");
    } finally {
      setProgress(({ [key]: _, ...rest }) => rest);
    }
  };

  const pullOllama = (m: LocalModel) =>
    run(`ollama:${m.id}`, () => ipc.ollamaPull(m.id), async () => {
      await refreshOllama();
      update({ ollamaModel: m.id, translateProvider: "ollama" });
      toast(`${m.label} is ready and selected`);
    });

  const pullWhisper = (m: WhisperModelStatus) =>
    run(`whisper:${m.id}`, () => ipc.whisperDownload(m.id), async () => {
      await refreshWhisper();
      update({ localSttModel: m.id, sttProvider: "local" });
      toast(`${m.label} is ready and selected`);
    });

  const recOllama = pickRecommended(OLLAMA_MODELS, ram);
  const recWhisper = pickRecommended(whisper, ram);
  const machine = sys
    ? [sys.cpu || sys.arch, sys.ramGb ? `${Math.round(sys.ramGb)} GB RAM` : null, sys.cores ? `${sys.cores} cores` : null].filter(Boolean).join(" · ")
    : "Checking…";

  return (
    <>
      <Group id="ai" title="Writing engine">
        <EngineCards
          label="Writing engine"
          value={s.translateProvider}
          onChange={(translateProvider) => update({ translateProvider })}
          options={[
            { id: "openai", title: "OpenAI", sub: "API key · cloud", icon: <Cloud className="size-4" /> },
            { id: "anthropic", title: "Claude", sub: "API key · cloud", icon: <Cloud className="size-4" /> },
            { id: "ollama", title: "On this computer", sub: "Ollama · free, private", icon: <HardDrive className="size-4" /> },
          ]}
        />
        {s.translateProvider === "openai" && (
          <>
            <ApiKeyRow provider="openai" />
            <Row title="Model" desc="Used to write the English. Smaller models are faster and cheaper.">
              <input
                value={s.translateModel}
                onChange={(e) => update({ translateModel: e.target.value.trim() })}
                aria-label="OpenAI translation model"
                className="h-9 w-48 rounded-[9px] bg-bg px-3 font-mono text-sm outline-none transition-colors focus:bg-surface-2"
              />
            </Row>
          </>
        )}
        {s.translateProvider === "anthropic" && (
          <>
            <ApiKeyRow provider="anthropic" />
            <Row title="Model">
              <Select label="Claude model" value={s.anthropicModel} options={CLAUDE_MODELS} onChange={(anthropicModel) => update({ anthropicModel })} />
            </Row>
            <p className="px-5 py-3 text-sm leading-relaxed text-ink-2">
              <b className="font-medium text-ink">Why no "Sign in with Claude"?</b> Anthropic allows Claude Pro/Max subscription sign-in only in its own apps, so other apps can't use your subscription.
              Voxly uses a Claude Console API key instead; usage is billed per request, separately from your subscription.
            </p>
          </>
        )}
        {s.translateProvider === "ollama" && (
          <Row
            title="Local model"
            desc={installed.length ? "Pick a downloaded model, or download one below." : "Download a model below to start."}
          >
            <Select
              label="Local translation model"
              value={s.ollamaModel}
              options={[
                ...(isInstalled(s.ollamaModel) ? [] : [{ id: s.ollamaModel, label: `${s.ollamaModel} (not downloaded)` }]),
                ...installed.map((n) => ({ id: n, label: n })),
              ]}
              onChange={(ollamaModel) => update({ ollamaModel })}
            />
          </Row>
        )}
      </Group>

      <Group id="speech" title="Speech engine">
        <EngineCards
          label="Speech engine"
          value={s.sttProvider}
          onChange={(sttProvider) => update({ sttProvider })}
          options={[
            { id: "openai", title: "OpenAI", sub: "Most accurate · cloud", icon: <Cloud className="size-4" /> },
            { id: "local", title: "On this computer", sub: "Whisper · free, private", icon: <HardDrive className="size-4" /> },
          ]}
        />
        {s.sttProvider === "openai" && (
          <>
            {s.translateProvider !== "openai" && <ApiKeyRow provider="openai" />}
            <Row title="Model" desc="Turns your voice into Bangla text.">
              <input
                value={s.sttModel}
                onChange={(e) => update({ sttModel: e.target.value.trim() })}
                aria-label="OpenAI speech model"
                className="h-9 w-48 rounded-[9px] bg-bg px-3 font-mono text-sm outline-none transition-colors focus:bg-surface-2"
              />
            </Row>
          </>
        )}
        {s.sttProvider === "local" && (
          <Row
            title="Local model"
            desc={s.localSttModel === "bangla-english-duo" && !installed.some((n) => /^gemma4:e[24]b/.test(n))
              ? "Also needs Gemma 4 E2B from the list below to settle where its two transcripts differ. Without it the text is less exact."
              : whisper.some((w) => w.downloaded) ? "Runs on this computer's GPU when available." : "Download a speech model below to start."}
          >
            <Select
              label="Local speech model"
              value={s.localSttModel}
              options={whisper.map((w) => ({ id: w.id, label: w.downloaded ? w.label : `${w.label} (not downloaded)` }))}
              onChange={(localSttModel) => update({ localSttModel })}
            />
          </Row>
        )}
      </Group>

      <Group
        id="local-models"
        title="Local models"
        aside={<span className="flex items-center gap-1.5 text-xs text-ink-2"><Cpu className="size-3.5" />{machine}</span>}
      >
        <div className="flex items-center justify-between gap-4 bg-surface-2/50 px-5 py-2.5">
          <p className="text-sm font-medium text-ink-2">Translation · via Ollama</p>
          {ollama?.running ? (
            <span className="flex items-center gap-1.5 text-xs text-success"><span className="size-1.5 rounded-full bg-success" />Ollama {ollama.version} running</span>
          ) : null}
        </div>
        {ollama && !ollama.running && (
          <div className="flex items-center justify-between gap-4 px-5 py-3.5">
            <p className="text-sm text-ink-2">Ollama runs the translation models. Install it (free), open it once, then check again.</p>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" variant="primary" onClick={() => ipc.openUrl("https://ollama.com/download")}>Install Ollama <ExternalLink className="size-3.5" /></Button>
              <Button size="sm" onClick={refreshOllama}><RefreshCw className="size-3.5" />Check again</Button>
            </div>
          </div>
        )}
        {OLLAMA_MODELS.map((m) => (
          <ModelRow
            key={m.id}
            model={m}
            fit={fitFor(m, ram)}
            recommended={m.id === recOllama}
            downloaded={isInstalled(m.id)}
            inUse={s.translateProvider === "ollama" && s.ollamaModel === m.id}
            progress={progress[`ollama:${m.id}`]}
            disabled={!ollama?.running}
            onDownload={() => pullOllama(m)}
            onCancel={() => ipc.cancelDownload(`ollama:${m.id}`)}
            onUse={() => update({ ollamaModel: m.id, translateProvider: "ollama" })}
            onDelete={async () => { await ipc.ollamaDelete(m.id); refreshOllama(); }}
          />
        ))}

        <div className="bg-surface-2/50 px-5 py-2.5">
          <p className="text-sm font-medium text-ink-2">Speech to text · Whisper, built in</p>
        </div>
        {whisper.map((m) => (
          <ModelRow
            key={m.id}
            model={m}
            fit={fitFor(m, ram)}
            recommended={m.id === recWhisper}
            downloaded={m.downloaded}
            inUse={s.sttProvider === "local" && s.localSttModel === m.id}
            progress={progress[`whisper:${m.id}`]}
            onDownload={() => pullWhisper(m)}
            onCancel={() => ipc.cancelDownload(`whisper:${m.id}`)}
            onUse={() => update({ localSttModel: m.id, sttProvider: "local" })}
            onDelete={async () => { await ipc.whisperDelete(m.id); refreshWhisper(); }}
          />
        ))}
        <p className="px-5 py-3 text-xs leading-relaxed text-ink-3">
          Recommendations are based on this computer's memory{sys?.appleSilicon ? " (Apple Silicon shares it with the GPU)" : ""}. Local models are free and private but less accurate than the cloud engines, especially for Bangla speech.
        </p>
      </Group>
    </>
  );
}
