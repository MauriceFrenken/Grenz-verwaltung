/** Server-Funktionen für Ziele & OKR (Tabellen okr_*). Schreiben nur mit Schreibrecht. */

import { createServerFn } from "@tanstack/react-start";

import {
  createServiceRoleClient,
  pruefeAufrufer,
  tokenAus,
} from "@/lib/server/aufrufer";
import { STANDARD_ZIELE } from "@/lib/ziele/typen";

import {
  dateiAusText,
  jahrVonObjective,
  keyResultAendern,
  keyResultEntfernen,
  keyResultSetzen,
  objectiveEntfernen,
  objectiveSetzen,
  objectivesDesJahres,
  OKR_DATEI_BUCKET,
  OKR_DATEI_PFAD,
  type OkrDatei,
} from "./datei";
import {
  alsJahresziel,
  istOkrAutomatik,
  istOkrEinheit,
  okrVorlage,
  QUARTALE,
  type KeyResult,
  type Objective,
  type OkrDto,
  type Quartal,
} from "./typen";

export type { OkrDto };

const FEHLT_HINWEIS =
  "Die Tabellen für OKR sind noch nicht angelegt (Migration 20261207100000_okr im SQL Editor ausführen).";

function fehlt(message: string): boolean {
  return (
    /okr_/.test(message) &&
    /does not exist|schema cache|could not find/i.test(message)
  );
}
function pruefe(r: { error: { message: string } | null }): void {
  if (r.error)
    throw new Error(fehlt(r.error.message) ? FEHLT_HINWEIS : r.error.message);
}

type Admin = ReturnType<typeof createServiceRoleClient>;

/** true, wenn die Tabellen okr_* angelegt sind; sonst arbeitet OKR mit der JSON-Datei. */
async function tabellenDa(admin: Admin): Promise<boolean> {
  const r = await admin.from("okr_objectives").select("id").limit(1);
  if (!r.error) return true;
  if (fehlt(r.error.message)) return false;
  throw new Error(r.error.message);
}

async function dateiLaden(admin: Admin): Promise<OkrDatei | null> {
  const r = await admin.storage.from(OKR_DATEI_BUCKET).download(OKR_DATEI_PFAD);
  if (r.error || !r.data) return null;
  return dateiAusText(await r.data.text());
}

async function dateiSpeichern(admin: Admin, d: OkrDatei): Promise<void> {
  const r = await admin.storage
    .from(OKR_DATEI_BUCKET)
    .upload(OKR_DATEI_PFAD, JSON.stringify(d), {
      upsert: true,
      contentType: "application/json",
    });
  if (r.error)
    throw new Error(`OKR konnten nicht gespeichert werden: ${r.error.message}`);
}

/** Datei laden, ändern, speichern (Ersatzspeicher ohne Tabellen). */
async function dateiAendern(
  admin: Admin,
  aendern: (d: OkrDatei) => OkrDatei,
): Promise<OkrDatei> {
  const neu = aendern((await dateiLaden(admin)) ?? dateiAusText(null));
  await dateiSpeichern(admin, neu);
  return neu;
}

/** Inhalt der Ersatzdatei einmalig in die Tabellen übernehmen, danach Datei umbenennen. */
async function dateiUebernehmen(admin: Admin): Promise<void> {
  const d = await dateiLaden(admin);
  if (!d) return;
  if (d.objectives.length) {
    pruefe(
      await admin.from("okr_objectives").upsert(
        d.objectives.map((o) => ({
          id: o.id,
          jahr: o.jahr,
          titel: o.titel,
          beschreibung: o.beschreibung,
          verantwortlich: o.verantwortlich,
          themenfeld: o.themenfeld,
          reihenfolge: o.reihenfolge,
        })),
      ),
    );
    const krs = d.objectives.flatMap((o) => o.keyResults);
    if (krs.length)
      pruefe(
        await admin.from("okr_key_results").upsert(
          krs.map((k) => ({
            id: k.id,
            objective_id: k.objectiveId,
            titel: k.titel,
            einheit: k.einheit,
            automatik: k.automatik,
            startwert: k.startwert,
            zielwert: k.zielwert,
            istwert: k.istwert,
            quartalsziele: k.quartalsziele,
            verantwortlich: k.verantwortlich,
            konfidenz: k.konfidenz,
            notiz: k.notiz,
            reihenfolge: k.reihenfolge,
          })),
        ),
      );
  }
  const rueck = Object.entries(d.rueckblick);
  if (rueck.length)
    pruefe(
      await admin.from("okr_rueckblick").upsert(
        rueck.map(([jahr, r]) => ({
          jahr: Number(jahr),
          gut: r.gut || null,
          schlecht: r.schlecht || null,
          konsequenzen: r.konsequenzen || null,
        })),
      ),
    );
  await admin.storage
    .from(OKR_DATEI_BUCKET)
    .move(OKR_DATEI_PFAD, `okr/uebernommen-${Date.now()}.json`);
}

/** Automatisch gemessene Jahresziele gleich in die Übersicht übernehmen. */
async function jahreszielUebernehmen(
  admin: Admin,
  jahr: number,
  automatik: string | null,
  zielwert: number,
  userId: string,
): Promise<void> {
  const kennzahl = alsJahresziel(
    automatik as Parameters<typeof alsJahresziel>[0],
  );
  if (!kennzahl) return;
  await admin.from("unternehmensziele").upsert({
    jahr,
    kennzahl,
    zielwert,
    gesetzt_von: userId === "cron" ? null : userId,
    gesetzt_am: new Date().toISOString(),
  });
}

function jahrAus(wert: unknown): number {
  const j = Number(wert);
  return Number.isInteger(j) && j > 2000 && j < 2100
    ? j
    : new Date().getFullYear() + 1;
}
function textAus(wert: unknown, max = 2000): string | null {
  if (typeof wert !== "string") return null;
  const t = wert.trim().slice(0, max);
  return t || null;
}
function zahlAus(wert: unknown): number | null {
  if (wert == null || wert === "") return null;
  const n = Number(wert);
  return Number.isFinite(n) ? n : null;
}
function idAus(wert: unknown): string | null {
  return typeof wert === "string" && /^[0-9a-f-]{36}$/i.test(wert)
    ? wert
    : null;
}

function krAusZeile(z: Record<string, unknown>): KeyResult {
  const q = (z.quartalsziele ?? {}) as Record<string, unknown>;
  const quartalsziele: Partial<Record<Quartal, number>> = {};
  for (const k of QUARTALE) {
    const n = zahlAus(q[k]);
    if (n != null) quartalsziele[k] = n;
  }
  return {
    id: String(z.id),
    objectiveId: String(z.objective_id),
    titel: String(z.titel),
    einheit: istOkrEinheit(z.einheit) ? z.einheit : "anzahl",
    automatik: istOkrAutomatik(z.automatik) ? z.automatik : null,
    startwert: zahlAus(z.startwert) ?? 0,
    zielwert: zahlAus(z.zielwert) ?? 0,
    istwert: zahlAus(z.istwert),
    quartalsziele,
    verantwortlich: textAus(z.verantwortlich),
    konfidenz: zahlAus(z.konfidenz),
    notiz: textAus(z.notiz),
    reihenfolge: zahlAus(z.reihenfolge) ?? 0,
  };
}

export const okrLadenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => ({
    supabaseAccessToken: tokenAus(data),
    jahr: jahrAus((data as { jahr?: unknown } | null)?.jahr),
  }))
  .handler(async ({ data }): Promise<OkrDto> => {
    await pruefeAufrufer(data.supabaseAccessToken);
    const admin = createServiceRoleClient();
    if (!(await tabellenDa(admin))) {
      const d = (await dateiLaden(admin)) ?? dateiAusText(null);
      return {
        jahr: data.jahr,
        tabelle: true,
        speicher: "datei",
        objectives: objectivesDesJahres(d, data.jahr),
        rueckblick: d.rueckblick[String(data.jahr)] ?? null,
      };
    }
    await dateiUebernehmen(admin);
    const [obj, rueck] = await Promise.all([
      admin
        .from("okr_objectives")
        .select(
          "id, jahr, titel, beschreibung, verantwortlich, themenfeld, reihenfolge, erstellt_am",
        )
        .eq("jahr", data.jahr)
        .order("reihenfolge")
        .order("erstellt_am"),
      admin
        .from("okr_rueckblick")
        .select("gut, schlecht, konsequenzen")
        .eq("jahr", data.jahr)
        .maybeSingle(),
    ]);
    if (obj.error) {
      if (fehlt(obj.error.message))
        return {
          jahr: data.jahr,
          tabelle: false,
          speicher: "tabelle",
          objectives: [],
          rueckblick: null,
        };
      throw new Error(obj.error.message);
    }
    const ids = (obj.data ?? []).map((o) => String(o.id));
    const krs = ids.length
      ? await admin
          .from("okr_key_results")
          .select("*")
          .in("objective_id", ids)
          .order("reihenfolge")
      : { data: [], error: null };
    pruefe(krs);
    const jeObjective = new Map<string, KeyResult[]>();
    for (const z of (krs.data ?? []) as Record<string, unknown>[]) {
      const kr = krAusZeile(z);
      jeObjective.set(kr.objectiveId, [
        ...(jeObjective.get(kr.objectiveId) ?? []),
        kr,
      ]);
    }
    const objectives: Objective[] = (obj.data ?? []).map((o) => ({
      id: String(o.id),
      jahr: Number(o.jahr),
      titel: String(o.titel),
      beschreibung: textAus(o.beschreibung),
      verantwortlich: textAus(o.verantwortlich),
      themenfeld: textAus(o.themenfeld),
      reihenfolge: Number(o.reihenfolge) || 0,
      keyResults: jeObjective.get(String(o.id)) ?? [],
    }));
    const r = rueck.error ? null : rueck.data;
    return {
      jahr: data.jahr,
      tabelle: true,
      speicher: "tabelle",
      objectives,
      rueckblick: r
        ? {
            gut: r.gut ?? "",
            schlecht: r.schlecht ?? "",
            konsequenzen: r.konsequenzen ?? "",
          }
        : null,
    };
  });

type ObjectiveEingabe = {
  supabaseAccessToken: string;
  id: string | null;
  jahr: number;
  titel: string;
  beschreibung: string | null;
  verantwortlich: string | null;
  themenfeld: string | null;
  reihenfolge: number | null;
};

export const objectiveSpeichernFn = createServerFn({ method: "POST" })
  .validator((data: unknown): ObjectiveEingabe => {
    const d = (data ?? {}) as Record<string, unknown>;
    const titel = textAus(d.titel, 300);
    if (!titel) throw new Error("Bitte einen Titel für das Objective angeben.");
    return {
      supabaseAccessToken: tokenAus(data),
      id: idAus(d.id),
      jahr: jahrAus(d.jahr),
      titel,
      beschreibung: textAus(d.beschreibung),
      verantwortlich: textAus(d.verantwortlich, 200),
      themenfeld: textAus(d.themenfeld, 100),
      reihenfolge: zahlAus(d.reihenfolge),
    };
  })
  .handler(async ({ data }): Promise<{ id: string }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    if (!(await tabellenDa(admin))) {
      const id = data.id ?? crypto.randomUUID();
      await dateiAendern(admin, (d) =>
        objectiveSetzen(d, {
          id,
          jahr: data.id
            ? (jahrVonObjective(d, data.id) ?? data.jahr)
            : data.jahr,
          titel: data.titel,
          beschreibung: data.beschreibung,
          verantwortlich: data.verantwortlich,
          themenfeld: data.themenfeld,
          ...(data.reihenfolge != null
            ? { reihenfolge: data.reihenfolge }
            : {}),
        }),
      );
      return { id };
    }
    const felder = {
      titel: data.titel,
      beschreibung: data.beschreibung,
      verantwortlich: data.verantwortlich,
      themenfeld: data.themenfeld,
      geaendert_am: new Date().toISOString(),
    };
    if (data.id) {
      const r = await admin
        .from("okr_objectives")
        .update(felder)
        .eq("id", data.id);
      pruefe(r);
      return { id: data.id };
    }
    let reihenfolge = data.reihenfolge;
    if (reihenfolge == null) {
      const letzte = await admin
        .from("okr_objectives")
        .select("reihenfolge")
        .eq("jahr", data.jahr)
        .order("reihenfolge", { ascending: false })
        .limit(1);
      pruefe(letzte);
      reihenfolge = (Number(letzte.data?.[0]?.reihenfolge) || 0) + 1;
    }
    const r = await admin
      .from("okr_objectives")
      .insert({
        ...felder,
        jahr: data.jahr,
        reihenfolge,
        erstellt_von: aufrufer.userId === "cron" ? null : aufrufer.userId,
      })
      .select("id")
      .single();
    pruefe(r);
    return { id: String(r.data!.id) };
  });

export const objectiveLoeschenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const id = idAus((data as { id?: unknown } | null)?.id);
    if (!id) throw new Error("Objective fehlt.");
    return { supabaseAccessToken: tokenAus(data), id };
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await pruefeAufrufer(data.supabaseAccessToken, "schreiben");
    const admin = createServiceRoleClient();
    if (!(await tabellenDa(admin))) {
      await dateiAendern(admin, (d) => objectiveEntfernen(d, data.id));
      return { ok: true };
    }
    const r = await admin.from("okr_objectives").delete().eq("id", data.id);
    pruefe(r);
    return { ok: true };
  });

type KrEingabe = {
  supabaseAccessToken: string;
  id: string | null;
  objectiveId: string;
  titel: string;
  einheit: string;
  automatik: string | null;
  startwert: number;
  zielwert: number;
  istwert: number | null;
  quartalsziele: Partial<Record<Quartal, number>>;
  verantwortlich: string | null;
  konfidenz: number | null;
  notiz: string | null;
};

export const keyResultSpeichernFn = createServerFn({ method: "POST" })
  .validator((data: unknown): KrEingabe => {
    const d = (data ?? {}) as Record<string, unknown>;
    const objectiveId = idAus(d.objectiveId);
    if (!objectiveId) throw new Error("Objective fehlt.");
    const titel = textAus(d.titel, 300);
    if (!titel) throw new Error("Bitte das Key Result benennen.");
    const zielwert = zahlAus(d.zielwert);
    if (zielwert == null) throw new Error("Bitte einen Zielwert angeben.");
    const konfidenz = zahlAus(d.konfidenz);
    const q = (d.quartalsziele ?? {}) as Record<string, unknown>;
    const quartalsziele: Partial<Record<Quartal, number>> = {};
    for (const k of QUARTALE) {
      const n = zahlAus(q[k]);
      if (n != null) quartalsziele[k] = n;
    }
    return {
      supabaseAccessToken: tokenAus(data),
      id: idAus(d.id),
      objectiveId,
      titel,
      einheit: istOkrEinheit(d.einheit) ? d.einheit : "anzahl",
      automatik: istOkrAutomatik(d.automatik) ? d.automatik : null,
      startwert: zahlAus(d.startwert) ?? 0,
      zielwert,
      istwert: zahlAus(d.istwert),
      quartalsziele,
      verantwortlich: textAus(d.verantwortlich, 200),
      konfidenz:
        konfidenz == null
          ? null
          : Math.min(10, Math.max(1, Math.round(konfidenz))),
      notiz: textAus(d.notiz),
    };
  })
  .handler(async ({ data }): Promise<{ id: string }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    if (!(await tabellenDa(admin))) {
      const id = data.id ?? crypto.randomUUID();
      const neu = await dateiAendern(admin, (d) =>
        keyResultSetzen(d, {
          id,
          objectiveId: data.objectiveId,
          titel: data.titel,
          einheit: data.einheit as KeyResult["einheit"],
          automatik: data.automatik as KeyResult["automatik"],
          startwert: data.startwert,
          zielwert: data.zielwert,
          istwert: data.automatik ? null : data.istwert,
          quartalsziele: data.quartalsziele,
          verantwortlich: data.verantwortlich,
          konfidenz: data.konfidenz,
          notiz: data.notiz,
        }),
      );
      const jahr = jahrVonObjective(neu, data.objectiveId);
      if (jahr != null)
        await jahreszielUebernehmen(
          admin,
          jahr,
          data.automatik,
          data.zielwert,
          aufrufer.userId,
        );
      return { id };
    }
    const objective = await admin
      .from("okr_objectives")
      .select("jahr")
      .eq("id", data.objectiveId)
      .single();
    pruefe(objective);
    const felder = {
      objective_id: data.objectiveId,
      titel: data.titel,
      einheit: data.einheit,
      automatik: data.automatik,
      startwert: data.startwert,
      zielwert: data.zielwert,
      istwert: data.automatik ? null : data.istwert,
      quartalsziele: data.quartalsziele,
      verantwortlich: data.verantwortlich,
      konfidenz: data.konfidenz,
      notiz: data.notiz,
      geaendert_am: new Date().toISOString(),
    };
    let id = data.id;
    if (id) {
      pruefe(await admin.from("okr_key_results").update(felder).eq("id", id));
    } else {
      const anzahl = await admin
        .from("okr_key_results")
        .select("id", { count: "exact", head: true })
        .eq("objective_id", data.objectiveId);
      const r = await admin
        .from("okr_key_results")
        .insert({ ...felder, reihenfolge: (anzahl.count ?? 0) + 1 })
        .select("id")
        .single();
      pruefe(r);
      id = String(r.data!.id);
    }
    await jahreszielUebernehmen(
      admin,
      Number(objective.data!.jahr),
      data.automatik,
      data.zielwert,
      aufrufer.userId,
    );
    return { id };
  });

export const keyResultLoeschenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const id = idAus((data as { id?: unknown } | null)?.id);
    if (!id) throw new Error("Key Result fehlt.");
    return { supabaseAccessToken: tokenAus(data), id };
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await pruefeAufrufer(data.supabaseAccessToken, "schreiben");
    const admin = createServiceRoleClient();
    if (!(await tabellenDa(admin))) {
      await dateiAendern(admin, (d) => keyResultEntfernen(d, data.id));
      return { ok: true };
    }
    const r = await admin.from("okr_key_results").delete().eq("id", data.id);
    pruefe(r);
    return { ok: true };
  });

/** Schnelles Fortschreiben im Workshop/Check-in: Ist und Konfidenz eines KR. */
export const keyResultIstFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const d = (data ?? {}) as Record<string, unknown>;
    const id = idAus(d.id);
    if (!id) throw new Error("Key Result fehlt.");
    const konfidenz = zahlAus(d.konfidenz);
    return {
      supabaseAccessToken: tokenAus(data),
      id,
      istwert: zahlAus(d.istwert),
      konfidenz:
        konfidenz == null
          ? null
          : Math.min(10, Math.max(1, Math.round(konfidenz))),
    };
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await pruefeAufrufer(data.supabaseAccessToken, "schreiben");
    const admin = createServiceRoleClient();
    if (!(await tabellenDa(admin))) {
      await dateiAendern(admin, (d) =>
        keyResultAendern(d, data.id, {
          istwert: data.istwert,
          konfidenz: data.konfidenz,
        }),
      );
      return { ok: true };
    }
    const r = await admin
      .from("okr_key_results")
      .update({
        istwert: data.istwert,
        konfidenz: data.konfidenz,
        geaendert_am: new Date().toISOString(),
      })
      .eq("id", data.id);
    pruefe(r);
    return { ok: true };
  });

export const rueckblickSpeichernFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const d = (data ?? {}) as Record<string, unknown>;
    return {
      supabaseAccessToken: tokenAus(data),
      jahr: jahrAus(d.jahr),
      gut: textAus(d.gut, 10_000),
      schlecht: textAus(d.schlecht, 10_000),
      konsequenzen: textAus(d.konsequenzen, 10_000),
    };
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    if (!(await tabellenDa(admin))) {
      await dateiAendern(admin, (d) => ({
        ...d,
        rueckblick: {
          ...d.rueckblick,
          [String(data.jahr)]: {
            gut: data.gut ?? "",
            schlecht: data.schlecht ?? "",
            konsequenzen: data.konsequenzen ?? "",
          },
        },
      }));
      return { ok: true };
    }
    const r = await admin.from("okr_rueckblick").upsert({
      jahr: data.jahr,
      gut: data.gut,
      schlecht: data.schlecht,
      konsequenzen: data.konsequenzen,
      geaendert_von: aufrufer.userId === "cron" ? null : aufrufer.userId,
      geaendert_am: new Date().toISOString(),
    });
    pruefe(r);
    return { ok: true };
  });

/** Fügt den Startvorschlag (4 Objectives) ein; Jahresziele aus unternehmensziele. */
export const okrVorlageEinfuegenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => ({
    supabaseAccessToken: tokenAus(data),
    jahr: jahrAus((data as { jahr?: unknown } | null)?.jahr),
  }))
  .handler(async ({ data }): Promise<{ anzahl: number }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    const ziele = await admin
      .from("unternehmensziele")
      .select("kennzahl, zielwert")
      .eq("jahr", data.jahr);
    const std = STANDARD_ZIELE[data.jahr] ??
      STANDARD_ZIELE[2027] ?? {
        provision_netto: 500_000,
        verkaeufe: 10,
        neue_mandate: 36,
      };
    const werte = { ...std };
    for (const z of ziele.data ?? []) {
      const n = Number(z.zielwert);
      if (z.kennzahl in werte && Number.isFinite(n))
        werte[z.kennzahl as keyof typeof werte] = n;
    }
    const vorlage = okrVorlage(werte);
    if (!(await tabellenDa(admin))) {
      await dateiAendern(admin, (d) => {
        let neu = d;
        for (const o of vorlage) {
          const id = crypto.randomUUID();
          neu = objectiveSetzen(neu, {
            id,
            jahr: data.jahr,
            titel: o.titel,
            beschreibung: o.beschreibung,
            verantwortlich: o.verantwortlich,
            themenfeld: o.themenfeld,
          });
          for (const kr of o.keyResults)
            neu = keyResultSetzen(neu, {
              ...kr,
              id: crypto.randomUUID(),
              objectiveId: id,
              istwert: null,
              konfidenz: null,
              notiz: null,
            });
        }
        return neu;
      });
      return { anzahl: vorlage.length };
    }
    const vorhanden = await admin
      .from("okr_objectives")
      .select("id", { count: "exact", head: true })
      .eq("jahr", data.jahr);
    pruefe(vorhanden);
    const start = vorhanden.count ?? 0;
    for (const [i, o] of vorlage.entries()) {
      const r = await admin
        .from("okr_objectives")
        .insert({
          jahr: data.jahr,
          titel: o.titel,
          beschreibung: o.beschreibung,
          themenfeld: o.themenfeld,
          verantwortlich: o.verantwortlich,
          reihenfolge: start + i + 1,
          erstellt_von: aufrufer.userId === "cron" ? null : aufrufer.userId,
        })
        .select("id")
        .single();
      pruefe(r);
      const krs = await admin.from("okr_key_results").insert(
        o.keyResults.map((kr, j) => ({
          objective_id: r.data!.id,
          titel: kr.titel,
          einheit: kr.einheit,
          automatik: kr.automatik,
          startwert: kr.startwert,
          zielwert: kr.zielwert,
          quartalsziele: kr.quartalsziele,
          reihenfolge: j + 1,
        })),
      );
      pruefe(krs);
    }
    return { anzahl: vorlage.length };
  });
