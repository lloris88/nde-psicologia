// Tabela ordenável por qualquer coluna + exportação CSV (separador ";" para o Excel em português).
import { esc } from "./normaliza.js";

export function tabelaOrdenavel(el, colunas, linhas, estado = {}){
  const st = Object.assign({chave:null, desc:false}, estado);
  const desenhar = () => {
    const lin = [...linhas];
    if(st.chave){
      const col = colunas.find(c => c.chave === st.chave);
      const v = r => col.ordem ? col.ordem(r) : r[col.chave];
      lin.sort((a, b) => {
        const x = v(a), y = v(b);
        if(x == null && y == null) return 0; if(x == null) return 1; if(y == null) return -1;
        const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR", {numeric:true});
        return st.desc ? -r : r;
      });
    }
    el.innerHTML = `<div class="tw"><table class="sortable"><thead><tr>${colunas.map(c => `<th data-k="${c.chave}" class="${c.num ? "n" : ""}">${esc(c.titulo)}${st.chave === c.chave ? (st.desc ? " ▼" : " ▲") : ""}</th>`).join("")}</tr></thead><tbody>${
      lin.length ? lin.map(r => `<tr>${colunas.map(c => `<td class="${c.num ? "n" : ""}">${c.html ? c.html(r) : esc(c.fmt ? c.fmt(r) : r[c.chave])}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${colunas.length}" class="vazio">Nenhum registro.</td></tr>`}</tbody></table></div>`;
    el.querySelectorAll("th[data-k]").forEach(th => th.onclick = () => {
      const k = th.dataset.k;
      if(st.chave === k) st.desc = !st.desc; else { st.chave = k; st.desc = false; }
      desenhar();
    });
    st.linhasVisiveis = lin;
  };
  desenhar();
  return st;
}

export function baixarCSV(nome, colunas, linhas){
  const q = v => { const s = v == null ? "" : String(v); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const txt = "﻿" + [colunas.map(c => q(c.titulo)).join(";"), ...linhas.map(r => colunas.map(c => q(c.csv ? c.csv(r) : (c.fmt ? c.fmt(r) : r[c.chave]))).join(";"))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([txt], {type:"text/csv;charset=utf-8"}));
  a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
