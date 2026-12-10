import { existsSync, readFileSync } from "node:fs";
import { formatar } from "./pagina.js";
import { montarFaixas } from "./faixas.js";
import { ESTILO, montarTinta, parearGrifos, relatorioTinta } from "./tinta.js?edicao=1";
import { conferirDocx, gerarDocx, lerDocx } from "./docx.js?edicao=1";
import { forcarQuebras } from "./quebras.js";

const opcoes = {
  codigo: "unificado",
  matematica: false,
  maiuscula: true,
  maiusculaPalavra: true,
  numero: true,
};

function falha(mensagem, dado) {
  throw new Error(`${mensagem}: ${JSON.stringify(dado, null, 1)}`);
}

function igual(obtido, esperado, nome) {
  if (obtido !== esperado) falha(nome, { obtido, esperado });
}

const linhasDe = (tinta) => tinta.paginas.flatMap((pagina) => pagina.linhas);
const textoDe = (tinta) => linhasDe(tinta).filter((linha) => linha.tipo === "texto").map((linha) => linha.texto).join("\n");
const grifado = (tinta) => linhasDe(tinta).flatMap((linha) => linha.partes)
  .filter((parte) => parte.estilo & ESTILO.grifo).map((parte) => parte.texto).join("|");

// Sem nenhum título, para o teste olhar só o texto.
const semTitulo = (linhas) => ["<T->", ...linhas];

// 1. Os símbolos que a retradução antiga trocava saem como foram digitados.
{
  const tinta = montarTinta(semTitulo(["Você está bem? Sim! Ele disse: 'olá'. 3 + 4 = 7 e 3 x 4."]), opcoes);
  const texto = textoDe(tinta).replaceAll("\n", " ");
  for (const pedaco of ["bem?", "Sim!", "'olá'.", "3 + 4 = 7", "3 x 4."]) {
    if (!texto.includes(pedaco)) falha("símbolo trocado na tinta", { pedaco, texto });
  }
}

// 2. Códigos do texto viram o símbolo de tinta.
{
  const casos = [
    ["`(C`) Editora", "© Editora"],
    ["Marca `(R`)", "Marca ®"],
    ["https:`/`/site.com`/a", "https://site.com/a"],
    ["siga :o fim", "siga → fim"],
    ["volta õ: e õ:o", "volta ← e ↔"],
    ["marque _y aqui", "marque □ aqui"],
    ["_y9: figura", "_y9: figura"],
    ["item õo e <>", "item • e •"],
    ["El ni~no ~Nandu", "El niño Ñandu"],
    ["D¬urkop", "Dürkop"],
    ["tinyurl.com`/2p#hbcfgk", "tinyurl.com/2p82367k"],
    ["_`[{o símbolo_`]", "[O símbolo]"],
    ["Outros: .....", "Outros: _____"],
    ["x =... ok", "x =___ ok"],
    ["conta 3\"4", "conta 3×4"],
    ["delimitado ~,www~,", "delimitado <www>"],
    ["Curitiba -- PR e ---", "Curitiba — PR e ---"],
  ];
  for (const [fonte, esperado] of casos) {
    igual(textoDe(montarTinta(semTitulo([fonte]), opcoes)), esperado, `código: ${fonte}`);
  }
  const tinta = montarTinta(semTitulo(["área 3â2 e H í2 O"]), opcoes);
  const partes = linhasDe(tinta)[0].partes;
  const sobre = partes.find((parte) => parte.estilo & ESTILO.sobrescrito);
  const sub = partes.find((parte) => parte.estilo & ESTILO.subscrito);
  if (sobre?.texto !== "2" || sub?.texto !== "2") falha("expoente e índice", partes);
  igual(textoDe(tinta), "área 32 e H 2 O", "expoente sem o â");
}

// 3. Grifo: *texto* fica grifado e sem asteriscos; asteriscos de verdade ficam.
{
  const tinta = montarTinta(semTitulo(["O termo *cultura* e o *fake", "news* aqui."]), opcoes);
  igual(textoDe(tinta).replaceAll("\n", " "), "O termo cultura e o fake news aqui.", "grifo tira os asteriscos");
  if (!grifado(tinta).includes("cultura") || !grifado(tinta).includes("fake") || !grifado(tinta).includes("news")) {
    falha("grifo que atravessa a linha", grifado(tinta));
  }
  const nota = montarTinta(semTitulo(["Doubek `(**`) e (*glossário*)."]), opcoes);
  igual(textoDe(nota), "Doubek (**) e (glossário).", "nota (**) e grifo entre parênteses");
  const solto = montarTinta(semTitulo([" o* é  asterisco", "", "linha seguinte"]), opcoes);
  igual(textoDe(solto).split("\n")[0].trim(), "o* é  asterisco", "asterisco solto fica");
  if (grifado(solto)) falha("asterisco solto não pode grifar o resto", grifado(solto));
  if (!solto.avisos.some((aviso) => aviso.tipo === "grifo")) falha("asterisco solto deveria ir para o relatório", solto.avisos);
  const desenho = montarTinta(semTitulo(["<F->", "  * * *", " *   *", "<F+>"]), opcoes);
  // No <F->, o asterisco é desenho, não grifo: fica como está.
  igual(textoDe(desenho), "  * * *\n *   *", "no desenho o asterisco é desenho");
  if (desenho.avisos.some((aviso) => aviso.tipo === "grifo")) falha("asterisco do desenho não é grifo", desenho.avisos);
}

// 4. A tinta é a do braille: mesma quantidade de linhas, mesmas páginas, mesmo recuo e hífen.
{
  const linhas = [];
  for (let i = 0; i < 40; i += 1) {
    linhas.push(`Parágrafo ${i} com bastante texto para obrigar quebras de linha e separação de sílabas.`);
  }
  linhas.splice(10, 0, "<P>");
  const formato = formatar(linhas, opcoes, false);
  const faixas = montarFaixas(linhas, formato, opcoes);
  const tinta = montarTinta(linhas, opcoes);
  const visiveis = faixas.filter((faixa) => ["texto", "branco", "cabecalho"].includes(faixa.tipo));
  const todas = linhasDe(tinta);
  igual(todas.length, visiveis.length, "uma linha de tinta por linha braille");
  igual(tinta.paginas.length, formato.paginas, "mesmas páginas");
  visiveis.forEach((faixa, indice) => {
    if (faixa.tipo === "texto") igual(todas[indice].texto, faixa.tinta, `linha ${indice}`);
  });
  if (!todas.some((linha) => linha.texto.endsWith("-"))) falha("deveria haver sílaba separada", todas.map((l) => l.texto));
}

// 5. Linha larga demais é apertada para o Word não quebrá-la.
{
  const tinta = montarTinta(semTitulo(["<F->", "mwmwmwmw mwmwmwmw mwmwmwmw mwmwmw", "<F+>"]), opcoes);
  const linha = linhasDe(tinta).find((item) => item.texto.startsWith("mwmw"));
  if (!linha.condensar && linha.tamanho >= tinta.formato.tamanho) falha("linha larga não foi ajustada", linha);
  const normal = montarTinta(semTitulo(["texto curto"]), opcoes);
  if (linhasDe(normal)[0].condensar) falha("linha curta não deveria ser apertada", linhasDe(normal)[0]);
}

// 6. O .docx: o arquivo lido de volta bate com a tinta; uma diferença é apanhada.
{
  const linhas = ["Título", "", "O termo *cultura* com :o seta & <coisa>.", "<P>", "Outra página."];
  const tinta = montarTinta(linhas, opcoes);
  const bytes = gerarDocx(tinta);
  const conferencia = conferirDocx(bytes, tinta);
  if (!conferencia.ok) falha("conferência do docx", conferencia);
  const paginas = lerDocx(bytes);
  igual(paginas.length, 2, "duas páginas no docx");
  if (!paginas.flat().join(" ").includes("cultura com → seta & <coisa>.")) falha("texto escapado no docx", paginas);
  tinta.paginas[1].linhas.push({ tipo: "texto", partes: [], texto: "a mais" });
  if (conferirDocx(bytes, tinta).ok) falha("a conferência deveria apanhar uma linha a mais", null);
  const documento = new TextDecoder().decode(bytes);
  for (const trecho of ['w:lineRule="exact"', '<w:widowControl w:val="0"/>', "<w:pageBreakBefore/>", "<w:i/>", "Verdana"]) {
    if (!documento.includes(trecho)) falha("docx sem", trecho);
  }
}

// 6b. Diagramação na tinta: centralizado, separador, sumário, grifo no <F->, códigos.
{
  const linhas = ["<T->", "          Centro", "::::::::::::::::::::::::::::::::::", "<F->", "Capítulo *um* ::::::: 12", "  * * *", "<F+>",
    "Ni?ede e 2×3.", " é,  vírgula", " _`[ _`]  abre e fecha nota de", "  transcrição"];
  const tinta = montarTinta(linhas, opcoes);
  const todas = linhasDe(tinta);
  const achar = (texto) => todas.find((linha) => linha.texto === texto) || falha("linha não encontrada", { texto, todas: todas.map((linha) => linha.texto) });
  igual(achar("Centro").alinhar, "centro", "linha centralizada vira parágrafo centralizado");
  igual(achar("—".repeat(17)).alinhar, null, "separador de ponta a ponta");
  const sumario = achar("Capítulo um12");
  if (!sumario.partes.some((parte) => parte.tab === "pontilhado")) falha("sumário sem pontilhado", sumario.partes);
  if (!grifado(tinta).includes("um")) falha("grifo no <F->", grifado(tinta));
  achar("  * * *");
  achar("Niède e 2×3.");
  achar(",  vírgula");
  achar("(456 12356)  abre e fecha nota de");
  achar("  (456 23456)  transcrição");
  if (tinta.avisos.some((aviso) => aviso.tipo === "codigo" || aviso.tipo === "grifo")) falha("avisos que não deviam sair", tinta.avisos);
  const bytes = gerarDocx(tinta);
  const conferencia = conferirDocx(bytes, tinta);
  if (!conferencia.ok) falha("conferência do docx diagramado", conferencia);
  const documento = new TextDecoder().decode(bytes);
  for (const trecho of ['<w:jc w:val="center"/>', 'w:leader="dot"']) if (!documento.includes(trecho)) falha("docx sem", trecho);
}

// 6c. Parte 2 do livro: aspas simples, marcador, grifo que atravessa a página, endereço.
{
  const linhas = ["<T->", 'com ý"eý" e o ý"ver a cidadeý"? Alexý”. A', "õo Para escrever", "• Canetinha",
    "<R+>", "apresentação de *O segredo da", "arca de", "<R->", "<P>", "<R+>", "  Trancoso*, em Salvador", "<R->",
    "", "em: http:`/`/www.fu~narte.gov.br e Pe~na", "          :wr:wr:wr:"];
  const tinta = montarTinta(linhas, opcoes);
  const texto = textoDe(tinta).replaceAll("\n", " ");
  for (const esperado of ["com ‘e’ e o ‘ver a cidade’? Alex’. A", "• Para escrever", "• Canetinha", "http://www.funarte.gov.br e Peña"]) {
    if (!texto.includes(esperado)) falha("parte 2", { esperado, texto });
  }
  if (!linhasDe(tinta).some((linha) => linha.texto === "—•—•—•—" && linha.alinhar === "centro")) falha("enfeite :wr:", texto);
  if (!grifado(tinta).includes("O segredo da") || !grifado(tinta).includes("Trancoso")) falha("grifo atravessando a página", grifado(tinta));
  if (texto.includes("*")) falha("asterisco do grifo sobrou", texto);
}

// 6d. Grifo duplo ($*…$* e *$*…$**): as marcas somem, o par diz que é duplo e a tinta sai só em
// itálico (decisão da equipe); o grifo simples continua negrito + itálico.
{
  const italico = (tinta) => linhasDe(tinta).flatMap((linha) => linha.partes)
    .filter((parte) => parte.estilo & ESTILO.italico).map((parte) => parte.texto).join("|");
  const tinta = montarTinta(["<T->", "um $*teste$* e *outro* aqui"], opcoes);
  igual(textoDe(tinta), "um teste e outro aqui", "grifo duplo sem o $");
  igual(grifado(tinta), "outro", "grifo simples");
  igual(italico(tinta), "teste", "grifo duplo só em itálico");
  const { pares } = parearGrifos(["um $*teste$* e *outro*"]);
  igual(pares.map((par) => `${par.duplo ? "$*" : "*"}${par.abre.de}-${par.fecha.ate}`).join(), "$*3-12,*15-22", "pares de grifo");
  const livro = montarTinta(["<T->", " *$*Design$**: Fernanda Costa"], opcoes);
  igual(textoDe(livro).trim(), "Design: Fernanda Costa", "*$*…$** sem as marcas");
  igual(italico(livro), "Design", "*$*…$** em itálico");
  if (livro.avisos.some((aviso) => aviso.tipo === "grifo")) falha("*$*…$** não devia dar aviso", livro.avisos);
  const documento = new TextDecoder().decode(gerarDocx(livro));
  if (!/<w:i\/><w:iCs\/><\/w:rPr><w:t[^>]*>Design/.test(documento)) falha("docx: Design só em itálico", documento.slice(documento.indexOf("Design") - 200, documento.indexOf("Design") + 10));
}

// 6e. "?*" (parênteses auxiliares vazios) não abre grifo.
{
  const { pares, avisos } = parearGrifos(["Edito?*ra Moderna e *grifo* aqui"]);
  igual(pares.length, 1, "?* não é grifo");
  igual(avisos.length, 0, "?* sem aviso");
}

// 6f. Códigos medidos no acervo revisado (pares .txt × tinta de D:\teste braúna).
{
  const casos = [
    // Endereço entre < >, com o "~" de translineação e o restituidor sumindo.
    ["em: ~,http:`/`/www.a.br`/b~, ok", "em: <http://www.a.br/b> ok"],
    ["das-#ifeig.$html. Acesso", "das-96597.html. Acesso"],
    ["pessoa{-com{-deficiencia", "pessoa_com_deficiencia"],
    ["fórmula H~,S", "fórmula H—S"],
    // Parênteses auxiliares (a página "Dicas" dos livros) e ângulo.
    ['A=?b"a*ÿ2', "A=<b×a>/2"],
    ['5"x=15 e x"32 e `(a"d`)"c e b"`(a"d`)', "5×x=15 e x×32 e (a×d)×c e b×(a×d)"],
    ['frase "O sertão" e "a" e 3"4', 'frase "O sertão" e "a" e 3×4'],
    ['2"2x"3 e 47"62,3 cm e x^=3', "2×2x×3 e 47×62,3 cm e x≅3"],
    ["o lado ^c?{a{b* mede", "o lado ^c<AB> mede"],
    ["ângulos ¬:?A B C* e", "ângulos ∠<A B C> e"],
    ["com b¬=0 e 3¬<2", "com b≠0 e 3≮2"],
    // Radical, minuto, segundo e ponto transformado.
    ["a. à@+9 e à3@8 e à#c@8", "a. √+9 e ³√8 e ³√8"],
    ['àû5 e à5û4"à5û8 e 5"10â6', "√5 e ⁵√4×⁵√8 e 5×106"],
    ["40} 21ü 16üü N", "40° 21′ 16″ N"],
    ["polígono AüBüCü e Müller", "polígono A′B′C′ e Müller"],
    // Lacuna de cinco traços, o sexto ponto é o ponto final; número misto; multiplicação.
    ["than ...... b. ..... walk", "than _____. b. _____ walk"],
    ["número misto 2`3/4 e -3`1/4", "número misto 2 3/4 e -3 1/4"],
    ["1050=2`*3`*5 e `(7`*2)", "1050=2×3×5 e (7×2)"],
    ['{"  versus', "x  versus"],
  ];
  for (const [fonte, esperado] of casos) {
    igual(textoDe(montarTinta(semTitulo([fonte]), opcoes)).replaceAll("\n", " "), esperado, `acervo: ${fonte}`);
  }
  // "?*" depois da interrogação fecha o grifo (título de obra); no meio da palavra, não.
  const titulo = montarTinta(semTitulo(["SAGAN, D. *O que é vida?* Rio de Janeiro"]), opcoes);
  igual(textoDe(titulo).replaceAll("\n", " "), "SAGAN, D. O que é vida? Rio de Janeiro", "grifo fechado depois de ?");
  igual(grifado(titulo), "O que é vida?", "grifo com interrogação");
  const auxiliar = parearGrifos(['A=?b"a*ÿ2 e *grifo*']);
  igual(auxiliar.pares.length, 1, "o * dos parênteses auxiliares não é grifo");
  igual(auxiliar.avisos.length, 0, "parênteses auxiliares sem aviso");
  const vezes = parearGrifos(["2`*3 e *grifo*"]);
  igual(vezes.pares.length + vezes.avisos.length, 1, "`* não é grifo");
}

// 6f2. "wr" usado pela forma (⠺⠗, uma cruz) vira ✚ e vai para a conferência. Moldura, enfeite,
// palavra e desenho no <F-> ficam como estão (ACMat7, parte 1).
{
  const tinta = montarTinta(semTitulo(["o valor de wr e _y", " 1wr5wr=_y\"3", "r::::wr:::w", ":wr:wr:wr:", "Wright wrote", "<F->", "   lwrl    _wr_", "<F+>"]), opcoes);
  const textos = linhasDe(tinta).map((linha) => linha.texto).join("|");
  if (!textos.includes("o valor de ✚ e □") || !textos.includes("1✚5✚=□×3")) falha("cruz no texto", textos);
  if ((textos.match(/✚/g) || []).length !== 3) falha("cruz só no texto", textos);
  const conferencia = tinta.avisos.filter((aviso) => aviso.texto.startsWith("desenho em braille (wr)"));
  if (conferencia.length !== 3) falha("cruz na conferência", tinta.avisos);
  // No inglês o livro explica "wr = bolinha maior" (sílaba tônica): vira ● (Ápis Mais Inglês 4).
  const bolinha = montarTinta(semTitulo([" wr = bolinha maior", "banana -- õo wr õo", " juice -- wr"]), opcoes);
  igual(linhasDe(bolinha).map((linha) => linha.texto.trim()).join(" ").replace(/\s+/g, " "), "● = bolinha maior banana — • ● • juice — ●", "wr como bolinha");
}

// 6f3. ÿ entre números é traço de fração ou sinal de divisão: "/". Na moldura continua canto;
// no endereço digitado sem o sinal simples também vira "/".
{
  const tinta = montarTinta(semTitulo(["d) 1ÿ4 (one fourth)", "", "pois 12ÿ4=3 e 165ÿx", "", "https:ÿÿbit.lyÿabc", "", "<F->", "!:::ÿ", "h:::j", "<F+>"]), opcoes);
  const textos = linhasDe(tinta).map((linha) => linha.texto.trim());
  for (const esperada of ["d) 1/4 (one fourth)", "pois 12÷4=3 e 165/x", "https://bit.ly/abc", "┌───┐"]) {
    if (!textos.includes(esperada)) falha("fração, divisão e barra", { esperada, textos });
  }
  if (tinta.avisos.some((aviso) => aviso.tipo === "codigo" && aviso.texto.includes("ÿ"))) falha("ÿ sem tinta", tinta.avisos);
}

// 6g. Nunca uma letra só antes do hífen ("I-magem", "(a-zul", com o sinal de maiúscula, o grifo
// ou o parêntese antes dela) nem depois dele ("Schoo-/l."). O BF corta assim; o texto corrigido
// pelas quebras forçadas (quebras.js) não.
{
  const cortes = [];
  for (let n = 0; n < 34; n += 1) {
    for (const palavra of ["Imagem", "Itália", "Existe", "*Imagem*", "Ela", "abacaxi", "(Imagem", "(azul)", "School."]) {
      const tinta = montarTinta(forcarQuebras(semTitulo([`${"x".repeat(n)} ${palavra} fim de linha aqui mesmo agora`]), opcoes).linhas, opcoes);
      const textos = linhasDe(tinta).map((linha) => linha.texto);
      textos.forEach((texto, indice) => {
        if (/(^|[\s("*])\p{L}-$/u.test(texto)) cortes.push(texto);
        if (/\p{L}-$/u.test(texto) && /^\s*\p{L}(?=[\s.,;:!?)*]|$)/u.test(textos[indice + 1] || "")) cortes.push(`${texto} / ${textos[indice + 1]}`);
      });
    }
  }
  if (cortes.length) falha("uma letra só junto do hífen", cortes.slice(0, 3));
}

// 6h. Desenhos no <F->: moldura e tabela feitas com letras viram a forma, cela a cela, em fonte
// monoespaçada (Ápis Mais Arte, parte 1, e ACMat7, parte 10).
{
  const linhas = ["<T->", "<f->", "!::::::::::::::::::::::::::::::::ÿ", "l Tarefas  Exploração          _", "l Arte  Escrita                _",
    "h::::::::::::::::::::::::::::::::j", "<f+>", "", "<F->", " !:::ÿ:::ÿ", " l   _   _1 m", " r:::w:::w", " l a _ b _", " h:::j:::j", "<F+>", "Fim."];
  const tinta = montarTinta(linhas, opcoes);
  const textos = linhasDe(tinta).map((linha) => linha.texto);
  const esperadas = ["┌────────────────────────────────┐", "│  Tarefas   Exploração          │", "│  Arte   Escrita                │",
    "└────────────────────────────────┘", " ┌───┬───┐", " │   │   │ 1 m", " ├───┼───┤", " │ a │ b │", " └───┴───┘"];
  for (const esperada of esperadas) if (!textos.includes(esperada)) falha("desenho na tinta", { esperada, textos });
  // Cada linha da moldura tem o mesmo número de celas do braille: a borda direita fecha.
  const moldura = linhasDe(tinta).filter((linha) => linha.mono);
  if (moldura.length !== 9) falha("linhas de desenho em fonte monoespaçada", moldura.length);
  if (tinta.avisos.some((aviso) => aviso.tipo === "codigo")) falha("moldura não devia dar aviso de código", tinta.avisos);
  const documento = new TextDecoder().decode(gerarDocx(tinta));
  // Os dois quadros viram tabela do Word; Consolas e Segoe UI Symbol não entram (edital).
  if ((documento.match(/<w:tbl>/g) || []).length !== 2) falha("quadros como tabela do Word", (documento.match(/<w:tbl>/g) || []).length);
  if (/Consolas|Segoe/.test(documento)) falha("docx com fonte fora do edital no desenho", null);
  if (!conferirDocx(gerarDocx(tinta), tinta).ok) falha("conferência do docx com desenho", null);
  // Moldura sem fecho (sem a linha de baixo): sai como está desenhada, linha a linha.
  const aberta = montarTinta(["<T->", "<f->", "!:::ÿ", "l   _", "<f+>"], opcoes);
  igual(linhasDe(aberta).map((linha) => linha.texto).join("|"), "┌───┐|│   │", "moldura sem a linha de baixo");
  // Tabela em que as colunas nascem no meio (título que ocupa a largura toda), reta numérica com
  // régua e ângulo reto (Araribá Conecta Matemática 7).
  const grade = montarTinta(["<T->", "<F->", "!:::::::::::ÿ", "l Ano e mes _", "r:::ÿ::::ÿ::w", "l Ano_ Est._ _",
    "r:::w::::w::w", "l 21 _  12 _ _", "h:::j::::j::j", "<F+>", "", "<F->", "-5  -3   -1", "h::ÿ::h::ÿ::h", "<F+>", "", "<F->", "     l", "     l", "     h:::::", "<F+>"], opcoes);
  const textosTabela = linhasDe(grade).map((linha) => linha.texto);
  for (const esperada of ["├───┬────┬──┤", "├───┼────┼──┤", "└───┴────┴──┘", "└──┬──┴──┬──┘", " -5   -3    -1", "     │", "     └─────"]) {
    if (!textosTabela.includes(esperada)) falha("tabela, régua e ângulo", { esperada, textosTabela });
  }
  // Caixa dentro de caixa (quadro de palavras, Caleidoscópio Geografia 8, parte 6), chave de
  // "1 unidade" na reta e o fecho da parte: o sinal de maiúscula vira espaço antes da palavra.
  const caixas = montarTinta(["<T->", "<f->", `!${":".repeat(26)}ÿ`, `l !${":".repeat(11)}ÿ !${":".repeat(8)}ÿ _`, "l l {política _ l {crise _ _",
    `l h${":".repeat(11)}j h${":".repeat(8)}j _`, `h${":".repeat(26)}j`, "<f+>", "", "<F->", "h::ÿ::h", "  _::_", "<F+>", "", "<F->", "l", "h:::: {fim da {sexta {parte", "<F+>"], opcoes);
  const textosCaixas = linhasDe(caixas).map((linha) => linha.texto);
  for (const esperada of [`│ ┌${"─".repeat(11)}┐ ┌${"─".repeat(8)}┐ │`, "│ │  Política │ │  Crise │ │", `│ └${"─".repeat(11)}┘ └${"─".repeat(8)}┘ │`, "  └──┘", "|", "—— Fim da Sexta Parte"]) {
    if (!textosCaixas.includes(esperada)) falha("caixa dentro de caixa", { esperada, textosCaixas });
  }
  if (linhasDe(caixas).some((linha) => linha.celas)) falha("caixa dentro de caixa não é desenho livre", textosCaixas);
  // Questão, travessão e conta no <F-> continuam texto.
  const texto = montarTinta(["<T->", "<F->", "1. O que é", "-- Use o que", "<F+>"], opcoes);
  if (linhasDe(texto).some((linha) => linha.celas || linha.mono)) falha("texto no <F-> virou desenho", linhasDe(texto).map((linha) => linha.texto));
  // Desenho livre com rótulos: as celas saem em braille e os rótulos (maiúscula, número) em tinta.
  const rotulado = montarTinta(["<T->", "<F->", "1    '~ c ,ý", "   ýa         ^'", " Oj--ã---B--", "<F+>"], opcoes);
  const comRotulo = linhasDe(rotulado).filter((linha) => linha.celas);
  if (comRotulo.length !== 3 || !comRotulo[0].texto.includes("1") || !/O.*B/.test(comRotulo[2].texto)) falha("rótulos no desenho em celas", comRotulo.map((linha) => linha.texto));
  if (!comRotulo[2].unidades.some((unidade) => unidade.tipo === "tinta" && unidade.c === "B")) falha("rótulo B como tinta", comRotulo[2].unidades);
  if (!conferirDocx(gerarDocx(rotulado), rotulado).ok) falha("docx do desenho com rótulos", null);
  // Desenho livre (triângulo, octógono, figuras na mesma linha): a tinta mostra as celas
  // braille, todas as linhas no mesmo tamanho (Ápis Mais Arte, parte 3, página 120).
  const livre = montarTinta(["<T->", "<F->", "     íâ             íâ", "    í  â         amc  cî^", "   í    â          o  õ", "  ó------u        í~a^,â",
    "   *iccce?          íâ", "!::::::::::ÿ     â^^^^^^^^^^^í", "h::::::::::j        âýýýýýí", "<F+>", "Texto."], opcoes);
  const celas = linhasDe(livre).filter((linha) => linha.celas);
  if (celas.length !== 7) falha("desenho livre em celas", linhasDe(livre).map((linha) => linha.texto));
  if (!celas[0].texto.includes("⠌⠡")) falha("celas do desenho", celas[0].texto);
  if (new Set(celas.map((linha) => linha.tamanho)).size !== 1) falha("desenho com tamanhos diferentes", celas.map((linha) => linha.tamanho));
  if (livre.avisos.some((aviso) => aviso.tipo === "codigo")) falha("desenho livre não devia dar aviso de código", livre.avisos);
  if (!conferirDocx(gerarDocx(livre), livre).ok) falha("conferência do docx com desenho livre", null);
  // Texto de verdade no <F-> (tabela de palavras sem moldura) não vira celas.
  const tabela = montarTinta(["<T->", "<F->", "Tarefas     Exploração", "Disputas    Atenção", "<F+>"], opcoes);
  if (linhasDe(tabela).some((linha) => linha.celas)) falha("texto no <F-> não é desenho", null);
  // Reta numérica: os números continuam legíveis.
  const reta = montarTinta(["<T->", "<F->", "<:::::+:::::+:::::>", " -5  -3   -1 O 1    3    5", "<F+>"], opcoes);
  if (linhasDe(reta).some((linha) => linha.celas)) falha("reta numérica não vira celas", null);
}

// 7. O livro de exemplo, quando estiver na pasta de cima (não vai para o repositório).
const livro = new URL("../PNLD14 Aprender Sem Barreiras LING S1 - Parte 1.txt", import.meta.url);
if (existsSync(livro)) {
  // Decodifica windows-1252 à mão: o TextDecoder do Node troca “ ” por caracteres de controle.
  const cp1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ";
  const linhas = [...readFileSync(livro)]
    .map((byte) => (byte >= 0x80 && byte <= 0x9f ? cp1252[byte - 0x80] : String.fromCharCode(byte)))
    .join("").replace(/\r/g, "").split("\n");
  const op = { ...opcoes, maiuscula: false, maiusculaPalavra: false };
  const tinta = montarTinta(linhas, op);
  const formato = formatar(linhas, op, false);
  igual(tinta.paginas.length, formato.paginas, "livro: páginas");
  const braille = formato.linhas.filter((linha) => linha.tipo === "braille").length;
  igual(linhasDe(tinta).length, braille, "livro: uma linha de tinta por linha braille");
  const erros = tinta.avisos.filter((aviso) => aviso.gravidade === "erro");
  if (erros.length) falha("livro: erros no relatório", erros.slice(0, 5));
  const bytes = gerarDocx(tinta);
  const conferencia = conferirDocx(bytes, tinta);
  if (!conferencia.ok) falha("livro: conferência do docx", conferencia);
  console.log(relatorioTinta(tinta, conferencia).split("\n").slice(0, 3).join("\n"));
}

// Variante (<M…>): a barra cobre as linhas do texto, também as vazias, e nunca o cabeçalho.
{
  const corpo = Array.from({ length: 80 }, (_, i) => (i === 3 || i === 40 ? "" : `Linha ${i} da variante.`));
  const tinta = montarTinta(["<T asb>", "<T+1>", "<M| >", ...corpo, "<M>"], opcoes);
  const linhas = linhasDe(tinta);
  const cabecalhos = linhas.filter((linha) => linha.tipo === "cabecalho");
  if (cabecalhos.length < 2 || cabecalhos.some((linha) => linha.texto.includes("|"))) falha("variante no cabeçalho", cabecalhos.map((linha) => linha.texto));
  const brancas = linhas.filter((linha) => linha.tipo === "branco" && linha.origem != null && linha.origem > 2);
  if (!brancas.length || brancas.some((linha) => linha.texto !== "|")) falha("variante na linha vazia", brancas.map((linha) => linha.texto));
}

// Lista de símbolos: quadrado vazado e as duas formas de parênteses e colchetes; "#k" é a
// cerquilha (só "#" na tinta).
{
  const tinta = montarTinta(semTitulo(["_y  quadrado", " ê ã ou ê' ýã  abre e fecha", "  parênteses", " á ú ou á' ýú  abre e fecha", "  colchetes", "", "https:`/`/site.net`/doc`/#k`/"]), opcoes);
  const texto = textoDe(tinta);
  for (const pedaco of ["□  quadrado", "( ) ou ( )  abre e fecha", "[ ] ou [ ]  abre e fecha", "site.net/doc/#/"]) {
    if (!texto.includes(pedaco)) falha("lista de símbolos / cerquilha", { pedaco, texto });
  }
}

// Caça-palavras: as letras em tinta, uma por cela (mesmo com letra acentuada solta, que antes
// fazia o trecho sair em celas braille).
{
  const grade = ["i g p a r d r o d s i s", "l g n s h e t s t o r t", "n o t í c i a s i i e t", "a f i k o ú r s i l e n"];
  for (const linhas of [["<F->", ...grade, "<F+>"], ["<*** caça-palavras>", "<F->", ...grade, "<F+>"]]) {
    const tinta = montarTinta(semTitulo(linhas), opcoes);
    const desenho = linhasDe(tinta).filter((linha) => linha.mono);
    igual(desenho.map((linha) => linha.texto).join("\n"), grade.join("\n"), "caça-palavras em tinta");
  }
}

// Tabela: a divisória "l::::ÿ::::_" é moldura (├──┼──┤), e não desenho em celas. Marcada com
// <*** tabela>, vira tabela do Word que o .docx lê de volta igual.
{
  const tabela = ["<F->", "!::::::::ÿ::::::::::::ÿ", "l Prós  _  Contras  _", "l::::::::ÿ::::::::::::_", "l        _            _", "h::::::::j::::::::::::j", "<F+>"];
  const solta = montarTinta(semTitulo(["Texto antes.", "", ...tabela]), opcoes);
  const desenho = linhasDe(solta).filter((linha) => linha.mono).map((linha) => linha.texto);
  igual(desenho[2], "├────────┼────────────┤", "divisória da tabela");
  if (desenho.some((linha) => /[⠀-⣿]/.test(linha))) falha("tabela saiu em celas", desenho);
  const marcada = montarTinta(semTitulo(["Texto antes.", "", "<*** tabela>", ...tabela, "Texto depois."]), opcoes);
  const inicio = linhasDe(marcada).find((linha) => linha.tabela);
  if (!inicio) falha("tabela marcada sem tabela do Word", linhasDe(marcada).map((linha) => linha.texto));
  igual(JSON.stringify(inicio.tabela.linhas.map((linha) => linha.celulas)), JSON.stringify([[["", "Prós", ""], ["", "Contras", ""]], [["", ""], ["", ""]]]), "células da tabela");
  const bytes = gerarDocx(marcada);
  if (!conferirDocx(bytes, marcada).ok) falha("tabela: conferência do docx", conferirDocx(bytes, marcada));
  igual(lerDocx(bytes)[0].filter((texto) => texto.includes("|")).length, 5, "tabela: linhas lidas do docx");
}

// Conversões que a comparação com a tinta do fornecedor (Ápis Mais História 4) mostrou.
{
  const casos = [
    ["2ío -- Revogam-se. 1ía série.", "2º — Revogam-se. 1ª série."],
    ["“1 ío -- É declarada", "“1º — É declarada"],
    ["pronuncia rr^igoá, J¬ugoa", "pronuncia rrîgoá, Jügoa"],
    [" ^i corresponde à letra i", "î corresponde à letra i"],
    [" ¬ u corresponde à letra u", "ü corresponde à letra u"],
    ["  Pages`/ResponsePage.aspx?id=1", "  Pages/ResponsePage.aspx?id=1"],
    ["  =MlnCu{{hz$eK0ucU9Q", "  =MlnCuHZeK0ucU9Q"],
    ["Ni?ede e voil?a", "Niède e voilà"],
    [" h:::: Fim da Quarta Parte", "—— Fim da Quarta Parte"],
    ["CDD-372'89", "CDD-372.89"],
  ];
  for (const [fonte, esperado] of casos) igual(textoDe(montarTinta(semTitulo([fonte]), opcoes)), esperado, `conversão: ${fonte}`);
  // Os casos duvidosos vão para a conferência.
  const avisos = (fonte) => montarTinta(semTitulo([fonte]), opcoes).avisos.map((aviso) => aviso.texto).join(" | ");
  if (!avisos("CDD-372'89").includes("ponto entre algarismos")) falha("ponto entre algarismos na conferência", avisos("CDD-372'89"));
  if (!avisos("“1 ío -- É").includes("ordinal separado")) falha("ordinal separado na conferência", avisos("“1 ío -- É"));
}

// Grifo com o asterisco colado: o grifo vale, e o trecho vai para a conferência.
{
  const colado = montarTinta(semTitulo(["  Atualmente, a *legislação*trabalhista tem regras."]), opcoes);
  igual(grifado(colado), "legislação", "grifo fechado colado");
  if (!colado.avisos.some((aviso) => aviso.texto.includes("colado na palavra seguinte"))) falha("grifo colado na conferência", colado.avisos);
  const meio = montarTinta(semTitulo([" e*stábulo*: local onde animais."]), opcoes);
  igual(grifado(meio), "stábulo", "grifo aberto no meio da palavra");
  if (!meio.avisos.some((aviso) => aviso.texto.includes("meio da palavra"))) falha("grifo no meio da palavra na conferência", meio.avisos);
  igual(textoDe(montarTinta(semTitulo(["Ano 2*3 e 4*5."]), opcoes)), "Ano 2*3 e 4*5.", "asterisco entre números");
}

// Quadro e tabela fechados em grade viram tabela do Word mesmo sem a marca <*** tabela>.
{
  // "l Antepassado_" tem 14 caracteres e 15 celas (o sinal de maiúscula), como a moldura.
  const quadro = ["<F->", "!:::::::::::::ÿ", "l Antepassado_", "h:::::::::::::j", "<F+>"];
  const tinta = montarTinta(semTitulo(["Texto antes.", "", ...quadro, "Texto depois."]), opcoes);
  const inicio = linhasDe(tinta).find((linha) => linha.tabela);
  if (!inicio) falha("quadro sem marca não virou tabela do Word", linhasDe(tinta).map((linha) => linha.texto));
  if (!conferirDocx(gerarDocx(tinta), tinta).ok) falha("quadro: conferência do docx", conferirDocx(gerarDocx(tinta), tinta));
}

// Mais duas coleções do fornecedor (Ápis Mais Arte 3 e Educação Digital), conferidas com o livro
// impresso.
{
  const casos = [
    [" N.º 11.556 e N.o 15.247", "Nº 11.556 e Nº 15.247"],
    ["brincando – floresta", "brincando — floresta"],
    ["654-100=554 e 01418-002", "654–100=554 e 01418-002"],
    ["calcular 654–120:", "calcular 654–120:"],
    ["(*r*ed), verde (*g*reen)", "(red), verde (green)"],
    ["[*Untitled (Four Cats) *], de", "[Untitled (Four Cats)],\nde"],
    ["*O $*clown$* é exagerado.*", "O clown é exagerado."],
    ["a *legislação*trabalhista", "a legislação trabalhista"],
    // Regras tiradas da macro do fornecedor.
    ["Puxe õ::: e :::o e õ:::o", "Puxe ← e → e ↔"],
    ["x o= 3 e y õ= 2", "x ≥ 3 e y ≤ 2"],
    ["36,2 cm {\"28,6 cm e A {\"B", "36,2 cm ×28,6 cm e A ×B"],
    ["a {{onu$ disse", "a ONU disse"],
  ];
  for (const [fonte, esperado] of casos) igual(textoDe(montarTinta(semTitulo([fonte]), opcoes)), esperado, `fornecedor: ${fonte}`);
  igual(grifado(montarTinta(semTitulo(["(*r*ed) e *pixel*."]), opcoes)), "r|pixel", "letra grifada no meio da palavra");
  const aninhado = montarTinta(semTitulo(["*Como identificar", "  $*fake news$**: na dúvida."]), opcoes);
  if (aninhado.avisos.some((aviso) => aviso.tipo === "grifo")) falha("grifo dentro de grifo", aninhado.avisos);
  igual(textoDe(aninhado), "Como identificar\n  fake news: na dúvida.", "grifo dentro de grifo: texto");
  // Pontilhado de dois pontos no fim da entrada do sumário vira a tabulação.
  const curto = linhasDe(montarTinta(semTitulo([" Quando os sons viram arte :: 85"]), opcoes))[0];
  if (!curto.partes.some((parte) => parte.tab === "pontilhado")) falha("pontilhado curto", curto.partes);
}

// Caixa de celas cheias ("====" e "é" nos lados) é quadro; a legenda de um desenho em celas usa
// as mesmas celas; o rótulo sozinho ("a)", "Sol.") fica em tinta.
{
  const caixa = montarTinta(semTitulo(["Texto antes.", "", "<f->", "====================", "é a) *Fake news* é", "====================", "<f+>", "Texto depois."]), opcoes);
  const quadro = linhasDe(caixa).filter((linha) => linha.tabela || linha.mono).map((linha) => linha.tabela ? "tabela" : linha.texto);
  if (!quadro.length || quadro.some((texto) => /[=é]/.test(texto))) falha("caixa de celas cheias", quadro);
  const legenda = montarTinta(semTitulo(["wr = Amarelo = (255, 196, 30).", " éé = Preto = (0, 0, 0).", "", "<f->", "a)", "", "Sol.", "", "     éé       éé", "            éééééé", "          ééwrwrwréé", "<f+>"]), opcoes);
  const linhas = linhasDe(legenda).map((linha) => linha.texto);
  igual(linhas[0], "⠺⠗ = Amarelo = (255, 196, 30).", "legenda em celas");
  igual(linhas[1].trim(), "⠿⠿ = Preto = (0, 0, 0).", "legenda em celas (cela cheia)");
  if (!linhas.includes("a)") || !linhas.includes("Sol.")) falha("rótulo do desenho em tinta", linhas);
  if (!linhas.some((texto) => texto.includes("⠿⠿⠺⠗⠺⠗"))) falha("desenho em celas", linhas);
}

// Pedidos dos editores (10/12/2026).
{
  const docx = (tinta) => new TextDecoder().decode(gerarDocx(tinta));
  // Desenho livre: as celas na Braille Brasil (o caractere do BF que a fonte desenha), o rótulo
  // na Verdana Braille; nada de Segoe UI Symbol nem de Consolas.
  const livre = montarTinta(["<T->", "<F->", "   ý", "  A ^ ~", "<F+>"], opcoes);
  const documento = docx(livre);
  if (!documento.includes('w:ascii="Braille Brasil thing"') || !documento.includes('w:ascii="Verdana Braille"')) falha("fontes do desenho em celas", null);
  if (/Consolas|Segoe/.test(documento)) falha("fonte fora do edital no desenho em celas", null);
  if (!conferirDocx(gerarDocx(livre), livre).ok) falha("conferência do docx com desenho em celas", conferirDocx(gerarDocx(livre), livre));
  // A legenda "wr = Amarelo" perto de um desenho em celas: o código vai na Braille Brasil.
  const legenda = montarTinta(["<T->", "wr = Amarelo.", "<F->", "  ý ýý", " wrwr ^", "<F+>"], opcoes);
  const comLegenda = linhasDe(legenda).find((linha) => linha.texto.includes("Amarelo"));
  if (!comLegenda || comLegenda.textoNoArquivo !== "wr = Amarelo.") falha("legenda em celas no .docx", comLegenda);
  if (!conferirDocx(gerarDocx(legenda), legenda).ok) falha("conferência do docx com legenda", conferirDocx(gerarDocx(legenda), legenda));

  // Toda moldura vira tabela do Word, e o que não seguiu o desenho vai para a conferência.
  const tabelas = (tinta) => linhasDe(tinta).filter((linha) => linha.tabela);
  const conferir = (tinta) => tinta.avisos.filter((aviso) => aviso.tipo === "tabela").map((aviso) => aviso.texto).join(" / ");
  // Lado do quadro fora do lugar (o sinal de maiúscula empurrou o "_").
  const torto = montarTinta(["<T->", "Texto.", "<F->", "!::::::::::ÿ", "lAntepassado _", "h::::::::::j", "<F+>", "Mais."], opcoes);
  igual(tabelas(torto).map((linha) => JSON.stringify(linha.tabela.linhas.map((l) => l.celulas))).join(), '[[["","Antepassado",""]]]', "quadro torto vira tabela");
  if (!/lado do quadro/.test(conferir(torto))) falha("quadro torto na conferência", conferir(torto));
  // Tabela aberta (sem a moldura de fora).
  const aberta = montarTinta(["<T->", "Texto.", "<F->", "=".repeat(28), " Atividades l Sentimentos", `${":".repeat(13)}r${":".repeat(14)}`, "             l ", "g".repeat(28), "<F+>", "Mais."], opcoes);
  const [daAberta] = tabelas(aberta);
  if (!daAberta || daAberta.tabela.linhas[0].celulas.map((celula) => celula.filter(Boolean).join(" ")).join("|") !== "Atividades|Sentimentos") falha("tabela aberta vira tabela", daAberta?.tabela);
  if (!/moldura de fora/.test(conferir(aberta))) falha("tabela aberta na conferência", conferir(aberta));
  // Tabela que passa de uma página para a outra: uma tabela em cada página.
  const longa = ["<T->", "<F->", "!:::::::::ÿ"];
  for (let i = 1; i <= 30; i += 1) longa.push(`l linha ${String(i).padStart(2, "0")} _`);
  longa.push("h:::::::::j", "<F+>", "Fim.");
  const partida = montarTinta(longa, opcoes);
  if (tabelas(partida).length !== 2) falha("tabela partida: uma por página", tabelas(partida).length);
  if (!/passa de uma página/.test(conferir(partida))) falha("tabela partida na conferência", conferir(partida));
  const documentoPartido = docx(partida);
  // A segunda tabela abre a página: a quebra vai na primeira linha dela.
  if (!/<w:tbl>(?:(?!<\/w:tbl>).)*<w:pageBreakBefore\/>/s.test(documentoPartido.slice(documentoPartido.indexOf("</w:tbl>")))) falha("tabela que abre a página sem a quebra", null);
  if (!conferirDocx(gerarDocx(partida), partida).ok) falha("conferência do docx com tabela partida", conferirDocx(gerarDocx(partida), partida));
  // Tabela no fim do arquivo: o parágrafo mínimo depois dela, e a conferência continua batendo.
  const noFim = montarTinta(["<T->", "Texto.", "<F->", "!:::::ÿ", "l Fim _", "h:::::j", "<F+>"], opcoes);
  if (tabelas(noFim).length !== 1 || !conferirDocx(gerarDocx(noFim), noFim).ok) falha("tabela no fim do arquivo", conferirDocx(gerarDocx(noFim), noFim));

  // Símbolo fora da Verdana: no Arial se ele tiver (setas, ♀), na Segoe só o que nenhuma tem (★).
  const simbolos = docx(montarTinta(["<T->", "→ ‰ ′ ♀ ★"], opcoes));
  const fonteDe = (caractere) => simbolos.split("<w:r>").find((run) => (run.match(/<w:t[^>]*>([^<]*)</)?.[1] || "").includes(caractere))?.match(/w:ascii="([^"]*)"/)?.[1] || "Verdana";
  igual(["→", "‰", "′", "♀", "★"].map(fonteDe).join(" "), "Arial Verdana Verdana Arial Segoe UI Symbol", "fonte dos símbolos");

  // Conta armada: cada algarismo na sua cela (Verdana Braille), o traço em pontos (Braille Brasil).
  const conta = montarTinta(["<T->", "Conta:", "<F->", "   #abc", "  \"#de", "  :::::", "   #fgh", "<F+>"], opcoes);
  igual(linhasDe(conta).filter((linha) => linha.pedacos).map((linha) => linha.textoNoArquivo).join("|"), "    123|  × 45|  33333|    678", "conta armada alinhada");
  if (!conferirDocx(gerarDocx(conta), conta).ok) falha("conferência do docx com conta armada", null);

  // Fechamento da parte: dentro e fora do <F->, "|" e "——".
  for (const [rotulo, linhas] of [["fora", ["<T->", "Texto.", " l", " l", " h:::: Fim da Quinta Parte"]], ["dentro", ["<T->", "Texto.", "<F->", "l", "l", "h::::::: Fim da Quarta Parte", "<F+>"]]]) {
    const textos = linhasDe(montarTinta(linhas, opcoes)).map((linha) => linha.texto.trim()).filter(Boolean);
    igual(textos.slice(1).join("|"), `||||——${linhas.at(-1) === "<F+>" ? " Fim da Quarta Parte" : " Fim da Quinta Parte"}`, `fechamento ${rotulo} do <F->`);
  }

  // Divisão na conta sai ÷ (a fração continua /); vezes e versus saem ×, com ou sem espaço.
  for (const [braille, tinta] of [
    ["a) 40 ÿ 4 = 10", "a) 40 ÷ 4 = 10"], ["#ab ÿ #d = #c", "12 ÷ 4 = 3"], ["1ÿ4 + 1ÿ4 = 1ÿ2", "1/4 + 1/4 = 1/2"], ["3ÿ4 = 6ÿ8", "3/4 = 6/8"],
    ["(30 cm \"18 cm)", "(30 cm ×18 cm)"], ["6 \" 7 = 42", "6 × 7 = 42"], ["Ele disse \"18 de março\".", "Ele disse \"18 de março\"."],
    ["Brasil {\"Argentina", "Brasil ×Argentina"],
    ["(30 cm \"18 cm) e Brasil {\"Argentina.", "(30 cm ×18 cm) e Brasil ×Argentina."],
  ]) igual(linhasDe(montarTinta(["<T->", braille], opcoes)).map((linha) => linha.texto).join(" "), tinta, `sinal: ${braille}`);
}

// Comeback (inglês, 10/12/2026): grifo no meio da palavra, sinal mostrado em celas, acento
// estrangeiro, transcrição fonética.
{
  const tinta = montarTinta(["<T->", " honest: *dis*honest", " fear*ful*: fear*less*", " algum *site de *penpals* ou",
    " Caixa-alta: ê#f#fã éýý", " Abre aspas simples: (6236) éý\"", " Ma tr?es-ch?ere `(**`) Soeur.", " married ¬í'mer'id¬í",
    " to you: –At six. It‘s ok.", " ?b\"a*ÿ2"], opcoes);
  igual(linhasDe(tinta).filter((linha) => linha.tipo === "texto").map((linha) => linha.texto.trim()).join(" | "),
    "honest: dishonest | fearful: fearless | algum site de penpals ou | Caixa-alta: (66) éýý | Abre aspas simples: (6236) éý\" | Ma très-chère (**) Soeur. | married /'mer'id/ | to you: —At six. It’s ok. | <b×a>/2",
    "Comeback: texto");
  igual(grifado(tinta), "dis|ful|less|site de penpals", "Comeback: grifo no meio da palavra e de várias palavras");
  igual(tinta.avisos.map((aviso) => aviso.texto.split(":")[0]).join(" | "),
    "grifo de várias palavras com “*” também antes da última palavra | transcrição fonética (¬í…¬í)", "Comeback: conferência");
}

console.log("ok");
