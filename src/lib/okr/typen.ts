/** OKR (Objectives & Key Results) von Grenz & Co.: Typen, Messgrößen und Fortschritt. */

import type { ZielKennzahl } from "@/lib/ziele/typen";

export const OKR_EINHEITEN = [
  { wert: "euro", label: "Euro (netto)" },
  { wert: "anzahl", label: "Anzahl" },
  { wert: "prozent", label: "Prozent" },
  { wert: "monate", label: "Monate" },
] as const;
export type OkrEinheit = (typeof OKR_EINHEITEN)[number]["wert"];

/**
 * Key Results, die die App selbst misst. Die ersten drei sind zugleich die Jahresziele der
 * Übersicht (Tabelle unternehmensziele) und werden beim Speichern dorthin übernommen.
 */
export const OKR_AUTOMATIK = [
  {
    wert: "provision_netto",
    label: "Provision netto (Kontoeingang)",
    einheit: "euro",
    hinweis: "Provisionseingänge des Jahres auf dem Konto, ohne USt",
    jahresziel: true,
  },
  {
    wert: "verkaeufe",
    label: "Verkäufe (Provisionseingänge)",
    einheit: "anzahl",
    hinweis: "Anzahl Provisionseingänge des Jahres auf dem Konto",
    jahresziel: true,
  },
  {
    wert: "neue_mandate",
    label: "Neue Mandate (Salesforce)",
    einheit: "anzahl",
    hinweis: "Im Jahr in Salesforce neu angelegte Mandate",
    jahresziel: true,
  },
  {
    wert: "aktive_mandate",
    label: "Aktive Mandate (Stichtag)",
    einheit: "anzahl",
    hinweis: "Offene Mandate in Salesforce heute",
    jahresziel: false,
  },
  {
    wert: "provision_vertrag",
    label: "Provisionsvolumen mit Maklervertrag",
    einheit: "euro",
    hinweis:
      "Erwartete Provision der beauftragten Mandate mit schriftlichem Maklervertrag, heute",
    jahresziel: false,
  },
  {
    wert: "runway_monate",
    label: "Runway (Monate)",
    einheit: "monate",
    hinweis: "Liquidität netto geteilt durch Fixkosten je Monat, heute",
    jahresziel: false,
  },
] as const;
export type OkrAutomatik = (typeof OKR_AUTOMATIK)[number]["wert"];

export function istOkrAutomatik(wert: unknown): wert is OkrAutomatik {
  return OKR_AUTOMATIK.some((a) => a.wert === wert);
}
export function istOkrEinheit(wert: unknown): wert is OkrEinheit {
  return OKR_EINHEITEN.some((e) => e.wert === wert);
}
export function automatikInfo(wert: OkrAutomatik | null) {
  return OKR_AUTOMATIK.find((a) => a.wert === wert) ?? null;
}
/** Automatik, die zugleich ein Jahresziel der Übersicht ist. */
export function alsJahresziel(wert: OkrAutomatik | null): ZielKennzahl | null {
  return automatikInfo(wert)?.jahresziel ? (wert as ZielKennzahl) : null;
}

export const QUARTALE = ["q1", "q2", "q3", "q4"] as const;
export type Quartal = (typeof QUARTALE)[number];

export type KeyResult = {
  id: string;
  objectiveId: string;
  titel: string;
  einheit: OkrEinheit;
  automatik: OkrAutomatik | null;
  startwert: number;
  zielwert: number;
  istwert: number | null;
  quartalsziele: Partial<Record<Quartal, number>>;
  verantwortlich: string | null;
  konfidenz: number | null;
  notiz: string | null;
  reihenfolge: number;
};

export type Objective = {
  id: string;
  jahr: number;
  titel: string;
  beschreibung: string | null;
  verantwortlich: string | null;
  themenfeld: string | null;
  reihenfolge: number;
  keyResults: KeyResult[];
};

export type Rueckblick = {
  gut: string;
  schlecht: string;
  konsequenzen: string;
};

export type OkrDto = {
  jahr: number;
  /** false, solange die Migration 20261207100000_okr fehlt. */
  tabelle: boolean;
  /** „datei“: Ersatzspeicher im Storage, solange die Tabellen fehlen. */
  speicher: "tabelle" | "datei";
  objectives: Objective[];
  rueckblick: Rueckblick | null;
};

/** Gemessene Ist-Werte für die Automatik-KRs (nur für das laufende Jahr sinnvoll). */
export type AutoIst = Partial<Record<OkrAutomatik, number>>;

/** Ist eines KR: automatisch gemessen (laufendes Jahr) oder von Hand eingetragen. */
export function krIst(
  kr: Pick<KeyResult, "automatik" | "istwert">,
  auto: AutoIst | null,
): number | null {
  if (kr.automatik && auto && auto[kr.automatik] != null)
    return auto[kr.automatik] as number;
  return kr.istwert;
}

/** Fortschritt 0–1 von Start zu Ziel (auch für sinkende Ziele), null ohne Ist. */
export function krFortschritt(
  kr: Pick<KeyResult, "startwert" | "zielwert">,
  ist: number | null,
): number | null {
  if (ist == null) return null;
  const spanne = kr.zielwert - kr.startwert;
  if (spanne === 0) return ist === kr.zielwert ? 1 : 0;
  return Math.min(1, Math.max(0, (ist - kr.startwert) / spanne));
}

/** Durchschnitt der KR-Fortschritte eines Objectives (KRs ohne Ist zählen mit 0). */
export function objectiveFortschritt(
  o: Objective,
  auto: AutoIst | null,
): number | null {
  if (!o.keyResults.length) return null;
  const summe = o.keyResults.reduce(
    (s, kr) => s + (krFortschritt(kr, krIst(kr, auto)) ?? 0),
    0,
  );
  return summe / o.keyResults.length;
}

/** Quartal (1–4) eines ISO-Datums. */
export function quartalVon(heute: string): number {
  return Math.floor((Number(heute.slice(5, 7)) - 1) / 3) + 1;
}

/**
 * Soll-Fortschritt heute (0–1): bei Quartalszielen das Zwischenziel des laufenden Quartals,
 * sonst der vergangene Anteil des Jahres. Vor Jahresbeginn 0, danach 1.
 */
export function krSoll(
  kr: Pick<KeyResult, "startwert" | "zielwert" | "quartalsziele">,
  jahr: number,
  heute: string,
  jahresanteil: number,
): number {
  const j = Number(heute.slice(0, 4));
  if (j < jahr) return 0;
  if (j > jahr) return 1;
  const q = QUARTALE[quartalVon(heute) - 1];
  const zwischen = kr.quartalsziele[q];
  if (zwischen != null) {
    return krFortschritt(kr, zwischen) ?? jahresanteil;
  }
  return jahresanteil;
}

export type Ampel =
  | "geplant"
  | "auf_kurs"
  | "gefaehrdet"
  | "kritisch"
  | "offen";

/**
 * Ampel nach OKR-Logik: im laufenden Jahr Ist gegen Soll (≥ 90 % des Solls = auf Kurs,
 * ≥ 60 % = gefährdet), nach Jahresende nach Erreichung (≥ 70 % gilt bei OKR als gut).
 */
export function ampel(
  fortschritt: number | null,
  soll: number,
  jahrBegonnen: boolean,
): Ampel {
  if (!jahrBegonnen) return "geplant";
  if (fortschritt == null) return "offen";
  const vergleich = soll >= 1 ? 0.7 : soll;
  if (vergleich <= 0) return "auf_kurs";
  const v = fortschritt / vergleich;
  if (v >= 0.9) return "auf_kurs";
  if (v >= 0.6) return "gefaehrdet";
  return "kritisch";
}

export const AMPEL_LABEL: Record<Ampel, string> = {
  geplant: "Geplant",
  auf_kurs: "Auf Kurs",
  gefaehrdet: "Gefährdet",
  kritisch: "Kritisch",
  offen: "Ist fehlt",
};

/** Zahl aus deutscher Eingabe („1.250.000,5“, „70 %“) lesen; leer = null. */
export function zahlAusEingabe(wert: string): number | null {
  const t = wert.replace(/[%€\s]/g, "").trim();
  if (!t) return null;
  const n = Number(
    t.includes(",")
      ? t.replace(/\./g, "").replace(",", ".")
      : t.replace(/\.(?=\d{3}(\D|$))/g, ""),
  );
  return Number.isFinite(n) ? n : null;
}

type VorlageKr = Omit<
  KeyResult,
  "id" | "objectiveId" | "reihenfolge" | "istwert" | "konfidenz" | "notiz"
> & { istwert?: null };
export type VorlageObjective = Pick<
  Objective,
  "titel" | "beschreibung" | "themenfeld" | "verantwortlich"
> & { keyResults: VorlageKr[] };

/**
 * Startvorschlag für den OKR-Workshop: vier Objectives entlang des Maklergeschäfts.
 * Die messbaren Jahresziele kommen aus den Unternehmenszielen des Jahres.
 */
export function okrVorlage(ziele: {
  provision_netto: number;
  verkaeufe: number;
  neue_mandate: number;
}): VorlageObjective[] {
  const kr = (
    titel: string,
    einheit: OkrEinheit,
    zielwert: number,
    automatik: OkrAutomatik | null = null,
    startwert = 0,
  ): VorlageKr => ({
    titel,
    einheit,
    automatik,
    startwert,
    zielwert,
    quartalsziele: {},
    verantwortlich: null,
  });
  return [
    {
      titel: "Grenz & Co. wächst profitabel",
      beschreibung:
        "Mehr Abschlüsse mit höherer Provision je Verkauf – das Ergebnisziel des Jahres.",
      themenfeld: "Umsatz",
      verantwortlich: null,
      keyResults: [
        kr(
          "Provision netto auf dem Konto",
          "euro",
          ziele.provision_netto,
          "provision_netto",
        ),
        kr(
          "Verkäufe mit Provisionseingang",
          "anzahl",
          ziele.verkaeufe,
          "verkaeufe",
        ),
        kr("Ø Provision je Verkauf (netto)", "euro", 50_000),
      ],
    },
    {
      titel: "Wir gewinnen die besten Verkaufsmandate im Rheinland",
      beschreibung:
        "Volle, verbindliche Pipeline: neue Mandate, möglichst mit schriftlichem Maklervertrag.",
      themenfeld: "Akquise",
      verantwortlich: null,
      keyResults: [
        kr(
          "Neue Mandate in Salesforce",
          "anzahl",
          ziele.neue_mandate,
          "neue_mandate",
        ),
        kr("Anteil Mandate mit schriftlichem Maklervertrag", "prozent", 80),
        kr(
          "Provisionsvolumen mit Maklervertrag",
          "euro",
          1_000_000,
          "provision_vertrag",
        ),
      ],
    },
    {
      titel: "Investoren sehen uns als ersten Ansprechpartner",
      beschreibung:
        "Gepflegte Investorendatenbank und schnelle, passgenaue Vermarktung.",
      themenfeld: "Vermarktung",
      verantwortlich: null,
      keyResults: [
        kr("Investoren mit geprüftem Ankaufsprofil", "anzahl", 300),
        kr("Ø Wochen vom Mandat bis zur Beurkundung", "anzahl", 16, null, 26),
      ],
    },
    {
      titel: "Solide aufgestellt für das nächste Wachstum",
      beschreibung: "Finanzielle Reserve, Team und Prozesse für mehr Mandate.",
      themenfeld: "Organisation",
      verantwortlich: null,
      keyResults: [
        kr("Runway in Monaten", "monate", 12, "runway_monate"),
        kr("Neue Maklerin / neuer Makler eingestellt", "anzahl", 1),
      ],
    },
  ];
}
