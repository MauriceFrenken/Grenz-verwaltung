-- OKR (Objectives & Key Results) je Jahr, gepflegt unter Hauptmenü › Ziele & OKR.
-- Lesen für angemeldete Nutzer, Schreiben nur per Server-Funktion (service_role).

create table if not exists public.okr_objectives (
  id uuid primary key default gen_random_uuid(),
  jahr integer not null check (jahr between 2000 and 2100),
  titel text not null check (length(trim(titel)) > 0),
  beschreibung text,
  verantwortlich text,
  themenfeld text,
  reihenfolge integer not null default 0,
  erstellt_von uuid references public.profiles (id) on delete set null,
  erstellt_am timestamptz not null default now(),
  geaendert_am timestamptz not null default now()
);
comment on table public.okr_objectives is 'OKR: qualitative Ziele (Objectives) von Grenz & Co. je Jahr.';
create index if not exists okr_objectives_jahr_idx on public.okr_objectives (jahr, reihenfolge);
create index if not exists okr_objectives_erstellt_von_idx on public.okr_objectives (erstellt_von);

create table if not exists public.okr_key_results (
  id uuid primary key default gen_random_uuid(),
  objective_id uuid not null references public.okr_objectives (id) on delete cascade,
  titel text not null check (length(trim(titel)) > 0),
  einheit text not null default 'anzahl' check (einheit in ('euro', 'anzahl', 'prozent', 'monate')),
  -- Automatisch gemessen aus App-Daten (Bank/Salesforce), sonst null = Ist von Hand.
  automatik text check (automatik in ('provision_netto', 'verkaeufe', 'neue_mandate', 'aktive_mandate', 'provision_vertrag', 'runway_monate')),
  startwert numeric not null default 0,
  zielwert numeric not null,
  istwert numeric,
  -- Zwischenziele kumuliert je Quartal, z. B. {"q1": 100000, "q2": 220000}.
  quartalsziele jsonb not null default '{}'::jsonb,
  verantwortlich text,
  konfidenz integer check (konfidenz between 1 and 10),
  notiz text,
  reihenfolge integer not null default 0,
  geaendert_am timestamptz not null default now()
);
comment on table public.okr_key_results is 'OKR: messbare Schlüsselergebnisse je Objective (Start, Ziel, Ist).';
create index if not exists okr_key_results_objective_idx on public.okr_key_results (objective_id, reihenfolge);

create table if not exists public.okr_rueckblick (
  jahr integer primary key check (jahr between 2000 and 2100),
  gut text,
  schlecht text,
  konsequenzen text,
  geaendert_von uuid references public.profiles (id) on delete set null,
  geaendert_am timestamptz not null default now()
);
comment on table public.okr_rueckblick is 'Jahresrückblick (was lief gut, was nicht, Konsequenzen) für den Zielabgleich.';
create index if not exists okr_rueckblick_geaendert_von_idx on public.okr_rueckblick (geaendert_von);

alter table public.okr_objectives enable row level security;
alter table public.okr_key_results enable row level security;
alter table public.okr_rueckblick enable row level security;

drop policy if exists okr_objectives_select on public.okr_objectives;
create policy okr_objectives_select on public.okr_objectives for select to authenticated using (true);
drop policy if exists okr_key_results_select on public.okr_key_results;
create policy okr_key_results_select on public.okr_key_results for select to authenticated using (true);
drop policy if exists okr_rueckblick_select on public.okr_rueckblick;
create policy okr_rueckblick_select on public.okr_rueckblick for select to authenticated using (true);
