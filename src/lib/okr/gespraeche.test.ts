import { describe, expect, it } from "vitest";

import {
  gespraechAus,
  gespraechEntfernen,
  gespraecheAusText,
  gespraechSetzen,
  massnahmeAendern,
  offeneMassnahmen,
  protokollText,
  sortiert,
  standardTitel,
} from "./gespraeche";

const JETZT = "2026-12-11T10:00:00.000Z";
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

describe("gespraechAus", () => {
  it("säubert Eingaben und setzt einen Standardtitel", () => {
    const g = gespraechAus(
      {
        datum: "2027-01-12",
        art: "okr_check",
        teilnehmer: [" Sebastian Grenz ", "", 3],
        entscheidungen: ["Ziel 500 T€", "  "],
        massnahmen: [
          {
            text: "Briefe an Eigentümer",
            owner: "Sebastian",
            termin: "2027-01-31",
          },
          { text: "" },
        ],
        objectiveIds: [id(1), "kaputt"],
      },
      JETZT,
    );
    expect(g.titel).toBe("OKR-Check Januar 2027");
    expect(g.teilnehmer).toEqual(["Sebastian Grenz"]);
    expect(g.entscheidungen).toEqual(["Ziel 500 T€"]);
    expect(g.massnahmen).toHaveLength(1);
    expect(g.massnahmen[0].erledigt).toBe(false);
    expect(g.objectiveIds).toEqual([id(1)]);
  });

  it("verlangt ein Datum", () => {
    expect(() => gespraechAus({ titel: "x" }, JETZT)).toThrow(/Datum/);
  });

  it("nimmt nur Trello-Links an", () => {
    const g = gespraechAus(
      {
        datum: "2027-01-12",
        massnahmen: [
          { text: "a", trelloUrl: "https://trello.com/c/abc" },
          { text: "b", trelloUrl: "https://boese.example/c" },
        ],
      },
      JETZT,
    );
    expect(g.massnahmen.map((m) => m.trelloUrl)).toEqual([
      "https://trello.com/c/abc",
      null,
    ]);
  });
});

describe("standardTitel", () => {
  it("Kick-off im Dezember gilt dem Folgejahr", () => {
    expect(standardTitel("kickoff", "2026-12-15")).toBe("Kick-off 2027");
    expect(standardTitel("quartal", "2027-04-02")).toBe(
      "Quartalsreview Q2 2027",
    );
  });
});

describe("Datei und Maßnahmen", () => {
  const a = gespraechAus(
    {
      id: id(1),
      datum: "2027-01-12",
      art: "okr_check",
      massnahmen: [
        { id: id(5), text: "überfällig", termin: "2027-01-20" },
        { id: id(6), text: "ohne Termin" },
        { id: id(7), text: "erledigt", erledigt: true },
      ],
    },
    JETZT,
  );
  const b = gespraechAus(
    {
      id: id(2),
      datum: "2027-02-09",
      art: "okr_check",
      massnahmen: [{ id: id(8), text: "später", termin: "2027-03-01" }],
    },
    JETZT,
  );

  it("setzt, ersetzt und entfernt Gespräche", () => {
    let d = gespraechSetzen({ gespraeche: [] }, a);
    d = gespraechSetzen(d, b);
    d = gespraechSetzen(d, { ...a, titel: "neu" });
    expect(d.gespraeche.map((g) => g.titel)).toEqual(["neu", b.titel]);
    expect(gespraechEntfernen(d, id(1)).gespraeche).toHaveLength(1);
    expect(sortiert(d.gespraeche)[0].id).toBe(id(2));
  });

  it("liest die Datei robust", () => {
    expect(gespraecheAusText("kaputt").gespraeche).toEqual([]);
    const t = JSON.stringify({ gespraeche: [a, { ohne: "datum" }] });
    expect(gespraecheAusText(t).gespraeche).toHaveLength(1);
  });

  it("listet offene Maßnahmen nach Termin, überfällige markiert", () => {
    const o = offeneMassnahmen([a, b], "2027-02-10");
    expect(o.map((m) => m.text)).toEqual([
      "überfällig",
      "später",
      "ohne Termin",
    ]);
    expect(o[0].ueberfaellig).toBe(true);
    expect(o[1].ueberfaellig).toBe(false);
  });

  it("hakt Maßnahmen ab", () => {
    const g = massnahmeAendern(a, id(5), { erledigt: true }, JETZT);
    expect(g.massnahmen[0].erledigt).toBe(true);
    expect(() =>
      massnahmeAendern(a, id(9), { erledigt: true }, JETZT),
    ).toThrow();
  });

  it("baut ein Protokoll als Text", () => {
    const t = protokollText(a, {
      objectives: new Map(),
      keyResults: new Map(),
    });
    expect(t).toContain("OKR-Check Januar 2027");
    expect(t).toContain("[ ] überfällig (bis 20.01.2027)");
    expect(t).toContain("[x] erledigt");
  });
});

describe("Anhänge", () => {
  it("übernimmt nur Anhänge im OKR-Ordner und säubert Dateinamen", async () => {
    const { anhangDateiname } = await import("./gespraeche");
    const g = gespraechAus(
      {
        datum: "2026-12-15",
        anhaenge: [
          { pfad: "okr/gespraeche/x/1-a.docx", name: "a.docx", groesse: 10 },
          { pfad: "anderswo/b.pdf", name: "b.pdf" },
        ],
      },
      JETZT,
    );
    expect(g.anhaenge.map((a) => a.name)).toEqual(["a.docx"]);
    expect(anhangDateiname("Kick-off 2027 Gesprächsvorbereitung.docx")).toBe(
      "Kick-off_2027_Gesprachsvorbereitung.docx",
    );
  });
});
