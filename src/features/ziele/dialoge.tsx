/** Dialoge zum Anlegen und Bearbeiten von Objectives und Key Results. */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { apiFehlermeldung } from "@/lib/apiFehlermeldung";
import {
  automatikInfo,
  OKR_AUTOMATIK,
  OKR_EINHEITEN,
  QUARTALE,
  zahlAusEingabe,
  type AutoIst,
  type KeyResult,
  type Objective,
  type OkrAutomatik,
  type OkrEinheit,
} from "@/lib/okr/typen";

import { eingabeText, wertFormat } from "./format";

const THEMENFELDER = [
  "Umsatz",
  "Akquise",
  "Vermarktung",
  "Kunden",
  "Team",
  "Organisation",
  "Marke",
];

function Feld({
  label,
  hinweis,
  children,
}: {
  label: string;
  hinweis?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-heading">{label}</span>
      {children}
      {hinweis ? (
        <span className="text-xs text-text-muted">{hinweis}</span>
      ) : null}
    </label>
  );
}

export function ObjectiveDialog({
  offen,
  jahr,
  objective,
  onSchliessen,
  onGespeichert,
}: {
  offen: boolean;
  jahr: number;
  objective: Objective | null;
  onSchliessen: () => void;
  onGespeichert: () => void;
}) {
  const { session } = useAuth();
  const [titel, setTitel] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [verantwortlich, setVerantwortlich] = useState("");
  const [themenfeld, setThemenfeld] = useState("");
  const [speichert, setSpeichert] = useState(false);

  useEffect(() => {
    if (!offen) return;
    setTitel(objective?.titel ?? "");
    setBeschreibung(objective?.beschreibung ?? "");
    setVerantwortlich(objective?.verantwortlich ?? "");
    setThemenfeld(objective?.themenfeld ?? "");
  }, [offen, objective]);

  async function speichern() {
    setSpeichert(true);
    try {
      const { objectiveSpeichernFn } = await import("@/lib/okr/server-fn");
      await objectiveSpeichernFn({
        data: {
          supabaseAccessToken: session?.access_token ?? "",
          id: objective?.id ?? null,
          jahr,
          titel,
          beschreibung,
          verantwortlich,
          themenfeld,
        },
      });
      toast.success("Objective gespeichert");
      onGespeichert();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setSpeichert(false);
  }

  return (
    <Dialog open={offen} onOpenChange={(o) => !o && onSchliessen()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {objective ? "Objective bearbeiten" : `Neues Objective ${jahr}`}
          </DialogTitle>
          <DialogDescription>
            Ein Objective ist qualitativ und motivierend: Wo wollen wir Ende{" "}
            {jahr} stehen? Gemessen wird es über 2–4 Key Results.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Feld label="Objective">
            <Input
              value={titel}
              autoFocus
              placeholder="z. B. Wir gewinnen die besten Verkaufsmandate im Rheinland"
              onChange={(e) => setTitel(e.target.value)}
            />
          </Feld>
          <Feld label="Warum ist das wichtig?">
            <Textarea
              rows={3}
              value={beschreibung}
              onChange={(e) => setBeschreibung(e.target.value)}
            />
          </Feld>
          <div className="grid gap-3 sm:grid-cols-2">
            <Feld label="Verantwortlich">
              <Input
                value={verantwortlich}
                placeholder="z. B. Sebastian Grenz"
                onChange={(e) => setVerantwortlich(e.target.value)}
              />
            </Feld>
            <Feld label="Themenfeld">
              <Input
                value={themenfeld}
                list="okr-themenfelder"
                onChange={(e) => setThemenfeld(e.target.value)}
              />
              <datalist id="okr-themenfelder">
                {THEMENFELDER.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Feld>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onSchliessen}>
            Abbrechen
          </Button>
          <Button
            onClick={() => void speichern()}
            disabled={speichert || !titel.trim()}
          >
            {speichert ? <Loader2 className="size-4 animate-spin" /> : null}
            Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type KrFormular = {
  titel: string;
  einheit: OkrEinheit;
  automatik: OkrAutomatik | "manuell";
  startwert: string;
  zielwert: string;
  istwert: string;
  q1: string;
  q2: string;
  q3: string;
  q4: string;
  verantwortlich: string;
  konfidenz: string;
  notiz: string;
};

function leeresFormular(kr: KeyResult | null): KrFormular {
  return {
    titel: kr?.titel ?? "",
    einheit: kr?.einheit ?? "anzahl",
    automatik: kr?.automatik ?? "manuell",
    startwert: eingabeText(kr?.startwert ?? 0),
    zielwert: eingabeText(kr?.zielwert),
    istwert: eingabeText(kr?.istwert),
    q1: eingabeText(kr?.quartalsziele.q1),
    q2: eingabeText(kr?.quartalsziele.q2),
    q3: eingabeText(kr?.quartalsziele.q3),
    q4: eingabeText(kr?.quartalsziele.q4),
    verantwortlich: kr?.verantwortlich ?? "",
    konfidenz: kr?.konfidenz != null ? String(kr.konfidenz) : "",
    notiz: kr?.notiz ?? "",
  };
}

export function KeyResultDialog({
  offen,
  objective,
  keyResult,
  autoHeute,
  onSchliessen,
  onGespeichert,
}: {
  offen: boolean;
  objective: Objective | null;
  keyResult: KeyResult | null;
  /** Heutige Messwerte als Orientierung für Start und Ziel. */
  autoHeute: AutoIst | null;
  onSchliessen: () => void;
  onGespeichert: () => void;
}) {
  const { session } = useAuth();
  const [f, setF] = useState<KrFormular>(() => leeresFormular(null));
  const [speichert, setSpeichert] = useState(false);
  const setze = (teil: Partial<KrFormular>) =>
    setF((alt) => ({ ...alt, ...teil }));

  useEffect(() => {
    if (offen) setF(leeresFormular(keyResult));
  }, [offen, keyResult]);

  const info = f.automatik === "manuell" ? null : automatikInfo(f.automatik);
  const heute = info ? autoHeute?.[info.wert] : undefined;

  async function speichern() {
    if (!objective) return;
    setSpeichert(true);
    try {
      const { keyResultSpeichernFn } = await import("@/lib/okr/server-fn");
      await keyResultSpeichernFn({
        data: {
          supabaseAccessToken: session?.access_token ?? "",
          id: keyResult?.id ?? null,
          objectiveId: objective.id,
          titel: f.titel,
          einheit: f.einheit,
          automatik: f.automatik === "manuell" ? null : f.automatik,
          startwert: zahlAusEingabe(f.startwert) ?? 0,
          zielwert: zahlAusEingabe(f.zielwert),
          istwert: zahlAusEingabe(f.istwert),
          quartalsziele: Object.fromEntries(
            QUARTALE.map((q) => [q, zahlAusEingabe(f[q])]),
          ),
          verantwortlich: f.verantwortlich,
          konfidenz: zahlAusEingabe(f.konfidenz),
          notiz: f.notiz,
        },
      });
      toast.success(
        info?.jahresziel
          ? "Key Result gespeichert, Jahresziel der Übersicht angepasst"
          : "Key Result gespeichert",
      );
      onGespeichert();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setSpeichert(false);
  }

  return (
    <Dialog open={offen} onOpenChange={(o) => !o && onSchliessen()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {keyResult ? "Key Result bearbeiten" : "Neues Key Result"}
          </DialogTitle>
          <DialogDescription>
            {objective?.titel}. Ein Key Result ist messbar: von Startwert zu
            Zielwert bis Jahresende.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Feld label="Key Result">
            <Input
              value={f.titel}
              autoFocus
              placeholder="z. B. 36 neue Mandate in Salesforce"
              onChange={(e) => setze({ titel: e.target.value })}
            />
          </Feld>
          <div className="grid gap-3 sm:grid-cols-2">
            <Feld
              label="Messung"
              hinweis={
                info
                  ? `${info.hinweis}. ${info.jahresziel ? "Zielwert wird auch Jahresziel der Übersicht." : ""}`
                  : "Ist-Wert tragt ihr beim Check-in selbst ein."
              }
            >
              <Select
                value={f.automatik}
                onValueChange={(v) => {
                  const a = automatikInfo(v as OkrAutomatik);
                  setze({
                    automatik: v as KrFormular["automatik"],
                    ...(a ? { einheit: a.einheit as OkrEinheit } : {}),
                  });
                }}
              >
                <SelectTrigger className="rounded-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manuell">Von Hand (Check-in)</SelectItem>
                  {OKR_AUTOMATIK.map((a) => (
                    <SelectItem key={a.wert} value={a.wert}>
                      Automatisch: {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Feld>
            <Feld label="Einheit">
              <Select
                value={f.einheit}
                disabled={!!info}
                onValueChange={(v) => setze({ einheit: v as OkrEinheit })}
              >
                <SelectTrigger className="rounded-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OKR_EINHEITEN.map((e) => (
                    <SelectItem key={e.wert} value={e.wert}>
                      {e.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Feld>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Feld
              label="Startwert"
              hinweis={
                heute != null
                  ? `Heute gemessen: ${wertFormat(heute, f.einheit)}`
                  : "Ausgangslage zu Jahresbeginn"
              }
            >
              <Input
                inputMode="decimal"
                value={f.startwert}
                onChange={(e) => setze({ startwert: e.target.value })}
              />
            </Feld>
            <Feld label="Zielwert" hinweis="Ambitioniert: 70 % gilt als gut">
              <Input
                inputMode="decimal"
                value={f.zielwert}
                onChange={(e) => setze({ zielwert: e.target.value })}
              />
            </Feld>
            <Feld
              label="Ist"
              hinweis={info ? "Wird automatisch gemessen" : "Aktueller Stand"}
            >
              <Input
                inputMode="decimal"
                value={info ? "" : f.istwert}
                disabled={!!info}
                placeholder={info ? "automatisch" : undefined}
                onChange={(e) => setze({ istwert: e.target.value })}
              />
            </Feld>
          </div>
          <Feld
            label="Zwischenziele je Quartal (optional, kumuliert)"
            hinweis="Stand, der zum Quartalsende erreicht sein soll. Leer = gleichmäßig über das Jahr."
          >
            <div className="grid grid-cols-4 gap-2">
              {QUARTALE.map((q, i) => (
                <Input
                  key={q}
                  inputMode="decimal"
                  placeholder={`Q${i + 1}`}
                  value={f[q]}
                  onChange={(e) => setze({ [q]: e.target.value })}
                />
              ))}
            </div>
          </Feld>
          <div className="grid gap-3 sm:grid-cols-2">
            <Feld label="Verantwortlich">
              <Input
                value={f.verantwortlich}
                onChange={(e) => setze({ verantwortlich: e.target.value })}
              />
            </Feld>
            <Feld
              label="Zuversicht (1–10)"
              hinweis="Wie sicher erreichen wir das Ziel? 5 = Münzwurf"
            >
              <Input
                inputMode="numeric"
                value={f.konfidenz}
                onChange={(e) => setze({ konfidenz: e.target.value })}
              />
            </Feld>
          </div>
          <Feld label="Notiz / Maßnahmen">
            <Textarea
              rows={2}
              value={f.notiz}
              onChange={(e) => setze({ notiz: e.target.value })}
            />
          </Feld>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onSchliessen}>
            Abbrechen
          </Button>
          <Button
            onClick={() => void speichern()}
            disabled={
              speichert || !f.titel.trim() || zahlAusEingabe(f.zielwert) == null
            }
          >
            {speichert ? <Loader2 className="size-4 animate-spin" /> : null}
            Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
