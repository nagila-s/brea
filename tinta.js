// Tinta fiel ao braille: a versão em fonte ampliada que acompanha o livro, linha a linha e
// página a página. Função pura: não toca no DOM.
//
// A tinta NÃO é traduzida de volta a partir das celas, ao contrário do "Tinta no Word" antigo:
// braille não tem volta única (⠢ é "?" e "5", ⠖ é "!" e "+", ⠒⠕ é ":o" e ":>"...). Aqui cada
// linha braille leva o pedaço do texto de origem que a gerou (faixas.js, pelas fontes `de`/`ate`
// de cada cela). Por isso quebra, hífen, recuo, centralização, cabeçalho e página são os do
// braille por construção, e os caracteres são os do texto que a pessoa digitou.
//
// Sobra um passo: o texto digitado mistura português com códigos digitados em braille (`(C`),
// _y, :o, õo, *grifo*...). Esses códigos são lidos no TEXTO, onde não há ambiguidade, e viram
// o símbolo de tinta pela tabela CODIGOS. O que não dá para decidir com segurança vai para o
// relatório, com página e linha.

import { formatar } from "./pagina.js?edicao=46";
import { montarFaixas, marcasPorLinha } from "./faixas.js?edicao=40";
import { LARGURAS } from "./verdana.js?edicao=2";
import { unicodeDaCela } from "./motor.js?edicao=28";

// Formato da página em tinta: o modelo usado na produção (papel 25,5 × 31,5 cm, margens de
// 5,5 cm dos lados e 2 cm em cima e embaixo, Verdana 20).
export const FORMATO_TINTA = {
  larguraCm: 25.5,
  alturaCm: 31.5,
  margemEsquerdaCm: 5.5,
  margemDireitaCm: 5.5,
  margemSuperiorCm: 2,
  margemInferiorCm: 2,
  fonte: "Verdana",
  // Caractere que a Verdana não tem vai no Arial (também do edital) se o Arial tiver (setas,
  // ♀ ♂, ■); só o que nenhuma das duas tem (★ ✝ ⚧ ✓) vai na fonte de símbolos.
  fonteArial: "Arial",
  fonteSimbolos: "Segoe UI Symbol",
  // Desenhos (pedido dos editores, 10/12/2026: o edital aceita só Helvetica, Arial e Verdana na
  // tinta, e a Consolas e a Segoe UI Symbol saem do desenho). As celas vão na Braille Brasil, as
  // letras e os números na Verdana Braille: as duas têm todos os caracteres com a mesma largura
  // (740/1024 da altura), então a cela e a letra ocupam o mesmo espaço, como no braille. São as
  // fontes que o fornecedor usa.
  fonteCelas: "Braille Brasil thing",
  fonteDesenho: "Verdana Braille",
  tamanho: 20,
  // Como o grifo (*texto*) sai na tinta: "negrito-italico" (o que a produção usa) ou "italico".
  grifo: "negrito-italico",
  // Quanto a linha pode ser apertada (em pontos por caractere) antes de diminuir a fonte.
  condensacaoMaxima: 2,
};

// italico: o grifo duplo ($*…$* e *$*…$**) sai só em itálico na tinta (decisão da equipe).
export const ESTILO = { grifo: 1, sobrescrito: 2, subscrito: 4, italico: 8 };

const PT_POR_CM = 72 / 2.54;

// ── 1. Códigos do texto → tinta ─────────────────────────────────────────────────────────────
// Cada regra é testada na posição exata (flag y). A primeira que casa vence, por isso as mais
// longas vêm antes. `tinta` é o texto que entra no lugar; `estilo` marca o resultado;
// `conferir` manda a ocorrência para o relatório mesmo tendo sido convertida.

const TREMA = { a: "ä", e: "ë", i: "ï", o: "ö", u: "ü", A: "Ä", E: "Ë", I: "Ï", O: "Ö", U: "Ü" };
const CIRCUNFLEXO = { a: "â", e: "ê", i: "î", o: "ô", u: "û", A: "Â", E: "Ê", I: "Î", O: "Ô", U: "Û" };
const GRAVE = { a: "à", e: "è", i: "ì", o: "ò", u: "ù", A: "À", E: "È", I: "Ì", O: "Ò", U: "Ù" };
const DIGITO_DA_LETRA = { a: "1", b: "2", c: "3", d: "4", e: "5", f: "6", g: "7", h: "8", i: "9", j: "0" };
const SOBRESCRITO = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", n: "ⁿ" };

// Miolo dos parênteses auxiliares ?…*: sem espaço nas pontas nem espaço duplo, sem outro "?"
// ou "*", e com pelo menos uma letra ou algarismo.
const AUXILIAR = "(?=[^?*]*[\\p{L}\\d])[^\\s?*](?:[^\\s?*]| (?=[^\\s?*]))*";
// O "?" que abre: não pode ser o acento grave do meio da palavra ("tr?es-ch?ere `(**`)", no
// francês do Comeback), isto é, colado numa letra antes e numa vogal depois.
const AUXILIAR_ABRE = "\\?(?!(?<=\\p{L}\\?)[aeiouAEIOU])";
const AUXILIAR_FECHO = new RegExp(`${AUXILIAR_ABRE}${AUXILIAR}\\*`, "gu");

// Linha de minuto/segundo: depois de algarismo, de grau ou de letra maiúscula (o ponto A′), e
// antes de algo que não é letra ou de outro ponto (AüBü).
const ANTES_DA_LINHA = "(?<=[\\d}\\p{Lu}]|\\{\\p{L})";
const DEPOIS_DA_LINHA = "(?:(?!\\p{L})|(?=\\{?\\p{Lu}ü))";

// O que o "wr" desenha no livro, quando o próprio texto explica ("wr = bolinha maior").
const SENTIDO_DO_WR = new WeakMap();
function sentidoDoWr(linhas) {
  if (!SENTIDO_DO_WR.has(linhas)) {
    const explicacao = linhas.find((linha) => /(?<![\p{L}:])wr\s*(?:=|--|:)\s*\S/u.test(linha)) || "";
    SENTIDO_DO_WR.set(linhas, /bolinha|bola|c[ií]rculo|ponto/i.test(explicacao) ? "bolinha" : "cruz");
  }
  return SENTIDO_DO_WR.get(linhas);
}

export const CODIGOS = [
  // Sinal braille mostrado em celas, na explicação dos sinais ("Maiúscula: (6) éý", "Arroba:
  // (2346) éè"): depois dos pontos, o "é…" são as próprias celas, e saem como o fornecedor
  // as escreve, sem converter (o "ý\"" não é aspa, o "--" não é travessão).
  { nome: "sinal mostrado em celas", padrao: /(?<=(?:\(\d+\)|ê(?:#[a-j]+|\d+)+ã?)\s+)é\S+/y, tinta: (m) => m[0] },
  // Pontos entre os parênteses antigos (ê ã, que o próprio texto usa para não juntar os números):
  // "Caixa-alta: ê#f#fã" → "(66)". O "ã" pode faltar ("ê#bcef#c é='").
  {
    nome: "pontos entre parênteses",
    // Também com algarismo digitado no meio ("ê6#bcfã" → "(6236)").
    padrao: /ê((?:#[a-j]+|\d+)*#[a-j]+(?:#[a-j]+|\d+)*|\d+(?:#[a-j]+|\d+)*#[a-j]+(?:#[a-j]+|\d+)*)(ã|(?=\s))/y,
    tinta: (m) => `(${[...m[1].replaceAll("#", "")].map((caractere) => DIGITO_DA_LETRA[caractere] ?? caractere).join("")}${m[2] ? ")" : ""}`,
  },
  // Transcrição fonética entre os pontos 4516 (¬í), que abrem e fecham: na tinta, as barras.
  // Os símbolos do alfabeto fonético de dentro não têm tabela: o trecho vai para a conferência.
  {
    nome: "abre transcrição fonética",
    // Uma conferência por linha: só o primeiro "¬í" da linha que tem o par.
    padrao: /(?<!¬í.*)¬í(?=.*?¬í)/y,
    tinta: "/",
    conferir: "transcrição fonética (¬í…¬í): os símbolos fonéticos de dentro saíram como estão no braille",
  },
  { nome: "transcrição fonética", padrao: /¬í/y, tinta: "/" },
  { nome: "copyright", padrao: /`\(C`\)|êCã/y, tinta: "©" },
  { nome: "marca registrada", padrao: /`\(R`\)|êRã/y, tinta: "®" },
  { nome: "abre nota de transcrição", padrao: /_`\[/y, tinta: "[" },
  { nome: "fecha nota de transcrição", padrao: /_`\]/y, tinta: "]" },
  // Número misto 2`3/4: na tinta, a parte inteira e a fração ficam separadas por espaço.
  { nome: "número misto", padrao: /(?<=\d)`(?=\d+\/\d)/y, tinta: " " },
  // `* entre números é a multiplicação, como o " (2`*3`*5, `(7`*2)).
  { nome: "multiplicação por asterisco", padrao: /(?<=[\d)]\s?)`\*(?=\s?[\d(`#])/y, tinta: "×" },
  { nome: "sinal simples", padrao: /`(?=\S)/y, tinta: "" },
  // Seta comprida ("õ:::", ":::o", "õ:::o"): uma seta só, como na macro do fornecedor. Fora do
  // desenho, onde os ":" podem ser moldura.
  { nome: "seta comprida de duplo sentido", padrao: /õ:{2,}o/y, tinta: "↔", foraDoDesenho: true },
  { nome: "seta comprida para a esquerda", padrao: /õ:{2,}(?![\p{L}:])/uy, tinta: "←", foraDoDesenho: true },
  { nome: "seta comprida para a direita", padrao: /(?<![\p{L}\d:]):{2,}o(?![\p{L}\d])/uy, tinta: "→", foraDoDesenho: true },
  // Maior ou igual (⠕⠶) e menor ou igual (⠪⠶), entre espaços ou algarismos.
  { nome: "maior ou igual", padrao: /(?<=^|[\s\d)])o=(?=[\s\d(#]|$)/y, tinta: "≥" },
  { nome: "menor ou igual", padrao: /(?<=^|[\s\d)])õ=(?=[\s\d(#]|$)/y, tinta: "≤" },
  { nome: "seta de duplo sentido", padrao: /õ:o/y, tinta: "↔" },
  { nome: "seta para a esquerda", padrao: /õ:(?![a-zà-ÿ])/y, tinta: "←" },
  { nome: "seta para a direita", padrao: /(?<![\p{L}\d]):[o>](?![\p{L}\d])/uy, tinta: "→" },
  // Círculo e marcador de lista: "•", que a Verdana tem. O "●" vinha da fonte de símbolos e
  // saía grande demais na tinta (decisão da equipe; também é o que 62% das tintas revisadas usam).
  { nome: "círculo", padrao: /õo|<>/y, tinta: "•" },
  // Aspas simples digitadas em braille: ý seguido de aspas. Abre no começo da palavra.
  { nome: "abre aspas simples", padrao: /(?<=^|[\s(\[—“"‘])ý["“”]/y, tinta: "‘" },
  { nome: "fecha aspas simples", padrao: /ý["“”]/y, tinta: "’" },
  // "_y9:", "_y12:"... não é o quadrado: fica como está, como sempre ficou na tinta.
  // "#k" é a cerquilha (hashtag) do braille; na tinta, só "#" ("Apresentacao/#k/" → "/#/").
  { nome: "cerquilha", padrao: /#k/y, tinta: "#" },
  { nome: "quadrado com número", padrao: /_y(?=\d)/y, tinta: "_y" },
  { nome: "quadrado", padrao: /_y/y, tinta: "□" },
  // "wr" usado pela forma: as duas celas (⠺⠗) são um bloco cheio, que cada livro usa com um
  // sentido. Na conta é uma cruz, incógnita ("o valor de wr e _y", "1wr5wr=") → ✚. Ao lado
  // da bolinha (õo), ou quando o livro explica "wr = bolinha maior" (sílaba tônica no inglês),
  // é a bolinha grande → ●. Vai sempre para a conferência. Junto de ":" é moldura ou enfeite
  // (r::::wr::, :wr:wr:), junto de letra é palavra ou desenho.
  {
    nome: "cruz",
    padrao: /(?<![\p{L}:])wr(?![\p{L}:])/uy,
    tinta: (m, { linhas, numero }) => {
      if (sentidoDoWr(linhas) === "bolinha" || /õo|<>/.test(linhas[numero])) return "●";
      // Cruz só na conta (algarismo ou "=" na linha ou na vizinha). Fora dela, como o som curto
      // ao lado do traço do som longo ("_y wr :: wr", Ápis Mais Arte), é a bolinha.
      const conta = [numero - 1, numero, numero + 1].some((outra) => /[\d=]/.test(linhas[outra] || ""));
      return conta ? "✚" : "●";
    },
    // No <F-> o desenho já sai em celas, e o ⠺⠗ aparece como é.
    foraDoDesenho: true,
    conferir: "desenho em braille (wr) trocado pela figura",
  },
  { nome: "eñe", padrao: /~([nN])/y, tinta: (m) => (m[1] === "n" ? "ñ" : "Ñ") },
  // "~," entre dois símbolos químicos (H~,S) é a ligação simples. Fora disso é o delimitador
  // de endereço: os livros revisados põem o endereço entre < e > na tinta.
  { nome: "ligação simples", padrao: /(?<=[A-Z][a-z]?)~,(?=[A-Z{])/y, tinta: "—" },
  { nome: "abre delimitador informático", padrao: /(?<=^|[\s(\[“"])~,/y, tinta: "<" },
  { nome: "fecha delimitador informático", padrao: /~,/y, tinta: ">" },
  { nome: "translineação", padrao: /~(?=\s*$)/y, tinta: "" },
  { nome: "trema", padrao: /¬([aeiouAEIOU])/y, tinta: (m) => TREMA[m[1]] },
  // "¬ u corresponde à letra u com trema": o sinal separado da vogal, que está sozinha.
  { nome: "trema separado", padrao: /¬ ([aeiouAEIOU])(?=[\s,.;:]|$)/y, tinta: (m) => TREMA[m[1]], conferir: "trema separado da vogal (¬ u) lido como ü" },
  // "^" colado na vogal é o acento circunflexo das letras que o português não tem (rr^igoá →
  // rrîgoá). O "^=" é o aproximadamente igual, logo abaixo.
  { nome: "acento circunflexo", padrao: /\^([aeiouAEIOU])/y, tinta: (m) => CIRCUNFLEXO[m[1]] },
  // Negação de relação e ângulo (CMU-016, CMU-030).
  { nome: "diferente", padrao: /¬=/y, tinta: "≠" },
  { nome: "não menor que", padrao: /¬</y, tinta: "≮" },
  { nome: "não maior que", padrao: /¬>/y, tinta: "≯" },
  { nome: "ângulo", padrao: /¬:/y, tinta: "∠" },
  // Parênteses auxiliares ?…* da matemática: os livros explicam na página "Dicas" que, na
  // tinta, eles saem como < e > (?b"a*ÿ2 → <b×a>/2). O miolo tem de ter letra ou algarismo,
  // para não pegar desenho do <F-> (?--------*).
  { nome: "abre parênteses auxiliares", padrao: new RegExp(`${AUXILIAR_ABRE}(?=${AUXILIAR}\\*)`, "uy"), tinta: "<" },
  { nome: "fecha parênteses auxiliares", padrao: new RegExp(`(?<=${AUXILIAR_ABRE}${AUXILIAR})\\*`, "uy"), tinta: ">" },
  // No endereço eletrônico, "?" é a interrogação mesmo (ResponsePage.aspx?id=...), não o acento.
  {
    nome: "interrogação em endereço",
    padrao: /(?<=(?:`\/|https?:|www\.|\.(?:aspx?|php|html?|jsp|cgi))\S*)\?/y,
    tinta: "?",
  },
  // "Ni?ede", "(**) ?e é igual ao e com acento grave": "?" colado na vogal é o acento grave.
  { nome: "acento grave", padrao: /\?([aeiouAEIOU])/y, tinta: (m) => GRAVE[m[1]] },
  // Radical: à@ (raiz quadrada), à3@ ou à#c@ (com índice). O índice sai sobrescrito. Alguns
  // livros digitam û no lugar de @ (àû5, à5û4): é a mesma cela (156).
  {
    nome: "radical",
    padrao: /à(?:#([a-j]+)|(\d+|n))?[@û]/y,
    tinta: (m) => {
      const indice = m[1] ? [...m[1]].map((letra) => DIGITO_DA_LETRA[letra]).join("") : m[2] || "";
      return [...indice].map((caractere) => SOBRESCRITO[caractere] || caractere).join("") + "√";
    },
  },
  // Minuto e segundo (40} 21ü 16üü) e o ponto transformado (Aü, AüBüCü): ′ e ″, como na
  // lista de símbolos. "Müller" não muda: depois do ü vem letra minúscula.
  { nome: "segundo", padrao: new RegExp(`${ANTES_DA_LINHA}üü${DEPOIS_DA_LINHA}`, "uy"), tinta: "″" },
  { nome: "minuto", padrao: new RegExp(`${ANTES_DA_LINHA}ü${DEPOIS_DA_LINHA}`, "uy"), tinta: "′" },
  // Barra de endereço digitada só com ÿ (https:ÿÿbit.lyÿ): o certo é `/; na tinta, "/".
  { nome: "barra em endereço", padrao: /(?<=(?:https?:|www\.)\S*)ÿ/y, tinta: "/" },
  // Traço de fração e sinal de divisão (a mesma cela ⠲): 1ÿ4 → 1/4, 12ÿ4=3 → 12/4=3,
  // 165ÿx, ?b"a*ÿ2 → <b×a>/2. Na tinta "/" serve aos dois. Precisa de número (ou o fecho de
  // parêntese) antes e de número, parêntese ou incógnita depois: na moldura (!::ÿ) o ÿ é canto.
  // Decisão da equipe (10/12/2026): na conta, a divisão sai "÷"; a fração continua "/". É conta
  // quando o ÿ tem espaço dos dois lados (40 ÿ 4 = 10) ou quando é "número ÿ número = número"
  // sozinho (12ÿ4=3): em 1ÿ4 + 1ÿ4 = 1ÿ2 e em 3ÿ4 = 6ÿ8 são frações.
  { nome: "divisão com espaço", padrao: /(?<=(?:\d|#[a-j]+|\))\s)ÿ(?=\s(?:\d|#[a-j]|\())/y, tinta: "÷" },
  {
    nome: "divisão na conta",
    padrao: /(?<=(?:^|[^\d.,#a-j+\-"ÿ=\s]|[^+\-"ÿ=\s]\s|^\s)(?:\d[\d.,]*|#[a-j]+(?:[.,][a-j]+)*))ÿ(?=(?:\d[\d.,]*|#[a-j]+(?:[.,][a-j]+)*)\s?=\s?(?:\d[\d.,]*|#[a-j]+(?:[.,][a-j]+)*)(?![\d.,a-j]*\s?ÿ))/y,
    tinta: "÷",
  },
  { nome: "fração ou divisão", padrao: /(?<=[\d)*]|#[a-j]+)ÿ(?=[\d#(?`]|[a-z](?![a-zà-ú]))/y, tinta: "/" },
  // Aproximadamente igual (CMU-015).
  { nome: "aproximadamente igual", padrao: /\^=/y, tinta: "≅" },
  // Grau digitado em braille, colado ao número (40} 21ü, 25}{c).
  { nome: "grau", padrao: /(?<=\d)\}/y, tinta: "°" },
  // Sublinhado autônomo dos endereços (pessoa{-com{-deficiencia) e versus.
  // `{-`1/4`} é chave simples seguida de menos, não sublinhado.
  { nome: "sublinhado", padrao: /(?<!`)\{-/y, tinta: "_" },
  // "36,2 cm {"28,6 cm": o sinal de versus usado entre medidas. Na tinta, o vezes do livro.
  { nome: "versus entre medidas", padrao: /\{"(?=\d)/y, tinta: "×", conferir: "sinal de versus ({\") entre medidas, saiu como ×" },
  // Decisão da equipe (10/12/2026): o versus também sai "×" (Brasil × Argentina), nunca a letra x.
  { nome: "versus", padrao: /\{"/y, tinta: "×" },
  // Restituidor depois de número digitado em letras, nos endereços: #ifeig.$html → 96597.html.
  { nome: "restituidor", padrao: /(?<=#[a-j]+[.,]?)\$(?=\p{Ll})/uy, tinta: "" },
  // O mesmo sinal depois de maiúsculas ({{hz$eK0: "HZ" e volta à minúscula), nos endereços.
  { nome: "fim das maiúsculas", padrao: /(?<=\{\{\p{L}+)\$(?=\p{L})/uy, tinta: "" },
  // "{{onu$ disse": o "$" sobrando no fim da palavra em caixa alta some, e vai para a conferência.
  { nome: "fim das maiúsculas sobrando", padrao: /(?<=\{\{\p{L}+)\$(?!\p{L})/uy, tinta: "", conferir: "“$” sobrando depois da palavra em maiúsculas" },
  // Ordinal: o número seguido de íoá/ío (2ío → 2º, 1ía → 1ª). Com espaço antes ("1 ío"), o
  // braille está errado, mas a tinta é a mesma; vai para a conferência.
  { nome: "ordinal", padrao: /(?<=\d)í([oa])(?!\p{L})/uy, tinta: (m) => (m[1] === "o" ? "º" : "ª") },
  { nome: "ordinal separado", padrao: /(?<=\d) í([oa])(?!\p{L})/uy, tinta: (m) => (m[1] === "o" ? "º" : "ª"), conferir: "ordinal separado do número no braille (1 ío): confira o texto" },
  // Ponto entre algarismos digitado com ' (a cela do ponto): CDD-372'89 → 372.89.
  { nome: "ponto entre algarismos", padrao: /(?<=\d)'(?=\d)/y, tinta: ".", conferir: "ponto entre algarismos digitado com ' (372'89 → 372.89)" },
  {
    nome: "número em letras",
    padrao: /#([a-j]+)/y,
    tinta: (m) => [...m[1]].map((letra) => DIGITO_DA_LETRA[letra]).join(""),
    conferir: "número digitado em braille (# + letras) convertido em algarismos",
  },
  { nome: "maiúsculas na palavra", padrao: /\{\{(\p{L}+)/uy, tinta: (m) => m[1].toUpperCase() },
  { nome: "maiúscula", padrao: /\{(\p{L})/uy, tinta: (m) => m[1].toUpperCase() },
  // A lacuna sai sempre com cinco traços; um sexto ponto é o ponto final da frase (...... → _____.).
  { nome: "linha para completar", padrao: /\.{5}/y, tinta: "_____" },
  { nome: "igual a completar", padrao: /=\.\.\.(?!\.)/y, tinta: "=___" },
  { nome: "travessão", padrao: /(?<!-)--(?!-)/y, tinta: "—" },
  // "–" ou "—" digitado (colado do Word): o Braille Fácil faz o travessão (⠤⠤). Entre
  // espaços, na tinta é o travessão; entre algarismos fica "–" (o menos do livro), e a revisão
  // avisa que o braille saiu com travessão.
  { nome: "travessão digitado", padrao: /(?<=\s|^)[–—](?=\s|$)/y, tinta: "—" },
  // Colado na palavra seguinte, depois de espaço (": –At six o'clock"): também é travessão.
  { nome: "travessão digitado antes da palavra", padrao: /(?<=\s|^)[–—](?=\p{L})/uy, tinta: "—" },
  // "~&" é o "e" comercial (EDM: "como: @ # $ % * ~&.").
  { nome: "e comercial", padrao: /~&(?!\p{L})/uy, tinta: "&" },
  // Aspa simples de abrir do Word entre letras ("It‘s"): é o apóstrofo.
  { nome: "apóstrofo digitado", padrao: /(?<=\p{L})‘(?=\p{L})/uy, tinta: "’" },
  // Menos na conta ("654-100=554"): o livro imprime "–". Só com "=" na conta, para não mexer
  // em CEP, telefone e intervalo.
  { nome: "menos na conta", padrao: /(?<=\d)-(?=\d[\d.,]*\s*=)|(?<==\s*\d[\d.,]*)-(?=\d)/y, tinta: "–" },
  // "N.º 11.556" e "N.o 11.556" (o braille é o mesmo, ⠨⠝⠄⠕): o livro imprime "Nº".
  { nome: "número abreviado", padrao: /(?<![\p{L}.])[Nn]\.[ºo](?=\s*\d)/uy, tinta: (m) => `${m[0][0]}º` },
  // "h:::: Fim da Quarta Parte": o traço do fim da parte sai como dois travessões.
  { nome: "fim da parte", padrao: /(?<=^\s*)h:{2,}(?=\s+\{?fim\b)/iuy, tinta: "——" },
  // 2"2x: o número da direita é um termo algébrico (2x), então vale o × da álgebra (abaixo).
  // (â e í são expoente e índice: 5"10â6 continua sendo conta de números.)
  { nome: "vezes antes de termo", padrao: /(?<=\d)"(?=[\d,]+(?![ÿýâí])\p{L})/uy, tinta: "×" },
  // Decisão da equipe (09/12/2026): o vezes sai "×", como no livro impresso (36,2 cm × 28,6).
  { nome: "vezes", padrao: /(?<=\d)"(?=\d)/y, tinta: "×" },
  // Vezes com espaço: "30 cm "18 cm", "6 " 7 = 42". O mesmo sinal abre aspas, então só depois de
  // número (com ou sem unidade) e antes de número, e se as aspas seguintes também forem vezes
  // ("disse "18 de março"" continua aspas). O versus ({") não conta como aspas.
  {
    nome: "vezes com espaço",
    padrao: /(?<=(?:\d|#[a-j]+)(?:\s?(?:[a-zµ]{1,3}[²³]?|m[²³]))?\s)"(?=\s?(?:\d|#[a-j])(?:[^"]|(?<=\{)")*(?:$|(?<=(?:\d|#[a-j]+)(?:\s?(?:[a-zµ]{1,3}[²³]?|m[²³]))?\s)"\s?(?:\d|#[a-j])))/y,
    tinta: "×",
  },
  // Na álgebra (b"a, 5"x, a"`(b-c`)) o vezes sai "×": com "x", 5"x viraria "5xx", que se
  // confunde com a variável. Os livros revisados de Matemática também usam ×. Palavra entre
  // aspas não casa, porque antes ou depois das aspas vem espaço ou uma palavra inteira.
  // (ÿ e ý são códigos braille, não letras da conta.)
  {
    nome: "vezes na álgebra",
    padrao: /(?<=(?:^|[^\p{L}])(?![ÿý])\p{L}|[\d)])"(?=(?![ÿý])\p{L}(?!(?![ÿý])\p{L})|\d|`?\()/uy,
    tinta: "×",
  },
  { nome: "expoente", padrao: /â(\d+)/y, tinta: (m) => m[1], estilo: ESTILO.sobrescrito },
  { nome: "índice inferior", padrao: /í(\d+)/y, tinta: (m) => m[1], estilo: ESTILO.subscrito },
];

// ── 1b. Lista de símbolos braille ───────────────────────────────────────────────────────────
// A lista que abre os livros traz, em cada linha, o código braille e a descrição. Na tinta, o
// código vira o símbolo em tinta; os sinais que só existem no braille aparecem pelos números
// dos pontos. Uma linha só entra aqui quando começa com o código, seguido de espaço e de uma
// descrição que começa como a da tabela, então o resto do livro não é afetado.
// [código, começo da descrição, tinta, tinta da linha seguinte (continuação da descrição)]
export const LISTA_DE_SIMBOLOS = [
  ["é,", "vírgula", ","],
  ["é;", "ponto e vírgula", ";"],
  ["é:", "dois-pontos", ":"],
  ["é.", "apóstrofo", "’ ."],
  ["é?", "ponto de interrogação", "?"],
  ["é!", "ponto de exclamação", "!"],
  ["é...", "reticências", "..."],
  ["é-", "hífen", "-"],
  ["é--", "travessão", "—"],
  ["õo", "círculo", "•"],
  ["_y", "quadrado", "□"],
  // As duas formas do braille, como na linha da lista ("( ) ou ( )").
  ["ê ã ou ê' ýã", "abre e fecha", "( ) ou ( )"],
  ["á ú ou á' ýú", "abre e fecha", "[ ] ou [ ]"],
  ["~l _,", "abre e fecha chaves", "{ }"],
  ["éý,", "tal que", "/"],
  ['é"', "abre e fecha aspas", "“ ”"],
  ['éý"', "abre e fecha aspas simples", "‘ ’"],
  ["é*", "asterisco", "*"],
  ["ç", '"e" comercial', "&"],
  ["éý,", "barra", "/"],
  ["é_", "barra vertical", "|"],
  ["éÿ", "barra no contexto informático", "/"],
  ["é~'", "barra invertida", "\\"],
  [":o", "seta para a direita", "→"],
  ["õ:", "seta para a esquerda", "←"],
  ["õ:o", "seta de duplo sentido", "↔"],
  ["ý?", "seta para cima", "↑"],
  ["l", "seta para baixo", "↓"],
  ["éû", "arroba", "@"],
  ["é^e", "euro", "€"],
  ["é$", "cifrão", "$"],
  ["_}", "por cento", "%"],
  ["_}}", "por mil", "‰"],
  ["ss", "parágrafo", "§"],
  ["é!", "mais", "+"],
  ["é-", "menos", "-"],
  ['é" ou é.', "multiplicado por", "x ou ."],
  ["éÿ", "dividido por", "÷"],
  ["éÿ ou é~ÿ", "traço de fração", "─ ou /"],
  ["é=", "igual a", "="],
  ["éo", "maior que", ">"],
  ["éõ", "menor que", "<"],
  ['éý"', "polegada", "″"],
  ["é}", "grau", "°"],
  ["ü", "minuto", "′"],
  ["üü", "segundo", "″"],
  ["#k", "hashtag", "#"],
  ['{"', "versus", "x"],
  ["{õ", "estrela", "★"],
  ["w,", "cruz latina", "✝"],
  ["õow,", "sexo feminino", "♀"],
  ["õo:o", "sexo masculino", "♂"],
  ["õoÿh", "transgênero", "⚧"],
  ["`(R`)", "marca registrada", "®"],
  ["?í", "sinal de verificação", "✓"],
  // Sinais exclusivos da escrita braille: os pontos.
  ["é{", "maiúscula", "(46)"],
  ["é{{", "maiúscula em todas", "(46 46)"],
  ["é~", "minúscula latina", "(5)"],
  ["é$", "restituidor", "(56)"],
  ["#", "número", "(3456)"],
  ["éâ", "expoente", "(16)"],
  ["éí", "índice inferior", "(34)"],
  ["é*", "itálico", "(35)"],
  ["é$*", "variante tipográfica", "(56 35)"],
  ["é~,", "delimitador de contexto", "(52)"],
  ["_`[ _`]", "abre e fecha nota de", "(456 12356)", "(456 23456)"],
  ["? *", "abre e fecha parênteses", "(26 35)"],
];

const SEM_GRIFO = (texto) => texto.replaceAll("*", "").toLowerCase();

// Para cada linha do texto que é uma entrada da lista: { de, ate, tinta } do código e, na linha
// seguinte, o que entra antes da descrição continuada. O desenho da seta para baixo (linhas
// " l" e "^i" em volta da entrada) some da tinta.
function marcarListaDeSimbolos(linhas) {
  const achados = new Map();
  const setas = [];
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const texto = linhas[numero];
    if (texto.length > 120 || texto.trimStart().startsWith("<")) continue;
    const de = texto.length - texto.trimStart().length;
    const resto = texto.slice(de);
    for (const [codigo, descricao, tinta, seguinte] of LISTA_DE_SIMBOLOS) {
      if (!resto.startsWith(codigo)) continue;
      const depois = resto.slice(codigo.length);
      const espacos = depois.length - depois.trimStart().length;
      if (!espacos || !SEM_GRIFO(depois.trimStart()).startsWith(descricao)) continue;
      achados.set(numero, { de, ate: de + codigo.length, tinta });
      if (descricao.startsWith("seta para")) setas.push(numero);
      const proxima = linhas[numero + 1];
      if (seguinte && proxima && /^\s+\S/.test(proxima) && !proxima.trimStart().startsWith("<")) {
        const coluna = proxima.length - proxima.trimStart().length;
        achados.set(numero + 1, { de: coluna, ate: coluna, tinta: `${seguinte}  ` });
      }
      break;
    }
  }
  for (const numero of setas) {
    for (let outra = numero - 2; outra <= numero + 2; outra += 1) {
      if (outra < 0 || outra >= linhas.length || achados.has(outra)) continue;
      const solta = linhas[outra].trim();
      if (solta === "l" || solta === "^i") achados.set(outra, { de: 0, ate: linhas[outra].length, tinta: "" });
    }
  }
  return achados;
}

// Caracteres que, se sobrarem na tinta, são quase sempre código braille sem equivalente.
const SUSPEITOS = /[`~¬{}ýÿû^]/g;

// Tira o lookbehind do começo do padrão, contando os parênteses de dentro dele.
function semLookbehind(fonte) {
  if (!/^\(\?<[!=]/.test(fonte)) return fonte;
  let profundidade = 0;
  let classe = false;
  for (let i = 0; i < fonte.length; i += 1) {
    const caractere = fonte[i];
    if (caractere === "\\") {
      i += 1;
      continue;
    }
    if (classe) {
      if (caractere === "]") classe = false;
      continue;
    }
    if (caractere === "[") classe = true;
    else if (caractere === "(") profundidade += 1;
    else if (caractere === ")") {
      profundidade -= 1;
      if (profundidade === 0) return fonte.slice(i + 1);
    }
  }
  return fonte;
}

const REGRAS_POR_INICIO = new Map();
for (const regra of CODIGOS) {
  // O primeiro caractere possível de cada regra (o vezes começa nas aspas, por causa do lookbehind).
  const fonte = semLookbehind(regra.padrao.source);
  const inicio = fonte.startsWith("\\") ? fonte[1] : fonte[0];
  const iniciais = inicio === "[" ? fonte.slice(1, fonte.indexOf("]")).split("") : [inicio];
  for (const caractere of iniciais) {
    if (!REGRAS_POR_INICIO.has(caractere)) REGRAS_POR_INICIO.set(caractere, []);
    REGRAS_POR_INICIO.get(caractere).push(regra);
  }
}
// "êCã"/"êRã" começam com ê, "<>" com <: o mapa acima pega só o primeiro ramo do padrão.
for (const [caractere, nome] of [["ê", "copyright"], ["ê", "marca registrada"], ["<", "círculo"]]) {
  if (!REGRAS_POR_INICIO.has(caractere)) REGRAS_POR_INICIO.set(caractere, []);
  const regra = CODIGOS.find((item) => item.nome === nome);
  if (!REGRAS_POR_INICIO.get(caractere).includes(regra)) REGRAS_POR_INICIO.get(caractere).push(regra);
}
// Dentro de cada caractere, vale a ordem da tabela (a primeira regra que casa vence).
for (const regras of REGRAS_POR_INICIO.values()) regras.sort((a, b) => CODIGOS.indexOf(a) - CODIGOS.indexOf(b));

// ── 2. Grifo: *texto* ───────────────────────────────────────────────────────────────────────
// Abre um asterisco no começo de palavra seguido de algo que não é espaço nem outro asterisco;
// fecha um no fim de palavra. O par pode atravessar linhas e comandos (o <P> de uma página
// diagramada), mas não uma linha vazia nem um trecho de formatação fixa (<F->, onde * é
// desenho; lá só vale o par na mesma linha). Asterisco sem par fica como está e vai para o
// relatório: na tinta, ele deixaria o resto em itálico.

const LETRA = /[\p{L}\p{N}]/u;
const MAX_LINHAS_GRIFO = 8;

function podeAbrir(texto, coluna) {
  const antes = texto[coluna - 1];
  const depois = texto[coluna + 1];
  if (depois === undefined || /\s/.test(depois) || depois === "*") return false;
  return antes === undefined || (!LETRA.test(antes) && antes !== "*");
}

function podeFechar(texto, coluna) {
  const antes = texto[coluna - 1];
  const depois = texto[coluna + 1];
  if (antes === undefined || /\s/.test(antes) || antes === "*") return false;
  return depois === undefined || (!LETRA.test(depois) && depois !== "*");
}

// Só a linha vazia fecha o grifo: os comandos no meio (o <P> da página, <R±>, <54>...) não
// interrompem o texto, e o livro diagramado parte frases entre páginas.
function fimDeParagrafo(linha) {
  return !linha.trim();
}

const ehComando = (linha) => linha.trimStart().startsWith("<");

// Os pares de grifo do texto: `abre` e `fecha` são as marcas ({ linha, de, ate }, com o "$"
// quando é o grifo duplo "$*"); o grifado fica entre abre.ate e fecha.de. `ignorar` são os
// trechos da lista de símbolos, onde o "*" é o próprio símbolo. Serve à tinta e ao editor.
export function parearGrifos(linhas, fixas = [], ignorar = new Map()) {
  const pares = [];
  const avisos = [];
  const usados = new Set();
  // Primeiro os grifos duplos de cada linha, para o grifo de fora (que pode abrir na linha de
  // cima) já saber pular os asteriscos deles.
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const texto = linhas[numero];
    if (!texto.includes("$*") || texto.trimStart().startsWith("<")) continue;
    // Grifo duplo escrito como *$*Design$**: grifo e variante tipográfica juntos. As marcas
    // inteiras ("*$*" e "$**") abrem e fecham um par só, duplo.
    for (const duplo of texto.matchAll(/\*\$\*(?=\S)(?:.*?\S)\$\*\*/g)) {
      const de = duplo.index;
      const fim = de + duplo[0].length;
      pares.push({ abre: { linha: numero, de, ate: de + 3 }, fecha: { linha: numero, de: fim - 3, ate: fim }, duplo: true });
      for (const coluna of [de, de + 2, fim - 2, fim - 1]) usados.add(`${numero}:${coluna}`);
    }
    // Grifo duplo dentro do grifo: "*O $*clown$* é uma interpretação...*". O "$*" abre e o
    // "$*" seguinte da linha fecha; o grifo de fora pula os dois.
    for (const dentro of texto.matchAll(/\$\*(?=[^\s*$])(?:[^*]*?[^\s$*])\$\*/g)) {
      const de = dentro.index;
      const fim = de + dentro[0].length;
      if (usados.has(`${numero}:${de + 1}`) || usados.has(`${numero}:${fim - 1}`)) continue;
      pares.push({ abre: { linha: numero, de, ate: de + 2 }, fecha: { linha: numero, de: fim - 2, ate: fim }, duplo: true });
      usados.add(`${numero}:${de + 1}`);
      usados.add(`${numero}:${fim - 1}`);
    }
  }
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const texto = linhas[numero];
    if (!texto.includes("*") || texto.trimStart().startsWith("<")) continue;
    // No <F-> o asterisco costuma ser desenho: só vale o grifo aberto e fechado na mesma
    // linha, e o que sobra fica como está, sem aviso.
    const fixa = fixas[numero];
    const codigo = ignorar.get(numero);
    // O "*" que fecha parênteses auxiliares (?b"a*) não é grifo.
    const auxiliares = new Set([...texto.matchAll(AUXILIAR_FECHO)].map((achado) => achado.index + achado[0].length - 1));
    for (let coluna = texto.indexOf("*"); coluna >= 0; coluna = texto.indexOf("*", coluna + 1)) {
      if (usados.has(`${numero}:${coluna}`)) continue;
      if (codigo && coluna >= codigo.de && coluna < codigo.ate) continue;
      if (auxiliares.has(coluna)) continue;
      // "Edito?*ra": "?*" no meio da palavra são os parênteses auxiliares vazios, não um grifo.
      // Já "*O que é vida?*" fecha o grifo depois da interrogação.
      if (texto[coluna - 1] === "?" && LETRA.test(texto[coluna + 1] || "")) continue;
      // "`*" é a multiplicação (2`*3), não grifo.
      if (texto[coluna - 1] === "`") continue;
      // Asterisco colado (erro de digitação no texto): "e*stábulo*" abre no meio da palavra,
      // "*legislação*trabalhista" fecha grudado na palavra seguinte. Quando o par está na mesma
      // linha, o grifo vale assim mesmo, e o trecho vai para a conferência.
      let colado = null;
      if (!podeAbrir(texto, coluna)) {
        // "**" e "***" são asteriscos de verdade, por exemplo a nota (**).
        if (fixa || texto[coluna - 1] === "*" || texto[coluna + 1] === "*") continue;
        const fechoColado = LETRA.test(texto[coluna - 1] || "") && LETRA.test(texto[coluna + 1] || "") ? fechoNaLinha(texto, coluna + 1) : null;
        if (fechoColado == null) {
          avisos.push({ linha: numero, coluna, tipo: "grifo", texto: "asterisco sem par: ficou como “*”" });
          continue;
        }
        colado = "o “*” que abre o grifo está no meio da palavra";
        // Sufixo curto grifado no fim da palavra ("reli*able*", "fear*ful*", no inglês): é de
        // propósito, como o prefixo.
        if (/^\p{L}{1,4}\*(?!\p{L})/u.test(texto.slice(coluna + 1))) colado = null;
      }
      let fecho = procurarFecho(linhas, fixas, numero, coluna + 1, usados);
      // Antes do fecho normal, na mesma linha, um "*" torto (colado ou com espaço antes) que
      // só pode ser o fecho deste grifo.
      const torto = fixa ? null : fechoTorto(texto, coluna + 1, usados, numero);
      if (torto && (!fecho || fecho.linha > numero || fecho.coluna > torto.coluna)) {
        fecho = { linha: numero, coluna: torto.coluna, espaco: torto.espaco, colado: torto.colado };
        colado = colado || torto.motivo;
        // Uma letra só ou um prefixo curto grifado ("(*r*ed)", "*dis*honest", "*un*friendly", no
        // inglês) é de propósito: sem aviso e sem espaço.
        if (torto.colado && torto.coluna - coluna <= 4 && !colado.includes("abre")) colado = null;
      }
      if (!fecho) {
        if (!fixa) avisos.push({ linha: numero, coluna, tipo: "grifo", texto: "grifo aberto e não fechado: o “*” ficou como está" });
        continue;
      }
      if (colado) {
        const palavra = texto.slice(Math.max(0, texto.lastIndexOf(" ", coluna) + 1), fecho.linha === numero ? texto.indexOf(" ", fecho.coluna) < 0 ? texto.length : texto.indexOf(" ", fecho.coluna) : texto.length);
        avisos.push({ linha: numero, coluna, tipo: "grifo", texto: `confira o grifo em “${palavra}”: ${colado}` });
      }
      usados.add(`${fecho.linha}:${fecho.coluna}`);
      const duplo = texto[coluna - 1] === "$";
      const fechaDuplo = duplo && linhas[fecho.linha][fecho.coluna - 1] === "$";
      pares.push({
        abre: { linha: numero, de: duplo ? coluna - 1 : coluna, ate: coluna + 1 },
        // O espaço antes do fecho torto some junto; o fecho colado entre duas palavras vira o
        // espaço que faltava ("*legislação*trabalhista"), menos na letra grifada ("(*r*ed)").
        fecha: { linha: fecho.linha, de: fechaDuplo ? fecho.coluna - 1 : fecho.espaco ?? fecho.coluna, ate: fecho.coluna + 1,
          troca: fecho.colado && fecho.coluna - coluna > 4 ? " " : undefined },
        duplo,
        meio: asteriscosDoMeio(linhas, numero, coluna, fecho, usados),
      });
      // Grifo de várias palavras com o "*" repetido antes da última ("*site de *penpals*"): o do
      // meio é marca do grifo, sai da tinta, e o trecho vai para a conferência.
      const meio = pares.at(-1).meio;
      if (meio.length) {
        avisos.push({ linha: meio[0].linha, coluna: meio[0].coluna, tipo: "grifo", texto: "grifo de várias palavras com “*” também antes da última palavra: esse “*” saiu da tinta" });
      }
      // Fechou mais adiante: o resto desta linha já está dentro do grifo.
      coluna = fecho.linha === numero ? fecho.coluna : texto.length;
    }
  }
  return { pares, avisos };
}

// Os trechos que a tinta manda para a conferência por causa dos códigos (número digitado em
// braille, trema separado, transcrição fonética...): a revisão do livro também os aponta.
export function conferenciasDosCodigos(linhas, fixas = []) {
  return marcarTexto(linhas, fixas).avisos.filter((aviso) => aviso.tipo === "codigo");
}

// Os "*" que abrem palavra (espaço antes, letra depois) entre o "*" que abre o grifo e o que
// fecha: no grifo de várias palavras, marcam a última palavra.
function asteriscosDoMeio(linhas, numero, coluna, fecho, usados) {
  const meio = [];
  for (let atual = numero; atual <= fecho.linha; atual += 1) {
    const texto = linhas[atual];
    const de = atual === numero ? coluna + 1 : 0;
    const ate = atual === fecho.linha ? fecho.coluna : texto.length;
    for (let c = texto.indexOf("*", de); c >= 0 && c < ate; c = texto.indexOf("*", c + 1)) {
      if (usados.has(`${atual}:${c}`) || texto[c - 1] === "$" || texto[c + 1] === "*" || texto[c - 1] === "*") continue;
      if (/\s/.test(texto[c - 1] ?? " ") && LETRA.test(texto[c + 1] || "")) meio.push({ linha: atual, coluna: c });
    }
  }
  return meio;
}

// ── 3. Marcação do texto inteiro ────────────────────────────────────────────────────────────
// Para cada linha do texto: `saida[c]` é o que o caractere da coluna c vira na tinta (o código
// inteiro fica na primeira coluna dele, as outras viram ""), `estilo[c]` é o estilo.
// Linhas sem nada a mudar ficam null.

function marcarTexto(linhas, fixas) {
  const lista = marcarListaDeSimbolos(linhas);
  const saida = new Array(linhas.length).fill(null);
  const estilo = new Array(linhas.length).fill(null);
  const avisos = [];
  const garantir = (numero) => {
    if (!saida[numero]) {
      saida[numero] = Array.from({ length: linhas[numero].length }, (_, coluna) => linhas[numero][coluna]);
      estilo[numero] = new Uint8Array(linhas[numero].length);
    }
  };

  // Grifo primeiro: os asteriscos (e o "$" do grifo duplo) somem e o que fica entre eles
  // ganha o estilo.
  const grifos = parearGrifos(linhas, fixas, lista);
  avisos.push(...grifos.avisos);
  for (const par of grifos.pares) {
    for (const { linha, coluna } of par.meio || []) {
      garantir(linha);
      saida[linha][coluna] = "";
    }
    for (const marca of [par.abre, par.fecha]) {
      garantir(marca.linha);
      for (let c = marca.de; c < marca.ate; c += 1) saida[marca.linha][c] = "";
      if (marca.troca) saida[marca.linha][marca.de] = marca.troca;
    }
    for (let atual = par.abre.linha; atual <= par.fecha.linha; atual += 1) {
      garantir(atual);
      const de = atual === par.abre.linha ? par.abre.ate : 0;
      const ate = atual === par.fecha.linha ? par.fecha.de : linhas[atual].length;
      const marca = par.duplo ? ESTILO.italico : ESTILO.grifo;
      for (let c = de; c < ate; c += 1) estilo[atual][c] |= marca;
    }
  }

  // Num endereço da internet, o "~" é a translineação (o ponto onde o braille pode partir o
  // endereço), não o ñ: some da tinta.
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const texto = linhas[numero];
    if (!texto.includes("~") || texto.trimStart().startsWith("<")) continue;
    for (const endereco of texto.matchAll(/\S*(?:https?:|www\.)\S*/g)) {
      for (let coluna = endereco.index; coluna < endereco.index + endereco[0].length; coluna += 1) {
        // "~," é o delimitador do endereço, que vira < >: fica para a tabela de códigos.
        if (texto[coluna] !== "~" || texto[coluna + 1] === ",") continue;
        garantir(numero);
        saida[numero][coluna] = "";
      }
    }
  }

  // Depois os códigos, em todas as linhas que não são comando.
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const texto = linhas[numero];
    if (texto.trimStart().startsWith("<")) continue;
    for (let coluna = 0; coluna < texto.length; coluna += 1) {
      // Marcas que um passo anterior já tirou: o "~" do endereço e o "*"/"$*" do grifo.
      if (saida[numero] && saida[numero][coluna] === "" && "~*$".includes(texto[coluna])) continue;
      const regras = REGRAS_POR_INICIO.get(texto[coluna]);
      if (!regras) continue;
      for (const regra of regras) {
        if (regra.foraDoDesenho && fixas?.[numero]) continue;
        regra.padrao.lastIndex = coluna;
        const achado = regra.padrao.exec(texto);
        if (!achado) continue;
        const tamanho = achado[0].length;
        if (!tamanho) continue;
        garantir(numero);
        const tinta = typeof regra.tinta === "function" ? regra.tinta(achado, { linhas, numero }) : regra.tinta;
        saida[numero][coluna] = tinta;
        for (let c = coluna + 1; c < coluna + tamanho; c += 1) saida[numero][c] = "";
        if (regra.estilo) for (let c = coluna; c < coluna + tamanho; c += 1) estilo[numero][c] |= regra.estilo;
        if (regra.conferir) {
          avisos.push({ linha: numero, coluna, tipo: "codigo", texto: `${regra.conferir}: “${achado[0]}” → “${tinta}”` });
        }
        coluna += tamanho - 1;
        break;
      }
    }
  }

  // Por último a lista de símbolos: o código inteiro dá lugar ao símbolo em tinta.
  for (const [numero, { de, ate, tinta }] of lista) {
    garantir(numero);
    for (let coluna = de; coluna < ate; coluna += 1) {
      saida[numero][coluna] = "";
      estilo[numero][coluna] = 0;
    }
    if (ate > de) saida[numero][de] = tinta;
    else if (de < linhas[numero].length) saida[numero][de] = tinta + saida[numero][de];
  }
  return { saida, estilo, avisos, lista };
}

// O "*" que fecha o grifo na mesma linha: o primeiro que pode fechar ou, com `colado`, o que
// fica entre duas letras ("*legislação*trabalhista"). Devolve a coluna ou null.
function fechoNaLinha(texto, inicio, colado = false) {
  for (let coluna = texto.indexOf("*", inicio); coluna >= 0; coluna = texto.indexOf("*", coluna + 1)) {
    if (texto[coluna + 1] === "*" || texto[coluna - 1] === "*") return null;
    if (!colado && podeFechar(texto, coluna)) return coluna;
    if (colado && LETRA.test(texto[coluna - 1] || "") && LETRA.test(texto[coluna + 1] || "")) return coluna;
  }
  return null;
}

// `usados` são os asteriscos já pareados (o grifo duplo de dentro): o fecho os pula, e o "*"
// colado num deles ("$**", que fecha os dois grifos) pode fechar.
function procurarFecho(linhas, fixas, numero, inicio, usados = new Set()) {
  let ultima = fixas[numero] ? numero : numero + MAX_LINHAS_GRIFO;
  for (let atual = numero; atual < linhas.length && atual <= ultima; atual += 1) {
    const texto = linhas[atual];
    if (atual > numero && ehComando(texto)) {
      ultima += 1;
      continue;
    }
    if (atual > numero && (fimDeParagrafo(texto) || fixas[atual])) return null;
    for (let coluna = texto.indexOf("*", atual === numero ? inicio : 0); coluna >= 0; coluna = texto.indexOf("*", coluna + 1)) {
      if (usados.has(`${atual}:${coluna}`)) continue;
      const depoisDeOutro = texto[coluna - 1] === "*" && usados.has(`${atual}:${coluna - 1}`);
      if (depoisDeOutro ? !LETRA.test(texto[coluna + 1] || "") && texto[coluna + 1] !== "*" : podeFechar(texto, coluna)) return { linha: atual, coluna };
    }
  }
  return null;
}

// Na mesma linha do "*" que abre, o primeiro "*" seguinte que não é fecho normal mas só pode
// ser fecho: colado entre letras ("(*r*ed)", "*legislação*trabalhista") ou com espaço antes
// ("[*Untitled (Four Cats) *]", "culturais? * Belo"). Devolve a coluna e o motivo.
function fechoTorto(texto, inicio, usados, numero) {
  for (let coluna = texto.indexOf("*", inicio); coluna >= 0; coluna = texto.indexOf("*", coluna + 1)) {
    if (usados.has(`${numero}:${coluna}`)) continue;
    const antes = texto[coluna - 1] || "";
    const depois = texto[coluna + 1] || "";
    if (antes === "*" || depois === "*" || antes === "`") return null;
    if (podeFechar(texto, coluna)) return null;
    if (LETRA.test(antes) && LETRA.test(depois)) return { coluna, colado: true, motivo: "o “*” que fecha o grifo está colado na palavra seguinte (falta espaço?)" };
    if (/\s/.test(antes) && !LETRA.test(depois) && !/\d/.test(depois)) {
      let espaco = coluna;
      while (/\s/.test(texto[espaco - 1] || "")) espaco -= 1;
      return { coluna, espaco, motivo: "há um espaço antes do “*” que fecha o grifo" };
    }
    // Outro "*" que abre (espaço antes, letra depois): o grifo desta linha não fecha aqui.
    if (/\s/.test(antes)) return null;
  }
  return null;
}

// Converte uma string avulsa (o cabeçalho) pela mesma tabela, sem grifo.
function converterAvulso(texto) {
  const { saida } = marcarTexto([texto], [true]);
  return saida[0] ? saida[0].join("") : texto;
}

// ── 4. Largura: a linha não pode passar da margem, senão o Word a quebra e o pareamento acaba ──

function larguraDoCaractere(caractere, estiloDaParte) {
  // Só o negrito alarga a letra; o itálico do grifo duplo mede como o normal.
  const negrito = estiloDaParte & ESTILO.grifo && !(estiloDaParte & ESTILO.italico);
  const codigo = caractere.codePointAt(0);
  const largura = (negrito ? LARGURAS.negritoItalico : LARGURAS.normal).get(codigo)
    ?? (negrito ? LARGURAS.arialNegritoItalico : LARGURAS.arial).get(codigo);
  const base = largura ?? 1000;
  return estiloDaParte & (ESTILO.sobrescrito | ESTILO.subscrito) ? base * 0.65 : base;
}

export function temNaFonte(caractere) {
  return LARGURAS.normal.has(caractere.codePointAt(0));
}

// Em que fonte o caractere vai no .docx: "verdana" (a do texto), "arial" ou "simbolos".
export function fonteDoCaractere(caractere) {
  const codigo = caractere.codePointAt(0);
  if (caractere === " " || LARGURAS.normal.has(codigo)) return "verdana";
  return LARGURAS.arial.has(codigo) ? "arial" : "simbolos";
}

function medir(partes, tamanho) {
  let total = 0;
  let caracteres = 0;
  for (const parte of partes) {
    for (const caractere of parte.texto) {
      total += larguraDoCaractere(caractere, parte.estilo);
      caracteres += 1;
    }
  }
  return { pontos: (total * tamanho) / 1000, caracteres };
}

// Decide quanto apertar a linha (em vigésimos de ponto por caractere) ou, se não bastar,
// que tamanho de fonte usar nela.
function ajustarLargura(partes, formato, util) {
  const { pontos, caracteres } = medir(partes, formato.tamanho);
  if (pontos <= util || !caracteres) return { pontos, condensar: 0, tamanho: formato.tamanho };
  const porCaractere = (pontos - util) / caracteres;
  if (porCaractere <= formato.condensacaoMaxima) {
    return { pontos, condensar: Math.ceil(porCaractere * 20), tamanho: formato.tamanho };
  }
  // Fonte menor e o aperto máximo, em meio ponto (a unidade do Word).
  const aperto = formato.condensacaoMaxima * caracteres;
  let tamanho = formato.tamanho;
  while (tamanho > 8 && (pontos * tamanho) / formato.tamanho - aperto > util) tamanho -= 0.5;
  return { pontos, condensar: formato.condensacaoMaxima * 20, tamanho };
}

// O motor guarda o caractere sem cela como o byte do Windows (0x93 para “, por exemplo).
const CP1252 = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
function legivel(caractere) {
  const codigo = caractere?.codePointAt(0);
  if (codigo >= 0x80 && codigo <= 0x9f) return CP1252[codigo - 0x80];
  return caractere ?? "?";
}

// ── 5. Montagem ─────────────────────────────────────────────────────────────────────────────

function juntarPartes(partes) {
  const juntas = [];
  for (const parte of partes) {
    if (parte.tab) {
      juntas.push({ ...parte });
      continue;
    }
    if (!parte.texto) continue;
    const ultima = juntas[juntas.length - 1];
    if (ultima && !ultima.tab && ultima.estilo === parte.estilo) ultima.texto += parte.texto;
    else juntas.push({ ...parte });
  }
  return juntas;
}

// A tinta de uma faixa de texto: o que está fora dos trechos (espaços de recuo e centralização,
// hífen do corte) vem da própria faixa; o que está dentro vem do texto, já convertido.
function partesDaFaixa(faixa, linhas, marcado, cobertos) {
  const partes = [];
  let ponteiro = 0;
  for (const trecho of faixa.trechos || []) {
    if (trecho.coluna > ponteiro) partes.push({ texto: faixa.tinta.slice(ponteiro, trecho.coluna), estilo: 0 });
    const saida = marcado.saida[trecho.linha];
    const estilo = marcado.estilo[trecho.linha];
    const texto = linhas[trecho.linha];
    for (let coluna = trecho.de; coluna < trecho.ate; coluna += 1) {
      cobertos[trecho.linha][coluna] = 1;
      const pedaco = saida ? saida[coluna] : texto[coluna];
      if (!pedaco) continue;
      partes.push({ texto: pedaco === "\t" ? "    " : pedaco, estilo: estilo ? estilo[coluna] : 0 });
    }
    ponteiro = trecho.fim;
  }
  if (ponteiro < faixa.tinta.length) {
    // O hífen do corte dentro de um grifo sai grifado também.
    const resto = faixa.tinta.slice(ponteiro);
    const anterior = partes[partes.length - 1];
    const grifo = resto === "-" && anterior ? anterior.estilo & (ESTILO.grifo | ESTILO.italico) : 0;
    partes.push({ texto: resto, estilo: grifo });
  }
  return juntarPartes(partes);
}

// ── 6. Ajustes de diagramação da tinta ──────────────────────────────────────────────────────
// O braille centraliza, separa e faz o pontilhado do sumário com celas; na tinta, com a
// Verdana (que não é monoespaçada), isso vira parágrafo centralizado, traço e tabulação.

const textoDas = (partes) => partes.map((parte) => parte.texto || "").join("");

// As partes entre as posições de e ate do texto (o estilo de cada pedaço é mantido).
function cortarPartes(partes, de, ate) {
  const saida = [];
  let posicao = 0;
  for (const parte of partes) {
    if (parte.tab) continue;
    const fim = posicao + parte.texto.length;
    const inicio = Math.max(de, posicao);
    const final = Math.min(ate, fim);
    if (final > inicio) saida.push({ ...parte, texto: parte.texto.slice(inicio - posicao, final - posicao) });
    posicao = fim;
  }
  return saida;
}

function semEspacosNasPontas(partes) {
  const texto = textoDas(partes);
  const de = texto.length - texto.trimStart().length;
  const ate = texto.trimEnd().length;
  return cortarPartes(partes, de, ate);
}

// Linha separadora: só ":" (e "•"). Cada par de ":" vira um travessão (a cela tem metade da
// largura do travessão na Verdana); o enfeite ":•:•:" troca cada ":" por um travessão.
// O enfeite pode vir como ":•:•:", ":●:●:" ou ":wr:wr:" (o círculo digitado em braille).
function separador(texto) {
  const miolo = texto.trim();
  if (!/^(?::|•|●|wr)+$/.test(miolo) || (miolo.match(/:/g) || []).length < 3) return null;
  const enfeite = miolo !== ":".repeat(miolo.length);
  const tinta = enfeite ? miolo.replaceAll(":", "—").replace(/wr|●/g, "•") : "—".repeat(Math.ceil(miolo.length / 2));
  return { tinta, centro: /^ {2,}/.test(texto) || enfeite };
}

// Sumário: "Título :::::::: 12" vira o título, a tabulação com pontilhado e o número.
const PONTILHADO = /^(.*?[^\s:])\s*:{3,}\s*(\S{1,8})\s*$/;
// Entrada comprida, com só dois pontos de pontilhado ("Quando os sons viram arte :: 85"):
// só com espaço dos dois lados e o número da página no fim.
const PONTILHADO_CURTO = /^(.*?[^\s:])\s+::\s+(\d{1,4}|[ivxlcdm]{1,6})\s*$/i;

// Linha que já está no meio da linha braille (centralizada à mão com espaços, no <F->): a
// folga da esquerda e a da direita diferem em até 2 celas.
function noMeio(faixa, colunas) {
  const celas = faixa.braille || [];
  if (!colunas || !celas.length) return false;
  let esquerda = 0;
  while (esquerda < celas.length && celas[esquerda].tipo === "espaco") esquerda += 1;
  return esquerda >= 4 && esquerda < celas.length && Math.abs(esquerda - (colunas - celas.length)) <= 2;
}

function diagramar(partes, faixa, colunas) {
  const texto = textoDas(partes);
  const corte = separador(texto);
  if (corte) return { partes: [{ texto: corte.tinta, estilo: 0 }], alinhar: corte.centro ? "centro" : null };
  if (faixa.centro || noMeio(faixa, colunas)) return { partes: semEspacosNasPontas(partes), alinhar: "centro" };
  const sumario = texto.match(PONTILHADO) || texto.match(PONTILHADO_CURTO);
  if (sumario) {
    const titulo = sumario[1];
    const numero = sumario[2];
    const inicioNumero = texto.trimEnd().length - numero.length;
    return {
      partes: [...cortarPartes(partes, 0, titulo.length), { texto: "", estilo: 0, tab: "pontilhado" }, ...cortarPartes(partes, inicioNumero, inicioNumero + numero.length)],
      alinhar: null,
    };
  }
  return { partes, alinhar: null };
}

// ── 7. Desenhos no <F-> ─────────────────────────────────────────────────────────────────────
// No braille, moldura, tabela, reta numérica e figuras são desenhadas com celas. A tinta tem de
// ficar no mesmo lugar, cela a cela. Cada trecho <F-> é lido inteiro e cai num de dois modos:
//
// grade  O trecho tem linha de moldura (":" com cantos e junções) e nenhum código de desenho
//        livre: tabela, quadro, reta numérica. Cada cela vira um caractere em Consolas. A linha
//        de moldura vira traço contínuo, e cada canto ou junção é escolhido pelo desenho da
//        cela (⠖ ⠲ descem, ⠓ ⠚ sobem, ⠗ ⠺ sobem e descem) e pelos vizinhos: ┌ ┬ ┐ ├ ┼ ┤ └ ┴ ┘.
//        Nas outras linhas, "l" e "_" que caem debaixo de uma junção viram │; o texto fica onde
//        está no braille (o sinal de maiúscula vira um espaço antes da letra).
//
// celas  O trecho tem códigos de desenho livre (ý ^ ~ û ¬ ¨ é…: círculo, triângulo, ângulo,
//        transferidor). Cada cela vira a própria cela braille, menos os rótulos (letra
//        maiúscula, número, grau), que saem em tinta, cada caractere na largura de uma cela.
//        Linha com palavra (legenda dentro do <F->) continua texto comum.

// Na linha de moldura, "l" e "_" nas pontas ("l::::ÿ::::_", a linha que divide a tabela) são
// os lados da caixa: ├ e ┤.
const HASTES = { "!": [false, true], "ÿ": [false, true], h: [true, false], j: [true, false], r: [true, true], w: [true, true], l: [true, true], _: [true, true] };
const CAIXA = {
  "0101": "┌", "1001": "┐", "0110": "└", "1010": "┘", "0111": "├", "1011": "┤",
  "1101": "┬", "1110": "┴", "1111": "┼", "0011": "│", "0010": "│", "0001": "│",
};

// Linha só de moldura: ":" com cantos e junções, podendo ter várias caixas lado a lado.
function ehLinhaDeMoldura(texto) {
  const limpo = texto.trim();
  if ((limpo.match(/:/g) || []).length < 2) return false;
  if (/^[!ÿhjrw: ]+$/.test(limpo) && /[!ÿhjrw]/.test(limpo)) return true;
  return /^[!ÿhjrwl_: ]+$/.test(limpo) && limpo.split(/\s+/).every(pedacoDeMoldura);
}

// Pedaço de moldura: ":" com cantos e junções ("!::::ÿ", "h::j"), ou a divisória "l::::_" /
// "l::ÿ::_" com os lados da caixa nas pontas. "_::_" sozinho é a chave da reta, não moldura.
function pedacoDeMoldura(pedaco) {
  if ((pedaco.match(/:/g) || []).length < 2) return false;
  if (/^l[!ÿhjrw:]*_$/.test(pedaco)) return true;
  return /^[!ÿhjrw:]+$/.test(pedaco) && /[!ÿhjrw]/.test(pedaco);
}

// Colunas do texto que são moldura: um pedaço entre espaços só de ":" e cantos, com dois ":"
// ou mais e algum canto. Serve também à caixa dentro de caixa ("l !:::ÿ !:::ÿ _").
function colunasDeMoldura(texto) {
  const colunas = new Set();
  for (const achado of texto.matchAll(/(?<=^|\s)[!ÿhjrwl_:]+(?=\s|$)/g)) {
    if (!pedacoDeMoldura(achado[0])) continue;
    for (let c = achado.index; c < achado.index + achado[0].length; c += 1) colunas.add(c);
  }
  return colunas;
}

// O texto sem os pedaços de moldura (para ver se sobra código de desenho livre).
function semMoldura(texto) {
  const colunas = colunasDeMoldura(texto);
  return [...texto].map((caractere, c) => (colunas.has(c) ? " " : caractere)).join("");
}

function linhaDeMoldura(texto) {
  const limpo = texto.trimEnd();
  const liga = (caractere) => caractere !== undefined && caractere !== " ";
  return [...limpo].map((caractere, i) => {
    if (caractere === " ") return " ";
    if (caractere === ":") return "─";
    const [sobe, desce] = HASTES[caractere];
    const chave = [liga(limpo[i - 1]), liga(limpo[i + 1]), sobe, desce].map((v) => (v ? 1 : 0)).join("");
    return CAIXA[chave] || "─";
  }).join("");
}

// Celas de moldura da faixa: Map cela → caractere ("!", ":", "ÿ"…).
function quadroDaFaixa(faixa, linhas) {
  const colunas = colunasDeMoldura(linhas[faixa.linha] || "");
  const quadro = new Map();
  (faixa.braille || []).forEach((cela, k) => {
    const origem = cela.fonte;
    if (origem && origem.linha === faixa.linha && colunas.has(origem.de)) quadro.set(k, linhas[origem.linha][origem.de]);
  });
  return quadro;
}

// Celas onde a moldura tem haste para baixo ("desce") ou para cima ("sobe").
function hastesDoQuadro(quadro, sentido) {
  const colunas = new Set();
  for (const [k, caractere] of quadro) if (HASTES[caractere]?.[sentido === "desce" ? 1 : 0]) colunas.add(k);
  return colunas;
}

// A linha cela a cela, em texto de tinta. `colunas` são as celas onde passam as linhas
// verticais ("l" e "_" ali viram │); `quadro`, as celas de moldura (caixa dentro da linha).
// "_::_" solto (a chave de "1 unidade" na reta) vira └──┘.
function linhaDeConteudo(faixa, linhas, marcado, colunas, quadro = new Map()) {
  return unidadesDaFaixa(faixa, linhas, marcado, (k, original) => {
    if (quadro.has(k)) {
      const caractere = quadro.get(k);
      if (caractere === ":") return "─";
      const [sobe, desce] = HASTES[caractere];
      return CAIXA[[quadro.has(k - 1), quadro.has(k + 1), sobe, desce].map((v) => (v ? 1 : 0)).join("")] || "─";
    }
    return colunas.has(k) && (original === "l" || original === "_") ? "│" : null;
  }).map((unidade) => unidade.c).join("").trimEnd()
    .replace(/_(:+)_/g, (_, meio) => `└${"─".repeat(meio.length)}┘`);
}

// Percorre as celas da faixa e devolve uma unidade por cela: { c, tipo }. `especial` pode
// trocar a cela por um caractere (a │ da tabela). `rotulo(fonte)` diz se a cela é de um rótulo
// (modo celas); sem ele, toda cela com texto sai como tinta (modo grade).
function unidadesDaFaixa(faixa, linhas, marcado, especial = () => null, rotulo = null) {
  const celas = faixa.braille || [];
  const unidades = [];
  let fila = "";
  for (let k = 0; k < celas.length; k += 1) {
    const cela = celas[k];
    const fonte = cela.fonte;
    const mesma = (outra) => outra?.fonte && fonte && outra.fonte.linha === fonte.linha && outra.fonte.de === fonte.de;
    const original = fonte ? linhas[fonte.linha].slice(fonte.de, fonte.ate) : "";
    const troca = especial(k, original);
    if (troca) {
      unidades.push({ c: troca, tipo: "tinta", fixa: true });
      fila = "";
      continue;
    }
    if (cela.tipo === "espaco") {
      unidades.push({ c: rotulo ? "⠀" : " ", tipo: "vazia" });
      fila = "";
      continue;
    }
    if (rotulo && !rotulo(fonte)) {
      unidades.push({ c: unicodeDaCela(cela.dots), tipo: "braille" });
      fila = "";
      continue;
    }
    if (!mesma(celas[k - 1])) {
      // Começa um caractere do texto: o que ele vira na tinta entra na fila.
      if (fonte) {
        const convertida = marcado.saida[fonte.linha];
        fila += convertida ? convertida.slice(fonte.de, fonte.ate).join("") : original;
      } else fila += " ";
    }
    let restantes = 1;
    while (mesma(celas[k + restantes])) restantes += 1;
    if (fila.length >= restantes) {
      unidades.push({ c: fila[0], tipo: "tinta" });
      fila = fila.slice(1);
    } else unidades.push({ c: rotulo ? "⠀" : " ", tipo: "vazia", sinal: true });
  }
  // A cela que sobra do sinal (de maiúscula, de número, de caixa alta) vira um espaço no começo
  // do pedaço de texto: " Política", " -5", "  ABC", e não "P olítica", "- 5", "ABC  ".
  // No desenho em celas o rótulo fica onde começa no braille ("90° C" não vira " 90°C"); só
  // o sinal de menos leva o espaço para antes dele.
  if (rotulo) {
    for (let i = 1; i < unidades.length; i += 1) {
      if (unidades[i].sinal && unidades[i - 1].tipo === "tinta" && unidades[i - 1].c === "-") {
        [unidades[i - 1], unidades[i]] = [unidades[i], unidades[i - 1]];
      }
    }
    return unidades;
  }
  const arrumadas = [];
  let inicio = 0;
  for (const unidade of unidades) {
    if (unidade.sinal) arrumadas.splice(inicio, 0, unidade);
    else {
      arrumadas.push(unidade);
      if (unidade.tipo !== "tinta" || unidade.fixa) inicio = arrumadas.length;
    }
  }
  // Depois do último traço ou │ da linha nada precisa ficar alinhado: o espaço do sinal sai
  // ("└─── Fim da Sexta Parte", e não "Fim da  Sexta  Parte").
  // Só quando depois dele vem palavra: rótulo de reta ou número de tabela segue alinhado.
  let ultimaFixa = -1;
  arrumadas.forEach((unidade, i) => { if (unidade.fixa) ultimaFixa = i; });
  if (ultimaFixa < 0 || !/\p{L}{3}/u.test(arrumadas.slice(ultimaFixa + 1).map((unidade) => unidade.c).join(""))) return arrumadas;
  return arrumadas.filter((unidade, i) => !(unidade.sinal && i > ultimaFixa));
}

// Rótulos de um desenho livre, por coluna da linha do texto: maiúscula ({a ou A), número
// (#ab, 60, -3, 2,5), grau (60}, 60°).
function rotulosDaLinha(texto) {
  const marcas = new Uint8Array(texto.length);
  for (const achado of texto.matchAll(/#[a-j]+|-?\d+(?:[.,]\d+)*(?:°|\})?|\{\{?[a-zà-ú]|(?<![\p{L}])[A-ZÀ-Ý](?![a-zà-ú]{2})|°/gu)) {
    for (let c = achado.index; c < achado.index + achado[0].length; c += 1) marcas[c] = 1;
  }
  return marcas;
}

// Código de desenho livre numa linha que não é de moldura: ý û ÿ ^ ~ ¬ ¨ @ `, uma vogal
// acentuada sozinha (í, â: lados de triângulo) ou "éé…" (linha cheia).
// Também os pontos sobre uma reta: "<>" (círculo), "*aa?" e "e''i" (ponto desenhado).
const CODIGO_DE_DESENHO = /[ýûÿ^~¬¨@`]|(?:^|\s)[âíîóõéàèìòù](?=\s|$)|é{3,}|<>|\*[a-z]{1,3}\?|''/;

// Palavra de verdade: quatro letras ou mais, sem código de desenho grudado ("*iccce?" é o
// topo de um octógono), sem a mesma letra três vezes seguidas e com no máximo uma das letras
// acentuadas que os desenhos usam como cela (â í î ó õ ý ÿ û). "Tarefas" é palavra.
function temPalavra(texto) {
  // Questão, alternativa ou fala com travessão ("1. O que é", "-- Use o que") é texto.
  if (/^\s*(\d+\.|[a-h]\)|--)\s+\p{L}/u.test(texto)) return true;
  // Rótulo sozinho na linha: a alternativa ("a)") ou o nome com maiúscula ("Sol.", "Lua.").
  if (/^\s*(?:[a-h]\)|\p{Lu}\p{Ll}{2,}[.:]?)\s*$/u.test(texto)) return true;
  // Maiúscula ("{"), caixa alta ("{{") e grifo ("*", "$") grudados na frente não contam.
  // A palavra composta conta pelas partes ("{centro-{oeste").
  const pedacos = texto.split(/\s+|-(?=\{?\p{L})/u).map((pedaco) => pedaco.replace(/^[("“{*$]+/, ""));
  // Palavra tem vogal: "lwrl" e "cgq" são desenho.
  const vogal = /[aeiouáéêôãàü]/i;
  // "éé" e "wrwr" (a mesma cela ou o mesmo par repetido) são desenho, não palavra.
  const palavras = pedacos.filter((pedaco) => /^\p{L}{2,}[.,;:!?]?$/u.test(pedaco) && !/[âíîóõýÿû]/.test(pedaco) && vogal.test(pedaco) && !/^(\p{L}{1,2})\1+$/u.test(pedaco));
  if (palavras.length >= 2) return true;
  return pedacos.some((pedaco) => {
    const limpo = pedaco.replace(/[.,;:!?)]+$/, "");
    if (!/^\p{L}{4,}$/u.test(limpo) || /(\p{L})\1\1/u.test(limpo) || !vogal.test(limpo)) return false;
    // "ééwrwrwréé": cela cheia dobrada e par repetido são desenho.
    if (/éé/.test(limpo) || (/(\p{L}{2})\1/u.test(limpo) && /(\p{L})\1/u.test(limpo))) return false;
    return (limpo.match(/[âíîóõýÿû]/g) || []).length <= 1;
  });
}

// Na divisória com os lados nas pontas ("l::::ÿ::::_", a linha que separa as linhas da tabela),
// cada junção ganha a ligação com a vertical (│ ou junção) que encosta nela por cima ou por
// baixo: o "ÿ" do meio vira ┼, e não ┬. Só acrescenta ligação, nunca tira; as outras linhas do
// desenho ficam como estão.
const LIGA = { aDireita: "─┌└├┬┴┼", aEsquerda: "─┐┘┤┬┴┼", paraBaixo: "│┌┐├┤┬┼", paraCima: "│└┘├┤┴┼" };
const LADOS_DA_CAIXA = new Map(Object.entries(CAIXA).map(([chave, caractere]) => [caractere, [...chave].map((v) => v === "1")]));
function acertarJuncoes(textos, divisorias) {
  const grade = textos.map((texto) => [...texto]);
  const em = (linha, coluna) => grade[linha]?.[coluna] || " ";
  return grade.map((letras, i) => (!divisorias[i] ? textos[i] : letras.map((caractere, k) => {
    if (!"┌┬┐├┼┤└┴┘".includes(caractere)) return caractere;
    const tinha = LADOS_DA_CAIXA.get(caractere);
    const lados = [
      tinha[0] || LIGA.aDireita.includes(em(i, k - 1)), tinha[1] || LIGA.aEsquerda.includes(em(i, k + 1)),
      tinha[2] || LIGA.paraBaixo.includes(em(i - 1, k)), tinha[3] || LIGA.paraCima.includes(em(i + 1, k)),
    ];
    return CAIXA[lados.map((v) => (v ? 1 : 0)).join("")] || caractere;
  }).join("")));
}

// Adaptação marcada pelo editor antes do <F->: <*** tabela>, <*** cruzadinha>,
// <*** caca-palavras> (com ou sem cedilha). Vale para o trecho <F-> logo abaixo.
const ADAPTACAO = /^<\*{3}\s*(tabela|cruzadinha|cruzadina|cruzada|ca[çc]a[- ]?palavras?)/i;
function adaptacaoDoTrecho(linhas, inicio, primeira) {
  for (let numero = primeira - 1; numero >= 0 && numero >= inicio - 6; numero -= 1) {
    const texto = (linhas[numero] || "").trim();
    if (!texto) continue;
    const achado = texto.match(ADAPTACAO);
    if (achado) {
      const tipo = achado[1].toLowerCase();
      return tipo.startsWith("cruz") ? "cruzadinha" : tipo.startsWith("ca") ? "caca-palavras" : "tabela";
    }
    if (texto.startsWith("<")) continue;
    if (numero < inicio) return null;
  }
  return null;
}

// Caça-palavras sem marca: quatro linhas ou mais, cada uma só de letras soltas separadas por
// espaço ("n m f e r s o o e t s i").
function pareceCacaPalavras(fontes) {
  const cheias = fontes.filter((fonte) => fonte.trim());
  return cheias.length >= 4 && cheias.every((fonte) => /^\s*\p{L}(?: \p{L}){5,}\s*$/u.test(fonte));
}

// A tabela marcada com <*** tabela>, para o Word montar uma tabela de verdade. As colunas são as
// verticais (│) das linhas de conteúdo; cada linha da tabela vai até a divisória de baixo, e cada
// célula leva um parágrafo por linha braille (as linhas de moldura ficam vazias), para a tabela
// ocupar no papel as mesmas linhas que no braille. Sem colunas, ou com texto fora delas, null.
//
// `sempre` (decisão da equipe, 10/12/2026: todo desenho com moldura sai com a moldura de tabela
// do Word, marcado para revisão): a tabela sai mesmo sem a moldura de fora (tabela aberta), com
// o lado do quadro fora do lugar ("│Migração _", o "_" que o sinal de maiúscula empurrou) ou com
// texto fora da moldura (vira uma coluna a mais). `motivos` diz o que foi preciso fazer.
function montarTabela(textos, moldura, sempre = false) {
  const motivos = new Set();
  const bordas = new Set();
  textos.forEach((texto, i) => {
    if (!moldura[i]) [...texto].forEach((caractere, k) => { if (caractere === "│") bordas.add(k); });
  });
  let colunas = [...bordas].sort((a, b) => a - b);
  if (sempre) {
    // Pedaço sem moldura nenhuma (a legenda ou o texto que vêm no mesmo <F->) não é tabela.
    if (!textos.some((texto, i) => moldura[i] || texto.includes("│"))) return null;
    textos = textos.slice();
    // Cantos da moldura de cima e de baixo também marcam colunas (o quadro de uma coluna só).
    textos.forEach((texto, i) => {
      if (moldura[i]) [...texto].forEach((caractere, k) => { if ("┌┐├┤└┘┬┴┼".includes(caractere)) bordas.add(k); });
    });
    colunas = [...bordas].sort((a, b) => a - b);
    const ultima = colunas[colunas.length - 1];
    // Lado do quadro fora do lugar: um "_" ou "l" sozinho logo depois da última coluna.
    if (ultima != null) {
      textos = textos.map((texto, i) => {
        if (moldura[i]) return texto;
        const letras = [...texto];
        const fim = letras.length - 1 - [...letras].reverse().findIndex((caractere) => caractere !== " ");
        if (fim > ultima && fim <= ultima + 2 && /[_l]/.test(letras[fim]) && (letras[fim - 1] ?? " ") === " ") {
          motivos.add("o lado do quadro estava fora do lugar no braille");
          letras[fim] = " ";
          return letras.join("");
        }
        return texto;
      });
    }
    // O texto passa por cima do lado que só a moldura marca (o quadro é mais estreito que o texto
    // no braille): a borda vai para depois do texto.
    const fimDe = (texto) => [...texto].length - 1 - [...texto].reverse().findIndex((caractere) => caractere !== " ");
    if (ultima != null && !textos.some((texto, i) => !moldura[i] && [...texto][ultima] === "│")) {
      const fimDoConteudo = Math.max(-1, ...textos.map((texto, i) => (moldura[i] || !texto.trim() ? -1 : fimDe(texto))));
      if (fimDoConteudo >= ultima) {
        motivos.add("o lado do quadro estava fora do lugar no braille");
        colunas[colunas.length - 1] = fimDoConteudo + 1;
      }
    }
    // Texto antes da primeira ou depois da última coluna: a tabela ganha a borda de fora.
    const ocupadas = textos.map((texto) => [...texto].map((caractere, k) => (caractere === " " ? -1 : k)).filter((k) => k >= 0));
    const comeco = Math.min(...ocupadas.flat());
    const fim = Math.max(...ocupadas.flat());
    if (!Number.isFinite(comeco)) return null;
    const conteudo = (de, ate) => textos.some((texto, i) => !moldura[i] && [...texto].slice(de, ate).join("").trim());
    if (!colunas.length || conteudo(0, colunas[0])) {
      motivos.add(colunas.length && textos.some((texto, i) => moldura[i] && [...texto].slice(0, colunas[0]).join("").trim()) ? "a tabela não tinha a moldura de fora" : "havia texto fora da moldura");
      colunas.unshift(Math.min(comeco - 1, (colunas[0] ?? comeco) - 1));
    }
    if (conteudo(colunas[colunas.length - 1] + 1, Infinity) || colunas.length < 2) {
      motivos.add(textos.some((texto, i) => moldura[i] && [...texto].slice(colunas[colunas.length - 1] + 1).join("").trim()) ? "a tabela não tinha a moldura de fora" : "havia texto fora da moldura");
      colunas.push(Math.max(fim + 1, colunas[colunas.length - 1] + 1));
    }
  }
  if (colunas.length < 2) return null;
  const celulasDa = (texto) => colunas.slice(0, -1).map((coluna, c) => [...texto].slice(coluna + 1, colunas[c + 1]).join("").trim());
  for (const [i, texto] of textos.entries()) {
    if (moldura[i]) continue;
    const letras = [...texto];
    if (letras.slice(0, Math.max(0, colunas[0])).join("").trim() || letras.slice(colunas.at(-1) + 1).join("").trim()) return null;
  }
  const faixas = [];
  let atual = { inicio: 0, conteudo: false };
  textos.forEach((texto, i) => {
    if (moldura[i] && atual.conteudo) {
      faixas.push({ inicio: atual.inicio, fim: i });
      atual = { inicio: i + 1, conteudo: false };
    } else if (!moldura[i]) atual.conteudo = true;
  });
  if (atual.inicio < textos.length) {
    if (faixas.length && !atual.conteudo) faixas.at(-1).fim = textos.length - 1;
    else faixas.push({ inicio: atual.inicio, fim: textos.length - 1 });
  }
  if (!faixas.length) return null;
  return {
    colunas,
    motivos: [...motivos],
    linhas: faixas.map(({ inicio, fim }) => {
      const celulas = colunas.slice(1).map(() => []);
      for (let i = inicio; i <= fim; i += 1) {
        const daLinha = moldura[i] ? celulas.map(() => "") : celulasDa(textos[i]);
        daLinha.forEach((texto, c) => celulas[c].push(texto));
      }
      return { linhasBraille: fim - inicio + 1, celulas };
    }),
  };
}

// Texto de cada linha braille da tabela no .docx: as células daquela linha, separadas por " | "
// (é o que docx.js lê de volta para conferir).
export function textosDaTabela(tabela) {
  const textos = [];
  for (const linha of tabela.linhas) {
    for (let j = 0; j < linha.linhasBraille; j += 1) textos.push(linha.celulas.map((celula) => celula[j] || "").join(" | "));
  }
  return textos;
}

// Faixa → { modo, grupo, texto, unidades? } para as faixas dos desenhos.
// Caixa de celas cheias (⠿): "====" em cima e embaixo, "é" nos lados ("é a) Fake news é").
// Para o desenho, vira a moldura de sempre, caractere por caractere (a cela é a mesma
// quantidade): "!::::ÿ", "l a) Fake news _", "h::::j".
const LINHA_CHEIA = /^\s*={4,}\s*$/;
const LADO_CHEIO = /^(\s*)é(\s.*\s)é(\s*)$/;
function molduraCheia(linhas, numero) {
  const linha = linhas[numero];
  const cheia = (outra) => LINHA_CHEIA.test(linhas[outra] || "");
  const lado = (outra) => LADO_CHEIO.test(linhas[outra] || "");
  if (LINHA_CHEIA.test(linha)) {
    const fim = lado(numero - 1);
    const comeco = lado(numero + 1);
    if (fim === comeco) return linha;
    const [, antes, sinais] = linha.match(/^(\s*)(=+)/);
    return antes + (comeco ? "!" : "h") + ":".repeat(sinais.length - 2) + (comeco ? "ÿ" : "j");
  }
  const m = linha.match(LADO_CHEIO);
  if (!m) return linha;
  let de = numero;
  while (lado(de - 1)) de -= 1;
  let ate = numero;
  while (lado(ate + 1)) ate += 1;
  return cheia(de - 1) && cheia(ate + 1) ? `${m[1]}l${m[2]}_${m[3]}` : linha;
}

// Legenda de desenho em celas ("wr = Amarelo", " éé = Preto"): o código sai nas mesmas celas
// braille do desenho, para o leitor da tinta achar a cor no desenho. Só quando o código
// aparece num desenho em celas até 40 linhas adiante ou atrás.
const LEGENDA = /^\s*([^\s=]{1,4})\s*=\s*\p{Lu}/u;
function legendasEmCelas(faixas, linhas, fixas, marcado, desenhos) {
  const emCelas = new Set();
  for (const [faixa, desenho] of desenhos) if (desenho.modo === "celas") emCelas.add(faixa.linha);
  if (!emCelas.size) return;
  for (const faixa of faixas) {
    if (faixa.tipo !== "texto" || fixas[faixa.linha]) continue;
    const texto = linhas[faixa.linha] || "";
    const m = texto.match(LEGENDA);
    if (!m || /^\p{L}{4,}$/u.test(m[1])) continue;
    const perto = [...emCelas].some((outra) => Math.abs(outra - faixa.linha) <= 40 && semMoldura(linhas[outra]).includes(m[1]));
    if (!perto) continue;
    const de = texto.indexOf(m[1]);
    const ate = de + m[1].length;
    const celas = (faixa.braille || []).filter((cela) => cela.fonte && cela.fonte.linha === faixa.linha && cela.fonte.de >= de && cela.fonte.ate <= ate);
    if (!celas.length) continue;
    const saida = marcado.saida[faixa.linha] || [...texto];
    marcado.saida[faixa.linha] = saida;
    saida[de] = celas.map((cela) => unicodeDaCela(cela.dots)).join("");
    for (let c = de + 1; c < ate; c += 1) saida[c] = "";
    marcado.avisos = (marcado.avisos || []).filter((aviso) => !(aviso.linha === faixa.linha && /\(wr\)/.test(aviso.texto || "")));
  }
}

// Fechamento da parte: a coluna de "l" e, embaixo, "h:::: Fim da Quarta Parte" (o traço em
// ângulo do braille). Dentro ou fora do <F->, sai igual (decisão da equipe, 10/12/2026): cada
// "l" vira "|" e o "h::::" vira "——". Devolve as linhas do fechamento.
const FIM_DA_PARTE = /^\s*h:{2,}\s+\{?fim\b/i;
function linhasDoFechamento(linhas) {
  const fechamento = new Set();
  linhas.forEach((linha, numero) => {
    if (!FIM_DA_PARTE.test(linha)) return;
    fechamento.add(numero);
    const recuo = linha.search(/\S/);
    // Uma cela de diferença no recuo é digitação torta (o primeiro "l" do Comeback começa na
    // margem e os outros um espaço depois): continua sendo a barra.
    for (let acima = numero - 1; acima >= 0 && /^\s*l\s*$/.test(linhas[acima]) && Math.abs(linhas[acima].search(/\S/) - recuo) <= 1; acima -= 1) fechamento.add(acima);
  });
  return fechamento;
}

function desenhosDasFaixas(faixas, linhas, fixas, marcado, fechamento = new Set()) {
  const resultado = new Map();
  const textos = faixas.filter((faixa) => faixa.tipo === "texto");
  // Trecho <F->: do <F-> até o <F+> (cada <F-> começa um trecho novo).
  const regiao = new Array(linhas.length).fill(-1);
  let atual = -1;
  for (let numero = 0; numero < linhas.length; numero += 1) {
    if (!fixas[numero]) atual = -1;
    else if (atual < 0 || /^<f-\s*>/i.test(linhas[numero].trim())) atual = numero;
    regiao[numero] = atual;
  }
  const porRegiao = new Map();
  for (const faixa of textos) {
    if (!fixas[faixa.linha] || fechamento.has(faixa.linha)) continue;
    const id = regiao[faixa.linha];
    if (!porRegiao.has(id)) porRegiao.set(id, []);
    porRegiao.get(id).push(faixa);
  }

  for (const [id, grupo] of porRegiao) {
    const fonteDe = (faixa) => linhas[faixa.linha] || "";
    // A lista de símbolos (com o desenho das setas) já tem tratamento próprio.
    if (grupo.some((faixa) => marcado.lista.has(faixa.linha) || marcado.lista.has(faixa.linha - 1) || marcado.lista.has(faixa.linha + 1))) continue;
    const adaptacao = adaptacaoDoTrecho(linhas, id, Math.min(...grupo.map((faixa) => faixa.linha)));
    // Caça-palavras: as letras em tinta, cada uma na sua cela (fonte monoespaçada).
    if (adaptacao === "caca-palavras" || (!adaptacao && pareceCacaPalavras(grupo.map(fonteDe)))) {
      for (const faixa of grupo) {
        const texto = unidadesDaFaixa(faixa, linhas, marcado).map((unidade) => unidade.c).join("").trimEnd();
        resultado.set(faixa, { modo: "grade", grupo: `desenho ${id}`, texto });
      }
      continue;
    }
    // Conta armada (pedido dos editores, 10/12/2026): o traço da conta (":::::") e linhas só de
    // números e sinais. Cada algarismo fica na cela dele, em Verdana Braille (o sinal de número
    // vira a cela vazia, como no braille, e o algarismo fica alinhado), e o traço sai em pontos.
    const TRACO_DA_CONTA = /^\s*:{2,}\s*$/;
    const conta = grupo.some((faixa) => TRACO_DA_CONTA.test(fonteDe(faixa)))
      && grupo.some((faixa) => /\d|#[a-j]/.test(fonteDe(faixa)))
      && grupo.every((faixa) => TRACO_DA_CONTA.test(fonteDe(faixa)) || /^[\s\d#a-j+\-"`*.,=()]*$/.test(fonteDe(faixa)));
    if (conta) {
      for (const faixa of grupo) {
        const traco = TRACO_DA_CONTA.test(fonteDe(faixa));
        const unidades = unidadesDaFaixa(faixa, linhas, marcado, () => null, () => !traco).map((unidade) => (
          // O vezes no começo da linha ("#c) é o sinal da conta, não aspas.
          unidade.tipo === "tinta" && unidade.c === '"' ? { ...unidade, c: "×" } : unidade));
        // A cela do sinal de número vai para antes do número, como no braille: assim as unidades
        // ficam uma embaixo da outra ("   #abc" → "    123", e não "   123 ").
        for (let i = 0; i < unidades.length; i += 1) {
          if (!unidades[i].sinal) continue;
          let j = i;
          while (j > 0 && unidades[j - 1].tipo === "tinta" && /[\d.,]/.test(unidades[j - 1].c)) j -= 1;
          if (j < i) unidades.splice(j, 0, ...unidades.splice(i, 1));
        }
        while (unidades.length && unidades[unidades.length - 1].tipo === "vazia") unidades.pop();
        resultado.set(faixa, { modo: "celas", grupo: `desenho ${id}`, unidades, texto: unidades.map((unidade) => unidade.c).join("") });
      }
      continue;
    }
    // Cruzadinha: sempre em celas braille (só os números e maiúsculas saem em tinta).
    const livre = adaptacao === "cruzadinha" || grupo.some((faixa) => {
      const fonte = fonteDe(faixa);
      const resto = semMoldura(fonte);
      return !temPalavra(resto) && CODIGO_DE_DESENHO.test(resto);
    });
    if (livre) {
      for (const faixa of grupo) {
        const fonte = fonteDe(faixa);
        if (temPalavra(fonte)) continue; // legenda dentro do desenho: texto comum
        if (ehLinhaDeMoldura(fonte)) {
          // Moldura dentro do desenho livre: o traço, cada um na largura de uma cela.
          const unidades = [...linhaDeMoldura(fonte)].map((c) => (c === " " ? { c: "⠀", tipo: "vazia" } : { c, tipo: "caixa" }));
          resultado.set(faixa, { modo: "celas", grupo: `desenho ${id}`, unidades, texto: unidades.map((unidade) => unidade.c).join("") });
          continue;
        }
        const marcas = rotulosDaLinha(fonte);
        const unidades = unidadesDaFaixa(faixa, linhas, marcado, () => null, (origem) => origem && origem.linha === faixa.linha && marcas[origem.de] === 1);
        while (unidades.length && unidades[unidades.length - 1].tipo === "vazia") unidades.pop();
        resultado.set(faixa, { modo: "celas", grupo: `desenho ${id}`, unidades, texto: unidades.map((unidade) => unidade.c).join("") });
      }
      continue;
    }
    if (!grupo.some((faixa) => colunasDeMoldura(fonteDe(faixa)).size)) continue;
    // Linhas verticais, cela a cela: um "l" ou "_" vira │ quando a linha vizinha (de cima ou de
    // baixo) tem, na mesma cela, um canto que vai até ele ou outro lado que já é vertical. Assim
    // a vertical só passa por linhas encostadas, e um colchete solto ("_::_") não vira tabela.
    // "====" (celas cheias) e "gggg" (⠛) numa linha só: a régua de cima ou de baixo da tabela
    // aberta (Ápis Mais Arte 3, parte 3), moldura também.
    const regua = (fonte) => /^\s*(?:={4,}|g{4,})\s*$/.test(fonte);
    const moldura = grupo.map((faixa) => ehLinhaDeMoldura(fonteDe(faixa)) || regua(fonteDe(faixa)));
    const quadros = grupo.map((faixa) => quadroDaFaixa(faixa, linhas));
    const lados = grupo.map((faixa, indice) => {
      const conjunto = new Set();
      if (moldura[indice]) return conjunto;
      (faixa.braille || []).forEach((cela, k) => {
        const origem = cela.fonte;
        const caractere = origem ? linhas[origem.linha].slice(origem.de, origem.ate) : "";
        if ((caractere === "l" || caractere === "_") && !quadros[indice].has(k)) conjunto.add(k);
      });
      return conjunto;
    });
    const verticais = grupo.map(() => new Set());
    grupo.forEach((faixa, indice) => {
      if (moldura[indice]) return;
      if (indice > 0) for (const k of hastesDoQuadro(quadros[indice - 1], "desce")) if (lados[indice].has(k)) verticais[indice].add(k);
      if (indice + 1 < grupo.length) for (const k of hastesDoQuadro(quadros[indice + 1], "sobe")) if (lados[indice].has(k)) verticais[indice].add(k);
    });
    for (let mudou = true; mudou;) {
      mudou = false;
      for (let indice = 0; indice < grupo.length; indice += 1) {
        for (const vizinho of [indice - 1, indice + 1]) {
          if (vizinho < 0 || vizinho >= grupo.length || moldura[indice] || moldura[vizinho]) continue;
          for (const k of verticais[vizinho]) {
            if (lados[indice].has(k) && !verticais[indice].has(k)) {
              verticais[indice].add(k);
              mudou = true;
            }
          }
        }
      }
    }
    const divisorias = grupo.map((faixa, indice) => moldura[indice] && /(?:^|\s)l[!ÿhjrw:]*_(?=\s|$)/.test(fonteDe(faixa)));
    const textos = acertarJuncoes(grupo.map((faixa, indice) => {
      const fonte = fonteDe(faixa);
      if (regua(fonte)) return fonte.trimEnd().replace(/[=g]/g, "─");
      return moldura[indice] ? linhaDeMoldura(fonte) : linhaDeConteudo(faixa, linhas, marcado, verticais[indice], quadros[indice]);
    }), divisorias);
    // Quadro (uma coluna) ou tabela fechados em grade viram tabela do Word, com ou sem a marca
    // <*** tabela>; montarTabela recusa o desenho que tem texto fora das verticais.
    const tabela = !adaptacao || adaptacao === "tabela" ? montarTabela(textos, moldura) || montarTabela(textos, moldura, true) : null;
    grupo.forEach((faixa, indice) => {
      const desenho = { modo: "grade", grupo: `desenho ${id}`, texto: textos[indice] };
      if (tabela) desenho.tabela = { modelo: tabela, indice, total: grupo.length, textos, moldura };
      resultado.set(faixa, desenho);
    });
  }
  return resultado;
}

// Largura de um caractere da tinta na Verdana, em fração da altura da fonte (para o .docx
// completar até a largura da cela num desenho em celas).
export function larguraNaVerdana(caractere) {
  return (LARGURAS.normal.get(caractere.codePointAt(0)) ?? LARGURAS.arial.get(caractere.codePointAt(0)) ?? 600) / 1000;
}

// A linha do desenho vai na Braille Brasil e na Verdana Braille: cada caractere, cela ou letra,
// mede 740/1024 da altura da fonte. Se não couber na margem, a fonte diminui, nunca aperta
// (apertar desalinharia a grade).
export const LARGURA_DESENHO = 740 / 1024;

// A cela braille na Braille Brasil: o caractere do Braille Fácil que a fonte desenha com
// aqueles pontos, pelo número da cela (ponto 1 = 1, ponto 2 = 2, ponto 3 = 4…). Lido dos
// desenhos da própria fonte; os 64 padrões existem.
const CELA_NA_BRAILLE_BRASIL = " a,b'k2l^cif/msp~e3h*o!r¤djg)ntqÝ\\5(-u8v{%<ÀÒxÈ&$@4|0z7[_ÔwÑ#y]É";
export function celaNaBrailleBrasil(cela) {
  const valor = cela.codePointAt(0) - 0x2800;
  return valor >= 0 && valor < 64 ? CELA_NA_BRAILLE_BRASIL[valor] : null;
}

// Os caracteres da Verdana Braille (o resto do desenho vai na Verdana, completado até a largura).
const NA_VERDANA_BRAILLE = new Set(" !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~ ¡¢£¤¥§©ª¬®°º¿ÀÁÂÃÄÇÈÉÊËÌÍÎÏÑÒÓÔÕÖ×ÙÚÛÜÝßàáâãäçèéêëìíîïñòóôõö÷ùúûüýÿƒˆ˜Δ–‚“”‹›€");

// O traço de moldura que sobrou no desenho (a tabela do Word não deu conta dele) volta a ser a
// cela do braille, na Braille Brasil; sem a cela, a do traço mais parecido.
const CELA_DO_TRACO = { "─": ":", "│": "l", "┌": "!", "┐": "ÿ", "└": "h", "┘": "j", "├": "r", "┤": "w", "┬": "r", "┴": "j", "┼": "w" };

// Pedaços de uma linha de desenho para o .docx: { texto, fonte }, fonte "celas" (Braille Brasil),
// "desenho" (Verdana Braille) ou "verdana" (um caractere que a Verdana Braille não tem, que o
// .docx completa até a largura da cela). `celaEm(i)`: a cela braille na posição i (para o traço).
function pedacosDoDesenho(itens, celaEm = () => null) {
  const pedacos = [];
  const juntar = (texto, fonte) => {
    const ultimo = pedacos[pedacos.length - 1];
    if (ultimo && ultimo.fonte === fonte && fonte !== "verdana") ultimo.texto += texto;
    else pedacos.push({ texto, fonte });
  };
  itens.forEach(({ c, tipo }, i) => {
    if (c === " " || c === "⠀") juntar(" ", pedacos[pedacos.length - 1]?.fonte === "celas" ? "celas" : "desenho");
    else if (tipo === "braille") juntar(celaNaBrailleBrasil(c) ?? " ", "celas");
    else if (tipo === "caixa" || /[\u2500-\u257f]/.test(c)) {
      const cela = celaEm(i);
      juntar((cela && cela !== "⠀" && celaNaBrailleBrasil(cela)) || CELA_DO_TRACO[c] || ":", "celas");
    } else if (/[\u2800-\u283f]/.test(c)) juntar(celaNaBrailleBrasil(c), "celas");
    else if (NA_VERDANA_BRAILLE.has(c)) juntar(c, "desenho");
    else juntar(c, "verdana");
  });
  return pedacos;
}

function ajustarMono(texto, formato, util, largura = LARGURA_DESENHO) {
  const caracteres = [...texto].length;
  let tamanho = formato.tamanho;
  while (tamanho > 8 && caracteres * largura * tamanho > util) tamanho -= 0.5;
  return { pontos: caracteres * largura * tamanho, condensar: 0, tamanho };
}

export function montarTinta(linhas, opcoes, formatoTinta = {}) {
  const formato = { ...FORMATO_TINTA, ...formatoTinta };
  const paginacao = formatar(linhas, opcoes, false);
  const faixas = montarFaixas(linhas, paginacao, opcoes);
  const fixas = marcasPorLinha(linhas).map((marcas) => marcas.includes("F-"));
  const marcado = marcarTexto(linhas, fixas);
  const cobertos = linhas.map((linha) => new Uint8Array(linha.length));
  const util = (formato.larguraCm - formato.margemEsquerdaCm - formato.margemDireitaCm) * PT_POR_CM;
  const fechamento = linhasDoFechamento(linhas);
  for (const numero of fechamento) {
    if (!FIM_DA_PARTE.test(linhas[numero])) marcado.saida[numero] = [...linhas[numero]].map((caractere) => (caractere === "l" ? "|" : caractere));
  }
  const desenhos = desenhosDasFaixas(faixas, linhas.map((linha, numero) => (fixas[numero] ? molduraCheia(linhas, numero) : linha)), fixas, marcado, fechamento);
  legendasEmCelas(faixas, linhas, fixas, marcado, desenhos);

  const paginas = [];
  const ondeEsta = new Map(); // linha do texto → [{ de, ate, pagina, linha }]
  const avisos = [];
  let paginaAtual = null;

  for (const faixa of faixas) {
    if (faixa.tipo !== "texto" && faixa.tipo !== "branco" && faixa.tipo !== "cabecalho") continue;
    if (!paginaAtual || paginaAtual.indice !== faixa.pagina) {
      const estrutura = paginacao.estrutura?.[faixa.pagina];
      paginaAtual = { indice: faixa.pagina, numero: estrutura?.numeroTexto || String(faixa.pagina + 1), linhas: [] };
      paginas.push(paginaAtual);
    }
    const numeroNaPagina = paginaAtual.linhas.length + 1;
    let partes;
    if (faixa.tipo === "texto") {
      partes = partesDaFaixa(faixa, linhas, marcado, cobertos);
      for (const trecho of faixa.trechos || []) {
        if (!ondeEsta.has(trecho.linha)) ondeEsta.set(trecho.linha, []);
        ondeEsta.get(trecho.linha).push({ de: trecho.de, ate: trecho.ate, pagina: paginaAtual.numero, folha: paginaAtual.indice + 1, linha: numeroNaPagina });
      }
    } else if (faixa.tipo === "cabecalho") {
      partes = faixa.tinta ? [{ texto: converterAvulso(faixa.tinta).trim(), estilo: 0 }] : [];
    } else {
      // Linha em branco dentro da variante (<M…>): a barra continua, como no braille.
      const margem = (faixa.braille || []).map((cela) => cela.origem || " ").join("").trimEnd();
      partes = margem ? [{ texto: converterAvulso(margem), estilo: 0 }] : [];
    }
    let alinhar = faixa.tipo === "cabecalho" ? "centro" : null;
    const desenho = desenhos.get(faixa);
    if (desenho) partes = [{ texto: desenho.texto, estilo: 0 }];
    else if (faixa.tipo === "texto") ({ partes, alinhar } = diagramar(partes, faixa, paginacao.estrutura?.[faixa.pagina]?.colunas));
    const texto = partes.map((parte) => parte.texto).join("");
    const ajuste = !desenho ? ajustarLargura(partes, formato, util)
      : ajustarMono(texto, formato, util);
    const linha = { tipo: faixa.tipo, partes, texto, origem: faixa.linha ?? null, alinhar, ...ajuste };
    // mono: moldura ou tabela em fonte monoespaçada; celas: desenho livre em celas braille.
    if (desenho?.modo === "grade") linha.mono = true;
    if (desenho?.modo === "celas") {
      linha.celas = true;
      linha.unidades = desenho.unidades;
    }
    if (desenho) {
      linha.grupoDesenho = desenho.grupo;
      // Os pedaços do .docx: as celas na Braille Brasil, as letras na Verdana Braille.
      const celas = (faixa.braille || []).map((cela) => (cela.tipo === "espaco" ? "⠀" : unicodeDaCela(cela.dots)));
      const itens = desenho.modo === "celas" ? desenho.unidades : [...texto].map((c) => ({ c, tipo: "tinta" }));
      linha.pedacos = pedacosDoDesenho(itens, (i) => celas[i]);
      linha.textoNoArquivo = linha.pedacos.map((pedaco) => pedaco.texto).join("");
    } else if (/[\u2800-\u283f]/.test(texto)) {
      // Cela braille no texto (o código da legenda, "⠺⠗ = Amarelo"): no .docx, na Braille Brasil.
      linha.textoNoArquivo = texto.replace(/[\u2800-\u283f]/g, (cela) => celaNaBrailleBrasil(cela));
    }
    if (desenho?.tabela) linha.parteDaTabela = desenho.tabela;
    paginaAtual.linhas.push(linha);

    const onde = { pagina: paginaAtual.numero, folha: paginaAtual.indice + 1, linha: numeroNaPagina };
    const semCela = [...new Set((faixa.braille || []).filter((cela) => cela.aviso).map((cela) => legivel(cela.origem)))];
    if (semCela.length) {
      avisos.push({ ...onde, gravidade: "erro", tipo: "braille", texto: `sem cela braille para ${semCela.map((c) => `“${c}”`).join(" ")}: o braille saiu com uma cela cheia (⠿) no lugar` });
    }
    // O símbolo que a lista de símbolos pôs na linha ("{ }", por exemplo) não é suspeito.
    let conferido = texto;
    for (const trecho of faixa.trechos || []) {
      const daLista = marcado.lista.get(trecho.linha)?.tinta;
      if (daLista) conferido = conferido.replace(daLista, "");
    }
    // As celas do sinal mostrado na explicação ("(6) éý") saem como estão, de propósito.
    conferido = conferido.replace(/(?<=\(\d+\)?\s+)é\S+/g, "");
    const suspeitos = [...new Set(conferido.match(SUSPEITOS) || [])];
    if (suspeitos.length) {
      avisos.push({ ...onde, gravidade: "aviso", tipo: "codigo", texto: `código braille sem equivalente em tinta (${suspeitos.join(" ")}): “${texto.trim()}”` });
    }
    if (desenho) {
      // O tamanho do desenho é acertado no fim, igual para todas as linhas dele.
    } else if (ajuste.tamanho < formato.tamanho) {
      avisos.push({ ...onde, gravidade: "aviso", tipo: "largura", texto: `linha larga demais: saiu em ${ajuste.tamanho} pt para caber na margem` });
    } else if (ajuste.condensar) {
      avisos.push({ ...onde, gravidade: "info", tipo: "largura", texto: `linha apertada em ${(ajuste.condensar / 20).toFixed(2)} pt por letra para caber na margem` });
    }
  }

  // Todas as linhas de um desenho com o mesmo tamanho de fonte (o da linha mais larga), senão
  // a figura sai torta.
  const grupos = new Map();
  for (const pagina of paginas) {
    for (const linha of pagina.linhas) {
      if (!linha.grupoDesenho) continue;
      if (!grupos.has(linha.grupoDesenho)) grupos.set(linha.grupoDesenho, { linhas: [], pagina: pagina.numero, folha: pagina.indice + 1, linha: pagina.linhas.indexOf(linha) + 1 });
      grupos.get(linha.grupoDesenho).linhas.push(linha);
    }
  }
  for (const grupo of grupos.values()) {
    const tamanho = Math.min(...grupo.linhas.map((linha) => linha.tamanho));
    for (const linha of grupo.linhas) linha.tamanho = tamanho;
    if (tamanho < formato.tamanho) {
      avisos.push({ pagina: grupo.pagina, folha: grupo.folha, linha: grupo.linha, gravidade: "aviso", tipo: "largura", texto: `desenho largo demais: saiu em ${tamanho} pt para caber na margem` });
    }
  }

  // Quadro ou tabela: vira tabela do Word. Partido entre páginas, cada pedaço é uma tabela (a
  // linha de moldura que fica de fora vira a borda do Word). O que não seguiu o desenho certinho
  // vai para a conferência. Só fica com traços o que não deu tabela nenhuma.
  const paginasDoModelo = new Map();
  paginas.forEach((pagina, indicePagina) => {
    for (const linha of pagina.linhas) {
      const modelo = linha.parteDaTabela?.modelo;
      if (modelo) paginasDoModelo.set(modelo, (paginasDoModelo.get(modelo) || new Set()).add(indicePagina));
    }
  });
  paginas.forEach((pagina, indicePagina) => {
    pagina.linhas.forEach((linha, numero) => {
      const parte = linha.parteDaTabela;
      if (!parte || linha.naTabela) return;
      let fim = numero;
      while (pagina.linhas[fim + 1]?.parteDaTabela?.modelo === parte.modelo && pagina.linhas[fim + 1].parteDaTabela.indice === pagina.linhas[fim].parteDaTabela.indice + 1) fim += 1;
      const quantas = fim - numero + 1;
      const inteira = parte.indice === 0 && quantas === parte.total;
      const modelo = inteira ? parte.modelo
        : montarTabela(parte.textos.slice(parte.indice, parte.indice + quantas), parte.moldura.slice(parte.indice, parte.indice + quantas), true);
      const onde = { pagina: pagina.numero, folha: indicePagina + 1, linha: numero + 1 };
      if (!modelo) {
        const pedaco = pagina.linhas.slice(numero, fim + 1);
        if (pedaco.some((outra) => /[─│┌┐└┘├┤┬┴┼]/.test(outra.texto))) {
          avisos.push({ ...onde, gravidade: "aviso", tipo: "tabela", texto: "quadro ou tabela que não deu tabela do Word: saiu desenhado, confira" });
        }
        return;
      }
      const motivos = [...(modelo.motivos || [])];
      // Pedaço por pedaço: o desenho com linha em branco no meio (caixas uma embaixo da outra) dá
      // uma tabela por caixa; só passar de página vai para a conferência.
      if (paginasDoModelo.get(parte.modelo).size > 1) motivos.unshift("o quadro passa de uma página para a outra (cada pedaço é uma tabela)");
      if (motivos.length) avisos.push({ ...onde, gravidade: "aviso", tipo: "tabela", texto: `quadro ou tabela convertido em tabela do Word, confira: ${motivos.join("; ")}` });
      const textos = textosDaTabela(modelo);
      const colunasDaPagina = paginacao.estrutura?.[pagina.indice]?.colunas || 34;
      const larguraCela = util / colunasDaPagina;
      const larguras = modelo.colunas.slice(1).map((coluna, c) => (coluna - modelo.colunas[c]) * larguraCela);
      // Fonte da tabela: o tamanho normal, menor só se algum texto não couber na célula.
      let tamanho = formato.tamanho;
      for (const linhaDaTabela of modelo.linhas) {
        linhaDaTabela.celulas.forEach((celula, c) => {
          for (const texto of celula) if (texto) tamanho = Math.min(tamanho, ajustarLargura([{ texto, estilo: 0 }], formato, larguras[c] - 6).tamanho);
        });
      }
      linha.tabela = { ...modelo, larguras, recuo: Math.max(0, modelo.colunas[0]) * larguraCela, tamanho };
      pagina.linhas.slice(numero, fim + 1).forEach((outra, i) => {
        outra.naTabela = true;
        outra.textoNoArquivo = textos[i];
      });
    });
  });

  // Os avisos do texto ganham página e linha braille.
  for (const aviso of marcado.avisos) {
    const lugar = (ondeEsta.get(aviso.linha) || []).find((item) => aviso.coluna >= item.de && aviso.coluna < item.ate);
    if (!lugar) continue;
    avisos.push({ pagina: lugar.pagina, folha: lugar.folha, linha: lugar.linha, gravidade: "aviso", tipo: aviso.tipo, texto: aviso.texto });
  }

  // Conferência de cobertura: todo caractere visível do texto que gerou braille está na tinta.
  for (const [numero] of ondeEsta) {
    const texto = linhas[numero];
    for (let coluna = 0; coluna < texto.length; coluna += 1) {
      if (cobertos[numero][coluna] || /\s/.test(texto[coluna])) continue;
      const { pagina, folha, linha } = ondeEsta.get(numero)[0];
      avisos.push({ pagina, folha, linha, gravidade: "erro", tipo: "cobertura", texto: `texto que não entrou na tinta: “${texto.slice(coluna, coluna + 20)}”` });
      break;
    }
  }

  const maxLinhas = Math.max(1, ...paginas.map((pagina) => pagina.linhas.length));
  const altura = (formato.alturaCm - formato.margemSuperiorCm - formato.margemInferiorCm) * PT_POR_CM;
  const entrelinha = Math.min(formato.tamanho * 1.5, Math.floor((altura / maxLinhas) * 20) / 20);
  if (entrelinha < formato.tamanho * 1.15) {
    avisos.push({ pagina: null, linha: null, gravidade: "aviso", tipo: "pagina", texto: `${maxLinhas} linhas por página deixam só ${entrelinha} pt de entrelinha para fonte ${formato.tamanho}: as letras podem encostar` });
  }

  const ordem = { erro: 0, aviso: 1, info: 2 };
  avisos.sort((a, b) => (ordem[a.gravidade] - ordem[b.gravidade]) || ((a.folha ?? 0) - (b.folha ?? 0)) || ((a.linha ?? 0) - (b.linha ?? 0)));
  return { formato, paginas, entrelinha, util, avisos };
}

// Relatório em texto simples, para mostrar e salvar.
export function relatorioTinta(tinta, conferencia = null) {
  const linhasRel = [];
  const conta = (gravidade) => tinta.avisos.filter((aviso) => aviso.gravidade === gravidade).length;
  const totalLinhas = tinta.paginas.reduce((soma, pagina) => soma + pagina.linhas.length, 0);
  linhasRel.push(`Tinta: ${tinta.paginas.length} páginas, ${totalLinhas} linhas, uma por linha braille.`);
  if (conferencia) {
    linhasRel.push(conferencia.ok
      ? "Conferência do .docx: cada página e cada linha do arquivo batem com o braille."
      : `Conferência do .docx FALHOU: ${conferencia.motivo}`);
  }
  linhasRel.push(`${conta("erro")} erro(s), ${conta("aviso")} aviso(s), ${conta("info")} linha(s) apertada(s) para caber na margem.`);
  linhasRel.push("");
  const nomes = { erro: "ERRO", aviso: "aviso", info: "info" };
  for (const aviso of tinta.avisos) {
    const lugar = aviso.pagina == null ? "geral" : `folha ${aviso.folha} (pág. ${aviso.pagina}), linha ${aviso.linha}`;
    linhasRel.push(`[${nomes[aviso.gravidade]}] ${lugar}: ${aviso.texto}`);
  }
  return linhasRel.join("\n");
}

export { marcarTexto, converterAvulso };
