// Indicadores por professor e semestre, a partir das conferências gravadas.
import { tokens } from "./normaliza.js";

const ordem = (a, b) => (a.tentativa - b.tentativa) || String(a.criado_em).localeCompare(String(b.criado_em)) || (a.id - b.id);

/**
 * regs: [{id, semestre_id, prova_chave, professor, tentativa, criado_em, qtd_erros, sem_pendencias, categorias_erro}]
 * Devolve uma linha por (semestre, professor).
 */
export function calcularDesempenho(regs, rotuloSemestre = id => String(id)){
  const grupos = new Map();
  for(const r of regs){
    const k = r.semestre_id + "|" + tokens(r.professor);
    if(!grupos.has(k)) grupos.set(k, {semestre_id:r.semestre_id, professor:r.professor, provas:new Map()});
    const g = grupos.get(k);
    if(!g.provas.has(r.prova_chave)) g.provas.set(r.prova_chave, []);
    g.provas.get(r.prova_chave).push(r);
  }
  const out = [];
  for(const g of grupos.values()){
    let tentativas = 0, erroPrimeira = 0, chegaram = 0, somaAteOk = 0;
    const cat = new Map();
    for(const lista of g.provas.values()){
      lista.sort(ordem);
      tentativas += lista.length;
      if(lista[0].qtd_erros > 0) erroPrimeira++;
      const iOk = lista.findIndex(r => r.sem_pendencias);
      if(iOk >= 0){ chegaram++; somaAteOk += iOk + 1; }
      const nestaProva = new Set(lista.flatMap(r => r.categorias_erro || []));
      for(const c of nestaProva) cat.set(c, (cat.get(c) || 0) + 1);
    }
    const provas = g.provas.size;
    out.push({
      semestre_id: g.semestre_id, semestre: rotuloSemestre(g.semestre_id), professor: g.professor,
      provas, tentativas, erro_primeira: erroPrimeira,
      pct_erro_primeira: provas ? erroPrimeira / provas : 0,
      chegaram_sem_pendencias: chegaram,
      media_tentativas_ate_ok: chegaram ? somaAteOk / chegaram : null,
      categorias: [...cat.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    });
  }
  return out;
}

/** Evolução: uma linha por professor, uma coluna por semestre (rótulos em ordem). */
export function evolucao(linhas, rotulos){
  const por = new Map();
  for(const l of linhas){
    const k = tokens(l.professor);
    if(!por.has(k)) por.set(k, {professor:l.professor, sem:{}});
    por.get(k).sem[l.semestre] = l;
  }
  return [...por.values()].map(p => {
    const serie = rotulos.map(s => p.sem[s] || null);
    const com = serie.filter(Boolean);
    const tend = com.length >= 2 ? com[com.length - 1].pct_erro_primeira - com[0].pct_erro_primeira : null;
    return {professor:p.professor, serie, tendencia:tend};
  });
}
