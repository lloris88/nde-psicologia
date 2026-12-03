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
