/**
 * Ersatzspeicher für OKR, solange die Tabellen okr_* fehlen: eine JSON-Datei im
 * Storage-Bucket „dokumente“. Reine Funktionen auf dem Dateiinhalt; Laden/Speichern in server-fn.ts.
 * Sobald die Migration eingespielt ist, übernimmt okrLadenFn den Inhalt einmalig in die Tabellen.
 */

import type { KeyResult, Objective, Rueckblick } from "./typen";

export const OKR_DATEI_BUCKET = "dokumente";
export const OKR_DATEI_PFAD = "okr/okr-daten.json";

export type OkrDatei = {
  objectives: Objective[];
  rueckblick: Record<string, Rueckblick>;
};

export function leereDatei(): OkrDatei {
  return { objectives: [], rueckblick: {} };
}

export function dateiAusText(text: string | null): OkrDatei {
  if (!text) return leereDatei();
  try {
    const d = JSON.parse(text) as Partial<OkrDatei>;
    return {
      objectives: Array.isArray(d.objectives) ? d.objectives : [],
      rueckblick:
        d.rueckblick && typeof d.rueckblick === "object" ? d.rueckblick : {},
    };
  } catch {
    return leereDatei();
  }
}

export function objectivesDesJahres(d: OkrDatei, jahr: number): Objective[] {
  return d.objectives
    .filter((o) => o.jahr === jahr)
    .sort((a, b) => a.reihenfolge - b.reihenfolge)
    .map((o) => ({
      ...o,
      keyResults: [...o.keyResults].sort(
        (a, b) => a.reihenfolge - b.reihenfolge,
      ),
    }));
}

export function objectiveSetzen(
  d: OkrDatei,
  o: Omit<Objective, "keyResults" | "reihenfolge"> & { reihenfolge?: number },
): OkrDatei {
  const alt = d.objectives.find((x) => x.id === o.id);
  if (alt) {
    return {
      ...d,
      objectives: d.objectives.map((x) =>
        x.id === o.id ? { ...x, ...o, reihenfolge: x.reihenfolge } : x,
      ),
    };
  }
  const max = Math.max(
    0,
    ...d.objectives.filter((x) => x.jahr === o.jahr).map((x) => x.reihenfolge),
  );
  return {
    ...d,
    objectives: [
      ...d.objectives,
      { ...o, reihenfolge: o.reihenfolge ?? max + 1, keyResults: [] },
    ],
  };
}

export function objectiveEntfernen(d: OkrDatei, id: string): OkrDatei {
  return { ...d, objectives: d.objectives.filter((o) => o.id !== id) };
}

export function keyResultSetzen(
  d: OkrDatei,
  kr: Omit<KeyResult, "reihenfolge">,
): OkrDatei {
  if (!d.objectives.some((o) => o.id === kr.objectiveId))
    throw new Error("Objective nicht gefunden.");
  return {
    ...d,
    objectives: d.objectives.map((o) => {
      if (o.id !== kr.objectiveId) {
        // Ein KR kann nicht das Objective wechseln, aber sicher ist sicher.
        return { ...o, keyResults: o.keyResults.filter((k) => k.id !== kr.id) };
      }
      const alt = o.keyResults.find((k) => k.id === kr.id);
      return {
        ...o,
        keyResults: alt
          ? o.keyResults.map((k) =>
              k.id === kr.id ? { ...kr, reihenfolge: k.reihenfolge } : k,
            )
          : [...o.keyResults, { ...kr, reihenfolge: o.keyResults.length + 1 }],
      };
    }),
  };
}

export function keyResultAendern(
  d: OkrDatei,
  id: string,
  teil: Partial<KeyResult>,
): OkrDatei {
  return {
    ...d,
    objectives: d.objectives.map((o) => ({
      ...o,
      keyResults: o.keyResults.map((k) =>
        k.id === id ? { ...k, ...teil } : k,
      ),
    })),
  };
}

export function keyResultEntfernen(d: OkrDatei, id: string): OkrDatei {
  return {
    ...d,
    objectives: d.objectives.map((o) => ({
      ...o,
      keyResults: o.keyResults.filter((k) => k.id !== id),
    })),
  };
}

export function jahrVonObjective(d: OkrDatei, id: string): number | null {
  return d.objectives.find((o) => o.id === id)?.jahr ?? null;
}
