// Leitura da planilha de turmas (mesma lógica do Gerador do semestre).
// Só estas colunas são aproveitadas; horários, salas e códigos internos são descartados.
import { nk } from "./normaliza.js";

const DIAS_N = {SEGUNDA:1, TERCA:2, QUARTA:3, QUINTA:4, SEXTA:5, SABADO:6, DOMINGO:0};

/** raw: linhas da planilha (XLSX.utils.sheet_to_json(ws, {defval:""})) */
export function linhasDaPlanilha(raw){
  if(!raw.length) throw new Error("A planilha está vazia.");
  const keys = Object.keys(raw[0]);
  const f = name => keys.find(k => nk(k) === nk(name));
  const map = {dia:f("NomeDia"), turma:f("CodigoDaTurma"), prof:f("Professor"), disc:f("Disciplina"), cod:f("CodDisciplina"), id:f("IDTURMADISC"), turno:f("Turno"), curso:f("CURSO6"), tipo:f("tipoturma1")};
  const miss = ["turma","prof","disc","cod","turno"].filter(k => !map[k]).map(k => ({turma:"CodigoDaTurma",prof:"Professor",disc:"Disciplina",cod:"CodDisciplina",turno:"Turno"})[k]);
  if(miss.length) throw new Error("Colunas não encontradas: " + miss.join(", "));
  const by = new Map();
  for(const r of raw){
    const g = k => map[k] ? String(r[map[k]] ?? "").trim() : "";
    const row = {turma:g("turma"), prof:g("prof"), disc:g("disc"), cod:g("cod"), id:g("id"), turno:g("turno"), curso:g("curso")};
    if(!row.turma || !row.disc) continue;
    const sig = [row.turma, row.prof, row.disc, row.cod, row.id].map(nk).join("|");
    let e = by.get(sig);
    if(!e){ e = Object.assign({}, row, {dias:[], ead:/DIST/.test(nk(g("tipo")))}); by.set(sig, e); }
    const dn = map.dia ? DIAS_N[nk(r[map.dia])] : undefined;
    if(dn !== undefined && !e.dias.includes(dn)) e.dias.push(dn);
  }
  return [...by.values()];
}

/** Converte para o formato da tabela turmas. */
export const paraBanco = rows => rows.map(r => ({
  turma:r.turma, professor:r.prof, disciplina:r.disc, cod_disciplina:r.cod, id_turma_disc:r.id,
  turno:r.turno, curso:r.curso, dias:r.dias, ead:r.ead
}));
