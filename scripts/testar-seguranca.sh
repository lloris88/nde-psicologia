#!/usr/bin/env bash
# Testa, como visitante ANÔNIMO (só com a chave pública), que nenhuma tabela pode ser lida
# ou alterada e que só as duas funções públicas respondem.
# Uso: VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... bash scripts/testar-seguranca.sh
set -u
U="$VITE_SUPABASE_URL"; K="$VITE_SUPABASE_ANON_KEY"; falhas=0
req(){ curl -s -o /tmp/resp.$$ -w '%{http_code}' "$@" -H "apikey: $K" -H 'Content-Type: application/json'; }
espera_bloqueio(){ # descricao, codigo
  local corpo; corpo=$(head -c 160 /tmp/resp.$$); [[ -n "${VERBOSO:-}" ]] && echo "        $corpo"
  if [[ "$2" =~ ^2 ]] && [[ "$corpo" != "[]" ]]; then echo "FALHOU  $1 -> HTTP $2 $corpo"; falhas=$((falhas+1));
  elif [[ "$2" =~ ^2 ]]; then echo "FALHOU? $1 -> HTTP $2 (lista vazia, mas deveria negar)"; falhas=$((falhas+1));
  else echo "ok      $1 -> HTTP $2 bloqueado"; fi
}
declare -A COL=([semestres]=rotulo [turmas]=turma [conferencias]=professor [controle_envios]=tipo [perfil]=nome)
for t in semestres turmas conferencias controle_envios perfil; do
  c=$(req "$U/rest/v1/$t?select=*"); espera_bloqueio "ler $t" "$c"
  c=$(req -X POST "$U/rest/v1/$t" -d '{}'); espera_bloqueio "inserir em $t" "$c"
  c=$(req -X PATCH "$U/rest/v1/$t?id=gt.0" -d "{\"${COL[$t]}\":\"invasor\"}"); espera_bloqueio "alterar $t" "$c"
  c=$(req -X DELETE "$U/rest/v1/$t?id=gt.0"); espera_bloqueio "apagar $t" "$c"
done
c=$(req -X POST "$U/rest/v1/rpc/importar_semestre" -d '{"p_rotulo":"invasor","p_validade":null,"p_calendario":{},"p_turmas":[],"p_ativar":true}'); espera_bloqueio "função admin importar_semestre" "$c"
c=$(req -X POST "$U/rest/v1/rpc/ativar_semestre" -d '{"p_id":1}'); espera_bloqueio "função admin ativar_semestre" "$c"
c=$(req -X POST "$U/rest/v1/rpc/resumo_semestres" -d '{}'); espera_bloqueio "função admin resumo_semestres" "$c"
c=$(req -X POST "$U/graphql/v1" -d '{"query":"{ conferenciasCollection { edges { node { id protocolo } } } }"}')
if grep -q '"protocolo"' /tmp/resp.$$; then echo "FALHOU  graphql expôs dados"; falhas=$((falhas+1)); else echo "ok      graphql não expõe conferências (HTTP $c)"; fi
c=$(req -X POST "$U/rest/v1/rpc/buscar_turma" -d '{"codigo_turma":""}')
[[ "$c" == 200 ]] && echo "ok      buscar_turma responde (HTTP 200): $(head -c 120 /tmp/resp.$$)" || { echo "FALHOU  buscar_turma HTTP $c"; falhas=$((falhas+1)); }
c=$(req -X POST "$U/rest/v1/rpc/registrar_conferencia" -d '{"payload":{"turma":"NAO-EXISTE","qtd_erros":0,"qtd_avisos":0}}')
echo "info    registrar_conferencia com turma inexistente -> HTTP $c $(head -c 120 /tmp/resp.$$)"
rm -f /tmp/resp.$$
echo; [[ $falhas == 0 ]] && echo "TUDO BLOQUEADO COMO ESPERADO" || echo "$falhas FALHA(S)"
