import { mencoesDePagina } from "./mencoes.js";

function falha(mensagem, dado) {
  throw new Error(`${mensagem}: ${JSON.stringify(dado, null, 1)}`);
}

const linhas = [
  "  Veja na página 12 o mapa do Brasil.",
  "  Releia o texto das páginas 30 a 32 e responda.",
  "  Como vimos na página anterior, a água evapora.",
  "  Observe a imagem da próxima página.",
  "  Nesta página, você encontra um jogo.",
  "  (Ver em braille na página seguinte.)",
  "  Folha de S.Paulo, São Paulo, 3 jan. 2019, p. 12.",
  "  Consulte o glossário (pág. 210).",
  "  Para saber mais, veja p. 45.",
  "<*** página 3 ***>",
  "  Uma frase sem menção nenhuma.",
];
const achadas = mencoesDePagina(linhas);
const resumo = achadas.map((item) => `${item.linha}:${item.trecho}`);
const esperado = [
  "0:página 12",
  "1:páginas 30 a 32",
  "2:página anterior",
  "3:próxima página",
  "4:Nesta página",
  "5:Ver em braille",
  "5:página seguinte",
  "7:pág. 210",
  "8:veja p. 45",
];
if (resumo.join("|") !== esperado.join("|")) falha("menções", resumo);
if (achadas[0].tipo !== "número de página" || achadas[2].tipo !== "página anterior ou seguinte" || achadas[5].tipo !== "ver em braille") falha("tipos", achadas.map((item) => item.tipo));
if (!achadas[0].contexto.includes("mapa do Brasil")) falha("contexto", achadas[0]);
console.log("menções: ok");
