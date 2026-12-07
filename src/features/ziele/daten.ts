/** Ladehilfen und Ist-Werte für Ziele & OKR (gleiche Quellen wie die Übersicht). */

import { useEffect, useState } from "react";

import { apiFehlermeldung } from "@/lib/apiFehlermeldung";
import type { KennzahlenDto } from "@/lib/kennzahlen/types";
import type { AutoIst } from "@/lib/okr/typen";
import { prognose, type PipelineDto } from "@/lib/pipeline/berechnen";
import type { UebersichtDto } from "@/lib/uebersicht/berechnen";

/** Lädt eine Server-Funktion; Fehler einzelner Bereiche blockieren die Seite nicht. */
export function useLaden<T>(
  token: string,
  laden: (token: string) => Promise<T>,
  abhaengig: unknown[] = [],
): { daten: T | null; fehler: string | null } {
  const [daten, setDaten] = useState<T | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    let aktiv = true;
    setFehler(null);
    void laden(token).then(
      (d) => aktiv && setDaten(d),
      (e) => aktiv && setFehler(apiFehlermeldung(e)),
    );
    return () => {
      aktiv = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, ...abhaengig]);
  return { daten, fehler };
}

export const ladeUebersicht = async (token: string) =>
  (await import("@/lib/uebersicht/server-fn")).uebersichtLadenFn({
    data: { supabaseAccessToken: token },
  });
export const ladeKennzahlen = async (token: string) =>
  (await import("@/lib/kennzahlen/server-fn")).kennzahlenLadenFn({
    data: { supabaseAccessToken: token, jahr: new Date().getFullYear() },
  });
export const ladePipeline = async (token: string) =>
  (await import("@/lib/pipeline/server-fn")).pipelineLadenFn({
    data: { supabaseAccessToken: token },
  });
export const ladeZiele = (jahr: number) => async (token: string) =>
  (await import("@/lib/ziele/server-fn")).zieleLadenFn({
    data: { supabaseAccessToken: token, jahr },
  });
export const ladeOkr = (jahr: number) => async (token: string) =>
  (await import("@/lib/okr/server-fn")).okrLadenFn({
    data: { supabaseAccessToken: token, jahr },
  });

/** Ist-Werte des laufenden Jahres: bezahlte Provision nach Kontoeingang, sonst Salesforce. */
export function istWerte(
  uebersicht: UebersichtDto | null,
  kennzahlen: KennzahlenDto | null,
): AutoIst | null {
  if (!uebersicht) return null;
  const k = uebersicht.kacheln;
  const jahr = uebersicht.heute.slice(0, 4);
  const bank =
    kennzahlen?.provisionen.filter((p) => p.datum.startsWith(jahr)) ?? null;
  const ist: AutoIst = {
    provision_netto: bank
      ? bank.reduce((s, p) => s + p.netto, 0)
      : k.provisionJahr,
    verkaeufe: bank ? bank.length : k.abschluesseJahr,
    neue_mandate: k.neueMandateJahr,
    aktive_mandate: k.aktiveMandate,
    provision_vertrag: k.provisionVertrag,
  };
  const runway = kennzahlen?.runway?.monate;
  if (runway != null) ist.runway_monate = Math.round(runway * 10) / 10;
  return ist;
}

/** Gewichtete Provisionsprognose vom laufenden Monat bis Dezember. */
export function prognoseRestjahr(p: PipelineDto | null): number | null {
  if (!p) return null;
  const monat = Number(p.heute.slice(5, 7));
  return prognose(p, { zurueck: 0, vor: 13 - monat }).reduce(
    (s, m) => s + m.gewichtet,
    0,
  );
}
