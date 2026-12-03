// Mesmas funções de normalização do app original.
export const strip = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
export const nk = s => strip(s).toUpperCase().replace(/[^A-Z0-9]/g, "");
export const tokens = s => strip(s).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean).sort().join(" ");
export const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
