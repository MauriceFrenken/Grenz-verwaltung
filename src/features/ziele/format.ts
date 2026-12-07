import { euroKurz } from "@/features/kennzahlen/hilfen";
import type { Ampel, OkrEinheit } from "@/lib/okr/typen";

export function wertFormat(
  n: number | null | undefined,
  einheit: OkrEinheit,
): string {
  if (n == null || !Number.isFinite(n)) return "–";
  const z = n.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  switch (einheit) {
    case "euro":
      return euroKurz(n);
    case "prozent":
      return `${z} %`;
    case "monate":
      return `${z} Mon.`;
    default:
      return z;
  }
}

/** Für Eingabefelder: Zahl ohne Tausenderpunkte, Komma als Dezimaltrenner. */
export function eingabeText(n: number | null | undefined): string {
  if (n == null) return "";
  return String(n).replace(".", ",");
}

export const AMPEL_KLASSE: Record<Ampel, string> = {
  geplant: "bg-surface-muted text-text-muted",
  auf_kurs: "bg-ok-soft text-ok",
  gefaehrdet: "bg-warn-soft text-warn",
  kritisch: "bg-bad-soft text-bad",
  offen: "bg-surface-muted text-text-muted",
};
