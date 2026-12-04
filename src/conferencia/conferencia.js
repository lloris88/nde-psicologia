"use strict";
/* Lógica de conferência copiada do arquivo original (conferencia-provas.template.html).
   Mudanças: dados da turma vêm do Supabase (RPC buscar_turma) em vez do PACOTE embutido;
   cada conferência é registrada (RPC registrar_conferencia) e o relatório ganha o protocolo. */
import "./estilo.css";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.js?url";
import { sb } from "../lib/supabase.js";
import { categoriasDe, contarPendencias, ITEM_NDE } from "../lib/categorias.js";

/* Para tirar a linha "Protocolo: XXXX-XXXX" do relatório copiado/baixado, troque para false. */
const PROTOCOLO_NO_RELATORIO = true;

let PACOTE = null;   // preenchido por carregarSemestre(): {semestre, validade, cal}
let CAL = null;
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/* ---------- utilidades ---------- */
const strip = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const nk = s => strip(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
const tokens = s => strip(s).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).sort().join(" ");
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const fmtN = n => (Math.round(n * 100) / 100).toString().replace(".", ",");
const titleCase = s => String(s).toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Da|De|Do|Das|Dos|E)\b/g, x => x.toLowerCase());
function turnoLetter(s){
  const k = nk(s);
  if(/^(MANHA|MATUTINO|M)$/.test(k)) return "M";
  if(/^(NOITE|NOTURNO|N)$/.test(k)) return "N";
  if(/^(TARDE|VESPERTINO|V|T)$/.test(k)) return "V";
  return "";
}
const TURNO_NOME = {M:"Matutino (Manhã)", N:"Noturno (Noite)", V:"Vespertino (Tarde)"};

const TIPOS = [
  {key:"TESTE", label:"Teste", fmt:false},
  {key:"N1", label:"N1", fmt:true},
  {key:"N2", label:"N2", fmt:true},
  {key:"2CHN1", label:"2ª Ch. N1", fmt:true},
  {key:"2CHN2", label:"2ª Ch. N2", fmt:true},
  {key:"EXAMEFINAL", label:"Exame Final", fmt:false}
];
const tipoRules = document.getElementById("rTipos");
TIPOS.forEach(t => {
  const l = document.createElement("label");
  l.innerHTML = `<input type="checkbox" data-k="${t.key}" ${t.fmt ? "checked" : ""}> ${t.label}`;
  tipoRules.appendChild(l);
});
function getRules(){
  const v = id => parseFloat(document.getElementById(id).value.replace?.(",", ".") ?? document.getElementById(id).value);
  return {
    obj: v("rObj"), dis: v("rDis"), min: v("rMin"), valN: v("rN"), valT: v("rT"), seg: v("rSeg"), valEx: v("rEx"),
    campus: document.getElementById("rCampus").value.trim(),
    fmtTipos: [...tipoRules.querySelectorAll("input:checked")].map(i => i.dataset.k)
  };
}

/* ---------- planilha ---------- */
let SHEET = null;
const DIAS_N = {SEGUNDA:1, TERCA:2, QUARTA:3, QUINTA:4, SEXTA:5, SABADO:6, DOMINGO:0};
const DIAS_NOME = ["domingo","segunda-feira","terça-feira","quarta-feira","quinta-feira","sexta-feira","sábado"];
/* (A leitura da planilha saiu daqui: agora ela é feita só na área administrativa.) */

/* ---------- leitura do PDF ---------- */
async function readPdf(file){
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({data, useSystemFonts:true, isEvalSupported:false}).promise;
  const pages = [];
  for(let p = 1; p <= doc.numPages; p++){
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    let s = "";
    for(const it of tc.items){ s += it.str; if(it.hasEOL) s += "\n"; }
    pages.push(s);
  }
  return {pages, text: pages.join("\n")};
}

/* ---------- cabeçalho ---------- */
const LABELS = [
  ["campus","campus"],["curso","curso"],["discNome","nome da disciplina"],["discCod","codigo da disciplina"],
  ["prof","professor"],["turma","codigo da turma"],["turno","turno"],["data","data da aplicacao"],
  ["valor","valor da avaliacao"],["modelo","modelo de prova"],["copias","quantidade de copias"],
  ["aluno","aluno\\(a\\)"],["matric","matricula"],["obs","obs"],["nde","validado pelo nde"],
  ["membro","membro do nde"],["nota","nota da avaliacao"]
];
const CHK = /[☐☒☑✔✓✅☑️]/;
function parseHeader(text){
  const flat = text.replace(/\s+/g, " ");
  const nflat = [...flat].map(c => c.normalize("NFD")[0].toLowerCase()).join("");
  const pos = {};
  for(const [k, pat] of LABELS){
    const m = new RegExp("(?:^|[^a-z])(" + pat + ")\\s*:").exec(nflat);
    if(m){ const start = m.index + m[0].indexOf(m[1]); pos[k] = {start, end:m.index + m[0].length}; }
  }
  const starts = Object.values(pos).map(p => p.start);
  const val = (k, opts = {}) => {
    const p = pos[k]; if(!p) return null;
    let stop = flat.length;
    for(const s of starts) if(s >= p.end && s < stop) stop = s;
    if(!opts.keepChecks){ const c = flat.slice(p.end).search(CHK); if(c >= 0 && p.end + c < stop) stop = p.end + c; }
    if(opts.max) stop = Math.min(stop, p.end + opts.max);
    return flat.slice(p.end, stop).trim().replace(/^[:\s]+/, "");
  };
  const boxes = seg => [...seg.matchAll(/([☐☒☑✔✓✅])\s*([^☐☒☑✔✓✅]*)/g)].map(m => ({checked:m[1] !== "☐", text:m[2].trim().replace(/\s+l$/, "").trim()}));
  const h = {found: Object.keys(pos).length};
  for(const k of ["campus","curso","discNome","discCod","prof","turma","turno","data","modelo","copias","aluno","matric"]) h[k] = val(k);
  h.turma = (h.turma || "").replace(/\s+/g, "");
  h.valorTxt = val("valor");
  const mv = /(\d+(?:[.,]\d+)?)/.exec(h.valorTxt || "");
  h.valor = mv ? parseFloat(mv[1].replace(",", ".")) : null;
  if(pos.data && pos.valor){
    h.tipos = boxes(flat.slice(pos.data.end, pos.valor.start));
  } else h.tipos = [];
  if(pos.nde){
    const seg = val("nde", {keepChecks:true, max:40}) || "";
    h.nde = boxes(seg);
  } else h.nde = null;
  return h;
}

/* ---------- questões ---------- */
function parseQuestions(text){
  const t = text.replace(/\r/g, "");
  const any = [...t.matchAll(/QUEST[ÃA]O\s*(\d{1,3})/gi)];
  const gab = t.search(/GABARITO/i);
  const qs = [];
  const dm = /valor\s*[-–:]?\s*(\d+(?:[.,]\d+)?)\s*pontos?\s*cada/i.exec(t);
  const defPts = dm ? parseFloat(dm[1].replace(",", ".")) : null;
  any.forEach((m, i) => {
    let end = i + 1 < any.length ? any[i + 1].index : t.length;
    if(gab >= 0 && gab > m.index && gab < end) end = gab;
    const seg = t.slice(m.index, end);
    const head = seg.slice(0, 80).replace(/\s+/g, " ");
    let pm = /\(\s*(\d+(?:[.,]\d+)?)\s*(?:pontos?|pts?\.?)\s*\)/i.exec(head);
    if(!pm) pm = /^QUEST[ÃA]O\s*\d+\s*[–—:-]\s*(?:valor\s*[:–—-]?\s*)?(\d+(?:[.,]\d+)?)(?!\d)/i.exec(head);
    if(!pm) pm = /^QUEST[ÃA]O\s*\d+\s*[–—:-]?\s*valor\s*[:–—-]?\s*(\d+(?:[.,]\d+)?)/i.exec(head);
    const clean = seg.replace(/C[ÓO]DIGO DA DISCIPLINA[^\n]*?P[áa]gina\s*\d+/gi, " ").replace(/_{3,}/g, " ");
    const picks = []; let want = 0;
    /* AJUSTE autorizado pela coordenação (dez/2026): aceita alternativas "(A) texto" além de "A) texto",
       e letras em linhas seguidas ("(D)\n(E)") — o espaço depois do ")" não é mais consumido. */
    for(const a of clean.matchAll(/(?:^|[\s\n])\(?([A-E])\s*\)(?=\s)/g)){
      if(a[1] === "ABCDE"[want]){ picks.push({i:a.index + a[0].search(/\(?[A-E]/), e:a.index + a[0].length}); want++; }
    }
    const hd = /^\s*QUEST[ÃA]O\s*\d+\s*(?:\([^)]*\))?\s*[–—-]?/i.exec(clean);
    const stem = clean.slice(hd ? hd[0].length : 0, picks.length ? picks[0].i : clean.length);
    const altTxt = picks.map((p, k) => clean.slice(p.e, k + 1 < picks.length ? picks[k + 1].i : clean.length).trim());
    const letters = [];
    for(const a of seg.matchAll(/(?:^|[\s\n])\(?([A-H])\s*\)(?=\s)/g)) letters.push(a[1]);  /* idem: "(A)" ou "A)" */
    const distinct = [...new Set(letters)];
    const objetiva = distinct.length >= 3;
    qs.push({
      n: parseInt(m[1], 10), pontos: pm ? parseFloat(pm[1].replace(",", ".")) : defPts, herdado: !pm && defPts != null,
      tipo: objetiva ? "objetiva" : "discursiva", alts: letters.join(""), stem, altTxt
    });
  });
  const gabLines = gab >= 0 ? [...t.slice(gab).matchAll(/Q\s*(\d+)\s+A\s+B\s+C\s+D\s+E/g)].length : 0;
  const sumPat = /quest(?:ões|oes|ão|ao)\s*(\d{1,2})\s*(?:(?:a|à|até|-|–)\s*(\d{1,2})|e\s*(\d{1,2}))?\s*[:\-–(]?\s*(?:valem\s*|vale\s*|valor\s*[:\-–]?\s*)?(\d+(?:[.,]\d+)?)\s*(?:pontos?|pts?)/gi;
  for(const m of t.matchAll(sumPat)){
    const v = parseFloat(m[4].replace(",", ".")), a = +m[1];
    const ids = m[2] ? Array.from({length:Math.max(0, +m[2] - a + 1)}, (_, i) => a + i) : m[3] ? [a, +m[3]] : [a];
    for(const q of qs) if(q.pontos == null && ids.includes(q.n)){ q.pontos = v; q.herdado = true; }
  }
  const noGrid = t.replace(/Q\s*\d+\s+A\s+B\s+C\s+D\s+E/g, " ");
  const gabTail = gab >= 0 ? noGrid.slice(noGrid.search(/GABARITO/i)) : "";
  const key = [];
  if(/(?:^|\n)\s*Q?\s*\d{1,2}\s*[-–:.)=]\s*[A-E]\b|\bQ\s*\d{1,2}\s+[A-E]\b/.test(gabTail.slice(0, 900))) key.push("lista de respostas após “Gabarito”");
  const m1 = /gabarito\s*(?:oficial|comentado)?\s*[:–-]\s*[A-E]\b/i.exec(t) || /(?:resposta|alternativa)\s+correta\s*[:–-]\s*[A-E]\b/i.exec(t) || /\bresp(?:osta)?\.?\s*[:–]\s*[A-E]\)?(?![A-Za-zÀ-ú])/i.exec(t);
  if(m1) key.push("“" + m1[0].replace(/\s+/g, " ").trim() + "”");
  return {qs, gabarito: gab >= 0, gabLines, key, tardia: /CHEGADATARDIA/.test(nk(t)), defPts};
}

/* ---------- cruzamento com a planilha ---------- */
function matchSheet(h, override){
  if(!SHEET) return {status:"nosheet"};
  if(override !== undefined && override !== ""){ return {status:"ok", row:SHEET.rows[+override], manual:true}; }
  const rows = SHEET.rows.filter(r => nk(r.turma) === nk(h.turma));
  if(!rows.length){
    const sw = SHEET.rows.filter(r => nk(r.turma) === nk(h.discCod) && (nk(r.cod) === nk(h.turma) || nk(r.id) === nk(h.turma)));
    if(sw.length){
      const byP = sw.filter(r => tokens(r.prof) === tokens(h.prof));
      return {status:"swap", row:(byP[0] || sw[0])};
    }
    return {status:"noturma"};
  }
  const kc = nk(h.discCod), kn = nk(h.discNome), kp = tokens(h.prof);
  let c = rows.filter(r => (kc && (nk(r.id) === kc || nk(r.cod) === kc)) || (kn && nk(r.disc) === kn));
  if(!c.length) return {status:"nodisc", rows};
  const byProf = c.filter(r => tokens(r.prof) === kp);
  return {status:"ok", row:(byProf[0] || c[0]), alternatives:c};
}

/* ---------- conferência ---------- */
function analyze(fileName, pdf, rules, override){
  const H = parseHeader(pdf.text);
  const Q = parseQuestions(pdf.text);
  const checks = [];
  const add = (grupo, nivel, item, esperado, encontrado, detalhe) => checks.push({grupo, nivel, item, esperado, encontrado, detalhe});
  const OK = "ok", ER = "er", WA = "wa", IN = "in";
  const emptyTxt = "(em branco)";

  if(H.found < 6 && Q.qs.length === 0){
    add("Leitura", ER, "Texto do PDF", "PDF com texto selecionável", "Não foi possível ler o texto", "Pode ser um PDF escaneado/imagem. Envie o PDF gerado direto do editor.");
    return {fileName, H, Q, checks, row:null, sug:null};
  }

  /* tipo de avaliação */
  const marcados = (H.tipos || []).filter(b => b.checked);
  let tipo = null;
  if(!H.tipos.length) add("Cabeçalho", ER, "Tipo de avaliação", "Uma opção marcada", "Caixas não encontradas", "Não identifiquei a linha Teste / N1 / N2 / 2ª Ch. / Exame Final.");
  else if(marcados.length !== 1) add("Cabeçalho", ER, "Tipo de avaliação", "Exatamente uma opção marcada", marcados.length ? marcados.map(b => b.text).join(" + ") : "Nenhuma marcada", "");
  else {
    tipo = TIPOS.find(t => t.key === nk(marcados[0].text)) || null;
    add("Cabeçalho", tipo ? OK : WA, "Tipo de avaliação", "Uma opção marcada", marcados[0].text, tipo ? "" : "Tipo não reconhecido; regras de formato e valor não foram aplicadas.");
  }

  /* planilha */
  const M = matchSheet(H, override);
  const row = (M.status === "ok" || M.status === "swap") ? M.row : null;
  if(M.status === "swap") add("Cabeçalho", ER, "Campos trocados", "Código da disciplina e código da turma nos campos certos", "Estão invertidos", "Em “Código da disciplina” está o código da turma (" + H.discCod + ") e em “Código da turma” está o código da disciplina (" + H.turma + "). Conferi o restante usando a turma e a disciplina corretas.");
  if(M.status === "nosheet") add("Cabeçalho", IN, "Dados da planilha", "Planilha carregada", "Não carregada", "Sem a planilha só confiro se os campos estão preenchidos e o formato das questões.");

  const campo = (item, val, expected, cmp, extraDet) => {
    const v = (val ?? "").trim();
    if(!v) return add("Cabeçalho", ER, item, expected || "Preenchido", emptyTxt, "");
    if(expected == null) return add("Cabeçalho", OK, item, "Preenchido", v, "");
    const ok = cmp(v);
    add("Cabeçalho", ok ? OK : ER, item, expected, v, ok ? "" : (extraDet || ""));
  };

  const campusEsp = rules.campus;
  campo("Campus", H.campus, campusEsp || null, v => nk(v) === nk(campusEsp));
  campo("Curso", H.curso, row && row.curso ? row.curso : null, v => nk(v) === nk(row.curso));
  campo("Nome da disciplina", H.discNome, row ? row.disc : null, v => nk(v) === nk(row.disc));

  /* código da disciplina */
  if(!(H.discCod || "").trim()) add("Cabeçalho", ER, "Código da disciplina", row ? [row.id, row.cod].filter(Boolean).join(" ou ") : "Preenchido", emptyTxt, "");
  else if(row){
    const k = nk(H.discCod), okId = row.id && nk(row.id) === k, okCod = row.cod && nk(row.cod) === k;
    add("Cabeçalho", okId || okCod ? OK : ER, "Código da disciplina", [row.id, row.cod].filter(Boolean).join(" ou "), H.discCod,
      okId ? "Confere com o ID da turma-disciplina da planilha (IDTURMADISC)." : okCod ? "Confere com o código da disciplina (CodDisciplina)." : "");
  } else add("Cabeçalho", OK, "Código da disciplina", "Preenchido", H.discCod, "");

  if(M.status === "ok" && M.alternatives && M.alternatives.length > 1 && !M.alternatives.some(r => tokens(r.prof) === tokens(H.prof))){
    add("Cabeçalho", ER, "Professor", [...new Set(M.alternatives.map(r => r.prof))].join(" / "), H.prof || emptyTxt, "O nome não confere com nenhum professor da turma/disciplina na planilha.");
  } else campo("Professor", H.prof, row ? row.prof : null, v => tokens(v) === tokens(row.prof));

  if(M.status === "noturma") add("Cabeçalho", ER, "Código da turma", "Existente na planilha", H.turma || emptyTxt, "Turma não encontrada na planilha. Confira pontuação, barras e letras.");
  else if(M.status === "nodisc") add("Cabeçalho", ER, "Código da turma", "Turma com essa disciplina", H.turma, "A turma existe, mas nenhuma disciplina dela bate com o código/nome informado. Disciplinas da turma: " + [...new Set(M.rows.map(r => r.disc))].join("; "));
  else campo("Código da turma", H.turma, row ? row.turma : null, v => nk(v) === nk(row.turma));

  const tl = turnoLetter(H.turno || "");
  campo("Turno", H.turno, row ? TURNO_NOME[turnoLetter(row.turno)] || row.turno : null, () => tl && tl === turnoLetter(row.turno));
  if(row && tl && tl === turnoLetter(row.turno)) { const c = checks[checks.length - 1]; c.esperado = TURNO_NOME[tl]; }

  /* data */
  const dm = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((H.data || "").trim());
  const dOk = dm && (d => d.getMonth() === +dm[2] - 1 && d.getDate() === +dm[1])(new Date(+dm[3], +dm[2] - 1, +dm[1]));
  if(!(H.data || "").trim()) add("Cabeçalho", ER, "Data da aplicação", "dd/mm/aaaa", emptyTxt, "");
  else add("Cabeçalho", dOk ? OK : ER, "Data da aplicação", "dd/mm/aaaa", H.data, dOk ? "" : "Data inválida ou fora do formato.");
  if(dOk && CAL && tipo){
    const key = {N1:"N1", N2:"N2", "2CHN1":"SEG", "2CHN2":"SEG", EXAMEFINAL:"EX"}[tipo.key];
    const jan = key && CAL[key];
    if(jan && jan.ini && jan.fim){
      const iso = x => { const [y, m, d] = x.split("-").map(Number); return new Date(y, m - 1, d); };
      const br = d => String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
      const d = new Date(+dm[3], +dm[2] - 1, +dm[1]), ini = iso(jan.ini), fim = iso(jan.fim);
      const strict = tipo.key === "N1" || tipo.key === "N2";
      const lvl = ok => ok ? OK : (strict ? ER : WA);
      const soft = strict ? "" : "Segunda chamada e exame final podem ter mobilidade; confirme se a data foi combinada.";
      add("Cabeçalho", lvl(d >= ini && d <= fim), "Data x calendário acadêmico", tipo.label + ": de " + br(ini) + " a " + br(fim), H.data, d >= ini && d <= fim ? "" : soft);
      if(row && row.ead) add("Cabeçalho", IN, "Dia da semana", "—", "Disciplina a distância", "O calendário de provas presenciais não foi aplicado.");
      else if(row && row.dias && row.dias.length){
        const ok = row.dias.includes(d.getDay());
        add("Cabeçalho", lvl(ok), "Dia da semana", "Dia da disciplina: " + row.dias.map(x => DIAS_NOME[x]).join(" / "), DIAS_NOME[d.getDay()], ok ? "" : soft);
      }
    }
  }

  /* valor */
  let valEsp = null;
  if(tipo){
    if(tipo.key === "EXAMEFINAL") valEsp = rules.valEx;
    else if(["N1","N2","2CHN1","2CHN2"].includes(tipo.key)) valEsp = rules.valN;
    else if(tipo.key === "TESTE") valEsp = rules.valT;
  }
  if(H.valor == null) add("Cabeçalho", ER, "Valor da avaliação", valEsp != null ? fmtN(valEsp) + " pontos" : "Preenchido", H.valorTxt || emptyTxt, "");
  else if(valEsp != null) add("Cabeçalho", H.valor === valEsp ? OK : ER, "Valor da avaliação", fmtN(valEsp) + " pontos (" + tipo.label + ")", fmtN(H.valor) + " pontos", "");
  else add("Cabeçalho", OK, "Valor da avaliação", "Preenchido", fmtN(H.valor) + " pontos", "");

  campo("Modelo de prova", H.modelo, null, null);
  if(checks[checks.length - 1].nivel === ER) checks[checks.length - 1].nivel = WA, checks[checks.length - 1].detalhe = "Informe a letra do modelo (A, B…). Ela entra no nome do arquivo.";
  campo("Quantidade de cópias", H.copias, null, null);
  if(checks[checks.length - 1].nivel === ER) checks[checks.length - 1].nivel = WA;

  /* Validação do NDE: preenchida pela coordenação; marcada ou não, não é pendência. */
  /* "Validado pelo NDE" é preenchido pela coordenação: marcado ou não, não é pendência */
  if(H.nde){
    const marc = H.nde.filter(b => b.checked).map(b => b.text).join(", ");
    add("Cabeçalho", IN, "Validado pelo NDE", "Preenchido pela coordenação", marc || "Não marcado", "Não é pendência: a validação é feita pela coordenação.");
  }

  /* formato */
  const obj = Q.qs.filter(q => q.tipo === "objetiva"), dis = Q.qs.filter(q => q.tipo === "discursiva");
  const exigeFmt = tipo ? rules.fmtTipos.includes(tipo.key) : false;
  const G = "Estrutura da prova";
  if(!Q.qs.length) add(G, ER, "Questões", "Questões numeradas", "Nenhuma encontrada", "Não achei o padrão “QUESTÃO 01 (4,0 pontos)”.");
  else {
    const seg = tipo && ["2CHN1","2CHN2"].includes(tipo.key);
    let eObj = rules.obj, eDis = rules.dis, formato = "8 objetivas + 2 discursivas";
    if(seg){
      if(Q.tardia){ formato = "chegada tardia: " + eObj + " objetivas + " + eDis + " discursivas"; }
      else { eObj = 0; eDis = rules.seg; formato = eDis + " discursivas (sem “chegada tardia”)"; }
      add(G, IN, "Chegada tardia", "Expressão presente → " + rules.obj + " obj. + " + rules.dis + " disc.; ausente → " + rules.seg + " disc.", Q.tardia ? "Expressão encontrada" : "Expressão não encontrada", "Formato aplicado: " + formato + ".");
    }
    if(tipo && !exigeFmt) add(G, IN, "Formato das questões", "—", "Não exigido para " + tipo.label, "Altere em “Regras de conferência” se necessário.");
    if(exigeFmt || !tipo){
      add(G, obj.length === eObj ? OK : ER, "Questões objetivas", String(eObj), String(obj.length), "");
      add(G, dis.length === eDis ? OK : ER, "Questões discursivas", String(eDis), String(dis.length), "");
      const fracas = dis.filter(q => q.pontos != null && q.pontos < rules.min);
      const semVal = dis.filter(q => q.pontos == null);
      add(G, fracas.length ? ER : (semVal.length || !dis.length ? WA : OK), "Valor de cada discursiva", "≥ " + fmtN(rules.min) + " pontos cada",
        dis.map(q => "Q" + String(q.n).padStart(2, "0") + ": " + (q.pontos == null ? "?" : fmtN(q.pontos))).join(" · ") || "—",
        fracas.length ? "Abaixo do mínimo: " + fracas.map(q => "Q" + q.n).join(", ") : (semVal.length ? "Não consegui ler o valor de " + semVal.map(q => "Q" + q.n).join(", ") + ". Confira se cada discursiva vale pelo menos " + fmtN(rules.min) + " pontos." : ""));
      const fim = Q.qs.findIndex(q => q.tipo === "discursiva");
      const mistura = fim >= 0 && Q.qs.slice(fim).some(q => q.tipo === "objetiva");
      add(G, mistura ? WA : OK, "Ordem", "Objetivas e depois discursivas", mistura ? "Intercaladas" : (obj.length ? "Objetivas primeiro" : "Só discursivas"), "");
    }
    /* numeração */
    const seqOk = Q.qs.every((q, i) => q.n === i + 1);
    add(G, seqOk ? OK : ER, "Numeração das questões", "1, 2, 3…", Q.qs.map(q => q.n).join(", "), seqOk ? "" : "Numeração fora de sequência ou repetida.");
    /* pontos */
    const falta = Q.qs.filter(q => q.pontos == null);
    if(falta.length) add(G, WA, "Pontuação por questão", "Valor em cada questão (no enunciado ou no topo da prova)", "Não li o valor de " + falta.map(q => "Q" + q.n).join(", "), "A soma não pôde ser conferida.");
    const soma = Q.qs.reduce((s, q) => s + (q.pontos || 0), 0);
    if(!falta.length){
      if(H.valor != null) add(G, Math.abs(soma - H.valor) < 1e-9 ? OK : ER, "Soma das questões", fmtN(H.valor) + " pontos (valor do cabeçalho)", fmtN(soma) + " pontos", "");
      else add(G, IN, "Soma das questões", "—", fmtN(soma) + " pontos", "");
    }
    /* repetições */
    const words = t => new Set(strip(t).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2));
    const sim = (a, b) => { if(!a.size || !b.size) return 0; let i = 0; for(const w of a) if(b.has(w)) i++; return i / (a.size + b.size - i); };
    const reps = [];
    for(let i = 0; i < Q.qs.length; i++) for(let j = i + 1; j < Q.qs.length; j++){
      const a = words(Q.qs[i].stem), b = words(Q.qs[j].stem);
      if(a.size >= 5 && b.size >= 5 && sim(a, b) >= 0.8) reps.push("Q" + Q.qs[i].n + " e Q" + Q.qs[j].n + " (" + Math.round(sim(a, b) * 100) + "% iguais)");
    }
    add(G, reps.length ? ER : OK, "Questões repetidas", "Nenhuma", reps.length ? reps.join(" · ") : "Nenhuma", reps.length ? "Enunciados idênticos ou quase idênticos." : "");
    const altDup = [];
    for(const q of obj){
      const w = q.altTxt.map(x => strip(x).toLowerCase().replace(/\s+/g, " ").replace(/[.;\s]+$/, "").trim());
      for(let i = 0; i < w.length; i++) for(let j = i + 1; j < w.length; j++){
        if(w[i] && w[i] === w[j]) altDup.push("Q" + q.n + ": " + "ABCDE"[i] + " e " + "ABCDE"[j]);
      }
    }
    if(obj.length) add(G, altDup.length ? ER : OK, "Alternativas repetidas", "Todas diferentes", altDup.length ? altDup.join(" · ") : "Nenhuma repetida", altDup.length ? "Duas alternativas com texto idêntico na mesma questão." : "");
    /* alternativas */
    const badAlt = obj.filter(q => q.alts !== "ABCDE");
    if(obj.length) add(G, badAlt.length ? ER : OK, "Alternativas das objetivas", "Sempre 5: A) a E), nem mais nem menos", badAlt.length ? badAlt.map(q => "Q" + q.n + ": " + (q.alts || "nenhuma")).join(" · ") : "Todas com A–E", "");
    /* gabarito */
    add(G, Q.key.length ? ER : OK, "Gabarito (respostas) na prova", "Prova sem gabarito", Q.key.length ? "Encontrado: " + Q.key.join("; ") : "Nenhum gabarito de respostas", Q.key.length ? "A prova não deve conter as respostas corretas. Retire antes de enviar." : (Q.gabarito ? "Há uma grade de respostas em branco (A–E), que não é gabarito." : ""));
    add(G, IN, "Revisão manual", "Contextualização e modelos variados", "Não verificável automaticamente", "Leia os enunciados: cada questão deve ter contextualização, com tipos diferentes de formulação.");
  }

  /* nome do arquivo */
  const modelo = ((H.modelo || "").trim().match(/^[A-Za-z]$/) || ["A"])[0].toUpperCase();
  let sug = null;
  const R = row;
  const turnoLt = R ? turnoLetter(R.turno) : tl;
  const turmaNome = (R ? R.turma : H.turma || "").replace(/\//g, "-");
  const codNome = R ? (R.cod || R.id) : H.discCod;
  const profNome = titleCase(R ? R.prof : H.prof || "");
  if(turmaNome && codNome && profNome) sug = [turmaNome, codNome, modelo, profNome, turnoLt || "?"].join(" – ");
  const base = fileName.replace(/\.pdf$/i, "");
  const parts = base.split(/\s+[–—-]\s+/);
  if(parts.length === 5){
    const bad = [];
    if(R && nk(parts[0]) !== nk(R.turma)) bad.push("turma");
    if(R && ![R.cod, R.id].some(c => c && nk(c) === nk(parts[1]))) bad.push("código da disciplina");
    if(!/^[A-Za-z]$/.test(parts[2].trim())) bad.push("modelo");
    if(R && tokens(parts[3]) !== tokens(R.prof)) bad.push("professor");
    if(turnoLt && parts[4].trim().toUpperCase() !== turnoLt) bad.push("turno");
    add("Arquivo", bad.length ? ER : OK, "Nome do arquivo", "TURMA – CÓDIGO – MODELO – PROFESSOR – TURNO", base, bad.length ? "Divergente em: " + bad.join(", ") : "");
  } else add("Arquivo", WA, "Nome do arquivo", "TURMA – CÓDIGO – MODELO – PROFESSOR – TURNO", base, "Não segue o modelo de 5 partes separadas por “ – ”. Renomeie antes de enviar.");

  return {fileName, H, Q, checks, row, sug, M, tipo};
}

/* ---------- interface ---------- */
const PDFS = [];  // {file, pdf|null, error, override, reg}
const resEl = document.getElementById("results");
const LAB = {ok:"OK", er:"ERRO", wa:"AVISO", in:"INFO"};

/* ---------- registro da conferência (RPC registrar_conferencia) ---------- */
const ERROS_RPC = {
  sem_semestre_ativo: "não há semestre ativo; avise a coordenação",
  turma_ou_professor_nao_encontrado: "turma/disciplina ou professor não encontrados no semestre ativo",
  limite_excedido: "muitas conferências desta prova na última hora; aguarde um pouco e tente de novo",
  payload_invalido: "dados inválidos"
};
function isoData(br){
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec((br || "").trim());
  if(!m) return null;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
function registrar(p){
  const A = p.A;
  if(!A.row){ p.reg = {estado:"nao", msg:"Conferência não registrada: a turma/disciplina do cabeçalho não foi encontrada no semestre ativo."}; return; }
  const {erros, avisos} = contarPendencias(A.checks);
  const payload = {
    turma: A.row.turma, cod_disciplina: A.row.cod || A.row.id, disciplina: A.row.disc, professor: A.row.prof,
    tipo_avaliacao: A.tipo ? A.tipo.key : "", data_aplicacao: isoData(A.H.data),
    /* modelo da prova (A, B…): cada modelo tem as próprias tentativas; em branco conta como A */
    modelo: ((A.H.modelo || "").trim().match(/^[A-Za-z]$/) || ["A"])[0].toUpperCase(),
    qtd_erros: erros, qtd_avisos: avisos, categorias_erro: categoriasDe(A.checks)
  };
  p.reg = {estado:"enviando"};
  sb.rpc("registrar_conferencia", {payload}).then(({data, error}) => {
    if(error){
      const k = Object.keys(ERROS_RPC).find(k => (error.message || "").includes(k));
      p.reg = {estado:"erro", msg:"Conferência não registrada: " + (k ? ERROS_RPC[k] : "falha de conexão. Envie o PDF de novo.")};
    } else p.reg = {estado:"ok", protocolo:data.protocolo, tentativa:data.tentativa};
    render();
  });
}
function regHtml(reg){
  if(!reg) return "";
  if(reg.estado === "enviando") return `<span class="pill in">Registrando…</span>`;
  if(reg.estado === "ok") return `<span class="pill in">Tentativa ${reg.tentativa}</span><span class="pill in">Protocolo ${esc(reg.protocolo)}</span>`;
  return `<span class="pill wa">Não registrada</span>`;
}

function render(){
  const rules = getRules();
  resEl.innerHTML = "";
  PDFS.forEach((p, idx) => {
    const box = document.createElement("details");
    box.className = "res"; box.open = PDFS.length === 1 || p.open;
    if(p.error){
      box.innerHTML = `<summary><span class="pill er">ERRO</span><span class="fn">${esc(p.file.name)}</span></summary><div class="body"><p class="err">${esc(p.error)}</p></div>`;
      resEl.appendChild(box); return;
    }
    if(!p.pdf){ box.innerHTML = `<summary><span class="pill in">Lendo…</span><span class="fn">${esc(p.file.name)}</span></summary>`; resEl.appendChild(box); return; }
    const A = analyze(p.file.name, p.pdf, rules, p.override);
    p.A = A;
    if(!p.reg) registrar(p);
    const n = lvl => A.checks.filter(c => c.nivel === lvl).length;
    const ne = n("er"), nw = n("wa");
    box.innerHTML = `<summary><span class="pill ${ne ? "er" : "ok"}">${ne ? ne + " erro" + (ne > 1 ? "s" : "") : "Sem erros"}</span>${nw ? `<span class="pill wa">${nw} aviso${nw > 1 ? "s" : ""}</span>` : ""}${regHtml(p.reg)}<span class="fn">${esc(p.file.name)}</span></summary>
      <div class="banner ${ne ? "er" : "ok"}">${ne ? "Voltaria ao professor: há " + ne + " discrepância" + (ne > 1 ? "s" : "") + " com o padrão." : (nw ? "Sem erros, com pontos de atenção." : "Sem pendências · Aplicação: " + esc(A.H.data || "data não informada"))}</div>
      <div class="body" id="body${idx}"></div>`;
    resEl.appendChild(box);
    const body = box.querySelector(".body");
    let html = "";
    const groups = [...new Set(A.checks.map(c => c.grupo))];
    for(const g of groups){
      html += `<h3>${esc(g)}</h3><table><tr><th style="width:90px">Status</th><th style="width:26%">Item</th><th>Esperado</th><th>Encontrado</th></tr>`;
      for(const c of A.checks.filter(c => c.grupo === g)){
        html += `<tr><td><span class="pill ${c.nivel}">${LAB[c.nivel]}</span></td><td class="k">${esc(c.item)}</td><td>${esc(c.esperado)}</td><td>${esc(c.encontrado)}${c.detalhe ? `<div class="d">${esc(c.detalhe)}</div>` : ""}</td></tr>`;
      }
      html += "</table>";
    }
    if(A.Q.qs.length){
      html += `<h3>Questões lidas</h3><table><tr><th>Nº</th><th>Tipo</th><th>Pontos</th><th>Alternativas</th></tr>` +
        A.Q.qs.map(q => `<tr><td>${String(q.n).padStart(2, "0")}</td><td>${q.tipo}</td><td>${q.pontos == null ? "?" : fmtN(q.pontos)}</td><td>${q.tipo === "objetiva" ? esc(q.alts.split("").join(" ")) : "—"}</td></tr>`).join("") + "</table>";
    }
    if(A.sug) html += `<h3>Nome sugerido para o arquivo</h3><code class="name">${esc(A.sug)}.pdf</code><p class="note">Modelo “${esc(A.sug.split(" – ")[2])}” assumido quando o campo está em branco; troque pela letra correta. A barra “/” da turma vira “-” porque não é aceita em nomes de arquivo.</p>`;
    const r = p.reg || {};
    const regLinha = r.estado === "ok" ? `<span class="note">Tentativa ${r.tentativa} · Protocolo <b>${esc(r.protocolo)}</b></span>` : (r.msg ? `<span class="note err">${esc(r.msg)}</span>` : "");
    const espera = r.estado === "enviando" ? " disabled" : "";
    const tools = `<div class="tools"><button class="pri" data-copy="${idx}"${espera}>Copiar relatório</button><button data-dl="${idx}"${espera}>Baixar relatório (.txt)</button>${regLinha}<span class="note" id="cp${idx}"></span></div>`;
    body.innerHTML = (!ne && !nw) ? tools + `<details style="margin-top:12px"><summary style="cursor:pointer;color:var(--mut)">Ver conferência completa</summary>${html}</details>` : html + tools;
  });
  resEl.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => copyReport(+b.dataset.copy));
  resEl.querySelectorAll("[data-dl]").forEach(b => b.onclick = () => downloadReport(+b.dataset.dl));
  resEl.querySelectorAll("details.res").forEach((d, i) => d.addEventListener("toggle", () => { if(PDFS[i]) PDFS[i].open = d.open; }));
}
function reportText(A, reg){
  const prot = PROTOCOLO_NO_RELATORIO && reg && reg.estado === "ok" ? "Protocolo: " + reg.protocolo : null;
  if(!A.checks.some(c => c.item !== ITEM_NDE && (c.nivel === "er" || c.nivel === "wa")))
    return ["Sem pendências", "Aplicação: " + (A.H.data || "data não informada"), prot].filter(Boolean).join("\n");
  const L = ["RELATÓRIO DE CONFERÊNCIA — " + A.fileName, ""];
  const bad = A.checks.filter(c => c.nivel === "er"), warn = A.checks.filter(c => c.nivel === "wa");
  L.push(bad.length ? "DISCREPÂNCIAS (" + bad.length + "):" : "Nenhuma discrepância encontrada.");
  bad.forEach(c => L.push("- " + c.item + ": esperado " + c.esperado + " | encontrado " + c.encontrado + (c.detalhe ? " (" + c.detalhe + ")" : "")));
  if(warn.length){ L.push("", "AVISOS:"); warn.forEach(c => L.push("- " + c.item + ": " + c.encontrado + (c.detalhe ? " (" + c.detalhe + ")" : ""))); }
  if(A.sug) L.push("", "Nome sugerido: " + A.sug + ".pdf");
  if(prot) L.push("", prot);
  return L.join("\n");
}
async function copyReport(i){
  const t = reportText(PDFS[i].A, PDFS[i].reg), note = document.getElementById("cp" + i);
  try{ await navigator.clipboard.writeText(t); note.textContent = "Copiado."; }
  catch(e){ note.innerHTML = `<textarea readonly rows="8" style="width:100%">${esc(t)}</textarea>`; note.querySelector("textarea").select(); }
}
function downloadReport(i){
  const p = PDFS[i], note = document.getElementById("cp" + i);
  try{
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([reportText(p.A, p.reg)], {type:"text/plain;charset=utf-8"}));
    a.download = "Relatorio_" + p.file.name.replace(/\.pdf$/i, "").replace(/[^\w.-]+/g, "_") + ".txt";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    note.textContent = "Relatório baixado.";
  }catch(e){ note.textContent = "Não consegui baixar aqui; use “Copiar relatório”."; }
}

/* ---------- dados da turma (RPC buscar_turma) ---------- */
const BUSCADAS = new Set();
let semestrePronto = null;
function carregarSemestre(){
  if(!semestrePronto) semestrePronto = sb.rpc("buscar_turma", {codigo_turma:""}).then(({data, error}) => {
    if(error) throw new Error(error.message);
    if(!data.semestre){ initPacote(null); return; }
    initPacote({semestre:data.semestre.rotulo, validade:data.semestre.validade || "", cal:data.semestre.calendario || null, rows:[]});
  }).catch(e => { semestrePronto = null; throw e; });
  return semestrePronto;
}
/* Busca as linhas da turma do cabeçalho. Se os campos estiverem trocados, o código da
   turma pode estar em "Código da disciplina": por isso busca os dois códigos. */
async function garantirTurmas(codigos){
  for(const c of codigos){
    const k = nk(c);
    if(!k || BUSCADAS.has(k)) continue;
    const {data, error} = await sb.rpc("buscar_turma", {codigo_turma:c});
    if(error) throw new Error(error.message);
    BUSCADAS.add(k);
    const vistos = new Set(SHEET.rows.map(r => [r.turma, r.prof, r.disc, r.cod, r.id].map(nk).join("|")));
    for(const r of data.linhas || []){
      const sig = [r.turma, r.prof, r.disc, r.cod, r.id].map(nk).join("|");
      if(!vistos.has(sig)){ vistos.add(sig); SHEET.rows.push(r); }
    }
  }
}
async function addPdfs(files){
  for(const f of files){
    if(!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") continue;
    const item = {file:f, pdf:null, override:""};
    PDFS.push(item); render();
    try{
      const pdf = await readPdf(f);
      try{
        await carregarSemestre();
        const H = parseHeader(pdf.text);
        await garantirTurmas([H.turma, H.discCod]);
        item.pdf = pdf;
      }catch(e){ item.error = "Não consegui buscar os dados da turma (verifique a internet e envie o PDF de novo). Detalhe: " + e.message; }
    }
    catch(e){ item.error = "Não consegui abrir o PDF: " + e.message; }
    render();
  }
}
function wireDrop(id, inputId, handler){
  const d = document.getElementById(id), i = document.getElementById(inputId);
  i.onchange = () => { handler([...i.files]); i.value = ""; };
  ["dragover","dragenter"].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.add("over"); }));
  ["dragleave","drop"].forEach(ev => d.addEventListener(ev, e => { e.preventDefault(); d.classList.remove("over"); }));
  d.addEventListener("drop", e => handler([...e.dataTransfer.files]));
}
function initPacote(pac){
  PACOTE = pac;
  if(!PACOTE){
    SHEET = {rows:[], name:"online"};
    document.getElementById("pacoteBanner").innerHTML = `<p class="err"><b>Nenhum semestre ativo no momento.</b> Avise a coordenação.</p>`;
    return;
  }
  SHEET = {rows:PACOTE.rows, name:"online"};
  CAL = PACOTE.cal || null;
  const [a, m, d] = (PACOTE.validade || "").split("-");
  const expirou = PACOTE.validade && new Date() > new Date(+a, +m - 1, +d, 23, 59, 59);
  document.getElementById("pacoteBanner").innerHTML = `<p><span class="pill ${expirou ? "er" : "ok"}">Semestre ${esc(PACOTE.semestre)}</span>${PACOTE.validade ? ` <span class="note">válido até ${d}/${m}/${a}</span>` : ""}</p>` + (expirou ? `<p class="err"><b>Esta versão venceu.</b> Avise a coordenação para atualizar o semestre.</p>` : "");
  window.__PACOTE_READY = true;
}
carregarSemestre().catch(e => {
  document.getElementById("pacoteBanner").innerHTML = `<p class="err">Não consegui conectar ao servidor. Verifique a internet e recarregue a página.</p>`;
});
wireDrop("dropP", "fileP", fs => addPdfs(fs));
document.getElementById("rules").addEventListener("input", () => render());
window.__test = {setCal:c=>{CAL=c},parseHeader, parseQuestions, analyze, readPdf, getRules, setSheet:s=>{SHEET=s}, reportText, PDFS};
