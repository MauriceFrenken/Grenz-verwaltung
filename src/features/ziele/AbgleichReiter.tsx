/** Reiter „Abgleich“: Jahresziele des laufenden Jahres gegen Ist, Hochrechnung und Rückblick. */

import { useEffect, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import { Textarea } from "@/components/ui/textarea";
import {
  EuroTooltip,
  Kachel,
  KachelReihe,
  Karte,
} from "@/features/kennzahlen/bausteine";
import { MONAT_KURZ, VIZ, euroKurz } from "@/features/kennzahlen/hilfen";
import { useAuth } from "@/hooks/useAuth";
import { apiFehlermeldung } from "@/lib/apiFehlermeldung";
import { formatDate, formatEuro } from "@/lib/format";
import type { KennzahlenDto } from "@/lib/kennzahlen/types";
import {
  AMPEL_LABEL,
  ampel,
  objectiveFortschritt,
  type AutoIst,
  type OkrDto,
} from "@/lib/okr/typen";
import type { UebersichtDto } from "@/lib/uebersicht/berechnen";
import {
  ZIEL_KENNZAHLEN,
  type ZielKennzahl,
  type ZieleDto,
} from "@/lib/ziele/typen";
import { cn } from "@/lib/utils";

import { AMPEL_KLASSE, wertFormat } from "./format";

const verlaufConfig = {
  ist: { label: "Provision kumuliert (Ist)", color: VIZ[0] },
  ziel: { label: "Ziel anteilig", color: VIZ[1] },
} satisfies ChartConfig;

export function AbgleichReiter({
  jahr,
  heute,
  jahresanteil,
  uebersicht,
  kennzahlen,
  restjahr,
  auto,
  ziele,
  zieleFolgejahr,
  okr,
  onZuOkr,
  onGeaendert,
}: {
  jahr: number;
  heute: string;
  jahresanteil: number;
  uebersicht: UebersichtDto | null;
  kennzahlen: KennzahlenDto | null;
  restjahr: number | null;
  auto: AutoIst | null;
  ziele: ZieleDto | null;
  zieleFolgejahr: ZieleDto | null;
  okr: OkrDto | null;
  onZuOkr: () => void;
  onGeaendert: () => void;
}) {
  if (!uebersicht || !auto || !ziele)
    return <p className="text-sm text-text-muted">Lädt…</p>;

  const k = uebersicht.kacheln;
  const ist = (kz: ZielKennzahl) => auto[kz] ?? 0;
  const hochrechnung = (kz: ZielKennzahl): number =>
    kz === "provision_netto"
      ? ist(kz) + (restjahr ?? 0)
      : jahresanteil > 0
        ? Math.round(ist(kz) / jahresanteil)
        : ist(kz);
  const einheit = (kz: ZielKennzahl) =>
    ZIEL_KENNZAHLEN.find((z) => z.wert === kz)!.einheit;
  const fmt = (n: number | null, kz: ZielKennzahl) =>
    wertFormat(n, einheit(kz) === "euro" ? "euro" : "anzahl");

  const provZiel = ziele.ziele.provision_netto;
  const provIst = ist("provision_netto");
  const bank = (kennzahlen?.provisionen ?? [])
    .filter((p) => p.datum.startsWith(String(jahr)))
    .sort((a, b) => a.datum.localeCompare(b.datum));

  // Kumulierter Verlauf je Monat bis heute gegen anteiliges Ziel.
  const monatHeute = Number(heute.slice(5, 7));
  let summe = 0;
  const verlauf = MONAT_KURZ.map((name, i) => {
    const monat = `${jahr}-${String(i + 1).padStart(2, "0")}`;
    summe += bank
      .filter((p) => p.datum.startsWith(monat))
      .reduce((s, p) => s + p.netto, 0);
    return {
      name,
      ist: i + 1 <= monatHeute ? summe : null,
      ziel: provZiel ? Math.round((provZiel * (i + 1)) / 12) : null,
    };
  });

  const okrObjectives = okr?.tabelle ? okr.objectives : [];

  return (
    <div className="flex flex-col gap-6">
      <KachelReihe>
        {ZIEL_KENNZAHLEN.map((z) => {
          const ziel = ziele.ziele[z.wert];
          const wert = ist(z.wert);
          return (
            <Kachel
              key={z.wert}
              titel={`${z.label} ${jahr}`}
              wert={fmt(wert, z.wert)}
              unterzeile={
                ziel
                  ? `${Math.round((wert / ziel) * 100)} % vom Ziel ${fmt(ziel, z.wert)}`
                  : "Kein Ziel hinterlegt"
              }
              nebenwert={`Hochrechnung 31.12.: ${fmt(hochrechnung(z.wert), z.wert)}${z.wert === "provision_netto" ? " (Ist + gewichtete Pipeline)" : " (linear)"}`}
              ton={
                ziel
                  ? wert / ziel >= jahresanteil * 0.9
                    ? "gut"
                    : "schlecht"
                  : undefined
              }
            />
          );
        })}
        <Kachel
          titel="Lücke zum Provisionsziel"
          wert={provZiel ? euroKurz(Math.max(0, provZiel - provIst)) : "–"}
          unterzeile={
            provZiel
              ? `Nach Pipeline-Prognose fehlen noch ${euroKurz(Math.max(0, provZiel - provIst - (restjahr ?? 0)))}`
              : undefined
          }
          nebenwert={`Vorjahr gesamt ${euroKurz(k.provisionVorjahr)} · ${k.abschluesseVorjahr} Abschlüsse`}
        />
      </KachelReihe>

      <Karte
        titel={`Ziele ${jahr} gegen Ist`}
        hinweis={`Stand ${formatDate(heute)}, ${Math.round(jahresanteil * 100)} % des Jahres vorbei. Soll = anteiliges Jahresziel bis heute. Provision und Verkäufe nach Kontoeingang (netto), Mandate aus Salesforce.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-text-muted">
                <th className="py-2 pr-2 font-normal">Kennzahl</th>
                <th className="px-2 py-2 text-right font-normal">
                  Ziel {jahr}
                </th>
                <th className="px-2 py-2 text-right font-normal">Soll heute</th>
                <th className="px-2 py-2 text-right font-normal">Ist</th>
                <th className="px-2 py-2 text-right font-normal">Erreicht</th>
                <th className="px-2 py-2 text-right font-normal">
                  Hochrechnung
                </th>
                <th className="px-2 py-2 font-normal">Status</th>
                <th className="px-2 py-2 text-right font-normal">
                  Ziel {jahr + 1}
                </th>
                <th className="px-2 py-2 text-right font-normal">
                  {jahr + 1} vs. Hochrechnung
                </th>
              </tr>
            </thead>
            <tbody>
              {ZIEL_KENNZAHLEN.map((z) => {
                const ziel = ziele.ziele[z.wert];
                const wert = ist(z.wert);
                const hoch = hochrechnung(z.wert);
                const folge = zieleFolgejahr?.ziele[z.wert] ?? null;
                const a = ampel(
                  ziel ? Math.min(1, wert / ziel) : null,
                  jahresanteil,
                  true,
                );
                return (
                  <tr key={z.wert} className="border-t border-hairline">
                    <td className="py-2 pr-2 text-heading">{z.label}</td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {fmt(ziel, z.wert)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-text-muted">
                      {ziel
                        ? fmt(Math.round(ziel * jahresanteil), z.wert)
                        : "–"}
                    </td>
                    <td className="px-2 py-2 text-right font-medium tabular-nums text-heading">
                      {fmt(wert, z.wert)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {ziel ? `${Math.round((wert / ziel) * 100)} %` : "–"}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {fmt(hoch, z.wert)}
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
                    <td className="px-2 py-2 text-right tabular-nums">
                      {fmt(folge, z.wert)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums text-text-muted">
                      {folge && hoch > 0
                        ? `${(folge / hoch).toLocaleString("de-DE", { maximumFractionDigits: 1 })}×`
                        : "–"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-text-muted">
          Ziele {jahr + 1}: {zieleFolgejahr ? quelleText(zieleFolgejahr) : "…"}{" "}
          Sie ändern sich automatisch, sobald ihr im OKR-Reiter ein automatisch
          gemessenes Key Result (Provision, Verkäufe, neue Mandate) mit Zielwert
          speichert.
        </p>
      </Karte>

      <div className="grid gap-6 lg:grid-cols-5">
        <Karte
          titel={`Provision ${jahr} im Verlauf`}
          hinweis="Kumulierte Provisionseingänge (netto) gegen das gleichmäßig verteilte Jahresziel."
          className="lg:col-span-3"
        >
          <ChartContainer config={verlaufConfig} className="h-64 w-full">
            <LineChart data={verlauf}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} />
              <YAxis
                tickFormatter={euroKurz}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <ChartTooltip
                content={
                  <EuroTooltip
                    labels={{
                      ist: verlaufConfig.ist.label,
                      ziel: verlaufConfig.ziel.label,
                    }}
                  />
                }
              />
              <ChartLegend content={<ChartLegendContent />} />
              <Line
                dataKey="ist"
                type="stepAfter"
                stroke="var(--color-ist)"
                strokeWidth={2}
                dot={false}
                connectNulls={false}
              />
              <Line
                dataKey="ziel"
                type="linear"
                stroke="var(--color-ziel)"
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
              />
            </LineChart>
          </ChartContainer>
        </Karte>
        <Karte
          titel={`Provisionseingänge ${jahr}`}
          hinweis="Kontoeingänge über EBICS, netto ohne USt."
          className="lg:col-span-2"
        >
          {bank.length === 0 ? (
            <p className="text-sm text-text-muted">
              {kennzahlen ? "Keine Eingänge." : "Bankdaten laden…"}
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-hairline text-sm">
              {bank.map((p, i) => (
                <li
                  key={`${p.datum}-${i}`}
                  className="flex items-baseline justify-between gap-3 py-1.5"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-heading">
                      {p.objekt ?? p.zahler}
                    </span>
                    <span className="text-xs text-text-muted">
                      {formatDate(p.datum)}
                      {p.objekt ? ` · ${p.zahler}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-heading">
                    {formatEuro(p.netto)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Karte>
      </div>

      {okrObjectives.length ? (
        <Karte
          titel={`OKR ${jahr}`}
          hinweis="Erfasste Objectives des Jahres mit durchschnittlicher Zielerreichung der Key Results."
        >
          <ul className="flex flex-col divide-y divide-hairline text-sm">
            {okrObjectives.map((o) => {
              const f = objectiveFortschritt(o, auto);
              const a = ampel(f, jahresanteil, true);
              return (
                <li
                  key={o.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="text-heading">{o.titel}</span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums">
                      {f != null ? `${Math.round(f * 100)} %` : "–"}
                    </span>
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-xs",
                        AMPEL_KLASSE[a],
                      )}
                    >
                      {AMPEL_LABEL[a]}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Karte>
      ) : null}

      <RueckblickKarte jahr={jahr} okr={okr} onGespeichert={onGeaendert} />

      <div className="flex justify-end print:hidden">
        <Button onClick={onZuOkr}>
          Weiter zu den OKR {jahr + 1}
          <ArrowRight className="size-4" strokeWidth={1.5} />
        </Button>
      </div>
    </div>
  );
}

function quelleText(z: ZieleDto): string {
  const q = Object.values(z.quelle);
  if (q.every((x) => x === "eingetragen")) return "in der App festgelegt.";
  if (q.some((x) => x === "eingetragen"))
    return "teils festgelegt, teils Vorschlag.";
  return "bisher nur Vorschlag (Vorjahresniveau).";
}

function RueckblickKarte({
  jahr,
  okr,
  onGespeichert,
}: {
  jahr: number;
  okr: OkrDto | null;
  onGespeichert: () => void;
}) {
  const { session } = useAuth();
  const [werte, setWerte] = useState({
    gut: "",
    schlecht: "",
    konsequenzen: "",
  });
  const [speichert, setSpeichert] = useState(false);
  const r = okr?.rueckblick;

  useEffect(() => {
    if (r) setWerte(r);
  }, [r]);

  async function speichern() {
    setSpeichert(true);
    try {
      const { rueckblickSpeichernFn } = await import("@/lib/okr/server-fn");
      await rueckblickSpeichernFn({
        data: {
          supabaseAccessToken: session?.access_token ?? "",
          jahr,
          ...werte,
        },
      });
      toast.success("Rückblick gespeichert");
      onGespeichert();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setSpeichert(false);
  }

  const felder = [
    {
      key: "gut",
      label: "Was lief gut?",
      hilfe: "Erfolge, die wir wiederholen wollen",
    },
    {
      key: "schlecht",
      label: "Was lief nicht?",
      hilfe: "Ursachen für Abweichungen vom Ziel",
    },
    {
      key: "konsequenzen",
      label: `Konsequenzen für ${jahr + 1}`,
      hilfe: "Was ändern wir? Daraus entstehen die Objectives",
    },
  ] as const;

  return (
    <Karte
      titel={`Rückblick ${jahr}`}
      hinweis="Für das Gespräch: die Lehren aus dem Jahr festhalten, bevor die neuen Ziele entstehen."
    >
      {okr && !okr.tabelle ? (
        <p className="text-sm text-text-muted">
          Speichern möglich, sobald die OKR-Migration eingespielt ist.
        </p>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-3">
        {felder.map((f) => (
          <label key={f.key} className="flex flex-col gap-1 text-sm">
            <span className="text-heading">{f.label}</span>
            <Textarea
              rows={6}
              value={werte[f.key]}
              placeholder={f.hilfe}
              onChange={(e) =>
                setWerte((w) => ({ ...w, [f.key]: e.target.value }))
              }
            />
          </label>
        ))}
      </div>
      <div className="flex justify-end print:hidden">
        <Button
          variant="outline"
          size="sm"
          disabled={speichert || !okr?.tabelle}
          onClick={() => void speichern()}
        >
          {speichert ? <Loader2 className="size-4 animate-spin" /> : null}
          Rückblick speichern
        </Button>
      </div>
    </Karte>
  );
}
