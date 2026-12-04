import { strip } from "./normaliza.js";

// Palavras que não identificam o campus ("Campus", "Unidade", nome da instituição, UF, preposições).
const GENERICAS = new Set(["CAMPUS", "CAMPI", "UNIDADE", "POLO", "SEDE", "AFYA", "UNIGRANRIO", "UNIVERSIDADE",
  "FACULDADE", "DE", "DA", "DO", "DAS", "DOS", "E", "RJ", "RIO", "JANEIRO"]);
const palavras = s => strip(s).toUpperCase().split(/[^A-Z0-9]+/).filter(p => p && !GENERICAS.has(p));

/** O campus escrito na prova confere com o esperado?
    Aceita forma parcial ou abreviada ("Caxias", "D. de Caxias", "Campus Duque de Caxias - RJ").
    Recusa qualquer palavra que não seja do campus esperado ("Barra", "Nova Iguaçu", "Duque de Caxias / Barra"). */
export function campusConfere(escrito, esperado){
  const esp = palavras(esperado), esc = palavras(escrito);
  if(!esp.length) return true;
  if(!esc.length) return false;
  return esc.every(p => esp.includes(p) || (p.length <= 2 && esp.some(e => e.startsWith(p))));
}
