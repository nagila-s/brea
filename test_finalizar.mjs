// Finalizar e Remover quebras (PLANO-EDITOR, etapa 8).
import { existsSync, readFileSync } from "node:fs";
import { formatar } from "./pagina.js?edicao=32";
import { finalizarTexto, mesmoBraille, paginasAntesDasQuebras, paginasEsvaziadas, removerQuebras } from "./finalizar.js";
import { montarFaixas } from "./faixas.js";
import { forcarQuebras } from "./quebras.js";

const base = { codigo: "unificado", matematica: false, maiuscula: true, maiusculaPalavra: true, numero: true };

function falha(mensagem, dado) {
  throw new Error(`${mensagem}: ${JSON.stringify(dado)}`);
}

function automaticas(linhas, opcoes) {
  return formatar(linhas, opcoes, false).estrutura.filter((pagina) => pagina.motivo === "automatica").length;
}

// Como no app: antes de finalizar, as quebras forçadas (letra sozinha, hífen na última linha)
// são gravadas; o Finalizar não grava <P> no meio de uma palavra separada.
function conferir(original, opcoes, nome) {
  const linhas = forcarQuebras(original, opcoes).linhas;
  const antes = automaticas(linhas, opcoes);
  const { linhas: finalizado, quebras, mantidas } = finalizarTexto(linhas, opcoes);
  if (quebras + mantidas.length !== antes) falha(`${nome}: quebras gravadas`, { quebras, mantidas, antes });
  const igual = mesmoBraille(linhas, finalizado, opcoes);
  if (!igual.igual) falha(`${nome}: braille mudou ao finalizar`, igual);
  // Só ficam automáticas as quebras que partiriam uma linha mudando o braille.
  if (automaticas(finalizado, opcoes) !== mantidas.length) falha(`${nome}: quebras automáticas que sobraram`, { sobraram: automaticas(finalizado, opcoes), mantidas });
  // Finalizar de novo não muda nada.
  const outra = finalizarTexto(finalizado, opcoes);
  if (outra.quebras || outra.linhas.join("\n") !== finalizado.join("\n")) falha(`${nome}: finalizar duas vezes`, outra.quebras);
  // Remover as quebras de um texto que não tinha <P> devolve o braille original.
  const semP = linhas.some((linha) => linha.trim().toUpperCase() === "<P>");
  const removido = removerQuebras(finalizado);
  if (!semP) {
    if (removido.quebras !== quebras) falha(`${nome}: quebras removidas`, { removidas: removido.quebras, quebras });
    const volta = mesmoBraille(linhas, removido.linhas, opcoes);
    if (!volta.igual) falha(`${nome}: remover não devolveu o braille`, volta);
  }
  return { quebras, mantidas, finalizado, removido };
}

// Página pequena, parágrafo atravessando páginas, recuo e linha que começa com "<".
{
  const linhas = [
    "<T->",
    "  Um parágrafo bem comprido que atravessa a página e continua do outro lado com mais palavras.",
    "continua aqui na linha de baixo do texto.",
    "<R+>",
    " Dentro do recuo há outro trecho longo que também precisa passar para a página seguinte sem perder o recuo.",
    "segue o recuo",
    "<R->",
    "  Fim.",
  ];
  const op = { ...base, colunasPadrao: 20, linhasPadrao: 4 };
  const { finalizado } = conferir(linhas, op, "pequeno");
  // No recuo, a continuação depois do <P> começa com dois espaços.
  const partida = finalizado.findIndex((linha) => linha.includes("seguinte sem perder"));
  if (finalizado[partida - 1] !== "<P>" || !finalizado[partida].startsWith("  pá")) falha("continuação no recuo", finalizado);
  // Fora do recuo, a continuação fica na coluna 1.
  const fora = finalizado.findIndex((linha) => linha.startsWith("lado com"));
  if (finalizado[fora - 1] !== "<P>") falha("continuação fora do recuo", finalizado);
}

// Palavra separada na última linha da página: a paginação corta como o BF; a quebra forçada
// gravada no texto (quebras.js) leva a palavra inteira para a página seguinte.
{
  const linhas = ["<T->", "aaaa bbbb cccc dddd eeeeeee fff computador gggg"];
  const separada = (item) => Boolean(item.celas[item.celas.length - 1]?.cortada);
  // Com 3 linhas por página, a segunda linha separa "computador".
  const solta = formatar(linhas, { ...base, colunasPadrao: 20, linhasPadrao: 3 }, false).estrutura[0].corpo;
  if (!separada(solta[1])) falha("o exemplo deveria separar a palavra no meio da página", null);
  // Com 2 linhas por página, a segunda é a última: o BF separa ali mesmo.
  const op = { ...base, colunasPadrao: 20, linhasPadrao: 2 };
  const paginas = formatar(linhas, op, false).estrutura;
  if (!separada(paginas[0].corpo[paginas[0].corpo.length - 1])) falha("a paginação deveria cortar como o BF", null);
  // Com a quebra forçada, a palavra vai inteira para a página seguinte.
  const corrigido = forcarQuebras(linhas, op).linhas;
  const depois = formatar(corrigido, op, false).estrutura;
  if (separada(depois[0].corpo[depois[0].corpo.length - 1])) falha("palavra separada na última linha", corrigido);
  conferir(linhas, op, "palavra inteira");
}

// Linha que começaria com "<" depois do corte ganha o escape.
{
  const linhas = ["<T->", "aaaa bbbb cccc dddd <eeee> ffff gggg hhhh"];
  conferir(linhas, { ...base, colunasPadrao: 20, linhasPadrao: 1 }, "escape");
}

// Remover: só as linhas <P>, com ou sem espaços e em minúscula.
{
  const { linhas, quebras } = removerQuebras(["a", "<P>", "b", "<p>  ", " <P>", "<PP>"]);
  if (quebras !== 2 || linhas.join("|") !== "a|b| <P>|<PP>") falha("remover", linhas);
}

// Quebra manual no recuo: linha com dois espaços, só dentro de <R+>.
{
  const linhas = ["<T->", "<R+>", " Abre o recuo.", "  continua partido", "  Parágrafo novo", "<R->", "  fora do recuo"];
  const op = { ...base, colunasPadrao: 34, linhasPadrao: 25 };
  const faixas = montarFaixas(linhas, formatar(linhas, op, false), op);
  const marcadas = faixas.filter((faixa) => faixa.quebraRecuo).map((faixa) => faixa.tinta.trim());
  if (marcadas.join("|") !== "continua partido|Parágrafo novo") falha("quebra manual no recuo", marcadas);
}

const livro = new URL("../PNLD14 Aprender Sem Barreiras LING S1 - Parte 1.txt", import.meta.url);
if (existsSync(livro)) {
  const bruto = readFileSync(livro);
  const texto = new TextDecoder(bruto.includes(0) ? "utf-16le" : "windows-1252").decode(bruto).replace(/\r/g, "");
  const linhas = texto.split("\n");
  // O livro como veio (já tem <P>) e sem nenhum <P> (toda a paginação automática).
  const semQuebras = removerQuebras(linhas).linhas;
  for (const [nome, texto2] of [["livro", linhas], ["livro sem <P>", semQuebras]]) {
    for (const [colunas, altura] of [[34, 28], [28, 25], [40, 30]]) {
      const op = { ...base, maiuscula: false, maiusculaPalavra: false, colunasPadrao: colunas, linhasPadrao: altura };
      const { quebras, mantidas } = conferir(texto2, op, `${nome} ${colunas}x${altura}`);
      console.log(`${nome} ${colunas}x${altura}: ${quebras} quebras gravadas, ${mantidas.length} mantidas ${JSON.stringify(mantidas)}`);
    }
  }
}

console.log("ok");

// Aviso de redistribuir: apagar quase toda a página antes de um <P> (ou fazer o texto passar
// para uma página nova antes dele) deixa a página curta; o que já era curto não conta.
{
  const op = { ...base, colunasPadrao: 20, linhasPadrao: 6 };
  const quebras = (texto) => paginasAntesDasQuebras(formatar(texto.split("\n"), op, false, { semVista: true }).estrutura);
  const cheia = ["um", "dois", "tres", "quatro", "cinco"].map((p) => `  ${p}`).join("\n");
  const original = `<T->\n${cheia}\n<P>\n  capitulo\n<P>\n${cheia}`;
  const antes = quebras(original);
  if (antes.length !== 2 || antes[0].usadas !== 5 || antes[0].cabem !== 6) falha("medida das páginas", antes);
  // A página do capítulo (1 de 6 linhas) já era curta: não avisa.
  if (paginasEsvaziadas(antes, antes).size) falha("página curta de antes", [...paginasEsvaziadas(antes, antes)]);
  // Apagou quatro linhas da primeira página: ela ficou com uma.
  const apagado = original.replace("  dois\n  tres\n  quatro\n", "");
  const depois = quebras(apagado);
  const curtas = paginasEsvaziadas(antes, depois);
  if (curtas.size !== 1 || !curtas.has(0)) falha("página esvaziada", [...curtas]);
  // Continua marcada enquanto curta; sai quando volta a encher.
  if (!paginasEsvaziadas(depois, depois, curtas).has(0)) falha("aviso some sozinho", null);
  if (paginasEsvaziadas(depois, antes, curtas).size) falha("aviso não sai ao encher", null);
  // Texto a mais: a página passa do fim e sobram linhas numa página nova antes do <P>.
  const crescido = original.replace("  cinco", "  cinco\n  seis\n  sete");
  if (!paginasEsvaziadas(antes, quebras(crescido)).has(0)) falha("página nova curta antes do <P>", quebras(crescido));
  // Mudou o número de <P>: recomeça sem aviso.
  if (paginasEsvaziadas(antes, quebras(apagado.replace("<P>\n", ""))).size) falha("número de <P> mudou", null);
}
console.log("ok");
