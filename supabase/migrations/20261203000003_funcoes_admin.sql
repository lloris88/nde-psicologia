-- =====================================================================
-- Funções da área administrativa (só o administrador autenticado).
-- =====================================================================

-- Cria ou atualiza um semestre. Se p_turmas vier preenchido, SUBSTITUI as
-- turmas desse semestre (as conferências já gravadas não são apagadas).
create or replace function public.importar_semestre(
  p_rotulo text, p_validade date, p_calendario jsonb, p_turmas jsonb, p_ativar boolean)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id bigint;
  v_n  int := null;
begin
  if not app.is_admin() then raise exception 'acesso_negado'; end if;
  if coalesce(trim(p_rotulo), '') = '' then raise exception 'rotulo_obrigatorio'; end if;

  insert into public.semestres (rotulo, validade, calendario)
  values (trim(p_rotulo), p_validade, coalesce(p_calendario, '{}'::jsonb))
  on conflict (rotulo) do update
     set validade = excluded.validade, calendario = excluded.calendario, atualizado_em = now()
  returning id into v_id;

  if p_turmas is not null and jsonb_typeof(p_turmas) = 'array' then
    delete from public.turmas where semestre_id = v_id;
    insert into public.turmas (semestre_id, turma, professor, disciplina, cod_disciplina, id_turma_disc, turno, curso, dias, ead)
    select v_id, r.turma, coalesce(r.professor, ''), r.disciplina, coalesce(r.cod_disciplina, ''),
           coalesce(r.id_turma_disc, ''), coalesce(r.turno, ''), coalesce(r.curso, ''),
           coalesce(r.dias, '{}'), coalesce(r.ead, false)
      from jsonb_to_recordset(p_turmas) as r(turma text, professor text, disciplina text, cod_disciplina text,
                                             id_turma_disc text, turno text, curso text, dias int[], ead boolean)
     where coalesce(r.turma, '') <> '' and coalesce(r.disciplina, '') <> '';
    get diagnostics v_n = row_count;
  end if;

  if p_ativar then
    update public.semestres set ativo = false where ativo and id <> v_id;
    update public.semestres set ativo = true, atualizado_em = now() where id = v_id;
  end if;

  return jsonb_build_object('id', v_id, 'turmas', v_n);
end;
$$;

create or replace function public.ativar_semestre(p_id bigint)
returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'acesso_negado'; end if;
  if not exists (select 1 from public.semestres where id = p_id) then raise exception 'semestre_inexistente'; end if;
  update public.semestres set ativo = false where ativo and id <> p_id;
  update public.semestres set ativo = true, atualizado_em = now() where id = p_id;
end;
$$;

-- Resumo para a lista de semestres.
create or replace function public.resumo_semestres()
returns table (id bigint, rotulo text, validade date, ativo boolean, calendario jsonb,
               qtd_turmas bigint, qtd_professores bigint, qtd_conferencias bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'acesso_negado'; end if;
  return query
  select s.id, s.rotulo, s.validade, s.ativo, s.calendario,
         (select count(*) from public.turmas t where t.semestre_id = s.id),
         (select count(distinct app.tokens(t.professor)) from public.turmas t where t.semestre_id = s.id and t.professor <> ''),
         (select count(*) from public.conferencias c where c.semestre_id = s.id)
    from public.semestres s
   order by s.criado_em desc;
end;
$$;

revoke all on function public.importar_semestre(text, date, jsonb, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.ativar_semestre(bigint) from public, anon, authenticated;
revoke all on function public.resumo_semestres() from public, anon, authenticated;
grant execute on function public.importar_semestre(text, date, jsonb, jsonb, boolean) to authenticated;
grant execute on function public.ativar_semestre(bigint) to authenticated;
grant execute on function public.resumo_semestres() to authenticated;
