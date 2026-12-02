// Menções de página (Revisão > Menções de página): os trechos do texto que falam de uma página
// do livro. No braille a paginação é outra, e cada menção precisa ser conferida: "veja na
// página 12" (a 12 da tinta?), "na página anterior" (que no braille pode ser outra), "ver em
// braille", "nesta página".
//
// Ficam de fora as referências bibliográficas ("Folha de S.Paulo, 3 jan. 2019, p. 12"): o "p."
// solto, sem "veja"/"ver" antes, é citação de outra obra, não do livro.

const TIPOS = [
  { tipo: "ver em braille", padrao: /\b(?:ver|veja|vide|consulte)\s+(?:[a-zà-ú]+\s+){0,3}?em\s+braille\b|\bem\s+braille\s*,?\s+(?:na|nas|no)\s+p[áa]ginas?\b/giu },
  { tipo: "número de página", padrao: /\bp[áa]ginas?\s+(?:n[º°o.]\s*)?\d+(?:\s*(?:a|e|-|–|,|até)\s*\d+)*/giu },
  { tipo: "número de página", padrao: /\bp[áa]gs?\.\s*\d+(?:\s*(?:a|e|-|–|,)\s*\d+)*/giu },
  { tipo: "número de página", padrao: /\b(?:ver|veja|vide|consulte|confira)\s+(?:a\s+|na\s+)?p\.\s*\d+(?:\s*(?:a|e|-|–|,)\s*\d+)*/giu },
  { tipo: "página anterior ou seguinte", padrao: /\bp[áa]ginas?\s+(?:anterior(?:es)?|seguintes?|ao\s+lado|oposta|posterior(?:es)?)\b/giu },
  { tipo: "página anterior ou seguinte", padrao: /\b(?:pr[óo]xima|pr[óo]ximas)\s+p[áa]ginas?\b/giu },
  { tipo: "esta página", padrao: /\b(?:n|d)?(?:esta|essa|aquela)s?\s+p[áa]ginas?\b/giu },
];

// Linhas que não são texto do livro: comandos, anotações, âncoras.
const COMANDO = /^\s*</;

function mencoesDePagina(linhas) {
  const lista = [];
  linhas.forEach((linha, indice) => {
    if (COMANDO.test(linha)) return;
    const achadas = [];
    for (const { tipo, padrao } of TIPOS) {
      padrao.lastIndex = 0;
      for (const m of linha.matchAll(padrao)) {
        const de = m.index;
        const ate = de + m[0].length;
        // Um trecho já achado por outro padrão (ex.: "veja p. 12" e "p. 12") conta uma vez.
        if (achadas.some((outra) => de < outra.ate && ate > outra.de)) continue;
        achadas.push({ linha: indice, de, ate, trecho: m[0], tipo });
      }
    }
    achadas.sort((a, b) => a.de - b.de);
    for (const item of achadas) {
      const inicio = Math.max(0, item.de - 40);
      const fim = Math.min(linha.length, item.ate + 40);
      lista.push({ ...item, contexto: `${inicio > 0 ? "…" : ""}${linha.slice(inicio, fim).trim()}${fim < linha.length ? "…" : ""}` });
    }
  });
  return lista;
}

export { mencoesDePagina };
