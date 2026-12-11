/** Reiter „Gesprächsnotizen“: Kick-off, monatliche OKR-Checks und Quartalsreviews mit Maßnahmen. */

import { useMemo, useState } from "react";
import {
  CalendarCheck,
  Copy,
  ExternalLink,
  FileText,
  Paperclip,
  X,
  Pencil,
  Plus,
  Rocket,
  Trash2,
  Trello,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Karte } from "@/features/kennzahlen/bausteine";
import { useAuth } from "@/hooks/useAuth";
import { apiFehlermeldung } from "@/lib/apiFehlermeldung";
import {
  ANHANG_MAX_BYTES,
  artLabel,
  datumDe,
  offeneMassnahmen,
  protokollText,
  type Anhang,
  type Gespraech,
  type GespraechArt,
} from "@/lib/okr/gespraeche";
import type { Objective } from "@/lib/okr/typen";
import { cn } from "@/lib/utils";

import { useLaden } from "./daten";
import { GespraechDialog } from "./GespraechDialog";

const ladeGespraeche = async (token: string) =>
  (await import("@/lib/okr/gespraeche-server-fn")).gespraecheLadenFn({
    data: { supabaseAccessToken: token },
  });

export function GespraecheReiter({
  heute,
  objectives,
}: {
  heute: string;
  /** Objectives des OKR-Jahres und des laufenden Jahres (für Bezug und KR-Auswahl). */
  objectives: Objective[];
}) {
  const { session } = useAuth();
  const token = session?.access_token ?? "";
  const [stand, setStand] = useState(0);
  const daten = useLaden(token, ladeGespraeche, [stand]);
  const neu = () => setStand((n) => n + 1);

  const [dialog, setDialog] = useState<{
    g: Gespraech | null;
    art: GespraechArt;
  } | null>(null);
  const [offenIds, setOffenIds] = useState<Set<string>>(new Set());
  const [arbeitet, setArbeitet] = useState<string | null>(null);

  const namen = useMemo(
    () => ({
      objectives: new Map(objectives.map((o) => [o.id, o.titel])),
      keyResults: new Map(
        objectives.flatMap((o) => o.keyResults.map((k) => [k.id, k.titel])),
      ),
    }),
    [objectives],
  );

  const dto = daten.daten;
  const liste = dto?.gespraeche ?? [];
  const offen = offeneMassnahmen(liste, heute);

  async function erledigt(gId: string, mId: string, wert: boolean) {
    setArbeitet(mId);
    try {
      const { massnahmeErledigtFn } =
        await import("@/lib/okr/gespraeche-server-fn");
      await massnahmeErledigtFn({
        data: {
          supabaseAccessToken: token,
          gespraechId: gId,
          massnahmeId: mId,
          erledigt: wert,
        },
      });
      neu();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setArbeitet(null);
  }

  async function nachTrello(gId: string, mId: string) {
    setArbeitet(mId);
    try {
      const { massnahmeNachTrelloFn } =
        await import("@/lib/okr/gespraeche-server-fn");
      const r = await massnahmeNachTrelloFn({
        data: {
          supabaseAccessToken: token,
          gespraechId: gId,
          massnahmeId: mId,
        },
      });
      toast.success("Trello-Karte angelegt", {
        action: {
          label: "Öffnen",
          onClick: () => window.open(r.url, "_blank"),
        },
      });
      neu();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setArbeitet(null);
  }

  async function anhangHochladen(g: Gespraech, datei: File) {
    if (datei.size > ANHANG_MAX_BYTES) {
      toast.error("Die Datei ist größer als 3 MB.");
      return;
    }
    setArbeitet(g.id);
    try {
      const puffer = new Uint8Array(await datei.arrayBuffer());
      let binaer = "";
      for (let i = 0; i < puffer.length; i += 0x8000)
        binaer += String.fromCharCode(...puffer.subarray(i, i + 0x8000));
      const { anhangHochladenFn } =
        await import("@/lib/okr/gespraeche-server-fn");
      await anhangHochladenFn({
        data: {
          supabaseAccessToken: token,
          gespraechId: g.id,
          name: datei.name,
          typ: datei.type,
          base64: btoa(binaer),
        },
      });
      toast.success("Anhang gespeichert");
      neu();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setArbeitet(null);
  }

  async function anhangOeffnen(g: Gespraech, a: Anhang) {
    // Fenster sofort öffnen, sonst blockiert der Browser das Pop-up nach dem await.
    const fenster = window.open("about:blank", "_blank");
    try {
      const { anhangLinkFn } = await import("@/lib/okr/gespraeche-server-fn");
      const r = await anhangLinkFn({
        data: { supabaseAccessToken: token, gespraechId: g.id, pfad: a.pfad },
      });
      if (fenster) fenster.location.href = r.url;
      else window.location.href = r.url;
    } catch (e) {
      fenster?.close();
      toast.error(apiFehlermeldung(e));
    }
  }

  async function anhangEntfernen(g: Gespraech, a: Anhang) {
    if (!window.confirm(`Anhang „${a.name}“ entfernen?`)) return;
    try {
      const { anhangEntfernenFn } =
        await import("@/lib/okr/gespraeche-server-fn");
      await anhangEntfernenFn({
        data: { supabaseAccessToken: token, gespraechId: g.id, pfad: a.pfad },
      });
      neu();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
  }

  async function loeschen(g: Gespraech) {
    if (!window.confirm(`Gesprächsnotiz „${g.titel}“ löschen?`)) return;
    try {
      const { gespraechLoeschenFn } =
        await import("@/lib/okr/gespraeche-server-fn");
      await gespraechLoeschenFn({
        data: { supabaseAccessToken: token, id: g.id },
      });
      toast.success("Gelöscht");
      neu();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
  }

  async function kopieren(g: Gespraech) {
    try {
      await navigator.clipboard.writeText(protokollText(g, namen));
      toast.success("Protokoll kopiert, z. B. zum Einfügen in eine Mail");
    } catch {
      toast.error("Kopieren nicht möglich");
    }
  }

  function TrelloKnopf({
    gId,
    m,
  }: {
    gId: string;
    m: { id: string; trelloUrl: string | null };
  }) {
    if (m.trelloUrl)
      return (
        <a
          href={m.trelloUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs text-[var(--gc-navy)] hover:underline"
        >
          <ExternalLink className="size-3" strokeWidth={1.5} />
          Trello
        </a>
      );
    if (!dto?.trello) return null;
    return (
      <Button
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-xs"
        disabled={arbeitet === m.id}
        onClick={() => void nachTrello(gId, m.id)}
      >
        <Trello className="size-3.5" strokeWidth={1.5} />
        Nach Trello
      </Button>
    );
  }

  if (!dto)
    return <p className="text-sm text-text-muted">{daten.fehler ?? "Lädt…"}</p>;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="max-w-3xl text-xs text-text-muted">
          Protokolle der OKR-Gespräche: einmal im Jahr Kick-off, jeden Monat ein
          OKR-Check (60 Min.), auf Wunsch Quartalsreview. Maßnahmen mit Owner
          und Termin bleiben oben sichtbar, bis sie erledigt sind
          {dto.trello ? ", und lassen sich als Trello-Karte anlegen" : ""}.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog({ g: null, art: "kickoff" })}
          >
            <Rocket className="size-4" strokeWidth={1.5} />
            Kick-off
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialog({ g: null, art: "sonstiges" })}
          >
            <Plus className="size-4" strokeWidth={1.5} />
            Andere Notiz
          </Button>
          <Button
            size="sm"
            onClick={() => setDialog({ g: null, art: "okr_check" })}
          >
            <CalendarCheck className="size-4" strokeWidth={1.5} />
            OKR-Check
          </Button>
        </div>
      </div>

      {dto.speicher === "datei" ? (
        <p className="text-xs text-text-muted print:hidden">
          Gespeichert wird vorerst im Dokumentenspeicher der App. Sobald die
          Tabelle für Gesprächsnotizen angelegt ist, übernimmt die App alles
          automatisch.
        </p>
      ) : null}

      <Karte
        titel={`Offene Maßnahmen (${offen.length})`}
        hinweis="Aus allen Gesprächen, nach Termin sortiert"
      >
        {offen.length ? (
          <ul className="flex flex-col divide-y divide-hairline">
            {offen.map((m) => (
              <li key={m.id} className="flex items-start gap-3 py-2 text-sm">
                <Checkbox
                  className="mt-0.5"
                  checked={false}
                  disabled={arbeitet === m.id}
                  aria-label="Als erledigt markieren"
                  onCheckedChange={() =>
                    void erledigt(m.gespraechId, m.id, true)
                  }
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-heading">{m.text}</span>
                  <span className="text-xs text-text-muted">
                    {[
                      m.owner,
                      m.keyResultId
                        ? namen.keyResults.get(m.keyResultId)
                        : null,
                      `aus ${m.gespraechTitel}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <span
                  className={cn(
                    "shrink-0 text-xs tabular-nums",
                    m.ueberfaellig
                      ? "font-medium text-danger"
                      : "text-text-muted",
                  )}
                >
                  {m.termin
                    ? `${m.ueberfaellig ? "überfällig seit " : "bis "}${datumDe(m.termin)}`
                    : "ohne Termin"}
                </span>
                <TrelloKnopf gId={m.gespraechId} m={m} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">Keine offenen Maßnahmen.</p>
        )}
      </Karte>

      {liste.length === 0 ? (
        <p className="text-sm text-text-muted">
          Noch keine Gesprächsnotizen. Mit „Kick-off“ oder „OKR-Check“ startet
          eine Notiz mit passender Agenda.
        </p>
      ) : null}

      {liste.map((g) => {
        const aufgeklappt = offenIds.has(g.id) || liste[0]?.id === g.id;
        const bezug = g.objectiveIds
          .map((id) => namen.objectives.get(id))
          .filter((x): x is string => !!x);
        return (
          <section
            key={g.id}
            className="flex flex-col gap-3 border border-hairline bg-surface p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <button
                type="button"
                className="flex flex-col text-left"
                onClick={() =>
                  setOffenIds((s) => {
                    const n = new Set(s);
                    if (n.has(g.id)) n.delete(g.id);
                    else n.add(g.id);
                    return n;
                  })
                }
              >
                <span className="label-caps text-text-muted">
                  {datumDe(g.datum)} · {artLabel(g.art)}
                </span>
                <span className="text-base font-medium text-heading">
                  {g.titel}
                </span>
                <span className="text-xs text-text-muted">
                  {[
                    g.teilnehmer.join(", "),
                    `${g.entscheidungen.length} Entscheidungen`,
                    `${g.massnahmen.filter((m) => !m.erledigt).length} von ${g.massnahmen.length} Maßnahmen offen`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
              <div className="flex gap-1 print:hidden">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Protokoll kopieren"
                  title="Protokoll kopieren"
                  onClick={() => void kopieren(g)}
                >
                  <Copy className="size-4" strokeWidth={1.5} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Bearbeiten"
                  title="Bearbeiten"
                  onClick={() => setDialog({ g, art: g.art })}
                >
                  <Pencil className="size-4" strokeWidth={1.5} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Löschen"
                  title="Löschen"
                  onClick={() => void loeschen(g)}
                >
                  <Trash2 className="size-4" strokeWidth={1.5} />
                </Button>
              </div>
            </div>

            {bezug.length ? (
              <div className="flex flex-wrap gap-1">
                {bezug.map((b) => (
                  <span
                    key={b}
                    className="border border-hairline px-2 py-0.5 text-xs text-text-muted"
                  >
                    {b}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 text-sm">
              {g.anhaenge.map((a) => (
                <span
                  key={a.pfad}
                  className="inline-flex items-center gap-1 border border-hairline px-2 py-1"
                >
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[var(--gc-navy)] hover:underline"
                    title={`${a.name} öffnen`}
                    onClick={() => void anhangOeffnen(g, a)}
                  >
                    <FileText className="size-3.5" strokeWidth={1.5} />
                    {a.name}
                  </button>
                  <span className="text-xs text-text-muted">
                    {Math.max(1, Math.round(a.groesse / 1024))} KB
                  </span>
                  <button
                    type="button"
                    className="text-text-muted hover:text-danger print:hidden"
                    aria-label={`${a.name} entfernen`}
                    onClick={() => void anhangEntfernen(g, a)}
                  >
                    <X className="size-3.5" strokeWidth={1.5} />
                  </button>
                </span>
              ))}
              <label
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 text-xs text-text-muted hover:text-heading print:hidden",
                  arbeitet === g.id && "pointer-events-none opacity-50",
                )}
              >
                <Paperclip className="size-3.5" strokeWidth={1.5} />
                {arbeitet === g.id ? "Lädt hoch…" : "Datei anhängen"}
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const datei = e.target.files?.[0];
                    e.target.value = "";
                    if (datei) void anhangHochladen(g, datei);
                  }}
                />
              </label>
            </div>

            {aufgeklappt ? (
              <div className="grid gap-4 text-sm lg:grid-cols-2">
                <div className="flex flex-col gap-3">
                  {g.agenda ? (
                    <Block titel="Agenda">
                      <p className="whitespace-pre-wrap">{g.agenda}</p>
                    </Block>
                  ) : null}
                  {g.notizen ? (
                    <Block titel="Notizen">
                      <p className="whitespace-pre-wrap">{g.notizen}</p>
                    </Block>
                  ) : null}
                </div>
                <div className="flex flex-col gap-3">
                  {g.entscheidungen.length ? (
                    <Block titel="Entscheidungen">
                      <ul className="list-disc pl-5">
                        {g.entscheidungen.map((e, i) => (
                          <li key={i}>{e}</li>
                        ))}
                      </ul>
                    </Block>
                  ) : null}
                  {g.massnahmen.length ? (
                    <Block titel="Maßnahmen">
                      <ul className="flex flex-col gap-1.5">
                        {g.massnahmen.map((m) => (
                          <li key={m.id} className="flex items-start gap-2">
                            <Checkbox
                              className="mt-0.5"
                              checked={m.erledigt}
                              disabled={arbeitet === m.id}
                              onCheckedChange={(c) =>
                                void erledigt(g.id, m.id, c === true)
                              }
                            />
                            <span
                              className={cn(
                                "flex-1",
                                m.erledigt && "text-text-muted line-through",
                              )}
                            >
                              {m.text}
                              <span className="text-xs text-text-muted">
                                {[
                                  m.owner,
                                  m.termin ? `bis ${datumDe(m.termin)}` : null,
                                ]
                                  .filter(Boolean)
                                  .map((t) => ` · ${t}`)
                                  .join("")}
                              </span>
                            </span>
                            {!m.erledigt ? (
                              <TrelloKnopf gId={g.id} m={m} />
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </Block>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        );
      })}

      <GespraechDialog
        offen={dialog != null}
        gespraech={dialog?.g ?? null}
        neueArt={dialog?.art ?? "okr_check"}
        heute={heute}
        objectives={objectives}
        onSchliessen={() => setDialog(null)}
        onGespeichert={() => {
          setDialog(null);
          neu();
        }}
      />
    </div>
  );
}

function Block({
  titel,
  children,
}: {
  titel: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="label-caps text-text-muted">{titel}</span>
      {children}
    </div>
  );
}
