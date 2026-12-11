/** Server-Funktionen für Gesprächsnotizen zu Ziele & OKR (Tabelle okr_gespraeche oder Ersatzdatei). */

import { createServerFn } from "@tanstack/react-start";

import { TrelloApi, trelloKonfig } from "@/lib/aufgaben/trello-api";
import {
  createServiceRoleClient,
  pruefeAufrufer,
  tokenAus,
} from "@/lib/server/aufrufer";

import { OKR_DATEI_BUCKET } from "./datei";
import {
  ANHANG_MAX_BYTES,
  anhangDateiname,
  anhangOrdner,
  artLabel,
  datumDe,
  GESPRAECHE_DATEI_PFAD,
  gespraechAus,
  gespraechEntfernen,
  gespraecheAusText,
  gespraechSetzen,
  massnahmeAendern,
  sortiert,
  type Anhang,
  type Gespraech,
  type GespraecheDatei,
  type GespraecheDto,
} from "./gespraeche";

export type { GespraecheDto };

type Admin = ReturnType<typeof createServiceRoleClient>;

const TABELLE = "okr_gespraeche";
const SPALTEN =
  "id, datum, art, titel, teilnehmer, agenda, notizen, entscheidungen, massnahmen, objective_ids, anhaenge, geaendert_am";

function fehlt(message: string): boolean {
  return (
    /okr_gespraeche/.test(message) &&
    /does not exist|schema cache|could not find/i.test(message)
  );
}

async function tabelleDa(admin: Admin): Promise<boolean> {
  const r = await admin.from(TABELLE).select("id").limit(1);
  if (!r.error) return true;
  if (fehlt(r.error.message)) return false;
  throw new Error(r.error.message);
}

async function dateiLaden(admin: Admin): Promise<GespraecheDatei | null> {
  const r = await admin.storage
    .from(OKR_DATEI_BUCKET)
    .download(GESPRAECHE_DATEI_PFAD);
  if (r.error || !r.data) return null;
  return gespraecheAusText(await r.data.text());
}

async function dateiSpeichern(admin: Admin, d: GespraecheDatei) {
  const r = await admin.storage
    .from(OKR_DATEI_BUCKET)
    .upload(GESPRAECHE_DATEI_PFAD, JSON.stringify(d), {
      upsert: true,
      contentType: "application/json",
    });
  if (r.error)
    throw new Error(
      `Gesprächsnotiz konnte nicht gespeichert werden: ${r.error.message}`,
    );
}

function zeile(g: Gespraech) {
  return {
    id: g.id,
    datum: g.datum,
    art: g.art,
    titel: g.titel,
    teilnehmer: g.teilnehmer,
    agenda: g.agenda,
    notizen: g.notizen,
    entscheidungen: g.entscheidungen,
    massnahmen: g.massnahmen,
    objective_ids: g.objectiveIds,
    anhaenge: g.anhaenge,
    geaendert_am: g.geaendertAm,
  };
}

function ausZeile(z: Record<string, unknown>): Gespraech {
  return gespraechAus(
    {
      ...z,
      objectiveIds: z.objective_ids,
      geaendertAm: z.geaendert_am,
    },
    new Date().toISOString(),
  );
}

/** Inhalt der Ersatzdatei einmalig in die Tabelle übernehmen, danach Datei umbenennen. */
async function dateiUebernehmen(admin: Admin): Promise<void> {
  const d = await dateiLaden(admin);
  if (!d) return;
  if (d.gespraeche.length) {
    const r = await admin.from(TABELLE).upsert(d.gespraeche.map(zeile));
    if (r.error) throw new Error(r.error.message);
  }
  await admin.storage
    .from(OKR_DATEI_BUCKET)
    .move(
      GESPRAECHE_DATEI_PFAD,
      `okr/gespraeche-uebernommen-${Date.now()}.json`,
    );
}

async function einesLaden(admin: Admin, id: string): Promise<Gespraech> {
  if (!(await tabelleDa(admin))) {
    const g = (await dateiLaden(admin))?.gespraeche.find((x) => x.id === id);
    if (!g) throw new Error("Gesprächsnotiz nicht gefunden.");
    return g;
  }
  const r = await admin.from(TABELLE).select(SPALTEN).eq("id", id).single();
  if (r.error) throw new Error(r.error.message);
  return ausZeile(r.data as Record<string, unknown>);
}

async function speichern(
  admin: Admin,
  g: Gespraech,
  userId: string,
): Promise<void> {
  if (!(await tabelleDa(admin))) {
    const d = (await dateiLaden(admin)) ?? { gespraeche: [] };
    await dateiSpeichern(admin, gespraechSetzen(d, g));
    return;
  }
  const neu = await admin.from(TABELLE).select("id").eq("id", g.id);
  const r = await admin.from(TABELLE).upsert({
    ...zeile(g),
    ...(neu.data?.length
      ? {}
      : { erstellt_von: userId === "cron" ? null : userId }),
  });
  if (r.error) throw new Error(r.error.message);
}

function idAus(wert: unknown): string | null {
  return typeof wert === "string" && /^[0-9a-f-]{36}$/i.test(wert)
    ? wert
    : null;
}

export const gespraecheLadenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => ({ supabaseAccessToken: tokenAus(data) }))
  .handler(async ({ data }): Promise<GespraecheDto> => {
    await pruefeAufrufer(data.supabaseAccessToken);
    const admin = createServiceRoleClient();
    const trello = trelloKonfig() != null;
    if (!(await tabelleDa(admin))) {
      const d = (await dateiLaden(admin)) ?? { gespraeche: [] };
      return { speicher: "datei", trello, gespraeche: sortiert(d.gespraeche) };
    }
    await dateiUebernehmen(admin);
    const r = await admin
      .from(TABELLE)
      .select(SPALTEN)
      .order("datum", { ascending: false })
      .limit(500);
    if (r.error) throw new Error(r.error.message);
    return {
      speicher: "tabelle",
      trello,
      gespraeche: sortiert(
        (r.data ?? []).map((z) => ausZeile(z as Record<string, unknown>)),
      ),
    };
  });

export const gespraechSpeichernFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => ({
    supabaseAccessToken: tokenAus(data),
    gespraech: gespraechAus(
      { ...((data as { gespraech?: object } | null)?.gespraech ?? {}) },
      new Date().toISOString(),
    ),
  }))
  .handler(async ({ data }): Promise<{ id: string }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    // Anhänge verwaltet nur der Server; vorhandene beim Bearbeiten behalten.
    const alt = await einesLaden(admin, data.gespraech.id).catch(() => null);
    const g = {
      ...data.gespraech,
      anhaenge: alt?.anhaenge ?? [],
      geaendertAm: new Date().toISOString(),
    };
    await speichern(admin, g, aufrufer.userId);
    return { id: g.id };
  });

export const gespraechLoeschenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const id = idAus((data as { id?: unknown } | null)?.id);
    if (!id) throw new Error("Gesprächsnotiz fehlt.");
    return { supabaseAccessToken: tokenAus(data), id };
  })
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await pruefeAufrufer(data.supabaseAccessToken, "schreiben");
    const admin = createServiceRoleClient();
    const alt = await einesLaden(admin, data.id).catch(() => null);
    if (alt?.anhaenge.length)
      await admin.storage
        .from(OKR_DATEI_BUCKET)
        .remove(alt.anhaenge.map((a) => a.pfad));
    if (!(await tabelleDa(admin))) {
      const d = (await dateiLaden(admin)) ?? { gespraeche: [] };
      await dateiSpeichern(admin, gespraechEntfernen(d, data.id));
      return { ok: true };
    }
    const r = await admin.from(TABELLE).delete().eq("id", data.id);
    if (r.error) throw new Error(r.error.message);
    return { ok: true };
  });

type MassnahmeEingabe = {
  supabaseAccessToken: string;
  gespraechId: string;
  massnahmeId: string;
};
function massnahmeEingabe(data: unknown): MassnahmeEingabe {
  const d = (data ?? {}) as Record<string, unknown>;
  const gespraechId = idAus(d.gespraechId);
  const massnahmeId = idAus(d.massnahmeId);
  if (!gespraechId || !massnahmeId) throw new Error("Maßnahme fehlt.");
  return { supabaseAccessToken: tokenAus(data), gespraechId, massnahmeId };
}

export const massnahmeErledigtFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => ({
    ...massnahmeEingabe(data),
    erledigt: (data as { erledigt?: unknown } | null)?.erledigt === true,
  }))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    const jetzt = new Date().toISOString();
    const g = massnahmeAendern(
      await einesLaden(admin, data.gespraechId),
      data.massnahmeId,
      { erledigt: data.erledigt },
      jetzt,
    );
    await speichern(admin, g, aufrufer.userId);
    return { ok: true };
  });

/** Legt eine Maßnahme als Karte in der ersten Liste des Trello-Boards an und merkt sich den Link. */
export const massnahmeNachTrelloFn = createServerFn({ method: "POST" })
  .validator(massnahmeEingabe)
  .handler(async ({ data }): Promise<{ url: string }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const konfig = trelloKonfig();
    if (!konfig) throw new Error("Trello ist nicht verbunden.");
    const admin = createServiceRoleClient();
    const g = await einesLaden(admin, data.gespraechId);
    const m = g.massnahmen.find((x) => x.id === data.massnahmeId);
    if (!m) throw new Error("Maßnahme nicht gefunden.");
    if (m.trelloUrl) return { url: m.trelloUrl };

    const api = new TrelloApi(konfig);
    const [listen, mitglieder] = await Promise.all([
      api.rufe<{ id: string; pos: number }[]>(
        "GET",
        `/boards/${konfig.boardId}/lists`,
        { filter: "open" },
      ),
      api.rufe<{ id: string; fullName: string }[]>(
        "GET",
        `/boards/${konfig.boardId}/members`,
      ),
    ]);
    const liste = [...listen].sort((a, b) => a.pos - b.pos)[0];
    if (!liste) throw new Error("Das Trello-Board hat keine offene Liste.");
    const owner = m.owner?.toLowerCase() ?? "";
    const mitglied = owner
      ? mitglieder.find((x) => {
          const n = x.fullName.toLowerCase();
          return n === owner || n.includes(owner) || owner.includes(n);
        })
      : undefined;
    const karte = await api.rufe<{ shortUrl?: string; url: string }>(
      "POST",
      "/cards",
      {
        idList: liste.id,
        name: m.text.slice(0, 500),
        desc: [
          `Maßnahme aus ${artLabel(g.art)} „${g.titel}“ vom ${datumDe(g.datum)} (Ziele & OKR).`,
          m.owner ? `Owner: ${m.owner}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        due: m.termin ? `${m.termin}T09:00:00.000Z` : undefined,
        idMembers: mitglied ? [mitglied.id] : undefined,
        pos: "top",
      },
    );
    const url = karte.shortUrl ?? karte.url;
    await speichern(
      admin,
      massnahmeAendern(g, m.id, { trelloUrl: url }, new Date().toISOString()),
      aufrufer.userId,
    );
    return { url };
  });

// ---------- Anhänge ----------

export const anhangHochladenFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => {
    const d = (data ?? {}) as Record<string, unknown>;
    const gespraechId = idAus(d.gespraechId);
    if (!gespraechId) throw new Error("Gesprächsnotiz fehlt.");
    const name = typeof d.name === "string" ? d.name.trim().slice(0, 300) : "";
    if (!name) throw new Error("Dateiname fehlt.");
    const base64 = typeof d.base64 === "string" ? d.base64 : "";
    if (!base64) throw new Error("Datei ist leer.");
    if (base64.length > Math.ceil((ANHANG_MAX_BYTES * 4) / 3) + 8)
      throw new Error("Datei ist größer als 3 MB.");
    const typ =
      typeof d.typ === "string" && d.typ
        ? d.typ.slice(0, 200)
        : "application/octet-stream";
    return {
      supabaseAccessToken: tokenAus(data),
      gespraechId,
      name,
      typ,
      base64,
    };
  })
  .handler(async ({ data }): Promise<{ anhang: Anhang }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    const g = await einesLaden(admin, data.gespraechId);
    const bytes = Buffer.from(data.base64, "base64");
    if (!bytes.length || bytes.length > ANHANG_MAX_BYTES)
      throw new Error("Datei ist leer oder größer als 3 MB.");
    const pfad = `${anhangOrdner(g.id)}/${Date.now()}-${anhangDateiname(data.name)}`;
    const up = await admin.storage
      .from(OKR_DATEI_BUCKET)
      .upload(pfad, bytes, { contentType: data.typ, upsert: false });
    if (up.error)
      throw new Error(
        `Anhang konnte nicht gespeichert werden: ${up.error.message}`,
      );
    const jetzt = new Date().toISOString();
    const anhang: Anhang = {
      pfad,
      name: data.name,
      groesse: bytes.length,
      typ: data.typ,
      hochgeladenAm: jetzt,
    };
    await speichern(
      admin,
      { ...g, anhaenge: [...g.anhaenge, anhang], geaendertAm: jetzt },
      aufrufer.userId,
    );
    return { anhang };
  });

function anhangEingabe(data: unknown) {
  const d = (data ?? {}) as Record<string, unknown>;
  const gespraechId = idAus(d.gespraechId);
  const pfad = typeof d.pfad === "string" ? d.pfad : "";
  if (!gespraechId || !pfad) throw new Error("Anhang fehlt.");
  return { supabaseAccessToken: tokenAus(data), gespraechId, pfad };
}

/** Kurzlebiger Download-Link für einen Anhang. */
export const anhangLinkFn = createServerFn({ method: "POST" })
  .validator(anhangEingabe)
  .handler(async ({ data }): Promise<{ url: string }> => {
    await pruefeAufrufer(data.supabaseAccessToken);
    const admin = createServiceRoleClient();
    const g = await einesLaden(admin, data.gespraechId);
    const a = g.anhaenge.find((x) => x.pfad === data.pfad);
    if (!a) throw new Error("Anhang nicht gefunden.");
    const r = await admin.storage
      .from(OKR_DATEI_BUCKET)
      .createSignedUrl(a.pfad, 600, { download: a.name });
    if (r.error || !r.data) throw new Error(r.error?.message ?? "Kein Link.");
    return { url: r.data.signedUrl };
  });

export const anhangEntfernenFn = createServerFn({ method: "POST" })
  .validator(anhangEingabe)
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const aufrufer = await pruefeAufrufer(
      data.supabaseAccessToken,
      "schreiben",
    );
    const admin = createServiceRoleClient();
    const g = await einesLaden(admin, data.gespraechId);
    if (!g.anhaenge.some((x) => x.pfad === data.pfad))
      throw new Error("Anhang nicht gefunden.");
    await admin.storage.from(OKR_DATEI_BUCKET).remove([data.pfad]);
    await speichern(
      admin,
      {
        ...g,
        anhaenge: g.anhaenge.filter((x) => x.pfad !== data.pfad),
        geaendertAm: new Date().toISOString(),
      },
      aufrufer.userId,
    );
    return { ok: true };
  });
