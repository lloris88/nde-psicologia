-- =====================================================================
-- Conferência de Provas: tabelas, normalização e segurança (RLS)
-- =====================================================================
-- Regra geral: o papel anônimo (anon) NÃO lê nem escreve em nenhuma tabela.
-- Só o administrador autenticado acessa as tabelas. O público usa apenas
-- as funções buscar_turma e registrar_conferencia (ver migration 2).

-- Esquema interno para funções auxiliares (não é exposto pela API REST).
create schema if not exists app;
revoke all on schema app from public, anon;
grant usage on schema app to authenticated;

-- Mesma normalização do app: sem acento, maiúsculas, só letras e números.
create or replace function app.nk(x text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select upper(regexp_replace(
    translate(coalesce(x, ''),
      'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
      'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'),
    '[^A-Za-z0-9]', '', 'g'));
$$;

-- Mesma comparação de nomes do app: palavras normalizadas e em ordem alfabética.
create or replace function app.tokens(x text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(string_agg(t, ' ' order by t collate "C"), '')
  from unnest(regexp_split_to_array(upper(translate(coalesce(x, ''),
      'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
      'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')), '[^A-Z0-9]+')) as t
  where t <> '';
$$;

-- E-mail fixo da conta de administrador (a senha fica só no Supabase Auth).
create or replace function app.is_admin() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'email', '') = 'admin@conferencia.local'
     and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false;
$$;

revoke all on all functions in schema app from public, anon;
grant execute on all functions in schema app to authenticated;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table public.semestres (
  id          bigint generated always as identity primary key,
  rotulo      text not null unique check (length(rotulo) between 1 and 40),
  validade    date,
  ativo       boolean not null default false,
  calendario  jsonb not null default '{}'::jsonb,   -- {"N1":{"ini":"2026-09-21","fim":"2026-09-26"}, "N2":…, "SEG":…, "EX":…}
  criado_em   timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- No máximo um semestre ativo.
create unique index semestres_um_ativo on public.semestres (ativo) where ativo;

create table public.turmas (
  id             bigint generated always as identity primary key,
  semestre_id    bigint not null references public.semestres(id) on delete cascade,
  turma          text not null,
  professor      text not null default '',
  disciplina     text not null,
  cod_disciplina text not null default '',
  id_turma_disc  text not null default '',
  turno          text not null default '',
  curso          text not null default '',
  dias           int[] not null default '{}',     -- 0 = domingo … 6 = sábado
  ead            boolean not null default false,
  turma_nk       text generated always as (app.nk(turma)) stored
);
create index turmas_semestre_turma on public.turmas (semestre_id, turma_nk);

create table public.conferencias (
  id              bigint generated always as identity primary key,
  semestre_id     bigint not null references public.semestres(id) on delete restrict,
  prova_chave     text not null,
  tentativa       int not null check (tentativa >= 1),
  professor       text not null,
  turma           text not null,
  disciplina      text not null,
  cod_disciplina  text not null default '',
  tipo_avaliacao  text not null,
  data_aplicacao  date,
  qtd_erros       int not null default 0 check (qtd_erros >= 0),
  qtd_avisos      int not null default 0 check (qtd_avisos >= 0),
  sem_pendencias  boolean not null,
  categorias_erro text[] not null default '{}',
  protocolo       text not null unique,
  criado_em       timestamptz not null default now()
);
create index conferencias_chave_data on public.conferencias (prova_chave, criado_em);
create index conferencias_semestre on public.conferencias (semestre_id, criado_em);
create index conferencias_criado on public.conferencias (criado_em);

-- ---------------------------------------------------------------------
-- Permissões: nada para anon; admin via RLS
-- ---------------------------------------------------------------------
alter table public.semestres    enable row level security;
alter table public.turmas       enable row level security;
alter table public.conferencias enable row level security;

revoke all on public.semestres, public.turmas, public.conferencias from public, anon, authenticated;
grant select, update, delete on public.semestres, public.turmas, public.conferencias to authenticated;

create policy admin_semestres on public.semestres for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy admin_turmas on public.turmas for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy admin_conferencias on public.conferencias for all to authenticated
  using (app.is_admin()) with check (app.is_admin());

-- Objetos criados no futuro neste esquema também não ficam abertos ao anon.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;
