// Revisor do livro: aponta erros e avisos no texto e na paginação, com a linha do texto e a
// página braille de cada um. Função pura: não toca no DOM.
//
// As regras vêm do levantamento do acervo (regras-braille-tinta.md, partes 1 e 2, com as
// decisões da equipe) e do revisor improvisado que a equipe usava (BAMF). Cada regra foi
// conferida nos 306 livros do acervo: as que só faziam ruído ficaram de fora ou foram
// restringidas (por exemplo, nada é apontado dentro de <F->, onde o texto é desenho).
//
// Gravidade:
//   erro   é quase sempre errado; a sugestão diz como corrigir.
//   aviso  pode estar certo; é para alguém conferir.

import { classificar } from "./comandos.js?edicao=30";
import { enderecosCortados, formatar, quebrasRuins } from "./pagina.js?edicao=46";
import { montarFaixas } from "./faixas.js?edicao=40";
import { LISTA_DE_SIMBOLOS, conferenciasDosCodigos, parearGrifos } from "./tinta.js?edicao=33";
import { tituloDaParte } from "./partes.js?edicao=2";
import { quebrasGravadas, quebraSobrando } from "./quebras.js?edicao=4";
import { lerEntradas, titulosAncorados } from "./sumario.js?edicao=2";
import { palavrasForaDoDicionario, palavrasPartidas } from "./ortografia.js?edicao=4";

// ── Catálogo ────────────────────────────────────────────────────────────────────────────────
// id: { gravidade, titulo, explicacao }. O id é o mesmo do documento de regras.
export const REGRAS = {
  "ERRO-01": { gravidade: "erro", titulo: "Comando malformado", explicacao: "O programa não reconhece o comando e o ignora em silêncio, ou descarta o texto que vem depois dele na mesma linha." },
  "ERRO-02": { gravidade: "erro", titulo: "<F-> sem <F+> (ou o contrário)", explicacao: "O trecho sem formatação automática tem de abrir com <F-> e fechar com <F+>." },
  "ERRO-03": { gravidade: "erro", titulo: "Linha de <F-> mais larga que a página", explicacao: "Dentro de <F-> o programa não quebra a linha: o que passa da largura sai cortado." },
  "ERRO-04": { gravidade: "erro", titulo: "Nota de transcrição aberta ou fechada a mais", explicacao: "Toda nota que abre com _`[ fecha com _`]. Uma abertura nova antes do fecho, um fecho sem abertura ou uma nota aberta até o fim deixam o resto do texto dentro da nota." },
  "ERRO-05": { gravidade: "erro", titulo: "Nota sem maiúscula depois da abertura", explicacao: "Logo depois de _`[ vem letra maiúscula, sem espaço (Normas Técnicas, notas e descrições)." },
  "ERRO-06": { gravidade: "erro", titulo: "Sumário com a página errada", explicacao: "O sumário traz a página braille onde o título está." },
  "ERRO-07": { gravidade: "erro", titulo: "Texto começando em página par", explicacao: "O número do <T+N> tem de ser ímpar: o texto começa na face A." },
  "ERRO-08": { gravidade: "erro", titulo: "Número da parte não bate", explicacao: "A parte da folha de rosto, o \"Fim da Nª Parte\" e o nome do arquivo têm de dizer a mesma parte." },
  "ERRO-09": { gravidade: "erro", titulo: "Hífen na última linha da página", explicacao: "Nunca se separa palavra na última linha da página. O BF separaria aqui; o Braúna grava no texto uma quebra forçada antes da palavra, que o BF também obedece." },
  "ERRO-10": { gravidade: "erro", titulo: "Separação deixando uma letra só", explicacao: "Não se separa a palavra deixando uma letra sozinha. O BF separaria aqui; o Braúna grava no texto uma quebra forçada antes da palavra (a linha nova começa com um espaço, sem o qual o BF juntaria a linha de novo)." },
  "ERRO-11": { gravidade: "erro", titulo: "Composto partido sem repetir o hífen", explicacao: "Quando a quebra cai no hífen de uma palavra composta, o hífen se repete no começo da linha seguinte." },
  "ERRO-14": { gravidade: "erro", titulo: "Fórmula química em caixa alta", explicacao: "Em fórmula química não se usa caixa alta: cada maiúscula leva o seu sinal (Grafia Química). Digite {c{o2 em vez de CO2." },
  "ERRO-15": { gravidade: "erro", titulo: "Ordinal digitado com letra", explicacao: "Use º ou ª (1º, 2ª), não a letra o ou a." },
  "ERRO-16": { gravidade: "erro", titulo: "Espaço antes da pontuação", explicacao: "A pontuação fica colada à palavra; o parêntese também." },
  "ERRO-17": { gravidade: "erro", titulo: "Travessão colado ou digitado como símbolo", explicacao: "O travessão é -- e fica entre espaços. Meia-risca (–) ou travessão (—) digitados viram outro sinal no braille." },
  "ERRO-18": { gravidade: "erro", titulo: "Linha que não vai para o braille", explicacao: "Linha que começa com < e não é comando é tratada como comentário e some do braille. Se é texto, comece com `< ou com um espaço." },
  "ERRO-19": { gravidade: "erro", titulo: "Falta espaço depois do número da questão ou da alternativa", explicacao: "\"4.Faça\" e \"a)Texto\": falta o espaço." },
  "ERRO-20": { gravidade: "erro", titulo: "R$ separado do número", explicacao: "O cifrão fica colado ao número: R$45,00." },
  "ERRO-21": { gravidade: "erro", titulo: "Endereço com barra ou sublinhado sem código", explicacao: "No endereço da internet, a barra é `/ e o sublinhado é {-." },
  "ERRO-22": { gravidade: "erro", titulo: "Chave digitada sem o sinal simples", explicacao: "No texto, { é o sinal de maiúscula e } é o grau. A chave de conjunto se digita `{ … `}: N=`{0, 1, 2`}." },
  "ERRO-23": { gravidade: "erro", titulo: "Endereço eletrônico separado com hífen", explicacao: "O endereço (site ou e-mail) não coube na linha e a formatação automática o separou com hífen, como se fosse palavra. Quebre o endereço à mão, com ~ no fim da linha, num ponto como / ou . (a linha de baixo começa com dois espaços)." },
  "ERRO-24": { gravidade: "erro", titulo: "Palavra partida por um espaço", explicacao: "Um espaço no meio da palavra (\"lumi nosos\", \"go verno\"), quase sempre sobra da hifenização do PDF. O espaço vai para o braille e a palavra sai partida. Pode estar no fim da linha: o BF junta a linha seguinte com um espaço." },
  "ERRO-25": { gravidade: "erro", titulo: "Entrada do sumário maior que a linha", explicacao: "A entrada não coube numa linha braille: o número da página foi sozinho para a linha de baixo. Tire pontos do pontilhado (ou passe o título para duas linhas)." },
  "ERRO-26": { gravidade: "erro", titulo: "Lado do quadro fora do lugar no braille", explicacao: "No braille, a linha de dentro do quadro não tem o mesmo número de celas que a moldura: o lado direito (_) não fica embaixo do canto. O sinal de maiúscula, de número e outros sinais braille ocupam cela; ajuste os espaços antes do _." },
  "AVISO-01": { gravidade: "aviso", titulo: "Tipo de imagem com grafia estranha", explicacao: "A descrição começa pelo tipo de imagem (Fotografia, Ilustração, Mapa...). Parece erro de digitação." },
  "AVISO-02": { gravidade: "aviso", titulo: "Nota que não termina em ponto", explicacao: "No acervo, 97% das notas terminam com ponto antes do fecho _`]." },
  "AVISO-03": { gravidade: "aviso", titulo: "Recuo de 3 a 9 espaços", explicacao: "Fora de <F->, o parágrafo tem recuo de 2 espaços; com 3 a 9, o programa reduz para 2. Provavelmente digitação." },
  "AVISO-04": { gravidade: "aviso", titulo: "Duas linhas em branco seguidas", explicacao: "Normalmente basta uma." },
  "AVISO-05": { gravidade: "aviso", titulo: "Unidade ou capítulo fora da face A", explicacao: "Unidade e capítulo começam em página nova, ímpar (face A)." },
  "AVISO-06": { gravidade: "aviso", titulo: "Título sozinho no pé da página", explicacao: "O título ficou na última linha e o texto dele na página seguinte." },
  "AVISO-07": { gravidade: "aviso", titulo: "Legenda, questão ou alternativa fora do recuo <R+>", explicacao: "No acervo, legendas, questões e alternativas ficam em <R+> (continuação na 3ª cela)." },
  "AVISO-09": { gravidade: "aviso", titulo: "Fração com barra", explicacao: "Em texto comum, fração é digitada com sinal simples (`3/4). Confira se é fração ou barra." },
  "AVISO-10": { gravidade: "aviso", titulo: "Número com ponto de milhar", explicacao: "A Grafia separa as classes só em números com mais de 4 algarismos (1500, 15.000)." },
  "AVISO-11": { gravidade: "aviso", titulo: "Espaço entre número e % ou °C", explicacao: "Porcentagem e grau ficam colados ao número (25%, 25°C)." },
  "AVISO-12": { gravidade: "aviso", titulo: "Caixa alta em mais de três palavras", explicacao: "A partir de quatro palavras em caixa alta pode-se usar a forma abreviada; o importante é ser igual no livro todo." },
  "AVISO-13": { gravidade: "aviso", titulo: "Folha de rosto incompleta", explicacao: "Modelo da Fundação: número de partes, formatação (linhas por caracteres) e a parte." },
  "AVISO-14": { gravidade: "aviso", titulo: "Ordinal no lugar de grau, ou índice no lugar de expoente", explicacao: "ºC com o ordinal (º) em vez do grau (°); 10í9 com índice inferior onde deveria ser expoente (10â9)." },
  "AVISO-16": { gravidade: "aviso", titulo: "Lista de símbolos diferente do modelo", explicacao: "A entrada não está no modelo de lista de símbolos." },
  "AVISO-17": { gravidade: "aviso", titulo: "Linha em branco antes da alternativa", explicacao: "Sem linha em branco entre o enunciado e as alternativas, nem entre as alternativas." },
  "AVISO-18": { gravidade: "aviso", titulo: "Nota que atravessa parágrafos", explicacao: "A nota abre num parágrafo e fecha noutro. Pode estar certo numa descrição longa." },
  "AVISO-19": { gravidade: "aviso", titulo: "Nota colada ao texto anterior", explicacao: "Falta espaço antes de _`[." },
  "AVISO-20": { gravidade: "aviso", titulo: "Referência à página do original", explicacao: "\"nesta página\", \"na página ao lado\"... podem não fazer sentido no braille. Confira a adaptação." },
  "AVISO-21": { gravidade: "aviso", titulo: "Dois espaços no meio do texto", explicacao: "Fora de <F->, provavelmente digitação." },
  "AVISO-22": { gravidade: "aviso", titulo: "Marcador digitado com * ou -", explicacao: "O marcador de lista é o círculo õo." },
  "AVISO-23": { gravidade: "aviso", titulo: "\"Fonte\" no meio da legenda", explicacao: "A fonte da imagem normalmente fica no fim da legenda." },
  "AVISO-24": { gravidade: "aviso", titulo: "Título do cabeçalho diferente da 1ª parte", explicacao: "Com as partes abertas juntas: o <t ...> desta parte não é o mesmo da primeira." },
  "AVISO-25": { gravidade: "aviso", titulo: "Falta parte na sequência", explicacao: "Com as partes abertas juntas: falta uma parte entre as abertas, e a numeração das páginas não pode ser conferida a partir dela." },
  "AVISO-26": { gravidade: "aviso", titulo: "Quebra forçada", explicacao: "O Braúna gravou uma quebra antes da palavra (linha <*** quebra forçada ***>), porque o BF a separaria deixando uma letra sozinha ou com hífen na última linha da página." },
  "AVISO-27": { gravidade: "aviso", titulo: "Sumário sem âncora", explicacao: "Entradas do sumário sem a âncora <*** sumário S… ***> não têm o número acertado sozinho. Use Revisão > Ligar sumário aos títulos." },
  "AVISO-28": { gravidade: "aviso", titulo: "Âncora do sumário sem par", explicacao: "A entrada aponta para um título (<*** título S… ***>) que não está em nenhuma das partes abertas." },
  "AVISO-29": { gravidade: "aviso", titulo: "Palavra fora do dicionário", explicacao: "O verificador ortográfico não conhece a palavra. Pode ser erro de digitação ou palavra que falta no dicionário (termo técnico, palavra nova). Se estiver certa: Ignorar neste livro, ou Pôr no meu dicionário. Nomes com maiúscula no meio da frase, siglas, grifo e trechos em inglês não são conferidos." },
  "AVISO-30": { gravidade: "aviso", titulo: "Traço do Word entre números", explicacao: "O “–” ou “—” colado do Word vira travessão (⠤⠤) no braille. Entre números, como sinal de menos ou intervalo, digite o hífen (-)." },
  "AVISO-31": { gravidade: "aviso", titulo: "Grifo para conferir", explicacao: "Asterisco do grifo sem par, com espaço antes do que fecha, ou colado no meio da palavra. No braille o sinal de grifo fica onde está; confira se abre e fecha no lugar certo." },
  "AVISO-32": { gravidade: "aviso", titulo: "Palavra repetida", explicacao: "A mesma palavra duas vezes seguidas (\"dentro dentro\")." },
  "AVISO-33": { gravidade: "aviso", titulo: "Código para conferir na tinta", explicacao: "Código do braille que a tinta converte por suposição: número digitado com # e letras, trema separado da vogal, transcrição fonética, versus entre medidas, ponto entre algarismos com '. O mesmo trecho vai para a conferência no relatório da tinta." },
  "PAGINACAO": { gravidade: "aviso", titulo: "Aviso da paginação", explicacao: "Mensagem do próprio paginador." },
};

// ── Utilidades ──────────────────────────────────────────────────────────────────────────────

const LETRA = /\p{L}/u;
const TIPOS_DE_IMAGEM = [
  "Fotografia", "Fotografias", "Ilustração", "Ilustrações", "Imagem", "Imagens", "Mapa", "Mapas", "Esquema", "Esquemas",
  "Pintura", "Pinturas", "Gráfico", "Gráficos", "Tirinha", "Tirinhas", "Charge", "Cartaz", "Capa", "Gravura", "Infográfico",
  "Desenho", "Figura", "Foto", "Fotomicrografia", "Microfotografia", "Iluminura", "Litogravura", "Litografia", "Xilogravura",
  "Escultura", "Fluxograma", "Diagrama", "Tabela", "Quadro", "Quadrinho", "Quadrinhos", "Cartum", "Cena", "Página", "Ícone",
  "Logotipo", "Emoji", "Peça", "Grafite", "Climograma", "Organograma", "Partitura", "Aquarela", "Afresco", "Selo", "Pôster",
];
const TIPOS = new Set(TIPOS_DE_IMAGEM.map((tipo) => tipo.toLowerCase()));
const ORDINAIS = {
  primeira: 1, segunda: 2, terceira: 3, quarta: 4, quinta: 5, sexta: 6, "sétima": 7, setima: 7, oitava: 8, nona: 9,
  "décima": 10, decima: 10, "décima primeira": 11, "decima primeira": 11, "décima segunda": 12, "decima segunda": 12,
};
const ORDINAL_PARTE = "(d[ée]cima (?:primeira|segunda)|primeira|segunda|terceira|quarta|quinta|sexta|s[ée]tima|oitava|nona|d[ée]cima)";
// Símbolos de elementos químicos comuns nos livros do ensino fundamental.
const ELEMENTOS = new Set("H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Fe Cu Zn Ag Au Hg Pb Sn I Br Mn Cr Ni Co Ba U".split(" "));

function distancia(a, b) {
  const linha = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let anterior = linha[0];
    linha[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const guardado = linha[j];
      linha[j] = Math.min(linha[j] + 1, linha[j - 1] + 1, anterior + (a[i - 1] === b[j - 1] ? 0 : 1));
      anterior = guardado;
    }
  }
  return linha[b.length];
}

function normal(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[{`*~_]/g, "").replace(/[^a-z0-9]+/g, "");
}

function ehFormula(token) {
  const pedacos = token.match(/[A-Z][a-z]?\d*/g);
  if (!pedacos || pedacos.join("") !== token || pedacos.length < 2 || !/\d/.test(token)) return false;
  if (!/[A-Z]{2}/.test(token)) return false;
  // "COP26" não é fórmula: o índice de átomos tem um algarismo só.
  if (pedacos.some((pedaco) => /\d{2}/.test(pedaco))) return false;
  return pedacos.every((pedaco) => ELEMENTOS.has(pedaco.replace(/\d+/, "")));
}

// ── Revisão ─────────────────────────────────────────────────────────────────────────────────
// linhas: o texto do livro, linha a linha. opcoes: as do tradutor/paginador (colunasPadrao...).
// extras.nomeArquivo: para conferir o número da parte. extras.paginacao/faixas: reaproveitar a
// paginação já feita pelo editor. extras.partes: com as partes abertas juntas, { titulo } (o
// do cabeçalho da 1ª parte) e { faltam } (os números das partes que faltam antes desta).
export function revisar(linhas, opcoes = {}, extras = {}) {
  const ocorrencias = [];
  const paginacao = extras.paginacao || formatar(linhas, opcoes, false, { semVista: true });
  const faixas = extras.faixas || montarFaixas(linhas, paginacao, opcoes);
  const colunas = paginacao.colunas || opcoes.colunasPadrao || 34;

  // Página braille de cada linha do texto (a primeira em que ela aparece).
  const rotuloDaPagina = (indice) => paginacao.estrutura?.[indice]?.numeroTexto || String(indice + 1);
  const paginaDaLinha = new Array(linhas.length).fill(null);
  for (const faixa of faixas) {
    if (faixa.linha != null && paginaDaLinha[faixa.linha] == null) paginaDaLinha[faixa.linha] = faixa.pagina;
  }
  const apontar = (regra, linha, de, ate, sugestao = null, detalhe = null, extra = null) => {
    const texto = linhas[linha] ?? "";
    ocorrencias.push({
      regra,
      gravidade: REGRAS[regra].gravidade,
      titulo: REGRAS[regra].titulo,
      linha,
      de: Math.max(0, de ?? 0),
      ate: Math.max(de ?? 0, ate ?? texto.length),
      pagina: paginaDaLinha[linha] == null ? null : rotuloDaPagina(paginaDaLinha[linha]),
      trecho: texto.trim().slice(0, 120),
      sugestao,
      detalhe,
      ...extra,
    });
  };

  // Sem interponto não há verso: o texto, a parte, a unidade e o capítulo podem começar em
  // página par.
  const comInterponto = opcoes.interponto === true;
  revisarTexto(linhas, colunas, apontar, { ...extras, comInterponto });
  for (const achada of palavrasPartidas(linhas, extras.ortografia)) {
    const quebra = achada.linhaFim !== achada.linha ? ` (o resto está no começo da linha ${achada.linhaFim + 1})` : "";
    apontar("ERRO-24", achada.linha, achada.de, achada.ate, `Junte: ${achada.junta}.`, `"${achada.par}"${quebra}.`);
  }
  // extras.ortografia.pessoal: as palavras do dicionário da pessoa. extras.ortografia === false: sem
  // verificação ortográfica.
  if (extras.ortografia !== false) {
    for (const achada of palavrasForaDoDicionario(linhas, extras.ortografia || {})) {
      const sugestao = achada.sugestoes.length ? `Sugestões: ${achada.sugestoes.join(", ")}.` : "Sem sugestão.";
      apontar("AVISO-29", achada.linha, achada.de, achada.ate, sugestao, `"${achada.palavra}"`, { palavra: achada.palavra, sugestoes: achada.sugestoes });
    }
  }
  revisarPaginas(linhas, faixas, paginacao, apontar, { ...extras, comInterponto });
  revisarMolduras(linhas, faixas, apontar);
  revisarGrifos(linhas, apontar);
  for (const aviso of paginacao.avisos || []) {
    const linha = Number.isInteger(aviso.linha) ? aviso.linha : 0;
    apontar("PAGINACAO", linha, 0, 0, null, aviso.texto);
  }
  ocorrencias.sort((a, b) => a.linha - b.linha || a.de - b.de);
  return { ocorrencias, resumo: resumir(ocorrencias) };
}

function resumir(ocorrencias) {
  const porRegra = {};
  for (const item of ocorrencias) porRegra[item.regra] = (porRegra[item.regra] || 0) + 1;
  return {
    erros: ocorrencias.filter((item) => item.gravidade === "erro").length,
    avisos: ocorrencias.filter((item) => item.gravidade === "aviso").length,
    porRegra,
  };
}

// ── Regras sobre o texto, linha a linha ─────────────────────────────────────────────────────

function revisarTexto(linhas, colunas, apontar, extras) {
  let fixa = false;
  let aberturaFixa = null;
  let recuo = false;
  let cabecalho = true; // o bloco de comentários do começo do arquivo
  let nota = null; // { linha, coluna, paragrafo }
  let paragrafo = 0;
  let brancas = 0;
  let listaDeSimbolos = false; // da "Lista de símbolos" até o <T+N>
  // Antes do <T+N> ficam os pré-textuais. Arquivo sem <T+N> (livro de outro projeto) é todo texto.
  let antesDoTexto = linhas.some((linha) => /^<[tT]\+\d+>/.test(linha));
  const rosto = { parte: null, linhaParte: null, temProduzido: null, temPartes: false, temFormato: false };
  let fim = null;

  for (let numero = 0; numero < linhas.length; numero += 1) {
    const linha = linhas[numero];
    const limpa = linha.trim();

    // Comandos e comentários
    if (linha.startsWith("<") && limpa.length > 1) {
      const comando = classificar(linha);
      revisarComando(linha, numero, comando, cabecalho, apontar);
      if (comando) {
        const tipo = comando.tipo;
        if (tipo === "ajuste") {
          if (!comando.ligado) {
            if (fixa) apontar("ERRO-02", numero, 0, linha.length, "Apague este <F-> ou feche o anterior com <F+>.", "<F-> repetido: o anterior ainda não foi fechado.");
            fixa = true;
            aberturaFixa = numero;
          } else {
            if (!fixa) apontar("ERRO-02", numero, 0, linha.length, "Apague este <F+> ou ponha o <F-> que falta antes do trecho.", "<F+> sem <F-> aberto.");
            fixa = false;
          }
        } else if (tipo === "recuo") recuo = comando.ligado;
        else if (tipo === "titulo" && comando.modo === "numero") {
          if (!comando.romano) {
            antesDoTexto = false;
            listaDeSimbolos = false;
            if (extras.comInterponto && comando.numero % 2 === 0) apontar("ERRO-07", numero, 0, linha.length, `Use <T+${comando.numero + 1}> (ímpar) ou confira a última página da parte anterior.`);
          }
        }
      }
      continue;
    }
    if (limpa) cabecalho = false;

    // Linhas em branco: fecham o parágrafo
    if (!limpa) {
      brancas += 1;
      if (brancas === 2 && !fixa) apontar("AVISO-04", numero, 0, 0, "Apague uma das linhas em branco.");
      paragrafo += 1;
      continue;
    }
    brancas = 0;
    const lead = linha.length - linha.trimStart().length;

    if (/lista de s[íi]mbolos|s[íi]mbolos usados|dicas para utilizar/i.test(limpa) && antesDoTexto) listaDeSimbolos = true;

    // Folha de rosto e fim da parte
    const parte = limpa.match(new RegExp(`^${ORDINAL_PARTE} parte$`, "i"));
    if (parte && rosto.parte == null) {
      rosto.parte = ORDINAIS[parte[1].toLowerCase()];
      rosto.linhaParte = numero;
    }
    if (/produzido por funda[çc][ãa]o/i.test(limpa)) rosto.temProduzido = numero;
    // A folha de rosto parte a frase: "Impressão braille-tinta em" / "5 partes, na formatação de".
    if (/\b\d+ partes\b/i.test(limpa)) rosto.temPartes = true;
    if (/\d+ linhas por \d+ caracteres/i.test(limpa)) rosto.temFormato = true;
    const fimDaParte = limpa.match(new RegExp(`fim da ${ORDINAL_PARTE} parte`, "i"));
    if (fimDaParte) fim = { parte: ORDINAIS[fimDaParte[1].toLowerCase()], linha: numero, de: linha.toLowerCase().indexOf("fim da") };

    // Notas de transcrição: abertura e fecho em ordem
    for (const marca of linha.matchAll(/_`([[\]])/g)) {
      if (listaDeSimbolos) break;
      if (marca[1] === "[") {
        if (nota) apontar("ERRO-04", numero, marca.index, marca.index + 3, "Feche a nota anterior com _`] antes de abrir outra.", `Nota aberta na linha ${nota.linha + 1} ainda não foi fechada.`);
        nota = { linha: numero, coluna: marca.index, paragrafo };
      } else {
        if (!nota) apontar("ERRO-04", numero, marca.index, marca.index + 3, "Apague este _`] ou abra a nota com _`[.", "Fecho de nota sem abertura.");
        else if (nota.paragrafo !== paragrafo) apontar("AVISO-18", nota.linha, nota.coluna, nota.coluna + 3, null, `A nota fecha na linha ${numero + 1}.`);
        nota = null;
      }
    }

    if (fixa) {
      if (linha.length > colunas) apontar("ERRO-03", numero, colunas, linha.length, `Encurte a linha para ${colunas} colunas ou reparta o desenho.`, `${linha.length} colunas.`);
      continue;
    }
    if (listaDeSimbolos) {
      revisarListaDeSimbolos(linha, numero, apontar);
      continue;
    }
    revisarLinha(linha, numero, { recuo, lead, preTexto: antesDoTexto }, apontar, linhas);

    // Alternativa depois de linha em branco (AVISO-17)
    if (/^\s*[a-h][).]\s/.test(linha) && numero > 0 && !linhas[numero - 1].trim()) {
      const anterior = linhas.slice(0, numero - 1).reverse().find((item) => item.trim());
      if (anterior && (/^\s*[a-h][).]\s/.test(anterior) || /[?:]\s*$/.test(anterior))) {
        apontar("AVISO-17", numero - 1, 0, 0, "Apague a linha em branco.");
      }
    }
  }

  if (fixa) apontar("ERRO-02", aberturaFixa, 0, linhas[aberturaFixa].length, "Feche o trecho com <F+>.", "<F-> aberto até o fim do arquivo.");
  if (nota) apontar("ERRO-04", nota.linha, nota.coluna, nota.coluna + 3, "Feche a nota com _`].", "Nota aberta até o fim do arquivo.");

  // Número da parte: folha de rosto × fim × nome do arquivo
  const doNome = extras.nomeArquivo?.match(/parte\s*0*(\d+)/i);
  const partes = [
    rosto.parte != null ? { valor: rosto.parte, onde: "folha de rosto", linha: rosto.linhaParte } : null,
    fim ? { valor: fim.parte, onde: "\"Fim da parte\"", linha: fim.linha } : null,
    doNome ? { valor: Number(doNome[1]), onde: "nome do arquivo", linha: null } : null,
  ].filter(Boolean);
  if (partes.length >= 2 && new Set(partes.map((item) => item.valor)).size > 1) {
    const texto = partes.map((item) => `${item.onde}: ${item.valor}ª`).join("; ");
    const alvo = partes.find((item) => item.linha != null);
    if (alvo) apontar("ERRO-08", alvo.linha, 0, linhas[alvo.linha].length, "Confira se o arquivo é mesmo desta parte.", texto);
  }
  // Partes abertas juntas: o título do cabeçalho é o da 1ª parte; parte faltando antes desta.
  const titulo = extras.partes?.titulo ? tituloDaParte(linhas) : null;
  if (titulo && titulo.texto.replace(/\s+/g, " ").toLowerCase() !== extras.partes.titulo.replace(/\s+/g, " ").toLowerCase()) {
    apontar("AVISO-24", titulo.linha, 0, linhas[titulo.linha].length, `Na 1ª parte: <t ${extras.partes.titulo}>.`);
  }
  if (extras.partes?.faltam?.length) {
    const faltam = extras.partes.faltam.map((numero) => `${numero}ª`);
    apontar("AVISO-25", 0, 0, 0, "Abra todas as partes juntas.", `Não está aberta: ${faltam.join(", ")} parte.`);
  }
  if (rosto.temProduzido != null && (!rosto.temPartes || !rosto.temFormato || rosto.parte == null)) {
    const falta = [!rosto.temPartes && "\"em N partes\"", !rosto.temFormato && "\"N linhas por N caracteres\"", rosto.parte == null && "\"Nª Parte\""].filter(Boolean);
    apontar("AVISO-13", rosto.temProduzido, 0, linhas[rosto.temProduzido].length, null, `Falta ${falta.join(", ")}.`);
  }
}

// ERRO-01 e ERRO-18: linha que começa com "<".
function revisarComando(linha, numero, comando, cabecalho, apontar) {
  const s = linha.trimEnd();
  const tipo = comando?.tipo;
  // Comando válido com texto depois do ">": o texto some.
  const primeiro = s.indexOf(">");
  if (comando && tipo !== "comentario" && tipo !== "anotacao" && tipo !== "titulo-texto" && primeiro > 0 && primeiro < s.length - 1) {
    apontar("ERRO-01", numero, primeiro + 1, s.length, "Passe o texto para a linha de baixo.", `O texto depois de ${s.slice(0, primeiro + 1)} não vai para o braille.`);
    return;
  }
  if (tipo === "invalido") {
    apontar("ERRO-01", numero, 0, s.length, null, comando.aviso?.replace("{linha}", String(numero + 1)) || "Comando inválido.");
    return;
  }
  if (tipo === "transpaginacao" && comando.imprimir) {
    apontar("ERRO-01", numero, 0, s.length, "A página em tinta é só o número: <123>.", "Página em tinta com outros caracteres.");
    return;
  }
  if (tipo !== "comentario") return;
  // Parece um comando com erro de digitação: <R++>, <r_>, <P>>, <r>, <P, <e+>...
  if (/^<[A-Za-z][^\s>]{0,3}>?\S{0,2}$/.test(s) && !/^<\*/.test(s)) {
    apontar("ERRO-01", numero, 0, s.length, "Corrija o comando (<P>, <R+>, <R->, <F->, <F+>, <S+>, <S->, <I+>, <I->, <T…>).", `Comando desconhecido: ${s}`);
    return;
  }
  // Comentário fora do cabeçalho que parece texto: vai sumir do braille.
  if (!cabecalho && !/^<\s*\*/.test(s) && /\p{L}{3,}.*\s\S/u.test(s) && !/^<!--/.test(s)) {
    apontar("ERRO-18", numero, 0, s.length, "Se é texto, comece a linha com `< ou com um espaço.", null);
  }
}

function revisarLinha(linha, numero, { recuo, lead, preTexto }, apontar, linhas) {
  // Nos pré-textuais (antes do <T+N>) ficam a ficha catalográfica, o sumário e os créditos, com
  // pontuação e recuos próprios: as regras de digitação do texto corrido não valem ali.
  const sumario = /:{3,}\s*\d+\s*$/.test(linha);
  // ERRO-05: nota sem maiúscula ou com espaço depois da abertura
  for (const marca of linha.matchAll(/_`\[(.?)/g)) {
    const depois = marca[1];
    if (depois === "" || depois === "{" || /\p{Lu}/u.test(depois) || depois === "(" || /\d/.test(depois)) continue;
    const sugestao = /\s/.test(depois) ? "Tire o espaço depois de _`[." : "Escreva a primeira letra em maiúscula.";
    apontar("ERRO-05", numero, marca.index, marca.index + 4, sugestao);
  }
  // AVISO-19: nota colada ao texto anterior (2016._`[)
  for (const marca of linha.matchAll(/(?<=[\p{L}\d.,;:)\]])_`\[/gu)) {
    apontar("AVISO-19", numero, marca.index, marca.index + 3, "Ponha um espaço antes de _`[.");
  }
  // AVISO-01: tipo de imagem com erro de digitação
  for (const marca of linha.matchAll(/_`\[\{?(\p{L}+)/gu)) {
    const palavra = marca[1];
    const minuscula = palavra.toLowerCase();
    if (TIPOS.has(minuscula) || palavra.length < 5) continue;
    const parecida = TIPOS_DE_IMAGEM.find((tipo) => {
      const d = distancia(minuscula, tipo.toLowerCase());
      return d > 0 && d <= 2;
    });
    if (parecida) apontar("AVISO-01", numero, marca.index + 3, marca.index + 3 + marca[0].length - 3, `Troque "${palavra}" por "${parecida}".`);
  }
  // AVISO-32: palavra repetida ("dentro dentro"); "que que" e "se se" também
  if (!linha.startsWith("<")) {
    for (const marca of linha.matchAll(/(?<![\p{L}{])(\p{L}{2,})\s+\1(?!\p{L})/giu)) {
      if (/^(\p{L})\1*$/u.test(marca[1])) continue;
      apontar("AVISO-32", numero, marca.index, marca.index + marca[0].length, `Tire um “${marca[1]}”.`);
    }
  }
  // AVISO-30: "654–120": o traço do Word entre algarismos vira travessão no braille
  for (const marca of linha.matchAll(/\d\s?[–—]\s?\d/g)) {
    const traco = marca.index + marca[0].search(/[–—]/);
    apontar("AVISO-30", numero, traco, traco + 1, "Troque por -.");
  }
  // AVISO-02: nota que não termina em ponto
  for (const marca of linha.matchAll(/([^.!?"”'\s])\s*_`\]/g)) {
    apontar("AVISO-02", numero, marca.index, marca.index + marca[0].length);
  }
  // AVISO-03: recuo de 3 a 9 espaços
  if (lead >= 3 && lead <= 9 && !preTexto && !sumario) apontar("AVISO-03", numero, 0, lead, "Use 2 espaços para o parágrafo, 1 para começar na margem.");

  // AVISO-07: legenda, questão ou alternativa fora de <R+>
  if (!recuo && !preTexto && !sumario && (/^\s?_y\d+:/.test(linha) || /^\s?\d{1,2}\.\s+\p{L}/u.test(linha) || /^\s?[a-h]\)\s/.test(linha))) {
    apontar("AVISO-07", numero, 0, linha.length, "Ponha <R+> antes do bloco.");
  }
  // ERRO-19: questão ou alternativa sem espaço (4.Faça, a)Texto)
  const semEspaco = linha.match(/^\s?(\d{1,2}\.|[a-h]\))(?=\p{L})/u);
  if (semEspaco && !/^\s?\d{1,2}\.(ed|ª|º)/i.test(linha)) {
    const de = linha.indexOf(semEspaco[1]) + semEspaco[1].length;
    apontar("ERRO-19", numero, de - semEspaco[1].length, de, `Escreva "${semEspaco[1]} " com espaço.`);
  }

  const semUrl = linha.replace(/\S*(?:https?:|www\.|~,)\S*/g, (url) => " ".repeat(url.length));

  // ERRO-14: fórmula química em caixa alta
  for (const marca of semUrl.matchAll(/(?<![\p{L}\d{])[A-Z][A-Za-z\d]*\d[A-Za-z\d]*(?![\p{L}\d])/gu)) {
    if (!ehFormula(marca[0])) continue;
    const sugestao = marca[0].replace(/[A-Z]/g, (letra) => `{${letra.toLowerCase()}`);
    apontar("ERRO-14", numero, marca.index, marca.index + marca[0].length, `Digite ${sugestao}.`);
  }
  // ERRO-15: ordinal com letra
  for (const marca of semUrl.matchAll(/(?<![\p{L}\d.,/])(\d{1,3})([oa]s?)(?=\s+\p{L}{2,})/gu)) {
    const sinal = marca[2][0] === "o" ? "º" : "ª";
    apontar("ERRO-15", numero, marca.index, marca.index + marca[0].length, `Escreva ${marca[1]}${sinal}${marca[2].slice(1)}.`);
  }
  // ERRO-16: espaço antes de pontuação ou dentro do parêntese
  for (const marca of (preTexto ? "" : semUrl).matchAll(/(?<=[\p{L}\d)])\s+([,;!?]|:(?![o>])|\.(?!\.))(?=\s|$)/gu)) {
    apontar("ERRO-16", numero, marca.index, marca.index + marca[0].length, `Tire o espaço antes de "${marca[1]}".`);
  }
  for (const marca of semUrl.matchAll(/(?<!`)\(\s+(?=\S)|(?<=[\p{L}\d.])\s+\)/gu)) {
    apontar("ERRO-16", numero, marca.index, marca.index + marca[0].length, "Tire o espaço junto do parêntese.");
  }
  // ERRO-17: travessão colado; meia-risca e travessão digitados
  const semEndereco = semUrl.replace(/\S*`\/\S*/g, (pedaco) => " ".repeat(pedaco.length));
  for (const marca of semEndereco.matchAll(/(?<=[\p{L}\d])--(?!-)|(?<![-\s]|^)--(?=[\p{L}\d])|(?<=^|\s)--(?=[\p{L}\d])/gu)) {
    apontar("ERRO-17", numero, marca.index, marca.index + 2, "Deixe o travessão entre espaços: \" -- \".");
  }
  for (const marca of linha.matchAll(/[–—]/g)) {
    apontar("ERRO-17", numero, marca.index, marca.index + 1, "Digite -- (travessão braille).");
  }
  // ERRO-20: R$ separado do número
  for (const marca of linha.matchAll(/R\$\s+(?=\d|#)/g)) {
    apontar("ERRO-20", numero, marca.index, marca.index + marca[0].length, "Tire o espaço: R$45,00.");
  }
  // ERRO-22: chave de conjunto sem o sinal simples ({0, 1} vira maiúscula e grau no braille)
  for (const marca of semUrl.matchAll(/(?<!`)\{(?=[\d.\s,-])|(?<![`\d\s{])\}(?=[\s.,;)]|$)/g)) {
    apontar("ERRO-22", numero, marca.index, marca.index + 1, `Digite \`${marca[0]}.`);
  }
  // ERRO-21: endereço com / ou _ sem código
  for (const url of linha.matchAll(/\S*(?:https?:|www\.)\S*/g)) {
    const barra = url[0].search(/(?<!`)\//);
    if (barra >= 0) apontar("ERRO-21", numero, url.index + barra, url.index + barra + 1, "No endereço, a barra é `/.");
    const sub = url[0].search(/(?<![{`])_/);
    if (sub >= 0) apontar("ERRO-21", numero, url.index + sub, url.index + sub + 1, "No endereço, o sublinhado é {-.");
  }

  // AVISO-09: fração com barra
  for (const marca of semUrl.matchAll(/(?<![`\d/.\p{L}-])(\d{1,3})\/(\d{1,3})(?![\d/])/gu)) {
    if (/\b(crb|cdd|cdu|lei)\b/i.test(linha.slice(Math.max(0, marca.index - 12), marca.index))) continue;
    apontar("AVISO-09", numero, marca.index, marca.index + marca[0].length, `Se é fração, digite \`${marca[0]}.`);
  }
  // AVISO-10: ponto de milhar em número de 4 algarismos
  for (const marca of semUrl.matchAll(/(?<![\d.,]|lei |nº |n\. )(\d\.\d{3})(?![\d.,]\d)/gi)) {
    apontar("AVISO-10", numero, marca.index, marca.index + marca[0].length, `Escreva ${marca[0].replace(".", "")}.`);
  }
  // AVISO-11: espaço antes de % ou °C
  for (const marca of semUrl.matchAll(/(?<=\d)\s+(%|°[CF]?)/g)) {
    apontar("AVISO-11", numero, marca.index, marca.index + marca[0].length, `Cole "${marca[1]}" ao número.`);
  }
  // AVISO-12: mais de três palavras seguidas em caixa alta
  const referencia = /Fonte:|Dispon[íi]vel|Acesso em|Accessed|\(Brasil\)|^\s*\p{Lu}{2,}[\p{Lu}\s]*,/u.test(linha);
  for (const marca of (referencia ? "" : semUrl).matchAll(/\b\p{Lu}{2,}(?:\s+\p{Lu}{2,}){3,}\b/gu)) {
    apontar("AVISO-12", numero, marca.index, marca.index + marca[0].length);
  }
  // AVISO-14: ºC com ordinal; índice antes de número em potência de 10
  for (const marca of linha.matchAll(/\dº[CFcf]|\b10í\d/g)) {
    const sugestao = marca[0].includes("º") ? "Use ° (grau), não º (ordinal)." : "Use â (expoente): 10â9.";
    apontar("AVISO-14", numero, marca.index, marca.index + marca[0].length, sugestao);
  }
  // AVISO-20: referência à página do original
  for (const marca of linha.matchAll(/\b(n?esta|desta|na|da) página( ao lado| seguinte| anterior)?\b|\bpágina ao lado\b/gi)) {
    if (linhas && /^\s?_y\d+:/.test(linha)) continue;
    apontar("AVISO-20", numero, marca.index, marca.index + marca[0].length);
  }
  // AVISO-21: dois espaços no meio do texto
  const letras = (linha.match(/\p{L}/gu) || []).length;
  const desenho = letras < linha.replace(/\s/g, "").length * 0.6;
  for (const marca of (desenho ? "" : linha.trimEnd()).matchAll(/(?<=\S) {2,}(?=\S)/g)) {
    if (/::/.test(linha) || /^\s?[õé_~`{#?]\S*\s{2}/.test(linha)) break; // sumário e listas de símbolos
    apontar("AVISO-21", numero, marca.index, marca.index + marca[0].length, "Deixe um espaço só.");
  }
  // AVISO-22: marcador digitado com * ou -
  if (/^\s*[*-]\s+\p{L}/u.test(linha) && !/^\s*--/.test(linha)) {
    const de = linha.search(/[*-]/);
    apontar("AVISO-22", numero, de, de + 1, "Use õo (círculo) como marcador.");
  }
  // AVISO-23: "Fonte" no meio da legenda
  for (const marca of linha.matchAll(/\d: Fonte/gi)) {
    apontar("AVISO-23", numero, marca.index + 3, marca.index + marca[0].length);
  }
}

// AVISO-16: entrada da lista de símbolos que não está no modelo.
function revisarListaDeSimbolos(linha, numero, apontar) {
  const corpo = linha.trimStart();
  const entrada = corpo.match(/^(\S+(?: ou \S+)*)\s{2,}(\S.*)$/);
  if (!entrada || entrada[1].length > 14) return;
  const [, codigo, descricao] = entrada;
  const sem = (texto) => texto.replaceAll("*", "").toLowerCase();
  const conhecida = LISTA_DE_SIMBOLOS.some(([outro, comeco]) => outro === codigo || sem(descricao).startsWith(comeco.toLowerCase()));
  if (!conhecida) apontar("AVISO-16", numero, 0, linha.length, null, `${codigo} — ${descricao.trim()}`);
}

// ── Regras sobre a paginação ────────────────────────────────────────────────────────────────

// ERRO-26: quadro (<F->) em que a linha de conteúdo, no braille, não tem o tamanho da moldura.
// No texto, "lAntepassado _" e "!::::::::::::ÿ" têm 14 caracteres, mas no braille a linha de
// dentro tem 15 celas (o sinal de maiúscula), e o lado direito fica uma cela para fora.
const MOLDURA = /^\s*[!hr][:ÿjw]*[ÿjw]\s*$/;
const CONTEUDO_DE_QUADRO = /^\s*l.*_\s*$/;
function revisarMolduras(linhas, faixas, apontar) {
  const celas = new Map();
  for (const faixa of faixas) {
    if (faixa.tipo !== "texto" || faixa.linha == null || celas.has(faixa.linha)) continue;
    const lista = faixa.braille || [];
    let fim = lista.length;
    while (fim > 0 && lista[fim - 1].tipo === "espaco") fim -= 1;
    celas.set(faixa.linha, fim);
  }
  let fixa = false;
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const linha = linhas[numero];
    if (/^<f-\s*>/i.test(linha.trim())) fixa = true;
    else if (/^<f\+\s*>/i.test(linha.trim())) fixa = false;
    if (!fixa || !CONTEUDO_DE_QUADRO.test(linha) || !celas.has(numero)) continue;
    const vizinha = [numero - 1, numero + 1].find((outra) => MOLDURA.test(linhas[outra] || "") && celas.has(outra) && linhas[outra].trimEnd().length === linha.trimEnd().length);
    if (vizinha == null) continue;
    const dentro = celas.get(numero);
    const moldura = celas.get(vizinha);
    if (dentro !== moldura) {
      const lado = linha.lastIndexOf("_");
      apontar("ERRO-26", numero, lado, lado + 1,
        dentro > moldura ? `Tire ${dentro - moldura} espaço(s) antes do _.` : `Acrescente ${moldura - dentro} espaço(s) antes do _.`,
        `No braille, a linha tem ${dentro} celas e a moldura ${moldura}.`);
    }
  }
}

// AVISO-31: o mesmo pareamento de grifo da tinta; o que ela manda para a conferência, a revisão
// aponta no texto (o braille sai com o sinal de grifo onde o "*" está).
function revisarGrifos(linhas, apontar) {
  const fixas = [];
  let fixa = false;
  for (const linha of linhas) {
    if (/^<f-\s*>/i.test(linha.trim())) fixa = true;
    else if (/^<f\+\s*>/i.test(linha.trim())) fixa = false;
    fixas.push(fixa);
  }
  for (const aviso of parearGrifos(linhas, fixas).avisos) {
    // Entrada da lista de símbolos ("é*  asterisco", "? *  abre e fecha parênteses").
    if (/^\s*\S{1,4}(?: \S{1,4})?\s{2,}\p{L}/u.test(linhas[aviso.linha] || "")) continue;
    apontar("AVISO-31", aviso.linha, aviso.coluna, aviso.coluna + 1, null, aviso.texto);
  }
  // AVISO-33: os códigos que a tinta converte e manda para a conferência. Um por linha, e fora
  // do desenho (<F->), onde "#a #b #c" são os rótulos da grade.
  const apontadas = new Set();
  for (const aviso of conferenciasDosCodigos(linhas, fixas)) {
    if (fixas[aviso.linha] || apontadas.has(aviso.linha)) continue;
    apontadas.add(aviso.linha);
    apontar("AVISO-33", aviso.linha, aviso.coluna, aviso.coluna + 1, null, aviso.texto);
  }
}

function revisarPaginas(linhas, faixas, paginacao, apontar, extras = {}) {
  const porPagina = new Map();
  for (const faixa of faixas) {
    if (!porPagina.has(faixa.pagina)) porPagina.set(faixa.pagina, []);
    porPagina.get(faixa.pagina).push(faixa);
  }
  const textos = faixas.filter((faixa) => faixa.tipo === "texto");
  // Linhas do texto com corte automático do BF (a paginação os conhece; ver revisarQuebras).
  const automaticas = new Set(quebrasRuins(paginacao.estrutura || []).map((ruim) => ruim.linhaBraille));
  const ehRomano = (indice) => /^[ivxlcdm]+$/i.test(paginacao.estrutura?.[indice]?.numeroTexto || "");
  const numeroDa = (indice) => Number(paginacao.estrutura?.[indice]?.numeroTexto);

  for (let i = 0; i < textos.length; i += 1) {
    const faixa = textos[i];
    const tinta = (faixa.tinta || "").trimEnd();
    const proxima = textos[i + 1];
    if (!/\p{L}-$/u.test(tinta) || /--$/.test(tinta)) continue;
    // Hífen gravado à mão no texto (não é corte automático; esses vêm de revisarQuebras).
    if (!automaticas.has(faixa.linha)) {
      const dessaPagina = porPagina.get(faixa.pagina).filter((item) => item.tipo === "texto");
      // ERRO-09: hífen na última linha da página
      if (dessaPagina[dessaPagina.length - 1] === faixa) apontar("ERRO-09", faixa.linha, 0, 0, "Leve a palavra inteira para a página seguinte.", `Linha: "${tinta.trim().slice(-30)}"`);
      // ERRO-10: uma letra só antes do hífen (ou depois, na linha de baixo)
      const fragmento = tinta.match(/(?:^|[\s(“"'])\{?(\p{L})-$/u);
      const depois = proxima?.tinta?.trimStart().match(/^(\p{L})(?=[\s.,;:!?)”"]|$)/u);
      if (fragmento || (depois && proxima.linha === faixa.linha)) {
        apontar("ERRO-10", faixa.linha, 0, 0, "Quebre a linha do texto antes da palavra e comece a linha nova com um espaço.", `"${tinta.trim().slice(-20)}" / "${(proxima?.tinta || "").trim().slice(0, 20)}"`);
      }
    }
    // ERRO-11: a quebra caiu no hífen de um composto e a linha de baixo não repete o hífen
    if (proxima && !proxima.tinta.trimStart().startsWith("-")) {
      const antes = tinta.match(/(\p{L}+)-$/u)?.[1];
      const comeco = proxima.tinta.trimStart().match(/^\p{L}+/u)?.[0];
      const origem = linhas[faixa.linha] || "";
      if (antes && comeco && origem.includes(`${antes}-${comeco}`) && !origem.includes(`${antes}${comeco}`) && !origem.includes(`${antes}-\n`)) {
        // O texto tem o hífen ali, mas a tinta da linha de baixo não o repete.
        apontar("ERRO-11", proxima.linha, 0, 0, "Repita o hífen no começo da linha seguinte.", `"${antes}-" / "${comeco}"`);
      }
    }
  }

  // AVISO-05: unidade ou capítulo fora da face A ou no meio da página
  // AVISO-06: título sozinho no pé da página
  for (const [indice, lista] of porPagina) {
    const corpo = lista.filter((item) => item.tipo === "texto" || item.tipo === "branco");
    const textosDaPagina = corpo.filter((item) => item.tipo === "texto");
    textosDaPagina.forEach((faixa, posicao) => {
      const tinta = (faixa.tinta || "").trim();
      if (!faixa.centro || !/^(unidade|cap[íi]tulo)\s+[\divxlc]+\b/i.test(tinta) || /::/.test(tinta)) return;
      const anterior = textosDaPagina[posicao - 1];
      const mesmoTitulo = anterior && anterior.centro;
      if (posicao > 0 && !mesmoTitulo) {
        apontar("AVISO-05", faixa.linha, 0, 0, "Comece a unidade/capítulo numa página nova (<P>).", "Começa no meio da página.");
      } else if (extras.comInterponto && !ehRomano(indice) && numeroDa(indice) % 2 === 0) {
        apontar("AVISO-05", faixa.linha, 0, 0, "Deixe o verso em branco (mais um <P>) para começar na página ímpar.", `Começa na página ${numeroDa(indice)} (par).`);
      }
    });
    const ultimas = corpo.slice(-2);
    const ultimaTexto = [...corpo].reverse().find((item) => item.tipo === "texto");
    if (ultimaTexto && ultimas.includes(ultimaTexto)) {
      const posicao = corpo.indexOf(ultimaTexto);
      const antes = corpo[posicao - 1];
      const tinta = (ultimaTexto.tinta || "").trim();
      const seguinte = porPagina.get(indice + 1)?.find((item) => item.tipo === "texto");
      const pareceTitulo = /^[\p{Lu}{]/u.test(tinta) && !/[=+÷"ÿ<>]|\d{2}/.test(tinta);
      if (pareceTitulo && antes?.tipo === "branco" && tinta.length <= 30 && !/[.,;:!?\])”"*]$/.test(tinta) && seguinte && seguinte.linha !== ultimaTexto.linha && !/^[õ_é#~]/.test(tinta)) {
        apontar("AVISO-06", ultimaTexto.linha, 0, 0, "Leve o título para a página seguinte (<P> antes dele).", `"${tinta}"`);
      }
    }
  }

  revisarQuebras(linhas, paginacao, apontar);
  revisarSumario(linhas, textos, paginacao, apontar, extras);
}

// ERRO-09 e ERRO-10: o corte do BF que fere a regra da equipe (a paginação é a do BF). O Braúna
// grava a quebra forçada ao salvar; até lá, o corte aparece aqui.
// AVISO-26: cada quebra forçada gravada no texto, para alguém conferir; a que sobrou de uma
// versão anterior do texto (a palavra já cabe na linha de cima) pede para ser tirada.
function revisarQuebras(linhas, paginacao, apontar) {
  for (const cortado of enderecosCortados(paginacao.estrutura || [], linhas)) {
    const { linha, coluna } = cortado.palavra;
    const numero = paginacao.estrutura?.[cortado.pagina]?.numeroTexto ?? String(cortado.pagina + 1);
    apontar("ERRO-23", linha, coluna, coluna + cortado.endereco.length,
      "Quebre o endereço à mão: ~ no fim da linha, num ponto como / ou ., e a linha de baixo começando com dois espaços.",
      `“${cortado.endereco}” foi separado com hífen na página braille ${numero}.`);
  }
  for (const ruim of quebrasRuins(paginacao.estrutura || [])) {
    const { linha, coluna } = ruim.palavra;
    const palavra = (linhas[linha] || "").slice(coluna).match(/^\S+/)?.[0] || "";
    const regra = ruim.regra === "A8" ? "ERRO-09" : "ERRO-10";
    apontar(regra, linha, coluna, coluna + palavra.length,
      `Ao salvar, o Braúna grava uma quebra forçada antes de “${palavra}” (ou agora, em Revisão > Gravar quebras forçadas). Se a linha a mais não couber antes do <P>, redistribua a página.`,
      ruim.regra === "A8" ? `“${palavra}” seria separada na última linha da página.` : `“${palavra}” seria separada deixando uma letra sozinha.`);
  }
  for (const quebra of quebrasGravadas(linhas)) {
    const sobra = quebraSobrando(paginacao.estrutura || [], quebra.linha);
    apontar("AVISO-26", quebra.linha + 1, 0, (linhas[quebra.linha + 1] || "").length,
      sobra ? "A quebra não faz mais falta: tire a linha de marcação e o espaço do começo da linha." : null,
      sobra
        ? `“${quebra.palavra}” já cabe na linha de cima; a quebra (${quebra.motivo}) sobrou de uma versão anterior do texto.`
        : `“${quebra.palavra}” começa a linha para o BF não separar a palavra (${quebra.motivo}).`);
  }
}

// ERRO-06: o sumário com a página braille onde o título realmente está.
function revisarSumario(linhas, textos, paginacao, apontar, extras = {}) {
  // ERRO-25: a linha da entrada virou duas no braille (o número foi para a linha de baixo).
  // Vale com ou sem numeração de página.
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const m = linhas[numero].match(/^(.*?\S)\s*:{3,}\s*(\d{1,4})\s*$/);
    if (!m || linhas[numero].startsWith("<")) continue;
    if (textos.filter((faixa) => faixa.linha === numero).length > 1) {
      const pontos = linhas[numero].match(/:{3,}/);
      apontar("ERRO-25", numero, pontos ? pontos.index : 0, linhas[numero].length,
        "Tire pontos do pontilhado até a entrada caber numa linha.", `“${m[1].trim().slice(0, 40)}”: o número ${m[2]} ficou sozinho na linha de baixo.`);
    }
  }
  const rotulos = (paginacao.estrutura || []).map((pagina) => pagina.numeroTexto);
  const numeros = rotulos.map((rotulo) => (/^\d+$/.test(rotulo || "") ? Number(rotulo) : null));
  const validos = numeros.filter((valor) => valor != null);
  if (!validos.length) return;
  const menor = Math.min(...validos);
  const maior = Math.max(...validos);
  const entradas = [];
  const conferidas = [];
  for (let numero = 0; numero < linhas.length; numero += 1) {
    const m = linhas[numero].match(/^(.*?\S)\s*:{3,}\s*(\d{1,4})\s*$/);
    if (!m) continue;
    // A entrada pode começar em linhas de cima (continuações recuadas).
    let titulo = m[1].trim();
    for (let acima = numero - 1; acima >= 0 && numero - acima <= 4; acima -= 1) {
      const linha = linhas[acima];
      if (!linha.trim() || linha.startsWith("<") || /:{3,}\s*\d+\s*$/.test(linha)) break;
      titulo = `${linha.trim().replace(/-$/, "")}${linha.trim().endsWith("-") ? "" : " "}${titulo}`;
      if (!/^\s{2}/.test(linhas[numero]) && !/^\s{2}/.test(linhas[acima + 1])) break;
    }
    entradas.push({ numero, titulo, declarada: Number(m[2]), de: linhas[numero].lastIndexOf(m[2]) });
  }
  if (!entradas.length) return;
  // Entradas ancoradas (sumario.js): a página é a do título com a mesma âncora, nesta parte ou
  // em outra parte aberta (extras.titulos: id → página, montado pelo app). Elas são acertadas
  // sozinhas; o ERRO-06 só aparece enquanto o acerto não foi feito.
  const ancoradas = new Map(lerEntradas(linhas).filter((entrada) => entrada.id != null).map((entrada) => [entrada.linha, entrada.id]));
  const titulosAqui = titulosAncorados([linhas]);
  const paginaDoTitulo = (linha) => {
    const faixa = textos.find((item) => item.linha >= linha);
    return faixa ? numeros[faixa.pagina] : null;
  };
  const semAncora = [];
  for (const entrada of entradas) {
    const id = ancoradas.get(entrada.numero);
    if (id == null) {
      semAncora.push(entrada);
      continue;
    }
    let real = null;
    if (titulosAqui.has(id)) real = paginaDoTitulo(titulosAqui.get(id).linha);
    else if (extras.titulos) {
      if (!extras.titulos.has(id)) {
        apontar("AVISO-28", entrada.numero, 0, 0, "Ligue a entrada de novo (Revisão > Ligar sumário aos títulos) ou apague a âncora.", `Âncora S${id}: "${entrada.titulo.slice(0, 40)}".`);
        continue;
      }
      real = extras.titulos.get(id);
    }
    if (real != null && real !== entrada.declarada) {
      apontar("ERRO-06", entrada.numero, entrada.de, entrada.de + String(entrada.declarada).length, `Troque ${entrada.declarada} por ${real}: o Braúna acerta sozinho as entradas ligadas ao título.`, `"${entrada.titulo.slice(0, 40)}" está na página ${real}.`);
    }
  }
  if (!semAncora.length) return;
  if (ancoradas.size || semAncora.length >= 3) {
    apontar("AVISO-27", semAncora[0].numero, 0, 0, "Use Revisão > Ligar sumário aos títulos.", `${semAncora.length} ${semAncora.length === 1 ? "entrada" : "entradas"} do sumário sem âncora: o número delas não é acertado sozinho.`);
  }
  const ultimaLinhaDoSumario = entradas[entradas.length - 1].numero;
  const corpo = textos.filter((faixa) => faixa.linha > ultimaLinhaDoSumario).map((faixa) => ({ faixa, texto: normal(faixa.tinta || "") }));
  for (const entrada of semAncora) {
    if (entrada.declarada < menor || entrada.declarada > maior) continue;
    const chave = normal(entrada.titulo).slice(0, 14);
    if (chave.length < 6) continue;
    const candidatas = [];
    for (let i = 0; i < corpo.length; i += 1) {
      const junto = corpo[i].texto + (corpo[i + 1]?.texto || "");
      const origem = (corpo[i].faixa.tinta || "").trim();
      const titulo = corpo[i].faixa.centro || (origem.length <= 40 && !/[.;,]$/.test(origem));
      if (titulo && corpo[i].texto.length >= 4 && junto.startsWith(chave)) {
        const valor = numeros[corpo[i].faixa.pagina];
        if (valor != null) candidatas.push(valor);
      }
    }
    if (!candidatas.length) continue;
    const real = candidatas.reduce((melhor, valor) => (Math.abs(valor - entrada.declarada) < Math.abs(melhor - entrada.declarada) ? valor : melhor));
    // Diferença grande quase sempre é o título achado em outro lugar (uma menção no texto).
    if (Math.abs(real - entrada.declarada) <= 6) conferidas.push({ ...entrada, real, diferenca: real - entrada.declarada });
  }
  // Várias entradas seguidas com a mesma diferença: a paginação mudou daquele ponto em diante
  // depois que o sumário foi feito. Vira um apontamento só para o trecho todo.
  let i = 0;
  while (i < conferidas.length) {
    const item = conferidas[i];
    let fim = i;
    while (fim + 1 < conferidas.length && conferidas[fim + 1].diferenca === item.diferenca) fim += 1;
    const quantas = fim - i + 1;
    if (item.diferenca !== 0) {
      if (quantas >= 3) {
        const sentido = item.diferenca > 0 ? "depois" : "antes";
        apontar("ERRO-06", item.numero, item.de, item.de + String(item.declarada).length, `Some ${item.diferenca > 0 ? "+" : ""}${item.diferenca} a estas entradas (ou gere o sumário de novo).`,
          `${quantas} entradas seguidas, da linha ${item.numero + 1} à ${conferidas[fim].numero + 1}, estão ${Math.abs(item.diferenca)} página(s) ${sentido} do que o sumário diz: a paginação mudou depois que ele foi feito.`);
      } else {
        for (let k = i; k <= fim; k += 1) {
          const outro = conferidas[k];
          apontar("ERRO-06", outro.numero, outro.de, outro.de + String(outro.declarada).length, `Troque ${outro.declarada} por ${outro.real}.`, `"${outro.titulo.slice(0, 40)}" está na página ${outro.real}.`);
        }
      }
    }
    i = fim + 1;
  }
}

// Relatório em texto, no formato que a equipe já conhecia do BAMF.
export function relatorioRevisao(resultado, nome = "") {
  const linhas = [`Revisão${nome ? ` de ${nome}` : ""}: ${resultado.resumo.erros} erro(s), ${resultado.resumo.avisos} aviso(s).`, ""];
  for (const item of resultado.ocorrencias) {
    const onde = `Linha ${item.linha + 1}${item.pagina ? `, página ${item.pagina}` : ""}`;
    const extra = [item.detalhe, item.sugestao].filter(Boolean).join(" ");
    linhas.push(`[${item.gravidade}] ${onde}: ${item.titulo}.${extra ? ` ${extra}` : ""} Trecho: ${item.trecho}`);
  }
  return linhas.join("\n");
}
