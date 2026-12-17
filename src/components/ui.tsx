import { createContext, useCallback, useContext, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Check, ChevronDown, CircleAlert } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-accent text-on-accent font-semibold hover:bg-accent-hover shadow-sm",
  secondary: "text-ink bg-surface-2 hover:bg-line",
  ghost: "text-ink-2 hover:text-ink hover:bg-surface-2",
  danger: "text-danger bg-danger-soft hover:brightness-110",
};

export function Button({
  variant = "secondary", size = "md", className = "", children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }) {
  const sz = size === "sm" ? "h-7 px-2.5 text-xs gap-1.5" : "h-9 px-3.5 text-sm gap-2";
  return (
    <button
      className={`inline-flex items-center justify-center rounded-[9px] font-medium transition-[background,border,color,transform] duration-150 ease-out active:scale-[0.97] disabled:opacity-45 disabled:pointer-events-none ${sz} ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({ label, className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={`inline-flex size-8 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink active:scale-95 disabled:opacity-40 disabled:pointer-events-none ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] bg-surface-2 px-1.5 font-sans text-[11px] font-medium text-ink-2">
      {children}
    </kbd>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return <span aria-hidden className={`inline-block rounded-full border-2 border-current border-r-transparent ${className}`} style={{ animation: "vx-spin 700ms linear infinite" }} />;
}

export function Select<T extends string>({
  value, onChange, options, label, className = "",
}: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; label: string; className?: string }) {
  return (
    <span className={`relative inline-flex ${className}`}>
      {/* appearance-none: WebKit otherwise draws its own grey macOS popup button */}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-9 w-full cursor-pointer appearance-none rounded-[9px] bg-surface-2 pl-3 pr-8 text-sm text-ink outline-none transition-colors hover:bg-line"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
    </span>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-accent" : "bg-line"}`}
    >
      <span className={`absolute top-1 left-1 size-4 rounded-full shadow-sm transition-[transform,background] duration-200 ease-out ${checked ? "translate-x-4 bg-on-accent" : "bg-ink-3"}`} />
    </button>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[14px] bg-surface ${className}`}>{children}</div>;
}

/* ── Toasts ─────────────────────────────────────────────── */
type Toast = { id: number; text: string; tone: "ok" | "error" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 5000 : 2400);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => (
          <div key={t.id} className="vx-in flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-bg shadow-lg">
            {t.tone === "ok" ? <Check className="size-4 text-success" /> : <CircleAlert className="size-4 text-live" />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Brand mark: the app icon's stitched voice wave sewn into a line, simplified for small sizes. */
export function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={className}>
      <rect width="32" height="32" rx="8" fill="#1f2350" />
      <path d="M5 16 Q 8.5 8, 12 16 T 19 16" fill="none" stroke="#d6492f" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="2 3.2" />
      <path d="M21.5 12.5 H27 M21.5 16 H27 M21.5 19.5 H25" fill="none" stroke="#e8b043" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="2 2.6" />
    </svg>
  );
}
