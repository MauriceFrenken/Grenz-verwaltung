-- Gesprächsnotizen zu Ziele & OKR (Kick-off, monatlicher OKR-Check, Quartalsreview).
-- Lesen für angemeldete Nutzer, Schreiben nur per Server-Funktion (service_role).
-- Bis diese Migration läuft, speichert die App in Storage dokumente/okr/gespraeche.json
-- und übernimmt den Inhalt danach automatisch.

create table if not exists public.okr_gespraeche (
  id uuid primary key default gen_random_uuid(),
  datum date not null,
  art text not null default 'okr_check' check (art in ('okr_check', 'kickoff', 'quartal', 'sonstiges')),
  titel text not null check (length(trim(titel)) > 0),
  teilnehmer jsonb not null default '[]'::jsonb,
  agenda text,
  notizen text,
  -- Liste von Texten.
  entscheidungen jsonb not null default '[]'::jsonb,
  -- Liste von {id, text, owner, termin, erledigt, keyResultId, trelloUrl}.
  massnahmen jsonb not null default '[]'::jsonb,
  -- IDs der besprochenen Objectives (okr_objectives.id).
  objective_ids jsonb not null default '[]'::jsonb,
  -- Liste von {pfad, name, groesse, typ, hochgeladenAm}; Dateien im Bucket dokumente/okr/gespraeche/.
  anhaenge jsonb not null default '[]'::jsonb,
  erstellt_von uuid references public.profiles (id) on delete set null,
  erstellt_am timestamptz not null default now(),
  geaendert_am timestamptz not null default now()
);
alter table public.okr_gespraeche add column if not exists anhaenge jsonb not null default '[]'::jsonb;
comment on table public.okr_gespraeche is 'Gesprächsnotizen zu Ziele & OKR: Agenda, Notizen, Entscheidungen, Maßnahmen mit Owner und Termin.';
create index if not exists okr_gespraeche_datum_idx on public.okr_gespraeche (datum desc);
create index if not exists okr_gespraeche_erstellt_von_idx on public.okr_gespraeche (erstellt_von);

alter table public.okr_gespraeche enable row level security;
drop policy if exists okr_gespraeche_select on public.okr_gespraeche;
create policy okr_gespraeche_select on public.okr_gespraeche for select to authenticated using (true);
