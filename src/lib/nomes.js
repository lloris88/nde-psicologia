// Comparação de nomes de professor: aceita nome abreviado ("Ana Lima" para
// "ANA BEATRIZ COSTA RAMOS LIMA"), iniciais ("A. Lima") e títulos ("Prof.ª").
import { strip } from "./normaliza.js";

const LIGACOES = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "D"]);
const TITULOS = new Set(["PROF", "PROFA", "PROFESSOR", "PROFESSORA", "DR", "DRA", "DOUTOR", "DOUTORA", "ME", "MA", "MS", "MSC", "ESP"]);
const palavras = s => strip(s).toUpperCase().replace(/ª|º/g, "").split(/[^A-Z0-9]+/).filter(p => p && !LIGACOES.has(p) && !TITULOS.has(p));

/** O nome escrito na prova é o do professor da planilha (completo ou abreviado)?
    Regras: o primeiro nome tem de bater (ou ser a inicial dele) e todas as outras palavras escritas
    têm de existir no nome completo (ou ser iniciais de palavras dele). */
export function mesmoProfessor(escrito, planilha){
  const e = palavras(escrito), p = palavras(planilha);
  if(!e.length || !p.length) return false;
  const bate = (w, alvo) => w === alvo || (w.length === 1 && alvo.startsWith(w));
  if(!bate(e[0], p[0])) return false;
  return e.slice(1).every(w => p.slice(1).some(alvo => bate(w, alvo)));
}
