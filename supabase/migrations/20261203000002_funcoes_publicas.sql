-- =====================================================================
-- Funções que o público (anon) pode chamar. Rodam como dono (security
-- definer), mas só devolvem/gravam o estritamente necessário.
-- =====================================================================

-- Devolve só as linhas de UMA turma do semestre ativo, mais rótulo,
-- validade e calendário. Com código vazio, devolve só o semestre.
create or replace function public.buscar_turma(codigo_turma text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.semestres;
  k text := app.nk(left(coalesce(codigo_turma, ''), 80));
  linhas jsonb := '[]'::jsonb;
begin
  select * into s from public.semestres where ativo limit 1;
  if not found then
    return jsonb_build_object('semestre', null, 'linhas', linhas);
  end if;
  if k <> '' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'turma', t.turma, 'prof', t.professor, 'disc', t.disciplina,
             'cod', t.cod_disciplina, 'id', t.id_turma_disc, 'turno', t.turno,
             'curso', t.curso, 'dias', to_jsonb(t.dias), 'ead', t.ead) order by t.id), '[]'::jsonb)
      into linhas
      from public.turmas t
     where t.semestre_id = s.id and t.turma_nk = k;
  end if;
  return jsonb_build_object(
    'semestre', jsonb_build_object('rotulo', s.rotulo, 'validade', s.validade, 'calendario', s.calendario),
    'linhas', linhas);
end;
$$;

-- Registra uma conferência. Não recebe PDF nem texto da prova.
-- payload: {turma, cod_disciplina, disciplina, professor, tipo_avaliacao,
--           data_aplicacao (aaaa-mm-dd), qtd_erros, qtd_avisos, categorias_erro[]}
create or replace function public.registrar_conferencia(payload jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_sem    bigint;
  v_turma  text := left(coalesce(payload ->> 'turma', ''), 80);
  v_cod    text := left(coalesce(payload ->> 'cod_disciplina', ''), 80);
  v_disc   text := left(coalesce(payload ->> 'disciplina', ''), 200);
  v_prof   text := left(coalesce(payload ->> 'professor', ''), 200);
  v_tipo   text := upper(coalesce(payload ->> 'tipo_avaliacao', ''));
  v_data   date;
  v_err    int;
  v_av     int;
  v_cat    text[];
  t        public.turmas;
  n        int;
  v_chave  text;
  v_tent   int;
  v_prot   text;
  alfabeto constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';  -- sem 0/O, 1/I/L
  b        bytea;
  i        int;
begin
  if jsonb_typeof(payload) is distinct from 'object' then
    raise exception 'payload_invalido';
  end if;

  select id into v_sem from public.semestres where ativo;
  if v_sem is null then raise exception 'sem_semestre_ativo'; end if;

  if v_tipo not in ('TESTE','N1','N2','2CHN1','2CHN2','EXAMEFINAL') then v_tipo := 'INDEFINIDO'; end if;

  begin
    v_err := (payload ->> 'qtd_erros')::int;
    v_av  := (payload ->> 'qtd_avisos')::int;
  exception when others then raise exception 'payload_invalido';
  end;
  if v_err is null or v_av is null or v_err not between 0 and 500 or v_av not between 0 and 500 then
    raise exception 'payload_invalido';
  end if;

  begin
    v_data := nullif(payload ->> 'data_aplicacao', '')::date;
  exception when others then v_data := null;
  end;

  select coalesce(array_agg(c order by c), '{}') into v_cat
    from (select distinct c
            from jsonb_array_elements_text(
                   case when jsonb_typeof(payload -> 'categorias_erro') = 'array'
                        then payload -> 'categorias_erro' else '[]'::jsonb end) as c
           where c ~ '^[a-z0-9_]{1,40}$'
           limit 40) x;

  -- A turma/disciplina tem de existir no semestre ativo.
  -- O professor gravado é sempre o da PLANILHA.
  select * into t
    from public.turmas x
   where x.semestre_id = v_sem and x.turma_nk = app.nk(v_turma)
     and ((app.nk(v_cod) <> '' and (app.nk(x.cod_disciplina) = app.nk(v_cod) or app.nk(x.id_turma_disc) = app.nk(v_cod)))
          or (app.nk(v_disc) <> '' and app.nk(x.disciplina) = app.nk(v_disc)))
     and x.professor <> '' and app.tokens(x.professor) = app.tokens(v_prof)
   order by x.id limit 1;
  if not found then
    -- Nome do professor diferente: aceita só se a turma/disciplina tiver um único professor.
    select count(distinct app.tokens(x.professor)) into n
      from public.turmas x
     where x.semestre_id = v_sem and x.turma_nk = app.nk(v_turma) and x.professor <> ''
       and ((app.nk(v_cod) <> '' and (app.nk(x.cod_disciplina) = app.nk(v_cod) or app.nk(x.id_turma_disc) = app.nk(v_cod)))
            or (app.nk(v_disc) <> '' and app.nk(x.disciplina) = app.nk(v_disc)));
    if n <> 1 then raise exception 'turma_ou_professor_nao_encontrado'; end if;
    select * into t
      from public.turmas x
     where x.semestre_id = v_sem and x.turma_nk = app.nk(v_turma) and x.professor <> ''
       and ((app.nk(v_cod) <> '' and (app.nk(x.cod_disciplina) = app.nk(v_cod) or app.nk(x.id_turma_disc) = app.nk(v_cod)))
            or (app.nk(v_disc) <> '' and app.nk(x.disciplina) = app.nk(v_disc)))
     order by x.id limit 1;
  end if;

  -- Mesma prova entre tentativas: semestre + turma + disciplina + tipo + professor.
  v_chave := md5(concat_ws('|', v_sem::text, t.turma_nk, app.nk(t.disciplina), v_tipo, app.tokens(t.professor)));

  perform pg_advisory_xact_lock(hashtext(v_chave));

  -- Limites contra abuso.
  if (select count(*) from public.conferencias
       where prova_chave = v_chave and criado_em > now() - interval '1 hour') >= 30 then
    raise exception 'limite_excedido';
  end if;
  if (select count(*) from public.conferencias where criado_em > now() - interval '1 hour') >= 3000 then
    raise exception 'limite_excedido';
  end if;

  select count(*) + 1 into v_tent from public.conferencias where prova_chave = v_chave;

  -- Protocolo curto, ex.: 7K2M-9QXA
  loop
    b := extensions.gen_random_bytes(8);
    v_prot := '';
    for i in 0..7 loop
      v_prot := v_prot || substr(alfabeto, (get_byte(b, i) % length(alfabeto)) + 1, 1);
      if i = 3 then v_prot := v_prot || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.conferencias where protocolo = v_prot);
  end loop;

  insert into public.conferencias
    (semestre_id, prova_chave, tentativa, professor, turma, disciplina, cod_disciplina,
     tipo_avaliacao, data_aplicacao, qtd_erros, qtd_avisos, sem_pendencias, categorias_erro, protocolo)
  values
    (v_sem, v_chave, v_tent, t.professor, t.turma, t.disciplina,
     coalesce(nullif(t.cod_disciplina, ''), t.id_turma_disc),
     v_tipo, v_data, v_err, v_av, (v_err = 0 and v_av = 0), v_cat, v_prot);

  return jsonb_build_object('protocolo', v_prot, 'tentativa', v_tent);
end;
$$;

revoke all on function public.buscar_turma(text) from public, anon, authenticated;
revoke all on function public.registrar_conferencia(jsonb) from public, anon, authenticated;
grant execute on function public.buscar_turma(text) to anon, authenticated;
grant execute on function public.registrar_conferencia(jsonb) to anon, authenticated;
