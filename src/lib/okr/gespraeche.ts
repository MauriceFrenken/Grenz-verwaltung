/**
 * Gesprächsnotizen zu Ziele & OKR (Kick-off, monatlicher OKR-Check, Quartalsreview):
 * Typen, Vorlagen und reine Funktionen. Laden/Speichern in gespraeche-server-fn.ts.
 * Solange die Tabelle okr_gespraeche fehlt, liegt alles in einer JSON-Datei im Storage.
 */

export const GESPRAECH_ARTEN = [
  { wert: "okr_check", label: "Monatlicher OKR-Check" },
  { wert: "kickoff", label: "Kick-off" },
  { wert: "quartal", label: "Quartalsreview" },
  { wert: "sonstiges", label: "Sonstiges Gespräch" },
] as const;
export type GespraechArt = (typeof GESPRAECH_ARTEN)[number]["wert"];

export function istGespraechArt(wert: unknown): wert is GespraechArt {
  return GESPRAECH_ARTEN.some((a) => a.wert === wert);
}
export function artLabel(art: GespraechArt): string {
  return GESPRAECH_ARTEN.find((a) => a.wert === art)?.label ?? art;
}

export type Massnahme = {
  id: string;
  text: string;
  owner: string | null;
  /** Fälligkeit als YYYY-MM-DD. */
  termin: string | null;
  erledigt: boolean;
  /** Bezug auf ein Key Result (optional). */
  keyResultId: string | null;
  /** Link zur Trello-Karte, wenn die Maßnahme dorthin übernommen wurde. */
  trelloUrl: string | null;
};

export type Anhang = {
  /** Pfad im Storage-Bucket „dokumente“. */
  pfad: string;
  name: string;
  groesse: number;
  typ: string;
  hochgeladenAm: string;
};

/** Höchstgröße je Anhang (Upload läuft über eine Server-Funktion). */
export const ANHANG_MAX_BYTES = 3 * 1024 * 1024;

export function anhangOrdner(gespraechId: string): string {
  return `okr/gespraeche/${gespraechId}`;
}

export function anhangDateiname(name: string): string {
  const t = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(-120);
  return t || "datei";
}

function anhangAus(wert: unknown): Anhang | null {
  const a = (wert ?? {}) as Record<string, unknown>;
  const pfad = text(a.pfad, 400);
  const name = text(a.name, 300);
  if (!pfad || !name || !pfad.startsWith("okr/gespraeche/")) return null;
  return {
    pfad,
    name,
    groesse: Number(a.groesse) || 0,
    typ: text(a.typ, 200) ?? "application/octet-stream",
    hochgeladenAm: typeof a.hochgeladenAm === "string" ? a.hochgeladenAm : "",
  };
}

export type Gespraech = {
  id: string;
  /** YYYY-MM-DD */
  datum: string;
  art: GespraechArt;
  titel: string;
  teilnehmer: string[];
  agenda: string | null;
  notizen: string | null;
  entscheidungen: string[];
  massnahmen: Massnahme[];
  /** Objectives, um die es ging (optional). */
  objectiveIds: string[];
  anhaenge: Anhang[];
  geaendertAm: string;
};

export type GespraecheDto = {
  speicher: "tabelle" | "datei";
  /** true, wenn Maßnahmen als Trello-Karten angelegt werden können. */
  trello: boolean;
  gespraeche: Gespraech[];
};

export const GESPRAECHE_DATEI_PFAD = "okr/gespraeche.json";

export const STANDARD_TEILNEHMER = ["Sebastian Grenz", "Maurice Frenken"];

/** Agenda-Vorlagen je Gesprächsart (Zeiten für 60 Minuten beim OKR-Check). */
export const AGENDA_VORLAGE: Record<GespraechArt, string> = {
  okr_check: [
    "1. Zahlen und Stand der Key Results, Ampel (10 Min.)",
    "2. Maßnahmen aus dem letzten Check: erledigt, offen, blockiert (10 Min.)",
    "3. Gefährdete Key Results: Ursachen und Gegenmaßnahmen (20 Min.)",
    "4. Pipeline, neue Mandate, wichtige Kunden (10 Min.)",
    "5. Beschlüsse und Maßnahmen mit Owner und Termin (10 Min.)",
  ].join("\n"),
  kickoff: [
    "1. Rückblick und Zahlen des laufenden Jahres",
    "2. Objectives und Key Results für das neue Jahr beschließen",
    "3. Rollen und Verantwortungen",
    "4. KI-Strategie und Prozesse",
    "5. Rhythmus: monatlicher OKR-Check, Quartalsreview",
    "6. Nächste Schritte",
  ].join("\n"),
  quartal: [
    "1. Quartalsergebnis je Key Result gegen Quartalsziel",
    "2. Zuversicht je Key Result neu einschätzen",
    "3. Was lief gut, was nicht, was ändern wir",
    "4. Quartalsziele und Maßnahmen für das nächste Quartal",
  ].join("\n"),
  sonstiges: "",
};

export function standardTitel(art: GespraechArt, datum: string): string {
  const [j, m] = datum.split("-");
  const monat = new Date(Number(j), Number(m) - 1, 1).toLocaleDateString(
    "de-DE",
    { month: "long", year: "numeric" },
  );
  switch (art) {
    case "okr_check":
      return `OKR-Check ${monat}`;
    case "kickoff":
      return `Kick-off ${Number(j) + (Number(m) >= 10 ? 1 : 0)}`;
    case "quartal":
      return `Quartalsreview Q${Math.ceil(Number(m) / 3)} ${j}`;
    default:
      return "Gespräch";
  }
}

// ---------- Eingaben säubern (Server und Datei) ----------

function text(wert: unknown, max: number): string | null {
  if (typeof wert !== "string") return null;
  const t = wert.trim().slice(0, max);
  return t || null;
}
function datum(wert: unknown): string | null {
  return typeof wert === "string" && /^\d{4}-\d{2}-\d{2}$/.test(wert)
    ? wert
    : null;
}
function textListe(wert: unknown, max = 50, laenge = 1000): string[] {
  if (!Array.isArray(wert)) return [];
  return wert
    .map((w) => text(w, laenge))
    .filter((w): w is string => !!w)
    .slice(0, max);
}
function uuid(wert: unknown): string | null {
  return typeof wert === "string" && /^[0-9a-f-]{36}$/i.test(wert)
    ? wert
    : null;
}
function url(wert: unknown): string | null {
  return typeof wert === "string" && /^https:\/\/trello\.com\//.test(wert)
    ? wert.slice(0, 300)
    : null;
}

export function massnahmeAus(wert: unknown): Massnahme | null {
  const m = (wert ?? {}) as Record<string, unknown>;
  const t = text(m.text, 1000);
  if (!t) return null;
  return {
    id: uuid(m.id) ?? crypto.randomUUID(),
    text: t,
    owner: text(m.owner, 200),
    termin: datum(m.termin),
    erledigt: m.erledigt === true,
    keyResultId: uuid(m.keyResultId),
    trelloUrl: url(m.trelloUrl),
  };
}

/** Säubert ein Gespräch aus Formular, Datei oder Tabelle. Wirft bei fehlenden Pflichtfeldern. */
export function gespraechAus(wert: unknown, jetzt: string): Gespraech {
  const g = (wert ?? {}) as Record<string, unknown>;
  const d = datum(g.datum);
  if (!d) throw new Error("Bitte ein Datum angeben.");
  const art = istGespraechArt(g.art) ? g.art : "sonstiges";
  return {
    id: uuid(g.id) ?? crypto.randomUUID(),
    datum: d,
    art,
    titel: text(g.titel, 300) ?? standardTitel(art, d),
    teilnehmer: textListe(g.teilnehmer, 20, 200),
    agenda: text(g.agenda, 10_000),
    notizen: text(g.notizen, 50_000),
    entscheidungen: textListe(g.entscheidungen),
    massnahmen: (Array.isArray(g.massnahmen) ? g.massnahmen : [])
      .map(massnahmeAus)
      .filter((m): m is Massnahme => !!m)
      .slice(0, 100),
    objectiveIds: (Array.isArray(g.objectiveIds) ? g.objectiveIds : [])
      .map(uuid)
      .filter((x): x is string => !!x),
    anhaenge: (Array.isArray(g.anhaenge) ? g.anhaenge : [])
      .map(anhangAus)
      .filter((a): a is Anhang => !!a)
      .slice(0, 50),
    geaendertAm: typeof g.geaendertAm === "string" ? g.geaendertAm : jetzt,
  };
}

/** Neueste zuerst. */
export function sortiert(liste: Gespraech[]): Gespraech[] {
  return [...liste].sort(
    (a, b) =>
      b.datum.localeCompare(a.datum) ||
      b.geaendertAm.localeCompare(a.geaendertAm),
  );
}

// ---------- Ersatzdatei ----------

export type GespraecheDatei = { gespraeche: Gespraech[] };

export function gespraecheAusText(t: string | null): GespraecheDatei {
  if (!t) return { gespraeche: [] };
  try {
    const d = JSON.parse(t) as { gespraeche?: unknown };
    const jetzt = new Date().toISOString();
    const liste: Gespraech[] = [];
    for (const g of Array.isArray(d.gespraeche) ? d.gespraeche : []) {
      try {
        liste.push(gespraechAus(g, jetzt));
      } catch {
        // kaputte Einträge überspringen
      }
    }
    return { gespraeche: liste };
  } catch {
    return { gespraeche: [] };
  }
}

export function gespraechSetzen(
  d: GespraecheDatei,
  g: Gespraech,
): GespraecheDatei {
  return {
    gespraeche: d.gespraeche.some((x) => x.id === g.id)
      ? d.gespraeche.map((x) => (x.id === g.id ? g : x))
      : [...d.gespraeche, g],
  };
}

export function gespraechEntfernen(
  d: GespraecheDatei,
  id: string,
): GespraecheDatei {
  return { gespraeche: d.gespraeche.filter((g) => g.id !== id) };
}

export function massnahmeAendern(
  g: Gespraech,
  massnahmeId: string,
  teil: Partial<Pick<Massnahme, "erledigt" | "trelloUrl">>,
  jetzt: string,
): Gespraech {
  if (!g.massnahmen.some((m) => m.id === massnahmeId))
    throw new Error("Maßnahme nicht gefunden.");
  return {
    ...g,
    geaendertAm: jetzt,
    massnahmen: g.massnahmen.map((m) =>
      m.id === massnahmeId ? { ...m, ...teil } : m,
    ),
  };
}

// ---------- Auswertung ----------

export type OffeneMassnahme = Massnahme & {
  gespraechId: string;
  gespraechTitel: string;
  gespraechDatum: string;
  ueberfaellig: boolean;
};

/** Alle offenen Maßnahmen, fällige zuerst, ohne Termin am Ende. */
export function offeneMassnahmen(
  liste: Gespraech[],
  heute: string,
): OffeneMassnahme[] {
  return liste
    .flatMap((g) =>
      g.massnahmen
        .filter((m) => !m.erledigt)
        .map((m) => ({
          ...m,
          gespraechId: g.id,
          gespraechTitel: g.titel,
          gespraechDatum: g.datum,
          ueberfaellig: !!m.termin && m.termin < heute,
        })),
    )
    .sort(
      (a, b) =>
        (a.termin ?? "9999").localeCompare(b.termin ?? "9999") ||
        a.gespraechDatum.localeCompare(b.gespraechDatum),
    );
}

export function datumDe(d: string | null): string {
  if (!d) return "";
  const [j, m, t] = d.split("-");
  return `${t}.${m}.${j}`;
}

/** Protokoll als Klartext, z. B. zum Versenden per Mail. */
export function protokollText(
  g: Gespraech,
  namen: { objectives: Map<string, string>; keyResults: Map<string, string> },
): string {
  const z: string[] = [`${g.titel} (${artLabel(g.art)}), ${datumDe(g.datum)}`];
  if (g.teilnehmer.length) z.push(`Teilnehmer: ${g.teilnehmer.join(", ")}`);
  const bezug = g.objectiveIds
    .map((id) => namen.objectives.get(id))
    .filter(Boolean);
  if (bezug.length) z.push(`Bezug: ${bezug.join("; ")}`);
  if (g.anhaenge.length)
    z.push(`Anhänge: ${g.anhaenge.map((a) => a.name).join(", ")}`);
  if (g.agenda) z.push("", "AGENDA", g.agenda);
  if (g.notizen) z.push("", "NOTIZEN", g.notizen);
  if (g.entscheidungen.length)
    z.push("", "ENTSCHEIDUNGEN", ...g.entscheidungen.map((e) => `- ${e}`));
  if (g.massnahmen.length) {
    z.push("", "MASSNAHMEN");
    for (const m of g.massnahmen) {
      const teile = [
        m.owner,
        m.termin ? `bis ${datumDe(m.termin)}` : null,
        m.keyResultId ? namen.keyResults.get(m.keyResultId) : null,
      ].filter(Boolean);
      z.push(
        `${m.erledigt ? "[x]" : "[ ]"} ${m.text}${teile.length ? ` (${teile.join(", ")})` : ""}`,
      );
    }
  }
  return z.join("\n");
}
