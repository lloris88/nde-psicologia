// Teste de ponta a ponta (navegador real + Supabase real). Não é rodado no GitHub Actions.
// Uso: SENHA_ADMIN=... PLANILHA=caminho.xlsx node tests/e2e.mjs   (com "npx vite preview" rodando)
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
const require = createRequire(import.meta.url);
let chromium;
try { ({chromium} = require("playwright")); }
catch { ({chromium} = require(execSync("npm root -g").toString().trim() + "/playwright")); }
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:4173/conferencia-provas/";
const info = JSON.parse(fs.readFileSync("tests/dados/info.json", "utf8"));
import { nomeProprio } from "../src/lib/controle.js";
info.prof_titulo = nomeProprio(info.prof); info.disc_titulo = nomeProprio(info.disc);
const ok = (cond, msg) => { console.log((cond ? "ok     " : "FALHOU ") + msg); if(!cond) process.exitCode = 1; };

const browser = await chromium.launch();
const ctx = await browser.newContext({acceptDownloads:true});
const page = await ctx.newPage();
page.on("dialog", d => d.accept());
page.on("pageerror", e => console.log("ERRO NA PÁGINA:", e.message));

// ---------- admin: gravar semestre ----------
const PULAR_IMPORT = process.env.PULAR_IMPORT === "1";
await page.goto(BASE + "admin/");
await page.fill("#senha", "senha-errada-123");
await page.click("#formLogin button");
await page.waitForSelector("#msgLogin .err");
ok(await page.isHidden("#telaAdmin"), "senha errada não entra");
await page.fill("#senha", process.env.SENHA_ADMIN);
await page.click("#formLogin button");
await page.waitForSelector("#telaAdmin:not(.hide)");
ok(true, "login com a senha correta");
await page.fill("#sem", "2026/2");
await page.fill("#val", "2027-02-28");
await page.fill("#campus", "Duque de Caxias");
await page.setInputFiles("#fileX", process.env.PLANILHA);
await page.waitForSelector("#sheetInfo .pill.ok");
for(const [id, v] of Object.entries({n1i:"2026-09-21", n1f:"2026-10-03", n2i:"2026-11-23", n2f:"2026-12-05", sgi:"2026-12-07", sgf:"2026-12-12", exi:"2026-12-14", exf:"2026-12-19"})) await page.fill("#" + id, v);
await page.click("#gravar");
await page.waitForSelector("#msgGravar .pill.ok", {timeout:30000});
console.log("        " + (await page.textContent("#msgGravar")));
await page.waitForSelector("#listaSemestres .pill.ok");
ok((await page.textContent("#listaSemestres")).includes("Ativo"), "semestre 2026/2 gravado e ativo");

// ---------- professor: 3 tentativas da mesma prova ----------
const prof = await ctx.newPage();
prof.on("pageerror", e => console.log("ERRO NA PÁGINA:", e.message));
const reqs = [];
prof.on("request", r => { if(r.url().includes("supabase")) reqs.push({url:r.url(), body:r.postData() || ""}); });
await prof.goto(BASE);
await prof.waitForFunction(() => window.__PACOTE_READY === true);
ok((await prof.textContent("#pacoteBanner")).includes("2026/2"), "página do professor mostra o semestre ativo");
const arquivos = ["tests/dados/prova_com_erros.pdf", "tests/dados/v2/" + info.nome_ok, "tests/dados/v3/" + info.nome_ok];
const relatorios = [];
for(let i = 0; i < arquivos.length; i++){
  await prof.setInputFiles("#fileP", {name:arquivos[i].split("/").pop(), mimeType:"application/pdf", buffer:fs.readFileSync(arquivos[i])});
  try{ await prof.waitForFunction(n => window.__test.PDFS.length === n && window.__test.PDFS[n - 1].reg && window.__test.PDFS[n - 1].reg.estado !== "enviando", i + 1, {timeout:30000}); }
  catch(e){ console.log("TRAVOU no arquivo", i + 1, await prof.evaluate(() => JSON.stringify(window.__test.PDFS.map(x => ({erro:x.error, pdf:!!x.pdf, reg:x.reg}))))); throw e; }
  const r = await prof.evaluate(n => { const p = window.__test.PDFS[n]; return {reg:p.reg, txt:window.__test.reportText(p), nde:p.A.checks.filter(c => c.item === "Validado pelo NDE"), erros:p.A.checks.filter(c => c.nivel === "er").map(c => c.item)}; }, i);
  relatorios.push(r);
}
const [r1, r2, r3] = relatorios;
console.log("        erros na tentativa 1:", r1.erros.join(" | "));
ok(r1.reg.estado === "ok" && r1.reg.tentativa === 1, "1º envio = Tentativa 1 (" + r1.reg.protocolo + ")");
ok(r2.reg.tentativa === 2 && r3.reg.tentativa === 3, "reenvios incrementam a tentativa (2 e 3)");
ok(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/.test(r1.reg.protocolo), "protocolo no formato XXXX-XXXX");
ok(r1.txt.includes("DISCREPÂNCIAS") && r1.txt.trim().endsWith("Protocolo: " + r1.reg.protocolo), "relatório com pendências lista erros e termina com o protocolo");
ok(r2.txt === `Sem pendências\nAplicação: ${info.data_certa}\nProfessor: ${info.prof_titulo}\nDisciplina: ${info.disc_titulo}\nProtocolo: ${r2.reg.protocolo}`, "relatório sem pendências exato (NDE desmarcado):\n" + r2.txt.replace(/^/gm, "          "));
ok(r3.txt === `Sem pendências\nAplicação: ${info.data_certa}\nProfessor: ${info.prof_titulo}\nDisciplina: ${info.disc_titulo}\nProtocolo: ${r3.reg.protocolo}`, "NDE MARCADO continua “Sem pendências”");
ok(r1.nde.length === 1 && r1.nde[0].nivel === "in" && r2.nde[0].nivel === "in" && r3.nde[0].nivel === "in", "“Validado pelo NDE” aparece só como INFO nas 3 versões");
ok(await prof.evaluate(() => window.__test.PDFS[0].A.checks.some(c => c.item === "Nome do arquivo" && c.nivel === "wa")), "aviso detectado: Nome do arquivo fora do padrão");
ok(!r1.erros.includes("Validado pelo NDE"), "NDE marcado não entra nos erros");
for(const e of ["Valor de cada discursiva", "Soma das questões", "Dia da semana"]) ok(r1.erros.includes(e), "erro detectado: " + e);
ok(!reqs.some(q => /%PDF|QUEST[ÃA]O/.test(q.body)), "nenhuma requisição enviou o PDF ou o texto da prova");
const corpos = reqs.filter(q => q.url.includes("registrar_conferencia")).map(q => JSON.parse(q.body).payload);
ok(corpos.length === 3 && corpos.every(p => Object.keys(p).sort().join() === "avisos_ignorados,categorias_erro,cod_disciplina,data_aplicacao,disciplina,modelo,professor,qtd_avisos,qtd_erros,tipo_avaliacao,turma"), "registro envia só os campos previstos");
// ---------- avisos: "é para deixar assim?" ----------
await prof.setInputFiles("#fileP", {name:info.nome_ok, mimeType:"application/pdf", buffer:fs.readFileSync("tests/dados/v4/" + info.nome_ok)});
await prof.waitForFunction(() => window.__test.PDFS.length === 4 && window.__test.PDFS[3].A, null, {timeout:30000});
await prof.waitForSelector("details.res:nth-of-type(4) .revisao, #results .revisao");
const av4 = await prof.evaluate(() => window.__test.situacao(window.__test.PDFS[3]).abertos.map(c => c.item).sort());
ok(av4.includes("Espaço para resposta") && av4.includes("Mais de um código de turma"), "avisos detectados: sem espaço para resposta e dois códigos de turma (" + av4.join(", ") + ")");
ok(!(await prof.evaluate(() => window.__test.PDFS[3].reg)), "com avisos em aberto, nada é registrado ainda");
for(let k = 0; k < av4.length; k++) await prof.locator("#results .revisao button.pri").first().click();
await prof.waitForFunction(() => window.__test.PDFS[3].reg && window.__test.PDFS[3].reg.estado === "ok", null, {timeout:15000});
const r4 = await prof.evaluate(() => ({reg:window.__test.PDFS[3].reg, txt:window.__test.reportText(window.__test.PDFS[3])}));
ok(r4.txt === `Sem pendências\nAplicação: ${info.data_certa}\nProfessor: ${info.prof_titulo}\nDisciplina: ${info.disc_titulo}\nProtocolo: ${r4.reg.protocolo}`, "avisos mantidos pelo professor → “Sem pendências”");
const c4 = reqs.filter(q => q.url.includes("registrar_conferencia")).map(q => JSON.parse(q.body).payload).pop();
ok(c4.avisos_ignorados.includes("sem_espaco_resposta") && c4.avisos_ignorados.includes("varios_codigos_turma") && c4.qtd_avisos === 0, "registro guarda os avisos mantidos: " + c4.avisos_ignorados.join(", "));
await prof.setInputFiles("#fileP", {name:info.nome_ok, mimeType:"application/pdf", buffer:fs.readFileSync("tests/dados/v5/" + info.nome_ok)});
await prof.waitForFunction(() => window.__test.PDFS.length === 5 && window.__test.PDFS[4].reg && window.__test.PDFS[4].reg.estado !== "enviando", null, {timeout:30000});
ok(await prof.evaluate(() => window.__test.PDFS[4].A.checks.some(c => c.item === "Logo da instituição" && c.nivel === "er")), "erro detectado: logo azul");
ok(await prof.evaluate(() => !window.__test.PDFS[1].A.checks.some(c => c.item === "Espaço para resposta" && c.nivel !== "ok")), "prova com linhas não recebe aviso de espaço");
// download do relatório
await prof.locator("details.res").nth(1).locator("summary").first().click();
const [dl] = await Promise.all([prof.waitForEvent("download"), prof.click('[data-dl="1"]')]);
const baixado = fs.readFileSync(await dl.path(), "utf8");
ok(baixado === r2.txt, "arquivo .txt baixado igual ao relatório");

// ---------- admin: conferências e desempenho ----------
await page.click('[data-aba="conferencias"]');
await page.waitForFunction(() => /\d+ conferências/.test(document.querySelector("#contConf").textContent));
ok((await page.textContent("#contConf")).startsWith("3 conferências (1 provas)"), "lista de conferências: " + (await page.textContent("#contConf")));
await page.fill("#buscaProt", r2.reg.protocolo.replace("-", "").toLowerCase());
await page.click("#btnProt");
await page.waitForSelector("#resProt table");
ok((await page.locator("#resProt tbody tr").count()) === 5, "busca por protocolo acha a prova e mostra as 5 tentativas");
await page.selectOption("#fStatus", "ok");
ok((await page.textContent("#contConf")).startsWith("2 conferências"), "filtro de status ‘Sem pendências’ = 2");
await page.selectOption("#fStatus", "");
const [csv] = await Promise.all([page.waitForEvent("download"), page.click("#btnCsvConf")]);
const csvTxt = fs.readFileSync(await csv.path(), "utf8");
ok(csvTxt.split("\r\n").length === 6 && csvTxt.includes(r1.reg.protocolo), "CSV de conferências com 5 linhas");

await page.click('[data-aba="desempenho"]');
await page.waitForSelector("#tabDes tbody tr td.n");
const linha = await page.$$eval("#tabDes tbody tr:first-child td", tds => tds.map(t => t.textContent));
// colunas: semestre, professor, provas, tentativas, errou1a, %, chegaram, média, categorias
ok(linha[2] === "1" && linha[3] === "5" && linha[4] === "1" && linha[5] === "100%" && linha[6] === "1" && linha[7] === "2", `desempenho: provas=${linha[2]} tentativas=${linha[3]} errou1ª=${linha[4]} (${linha[5]}) chegou=${linha[6]} média até OK=${linha[7]}`);
console.log("        categorias:", linha[8]);
ok(!/NDE/i.test(linha[8]), "NDE não aparece nas categorias de erro");
await page.click("#tabDes th[data-k='tentativas']");
ok((await page.textContent("#tabDes th[data-k='tentativas']")).includes("▲"), "ordenação por coluna");
await page.screenshot({path:"tests/saida/painel.png", fullPage:true});

// ---------- exclusão de registro indevido ----------
await page.click('[data-aba="conferencias"]');
await page.waitForSelector("#tabConf input[data-sel]");
await page.locator("#tabConf input[data-sel]").first().check();
await page.click("#btnExcluir");
await page.waitForFunction(() => document.querySelector("#contConf").textContent.startsWith("2 conferências"));
ok(true, "excluir registro selecionado");
await browser.close();
