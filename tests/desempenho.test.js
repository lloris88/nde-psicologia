import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularDesempenho, evolucao } from "../src/lib/desempenho.js";

const reg = (id, sem, prof, chave, tent, erros, avisos, cats = []) => ({
  id, semestre_id: sem, professor: prof, prova_chave: chave, tentativa: tent,
  criado_em: `2026-10-01T10:${String(id).padStart(2, "0")}:00Z`, qtd_erros: erros, qtd_avisos: avisos,
  sem_pendencias: erros === 0 && avisos === 0, categorias_erro: cats
});

test("indicadores por professor e semestre", () => {
  const regs = [
    // Prof. A, semestre 1: prova P1 errou na 1ª, ok na 3ª; prova P2 ok de primeira; prova P3 nunca chegou
    reg(1, 1, "Ana Souza", "P1", 1, 2, 0, ["soma_pontos", "nome_arquivo"]),
    reg(2, 1, "Ana Souza", "P1", 2, 1, 0, ["soma_pontos"]),
    reg(3, 1, "ANA SOUZA", "P1", 3, 0, 0),
    reg(4, 1, "Ana Souza", "P2", 1, 0, 0),
    reg(5, 1, "Ana Souza", "P3", 1, 0, 1),           // só aviso na 1ª: não "errou"
    // Prof. B, semestre 1
    reg(6, 1, "Bruno Lima", "P4", 1, 1, 0, ["campos_trocados"]),
    reg(7, 1, "Bruno Lima", "P4", 2, 0, 0),
    // Prof. A, semestre 2: 1 prova, errou na 1ª
    reg(8, 2, "Ana Souza", "P5", 1, 3, 0, ["discursiva_abaixo_minimo"]),
  ];
  const out = calcularDesempenho(regs, id => id === 1 ? "2026/1" : "2026/2");
  const a1 = out.find(r => r.semestre === "2026/1" && /ana/i.test(r.professor));
  assert.equal(a1.provas, 3);
  assert.equal(a1.tentativas, 5);
  assert.equal(a1.erro_primeira, 1);
  assert.ok(Math.abs(a1.pct_erro_primeira - 1 / 3) < 1e-9);
  assert.equal(a1.chegaram_sem_pendencias, 2);
  assert.equal(a1.media_tentativas_ate_ok, (3 + 1) / 2);
  assert.deepEqual(a1.categorias, [["nome_arquivo", 1], ["soma_pontos", 1]]);  // conta provas, não tentativas

  const b1 = out.find(r => r.professor === "Bruno Lima");
  assert.equal(b1.erro_primeira, 1);
  assert.equal(b1.pct_erro_primeira, 1);
  assert.equal(b1.media_tentativas_ate_ok, 2);

  const evo = evolucao(out, ["2026/1", "2026/2"]);
  const ea = evo.find(e => /ana/i.test(e.professor));
  assert.equal(ea.serie[1].pct_erro_primeira, 1);
  assert.ok(Math.abs(ea.tendencia - (1 - 1 / 3)) < 1e-9);
  assert.equal(evo.find(e => e.professor === "Bruno Lima").serie[1], null);
});

test("primeira tentativa é a de menor número mesmo fora de ordem", () => {
  const out = calcularDesempenho([reg(2, 1, "X", "K", 2, 0, 0), reg(1, 1, "X", "K", 1, 1, 0)]);
  assert.equal(out[0].erro_primeira, 1);
  assert.equal(out[0].media_tentativas_ate_ok, 2);
});
