import { test } from "node:test";
import assert from "node:assert/strict";
import { mesmoProfessor } from "../src/lib/nomes.js";

// Nomes fictícios.
const P = "ANA BEATRIZ COSTA RAMOS LIMA";
test("nome abreviado é aceito", () => {
  for(const v of ["Ana Lima", "ANA LIMA", "Ana Beatriz Lima", "Ana B. C. R. Lima", "A. Lima",
                  "Prof. Ana Lima", "Profª Ana Lima", "Ana Beatriz Costa Ramos Lima", "ana ramos"])
    assert.ok(mesmoProfessor(v, P), v);
  assert.ok(mesmoProfessor("Joao Rocha", "JOAO PEDRO DA ROCHA E MELO"));
  assert.ok(mesmoProfessor("Carla Nunes", "CARLA NUNES"));
});
test("outro professor não é aceito", () => {
  for(const v of ["Ana Moura", "Ana dos Santos Moura", "Lima Ana", "Beatriz Lima", "Costa", "", "Ana Lima Moura"])
    assert.ok(!mesmoProfessor(v, P), v);
});
