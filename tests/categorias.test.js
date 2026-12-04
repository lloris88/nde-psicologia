import { test } from "node:test";
import assert from "node:assert/strict";
import { categoriasDe, contarPendencias, ITEM_NDE } from "../src/lib/categorias.js";

test("Validado pelo NDE nunca conta como erro, aviso ou categoria", () => {
  for(const nivel of ["er", "wa", "in", "ok"]){
    const checks = [{item: ITEM_NDE, nivel}, {item: "Turno", nivel: "ok"}];
    assert.deepEqual(contarPendencias(checks), {erros: 0, avisos: 0});
    assert.deepEqual(categoriasDe(checks), []);
  }
});

test("códigos curtos das categorias de erro", () => {
  const checks = [
    {item: "Valor de cada discursiva", nivel: "er"}, {item: "Soma das questões", nivel: "er"},
    {item: "Campos trocados", nivel: "er"}, {item: "Data x calendário acadêmico", nivel: "er"},
    {item: "Alternativas repetidas", nivel: "er"}, {item: "Nome do arquivo", nivel: "er"},
    {item: "Nome do arquivo", nivel: "wa"}, {item: "Item novo qualquer", nivel: "er"}
  ];
  assert.deepEqual(categoriasDe(checks), ["alternativas_repetidas", "campos_trocados", "data_fora_calendario", "discursiva_abaixo_minimo", "nome_arquivo", "outro", "soma_pontos"]);
  assert.deepEqual(contarPendencias(checks), {erros: 7, avisos: 1});
});

test("códigos dos avisos mantidos pelo professor", async () => {
  const { codigosDe } = await import("../src/lib/categorias.js");
  const mantidos = [
    {item: "Nome do arquivo", nivel: "wa"}, {item: "Mais de um código de turma", nivel: "wa"},
    {item: "Espaço para resposta", nivel: "wa"}, {item: "Nome do arquivo", nivel: "wa"},
    {item: ITEM_NDE, nivel: "wa"}
  ];
  assert.deepEqual(codigosDe(mantidos), ["nome_arquivo", "sem_espaco_resposta", "varios_codigos_turma"]);
  // todo código cabe no filtro do banco: ^[a-z0-9_]{1,40}$
  for(const c of codigosDe(mantidos)) assert.match(c, /^[a-z0-9_]{1,40}$/);
});
