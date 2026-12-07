import { describe, expect, it } from "vitest";

import {
  alsJahresziel,
  ampel,
  krFortschritt,
  krIst,
  krSoll,
  objectiveFortschritt,
  okrVorlage,
  zahlAusEingabe,
  type Objective,
} from "./typen";

describe("OKR", () => {
  it("krFortschritt rechnet von Start zu Ziel, auch fallend", () => {
    expect(krFortschritt({ startwert: 0, zielwert: 200 }, 50)).toBe(0.25);
    expect(krFortschritt({ startwert: 26, zielwert: 16 }, 21)).toBe(0.5);
    expect(krFortschritt({ startwert: 0, zielwert: 10 }, 20)).toBe(1);
    expect(krFortschritt({ startwert: 0, zielwert: 10 }, null)).toBeNull();
  });

  it("krIst nimmt Messwert vor Handeintrag", () => {
    expect(
      krIst({ automatik: "verkaeufe", istwert: 1 }, { verkaeufe: 4 }),
    ).toBe(4);
    expect(krIst({ automatik: "verkaeufe", istwert: 1 }, null)).toBe(1);
    expect(krIst({ automatik: null, istwert: 3 }, { verkaeufe: 4 })).toBe(3);
  });

  it("krSoll nutzt Quartalsziele, sonst Jahresanteil", () => {
    const kr = { startwert: 0, zielwert: 100, quartalsziele: { q2: 30 } };
    expect(krSoll(kr, 2027, "2027-05-10", 0.36)).toBeCloseTo(0.3);
    expect(krSoll(kr, 2027, "2027-08-10", 0.6)).toBe(0.6);
    expect(krSoll(kr, 2027, "2026-12-07", 0.93)).toBe(0);
    expect(krSoll(kr, 2026, "2027-01-02", 0.01)).toBe(1);
  });

  it("ampel: geplant vor Jahresbeginn, sonst Ist gegen Soll", () => {
    expect(ampel(0.5, 0.5, false)).toBe("geplant");
    expect(ampel(0.5, 0.5, true)).toBe("auf_kurs");
    expect(ampel(0.35, 0.5, true)).toBe("gefaehrdet");
    expect(ampel(0.1, 0.5, true)).toBe("kritisch");
    expect(ampel(0.7, 1, true)).toBe("auf_kurs");
    expect(ampel(null, 0.5, true)).toBe("offen");
  });

  it("objectiveFortschritt mittelt die KRs", () => {
    const o = {
      keyResults: [
        { startwert: 0, zielwert: 10, istwert: 5, automatik: null },
        { startwert: 0, zielwert: 10, istwert: null, automatik: null },
      ],
    } as unknown as Objective;
    expect(objectiveFortschritt(o, null)).toBe(0.25);
  });

  it("zahlAusEingabe liest deutsche Zahlen", () => {
    expect(zahlAusEingabe("1.250.000")).toBe(1_250_000);
    expect(zahlAusEingabe("12,5")).toBe(12.5);
    expect(zahlAusEingabe("80 %")).toBe(80);
    expect(zahlAusEingabe("")).toBeNull();
  });

  it("Vorlage übernimmt die Jahresziele und koppelt sie an die Übersicht", () => {
    const v = okrVorlage({
      provision_netto: 600_000,
      verkaeufe: 12,
      neue_mandate: 40,
    });
    expect(v).toHaveLength(4);
    expect(v[0].keyResults[0]).toMatchObject({
      automatik: "provision_netto",
      zielwert: 600_000,
    });
    expect(alsJahresziel("neue_mandate")).toBe("neue_mandate");
    expect(alsJahresziel("runway_monate")).toBeNull();
  });
});
