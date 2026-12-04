# Conferência de Provas

Site estático (Vite + GitHub Pages) com banco no Supabase.

- **`/`**: área livre para os professores. O PDF é lido só no navegador e nunca é enviado. Os dados da turma vêm da função `buscar_turma`, e cada conferência é registrada por `registrar_conferencia`, que devolve um protocolo e o número da tentativa.
- **`/admin/`**: área da coordenação, protegida por senha (Supabase Auth). Ali ficam o semestre (planilha + calendário), as conferências recebidas e o desempenho dos professores.

## Segurança
- Todas as tabelas têm RLS ativado. O papel anônimo não tem nenhum privilégio sobre elas e só pode executar `buscar_turma` e `registrar_conferencia`.
- O administrador é a conta `admin@conferencia.local` do Supabase Auth (a senha fica só no Supabase). O cadastro público fica desligado.
- O repositório é público: **nunca** versione planilhas, PDFs, `.env*` ou a chave `service_role`. O `.gitignore` já bloqueia esses arquivos.
- Teste de segurança como visitante anônimo: `VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... bash scripts/testar-seguranca.sh`

## Desenvolvimento
```bash
cp .env.example .env.local   # preencha URL e chave pública
npm install
npm run dev
npm test
```

## Para remover o protocolo do relatório
Em `src/conferencia/conferencia.js`, troque `PROTOCOLO_NO_RELATORIO = true` para `false`.

## Banco
Uma "prova" (para contar tentativas) = semestre + turma + disciplina + tipo de avaliação + modelo + professor.

As migrations ficam em `supabase/migrations/`. Para recriar o banco do zero, rode os três arquivos em ordem no SQL Editor do Supabase.
