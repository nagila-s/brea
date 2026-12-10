import { existsSync, readFileSync } from "node:fs";
import { REGRAS, relatorioRevisao, revisar } from "./revisor.js";
import { ignorarNoLivro } from "./ortografia.js";

const opcoes = { codigo: "unificado", matematica: false, maiuscula: true, maiusculaPalavra: true, numero: true, interponto: true };

function falha(mensagem, dado) {
  throw new Error(`${mensagem}: ${JSON.stringify(dado, null, 1)}`);
}

// As regras apontadas no texto; cada caso diz quais têm de aparecer e quais não podem.
const regrasDe = (linhas, extras) => revisar(linhas, opcoes, extras).ocorrencias.map((item) => item.regra);
function confere(nome, linhas, esperadas, proibidas = [], extras = {}) {
  const achadas = regrasDe(["<T->", ...linhas], extras);
  for (const regra of esperadas) if (!achadas.includes(regra)) falha(`${nome}: faltou ${regra}`, achadas);
  for (const regra of proibidas) if (achadas.includes(regra)) falha(`${nome}: não devia apontar ${regra}`, achadas);
}

// Erros
// Endereço comprido demais para a linha: a formatação o separa com hífen (ERRO-23); quebrado à
// mão com ~, não. A marca de adaptação (<*** tabela>) é comentário, não erro.
confere("endereço cortado", ["Disponível em: https:`/`/tinyurl.com`/abcdefghijklmnopqrstuvwxyzabcdefgh. Acesso em: 4 abr."], ["ERRO-23"]);
confere("endereço quebrado à mão", ["Disponível em: https:`/`/tinyurl.com`/~", "  abcdefghijklmnopqrstuvwxyz. Acesso em: 4 abr."], [], ["ERRO-23"]);
confere("marca de tabela", ["<*** tabela>", "<F->", "!::::ÿ:::ÿ", "l a  _ b _", "h::::j:::j", "<F+>"], [], ["ERRO-01", "ERRO-18"]);

confere("comando com texto", ["<R+> Tipos de relâmpago", "Texto."], ["ERRO-01"]);
confere("comando digitado errado", ["<R++>", "Texto.", "<r_>", "Mais."], ["ERRO-01"]);
confere("comando bom", ["<R+>", " Legenda.", "<R->"], [], ["ERRO-01", "ERRO-18"]);
confere("<F-> aberto", ["<F->", "desenho"], ["ERRO-02"]);
confere("<F+> sozinho", ["<F+>", "texto"], ["ERRO-02"]);
confere("<F-> largo", ["<F->", "x".repeat(40), "<F+>"], ["ERRO-03"], ["ERRO-02"]);
confere("nota sem fecho", ["_`[Fotografia. Uma casa.", "", "Texto."], ["ERRO-04"]);
confere("nota dentro de nota", ["_`[Fotografia. Uma _`[Casa._`]"], ["ERRO-04"]);
confere("fecho sem nota", ["Texto._`]"], ["ERRO-04"]);
confere("nota certa", ["_`[Fotografia. Uma casa._`]"], [], ["ERRO-04", "ERRO-05", "AVISO-02"]);
confere("nota minúscula", ["_`[fotografia. Uma casa._`]"], ["ERRO-05"]);
confere("nota com espaço", ["_`[ Fotografia. Uma casa._`]"], ["ERRO-05"]);
confere("texto par", ["<t+68>", "Texto."], ["ERRO-07"]);
confere("texto ímpar", ["<t+69>", "Texto."], [], ["ERRO-07"]);
// ERRO-25: entrada do sumário que não cabe na linha braille (o número vai sozinho para baixo).
confere("sumário largo", [" O Brasil das rodovias :::::: 353", " O transporte fluvial ::::::: 356"], ["ERRO-25"]);
confere("sumário certo", [" O Brasil das rodovias ::::: 353", " O transporte fluvial ::::::: 356"], [], ["ERRO-25"]);
// ERRO-26: no braille, o sinal de maiúscula ocupa cela e empurra o lado direito do quadro.
confere("quadro torto", ["<F->", "!::::::::::::ÿ", "lAntepassado _", "h::::::::::::j", "<F+>"], ["ERRO-26"]);
confere("quadro certo", ["<F->", "!::::::::::::ÿ", "lAntepassado_", "h::::::::::::j", "<F+>"], [], ["ERRO-26"]);
// AVISO-30: o "–" do Word entre números vira travessão no braille.
confere("traço do Word na conta", ["calcular 654–120:"], ["AVISO-30"]);
confere("hífen na conta", ["calcular 654-120:", "brincando – floresta"], [], ["AVISO-30"]);
// AVISO-31: grifo torto; AVISO-32: palavra repetida.
confere("grifo com espaço antes do fecho", ["[*Untitled (Four Cats) *], de Saul"], ["AVISO-31"]);
confere("grifo certo", ["*Untitled (Four Cats)*, de Saul"], [], ["AVISO-31"]);
confere("palavra repetida", ["  Coloque dentro dentro da caixa."], ["AVISO-32"]);
confere("sem palavra repetida", ["  Coloque dentro da caixa, dentro."], [], ["AVISO-32"]);
// AVISO-33: código que a tinta converte por suposição (o mesmo da conferência da tinta).
confere("transcrição fonética", ["  married ¬í'mer'id¬í"], ["AVISO-33"]);
confere("grifo de várias palavras", ["  em algum *site de *penpals* ou rede."], ["AVISO-31"]);
confere("grifo no meio da palavra", ["  honest: *dis*honest e fear*ful*"], [], ["AVISO-31", "AVISO-33"]);
// Sem interponto não há verso: o texto pode começar em página par.
{
  const semInterponto = revisar(["<T->", "<t+68>", "Texto."], { ...opcoes, interponto: null }).ocorrencias.map((item) => item.regra);
  if (semInterponto.includes("ERRO-07")) falha("texto par sem interponto: não devia apontar ERRO-07", semInterponto);
}
confere("parte trocada", ["          Segunda Parte", "Texto.", "h:::: Fim da Segunda Parte"], ["ERRO-08"], [], { nomeArquivo: "Livro - parte 3.txt" });
confere("parte certa", ["          Terceira Parte", "Texto.", "h:::: Fim da Terceira Parte"], [], ["ERRO-08"], { nomeArquivo: "Livro - parte 3.txt" });
confere("título de outra parte", ["<t ara mat 6º ano>", "Texto."], ["AVISO-24"], [], { partes: { titulo: "ara mat 7º ano" } });
confere("título da parte", ["<t ara  mat 7º ano>", "Texto."], [], ["AVISO-24"], { partes: { titulo: "ara mat 7º ano" } });
confere("parte faltando", ["Texto."], ["AVISO-25"], [], { partes: { faltam: [3] } });
confere("fórmula", ["O gás CO2 e a água H2O."], ["ERRO-14"]);
confere("não é fórmula", ["A COP26 e o código EF06GE01."], [], ["ERRO-14"]);
confere("ordinal com letra", ["Ficou em 1o lugar."], ["ERRO-15"]);
confere("espaço antes da vírgula", ["Uma casa , e outra ."], ["ERRO-16"]);
confere("reticências e seta", ["Uma lista ... e :o fim."], [], ["ERRO-16"]);
confere("travessão colado", ["Abelardo I-- Dois meses."], ["ERRO-17"]);
confere("travessão certo", ["-- Atividades", "Fim -- e mais."], [], ["ERRO-17"]);
confere("meia-risca", ["Poríferos – 1. Digestão."], ["ERRO-17"]);
confere("texto que some", ["Texto.", "<Sorrisos> <Florzinha> disse ela"], ["ERRO-18"]);
confere("questão sem espaço", ["<R+>", " 4.Faça no caderno.", "<R->"], ["ERRO-19"]);
confere("R$ separado", ["Custa R$ 45,00."], ["ERRO-20"]);
confere("endereço", ["em: ~,https://www.site.com/a_b~, ok"], ["ERRO-21"]);
confere("chave sem sinal simples", ["N={0, 1, 2, 3,...}"], ["ERRO-22"]);
confere("chave certa e grau", ["N=`{0, 1, 2`} e 60} e {a"], [], ["ERRO-22"]);
confere("endereço certo", ["em: ~,https:`/`/www.site.com`/a{-b~, ok"], [], ["ERRO-21"]);

// Avisos
confere("tipo de imagem", ["_`[Fogorafia. Uma casa._`]"], ["AVISO-01"]);
confere("nota sem ponto", ["_`[Fotografia. Uma casa_`]"], ["AVISO-02"]);
confere("recuo de 4", ["<t+1>", "    Parágrafo."], ["AVISO-03"]);
confere("duas brancas", ["Um.", "", "", "Dois."], ["AVISO-04"]);
confere("questão fora do recuo", ["<t+1>", " 1. Responda."], ["AVISO-07"]);
confere("fração", ["Comeu 3/4 da pizza."], ["AVISO-09"]);
confere("milhar", ["São 1.500 pessoas e a Lei 9.610."], ["AVISO-10"]);
confere("lei", ["A Lei 9.610 de 1998."], [], ["AVISO-10"]);
confere("grau com espaço", ["Ferve a 100 °C e 20 %."], ["AVISO-11"]);
confere("caixa alta longa", ["OS PROBLEMAS ATUAIS DA FILOSOFIA."], ["AVISO-12"]);
confere("referência em caixa alta", ["Fonte: INSTITUTO BRASILEIRO DE GEOGRAFIA E ESTATÍSTICA."], [], ["AVISO-12"]);
confere("ordinal no grau", ["A 25ºC."], ["AVISO-14"]);
confere("branca antes da alternativa", ["<R+>", " 1. Qual?", "", " a) Um.", " b) Dois.", "<R->"], ["AVISO-17"]);
confere("nota colada", ["Foto de 2016._`[Fotografia. Casa._`]"], ["AVISO-19"]);
confere("página do original", ["Observe a imagem desta página."], ["AVISO-20"]);
confere("dois espaços", ["Uma casa  bonita."], ["AVISO-21"]);
confere("marcador", ["* Primeiro item"], ["AVISO-22"]);
confere("folha de rosto", ["          Produzido por Fundação", "          Dorina Nowill para Cegos", "          Primeira Parte"], ["AVISO-13"]);

// Página: hífen na última linha e uma letra só (vindo de quebras gravadas no texto)
{
  const linhas = ["<T->", "<F->", ...Array.from({ length: 27 }, (_, i) => `linha ${i}`), "palavra quebra-", "<F+>", "da."];
  const ocorrencias = revisar(linhas, opcoes).ocorrencias;
  if (!ocorrencias.some((item) => item.regra === "ERRO-09")) falha("hífen na última linha", ocorrencias.map((item) => item.regra));
}

// Sumário: página errada e trecho deslocado
{
  const linhas = ["<T->", "<t*1>", "<F->", "Primeiro capítulo :::::::: 3", "Segundo capítulo ::::::::: 9", "<F+>", "<P>", "<t+1>"];
  for (let pagina = 0; pagina < 6; pagina += 1) {
    if (pagina === 1) linhas.push("Primeiro capítulo", "Texto.");
    if (pagina === 4) linhas.push("Segundo capítulo", "Texto.");
    linhas.push("Texto da página.", "<P>");
  }
  const sumario = revisar(linhas, opcoes).ocorrencias.filter((item) => item.regra === "ERRO-06");
  if (!sumario.length) falha("sumário com página errada", sumario);
}

// Palavra partida por um espaço (ERRO-24), na linha e de uma linha para a outra.
confere("palavra partida", ["O go verno decidiu."], ["ERRO-24"]);
confere("palavra partida no fim da linha", ["que aparecem como pontos lumi ", "nosos, isso não representa"], ["ERRO-24"]);
{
  const [achada] = revisar(["<T->", "Ela tam bém busca a paz."], opcoes).ocorrencias.filter((item) => item.regra === "ERRO-24");
  if (!achada || achada.sugestao !== "Junte: também." || achada.linha !== 1 || achada.de !== 4) falha("palavra partida: sugestão e posição", achada);
}
// Duas palavras de verdade, nomes, siglas, "et al", inglês: nada.
confere("palavras separadas de propósito", ["Por que não? Ela cuida da casa de mais.", "Ele traduz em números e aplicam os conceitos."], [], ["ERRO-24"]);
confere("nome, sigla e et al", ["SILVA et al. Robert A. Smith e o PET em uso."], [], ["ERRO-24"]);
confere("linha que começa com espaço", ["pontos lumi", "  nosos"], [], ["ERRO-24"]);
confere("separação de sílabas de propósito", ["Nes te meu po e ma no vo so ne to"], [], ["ERRO-24"]);
confere("dentro de <F->", ["<F->", "O go verno", "<F+>"], [], ["ERRO-24"]);
confere("endereço", ["~,https:`/`/www.site.com`/go verno~,"], [], ["ERRO-24"]);
confere("inglês", ["I wake up at 7 every day and you have a video game."], [], ["ERRO-24"]);

// Palavra fora do dicionário (AVISO-29), com sugestões.
confere("palavra errada", ["O aluno estava curzando a rua."], ["AVISO-29"]);
{
  const [achada] = revisar(["<T->", "Particulamente, ela foi."], opcoes).ocorrencias.filter((item) => item.regra === "AVISO-29");
  if (!achada || achada.palavra !== "Particulamente" || achada.sugestoes[0] !== "Particularmente" || achada.de !== 0) falha("fora do dicionário: sugestão", achada);
  const acento = revisar(["<T->", "Voce nao viu o imã."], opcoes).ocorrencias.filter((item) => item.regra === "AVISO-29");
  if (acento.map((item) => item.sugestoes[0]).join(" ") !== "Você não ímã") falha("fora do dicionário: acento", acento);
}
confere("palavras certas", ["Ela leu o e-mail on-line e lê-se: a ONU e o Brasil cresceram."], [], ["AVISO-29"]);
confere("nomes, grifo e referência", ["Ontem Cesar Brumini viu o *rebranding*.", "  BRUMINI, C. Livro. Edusp, 2020. Disponível em: aqui."], [], ["AVISO-29"]);
confere("sílaba no fim da linha", ["O desenvol-", "vimento da cidade."], [], ["AVISO-29"]);
confere("código e matemática", ["Br¬ockelmann e x=-1 para xo-1, 10km."], [], ["AVISO-29"]);
confere("ignorada no livro", ["<*** ortografia: curzando ***>", "O aluno estava curzando a rua."], [], ["AVISO-29"]);
confere("meu dicionário", ["O aluno estava curzando a rua."], [], ["AVISO-29"], { ortografia: { pessoal: new Set(["curzando"]) } });
confere("verificador desligado", ["O aluno estava curzando a rua."], [], ["AVISO-29"], { ortografia: false });
{
  const linhas = ignorarNoLivro(["<*** Livro ***>", "<T->", "Texto."], "Brumini");
  if (linhas.join("|") !== "<*** Livro ***>|<*** ortografia: Brumini ***>|<T->|Texto.") falha("ignorar no livro: linha nova", linhas);
  const mais = ignorarNoLivro(ignorarNoLivro(linhas, "Celloto"), "brumini");
  if (mais[1] !== "<*** ortografia: Brumini Celloto ***>") falha("ignorar no livro: acrescenta", mais);
}

// Catálogo e relatório
for (const id of Object.keys(REGRAS)) if (!REGRAS[id].titulo || !REGRAS[id].gravidade) falha("regra sem título", id);
const resultado = revisar(["<T->", "Uma casa , e outra."], opcoes, { nomeArquivo: "teste.txt" });
const relatorio = relatorioRevisao(resultado, "teste.txt");
if (!relatorio.includes("Linha 2") || !relatorio.includes("Espaço antes da pontuação")) falha("relatório", relatorio);

// O livro de exemplo: roda sem erro e aponta alguma coisa
const livro = new URL("../PNLD14 Aprender Sem Barreiras LING S1 - Parte 1.txt", import.meta.url);
if (existsSync(livro)) {
  const cp1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ";
  const linhas = [...readFileSync(livro)]
    .map((byte) => (byte >= 0x80 && byte <= 0x9f ? cp1252[byte - 0x80] : String.fromCharCode(byte)))
    .join("").replace(/\r/g, "").split("\n");
  const r = revisar(linhas, opcoes, { nomeArquivo: "PNLD14 - Parte 1.txt" });
  console.log(`livro: ${r.resumo.erros} erro(s), ${r.resumo.avisos} aviso(s)`);
}

console.log("ok");
