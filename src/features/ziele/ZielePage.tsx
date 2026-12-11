/** Ziele & OKR: Objectives und Key Results planen und mit den Jahreszielen abgleichen. */

import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { PageWrapper } from "@/components/layout/PageWrapper";
import { PageHeader } from "@/components/shared/PageHeader";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { jahresanteil as anteilVomJahr } from "@/lib/ziele/typen";

import { AbgleichReiter } from "./AbgleichReiter";
import { GespraecheReiter } from "./GespraecheReiter";
import {
  istWerte,
  ladeKennzahlen,
  ladeOkr,
  ladePipeline,
  ladeUebersicht,
  ladeZiele,
  prognoseRestjahr,
  useLaden,
} from "./daten";
import { OkrReiter } from "./OkrReiter";

export const ZIELE_REITER = ["okr", "abgleich", "gespraeche"] as const;
export type ZieleReiter = (typeof ZIELE_REITER)[number];

export function ZielePage({
  reiter,
  okrJahr,
}: {
  reiter: ZieleReiter;
  okrJahr: number;
}) {
  const navigate = useNavigate();
  const { session } = useAuth();
  const token = session?.access_token ?? "";
  const heute = new Date().toISOString().slice(0, 10);
  const jahr = Number(heute.slice(0, 4));
  const anteil = anteilVomJahr(heute);
  const [stand, setStand] = useState(0);

  const uebersicht = useLaden(token, ladeUebersicht);
  const kennzahlen = useLaden(token, ladeKennzahlen);
  const pipeline = useLaden(token, ladePipeline);
  const ziele = useLaden(token, ladeZiele(jahr), [stand]);
  const zieleFolge = useLaden(token, ladeZiele(jahr + 1), [stand]);
  const okr = useLaden(token, ladeOkr(okrJahr), [okrJahr, stand]);
  const okrLaufend = useLaden(token, ladeOkr(jahr), [stand]);

  const auto = istWerte(uebersicht.daten, kennzahlen.daten);
  const neu = () => setStand((n) => n + 1);
  const gehe = (r: ZieleReiter, j = okrJahr) =>
    void navigate({
      to: "/ziele",
      search: { tab: r, jahr: j },
      replace: true,
    });

  return (
    <>
      <PageHeader
        titel="Ziele & OKR"
        beschreibung="Objectives & Key Results von Grenz & Co., Abgleich mit den Jahreszielen und Gesprächsnotizen der OKR-Checks"
      />
      <PageWrapper>
        <Tabs value={reiter} onValueChange={(v) => gehe(v as ZieleReiter)}>
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <TabsList>
              <TabsTrigger value="okr">OKR {okrJahr}</TabsTrigger>
              <TabsTrigger value="abgleich">Abgleich Ziele {jahr}</TabsTrigger>
              <TabsTrigger value="gespraeche">Gesprächsnotizen</TabsTrigger>
            </TabsList>
            {reiter === "okr" ? (
              <Select
                value={String(okrJahr)}
                onValueChange={(v) => gehe("okr", Number(v))}
              >
                <SelectTrigger className="w-32 rounded-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[jahr - 1, jahr, jahr + 1, jahr + 2].map((j) => (
                    <SelectItem key={j} value={String(j)}>
                      Jahr {j}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </div>
          <TabsContent value="okr" className="mt-4">
            <OkrReiter
              jahr={okrJahr}
              heute={heute}
              jahresanteil={anteil}
              okr={okr.daten?.jahr === okrJahr ? okr.daten : null}
              okrFehler={okr.fehler}
              autoHeute={auto}
              onGeaendert={neu}
            />
          </TabsContent>
          <TabsContent value="abgleich" className="mt-4">
            <AbgleichReiter
              jahr={jahr}
              heute={heute}
              jahresanteil={anteil}
              uebersicht={uebersicht.daten}
              kennzahlen={kennzahlen.daten}
              restjahr={prognoseRestjahr(pipeline.daten)}
              auto={auto}
              ziele={ziele.daten}
              zieleFolgejahr={zieleFolge.daten}
              okr={okrLaufend.daten}
              onZuOkr={() => gehe("okr", jahr + 1)}
              onGeaendert={neu}
            />
          </TabsContent>
          <TabsContent value="gespraeche" className="mt-4">
            <GespraecheReiter
              heute={heute}
              objectives={[
                ...(okr.daten?.jahr === okrJahr ? okr.daten.objectives : []),
                ...(okrJahr !== jahr
                  ? (okrLaufend.daten?.objectives ?? [])
                  : []),
              ]}
            />
          </TabsContent>
        </Tabs>
      </PageWrapper>
    </>
  );
}
