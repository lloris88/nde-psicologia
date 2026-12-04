import "../conferencia/estilo.css";
import "./admin.css";
import * as XLSX from "xlsx";
import { sb, ADMIN_EMAIL } from "../lib/supabase.js";
import { esc, nk, tokens } from "../lib/normaliza.js";
import { linhasDaPlanilha, paraBanco } from "../lib/planilha.js";
import { calcularDesempenho, evolucao } from "../lib/desempenho.js";
import { ROTULO_CATEGORIA } from "../lib/categorias.js";
import { tabelaOrdenavel, baixarCSV } from "../lib/tabela.js";

const $ = id => document.getElementById(id);
const TIPO_NOME = {TESTE:"Teste", N1:"N1", N2:"N2", "2CHN1":"2ª Ch. N1", "2CHN2":"2ª Ch. N2", EXAMEFINAL:"Exame Final", INDEFINIDO:"Não identificado"};
const br = iso => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
const brHora = ts => ts ? new Date(ts).toLocaleString("pt-BR", {dateStyle:"short", timeStyle:"short"}) : "";
const pct = x => x == null ? "" : (Math.round(x * 1000) / 10).toLocaleString("pt-BR") + "%";
const dec = x => x == null ? "" : (Math.round(x * 100) / 100).toLocaleString("pt-BR");
const traduzErro = m => ({acesso_negado:"Acesso negado.", rotulo_obrigatorio:"Preencha a identificação do semestre."}[m] || m);

/* ================= login ================= */
async function iniciar(){
  const {data:{session}} = await sb.auth.getSession();
  mostrar(!!session);
}
function mostrar(logado){
  $("telaLogin").classList.toggle("hide", logado);
  $("telaAdmin").classList.toggle("hide", !logado);
  if(logado) abrirAba("semestre"); else $("senha").focus();
}
$("formLogin").onsubmit = async e => {
  e.preventDefault();
  $("msgLogin").textContent = "Entrando…";
  const {error} = await sb.auth.signInWithPassword({email:ADMIN_EMAIL, password:$("senha").value});
  $("senha").value = "";
  if(error){ $("msgLogin").innerHTML = `<span class="err">Senha incorreta ou acesso indisponível.</span>`; return; }
  $("msgLogin").textContent = "";
  mostrar(true);
};
$("sair").onclick = async () => { await sb.auth.signOut(); location.reload(); };
sb.auth.onAuthStateChange((ev) => { if(ev === "SIGNED_OUT") mostrar(false); });

/* ================= abas ================= */
const carregadas = {};
function abrirAba(nome){
  document.querySelectorAll("#abas [data-aba]").forEach(b => b.classList.toggle("ativa", b.dataset.aba === nome));
  document.querySelectorAll("[data-painel]").forEach(p => p.classList.toggle("hide", p.dataset.painel !== nome));
  if(nome === "semestre") carregarSemestres();
  if(nome === "conferencias" && !carregadas.conf){ carregadas.conf = true; prepararConferencias(); }
  if(nome === "desempenho") prepararDesempenho();
}
document.querySelectorAll("#abas [data-aba]").forEach(b => b.onclick = () => abrirAba(b.dataset.aba));

/* ================= semestres ================= */
let SEMESTRES = [];
async function carregarSemestres(){
  const {data, error} = await sb.rpc("resumo_semestres");
  if(error){ $("listaSemestres").innerHTML = `<p class="err">${esc(traduzErro(error.message))}</p>`; return []; }
  SEMESTRES = data;
  const el = $("listaSemestres");
  if(!data.length){ el.innerHTML = `<p class="note">Nenhum semestre cadastrado ainda. Preencha os passos abaixo.</p>`; return data; }
  el.innerHTML = `<div class="tw"><table><tr><th>Semestre</th><th>Situação</th><th>Válido até</th><th>Campus</th><th class="n">Turmas/disciplinas</th><th class="n">Professores</th><th class="n">Conferências</th><th></th></tr>${
    data.map(s => `<tr><td><b>${esc(s.rotulo)}</b></td><td>${s.ativo ? '<span class="pill ok">Ativo</span>' : '<span class="pill in">Inativo</span>'}</td><td>${br(s.validade)}</td><td>${esc(s.campus || "—")}</td><td class="n">${s.qtd_turmas}</td><td class="n">${s.qtd_professores}</td><td class="n">${s.qtd_conferencias}</td>
      <td><button data-editar="${s.id}">Editar</button> ${s.ativo ? "" : `<button data-ativar="${s.id}">Tornar ativo</button>`}</td></tr>`).join("")}</table></div>`;
  el.querySelectorAll("[data-ativar]").forEach(b => b.onclick = async () => {
    const s = SEMESTRES.find(x => x.id == b.dataset.ativar);
    if(!confirm(`Tornar ${s.rotulo} o semestre ativo? Os professores passam a ver as turmas dele.`)) return;
    const {error} = await sb.rpc("ativar_semestre", {p_id:s.id});
    if(error) alert(traduzErro(error.message)); else carregarSemestres();
  });
  el.querySelectorAll("[data-editar]").forEach(b => b.onclick = () => {
    const s = SEMESTRES.find(x => x.id == b.dataset.editar);
    $("sem").value = s.rotulo; $("val").value = s.validade || ""; $("campus").value = s.campus || ""; $("ativar").checked = s.ativo;
    const c = s.calendario || {};
    for(const [k, a, f] of [["N1","n1i","n1f"],["N2","n2i","n2f"],["SEG","sgi","sgf"],["EX","exi","exf"]]){ $(a).value = c[k]?.ini || ""; $(f).value = c[k]?.fim || ""; }
    $("msgGravar").textContent = "Editando " + s.rotulo + ". Envie a planilha só se quiser substituir as turmas.";
    $("sem").scrollIntoView({behavior:"smooth", block:"center"});
  });
  return data;
}

let ROWS = null;
async function lerPlanilha(file){
  const info = $("sheetInfo");
  try{
    const wb = XLSX.read(await file.arrayBuffer(), {type:"array"});
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {defval:""});
    ROWS = linhasDaPlanilha(raw);
    const semProf = ROWS.filter(r => !r.prof).length;
    const profs = new Set(ROWS.filter(r => r.prof).map(r => tokens(r.prof)));
    const ead = ROWS.filter(r => r.ead).length;
    info.innerHTML = `<span class="pill ok">Lida</span> <b>${esc(file.name)}</b>: ${ROWS.length} combinações turma/disciplina, ${new Set(ROWS.map(r => r.turma)).size} turmas, ${profs.size} professores, ${ead} a distância.` +
      (semProf ? ` <span class="pill wa">${semProf} sem professor</span>` : "") + ` Ainda não foi gravada: clique em “Gravar semestre”.`;
  }catch(e){ ROWS = null; info.innerHTML = `<span class="err">Não consegui ler a planilha: ${esc(e.message)}</span>`; }
}
(() => {
  const dx = $("dropX"), fx = $("fileX");
  fx.onchange = () => { fx.files[0] && lerPlanilha(fx.files[0]); fx.value = ""; };
  ["dragover","dragenter"].forEach(ev => dx.addEventListener(ev, e => { e.preventDefault(); dx.classList.add("over"); }));
  ["dragleave","drop"].forEach(ev => dx.addEventListener(ev, e => { e.preventDefault(); dx.classList.remove("over"); }));
  dx.addEventListener("drop", e => e.dataTransfer.files[0] && lerPlanilha(e.dataTransfer.files[0]));
})();
function calendario(){
  const j = (a, b) => ({ini:$(a).value, fim:$(b).value});
  const c = {N1:j("n1i","n1f"), N2:j("n2i","n2f"), SEG:j("sgi","sgf"), EX:j("exi","exf")};
  for(const k in c) if(!(c[k].ini && c[k].fim)) delete c[k];
  for(const k in c) if(c[k].ini > c[k].fim) throw new Error(`Na janela ${k}, o início é depois do fim.`);
  return c;
}
$("gravar").onclick = async () => {
  const msg = $("msgGravar"), rot = $("sem").value.trim();
  if(!rot){ msg.innerHTML = '<span class="err">Preencha a identificação do semestre.</span>'; return; }
  let cal;
  try{ cal = calendario(); }catch(e){ msg.innerHTML = `<span class="err">${esc(e.message)}</span>`; return; }
  const existe = SEMESTRES.find(s => s.rotulo === rot);
  if(!existe && !ROWS){ msg.innerHTML = '<span class="err">Semestre novo: envie a planilha de turmas.</span>'; return; }
  if(existe && ROWS && !confirm(`O semestre ${rot} já existe. As turmas dele serão SUBSTITUÍDAS pelas da planilha (as conferências gravadas continuam). Continuar?`)) return;
  $("gravar").disabled = true; msg.textContent = "Gravando…";
  const {data, error} = await sb.rpc("importar_semestre", {
    p_rotulo:rot, p_validade:$("val").value || null, p_calendario:cal,
    p_turmas: ROWS ? paraBanco(ROWS) : null, p_ativar:$("ativar").checked, p_campus:$("campus").value.trim() || null
  });
  $("gravar").disabled = false;
  if(error){ msg.innerHTML = `<span class="err">Erro: ${esc(traduzErro(error.message))}</span>`; return; }
  msg.innerHTML = `<span class="pill ok">Gravado</span> ${esc(rot)}` + (data.turmas != null ? ` com ${data.turmas} turmas/disciplinas.` : " (turmas mantidas).") +
    (Object.keys(cal).length < 4 ? " Atenção: há janelas do calendário em branco." : "") + ($("ativar").checked ? " É o semestre ativo." : "");
  ROWS = null; $("sheetInfo").textContent = "";
  carregarSemestres();
};

/* ================= conferências ================= */
async function buscarTodas(semestreId){
  const out = [], passo = 1000;
  for(let de = 0; ; de += passo){
    let q = sb.from("conferencias").select("*").order("criado_em", {ascending:false}).range(de, de + passo - 1);
    if(semestreId) q = q.eq("semestre_id", semestreId);
    const {data, error} = await q;
    if(error) throw new Error(error.message);
    out.push(...data);
    if(data.length < passo) return out;
  }
}
const rotuloSem = id => (SEMESTRES.find(s => s.id === id) || {}).rotulo || String(id);
const statusTxt = r => r.sem_pendencias ? "Sem pendências" : (r.qtd_erros ? "Com erros" : "Só avisos");
const catsTxt = r => (r.categorias_erro || []).map(c => ROTULO_CATEGORIA[c] || c).join(", ");
const mantTxt = r => (r.avisos_ignorados || []).map(c => ROTULO_CATEGORIA[c] || c).join(", ");

const COL_CONF = [
  {chave:"sel", titulo:"", html:r => `<input type="checkbox" data-sel="${r.id}" ${SELEC.has(r.id) ? "checked" : ""}>`, csv:() => null},
  {chave:"criado_em", titulo:"Enviado em", fmt:r => brHora(r.criado_em)},
  {chave:"protocolo", titulo:"Protocolo", html:r => `<span class="mono">${esc(r.protocolo)}</span>`, csv:r => r.protocolo},
  {chave:"semestre", titulo:"Semestre", fmt:r => rotuloSem(r.semestre_id), ordem:r => rotuloSem(r.semestre_id)},
  {chave:"professor", titulo:"Professor"},
  {chave:"turma", titulo:"Turma"},
  {chave:"disciplina", titulo:"Disciplina"},
  {chave:"cod_disciplina", titulo:"Código"},
  {chave:"tipo_avaliacao", titulo:"Avaliação", fmt:r => TIPO_NOME[r.tipo_avaliacao] || r.tipo_avaliacao},
  {chave:"modelo", titulo:"Modelo"},
  {chave:"data_aplicacao", titulo:"Aplicação", fmt:r => br(r.data_aplicacao)},
  {chave:"tentativa", titulo:"Tentativa", num:true},
  {chave:"qtd_erros", titulo:"Erros", num:true},
  {chave:"qtd_avisos", titulo:"Avisos", num:true},
  {chave:"status", titulo:"Status", ordem:statusTxt, html:r => `<span class="pill ${r.sem_pendencias ? "ok" : r.qtd_erros ? "er" : "wa"}">${statusTxt(r)}</span>`, csv:statusTxt},
  {chave:"categorias_erro", titulo:"Categorias de erro", html:r => `<span class="cats">${esc(catsTxt(r))}</span>`, csv:catsTxt, ordem:catsTxt},
  {chave:"avisos_ignorados", titulo:"Avisos mantidos pelo professor", html:r => `<span class="cats">${esc(mantTxt(r))}</span>`, csv:mantTxt, ordem:mantTxt}
];
let CONF = [], SELEC = new Set(), estConf = {chave:"criado_em", desc:true}, filtradas = [];

function opcoesSemestre(sel, todos = true){
  const ativo = SEMESTRES.find(s => s.ativo);
  sel.innerHTML = (todos ? `<option value="">Todos</option>` : "") + SEMESTRES.map(s => `<option value="${s.id}">${esc(s.rotulo)}${s.ativo ? " (ativo)" : ""}</option>`).join("");
  if(ativo) sel.value = ativo.id;
}
async function prepararConferencias(){
  if(!SEMESTRES.length) await carregarSemestres();
  opcoesSemestre($("fSem"));
  ["fSem"].forEach(id => $(id).onchange = recarregarConf);
  ["fProf","fTurma","fStatus","fDe","fAte"].forEach(id => $(id).oninput = filtrarConf);
  $("btnRecarregar").onclick = recarregarConf;
  $("btnCsvConf").onclick = () => baixarCSV("conferencias.csv", COL_CONF.filter(c => c.chave !== "sel"), estConf.linhasVisiveis || filtradas);
  $("btnExcluir").onclick = excluirSelecionados;
  $("btnProt").onclick = procurarProtocolo;
  $("buscaProt").onkeydown = e => { if(e.key === "Enter") procurarProtocolo(); };
  recarregarConf();
}
async function recarregarConf(){
  $("contConf").textContent = "Carregando…";
  try{ CONF = await buscarTodas($("fSem").value ? +$("fSem").value : null); }
  catch(e){ $("contConf").innerHTML = `<span class="err">${esc(e.message)}</span>`; return; }
  SELEC.clear(); filtrarConf();
}
function filtrarConf(){
  const p = tokens($("fProf").value), t = nk($("fTurma").value), st = $("fStatus").value, de = $("fDe").value, ate = $("fAte").value;
  const dia = ts => { const d = new Date(ts); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  filtradas = CONF.filter(r =>
    (!p || tokens(r.professor).includes(p)) && (!t || nk(r.turma).includes(t)) &&
    (!st || (st === "ok" ? r.sem_pendencias : st === "pend" ? !r.sem_pendencias : r.qtd_erros > 0)) &&
    (!de || dia(r.criado_em) >= de) && (!ate || dia(r.criado_em) <= ate));
  desenharConf();
}
function desenharConf(){
  const ch = estConf.chave, desc = estConf.desc;
  estConf = tabelaOrdenavel($("tabConf"), COL_CONF, filtradas, {chave:ch, desc});
  const provas = new Set(filtradas.map(r => r.prova_chave)).size;
  $("contConf").textContent = `${filtradas.length} conferências (${provas} provas)` + (SELEC.size ? ` · ${SELEC.size} selecionadas` : "");
  const tab = $("tabConf");
  tab.onchange = e => {
    const id = e.target.dataset?.sel; if(!id) return;
    e.target.checked ? SELEC.add(+id) : SELEC.delete(+id);
    $("contConf").textContent = `${filtradas.length} conferências (${provas} provas)` + (SELEC.size ? ` · ${SELEC.size} selecionadas` : "");
  };
}
async function excluirSelecionados(){
  if(!SELEC.size){ alert("Marque as conferências que quer excluir."); return; }
  if(!confirm(`Excluir ${SELEC.size} conferência(s)? Não dá para desfazer.`)) return;
  const {error} = await sb.from("conferencias").delete().in("id", [...SELEC]);
  if(error){ alert("Erro ao excluir: " + error.message); return; }
  recarregarConf();
}
async function procurarProtocolo(){
  let p = $("buscaProt").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if(p.length !== 8){ $("resProt").innerHTML = `<p class="err">O protocolo tem 8 letras/números, como 7K2M-9QXA.</p>`; return; }
  p = p.slice(0, 4) + "-" + p.slice(4);
  const {data, error} = await sb.from("conferencias").select("*").eq("protocolo", p).maybeSingle();
  if(error){ $("resProt").innerHTML = `<p class="err">${esc(error.message)}</p>`; return; }
  if(!data){ $("resProt").innerHTML = `<p class="err">Nenhuma conferência com o protocolo ${esc(p)}.</p>`; return; }
  const {data:hist} = await sb.from("conferencias").select("*").eq("prova_chave", data.prova_chave).order("tentativa");
  const el = document.createElement("div");
  $("resProt").innerHTML = `<p class="note">Protocolo <b class="mono">${esc(p)}</b>: ${esc(data.professor)} · ${esc(data.turma)} · ${esc(data.disciplina)} · ${esc(TIPO_NOME[data.tipo_avaliacao] || data.tipo_avaliacao)} · modelo ${esc(data.modelo)}. Abaixo, todas as tentativas desta prova:</p>`;
  $("resProt").appendChild(el);
  tabelaOrdenavel(el, COL_CONF.filter(c => c.chave !== "sel"), hist || [data], {chave:"tentativa"});
}

/* ================= desempenho ================= */
const COL_DES = [
  {chave:"semestre", titulo:"Semestre"},
  {chave:"professor", titulo:"Professor"},
  {chave:"provas", titulo:"Provas conferidas", num:true},
  {chave:"tentativas", titulo:"Tentativas (total)", num:true},
  {chave:"erro_primeira", titulo:"Errou a formatação (1ª tentativa)", num:true},
  {chave:"pct_erro_primeira", titulo:"% das provas", num:true, fmt:r => pct(r.pct_erro_primeira), csv:r => dec(r.pct_erro_primeira * 100)},
  {chave:"chegaram_sem_pendencias", titulo:"Chegaram a “Sem pendências”", num:true},
  {chave:"media_tentativas_ate_ok", titulo:"Média de tentativas até “Sem pendências”", num:true, fmt:r => dec(r.media_tentativas_ate_ok)},
  {chave:"cat", titulo:"Erros mais frequentes (nº de provas)", ordem:r => r.categorias[0]?.[1] ?? 0,
    fmt:r => r.categorias.slice(0, 4).map(([c, n]) => `${ROTULO_CATEGORIA[c] || c} (${n})`).join("; "),
    html:r => `<span class="cats">${esc(r.categorias.slice(0, 4).map(([c, n]) => `${ROTULO_CATEGORIA[c] || c} (${n})`).join("; "))}</span>`}
];
let DES = [], estDes = {chave:"pct_erro_primeira", desc:true}, estEvo = {chave:"professor"}, EVO = [], COL_EVO = [];
async function prepararDesempenho(){
  if(!SEMESTRES.length) await carregarSemestres();
  const sel = $("dSem"), atual = sel.value;
  opcoesSemestre(sel); if(atual !== undefined && sel.querySelector(`option[value="${atual}"]`)) sel.value = atual;
  sel.onchange = desenharDes; $("dProf").oninput = desenharDes;
  $("tabDes").innerHTML = `<p class="note">Carregando…</p>`;
  try{
    const regs = await buscarTodas(null);
    DES = calcularDesempenho(regs, rotuloSem);
  }catch(e){ $("tabDes").innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  $("btnCsvDes").onclick = () => baixarCSV("desempenho-professores.csv", COL_DES, estDes.linhasVisiveis || []);
  $("btnCsvEvo").onclick = () => baixarCSV("evolucao-professores.csv", COL_EVO, estEvo.linhasVisiveis || []);
  desenharDes();
}
function desenharDes(){
  const s = $("dSem").value, p = tokens($("dProf").value);
  const lin = DES.filter(r => (!s || r.semestre_id === +s) && (!p || tokens(r.professor).includes(p)));
  estDes = tabelaOrdenavel($("tabDes"), COL_DES, lin, {chave:estDes.chave, desc:estDes.desc});
  const rotulos = [...new Set(DES.map(r => r.semestre))].sort((a, b) => a.localeCompare(b, "pt-BR", {numeric:true}));
  EVO = evolucao(DES.filter(r => !p || tokens(r.professor).includes(p)), rotulos);
  COL_EVO = [
    {chave:"professor", titulo:"Professor"},
    ...rotulos.map((rot, i) => ({chave:"s" + i, titulo:rot, num:true, ordem:r => r.serie[i]?.pct_erro_primeira ?? null,
      fmt:r => r.serie[i] ? `${pct(r.serie[i].pct_erro_primeira)} (${r.serie[i].provas})` : "—"})),
    {chave:"tendencia", titulo:"Tendência", num:true, fmt:r => r.tendencia == null ? "—" : (r.tendencia > 0 ? "+" : "") + dec(r.tendencia * 100) + " p.p."}
  ];
  estEvo = tabelaOrdenavel($("tabEvo"), COL_EVO, EVO, {chave:estEvo.chave, desc:estEvo.desc});
}

/* ================= senha ================= */
$("formSenha").onsubmit = async e => {
  e.preventDefault();
  const a = $("nova1").value, b = $("nova2").value, msg = $("msgSenha");
  if(a !== b){ msg.innerHTML = `<span class="err">As duas senhas não são iguais.</span>`; return; }
  if(a.length < 10){ msg.innerHTML = `<span class="err">Use pelo menos 10 caracteres.</span>`; return; }
  msg.textContent = "Trocando…";
  const {error} = await sb.auth.updateUser({password:a});
  $("nova1").value = $("nova2").value = "";
  msg.innerHTML = error ? `<span class="err">Não consegui trocar: ${esc(error.message)}</span>` : `<span class="pill ok">Senha trocada</span> Use a nova senha no próximo acesso.`;
};

iniciar();
