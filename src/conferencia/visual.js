/* Análises que dependem da APARÊNCIA da prova (não só do texto):
   - caixas de tipo de avaliação pintadas por cima do "☐" (o texto continua "☐", mas a imagem mostra a caixa cheia);
   - cor da logo no topo da 1ª página (logo azul = modelo antigo, é erro);
   - espaço para a resposta das discursivas.
   Tudo roda no navegador do professor; nada é enviado. */

const CAIXA = /[☐☒☑]/;
export const LIMIAR_CAIXA_PINTADA = 0.45;   // fração de pixels escuros dentro da caixa
export const MIN_PIXELS_LOGO = 250;         // pixels coloridos mínimos para dizer a cor da logo
export const ESPACO_MINIMO_RESPOSTA = 90;   // pontos (≈ 3,2 cm) livres abaixo da discursiva

/** Renderiza a 1ª página e mede caixas e logo. items: itens de texto da página 1 (com x, y, w, h). */
export async function analisarVisual(page, items){
  const escala = 2;
  const vp = page.getViewport({scale:escala});
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
  const ctx = canvas.getContext("2d", {willReadFrequently:true});
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({canvasContext:ctx, viewport:vp}).promise;
  const H = vp.height / escala;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = (cx, cy) => { const i = (cy * canvas.width + cx) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };

  /* ---- logo: faixa superior da página (até 13% da altura) ---- */
  let azul = 0, vermelho = 0;
  const yMax = Math.floor(canvas.height * 0.13);
  for(let cy = 0; cy < yMax; cy += 1) for(let cx = 0; cx < canvas.width; cx += 1){
    const [r, g, b] = px(cx, cy);
    if(b > 110 && b > r + 50 && b > g + 20) azul++;
    else if(r > 140 && r > g + 60 && r > b + 30) vermelho++;
  }
  const logo = {azul, vermelho, cor: (azul < MIN_PIXELS_LOGO && vermelho < MIN_PIXELS_LOGO) ? "indefinida" : (azul > vermelho ? "azul" : "vermelha")};

  /* ---- caixas: posição de cada "☐" estimada pela largura dos caracteres ---- */
  const med = document.createElement("canvas").getContext("2d");
  const caixas = [];
  items.forEach((it, idx) => {
    if(!CAIXA.test(it.str)) return;
    med.font = `${Math.max(it.h, 1)}px Arial, Helvetica, sans-serif`;
    const total = med.measureText(it.str).width || 1;
    for(let k = 0; k < it.str.length; k++){
      if(!CAIXA.test(it.str[k])) continue;
      const x0 = it.x + it.w * (med.measureText(it.str.slice(0, k)).width / total);
      const gw = it.w * (med.measureText(it.str[k]).width / total);
      // rótulo: texto depois da caixa até a próxima caixa (no mesmo item ou nos seguintes da mesma linha)
      let rot = it.str.slice(k + 1).split(CAIXA)[0];
      for(let j = idx + 1; !rot.trim() && j < items.length && Math.abs(items[j].y - it.y) < 2; j++) rot = items[j].str.split(CAIXA)[0];
      // miolo da caixa (descarta a borda): 25%–75% na horizontal, 15%–60% da altura da fonte acima da linha de base
      const xa = Math.round((x0 + gw * 0.25) * escala), xb = Math.round((x0 + gw * 0.75) * escala);
      const ya = Math.round((H - (it.y + it.h * 0.60)) * escala), yb = Math.round((H - (it.y + it.h * 0.15)) * escala);
      let esc = 0, n = 0;
      for(let cy = Math.max(0, ya); cy <= Math.min(canvas.height - 1, yb); cy++) for(let cx = Math.max(0, xa); cx <= Math.min(canvas.width - 1, xb); cx++){
        const [r, g, b] = px(cx, cy); n++;
        if(0.299 * r + 0.587 * g + 0.114 * b < 170) esc++;
      }
      caixas.push({glifo:it.str[k], rotulo:rot.trim().replace(/\s+l$/, "").trim(), escura: n ? esc / n : 0});
    }
  });
  return {logo, caixas};
}

/** Espaço livre (em pontos) abaixo do fim de cada questão discursiva, na mesma coluna.
    layout: [{w, h, items:[{str,x,y,w,h,off}]}] (off = posição do item no texto da página);
    inicioPag: posição de cada página no texto completo; trechos: [{n, ini, fim}] (posições no texto completo). */
export function espacoResposta(layout, inicioPag, trechos){
  const out = [];
  for(const q of trechos){
    // itens da questão (em ordem de leitura)
    const its = [];
    layout.forEach((pg, p) => pg.items.forEach(it => {
      const g = inicioPag[p] + it.off;
      // ignora rodapé ("… Página N") e a despedida "Boa prova!"
      if(it.str.trim() && g >= q.ini && g < q.fim && it.y > 50 && !/^\s*boa prova!?\s*$/i.test(it.str)) its.push({...it, p});
    }));
    if(!its.length){ out.push({n:q.n, espaco:null, linhas:0}); continue; }
    const txt = its.map(i => i.str).join(" ");
    const linhas = (txt.match(/_{8,}/g) || []).length;
    const ult = its.filter(i => !/^_+$/.test(i.str.trim())).pop() || its[its.length - 1];
    const pg = layout[ult.p];
    const rodape = 50;                                   // rodapé "Página N"
    const naColuna = (i) => i.x < ult.x + Math.max(ult.w, 150) && i.x + i.w > ult.x - 5;
    const fundo = ult.y - 2;
    const abaixo = pg.items.filter(i => i.str.trim() && !/^_+$/.test(i.str.trim()) && i.y + i.h < fundo && i.y > rodape && naColuna(i));
    let espaco;
    if(abaixo.length) espaco = fundo - Math.max(...abaixo.map(i => i.y + i.h));
    else {
      espaco = fundo - rodape;
      // continua na página seguinte: soma o topo livre até o primeiro texto
      const prox = layout[ult.p + 1];
      if(prox){
        const topo = prox.items.filter(i => i.str.trim() && !/^_+$/.test(i.str.trim()) && i.y > rodape);
        espaco += (prox.h - 40) - (topo.length ? Math.max(...topo.map(i => i.y + i.h)) : rodape);
      }
    }
    out.push({n:q.n, espaco:Math.round(espaco), linhas});
  }
  return out;
}
