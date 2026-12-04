import { test } from "node:test";
import assert from "node:assert/strict";
import { campusConfere } from "../src/lib/campus.js";

const ESP = "Duque de Caxias";
test("campus certo, por extenso ou abreviado", () => {
  for(const v of ["Duque de Caxias", "duque de caxias", "Caxias", "CAXIAS", "Campus Duque de Caxias", "Duque de Caxias - RJ",
                  "Afya Unigranrio – Campus Caxias", "D. de Caxias", "Duque  de  Caxias"]) assert.ok(campusConfere(v, ESP), v);
});
test("outro campus é erro", () => {
  for(const v of ["Nova Iguaçu", "Nova Iguacu", "Barra", "Barra da Tijuca", "Campus Barra", "Tijuca", "Barra/Tijuca",
                  "Duque de Caxias / Barra", "Caxias e Nova Iguaçu", "Silva Jardim", "Campus", "-"]) assert.ok(!campusConfere(v, ESP), v);
});
