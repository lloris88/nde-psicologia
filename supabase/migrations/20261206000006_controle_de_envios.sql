-- =====================================================================
-- Planilha de controle de envios para a impressão + dados da coordenadora
-- para copiar no formulário. Só o administrador acessa (RLS).
-- =====================================================================

-- Uma linha por envio marcado: prova (turma + disciplina + professor) e tipo.
create table if not exists public.controle_envios (
  id          bigint generated always as identity primary key,
  semestre_id bigint not null references public.semestres(id) on delete cascade,
  chave       text not null check (length(chave) between 3 and 400),
  tipo        text not null check (tipo in ('N1', 'N2', '2CH', 'EX')),
  enviado_em  timestamptz not null default now(),
  unique (semestre_id, chave, tipo)
);

-- Dados da coordenadora (nome, matrícula, e-mail). Uma única linha.
-- Ficam só no banco, nunca no código público.
create table if not exists public.perfil (
  id            int primary key default 1 check (id = 1),
  nome          text not null default '' check (length(nome) <= 200),
  matricula     text not null default '' check (length(matricula) <= 60),
  email         text not null default '' check (length(email) <= 200),
  atualizado_em timestamptz not null default now()
);

alter table public.controle_envios enable row level security;
alter table public.perfil          enable row level security;

revoke all on public.controle_envios, public.perfil from public, anon, authenticated;
grant select, insert, delete on public.controle_envios to authenticated;
grant select, insert, update on public.perfil to authenticated;

create policy admin_controle on public.controle_envios for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
create policy admin_perfil on public.perfil for all to authenticated
  using (app.is_admin()) with check (app.is_admin());
