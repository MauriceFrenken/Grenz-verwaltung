import { describe, expect, it } from "vitest";

import {
  dateiAusText,
  jahrVonObjective,
  keyResultAendern,
  keyResultEntfernen,
  keyResultSetzen,
  leereDatei,
  objectiveEntfernen,
  objectiveSetzen,
  objectivesDesJahres,
} from "./datei";

const o = (id: string, jahr = 2027) => ({
  id,
  jahr,
  titel: `O ${id}`,
  beschreibung: null,
  verantwortlich: null,
  themenfeld: null,
});
const kr = (id: string, objectiveId: string) => ({
  id,
  objectiveId,
  titel: `KR ${id}`,
  einheit: "anzahl" as const,
  automatik: null,
  startwert: 0,
  zielwert: 10,
  istwert: null,
  quartalsziele: {},
  verantwortlich: null,
  konfidenz: null,
  notiz: null,
});

describe("OKR-Ersatzdatei", () => {
  it("legt an, ändert, sortiert und löscht", () => {
    let d = leereDatei();
    d = objectiveSetzen(d, o("a"));
    d = objectiveSetzen(d, o("b"));
    d = objectiveSetzen(d, o("c", 2026));
    d = keyResultSetzen(d, kr("k1", "a"));
    d = keyResultSetzen(d, kr("k2", "a"));
    d = keyResultSetzen(d, { ...kr("k1", "a"), titel: "neu" });
    const j27 = objectivesDesJahres(d, 2027);
    expect(j27.map((x) => x.id)).toEqual(["a", "b"]);
    expect(
      j27[0].keyResults.map((k) => [k.id, k.titel, k.reihenfolge]),
    ).toEqual([
      ["k1", "neu", 1],
      ["k2", "KR k2", 2],
    ]);
    d = keyResultAendern(d, "k2", { istwert: 4 });
    expect(objectivesDesJahres(d, 2027)[0].keyResults[1].istwert).toBe(4);
    d = keyResultEntfernen(d, "k1");
    d = objectiveEntfernen(d, "b");
    expect(
      objectivesDesJahres(d, 2027).map((x) => x.keyResults.length),
    ).toEqual([1]);
    expect(jahrVonObjective(d, "c")).toBe(2026);
  });

  it("KR ohne Objective wird abgelehnt, kaputte Datei ist leer", () => {
    expect(() => keyResultSetzen(leereDatei(), kr("k", "x"))).toThrow();
    expect(dateiAusText("{kaputt")).toEqual(leereDatei());
  });
});
