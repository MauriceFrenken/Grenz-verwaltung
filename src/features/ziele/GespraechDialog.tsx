/** Dialog zum Anlegen und Bearbeiten einer Gesprächsnotiz (Kick-off, OKR-Check, Quartalsreview). */

import { useEffect, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  AGENDA_VORLAGE,
  GESPRAECH_ARTEN,
  standardTitel,
  STANDARD_TEILNEHMER,
  type Gespraech,
  type GespraechArt,
  type Massnahme,
} from "@/lib/okr/gespraeche";
import type { Objective } from "@/lib/okr/typen";
import { cn } from "@/lib/utils";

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
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-heading">{label}</span>
      {children}
      {hinweis ? (
        <span className="text-xs text-text-muted">{hinweis}</span>
      ) : null}
    </div>
  );
}

const OHNE_KR = "ohne";

type Formular = {
  datum: string;
  art: GespraechArt;
  titel: string;
  teilnehmer: string;
  agenda: string;
  notizen: string;
  entscheidungen: string[];
  massnahmen: Massnahme[];
  objectiveIds: string[];
};

function neueMassnahme(): Massnahme {
  return {
    id: crypto.randomUUID(),
    text: "",
    owner: null,
    termin: null,
    erledigt: false,
    keyResultId: null,
    trelloUrl: null,
  };
}

function formularAus(
  g: Gespraech | null,
  art: GespraechArt,
  heute: string,
): Formular {
  if (g)
    return {
      datum: g.datum,
      art: g.art,
      titel: g.titel,
      teilnehmer: g.teilnehmer.join(", "),
      agenda: g.agenda ?? "",
      notizen: g.notizen ?? "",
      entscheidungen: g.entscheidungen.length ? g.entscheidungen : [""],
      massnahmen: g.massnahmen.length ? g.massnahmen : [neueMassnahme()],
      objectiveIds: g.objectiveIds,
    };
  return {
    datum: heute,
    art,
    titel: standardTitel(art, heute),
    teilnehmer: STANDARD_TEILNEHMER.join(", "),
    agenda: AGENDA_VORLAGE[art],
    notizen: "",
    entscheidungen: [""],
    massnahmen: [neueMassnahme()],
    objectiveIds: [],
  };
}

export function GespraechDialog({
  offen,
  gespraech,
  neueArt,
  heute,
  objectives,
  onSchliessen,
  onGespeichert,
}: {
  offen: boolean;
  gespraech: Gespraech | null;
  neueArt: GespraechArt;
  heute: string;
  objectives: Objective[];
  onSchliessen: () => void;
  onGespeichert: () => void;
}) {
  const { session } = useAuth();
  const [f, setF] = useState<Formular>(() =>
    formularAus(gespraech, neueArt, heute),
  );
  const [titelVonHand, setTitelVonHand] = useState(false);
  const [speichert, setSpeichert] = useState(false);

  useEffect(() => {
    if (!offen) return;
    setF(formularAus(gespraech, neueArt, heute));
    setTitelVonHand(!!gespraech);
  }, [offen, gespraech, neueArt, heute]);

  const setze = (teil: Partial<Formular>) => setF((x) => ({ ...x, ...teil }));

  function artOderDatum(teil: { art?: GespraechArt; datum?: string }) {
    setF((x) => {
      const art = teil.art ?? x.art;
      const datum = teil.datum ?? x.datum;
      const agendaUnveraendert =
        !x.agenda.trim() || x.agenda === AGENDA_VORLAGE[x.art];
      return {
        ...x,
        art,
        datum,
        titel: titelVonHand || !datum ? x.titel : standardTitel(art, datum),
        agenda: agendaUnveraendert ? AGENDA_VORLAGE[art] : x.agenda,
      };
    });
  }

  const namen = [
    ...new Set(
      [
        ...f.teilnehmer.split(",").map((t) => t.trim()),
        ...STANDARD_TEILNEHMER,
      ].filter(Boolean),
    ),
  ];
  const krs = objectives.flatMap((o) =>
    o.keyResults.map((k) => ({ ...k, objective: o.titel })),
  );

  function massnahmeSetzen(i: number, teil: Partial<Massnahme>) {
    setF((x) => ({
      ...x,
      massnahmen: x.massnahmen.map((m, j) => (j === i ? { ...m, ...teil } : m)),
    }));
  }

  async function speichern() {
    setSpeichert(true);
    try {
      const { gespraechSpeichernFn } =
        await import("@/lib/okr/gespraeche-server-fn");
      await gespraechSpeichernFn({
        data: {
          supabaseAccessToken: session?.access_token ?? "",
          gespraech: {
            id: gespraech?.id,
            datum: f.datum,
            art: f.art,
            titel: f.titel,
            teilnehmer: f.teilnehmer.split(","),
            agenda: f.agenda,
            notizen: f.notizen,
            entscheidungen: f.entscheidungen,
            massnahmen: f.massnahmen,
            objectiveIds: f.objectiveIds,
          },
        },
      });
      toast.success("Gesprächsnotiz gespeichert");
      onGespeichert();
    } catch (e) {
      toast.error(apiFehlermeldung(e));
    }
    setSpeichert(false);
  }

  return (
    <Dialog open={offen} onOpenChange={(o) => !o && onSchliessen()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {gespraech ? "Gesprächsnotiz bearbeiten" : "Neue Gesprächsnotiz"}
          </DialogTitle>
          <DialogDescription>
            Agenda, Notizen, Entscheidungen und Maßnahmen mit Owner und Termin.
            Offene Maßnahmen erscheinen oben in der Liste, bis sie erledigt
            sind.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-[10rem_14rem_1fr]">
            <Feld label="Datum">
              <Input
                type="date"
                value={f.datum}
                onChange={(e) => artOderDatum({ datum: e.target.value })}
              />
            </Feld>
            <Feld label="Art">
              <Select
                value={f.art}
                onValueChange={(v) => artOderDatum({ art: v as GespraechArt })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GESPRAECH_ARTEN.map((a) => (
                    <SelectItem key={a.wert} value={a.wert}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Feld>
            <Feld label="Titel">
              <Input
                value={f.titel}
                onChange={(e) => {
                  setTitelVonHand(true);
                  setze({ titel: e.target.value });
                }}
              />
            </Feld>
          </div>

          <Feld label="Teilnehmer" hinweis="Mehrere Namen mit Komma trennen">
            <Input
              value={f.teilnehmer}
              onChange={(e) => setze({ teilnehmer: e.target.value })}
            />
          </Feld>

          {objectives.length ? (
            <Feld label="Bezug zu Objectives (optional)">
              <div className="flex flex-wrap gap-2">
                {objectives.map((o) => {
                  const an = f.objectiveIds.includes(o.id);
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() =>
                        setze({
                          objectiveIds: an
                            ? f.objectiveIds.filter((x) => x !== o.id)
                            : [...f.objectiveIds, o.id],
                        })
                      }
                      className={cn(
                        "border px-2 py-1 text-left text-xs",
                        an
                          ? "border-[var(--gc-navy)] bg-[var(--gc-navy)] text-white"
                          : "border-hairline text-text-muted hover:text-heading",
                      )}
                    >
                      {o.jahr} · {o.titel}
                    </button>
                  );
                })}
              </div>
            </Feld>
          ) : null}

          <Feld label="Agenda">
            <Textarea
              rows={5}
              value={f.agenda}
              onChange={(e) => setze({ agenda: e.target.value })}
            />
          </Feld>

          <Feld label="Notizen">
            <Textarea
              rows={8}
              value={f.notizen}
              placeholder="Was wurde besprochen? Stand der Key Results, Gründe, Einschätzungen …"
              onChange={(e) => setze({ notizen: e.target.value })}
            />
          </Feld>

          <Feld label="Entscheidungen">
            <div className="flex flex-col gap-2">
              {f.entscheidungen.map((e, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    value={e}
                    placeholder="z. B. Provisionsziel 2027: 500 T€ netto"
                    onChange={(ev) =>
                      setze({
                        entscheidungen: f.entscheidungen.map((x, j) =>
                          j === i ? ev.target.value : x,
                        ),
                      })
                    }
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Entscheidung entfernen"
                    onClick={() =>
                      setze({
                        entscheidungen: f.entscheidungen.filter(
                          (_, j) => j !== i,
                        ),
                      })
                    }
                  >
                    <X className="size-4" strokeWidth={1.5} />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() =>
                  setze({ entscheidungen: [...f.entscheidungen, ""] })
                }
              >
                <Plus className="size-4" strokeWidth={1.5} />
                Entscheidung
              </Button>
            </div>
          </Feld>

          <Feld label="Maßnahmen">
            <datalist id="gespraech-owner">
              {namen.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <div className="flex flex-col gap-3">
              {f.massnahmen.map((m, i) => (
                <div
                  key={m.id}
                  className="flex flex-col gap-2 border border-hairline p-2"
                >
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={m.erledigt}
                      aria-label="Erledigt"
                      onCheckedChange={(c) =>
                        massnahmeSetzen(i, { erledigt: c === true })
                      }
                    />
                    <Input
                      value={m.text}
                      placeholder="Was ist zu tun?"
                      onChange={(e) =>
                        massnahmeSetzen(i, { text: e.target.value })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Maßnahme entfernen"
                      onClick={() =>
                        setze({
                          massnahmen: f.massnahmen.filter((_, j) => j !== i),
                        })
                      }
                    >
                      <X className="size-4" strokeWidth={1.5} />
                    </Button>
                  </div>
                  <div className="grid gap-2 pl-6 sm:grid-cols-[1fr_10rem_1fr]">
                    <Input
                      value={m.owner ?? ""}
                      list="gespraech-owner"
                      placeholder="Owner"
                      onChange={(e) =>
                        massnahmeSetzen(i, { owner: e.target.value || null })
                      }
                    />
                    <Input
                      type="date"
                      value={m.termin ?? ""}
                      aria-label="Termin"
                      onChange={(e) =>
                        massnahmeSetzen(i, { termin: e.target.value || null })
                      }
                    />
                    <Select
                      value={m.keyResultId ?? OHNE_KR}
                      onValueChange={(v) =>
                        massnahmeSetzen(i, {
                          keyResultId: v === OHNE_KR ? null : v,
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Key Result" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={OHNE_KR}>Ohne Key Result</SelectItem>
                        {krs.map((k) => (
                          <SelectItem key={k.id} value={k.id}>
                            {k.titel}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() =>
                  setze({ massnahmen: [...f.massnahmen, neueMassnahme()] })
                }
              >
                <Plus className="size-4" strokeWidth={1.5} />
                Maßnahme
              </Button>
            </div>
          </Feld>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onSchliessen}>
            Abbrechen
          </Button>
          <Button
            onClick={() => void speichern()}
            disabled={speichert || !f.datum}
          >
            {speichert ? <Loader2 className="size-4 animate-spin" /> : null}
            Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
