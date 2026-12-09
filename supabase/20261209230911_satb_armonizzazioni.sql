-- Copia della migrazione applicata al progetto Supabase "Lorenzo Hub" (versione 20261209230911).
-- Armonizzatore SATB: armonizzazioni salvate e condivise tra gli utenti del sito.
-- Chiunque usi il sito le vede, ne salva di nuove e le modifica; nessuno le cancella dal sito.
-- Ogni salvataggio sopra una esistente mette la versione precedente in armonizzazioni_versioni.
create schema if not exists satb;
comment on schema satb is 'Armonizzatore SATB: armonizzazioni salvate e condivise';

create table satb.armonizzazioni (
  id uuid primary key default gen_random_uuid(),
  titolo text not null check (char_length(btrim(titolo)) between 1 and 120),
  autore text check (autore is null or char_length(autore) <= 60),
  modificato_da text check (modificato_da is null or char_length(modificato_da) <= 60),
  tonalita text check (tonalita is null or char_length(tonalita) <= 40),
  dati jsonb not null check (jsonb_typeof(dati) = 'object' and octet_length(dati::text) <= 300000),
  abc text check (abc is null or octet_length(abc) <= 300000),
  versione integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table satb.armonizzazioni is 'Armonizzazioni salvate dal sito: dati = melodia, accordi e impostazioni per rifarla; abc = risultato a 4 voci';
create index armonizzazioni_updated_at_idx on satb.armonizzazioni (updated_at desc);

create table satb.armonizzazioni_versioni (
  id bigint generated always as identity primary key,
  armonizzazione_id uuid not null references satb.armonizzazioni(id) on delete cascade,
  versione integer not null,
  titolo text not null,
  autore text,
  modificato_da text,
  tonalita text,
  dati jsonb not null,
  abc text,
  salvata timestamptz not null,
  archiviata timestamptz not null default now()
);
comment on table satb.armonizzazioni_versioni is 'Versioni precedenti: ogni salvataggio sopra un''armonizzazione ne archivia qui la versione di prima';
create index armonizzazioni_versioni_idx on satb.armonizzazioni_versioni (armonizzazione_id, versione desc);

-- nuova: versione 1, date del server
create function satb.prima_di_inserire() returns trigger language plpgsql set search_path = '' as $$
begin
  new.titolo := btrim(new.titolo);
  new.versione := 1;
  new.created_at := now();
  new.updated_at := now();
  if new.modificato_da is null then new.modificato_da := new.autore; end if;
  return new;
end $$;

-- salvataggio sopra: archivia la versione di prima, aumenta la versione; id, autore e data di creazione non cambiano
create function satb.prima_di_aggiornare() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into satb.armonizzazioni_versioni (armonizzazione_id, versione, titolo, autore, modificato_da, tonalita, dati, abc, salvata)
  values (old.id, old.versione, old.titolo, old.autore, old.modificato_da, old.tonalita, old.dati, old.abc, old.updated_at);
  new.id := old.id;
  new.autore := old.autore;
  new.created_at := old.created_at;
  new.titolo := btrim(new.titolo);
  new.versione := old.versione + 1;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function satb.prima_di_inserire() from public, anon, authenticated;
revoke execute on function satb.prima_di_aggiornare() from public, anon, authenticated;

create trigger armonizzazioni_prima_di_inserire before insert on satb.armonizzazioni
  for each row execute function satb.prima_di_inserire();
create trigger armonizzazioni_prima_di_aggiornare before update on satb.armonizzazioni
  for each row execute function satb.prima_di_aggiornare();

alter table satb.armonizzazioni enable row level security;
create policy armonizzazioni_lettura on satb.armonizzazioni for select to anon, authenticated using (true);
create policy armonizzazioni_nuova on satb.armonizzazioni for insert to anon, authenticated with check (true);
create policy armonizzazioni_modifica on satb.armonizzazioni for update to anon, authenticated using (true) with check (true);

-- le versioni precedenti non si leggono dal sito: si recuperano dalla dashboard
alter table satb.armonizzazioni_versioni enable row level security;

grant usage on schema satb to anon, authenticated;
grant select, insert, update on satb.armonizzazioni to anon, authenticated;

alter role authenticator set pgrst.db_schemas = 'public,bw,td,pr,checklist,motore,planning_slittamenti,spese,satb';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
