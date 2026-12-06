// Planilha de controle de envios para a impressão (área da coordenação).
import { strip, nk, tokens } from "./normaliza.js";

/** A disciplina tem prova? Não têm: projetos (extensão, pesquisa…), estágios (qualquer tipo),
    tópicos, TCC e disciplinas online (EAD). */
export function temProva(t){
  if(t.ead) return false;
  /* Turmas de estudo dirigido (código com "EST.DIR", ex.: PSI.M.2026/2.EST.DIR) não têm prova. */
  if(/EST\W*DIR/i.test(t.turma || "")) return false;
  const d = " " + strip(t.disciplina || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ") + " ";
  return !/ (PROJETO|PROJETOS|ESTAGIO|ESTAGIOS|TOPICO|TOPICOS|TCC) /.test(d) && !/ TRABALHO DE CONCLUSAO /.test(d);
}

/** Identifica a mesma prova entre a planilha, as conferências e as marcações: turma + disciplina + professor. */
export const chaveControle = (turma, disciplina, professor) => [nk(turma), nk(disciplina), tokens(professor)].join("|");

/** Tipo da conferência → coluna da planilha de controle. */
export const COLUNA_DO_TIPO = {N1:"N1", N2:"N2", "2CHN1":"2CH", "2CHN2":"2CH", EXAMEFINAL:"EX"};

const MINUSCULAS = new Set(["a", "à", "o", "e", "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos", "com", "para", "por"]);
const ROMANO = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i;
/** "PSICOLOGIA DO DESENVOLVIMENTO ADULTO E IDOSO" → "Psicologia do Desenvolvimento Adulto e Idoso";
    "PROJETO DE EXTENSÃO III" → "Projeto de Extensão III"; siglas sem vogal (TCC) ficam em maiúsculas. */
export function nomeProprio(s){
  return String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase().split(" ").map((w, i) => {
    if(ROMANO.test(w) || (w.length > 1 && !/[aeiouáàâãéêíóôõú]/i.test(w))) return w.toUpperCase();
    if(i > 0 && MINUSCULAS.has(w)) return w;
    return w.replace(/^(\p{L})/u, c => c.toUpperCase());
  }).join(" ");
}
