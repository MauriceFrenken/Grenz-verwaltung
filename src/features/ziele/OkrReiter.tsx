/** Reiter „OKR“: Objectives und Key Results eines Jahres erfassen und verfolgen. */

import { useState } from "react";
import {
  Lightbulb,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Trash2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Kachel, KachelReihe, Karte } from "@/features/kennzahlen/bausteine";
import { VIZ } from "@/features/kennzahlen/hilfen";
import { useAuth } from "@/hooks/useAuth";
import { apiFehlermeldung } from "@/lib/apiFehlermeldung";
import {
  AMPEL_LABEL,
  ampel,
  automatikInfo,
  krFortschritt,
  krIst,
  krSoll,
  objectiveFortschritt,
  type AutoIst,
  type KeyResult,
  type Objective,
  type OkrDto,
} from "@/lib/okr/typen";
import { cn } from "@/lib/utils";

import { KeyResultDialog, ObjectiveDialog } from "./dialoge";
import { AMPEL_KLASSE, wertFormat } from "./format";

export function OkrReiter({
  jahr,
  heute,
  jahresanteil,
  okr,
  okrFehler,
  autoHeute,
  onGeaendert,
}: {
  jahr: number;
  heute: string;
  jahresanteil: number;
  okr: OkrDto | null;
  okrFehler: string | null;
  /** Messwerte des laufenden Jahres (Bank, Salesforce). */
  autoHeute: AutoIst | null;
  onGeaendert: () => void;
}) {
  const { session } = useAuth();
  const token = session?.access_token ?? "";
  const laufendesJahr = Number(heute.slice(0, 4));
  const begonnen = laufendesJahr >= jahr;
  // Kumulierte Messwerte gelten nur für das laufende Jahr; Stichtagswerte immer.
  const auto: AutoIst | null = jahr === laufendesJahr ? autoHeute : null;

  const [objDialog, setObjDialog] = useState<{ obj: Objective | null } | null>(
    null,
  );
  const [krDialog, setKrDialog] = useState<{
    obj: Objective;
    kr: KeyResult | null;
  } | null>(null);
  const [vorlageLaeuft, setVorlageLaeuft] = useState(false);

  async function vorlageEinfuegen() {
    setVorlageLaeuft(true);
    try {
      const { okrVorlageEinfuegenFn } = await import("@/lib/okr/server-fn");
      const r = await okrVorlageEinfuegenFn({
        data: { supabaseAccessToken: token, jahr },
      });
      toast.success(`${r.anzahl} Objectives als Vorschlag eingefügt`);
      onGeaendert();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setVorlageLaeuft(false);
  }

  async function loeschen(art: "objective" | "kr", id: string, titel: string) {
    const frage =
      art === "objective"
        ? `Objective „${titel}“ mit allen Key Results löschen?`
        : `Key Result „${titel}“ löschen?`;
    if (!window.confirm(frage)) return;
    try {
      const fn = await import("@/lib/okr/server-fn");
      await (art === "objective"
        ? fn.objectiveLoeschenFn({ data: { supabaseAccessToken: token, id } })
        : fn.keyResultLoeschenFn({ data: { supabaseAccessToken: token, id } }));
      toast.success("Gelöscht");
      onGeaendert();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
  }

  if (!okr)
    return <p className="text-sm text-text-muted">{okrFehler ?? "Lädt…"}</p>;

  if (!okr.tabelle)
    return (
      <div className="rounded-lg border border-warn/40 bg-warn-soft p-4 text-sm text-heading">
        Die Tabellen für OKR sind in der Datenbank noch nicht angelegt. Bitte
        die SQL-Datei <code>migrationen/2026-12-07_okr_ziele.sql</code> einmal
        im Supabase SQL Editor ausführen, danach diese Seite neu laden.
      </div>
    );

  const krs = okr.objectives.flatMap((o) => o.keyResults);
  const fortschritte = okr.objectives
    .map((o) => objectiveFortschritt(o, auto))
    .filter((n): n is number => n != null);
  const schnitt = fortschritte.length
    ? fortschritte.reduce((s, n) => s + n, 0) / fortschritte.length
    : null;
  const konfidenzen = krs
    .map((k) => k.konfidenz)
    .filter((n): n is number => n != null);
  const ampeln = krs.map((kr) =>
    ampel(
      krFortschritt(kr, krIst(kr, auto)),
      krSoll(kr, jahr, heute, jahresanteil),
      begonnen,
    ),
  );

  return (
    <div className="flex flex-col gap-6">
      <KachelReihe>
        <Kachel
          titel={`Objectives ${jahr}`}
          wert={String(okr.objectives.length)}
          unterzeile="Empfehlung: 3–5 Objectives je Jahr"
          ton={okr.objectives.length > 5 ? "schlecht" : undefined}
        />
        <Kachel
          titel="Key Results"
          wert={String(krs.length)}
          unterzeile={`${krs.filter((k) => k.automatik).length} davon automatisch gemessen`}
          nebenwert="Je Objective 2–4 messbare Ergebnisse"
        />
        <Kachel
          titel="Zielerreichung"
          wert={
            begonnen && schnitt != null ? `${Math.round(schnitt * 100)} %` : "–"
          }
          unterzeile={
            begonnen
              ? `Ø über alle Objectives, ${Math.round(jahresanteil * 100)} % des Jahres vorbei`
              : `Messung startet am 1. Januar ${jahr}`
          }
          nebenwert={
            begonnen
              ? `${ampeln.filter((a) => a === "auf_kurs").length} auf Kurs · ${ampeln.filter((a) => a === "gefaehrdet").length} gefährdet · ${ampeln.filter((a) => a === "kritisch").length} kritisch`
              : undefined
          }
        />
        <Kachel
          titel="Zuversicht"
          wert={
            konfidenzen.length
              ? `${(konfidenzen.reduce((s, n) => s + n, 0) / konfidenzen.length).toLocaleString("de-DE", { maximumFractionDigits: 1 })} / 10`
              : "–"
          }
          unterzeile="Ø Einschätzung aller Key Results"
          nebenwert="5 = Münzwurf, 7 = ambitioniert, aber machbar"
        />
      </KachelReihe>

      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="flex max-w-3xl items-start gap-2 text-xs text-text-muted">
          <Lightbulb className="mt-0.5 size-4 shrink-0" strokeWidth={1.5} />
          OKR: Objectives sagen, wohin wir wollen (qualitativ, motivierend), Key
          Results messen, ob wir angekommen sind (Zahl mit Start und Ziel).
          Ambitioniert planen: 70 % Zielerreichung gilt als Erfolg. Check-in am
          besten monatlich, Quartalsziele optional.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" strokeWidth={1.5} />
            Drucken / PDF
          </Button>
          <Button size="sm" onClick={() => setObjDialog({ obj: null })}>
            <Plus className="size-4" strokeWidth={1.5} />
            Objective
          </Button>
        </div>
      </div>

      {okr.speicher === "datei" ? (
        <p className="text-xs text-text-muted print:hidden">
          Gespeichert wird vorerst im Dokumentenspeicher der App. Sobald die
          OKR-Tabellen angelegt sind, übernimmt die App alles automatisch.
        </p>
      ) : null}

      {okr.objectives.length === 0 ? (
        <div className="flex flex-col items-start gap-3 border border-dashed border-hairline bg-surface p-6 text-sm">
          <p className="text-heading">
            Für {jahr} sind noch keine Objectives erfasst.
          </p>
          <p className="max-w-2xl text-text-muted">
            Ihr könnt mit einem leeren Blatt starten oder einen Vorschlag mit
            vier Objectives (Umsatz, Akquise, Vermarktung, Organisation)
            einfügen und im Gespräch anpassen. Die Zahlenziele übernimmt der
            Vorschlag aus den Jahreszielen {jahr}.
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={vorlageLaeuft}
              onClick={() => void vorlageEinfuegen()}
            >
              {vorlageLaeuft ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Wand2 className="size-4" strokeWidth={1.5} />
              )}
              Vorschlag einfügen
            </Button>
            <Button size="sm" onClick={() => setObjDialog({ obj: null })}>
              <Plus className="size-4" strokeWidth={1.5} />
              Erstes Objective
            </Button>
          </div>
        </div>
      ) : (
        okr.objectives.map((o, i) => (
          <ObjectiveKarte
            key={o.id}
            nummer={i + 1}
            objective={o}
            jahr={jahr}
            heute={heute}
            jahresanteil={jahresanteil}
            begonnen={begonnen}
            auto={auto}
            autoHeute={autoHeute}
            onBearbeiten={() => setObjDialog({ obj: o })}
            onLoeschen={() => void loeschen("objective", o.id, o.titel)}
            onKrNeu={() => setKrDialog({ obj: o, kr: null })}
            onKrBearbeiten={(kr) => setKrDialog({ obj: o, kr })}
            onKrLoeschen={(kr) => void loeschen("kr", kr.id, kr.titel)}
          />
        ))
      )}

      <ObjectiveDialog
        offen={!!objDialog}
        jahr={jahr}
        objective={objDialog?.obj ?? null}
        onSchliessen={() => setObjDialog(null)}
        onGespeichert={() => {
          setObjDialog(null);
          onGeaendert();
        }}
      />
      <KeyResultDialog
        offen={!!krDialog}
        objective={krDialog?.obj ?? null}
        keyResult={krDialog?.kr ?? null}
        autoHeute={autoHeute}
        onSchliessen={() => setKrDialog(null)}
        onGespeichert={() => {
          setKrDialog(null);
          onGeaendert();
        }}
      />
    </div>
  );
}

function ObjectiveKarte({
  nummer,
  objective: o,
  jahr,
  heute,
  jahresanteil,
  begonnen,
  auto,
  autoHeute,
  onBearbeiten,
  onLoeschen,
  onKrNeu,
  onKrBearbeiten,
  onKrLoeschen,
}: {
  nummer: number;
  objective: Objective;
  jahr: number;
  heute: string;
  jahresanteil: number;
  begonnen: boolean;
  auto: AutoIst | null;
  autoHeute: AutoIst | null;
  onBearbeiten: () => void;
  onLoeschen: () => void;
  onKrNeu: () => void;
  onKrBearbeiten: (kr: KeyResult) => void;
  onKrLoeschen: (kr: KeyResult) => void;
}) {
  const fortschritt = objectiveFortschritt(o, auto);
  return (
    <section className="flex flex-col border border-hairline border-l-[3px] border-l-[var(--gc-navy)] bg-surface break-inside-avoid">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="label-caps text-text-muted">
            Objective {nummer}
            {o.themenfeld ? ` · ${o.themenfeld}` : ""}
            {o.verantwortlich ? ` · ${o.verantwortlich}` : ""}
          </span>
          <h2 className="text-lg font-medium leading-snug text-heading">
            {o.titel}
          </h2>
          {o.beschreibung ? (
            <p className="max-w-3xl text-sm text-text-muted">
              {o.beschreibung}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          {begonnen && fortschritt != null ? (
            <span className="text-2xl font-light tabular-nums text-heading">
              {Math.round(fortschritt * 100)} %
            </span>
          ) : null}
          <div className="flex gap-1 print:hidden">
            <Button
              variant="ghost"
              size="icon"
              title="Objective bearbeiten"
              onClick={onBearbeiten}
            >
              <Pencil className="size-4" strokeWidth={1.5} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Objective löschen"
              onClick={onLoeschen}
            >
              <Trash2 className="size-4" strokeWidth={1.5} />
            </Button>
          </div>
        </div>
      </div>
      <div className="overflow-x-auto border-t border-hairline">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-text-muted">
              <th className="px-4 py-2 font-normal">Key Result</th>
              <th className="px-2 py-2 text-right font-normal">Start</th>
              <th className="px-2 py-2 text-right font-normal">Ziel</th>
              <th className="px-2 py-2 text-right font-normal">Ist</th>
              <th className="w-40 px-2 py-2 font-normal">Fortschritt</th>
              <th className="px-2 py-2 font-normal">Status</th>
              <th className="px-2 py-2 text-right font-normal">Zuversicht</th>
              <th className="px-2 py-2 print:hidden" />
            </tr>
          </thead>
          <tbody>
            {o.keyResults.map((kr, i) => {
              const ist = krIst(kr, auto);
              const fort = krFortschritt(kr, ist);
              const soll = krSoll(kr, jahr, heute, jahresanteil);
              const a = ampel(fort, soll, begonnen);
              const info = automatikInfo(kr.automatik);
              const heuteWert = info ? autoHeute?.[info.wert] : undefined;
              return (
                <tr key={kr.id} className="border-t border-hairline align-top">
                  <td className="px-4 py-2">
                    <div className="text-heading">
                      KR {nummer}.{i + 1} · {kr.titel}
                    </div>
                    <div className="text-xs text-text-muted">
                      {info ? `Automatisch: ${info.label}` : "Von Hand"}
                      {kr.verantwortlich ? ` · ${kr.verantwortlich}` : ""}
                      {Object.keys(kr.quartalsziele).length
                        ? ` · Quartale: ${(["q1", "q2", "q3", "q4"] as const)
                            .map((q) =>
                              kr.quartalsziele[q] != null
                                ? wertFormat(kr.quartalsziele[q], kr.einheit)
                                : "–",
                            )
                            .join(" / ")}`
                        : ""}
                      {!auto && heuteWert != null
                        ? ` · heute: ${wertFormat(heuteWert, kr.einheit)}`
                        : ""}
                    </div>
                    {kr.notiz ? (
                      <div className="mt-0.5 text-xs text-text-subtle">
                        {kr.notiz}
                      </div>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-text-muted">
                    {wertFormat(kr.startwert, kr.einheit)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right font-medium tabular-nums text-heading">
                    {wertFormat(kr.zielwert, kr.einheit)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-heading">
                    {wertFormat(ist, kr.einheit)}
                  </td>
                  <td className="px-2 py-2">
                    <Balken
                      fortschritt={begonnen ? fort : null}
                      soll={begonnen ? soll : null}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <span
                      className={cn(
                        "whitespace-nowrap rounded px-1.5 py-0.5 text-xs",
                        AMPEL_KLASSE[a],
                      )}
                    >
                      {AMPEL_LABEL[a]}
                    </span>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-text-muted">
                    {kr.konfidenz != null ? `${kr.konfidenz}/10` : "–"}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1 text-right print:hidden">
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Key Result bearbeiten / Check-in"
                      onClick={() => onKrBearbeiten(kr)}
                    >
                      <Pencil className="size-4" strokeWidth={1.5} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Key Result löschen"
                      onClick={() => onKrLoeschen(kr)}
                    >
                      <Trash2 className="size-4" strokeWidth={1.5} />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {o.keyResults.length === 0 ? (
          <p className="px-4 py-3 text-sm text-text-muted">
            Noch keine Key Results. Woran messen wir, dass das Objective
            erreicht ist?
          </p>
        ) : null}
        <div className="border-t border-hairline px-4 py-2 print:hidden">
          <Button variant="ghost" size="sm" onClick={onKrNeu}>
            <Plus className="size-4" strokeWidth={1.5} />
            Key Result
          </Button>
        </div>
      </div>
    </section>
  );
}

function Balken({
  fortschritt,
  soll,
}: {
  fortschritt: number | null;
  soll: number | null;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-surface-muted">
        <div
          className="h-full"
          style={{
            width: `${Math.round((fortschritt ?? 0) * 100)}%`,
            background: VIZ[0],
          }}
        />
        {soll != null && soll > 0 && soll < 1 ? (
          <div
            className="absolute inset-y-0 w-px bg-heading"
            style={{ left: `${soll * 100}%` }}
            title="Soll heute"
          />
        ) : null}
      </div>
      <span className="w-9 shrink-0 text-right text-xs tabular-nums text-text-muted">
        {fortschritt != null ? `${Math.round(fortschritt * 100)} %` : ""}
      </span>
    </div>
  );
}
