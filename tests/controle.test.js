import { test } from "node:test";
import assert from "node:assert/strict";
import { temProva, chaveControle, nomeProprio } from "../src/lib/controle.js";

test("disciplinas sem prova ficam de fora", () => {
  for(const d of ["PROJETO DE EXTENSÃO I", "PROJETO DE PESQUISA EM PSICOLOGIA", "PROJETO CURRICULAR  ARTICULADOR",
                  "ESTÁGIO DE NÚCLEO COMUM IV", "ESTÁGIO SUPERVISIONADO BÁSICO VI", "ESTÁGIO SUPERVISIONADOEM PROCESSOS CLÍNICOS II",
                  "ESTÁGIO SUPERVISIONADO EM PROCESSOS INSTITUCIONAIS I", "TÓPICOS INTEGRADOS", "TCC", "TRABALHO DE CONCLUSÃO DE CURSO"]) assert.equal(temProva({disciplina:d}), false, d);
  assert.equal(temProva({disciplina:"NEUROPSICOLOGIA", ead:true}), false, "online");
  assert.equal(temProva({disciplina:"PSICODIAGNOSTICO", turma:"PSI.M.2026/2.EST.DIR"}), false, "estudo dirigido");
  assert.equal(temProva({disciplina:"PSICODIAGNOSTICO", turma:"PSI.M.5.2026/2.A"}), true, "turma comum");
});
test("disciplinas com prova continuam", () => {
  for(const d of ["PSICOLOGIA SOCIAL", "ESTATÍSTICA APLICADA À PSICOLOGIA", "PSICANÁLISE", "PSICOLOGIA,TRABALHO E ORGANIZAÇÕES",
                  "AVALIAÇÃO PSICOLÓGICA"]) assert.equal(temProva({disciplina:d, ead:false}), true, d);
});
test("nomes em formato de título", () => {
  assert.equal(nomeProprio("PSICOLOGIA DO DESENVOLVIMENTO ADULTO E IDOSO"), "Psicologia do Desenvolvimento Adulto e Idoso");
  assert.equal(nomeProprio("ESTATÍSTICA APLICADA À PSICOLOGIA"), "Estatística Aplicada à Psicologia");
  assert.equal(nomeProprio("PROJETO DE EXTENSÃO III"), "Projeto de Extensão III");
  assert.equal(nomeProprio("ANA BEATRIZ COSTA LIMA"), "Ana Beatriz Costa Lima");
  assert.equal(nomeProprio("JOAO PEDRO DA ROCHA E MELO"), "Joao Pedro da Rocha e Melo");
  assert.equal(nomeProprio("TCC"), "TCC");
});
test("chave igual para grafias diferentes da mesma prova", () => {
  assert.equal(chaveControle("PSI.N.2.2026/2.B", "Psicologia Social", "Bruno Teles Vidal"),
               chaveControle("psi.n.2.2026/2.b", "PSICOLOGIA SOCIAL", "VIDAL BRUNO TELES"));
});
