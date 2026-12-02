import { formatar, quebrasRuins } from "./pagina.js";
import { forcarQuebras, quebrasGravadas, tirarQuebra } from "./quebras.js";

function falha(mensagem, dado) {
  throw new Error(`${mensagem}: ${JSON.stringify(dado, null, 1)}`);
}

const base = { codigo: "unificado", matematica: false, maiuscula: true, maiusculaPalavra: false, numero: true };
const tinta = (linhas, op) => formatar(linhas, op, true).linhas.filter((linha) => linha.tipo === "tinta" && !linha.cabecalho).map((linha) => linha.texto);
const ruins = (linhas, op) => quebrasRuins(formatar(linhas, op, false, { semVista: true }).estrutura);

// A paginação corta como o BF, inclusive deixando uma letra sozinha ("Imagem" → ".i-/magem").
{
  const op = { ...base, colunasPadrao: 16, linhasPadrao: 20 };
  const texto = ["  Observe a Imagem de agora"];
  if (!tinta(texto, op).some((linha) => linha.endsWith(".i-"))) falha("o corte do BF mudou", tinta(texto, op));
  if (ruins(texto, op)[0]?.regra !== "A9") falha("letra sozinha não apontada", ruins(texto, op));

  // A correção é uma quebra gravada: a palavra desce com um espaço no começo da linha, e uma
  // linha de marcação (que o BF ignora) fica antes dela.
  const { linhas, inseridas, pendentes } = forcarQuebras(texto, op);
  const esperado = ["  Observe a", "<*** quebra forçada: letra sozinha ***>", " Imagem de agora"];
  if (linhas.join("|") !== esperado.join("|")) falha("quebra forçada", linhas);
  if (inseridas.length !== 1 || inseridas[0].linha !== 1 || inseridas[0].regra !== "A9" || pendentes.length) falha("lista das quebras", { inseridas, pendentes });
  if (ruins(linhas, op).length) falha("sobrou corte ruim", ruins(linhas, op));
  const depois = tinta(linhas, op);
  if (depois[0].trim() !== ".observe a" || !depois[1].startsWith(".imagem")) falha("tinta depois da quebra", depois);
  // Corrigir de novo não muda nada.
  if (forcarQuebras(linhas, op).linhas.join("|") !== linhas.join("|")) falha("a correção não é estável", linhas);

  // A revisão lê as quebras gravadas; tirar a quebra volta ao texto de antes (o corte ruim volta).
  const gravadas = quebrasGravadas(linhas);
  if (gravadas.length !== 1 || gravadas[0].motivo !== "letra sozinha" || gravadas[0].palavra !== "Imagem") falha("quebras gravadas", gravadas);
  const sem = tirarQuebra(linhas, 1);
  if (sem.join("|") !== "  Observe a|Imagem de agora") falha("tirar a quebra", sem);
}

// Parêntese antes da letra: "(a-/zul)".
{
  const op = { ...base, colunasPadrao: 18, linhasPadrao: 20 };
  const { linhas } = forcarQuebras(["  Veja a cor (azul) e depois"], op);
  if (linhas.join("|") !== "  Veja a cor|<*** quebra forçada: letra sozinha ***>| (azul) e depois") falha("parêntese", linhas);
}

// Dentro do recuo, a linha de baixo começa com dois espaços (quebra manual do recuo), para não
// abrir um item novo.
{
  const op = { ...base, colunasPadrao: 20, linhasPadrao: 20 };
  const { linhas } = forcarQuebras(["<R+>", " Observe agora a Imagem de agora e a Unidade", "<R->"], op);
  if (linhas.slice(1, 4).join("|") !== " Observe agora a|<*** quebra forçada: letra sozinha ***>|  Imagem de agora e a Unidade") falha("recuo", linhas);
  const linhasTinta = tinta(linhas, op);
  if (!linhasTinta[1].startsWith("  .imagem")) falha("recuo: a linha de baixo continua o item", linhasTinta);
  if (ruins(linhas, op).length) falha("recuo: sobrou corte ruim", ruins(linhas, op));
}

// Hífen na última linha da página (A8): a palavra vai inteira para a página seguinte.
{
  const op = { ...base, maiuscula: false, colunasPadrao: 22, linhasPadrao: 4 };
  const texto = ["  menino amigo antes porta menino ovelha amigo porta antes menino amigo antes porta porta porta amigo"];
  const antes = formatar(texto, op, false, { semVista: true }).estrutura;
  if (ruins(texto, op)[0]?.regra !== "A8") falha("hífen na última linha não apontado", ruins(texto, op));
  const { linhas, inseridas } = forcarQuebras(texto, op);
  if (!inseridas.length || inseridas[0].regra !== "A8" || linhas[1] !== "<*** quebra forçada: fim de página ***>") falha("A8", { linhas, inseridas });
  const depois = formatar(linhas, op, false, { semVista: true }).estrutura;
  const fim = depois[0].corpo.at(-1).celas.at(-1);
  if (fim.cortada) falha("a página ainda termina com hífen", tinta(linhas, op));
  if (depois.length < antes.length) falha("páginas", { antes: antes.length, depois: depois.length });
  if (ruins(linhas, op).length) falha("A8: sobrou corte ruim", ruins(linhas, op));
}

// Trecho sem auto-ajuste (<F->) não tem corte automático: nada a fazer.
{
  const op = { ...base, colunasPadrao: 16, linhasPadrao: 20 };
  const { linhas, inseridas } = forcarQuebras(["<F->", "Observe a Imagem", "<F+>"], op);
  if (inseridas.length || linhas.length !== 3) falha("F-", linhas);
}

console.log("quebras: ok");
