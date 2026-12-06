// Códigos curtos gravados em conferencias.categorias_erro, a partir do item que deu ERRO.
// "Validado pelo NDE" nunca é pendência: não entra em categorias nem nas contagens.
export const ITEM_NDE = "Validado pelo NDE";

export const CATEGORIAS = {
  "Texto do PDF": ["pdf_sem_texto", "PDF sem texto selecionável"],
  "Tipo de avaliação": ["tipo_avaliacao", "Tipo de avaliação no cabeçalho"],
  "Campos trocados": ["campos_trocados", "Campos de turma e disciplina trocados"],
  "Campus": ["cab_campus", "Campus"],
  "Curso": ["cab_curso", "Curso"],
  "Nome da disciplina": ["cab_nome_disciplina", "Nome da disciplina"],
  "Código da disciplina": ["cab_codigo_disciplina", "Código da disciplina"],
  "Professor": ["cab_professor", "Nome do professor"],
  "Código da turma": ["cab_codigo_turma", "Código da turma"],
  "Turno": ["cab_turno", "Turno"],
  "Data da aplicação": ["data_invalida", "Data da aplicação inválida"],
  "Data x calendário acadêmico": ["data_fora_calendario", "Data fora do calendário"],
  "Dia da semana": ["dia_semana_errado", "Dia da semana diferente do da disciplina"],
  "Valor da avaliação": ["valor_avaliacao", "Valor da avaliação"],
  "Modelo de prova": ["cab_modelo", "Modelo de prova"],
  "Quantidade de cópias": ["cab_copias", "Quantidade de cópias"],
  "Modelo diferente de A": ["modelo_nao_a", "Modelo diferente de A"],
  "Questões": ["sem_questoes", "Questões não encontradas"],
  "Questões objetivas": ["qtd_objetivas", "Número de objetivas"],
  "Questões discursivas": ["qtd_discursivas", "Número de discursivas"],
  "Formato da 2ª chamada": ["segunda_chamada_8_2", "2ª chamada no formato 8 + 2 (entrada tardia)"],
  "Valor de cada discursiva": ["discursiva_abaixo_minimo", "Discursiva abaixo do mínimo"],
  "Numeração das questões": ["numeracao", "Numeração das questões"],
  "Soma das questões": ["soma_pontos", "Soma dos pontos"],
  "Valor das questões": ["questao_sem_valor", "Questão sem valor"],
  "Questões repetidas": ["questoes_repetidas", "Questões repetidas"],
  "Alternativas repetidas": ["alternativas_repetidas", "Alternativas repetidas"],
  "Alternativas das objetivas": ["alternativas_a_e", "Alternativas fora de A–E"],
  "Gabarito (respostas) na prova": ["gabarito_na_prova", "Gabarito na prova"],
  "Nome do arquivo": ["nome_arquivo", "Nome do arquivo"],
  "Logo da instituição": ["logo_azul", "Logo azul (modelo antigo)"],
  "Modelo do cabeçalho": ["cabecalho_antigo", "Cabeçalho antigo"],
  "Espaço para resposta": ["sem_espaco_resposta", "Sem espaço para a resposta"],
  "Itens da discursiva": ["itens_discursiva_numerados", "Itens da discursiva numerados (1, 2) em vez de a), b)"],
  "Mais de um código de turma": ["varios_codigos_turma", "Mais de um código de turma"],
  "Mais de um código de disciplina": ["varios_codigos_disciplina", "Mais de um código de disciplina"],
  "Ordem": ["ordem_questoes", "Objetivas e discursivas intercaladas"]
};
export const ROTULO_CATEGORIA = Object.fromEntries(Object.values(CATEGORIAS).map(([c, l]) => [c, l]));
ROTULO_CATEGORIA.outro = "Outro";

const conta = c => c.item !== ITEM_NDE;

export function categoriasDe(checks){
  const s = new Set();
  for(const c of checks) if(c.nivel === "er" && conta(c)) s.add((CATEGORIAS[c.item] || ["outro"])[0]);
  return [...s].sort();
}
/** Códigos curtos de uma lista de itens (erros, ou avisos mantidos pelo professor). */
export function codigosDe(lista){
  return [...new Set(lista.filter(conta).map(c => (CATEGORIAS[c.item] || ["outro"])[0]))].sort();
}
export function contarPendencias(checks){
  return {
    erros: checks.filter(c => c.nivel === "er" && conta(c)).length,
    avisos: checks.filter(c => c.nivel === "wa" && conta(c)).length
  };
}
