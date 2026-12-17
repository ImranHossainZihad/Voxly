import type { LocalModel } from "../types";

export type Fit = "best" | "ok" | "heavy" | "unknown";

/** How well a model suits this computer's memory. */
export function fitFor(m: Pick<LocalModel, "minRamGb" | "recRamGb">, ramGb: number): Fit {
  if (!ramGb) return "unknown";
  if (ramGb + 0.5 < m.minRamGb) return "heavy"; // +0.5: "8 GB" machines report ~7.9 GB
  if (ramGb + 0.5 >= m.recRamGb) return "best";
  return "ok";
}

/** The best model that comfortably fits (catalogs are ordered lightest → best); else the lightest that runs at all. */
export function pickRecommended<T extends Pick<LocalModel, "id" | "minRamGb" | "recRamGb">>(models: T[], ramGb: number): string | null {
  const comfy = models.filter((m) => fitFor(m, ramGb) === "best");
  if (comfy.length) return comfy[comfy.length - 1].id;
  return models.find((m) => fitFor(m, ramGb) === "ok")?.id ?? null;
}

export function fmtBytes(n: number): string {
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`;
}
