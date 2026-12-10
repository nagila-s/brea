import { tabelas } from "./tabelas.js";
import { classificar, formatoDoArquivo, preparar, reescreverFormato, resumo } from "./comandos.js?edicao=30";
import { formatar } from "./pagina.js?edicao=46";
import { contarQuebras, finalizarTexto, mesmoBraille, paginasAntesDasQuebras, paginasEsvaziadas, removerQuebras } from "./finalizar.js?edicao=14";
import { marcasPorLinha, montarFaixas } from "./faixas.js?edicao=40";
import { montarTinta, parearGrifos, relatorioTinta } from "./tinta.js?edicao=33";
import { REGRAS, relatorioRevisao, revisar } from "./revisor.js?edicao=28";
import { conferirDocx, gerarDocx } from "./docx.js?edicao=30";
import { ignorarNoLivro } from "./ortografia.js?edicao=4";
import { criarJanela } from "./pareada.js?edicao=44";
import { linhaDoInicio, numerarPartes, numeroDaParte, ordenarPartes, tituloDaParte, ultimaPagina } from "./partes.js?edicao=2";
import { forcarQuebras } from "./quebras.js?edicao=4";
import { acertarSumario, ligarSumario, titulosAncorados } from "./sumario.js?edicao=2";
import { mencoesDePagina } from "./mencoes.js?edicao=1";
import { grafias, procurarGrafias } from "./grafias.js?edicao=1";
import { escolherParaAbrir, escolherParaSalvar, gravarNoArquivo, guardarAlcas, lerAlcas, podeGravarNoArquivo } from "./arquivos.js?edicao=1";
import { avisoDeFaltantes, codificarParaBrailleFacil } from "./codificacao.js?edicao=1";
import {
  aoDigitarMenor,
  aoEnter,
  apagarNaBorda,
  editavel,
  ehComando,
  palavraEm,
  trocaPreservandoCodigos,
  selecaoNaFaixa,
  foraDeLinhaEscondida,
  indiceDaPosicao,
  iniciosDasLinhas,
  linhaDoIndice,
  moverLinha,
  posicaoNaFaixa,
  vizinhaEditavel,
} from "./cursor_pareado.js?edicao=42";
import { nomesPontos, traduzir, unicodeDaCela } from "./motor.js?edicao=28";
import {
  apararFim,
  centrarFisico,
  centrarPorEspacos,
  dividirLinhas,
  quadrinho,
} from "./edicao.js?edicao=2";

const CHAVE = "brauna-editor-v1";
// Nome com que o texto e as opções ficavam guardados no navegador até 26/11/2026. Na primeira
// abertura depois disso, o que estava lá passa para CHAVE (ver migrarChave).
const CHAVE_ANTERIOR = "braille-facil-editor-v1";
const $ = (id) => document.getElementById(id);

const estado = {
  nome: "sem título",
  // Alça do arquivo aberto (arquivos.js), quando há uma só parte; com abas, cada aba tem a sua.
  alca: null,
  sujo: false,
  persistTimer: 0,
  tituloTimer: 0,
  fonte: 22,
};

function semAcento(texto) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// O formato declarado nos comentários do começo do arquivo (<*** 28 linhas x 34 caracteres>,
// <*** com interponto>...) vale sobre a configuração: cada livro traz o seu.
// `texto`: o de outra parte aberta (abas); sem ele, o do editor.
function formatoDoTexto(texto = $("texto").value) {
  return formatoDoArquivo(texto.slice(0, 4000).split("\n"));
}

function opcoes(texto) {
  const arquivo = formatoDoTexto(texto);
  const interponto = arquivo.interponto ?? $("interponto").checked;
  return {
    codigo: $("codigo").value,
    matematica: $("matematica").checked,
    maiuscula: $("maiuscula").checked,
    maiusculaPalavra: $("maiuscula-palavra").checked,
    numero: $("numero").checked,
    correcoes: { caracteres: {}, matematica: {}, sinais: {} },
    comTitulo: $("com-titulo").checked,
    tiraBrancas: $("tira-brancas").checked,
    numeracao: Number($("numeracao").value) || 0,
    colunasPadrao: arquivo.colunas || Number($("colunas-padrao").value) || 34,
    linhasPadrao: arquivo.linhas || Number($("linhas-padrao").value) || 28,
    autoFormata: $("auto-formata").checked,
    silabas: arquivo.silabas ?? $("silabas-padrao").checked,
    interponto: interponto ? true : null,
  };
}

function grupoNoCursor(lista, coluna) {
  return lista.find((grupo) => coluna >= grupo.de && coluna < grupo.ate)
    || lista.find((grupo) => coluna > 0 && coluna === grupo.ate);
}

function linhasDoTexto() {
  return $("texto").value.split("\n");
}

// Linha e coluna do cursor sem partir o texto inteiro: num livro grande isso roda várias
// vezes por tecla.
const contagem = { valor: null, total: 1 };

function quebrasAte(valor, ate) {
  let total = 0;
  for (let i = valor.indexOf("\n"); i !== -1 && i < ate; i = valor.indexOf("\n", i + 1)) total += 1;
  return total;
}

function posicao() {
  const area = $("texto");
  const valor = area.value;
  const ate = area.selectionStart;
  if (contagem.valor !== valor) {
    contagem.valor = valor;
    contagem.total = quebrasAte(valor, Infinity) + 1;
  }
  const inicio = ate === 0 ? 0 : valor.lastIndexOf("\n", ate - 1) + 1;
  const fim = valor.indexOf("\n", ate);
  return {
    linha: quebrasAte(valor, ate),
    coluna: ate - inicio,
    selecionados: area.selectionEnd - area.selectionStart,
    total: contagem.total,
    texto: valor.slice(inicio, fim === -1 ? valor.length : fim),
  };
}

function grupos(celas) {
  const saida = [];
  for (const cela of celas) {
    const ultimo = saida[saida.length - 1];
    if (ultimo && cela.bloco === ultimo.bloco) {
      ultimo.celas.push(cela);
      if (cela.rotulo) ultimo.rotulo = cela.rotulo;
      ultimo.ate = cela.ate;
      continue;
    }
    saida.push({
      rotulo: cela.rotulo || "",
      celas: [cela],
      de: cela.de,
      ate: cela.ate,
      bloco: cela.bloco,
      espaco: cela.tipo === "espaco",
    });
  }
  return saida;
}

function celasDaLinha(linha) {
  const resultado = traduzir(linha, opcoes());
  const paragrafo = resultado.paragrafos.find((item) => !item.vazio);
  return paragrafo ? paragrafo.celas : [];
}

const ORDEM = [0, 3, 1, 4, 2, 5];

function grade(dots) {
  const caixa = document.createElement("span");
  caixa.className = "grade";
  for (const bit of ORDEM) {
    const ponto = document.createElement("i");
    ponto.className = "ponto" + (dots[bit] === "1" ? " aceso" : "");
    caixa.append(ponto);
  }
  return caixa;
}

function atualizarStatus() {
  const cursor = posicao();
  const linha = cursor.texto;
  // Lin e Col são os da página braille (linhaNoStatus), não os do texto.
  if (!pareado.linhaNaPagina) {
    $("st-lin").textContent = `Lin: ${cursor.linha + 1}`;
    $("st-col").textContent = `Col: ${cursor.coluna + 1}`;
  }
  $("st-sel").textContent = `Sel: ${cursor.selecionados} | ${cursor.total}`;
  $("st-doc").textContent = estado.nome;
  const comando = classificar(linha);
  if (comando) {
    $("st-car").textContent = comando.rotulo;
  } else {
    const grupoAtual = grupoNoCursor(grupos(celasDaLinha(linha)), cursor.coluna);
    if (grupoAtual && grupoAtual.rotulo) {
      const pontos = grupoAtual.celas
        .filter((cela) => cela.tipo !== "espaco")
        .map((cela) => nomesPontos(cela.dots))
        .join(" ");
      $("st-car").textContent = `${grupoAtual.rotulo} · pontos ${pontos}`;
    } else {
      $("st-car").textContent = "";
    }
  }
  document.title = estado.sujo ? `* ${estado.nome} — Braúna` : `${estado.nome} — Braúna`;
  $("abas").children[partes.atual]?.classList.toggle("suja", estado.sujo);
  return cursor;
}

// Opções mudaram (código, fonte, menus): refaz tudo, inclusive as medidas.
function desenhar() {
  pareado.sujo = true;
  pareado.sujoTotal = true;
  atualizarStatus();
  desenharModoPareado();
}

// ---------- Editor pareado (PLANO-EDITOR) ----------
// O textarea é o modelo e recebe o teclado (acentos, colar, desfazer), mas fica invisível; o
// que a pessoa vê e clica são as faixas: tinta e braille lado a lado, linha a linha. O cursor
// é a posição no textarea.
const pareado = {
  texto: null,
  sujo: true,
  faixas: [],
  janela: null,
  sujoTotal: true,
  cursorFaixa: null,
  cursorColuna: 0,
  inicios: [0],
  colunaAlvo: null,
  ultimoIndice: 0,
  cursor: null,
  medidas: null,
};

function desenharModoPareado(seguir = true) {
  const area = $("texto");
  // Com as alturas medidas de novo (fonte, opções), a tela volta a mostrar o cursor.
  const remedir = pareado.sujoTotal;
  if (pareado.sujo || pareado.texto !== area.value) reconstruirPareado();
  posicionarCursorPareado(seguir || remedir);
}

// Só as faixas perto da tela existem no DOM (pareada.js); cada vez que a janela é redesenhada
// (rolagem, edição), o cursor e a seleção são pintados de novo nas faixas que apareceram.
function janelaPareada() {
  if (!pareado.janela) {
    pareado.janela = criarJanela($("pareada"), {
      aoDesenhar: () => {
        pintarSelecaoPareada();
        colocarCursorPareado();
      },
    });
    // A largura da vista decide o tamanho do braille; ela só é lida quando muda.
    new ResizeObserver(() => {
      pareado.largura = $("pareada").clientWidth;
      if (tamanhoDoBraille()) posicionarCursorPareado(false);
    }).observe($("pareada"));
  }
  return pareado.janela;
}

// O maior braille que cabe sem desalinhar da tinta: uma linha inteira de celas (as colunas da
// página) na metade do braille, e os pontos dentro da altura da faixa, que é a mesma da tinta.
// As proporções da cela (largura e altura dos pontos) vêm da própria fonte, medidas num canvas.
// Devolve true quando o tamanho mudou.
const FONTE_BRAILLE = '"Segoe UI Symbol", "Segoe UI", sans-serif';
let proporcoesDaCela = null;

function tamanhoDoBraille() {
  const raiz = $("pareada");
  const largura = pareado.largura ?? raiz.clientWidth;
  if (!largura) return false;
  if (!proporcoesDaCela) {
    const pincel = document.createElement("canvas").getContext("2d");
    pincel.font = `100px ${FONTE_BRAILLE}`;
    const medida = pincel.measureText("\u283f");
    proporcoesDaCela = { cela: medida.width / 100, pontos: (medida.actualBoundingBoxAscent + medida.actualBoundingBoxDescent) / 100 };
  }
  const { cela, pontos } = proporcoesDaCela;
  if (!cela || !pontos) return false;
  const colunas = pareado.formato?.colunas || 34;
  // Metade da vista, menos o recuo do lado braille (14px), a borda do meio e uma folga.
  const porLargura = (largura / 2 - 18) / (colunas * cela);
  // Os pontos ocupam até 86% da altura da faixa: sobra espaço para a seleção.
  const porAltura = (janelaPareada().alturaFaixa() * 0.86) / pontos;
  // E nunca maior que a fonte da tela (a da tinta): numa tela larga o braille crescia até o
  // dobro da tinta e o lado da tinta ficava pequeno. Para aumentar os dois, Configurar > Fonte.
  const teto = estado.fonte || 22;
  const valor = `${Math.max(10, Math.floor(Math.min(porLargura, porAltura, teto) * 2) / 2)}px`;
  if (raiz.style.getPropertyValue("--fonte-braille") === valor) return false;
  raiz.style.setProperty("--fonte-braille", valor);
  // A largura da cela muda: o cursor, a seleção e o clique no braille medem de novo.
  pareado.medidas = null;
  return true;
}

function reconstruirPareado() {
  const area = $("texto");
  const linhas = linhasDoTexto();
  const op = opcoes();
  const formato = formatar(linhas, op, false, { semVista: true });
  const janela = janelaPareada();
  pareado.faixas = montarFaixas(linhas, formato, op);
  marcarGrifos(linhas, pareado.faixas);
  pareado.linhaNaPagina = contarLinhasNasPaginas(pareado.faixas);
  pareado.texto = area.value;
  pareado.inicios = iniciosDasLinhas(area.value);
  pareado.sujo = false;
  janela.definir(pareado.faixas, formato.colunas);
  if (pareado.sujoTotal) janela.medir();
  pareado.sujoTotal = false;
  // O desenho fica para posicionarCursorPareado, que sabe para onde a tela vai.
  pareado.formato = { colunas: formato.colunas, altura: formato.altura, paginas: formato.paginas, avisos: formato.avisos || [] };
  pareado.estrutura = formato.estrutura || [];
  pareado.paginacao = formato;
  atualizarPaginasCurtas(op);
  tamanhoDoBraille();
  agendarTitulo();
  agendarNumeracao();
  agendarSumario();
  agendarContagemDeErros();
}

// Aviso de redistribuir (finalizar.js, paginasEsvaziadas). Compara a página que cada <P> fecha
// com a da reconstrução anterior; texto aberto agora ou opções mudadas recomeçam a conta. Fica
// numa faixa acima das páginas, sem interromper a digitação.
function atualizarPaginasCurtas(op) {
  const quebras = paginasAntesDasQuebras(pareado.estrutura);
  const chave = JSON.stringify(op);
  const comBase = !pareado.semBase && pareado.chaveDasQuebras === chave;
  pareado.paginasCurtas = comBase ? paginasEsvaziadas(pareado.quebras, quebras, pareado.paginasCurtas) : new Set();
  pareado.quebras = quebras;
  pareado.chaveDasQuebras = chave;
  pareado.semBase = false;
  mostrarAvisoDePaginas();
}

function paginasCurtas() {
  return [...(pareado.paginasCurtas || [])].sort((a, b) => a - b).map((k) => pareado.quebras[k]).filter(Boolean);
}

function mostrarAvisoDePaginas() {
  const aviso = $("aviso-paginas");
  const curtas = paginasCurtas();
  if (!curtas.length) {
    aviso.hidden = true;
    return;
  }
  const nome = (quebra) => pareado.estrutura[quebra.pagina]?.numeroTexto || String(quebra.pagina + 1);
  let texto;
  if (curtas.length === 1) {
    const [quebra] = curtas;
    texto = `A página ${nome(quebra)} ficou com ${quebra.usadas} de ${quebra.cabem} linhas antes de uma quebra <P>.`;
  } else {
    const nomes = curtas.map(nome);
    texto = `As páginas ${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]} ficaram com menos da metade das linhas antes de uma quebra <P>.`;
  }
  texto += " As quebras gravadas não se movem sozinhas: as páginas precisam ser redistribuídas.";
  const alvo = aviso.querySelector(".texto-aviso");
  if (alvo.textContent !== texto) alvo.textContent = texto;
  aviso.hidden = false;
}

// "Ver": leva o cursor ao fim da próxima página curta (depois da do cursor; volta ao começo).
function irParaPaginaCurta() {
  const curtas = paginasCurtas();
  if (!curtas.length) return;
  const atual = pareado.faixas[pareado.cursorFaixa]?.pagina ?? -1;
  const alvo = curtas.find((quebra) => quebra.pagina > atual) ?? curtas[0];
  const quebra = pareado.faixas.findIndex((faixa) => faixa.tipo === "quebra" && faixa.pagina === alvo.pagina + 1);
  const faixa = quebra >= 0 ? vizinhaVisivel(quebra, -1) : null;
  if (faixa == null) return;
  $("texto").focus({ preventScroll: true });
  irParaIndice(indiceDaPosicao(pareado.faixas, pareado.inicios, pareado.texto, { faixa, coluna: (pareado.faixas[faixa].tinta || "").length }));
  atualizarStatus();
  posicionarCursorPareado(true);
}

// ---------- Partes do livro abertas juntas, em abas (partes.js) ----------
// Abrir vários arquivos de uma vez põe cada um numa aba, na ordem das partes. O editor mostra
// uma parte por vez; as outras ficam guardadas aqui (texto, "não salvo", cursor e rolagem).
// Com uma parte só, `abas` fica vazia e o editor é o de sempre.
// O <t+N> de cada parte é acertado sozinho a partir da última página da anterior, e o que
// mudou aparece na faixa de aviso. `ultimas[i]`: a última página já conhecida da parte i.
const partes = { abas: [], atual: 0, ultimas: [], chave: "", timer: 0, trocas: new Map() };

function rotuloDaAba(aba) {
  const numero = numeroDaParte(aba.nome);
  return numero != null ? `Parte ${numero}` : aba.nome.replace(/\.txt$/i, "");
}

function guardarAba() {
  const aba = partes.abas[partes.atual];
  if (!aba) return;
  const area = $("texto");
  if (aba.texto !== area.value) partes.ultimas[partes.atual] = null;
  Object.assign(aba, {
    texto: area.value,
    nome: estado.nome,
    sujo: estado.sujo,
    selecao: [area.selectionStart, area.selectionEnd],
    rolagem: $("pareada").scrollTop,
  });
}

function carregarAba(indice) {
  const aba = partes.abas[indice];
  partes.atual = indice;
  const area = $("texto");
  area.value = aba.texto;
  estado.nome = aba.nome;
  estado.sujo = aba.sujo;
  pareado.semBase = true;
  troca.antes = null;
  troca.depois = null;
  if (aba.selecao) {
    const [de, ate] = aba.selecao.map((valor) => Math.min(valor, area.value.length));
    area.focus({ preventScroll: true });
    area.setSelectionRange(de, ate);
    pareado.ultimoIndice = ate;
  } else {
    irAoInicio();
  }
  desenhar();
  if (aba.rolagem != null) $("pareada").scrollTop = aba.rolagem;
  desenharAbas();
}

function trocarAba(indice) {
  if (indice === partes.atual || !partes.abas[indice]) return;
  guardarAba();
  // A parte que sai pode ter mudado de tamanho: as seguintes são acertadas antes de abrir outra.
  numerarAbas({ saindo: true });
  carregarAba(indice);
  agendarPersistir();
}

function desenharAbas() {
  const barra = $("abas");
  barra.hidden = partes.abas.length < 2;
  // "... de todas as partes" só vale com duas partes ou mais abertas.
  for (const acao of ["salvar-todas", "tinta-todas"]) {
    const botao = document.querySelector(`[data-acao=${acao}]`);
    if (!botao) continue;
    botao.disabled = partes.abas.length < 2;
    botao.title = botao.disabled ? "Abra duas partes ou mais do livro (Arquivo > Abrir, escolhendo várias) para usar." : "";
  }
  if (barra.hidden) {
    barra.replaceChildren();
    return;
  }
  barra.replaceChildren(
    ...partes.abas.map((aba, indice) => {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.setAttribute("role", "tab");
      botao.setAttribute("aria-selected", String(indice === partes.atual));
      botao.className = "aba";
      botao.classList.toggle("suja", indice === partes.atual ? estado.sujo : aba.sujo);
      botao.textContent = rotuloDaAba(aba);
      botao.title = `${aba.nome}${aba.sujo ? " (não salvo)" : ""}`;
      botao.addEventListener("click", () => trocarAba(indice));
      return botao;
    }),
  );
}

// lista: File[], ou [{ arquivo: File, alca }] quando veio do seletor com acesso ao arquivo.
async function abrirArquivos(lista) {
  const itens = [...lista].map((item) => (item instanceof File ? { arquivo: item, alca: null } : item));
  const ordenados = ordenarPartes(itens, (item) => item.arquivo.name);
  const arquivos = ordenados.map((item) => item.arquivo);
  const textos = await Promise.all(arquivos.map(lerArquivo));
  partes.ultimas = [];
  partes.trocas = new Map();
  mostrarAvisoDePartes();
  if (arquivos.length === 1) {
    partes.abas = [];
    partes.atual = 0;
    $("texto").value = textos[0];
    pareado.semBase = true;
    estado.nome = arquivos[0].name;
    estado.alca = ordenados[0].alca;
    estado.sujo = false;
    desenharAbas();
    irAoInicio();
    desenhar();
  } else {
    partes.abas = arquivos.map((arquivo, indice) => ({ nome: arquivo.name, texto: textos[indice], sujo: false, alca: ordenados[indice].alca }));
    estado.alca = null;
    carregarAba(0);
    numerarAbas();
  }
  persistir();
  guardarAlcasAbertas();
}

// ---------- Gravar no arquivo aberto (arquivos.js) ----------
function alcaAtual() {
  return partes.abas.length >= 2 ? partes.abas[partes.atual]?.alca || null : estado.alca;
}

function trocarAlcaAtual(alca) {
  if (partes.abas.length >= 2) partes.abas[partes.atual].alca = alca;
  else estado.alca = alca;
  guardarAlcasAbertas();
}

function guardarAlcasAbertas() {
  if (!podeGravarNoArquivo()) return;
  guardarAlcas({ unica: estado.alca, abas: partes.abas.map((aba) => aba.alca || null) });
}

// Depois de recarregar a página: as alças voltam para os arquivos com o mesmo nome.
async function restaurarAlcas() {
  if (!podeGravarNoArquivo()) return;
  const alcas = await lerAlcas();
  if (!alcas) return;
  if (partes.abas.length >= 2) {
    partes.abas.forEach((aba, indice) => {
      const alca = alcas.abas?.[indice];
      if (alca && alca.name === aba.nome) aba.alca = alca;
    });
  } else if (alcas.unica && alcas.unica.name === estado.nome) {
    estado.alca = alcas.unica;
  }
}

async function abrirPeloSeletor() {
  if (!podeGravarNoArquivo()) {
    $("arquivo").click();
    return;
  }
  let escolhidos;
  try {
    escolhidos = await escolherParaAbrir();
  } catch {
    $("arquivo").click();
    return;
  }
  if (escolhidos?.length) abrirArquivos(escolhidos);
}

// Grava os bytes no arquivo da alça. Sem alça (ou sem licença), baixa uma cópia, como antes.
// Devolve "gravado", "baixado" ou null (a pessoa desistiu de escolher onde gravar).
async function gravarOuBaixar(alca, nome, bytes, { perguntar = true } = {}) {
  if (podeGravarNoArquivo()) {
    let destino = alca;
    if (!destino && perguntar) {
      destino = await escolherParaSalvar(nome);
      if (!destino) return null;
    }
    if (destino) {
      try {
        if (await gravarNoArquivo(destino, bytes)) return { como: "gravado", alca: destino };
      } catch {
        /* sem licença ou arquivo movido: baixa uma cópia */
      }
    }
  }
  baixar(nome, bytes, "text/plain;charset=windows-1252");
  return { como: "baixado", alca: null };
}

function paginarTexto(texto) {
  return formatar(texto.split("\n"), opcoes(texto), false, { semVista: true }).estrutura || [];
}

// Depois de cada paginação do editor: se a última página da parte aberta mudou, as seguintes
// são acertadas (com uma pausa, para não paginar a cada tecla).
function agendarNumeracao() {
  if (partes.abas.length < 2) return;
  const ultima = ultimaPagina(pareado.estrutura);
  const inicio = linhaDoInicio(linhasDoTexto());
  const declarado = inicio >= 0 ? linhasDoTexto()[inicio] : null;
  const marca = `${ultima}|${declarado}`;
  if (partes.marcaAtual === marca) return;
  partes.marcaAtual = marca;
  window.clearTimeout(partes.timer);
  partes.timer = window.setTimeout(numerarAbas, 700);
}

// Acerta o <t+N> de todas as partes e avisa o que mudou. Na parte aberta, a linha do <t+N>
// não é mexida enquanto o cursor estiver nela (a pessoa pode estar digitando), a não ser ao sair
// da aba.
function numerarAbas({ saindo = false } = {}) {
  window.clearTimeout(partes.timer);
  if (partes.abas.length < 2) return;
  const area = $("texto");
  const atual = partes.atual;
  guardarAba();
  const chave = JSON.stringify(opcoes(""));
  if (chave !== partes.chave) {
    partes.ultimas = [];
    partes.chave = chave;
  }
  if (!pareado.sujo && pareado.texto === area.value) partes.ultimas[atual] = ultimaPagina(pareado.estrutura);
  const linhaAtual = linhaDoInicio(area.value.split("\n"));
  if (!saindo && linhaAtual >= 0 && document.activeElement === area && posicao().linha === linhaAtual) return;
  const numeros = partes.abas.map((aba) => numeroDaParte(aba.nome));
  const interpontos = partes.abas.map((aba) => opcoes(aba.texto).interponto === true);
  const conta = numerarPartes(partes.abas.map((aba) => aba.texto), paginarTexto, partes.ultimas, numeros, interpontos);
  partes.ultimas = conta.ultimas;
  if (!conta.trocas.length) return;
  for (const { indice, linha, de, para } of conta.trocas) {
    const aba = partes.abas[indice];
    aba.texto = conta.textos[indice];
    aba.sujo = true;
    const anterior = partes.trocas.get(indice);
    partes.trocas.set(indice, { de: anterior ? anterior.de : de, para });
    if (indice === atual) trocarNoEditor(aba.texto, linha);
  }
  for (const [indice, troca] of partes.trocas) if (troca.de === troca.para) partes.trocas.delete(indice);
  desenharAbas();
  mostrarAvisoDePartes();
  agendarPersistir();
}

// A parte aberta recebeu um <t+N> novo: troca o texto sem tirar o cursor do lugar.
function trocarNoEditor(texto, linha) {
  const area = $("texto");
  const antes = area.value;
  const { selectionStart: de, selectionEnd: ate } = area;
  const inicio = iniciosDasLinhas(antes)[linha + 1] ?? antes.length;
  const passo = texto.length - antes.length;
  area.value = texto;
  area.setSelectionRange(de >= inicio ? de + passo : de, ate >= inicio ? ate + passo : ate);
  estado.sujo = true;
  pareado.sujo = true;
  desenharModoPareado(false);
  atualizarStatus();
}

function mostrarAvisoDePartes() {
  const aviso = $("aviso-partes");
  const trocas = [...partes.trocas].sort((a, b) => a[0] - b[0]);
  if (!trocas.length || partes.abas.length < 2) {
    aviso.hidden = true;
    return;
  }
  const itens = trocas.map(([indice, { de, para }], ordem) => `${rotuloDaAba(partes.abas[indice])} ${ordem ? "na" : "agora começa na página"} ${para} (era ${de})`);
  const lista = itens.length === 1 ? itens[0] : `${itens.slice(0, -1).join("; ")} e ${itens[itens.length - 1]}`;
  const regra = opcoes(partes.abas[0].texto).interponto === true
    ? "Cada parte começa na primeira página ímpar depois da última página da anterior."
    : "Cada parte começa na página seguinte à última da anterior.";
  aviso.querySelector(".texto-aviso").textContent =
    `Numeração das partes acertada: ${lista}. ${regra} As partes mudadas ficam como não salvas.`;
  aviso.hidden = false;
}

async function salvarTodas() {
  if (partes.abas.length < 2) {
    salvar();
    return;
  }
  corrigirAntesDeGravar({ todas: true });
  guardarAba();
  const avisos = [];
  const baixadas = [];
  for (const aba of partes.abas) {
    if (!aba.sujo) continue;
    const { bytes, faltando } = codificarParaBrailleFacil(aba.texto);
    const nome = aba.nome.endsWith(".txt") ? aba.nome : `${aba.nome}.txt`;
    // Parte sem arquivo de origem não abre um seletor para cada uma: vai baixada.
    const feito = await gravarOuBaixar(aba.alca || null, nome, bytes, { perguntar: false });
    if (feito?.como === "baixado") baixadas.push(nome);
    if (faltando.length) avisos.push(`${aba.nome}: ${avisoDeFaltantes(faltando)}`);
    aba.sujo = false;
  }
  if (baixadas.length && podeGravarNoArquivo()) {
    avisos.unshift(`${baixadas.length === 1 ? "Esta parte foi baixada" : "Estas partes foram baixadas"} como arquivo novo, porque não foi possível gravar no arquivo aberto: ${baixadas.join(", ")}.`);
  }
  if (avisos.length) avisar("Salvar todas as partes", avisos.join("\n\n"));
  estado.sujo = false;
  desenharAbas();
  desenhar();
  persistir();
}

// ---------- Correções gravadas no texto ----------
// Quebras forçadas (quebras.js) e sumário (sumario.js). O texto de cada parte, na ordem do
// livro: com as partes abertas em abas, todas; senão, só o texto aberto.
function textosDoLivro() {
  if (partes.abas.length < 2) return [$("texto").value];
  guardarAba();
  return partes.abas.map((aba) => aba.texto);
}

function paginarLinhas(linhas) {
  return formatar(linhas, opcoes(linhas.join("\n")), false, { semVista: true }).estrutura || [];
}

// Troca o texto de uma parte. Na parte aberta, a troca entra no Ctrl+Z (comDesfazer) ou mantém o
// cursor onde está (troca pequena, como um número do sumário).
function trocarTextoDaParte(indice, texto, { comDesfazer = false, linha = 0 } = {}) {
  const multi = partes.abas.length >= 2;
  if (!multi || indice === partes.atual) {
    if (comDesfazer) trocarTextoComDesfazer(texto);
    else trocarNoEditor(texto, linha);
    if (multi) Object.assign(partes.abas[partes.atual], { texto, sujo: true });
    return;
  }
  Object.assign(partes.abas[indice], { texto, sujo: true });
  partes.ultimas[indice] = null;
}

// Antes de gravar o .txt, finalizar ou gerar a tinta: grava as quebras forçadas (o BF vai ler o
// livro e tem de quebrar igual), acerta a numeração das partes e o sumário, e avisa o que mudou.
function corrigirAntesDeGravar({ todas = false } = {}) {
  const multi = partes.abas.length >= 2;
  const textos = textosDoLivro();
  let quebras = 0;
  let pendentes = 0;
  textos.forEach((texto, indice) => {
    if (multi && !todas && indice !== partes.atual) return;
    const resultado = forcarQuebras(texto.split("\n"), opcoes(texto));
    pendentes += resultado.pendentes.length;
    if (!resultado.inseridas.length) return;
    quebras += resultado.inseridas.length;
    trocarTextoDaParte(indice, resultado.linhas.join("\n"), { comDesfazer: true });
  });
  if (multi) numerarAbas({ saindo: true });
  const trocas = acertarSumarioAgora();
  if (multi) desenharAbas();
  mostrarCorrecoes({ quebras, pendentes, trocas });
  return { quebras, pendentes, trocas };
}

// Acerta os números das entradas ancoradas do sumário, em todas as partes abertas. Com
// `esperarCursor`, não mexe na linha onde o cursor está (a pessoa pode estar digitando nela):
// a troca fica para a próxima vez.
function acertarSumarioAgora({ esperarCursor = false } = {}) {
  const textos = textosDoLivro();
  if (!textos.some((texto) => texto.includes("<*** sumário S"))) return [];
  const resultado = acertarSumario(textos.map((texto) => texto.split("\n")), paginarLinhas);
  if (!resultado.trocas.length) return [];
  const atual = partes.abas.length >= 2 ? partes.atual : 0;
  const naLinhaDoCursor = (troca) => troca.parte === atual && troca.linha === posicao().linha;
  if (esperarCursor && document.activeElement === $("texto") && resultado.trocas.some(naLinhaDoCursor)) return [];
  for (const parte of new Set(resultado.trocas.map((troca) => troca.parte))) {
    const primeira = resultado.trocas.find((troca) => troca.parte === parte).linha;
    trocarTextoDaParte(parte, resultado.textos[parte].join("\n"), { linha: primeira });
  }
  if (partes.abas.length >= 2) desenharAbas();
  agendarPersistir();
  return resultado.trocas;
}

// Depois de cada paginação: se as páginas mudaram, o sumário é conferido (com uma pausa, para
// não paginar o livro inteiro a cada tecla).
const sumarioVivo = { timer: 0, marca: "" };
function agendarSumario() {
  const texto = $("texto").value;
  const outras = partes.abas.length >= 2 && partes.abas.some((aba, indice) => indice !== partes.atual && aba.texto.includes("<*** sumário S"));
  if (!outras && !texto.includes("<*** sumário S")) return;
  const marca = `${partes.atual}|${pareado.estrutura.length}|${texto.length}`;
  if (marca === sumarioVivo.marca) return;
  window.clearTimeout(sumarioVivo.timer);
  sumarioVivo.timer = window.setTimeout(() => {
    sumarioVivo.marca = marca;
    const trocas = acertarSumarioAgora({ esperarCursor: true });
    if (trocas.length) {
      sumarioVivo.marca = "";
      mostrarCorrecoes({ trocas });
    }
  }, 1000);
}

function mostrarCorrecoes({ quebras = 0, pendentes = 0, trocas = [] } = {}) {
  const frases = [];
  if (quebras) {
    frases.push(`${quebras === 1 ? "Uma quebra forçada foi gravada" : `${quebras} quebras forçadas foram gravadas`} no texto (palavra que o BF separaria deixando uma letra sozinha ou com hífen na última linha).`);
  }
  if (pendentes) {
    frases.push(`${pendentes === 1 ? "Um corte não pôde ser corrigido sozinho" : `${pendentes} cortes não puderam ser corrigidos sozinhos`}: veja na revisão.`);
  }
  if (trocas.length) {
    const rotulo = (troca) => (partes.abas.length >= 2 ? `${rotuloDaAba(partes.abas[troca.parte])}: ` : "");
    const lista = trocas.slice(0, 4).map((troca) => `${rotulo(troca)}“${troca.titulo.slice(0, 30)}” ${troca.de} → ${troca.para}`).join("; ");
    frases.push(`Sumário acertado: ${lista}${trocas.length > 4 ? ` e mais ${trocas.length - 4}` : ""}.`);
  }
  if (!frases.length) return;
  const aviso = $("aviso-correcoes");
  // Só a gravação das quebras entra no Ctrl+Z; o número do sumário segue a página do título.
  aviso.querySelector(".texto-aviso").textContent = `${frases.join(" ")}${quebras ? " Ctrl+Z desfaz as quebras." : ""}`;
  $("aviso-correcoes-ver").hidden = !quebras && !pendentes;
  aviso.hidden = false;
}

// Revisão > Gravar quebras forçadas: o mesmo que acontece ao salvar, sem salvar.
function gravarQuebrasForcadas() {
  const { quebras, pendentes } = corrigirAntesDeGravar({ todas: true });
  if (!quebras && !pendentes) {
    avisar("Quebras forçadas", "Nenhuma palavra fica separada deixando uma letra sozinha nem com hífen na última linha da página: não há quebra a gravar.");
  }
}

// Revisão > Ligar sumário aos títulos: grava as âncoras das entradas que ainda não têm.
function ligarSumarioAgora() {
  const textos = textosDoLivro();
  const resultado = ligarSumario(textos.map((texto) => texto.split("\n")), paginarLinhas);
  resultado.textos.forEach((linhas, indice) => {
    const texto = linhas.join("\n");
    if (texto !== textos[indice]) trocarTextoDaParte(indice, texto, { comDesfazer: true });
  });
  if (partes.abas.length >= 2) desenharAbas();
  const trocas = acertarSumarioAgora();
  const abertas = partes.abas.length >= 2 ? `com as ${partes.abas.length} partes abertas` : "só neste texto";
  const ligadas = resultado.ligadas.length;
  const soltas = resultado.soltas.length;
  const frases = [
    ligadas
      ? `${ligadas} ${ligadas === 1 ? "entrada foi ligada" : "entradas foram ligadas"} ao título (âncoras <*** sumário S… ***> e <*** título S… ***>).`
      : "Nenhuma entrada nova foi ligada.",
  ];
  if (soltas) {
    const nomes = resultado.soltas.slice(0, 6).map((solta) => `"${solta.titulo}" (linha ${solta.linha + 1})`).join("; ");
    const mais = soltas > 6 ? ` e mais ${soltas - 6}` : "";
    frases.push(`${soltas} ${soltas === 1 ? "entrada ficou solta" : "entradas ficaram soltas"}: ${nomes}${mais}. O título não foi achado (escrito diferente no corpo, ou numa parte que não está aberta) ou está longe da página que o sumário diz. Preencha ${soltas === 1 ? "o número dela" : "o número delas"} à mão.`);
  }
  if (trocas.length) frases.push(`${trocas.length} ${trocas.length === 1 ? "número foi acertado" : "números foram acertados"}.`);
  frases.push(`Os títulos foram procurados ${abertas}. Ctrl+Z desfaz na parte aberta.`);
  avisar("Ligar sumário aos títulos", frases.join(" "));
}

// Página de cada título ancorado em todas as partes abertas (para a revisão conferir o sumário
// desta parte com títulos de outras). Guardado por texto, para não paginar o livro a cada revisão.
const titulosGuardados = new Map();
function titulosDoLivro() {
  if (partes.abas.length < 2) return null;
  guardarAba();
  const mapa = new Map();
  partes.abas.forEach((aba, indice) => {
    if (!aba.texto.includes("<*** título S")) return;
    let guardado = titulosGuardados.get(indice);
    if (!guardado || guardado.texto !== aba.texto) {
      const linhas = aba.texto.split("\n");
      const estrutura = paginarLinhas(linhas);
      const paginaDe = new Map();
      estrutura.forEach((pagina, numero) => {
        for (const item of pagina.corpo) if (item.origem != null && !paginaDe.has(item.origem)) paginaDe.set(item.origem, numero);
      });
      const titulos = new Map();
      for (const [id, { linha }] of titulosAncorados([linhas])) {
        for (let alvo = linha; alvo <= linha + 12; alvo += 1) {
          if (!paginaDe.has(alvo)) continue;
          const rotulo = estrutura[paginaDe.get(alvo)].numeroTexto;
          if (/^\d+$/.test(rotulo || "")) titulos.set(id, Number(rotulo));
          break;
        }
      }
      guardado = { texto: aba.texto, titulos };
      titulosGuardados.set(indice, guardado);
    }
    for (const [id, pagina] of guardado.titulos) if (!mapa.has(id)) mapa.set(id, pagina);
  });
  return mapa;
}

// ---------- Menções de página ----------
const mencoes = { achadas: [] };

function abrirMencoes() {
  const achadas = mencoesDePagina(linhasDoTexto());
  const paginaDaLinha = new Map();
  if (!pareado.sujo && pareado.texto === $("texto").value) {
    for (const faixa of pareado.faixas || []) {
      if (faixa.linha != null && !paginaDaLinha.has(faixa.linha)) paginaDaLinha.set(faixa.linha, pareado.estrutura[faixa.pagina]?.numeroTexto);
    }
  }
  const porTipo = {};
  for (const item of achadas) porTipo[item.tipo] = (porTipo[item.tipo] || 0) + 1;
  const onde = partes.abas.length >= 2 ? "nesta parte" : "no texto";
  $("mencoes-resumo").textContent = achadas.length
    ? `${achadas.length} ${achadas.length === 1 ? "menção" : "menções"} ${onde} (${Object.entries(porTipo).map(([tipo, total]) => `${tipo}: ${total}`).join("; ")}). No braille a paginação é outra: confira cada uma.`
    : `Nenhuma menção a página ${onde}.`;
  const lista = $("mencoes-lista");
  lista.replaceChildren();
  achadas.forEach((item, indice) => {
    const li = document.createElement("li");
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "item-revisao aviso";
    botao.dataset.indice = String(indice);
    const local = document.createElement("span");
    local.className = "revisao-onde";
    const pagina = paginaDaLinha.get(item.linha);
    local.textContent = `${item.tipo} · ${pagina ? `pág. ${pagina} · ` : ""}linha ${item.linha + 1}`;
    const contexto = document.createElement("span");
    contexto.className = "revisao-detalhe";
    const posicaoNoContexto = item.contexto.indexOf(item.trecho);
    if (posicaoNoContexto >= 0) {
      const marca = document.createElement("mark");
      marca.textContent = item.trecho;
      contexto.append(item.contexto.slice(0, posicaoNoContexto), marca, item.contexto.slice(posicaoNoContexto + item.trecho.length));
    } else contexto.textContent = item.contexto;
    botao.append(local, contexto);
    li.append(botao);
    lista.append(li);
  });
  mencoes.achadas = achadas;
  if (!$("mencoes").open) $("mencoes").show();
}

// Com as partes abertas juntas, a revisão também confere o título do cabeçalho (o da 1ª parte)
// e se falta alguma parte antes desta.
function extrasDasPartes() {
  if (partes.abas.length < 2) return {};
  const extras = {};
  if (partes.atual > 0) extras.titulo = tituloDaParte(partes.abas[0].texto.split("\n"))?.texto;
  const numero = numeroDaParte(estado.nome);
  if (numero != null) {
    const abertas = partes.abas.map((aba) => numeroDaParte(aba.nome)).filter((valor) => valor != null);
    const antes = Math.max(0, ...abertas.filter((valor) => valor < numero));
    extras.faltam = [];
    for (let falta = antes + 1; falta < numero; falta += 1) extras.faltam.push(falta);
  }
  return { partes: extras, titulos: titulosDoLivro() };
}

// ---------- Erros na barra de baixo ----------
// A revisão roda sozinha, com uma pausa depois da digitação, reaproveitando a paginação do
// editor; o número de erros fica na barra de baixo e o clique abre a revisão.
const contagemDeErros = { timer: 0 };

// Ortografia: o dicionário da pessoa (palavras em minúscula) e se a revisão confere a ortografia,
// guardados no navegador. Exportar e importar levam o dicionário para outro computador.
const CHAVE_ORTOGRAFIA = "brauna-ortografia";
const ortografia = (() => {
  let dados = {};
  try { dados = JSON.parse(localStorage.getItem(CHAVE_ORTOGRAFIA) || "{}"); } catch { dados = {}; }
  return { ligada: dados.ligada !== false, pessoal: new Set(dados.pessoal || []) };
})();

function gravarOrtografia() {
  try {
    localStorage.setItem(CHAVE_ORTOGRAFIA, JSON.stringify({ ligada: ortografia.ligada, pessoal: [...ortografia.pessoal].sort() }));
  } catch { /* sem espaço: fica só nesta sessão */ }
}

function palavrasDaLista(texto) {
  return texto.split(/\s+/).map((palavra) => palavra.trim().toLocaleLowerCase("pt-BR")).filter((palavra) => /^[\p{L}-]+$/u.test(palavra));
}

function revisarAtual() {
  const extras = { nomeArquivo: estado.nome, ...extrasDasPartes() };
  extras.ortografia = ortografia.ligada ? { pessoal: ortografia.pessoal } : false;
  if (!pareado.sujo && pareado.texto === $("texto").value && pareado.paginacao) {
    extras.paginacao = pareado.paginacao;
    extras.faixas = pareado.faixas;
  }
  const resultado = revisar(linhasDoTexto(), opcoes(), extras);
  const ignorados = lerIgnorados();
  const ocorrencias = resultado.ocorrencias.filter((item) => !ignorados.has(chaveIgnorada(item)));
  const deixadas = resultado.ocorrencias.filter((item) => ignorados.has(chaveIgnorada(item)));
  return {
    ocorrencias,
    ignoradas: deixadas,
    resumo: {
      erros: ocorrencias.filter((item) => item.gravidade === "erro").length,
      avisos: ocorrencias.filter((item) => item.gravidade === "aviso").length,
      porRegra: ocorrencias.reduce((conta, item) => ({ ...conta, [item.regra]: (conta[item.regra] || 0) + 1 }), {}),
    },
  };
}

// Apontamentos ignorados, por arquivo, guardados no navegador. A chave é a regra e o trecho (não
// a linha), para continuar valendo quando o texto acima muda. Trecho igual com a mesma regra
// conta como o mesmo apontamento.
const CHAVE_IGNORADOS = "brauna-ignorados-v1";
function chaveIgnorada(item) {
  return `${item.regra}|${item.trecho || ""}|${item.trecho ? "" : item.detalhe || ""}`;
}
function todosIgnorados() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_IGNORADOS) || "{}") || {};
  } catch {
    return {};
  }
}
function lerIgnorados() {
  return new Set(todosIgnorados()[estado.nome] || []);
}
function marcarIgnorado(item, ignorar) {
  const todos = todosIgnorados();
  const lista = new Set(todos[estado.nome] || []);
  if (ignorar) lista.add(chaveIgnorada(item));
  else lista.delete(chaveIgnorada(item));
  if (lista.size) todos[estado.nome] = [...lista];
  else delete todos[estado.nome];
  try {
    localStorage.setItem(CHAVE_IGNORADOS, JSON.stringify(todos));
  } catch {
    /* sem acesso ao armazenamento: vale só até a próxima revisão */
  }
}

function agendarContagemDeErros() {
  window.clearTimeout(contagemDeErros.timer);
  contagemDeErros.timer = window.setTimeout(contarErros, 1200);
}

function contarErros() {
  const botao = $("st-revisao");
  if (!$("texto").value.trim()) {
    botao.hidden = true;
    return;
  }
  const { erros, avisos } = revisarAtual().resumo;
  const nomeAvisos = `${avisos} ${avisos === 1 ? "aviso" : "avisos"}`;
  botao.textContent = erros
    ? `⚠ ${erros} ${erros === 1 ? "erro encontrado" : "erros encontrados"}`
    : `✓ Nenhum erro${avisos ? ` · ${nomeAvisos}` : ""}`;
  botao.title = `${erros} ${erros === 1 ? "erro" : "erros"} e ${nomeAvisos}. Clique para abrir a revisão.`;
  botao.classList.toggle("com-erros", erros > 0);
  botao.hidden = false;
}

// Número de cada faixa dentro da sua página braille, contando o cabeçalho, as linhas de texto
// e as linhas em branco (o que vai para o papel). Comando, comentário e quebra não são linha:
// ficam com o número da linha braille que vem logo depois deles.
function contarLinhasNasPaginas(faixas) {
  const numeros = new Array(faixas.length);
  let pagina = null;
  let contadas = 0;
  faixas.forEach((faixa, indice) => {
    if (faixa.pagina !== pagina) {
      pagina = faixa.pagina;
      contadas = 0;
    }
    const linhaBraille = faixa.tipo === "texto" || faixa.tipo === "branco" || faixa.tipo === "cabecalho";
    if (linhaBraille) contadas += 1;
    numeros[indice] = linhaBraille ? contadas : contadas + 1;
  });
  return numeros;
}

function linhaNoStatus() {
  const indice = pareado.cursorFaixa;
  if (indice == null || !pareado.linhaNaPagina) return;
  $("st-lin").textContent = `Lin: ${pareado.linhaNaPagina[indice]}`;
  $("st-col").textContent = `Col: ${(pareado.cursorColuna ?? 0) + 1}`;
}

// Grifo no editor: o "*" (e o "$" do grifo duplo) fica mais claro e o que está entre eles
// aparece em negrito; no grifo duplo "$*", em negrito e itálico. A tinta de cada faixa ganha
// `estilos`, um código por coluna (1 marca, 2 negrito, 3 negrito e itálico), com o mesmo
// pareamento de asteriscos da versão tinta (tinta.js, parearGrifos).
function marcarGrifos(linhas, faixas) {
  const fixas = marcasPorLinha(linhas).map((marcas) => marcas.includes("F-"));
  const { pares } = parearGrifos(linhas, fixas);
  if (!pares.length) return;
  const porLinha = new Map();
  const daLinha = (numero) => {
    let codigos = porLinha.get(numero);
    if (!codigos) {
      codigos = new Uint8Array(linhas[numero].length);
      porLinha.set(numero, codigos);
    }
    return codigos;
  };
  for (const par of pares) {
    for (const marca of [par.abre, par.fecha]) daLinha(marca.linha).fill(1, marca.de, marca.ate);
    const tipo = par.duplo ? 3 : 2;
    for (let atual = par.abre.linha; atual <= par.fecha.linha; atual += 1) {
      const codigos = daLinha(atual);
      const de = atual === par.abre.linha ? par.abre.ate : 0;
      const ate = atual === par.fecha.linha ? par.fecha.de : linhas[atual].length;
      for (let coluna = de; coluna < ate; coluna += 1) if (!codigos[coluna]) codigos[coluna] = tipo;
    }
  }
  for (const faixa of faixas) {
    if (!faixa.trechos?.length || !faixa.tinta) continue;
    let estilos = null;
    for (const trecho of faixa.trechos) {
      const codigos = porLinha.get(trecho.linha);
      if (!codigos) continue;
      estilos ??= new Uint8Array(faixa.tinta.length);
      const fonte = linhas[trecho.linha];
      let coluna = trecho.coluna;
      for (let c = trecho.de; c < trecho.ate && coluna < trecho.fim; c += 1) {
        const largura = fonte[c] === "\t" ? 4 : 1;
        estilos.fill(codigos[c], coluna, Math.min(trecho.fim, coluna + largura));
        coluna += largura;
      }
    }
    if (!estilos || !estilos.some(Boolean)) continue;
    // O hífen do corte, fora dos trechos, acompanha o grifo da palavra partida.
    const ultima = estilos.length - 1;
    if (faixa.tinta.endsWith("-") && !estilos[ultima] && estilos[ultima - 1] >= 2) estilos[ultima] = estilos[ultima - 1];
    faixa.estilos = estilos;
    faixa.estiloChave = estilos.join("");
  }
}

// O título sai alguns instantes depois da última mudança: a situação dos códigos precisa
// percorrer o texto até o cursor e não deve pesar em cada tecla.
function agendarTitulo() {
  window.clearTimeout(estado.tituloTimer);
  estado.tituloTimer = window.setTimeout(atualizarTitulo, 150);
}

function atualizarTitulo() {
  const formato = pareado.formato;
  if (!formato) return;
  const cursor = posicao();
  const linhas = pareado.texto.slice(0, pareado.inicios[cursor.linha + 1] ?? pareado.texto.length).split("\n");
  const info = preparar(linhas)[cursor.linha];
  const situacao = resumo(info);
  const pagina = (pareado.faixas[pareado.cursorFaixa]?.pagina ?? 0) + 1;
  const pedacos = [];
  if (!situacao.includes("×")) pedacos.push(`${formato.colunas}×${formato.altura}`);
  pedacos.push(`página ${pagina} de ${formato.paginas}`);
  if (situacao) pedacos.push(situacao);
  // As mensagens da paginação ficam no título, sem caixas a cada mudança.
  if (formato.avisos.length) pedacos.push(`⚠ ${formato.avisos.length} ${formato.avisos.length === 1 ? "aviso" : "avisos"}`);
  $("painel-titulo").textContent = pedacos.join(" · ");
  $("painel-titulo").title = formato.avisos.map((aviso) => aviso.texto).join("\n");
  paginacaoNoStatus(pagina - 1, info?.paginaTinta);
}

// Barra de baixo: o número da página do livro em braille (o do cabeçalho, romano nas páginas
// iniciais; também no verso, que não imprime cabeçalho) e a página em tinta que vale na linha
// do cursor (um <nnn> no meio da página braille já conta a partir dali).
function paginacaoNoStatus(indice, paginaTinta) {
  const pagina = pareado.estrutura?.[indice];
  // Página sem numeração (<T->, antes da capa) fica com traço; a contagem corrida está no topo.
  const braille = pagina?.numeroTexto || "—";
  const tinta = paginaTinta || pagina?.paginaTinta;
  $("st-pag-tinta").textContent = `Tinta: ${tinta ? String(tinta) : "—"}`;
  $("st-pag-braille").textContent = `Braille: ${braille}`;
}

function posicaoPareada(indice) {
  return posicaoNaFaixa(pareado.faixas, pareado.inicios, indice);
}

function indiceDoCursor() {
  const area = $("texto");
  return area.selectionDirection === "backward" ? area.selectionStart : area.selectionEnd;
}

function irParaIndice(indice, estender = false) {
  const area = $("texto");
  if (estender) {
    const ancora = area.selectionDirection === "backward" ? area.selectionEnd : area.selectionStart;
    if (indice < ancora) area.setSelectionRange(indice, ancora, "backward");
    else area.setSelectionRange(ancora, indice, "forward");
  } else area.setSelectionRange(indice, indice);
  pareado.ultimoIndice = indice;
}

// Pinta a seleção do textarea nas faixas: na tinta por colunas, no braille por celas.
function pintarSelecaoPareada() {
  const raiz = $("pareada");
  for (const velha of raiz.querySelectorAll(".selecao-pareada")) velha.remove();
  const area = $("texto");
  const de = area.selectionStart;
  const ate = area.selectionEnd;
  raiz.classList.toggle("com-selecao", de < ate);
  if (de >= ate) return;
  const medidas = medidasPareadas();
  if (medidas) raiz.style.setProperty("--cela", `${medidas.braille}px`);
  janelaPareada().elementos().forEach((elemento, indice) => {
    const faixa = pareado.faixas[indice];
    // Etiqueta de comandos fechados e traço de quebra não têm os dois lados.
    if (!elemento.querySelector(".lado-tinta")) return;
    const selecao = selecaoNaFaixa(faixa, pareado.inicios, pareado.texto, de, ate);
    if (!selecao) return;
    const tinta = document.createElement("span");
    tinta.className = "selecao-pareada sel-tinta";
    tinta.style.setProperty("--de", String(selecao.tinta[0]));
    tinta.style.setProperty("--n", String(Math.max(0.5, selecao.tinta[1] - selecao.tinta[0])));
    elemento.querySelector(".lado-tinta").append(tinta);
    if (selecao.braille) {
      const braille = document.createElement("span");
      braille.className = "selecao-pareada sel-braille";
      braille.style.setProperty("--de", String(selecao.braille[0]));
      braille.style.setProperty("--n", String(selecao.braille[1] - selecao.braille[0]));
      elemento.querySelector(".lado-braille").append(braille);
    }
  });
}

// Põe o cursor na faixa dele, se ela estiver desenhada (sem rolar).
function colocarCursorPareado() {
  const raiz = $("pareada");
  for (const anterior of raiz.querySelectorAll(".faixa.atual")) anterior.classList.remove("atual");
  if (!pareado.cursor) {
    pareado.cursor = document.createElement("span");
    pareado.cursor.className = "cursor-pareado";
  }
  const elemento = pareado.cursorFaixa != null ? janelaPareada().elemento(pareado.cursorFaixa) : null;
  const tinta = elemento?.querySelector(".lado-tinta");
  if (!tinta) {
    pareado.cursor.remove();
    return;
  }
  elemento.classList.add("atual");
  tinta.append(pareado.cursor);
  pareado.cursor.style.setProperty("--coluna", String(pareado.cursorColuna));
}

function posicionarCursorPareado(seguir) {
  sincronia.de = $("texto").selectionStart;
  sincronia.ate = $("texto").selectionEnd;
  const raiz = $("pareada");
  const janela = janelaPareada();
  const posicao = posicaoPareada(indiceDoCursor());
  let alvo = posicao.faixa;
  // Cursor numa linha de comando ou comentário: ela se abre (fechada, é só uma etiqueta).
  janela.abrir(alvo);
  if (!janela.altura(alvo)) {
    alvo = vizinhaEditavel(pareado.faixas, posicao.faixa, 1) ?? vizinhaEditavel(pareado.faixas, posicao.faixa, -1);
  }
  if (pareado.cursorFaixa !== alvo) agendarTitulo();
  pareado.cursorFaixa = alvo;
  pareado.cursorColuna = posicao.coluna;
  linhaNoStatus();
  // A posição da faixa vem da soma das alturas: rolar não depende de ela estar desenhada.
  if (seguir && alvo != null) {
    const topo = janela.topo(alvo);
    const altura = janela.altura(alvo);
    const margem = altura * 2;
    if (topo < raiz.scrollTop + margem) raiz.scrollTop = Math.max(0, topo - margem);
    else if (topo + altura > raiz.scrollTop + janela.visivel() - margem) {
      raiz.scrollTop = topo + altura - janela.visivel() + margem;
    }
  }
  if (!janela.desenhar()) {
    pintarSelecaoPareada();
    colocarCursorPareado();
  }
  // Reinicia a piscada para o cursor ficar visível logo depois de cada movimento: trocar de
  // animação recomeça do zero sem pedir layout.
  pareado.piscada = !pareado.piscada;
  pareado.cursor.classList.toggle("piscando", pareado.piscada);
  pareado.cursor.classList.toggle("piscando-b", !pareado.piscada);
}

// Largura de uma coluna de tinta e de uma cela, medidas numa faixa de texto desenhada.
function medidasPareadas() {
  if (pareado.medidas) return pareado.medidas;
  let elemento = null;
  for (const candidato of janelaPareada().elementos().values()) {
    if (candidato.querySelector(".lado-braille")) {
      elemento = candidato;
      break;
    }
  }
  if (!elemento) return null;
  const regua = (alvo, texto) => {
    const span = document.createElement("span");
    span.textContent = texto;
    span.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
    alvo.append(span);
    const largura = span.getBoundingClientRect().width / texto.length;
    span.remove();
    return largura;
  };
  pareado.medidas = {
    tinta: regua(elemento.querySelector(".lado-tinta"), "0".repeat(20)),
    braille: regua(elemento.querySelector(".lado-braille"), "⠿".repeat(20)),
  };
  return pareado.medidas;
}

// Clique: na tinta pela coluna; no braille pela cela, que sabe de que letra veio.
function indiceDoClique(evento, sobLetra = false) {
  // Etiqueta de um código: o cursor não entra nele (a edição é pelo duplo clique).
  if (evento.target.closest(".etiqueta")) return null;
  const linha = evento.target.closest(".faixa");
  if (!linha || linha.dataset.i == null) return null;
  const indice = Number(linha.dataset.i);
  const faixa = pareado.faixas[indice];
  const quebraAberta = faixa?.tipo === "quebra" && faixa.linha != null;
  if ((!editavel(faixa) && !quebraAberta) || !janelaPareada().altura(indice)) {
    const vizinha = vizinhaVisivel(indice, 1) ?? vizinhaVisivel(indice, -1);
    if (vizinha == null) return null;
    return indiceDaPosicao(pareado.faixas, pareado.inicios, pareado.texto, { faixa: vizinha, coluna: 0 });
  }
  const medidas = medidasPareadas();
  const ladoBraille = linha.querySelector(".lado-braille");
  const caixaBraille = ladoBraille.getBoundingClientRect();
  if (evento.clientX >= caixaBraille.left) {
    const recuo = parseFloat(getComputedStyle(ladoBraille).paddingLeft) || 0;
    const cela = Math.max(0, Math.floor((evento.clientX - caixaBraille.left - recuo) / medidas.braille));
    const alvo = faixa.braille?.[cela];
    if (alvo?.fonte) return pareado.inicios[alvo.fonte.linha] + alvo.fonte.de;
    return indiceDaPosicao(pareado.faixas, pareado.inicios, pareado.texto, { faixa: indice, coluna: cela });
  }
  const ladoTinta = linha.querySelector(".lado-tinta");
  const caixa = ladoTinta.getBoundingClientRect();
  const recuo = parseFloat(getComputedStyle(ladoTinta).paddingLeft) || 0;
  const exata = (evento.clientX - caixa.left - recuo) / medidas.tinta;
  const coluna = Math.max(0, sobLetra ? Math.floor(exata) : Math.round(exata));
  return indiceDaPosicao(pareado.faixas, pareado.inicios, pareado.texto, { faixa: indice, coluna });
}

// Próxima faixa onde o cursor pode ficar, pulando o que não ocupa linha (os códigos fechados).
function vizinhaVisivel(indice, passo) {
  let proxima = vizinhaEditavel(pareado.faixas, indice, passo);
  while (proxima != null && !janelaPareada().altura(proxima)) proxima = vizinhaEditavel(pareado.faixas, proxima, passo);
  return proxima;
}

// Troca um trecho do texto pelo execCommand, que deixa a troca no desfazer do navegador.
function trocarNoTexto(troca) {
  const area = $("texto");
  area.setSelectionRange(troca.de, troca.ate);
  const feito = troca.texto ? document.execCommand("insertText", false, troca.texto) : document.execCommand("delete");
  if (!feito) {
    area.setRangeText(troca.texto, troca.de, troca.ate, "end");
    area.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

function teclaPareada(evento) {
  const area = $("texto");
  if (pareado.sujo || pareado.texto !== area.value) reconstruirPareado();
  const vertical = evento.key === "ArrowUp" || evento.key === "ArrowDown";
  if (!vertical) pareado.colunaAlvo = null;

  // Backspace e Delete na borda de uma linha, também com Alt ou Ctrl (que apagariam a palavra
  // e a quebra de linha junto): os códigos ao lado não mudam (ver apagarNaBorda).
  if ((evento.key === "Backspace" || evento.key === "Delete") && area.selectionStart === area.selectionEnd && !area.readOnly) {
    const passo = evento.key === "Backspace" ? -1 : 1;
    const apagar = apagarNaBorda(pareado.faixas, pareado.inicios, pareado.texto, area.selectionStart, passo);
    if (!apagar) return;
    evento.preventDefault();
    if (apagar.de === apagar.ate) return;
    trocarNoTexto({ de: apagar.de, ate: apagar.ate, texto: "" });
    cursorForaDoCodigo(apagar.cursor, passo);
    return;
  }
  if (evento.ctrlKey || evento.altKey || evento.metaKey) return;

  // Código aberto pelo duplo clique: Enter fecha (sem abrir linha nova), Esc fecha desfazendo.
  if ((evento.key === "Enter" || evento.key === "Escape") && pareado.codigoAberto && !evento.isComposing) {
    evento.preventDefault();
    fecharCodigo(evento.key === "Escape");
    return;
  }

  if (vertical || evento.key === "PageUp" || evento.key === "PageDown") {
    evento.preventDefault();
    const atual = posicaoPareada(indiceDoCursor());
    const alvo = pareado.colunaAlvo ?? atual.coluna;
    const passo = evento.key === "ArrowUp" || evento.key === "PageUp" ? -1 : 1;
    const alturaFaixa = janelaPareada().alturaFaixa();
    const vezes = vertical ? 1 : Math.max(1, Math.floor($("pareada").clientHeight / alturaFaixa) - 2);
    let destino = atual.faixa;
    for (let i = 0; i < vezes; i += 1) {
      // Pula o que não ocupa linha (comandos e comentários fechados), como no braille.
      const proxima = vizinhaVisivel(destino, passo);
      if (proxima == null) break;
      destino = proxima;
    }
    if (destino === atual.faixa) return;
    pareado.colunaAlvo = alvo;
    irParaIndice(indiceDaPosicao(pareado.faixas, pareado.inicios, pareado.texto, { faixa: destino, coluna: alvo }), evento.shiftKey);
    atualizarStatus();
    posicionarCursorPareado(true);
    return;
  }

  if (evento.key === "Home" || evento.key === "End") {
    evento.preventDefault();
    const atual = posicaoPareada(indiceDoCursor());
    const faixa = pareado.faixas[atual.faixa];
    const coluna = evento.key === "Home" ? 0 : (faixa.tinta || "").length;
    irParaIndice(indiceDaPosicao(pareado.faixas, pareado.inicios, pareado.texto, { faixa: atual.faixa, coluna }), evento.shiftKey);
    atualizarStatus();
    posicionarCursorPareado(true);
    return;
  }

  if (evento.key === "Enter" && !evento.shiftKey && !evento.isComposing && !area.readOnly && area.selectionStart === area.selectionEnd) {
    // Enter parte o parágrafo com o recuo dele (ver aoEnter); Shift+Enter é a quebra pura.
    evento.preventDefault();
    trocarNoTexto(aoEnter(area.value, area.selectionStart, opcoes()));
    return;
  }

}

// Qualquer ação (menu, diálogo, busca, colar...) mexe só no textarea. Depois de cada
// clique, tecla, mudança ou diálogo fechado, o pareado confere se o texto ou a seleção mudou.
const sincronia = { de: -1, ate: -1, quadro: 0 };

function sincronizarPareado() {
  if (sincronia.quadro) return;
  sincronia.quadro = window.requestAnimationFrame(() => {
    sincronia.quadro = 0;
    const area = $("texto");
    const mudouTexto = pareado.sujo || pareado.texto !== area.value;
    const mudouSelecao = area.selectionStart !== sincronia.de || area.selectionEnd !== sincronia.ate;
    if (mudouTexto || mudouSelecao) aposMovimentoPareado();
  });
}

// Depois de uma troca feita pelo programa: põe o cursor em `indice`, fora das linhas de código.
function cursorForaDoCodigo(indice, direcao) {
  const area = $("texto");
  if (pareado.sujo || pareado.texto !== area.value) reconstruirPareado();
  const fora = foraDeLinhaEscondida(pareado.faixas, pareado.inicios, pareado.texto, Math.min(indice, area.value.length), direcao);
  area.setSelectionRange(fora, fora);
  pareado.ultimoIndice = fora;
}

// Apagar ou digitar por cima de uma seleção que pega códigos: o texto sai e os códigos ficam
// (ver trocaPreservandoCodigos). Devolve false quando a troca comum serve.
function trocarPreservandoCodigos(de, ate, novo) {
  const troca = trocaPreservandoCodigos($("texto").value, de, ate, novo);
  if (!troca) return false;
  estado.trocaDoPrograma = true;
  try {
    trocarNoTexto(troca);
  } finally {
    estado.trocaDoPrograma = false;
  }
  cursorForaDoCodigo(troca.cursor, -1);
  return true;
}

// Depois de um movimento nativo (setas, digitação): tira o cursor das linhas de código. Fica só
// a linha em que o cursor já estava, que é um código sendo escrito: ele vira etiqueta quando o
// cursor sai dela.
function aposMovimentoPareado() {
  const area = $("texto");
  if (pareado.sujo || pareado.texto !== area.value) reconstruirPareado();
  if (area.selectionStart === area.selectionEnd) {
    const indice = area.selectionStart;
    const direcao = Math.sign(indice - pareado.ultimoIndice) || 1;
    const aberta = pareado.codigoAberto?.linha ?? linhaDoIndice(pareado.inicios, Math.min(pareado.ultimoIndice, pareado.texto.length));
    let fora = foraDeLinhaEscondida(pareado.faixas, pareado.inicios, pareado.texto, indice, direcao, aberta);
    // Saiu do código aberto pelo duplo clique: ele fecha (e sai do texto, se ficou vazio).
    if (pareado.codigoAberto && linhaDoIndice(pareado.inicios, fora) !== pareado.codigoAberto.linha) {
      area.setSelectionRange(fora, fora);
      if (tirarCodigoVazio()) {
        reconstruirPareado();
        fora = foraDeLinhaEscondida(pareado.faixas, pareado.inicios, pareado.texto, area.selectionStart, direcao);
      }
    }
    if (fora !== indice) area.setSelectionRange(fora, fora);
    pareado.ultimoIndice = fora;
  }
  posicionarCursorPareado(true);
}

function textoBraille(celas) {
  return celas.map((cela) => (cela.tipo === "espaco" ? "⠀" : unicodeDaCela(cela.dots))).join("").replace(/⠀+$/, "");
}

function persistir() {
  const texto = $("texto").value;
  const dados = {
    nome: estado.nome,
    codigo: $("codigo").value,
    matematica: $("matematica").checked,
    maiuscula: $("maiuscula").checked,
    maiusculaPalavra: $("maiuscula-palavra").checked,
    numero: $("numero").checked,
    comTitulo: $("com-titulo").checked,
    tiraBrancas: $("tira-brancas").checked,
    // A opção passou a vir desligada; o valor salvo antes disso (que era só o padrão) não vale.
    brancasV2: true,
    numeracao: $("numeracao").value,
    colunasPadrao: Number($("colunas-padrao").value) || 34,
    linhasPadrao: Number($("linhas-padrao").value) || 28,
    maxCol: Number($("max-col").value) || 70,
    quebraAuto: $("quebra-auto").checked,
    autoFormata: $("auto-formata").checked,
    silabas: $("silabas-padrao").checked,
    interponto: $("interponto").checked,
    fonte: estado.fonte,
  };
  if (texto.length <= 200000) dados.texto = texto;
  // Partes abertas juntas: todas vão junto, se couberem (o navegador guarda uns 5 milhões de
  // caracteres); senão, fica só a parte aberta.
  let comAbas = null;
  if (partes.abas.length > 1) {
    guardarAba();
    const tamanho = partes.abas.reduce((soma, aba) => soma + aba.texto.length, 0);
    if (tamanho <= 2000000) {
      comAbas = {
        ...dados,
        abaAtual: partes.atual,
        abas: partes.abas.map(({ nome, texto: textoDaAba, sujo, selecao }) => ({ nome, texto: textoDaAba, sujo, selecao })),
      };
    }
  }
  for (const tentativa of [comAbas, dados]) {
    if (!tentativa) continue;
    try {
      localStorage.setItem(CHAVE, JSON.stringify(tentativa));
      return;
    } catch {
      /* o texto grande continua no editor; o navegador recusou gravar a cópia */
    }
  }
}

function agendarPersistir() {
  window.clearTimeout(estado.persistTimer);
  estado.persistTimer = window.setTimeout(persistir, 800);
}

async function lerArquivo(arquivo) {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let texto;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    texto = new TextDecoder("utf-8").decode(bytes.subarray(3));
  } else {
    try {
      texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      texto = new TextDecoder("windows-1252").decode(bytes);
    }
  }
  return texto.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
}

function aplicarFonte(tamanho) {
  const px = Math.min(48, Math.max(12, Number(tamanho) || 22));
  estado.fonte = px;
  $("texto").style.fontSize = `${px}px`;
  $("pareada").style.setProperty("--fonte", `${px}px`);
  pareado.medidas = null;
  pareado.sujo = true;
  pareado.sujoTotal = true;
}

// Passa o que estava guardado com o nome anterior para o nome novo, uma vez. O anterior só é
// apagado depois que o novo foi gravado.
function migrarChave() {
  try {
    const anterior = localStorage.getItem(CHAVE_ANTERIOR);
    if (anterior == null) return;
    if (localStorage.getItem(CHAVE) == null) localStorage.setItem(CHAVE, anterior);
    if (localStorage.getItem(CHAVE) != null) localStorage.removeItem(CHAVE_ANTERIOR);
  } catch {
    /* sem acesso ao armazenamento: fica tudo como estava */
  }
}

function restaurar() {
  migrarChave();
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE) || "null");
    if (!dados) return;
    estado.nome = dados.nome || "sem título";
    $("texto").value = dados.texto || "";
    partes.abas = [];
    if (Array.isArray(dados.abas) && dados.abas.length > 1 && dados.abas.every((aba) => typeof aba.texto === "string")) {
      partes.abas = dados.abas.map((aba) => ({ nome: String(aba.nome || "sem título"), texto: aba.texto, sujo: Boolean(aba.sujo), selecao: aba.selecao }));
      partes.atual = Math.min(Math.max(0, Number(dados.abaAtual) || 0), partes.abas.length - 1);
      const aba = partes.abas[partes.atual];
      $("texto").value = aba.texto;
      estado.nome = aba.nome;
      estado.sujo = aba.sujo;
    }
    pareado.semBase = true;
    if (dados.codigo === "antigo" || dados.codigo === "unificado") $("codigo").value = dados.codigo;
    $("matematica").checked = dados.matematica !== false;
    $("maiuscula").checked = dados.maiuscula !== false;
    $("maiuscula-palavra").checked = dados.maiusculaPalavra !== false;
    $("numero").checked = dados.numero !== false;
    if (typeof dados.comTitulo === "boolean") $("com-titulo").checked = dados.comTitulo;
    if (typeof dados.tiraBrancas === "boolean" && dados.brancasV2) $("tira-brancas").checked = dados.tiraBrancas;
    if (dados.numeracao != null) $("numeracao").value = String(dados.numeracao);
    if (dados.colunasPadrao) $("colunas-padrao").value = dados.colunasPadrao;
    if (dados.linhasPadrao) $("linhas-padrao").value = dados.linhasPadrao;
    if (dados.maxCol) $("max-col").value = dados.maxCol;
    if (typeof dados.quebraAuto === "boolean") $("quebra-auto").checked = dados.quebraAuto;
    if (typeof dados.autoFormata === "boolean") $("auto-formata").checked = dados.autoFormata;
    if (typeof dados.silabas === "boolean") $("silabas-padrao").checked = dados.silabas;
    if (typeof dados.interponto === "boolean") $("interponto").checked = dados.interponto;
    // 18 era o padrão antigo (fonte proporcional); vale o novo padrão maior.
    if (dados.fonte && dados.fonte !== 18) aplicarFonte(dados.fonte);
  } catch {
    estado.nome = "sem título";
  }
}

function fecharMenus() {
  for (const menu of document.querySelectorAll(".submenu")) menu.hidden = true;
  for (const botao of document.querySelectorAll(".menu-item > button")) botao.setAttribute("aria-expanded", "false");
}

// Leva o cursor a uma linha e coluna do texto (busca, ortografia...) e mostra no pareado.
function irPara(linha, coluna) {
  const linhas = linhasDoTexto();
  let pos = 0;
  for (let indice = 0; indice < linha; indice += 1) pos += (linhas[indice]?.length || 0) + 1;
  pos += coluna;
  const area = $("texto");
  area.focus({ preventScroll: true });
  area.setSelectionRange(pos, pos);
  pareado.ultimoIndice = pos;
  atualizarStatus();
  aposMovimentoPareado();
}

// Ao abrir um texto, o cursor e a rolagem ficam no começo do livro.
function irAoInicio() {
  const area = $("texto");
  // O cursor começa na primeira linha que não é código: dentro de um <T-> ele abriria a linha.
  const inicios = iniciosDasLinhas(area.value);
  let linha = 0;
  while (linha < inicios.length - 1 && ehComando(linhaDoTexto(area.value, inicios, linha))) linha += 1;
  area.setSelectionRange(inicios[linha], inicios[linha]);
  $("pareada").scrollTop = 0;
  pareado.ultimoIndice = inicios[linha];
  area.focus({ preventScroll: true });
}

// O arquivo sai no formato do Braille Fácil (codificacao.js): windows-1252 e CR LF, como os .txt
// do acervo. Em UTF-8, o Braille Fácil abriria os acentos trocados.
// Com acesso a arquivos (Chrome, Edge), grava no próprio arquivo aberto; senão, baixa.
async function salvar({ comoNovo = false } = {}) {
  corrigirAntesDeGravar();
  const { bytes, faltando } = codificarParaBrailleFacil($("texto").value);
  const nome = estado.nome.endsWith(".txt") ? estado.nome : `${estado.nome}.txt`;
  const feito = await gravarOuBaixar(comoNovo ? null : alcaAtual(), nome, bytes);
  if (!feito) return;
  if (feito.alca && feito.alca !== alcaAtual()) {
    trocarAlcaAtual(feito.alca);
    estado.nome = feito.alca.name;
  }
  estado.sujo = false;
  desenhar();
  desenharAbas();
  persistir();
  const avisos = [];
  if (feito.como === "baixado" && podeGravarNoArquivo() && alcaAtual()) {
    avisos.push("Não foi possível gravar no arquivo aberto (o navegador não deu licença, ou o arquivo foi movido): foi baixada uma cópia.");
  }
  if (faltando.length) avisos.push(avisoDeFaltantes(faltando));
  if (avisos.length) avisar("Salvar", avisos.join("\n\n"));
}

function novo() {
  const sujas = estado.sujo || partes.abas.some((aba, indice) => indice !== partes.atual && aba.sujo);
  if ($("texto").value && sujas) {
    if (!window.confirm("Começar um texto novo? O texto atual continua guardado neste navegador até você abrir outro.")) return;
  }
  partes.abas = [];
  partes.trocas = new Map();
  desenharAbas();
  mostrarAvisoDePartes();
  $("texto").value = "";
  pareado.semBase = true;
  estado.nome = "sem título";
  estado.alca = null;
  estado.sujo = false;
  guardarAlcasAbertas();
  $("texto").focus();
  desenhar();
  persistir();
}

async function editar(acao) {
  const area = $("texto");
  area.focus();
  if (acao === "desfazer") {
    if (!desfazerTroca()) document.execCommand("undo");
    return;
  }
  try {
    if (acao === "recortar" || acao === "copiar") {
      const de = area.selectionStart;
      const ate = area.selectionEnd;
      if (ate <= de) return;
      await navigator.clipboard.writeText(area.value.slice(de, ate));
      // Pelo trocarNoTexto, o recortar e o colar entram no Ctrl+Z.
      if (acao === "recortar" && !trocarPreservandoCodigos(de, ate, "")) trocarNoTexto({ de, ate, texto: "" });
      return;
    }
    if (acao === "colar") {
      const trecho = await navigator.clipboard.readText();
      if (trecho && !trocarPreservandoCodigos(area.selectionStart, area.selectionEnd, trecho)) {
        trocarNoTexto({ de: area.selectionStart, ate: area.selectionEnd, texto: trecho });
      }
    }
  } catch {
    document.execCommand(acao === "recortar" ? "cut" : acao === "copiar" ? "copy" : "paste");
  }
}

function preencherSimbolos() {
  const busca = semAcento($("busca-simbolo").value.trim());
  const lista = $("lista-simbolos");
  const regras = [...tabelas.regras].sort((a, b) =>
    semAcento(a.comentario || a.token).localeCompare(semAcento(b.comentario || b.token), "pt")
  );
  lista.replaceChildren();
  for (const regra of regras) {
    const rotulo = `${regra.comentario || regra.token}  —  \`${regra.token}`;
    if (busca && !semAcento(rotulo).includes(busca)) continue;
    const opcao = document.createElement("option");
    opcao.value = regra.token;
    opcao.textContent = rotulo;
    lista.append(opcao);
  }
  if (lista.options.length) lista.selectedIndex = 0;
}

function inserirSimbolo() {
  const token = $("lista-simbolos").value;
  if (!token) return;
  const area = $("texto");
  const inicio = area.selectionStart ?? area.value.length;
  const pedaco = area.value.slice(0, inicio).endsWith("`") ? token : `\`${token}`;
  area.setRangeText(pedaco, inicio, area.selectionEnd ?? inicio, "end");
  $("matematica").checked = true;
  estado.sujo = true;
  $("simbolos").close();
  area.focus();
  desenhar();
  persistir();
}

// Toda troca feita por botão ou menu passa pelo histórico de desfazer do navegador (Ctrl+Z).
// Com setRangeText ela ficava de fora, e o Ctrl+Z seguinte desfazia outra coisa.
function substituir(inicio, fim, pedaco) {
  const area = $("texto");
  area.focus();
  estado.trocaDoPrograma = true;
  try {
    trocarNoTexto({ de: inicio, ate: fim, texto: pedaco });
  } finally {
    estado.trocaDoPrograma = false;
  }
  estado.sujo = true;
  desenhar();
  persistir();
}

// A linha do texto onde está a posição é um comando (<t …>, <R+>, <P>, <12>, comentário)?
function linhaDeComando(indice) {
  const valor = $("texto").value;
  const ini = valor.lastIndexOf("\n", indice - 1) + 1;
  let fim = valor.indexOf("\n", indice);
  if (fim < 0) fim = valor.length;
  const linha = valor.slice(ini, fim);
  return linha.startsWith("<") && Boolean(classificar(linha.replaceAll("\t", "    ")));
}

// As marcas de texto (grifo, parênteses auxiliares, informática, nota) não entram numa linha
// de comando: o comando deixaria de começar com "<" e pararia de valer.
function foraDeComando() {
  const area = $("texto");
  if (!linhaDeComando(area.selectionStart) && !linhaDeComando(area.selectionEnd)) return true;
  avisar("Linha de comando", "O cursor está numa linha de comando. Ponha o cursor (ou selecione o trecho) no texto e tente de novo.");
  return false;
}

function faixaLinhas() {
  const area = $("texto");
  const valor = area.value;
  let a = area.selectionStart ?? 0;
  let b = area.selectionEnd ?? a;
  if (b > a && valor[b - 1] === "\n") b -= 1;
  const ini = valor.lastIndexOf("\n", Math.max(0, a) - 1) + 1;
  let fim = valor.indexOf("\n", b);
  if (fim < 0) fim = valor.length;
  return { ini, fim, valor };
}

function envolver(abre, fecha) {
  const { ini, fim, valor } = faixaLinhas();
  const miolo = valor.slice(ini, fim);
  const corpo = miolo && !miolo.endsWith("\n") ? `${miolo}\n` : miolo;
  substituir(ini, fim, `${abre}\n${corpo}${fecha}\n`);
}

function envolverSelecao(abre, fecha) {
  if (!foraDeComando()) return;
  const area = $("texto");
  const ini = area.selectionStart ?? 0;
  const fim = area.selectionEnd ?? ini;
  const miolo = area.value.slice(ini, fim);
  substituir(ini, fim, `${abre}${miolo}${fecha}`);
  if (!miolo) {
    const cursor = ini + abre.length;
    area.setSelectionRange(cursor, cursor);
  }
}

function inserirNaLinha(texto) {
  const area = $("texto");
  const ini = area.value.lastIndexOf("\n", (area.selectionStart ?? 0) - 1) + 1;
  substituir(ini, ini, `${texto}\n`);
}

// O texto todo trocado de uma vez (conversões): o desfazer é o do próprio editor.
function substituirTextoTodo(texto) {
  trocarTextoComDesfazer(texto);
  estado.sujo = true;
  persistir();
}

function colunasAtuais() {
  const info = preparar(linhasDoTexto()).find((item) => item.colunas);
  return info?.colunas || opcoes().colunasPadrao || 34;
}

// Troca o texto inteiro como uma edição só, que o Ctrl+Z desfaz de uma vez (Finalizar,
// Remover quebras). O cursor fica na mesma linha do texto, ou na mais próxima.
// O execCommand("insertText") poria a troca no Ctrl+Z do navegador, mas num livro de 70 páginas
// leva uns 10 segundos. A troca é direta e o desfazer é próprio: o Ctrl+Z seguinte (ou
// Editar > Desfazer) devolve o texto de antes, enquanto ele não for mexido de novo.
const troca = { antes: null, depois: null, linha: 0, coluna: 0 };

function definirTexto(texto, linha, coluna) {
  const area = $("texto");
  area.value = texto;
  pareado.semBase = true;
  const linhas = texto.split("\n");
  const alvo = Math.min(linha, linhas.length - 1);
  let indice = 0;
  for (let i = 0; i < alvo; i += 1) indice += linhas[i].length + 1;
  indice += Math.min(coluna, linhas[alvo].length);
  area.focus({ preventScroll: true });
  area.setSelectionRange(indice, indice);
  pareado.ultimoIndice = indice;
  estado.sujo = true;
  desenhar();
  persistir();
}

function trocarTextoComDesfazer(texto) {
  const { linha, coluna } = posicao();
  Object.assign(troca, { antes: $("texto").value, depois: texto, linha, coluna });
  definirTexto(texto, linha, coluna);
}

function desfazerTroca() {
  if (troca.depois == null || $("texto").value !== troca.depois) return false;
  const { antes, linha, coluna } = troca;
  troca.antes = null;
  troca.depois = null;
  definirTexto(antes, linha, coluna);
  return true;
}

// Finalizar: grava um <P> em cada quebra de página automática, sem mudar o braille.
function finalizar() {
  const op = opcoes();
  // Antes, as quebras forçadas: o Finalizar não grava <P> no meio de uma palavra separada.
  const correcao = forcarQuebras(linhasDoTexto(), op);
  const linhas = correcao.linhas;
  const forcadas = correcao.inseridas.length;
  const sobreForcadas = forcadas ? ` Antes, ${forcadas === 1 ? "uma quebra forçada foi gravada" : `${forcadas} quebras forçadas foram gravadas`} (letra sozinha ou hífen na última linha; veja na revisão).` : "";
  const resultado = finalizarTexto(linhas, op);
  const mantidas = resultado.mantidas.length;
  const sobre = mantidas
    ? ` ${mantidas === 1 ? "Uma quebra ficou automática" : `${mantidas} quebras ficaram automáticas`}, porque partir a linha ali mudaria o braille: ${resultado.mantidas.map((trecho) => `“${trecho}”`).join(", ")}.`
    : "";
  if (!resultado.quebras) {
    if (forcadas) trocarTextoComDesfazer(linhas.join("\n"));
    avisar("Finalizar", `${mantidas ? `Nenhuma quebra foi gravada.${sobre}` : "Não há quebras de página automáticas para gravar."}${sobreForcadas}`);
    return;
  }
  const conferencia = mesmoBraille(linhas, resultado.linhas, op);
  if (!conferencia.igual) {
    avisar("Finalizar", `Nada foi alterado: gravar as quebras mudaria o braille (${conferencia.motivo}).`);
    return;
  }
  trocarTextoComDesfazer(resultado.linhas.join("\n"));
  const gravadas = resultado.quebras === 1 ? "Uma quebra de página foi gravada" : `${resultado.quebras} quebras de página foram gravadas`;
  avisar("Finalizar", `${gravadas} no texto (<P>). O braille continua o mesmo.${sobre}${sobreForcadas} Ctrl+Z desfaz.`);
}

function pedirRemoverQuebras() {
  const total = contarQuebras(linhasDoTexto());
  if (!total) {
    avisar("Remover quebras de página", "Não há quebras de página para remover.");
    return;
  }
  const quantas = total === 1 ? "Será apagada 1 quebra de página (<P>)" : `Serão apagadas ${total} quebras de página (<P>)`;
  $("remover-quebras-texto").textContent = `${quantas}, inclusive as que você inseriu à mão, por exemplo para começar um capítulo numa página nova. As páginas voltarão a ser quebradas automaticamente. Você pode desfazer com Ctrl+Z.`;
  $("remover-quebras-dialogo").showModal();
}

function avisar(titulo, texto) {
  $("aviso-titulo").textContent = titulo;
  $("aviso-texto").textContent = texto;
  $("aviso").showModal();
}

function baixar(nome, conteudo, tipo) {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  URL.revokeObjectURL(url);
}

// Versão tinta: a versão em fonte ampliada, linha a linha igual ao braille. A tinta sai do
// texto (tinta.js), não do braille; o .docx é gravado direto e lido de volta para conferir.
function gerarTinta(texto, nome) {
  const tinta = montarTinta(texto.split("\n"), opcoes(texto));
  const bytes = gerarDocx(tinta);
  const conferencia = conferirDocx(bytes, tinta);
  const base = (nome || "sem título").replace(/\.[^.]*$/, "");
  baixar(`${base} - tinta.docx`, bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  return {
    base,
    conferencia,
    relatorio: relatorioTinta(tinta, conferencia),
    erros: tinta.avisos.filter((aviso) => aviso.gravidade === "erro").length,
    avisos: tinta.avisos.filter((aviso) => aviso.gravidade === "aviso").length,
  };
}

// Um .docx por parte aberta; o relatório junta todas.
function exportarTintaDasPartes() {
  if (partes.abas.length < 2) {
    exportarTinta();
    return;
  }
  corrigirAntesDeGravar({ todas: true });
  guardarAba();
  const feitas = partes.abas.map((aba) => ({ rotulo: rotuloDaAba(aba), ...gerarTinta(aba.texto, aba.nome) }));
  const falhas = feitas.filter((feita) => !feita.conferencia.ok).length;
  const erros = feitas.reduce((soma, feita) => soma + feita.erros, 0);
  const avisos = feitas.reduce((soma, feita) => soma + feita.avisos, 0);
  $("tinta-resumo").textContent = falhas
    ? `${feitas.length} arquivos gravados, mas a conferência falhou em ${falhas}. Veja o relatório antes de usar.`
    : erros || avisos
      ? `${feitas.length} arquivos gravados. Confira ${erros ? `${erros} erro(s) e ` : ""}${avisos} aviso(s) abaixo.`
      : `${feitas.length} arquivos gravados. Tudo conferido: nenhuma pendência.`;
  $("tinta-relatorio").textContent = feitas.map((feita) => `══ ${feita.rotulo} ══\n${feita.relatorio}`).join("\n\n");
  $("tinta-dialogo").dataset.base = feitas[0].base.replace(/[\s_-]*parte\s*\d+$/i, "") || feitas[0].base;
  $("tinta-dialogo").showModal();
}

function exportarTinta() {
  corrigirAntesDeGravar();
  const { base, conferencia, relatorio, erros, avisos } = gerarTinta($("texto").value, estado.nome);
  $("tinta-resumo").textContent = !conferencia.ok
    ? "O arquivo foi gravado, mas a conferência falhou. Veja o relatório antes de usar."
    : erros || avisos
      ? `Arquivo gravado. Confira ${erros ? `${erros} erro(s) e ` : ""}${avisos} aviso(s) abaixo.`
      : "Arquivo gravado. Tudo conferido: nenhuma pendência.";
  $("tinta-relatorio").textContent = relatorio;
  $("tinta-dialogo").dataset.base = base;
  $("tinta-dialogo").showModal();
}

function aplicarQuadrinho(tipo) {
  const { ini, fim, valor } = faixaLinhas();
  const linhas = valor.slice(ini, fim).split("\n");
  substituir(ini, fim, quadrinho(linhas, tipo).join("\n"));
}

// Centralizar e alinhar à esquerda as linhas da seleção. No texto que o braille ajusta, a
// linha centralizada começa com 10 ou mais espaços (o braille a centraliza) e a linha na
// margem começa com um espaço (abre parágrafo sem recuo); no <F->, onde o espaço é literal,
// a centralização é física, pelas colunas da página, e alinhar à esquerda tira os espaços.
function alinharLinhas(modo) {
  const { ini, fim, valor } = faixaLinhas();
  const primeira = valor.slice(0, ini).split("\n").length - 1;
  const marcas = marcasPorLinha(linhasDoTexto());
  const colunas = colunasAtuais();
  const linhas = valor.slice(ini, fim).split("\n").map((linha, indice) => {
    const miolo = linha.trim();
    if (!miolo || linha.startsWith("<")) return linha;
    const fixa = marcas[primeira + indice]?.includes("F-");
    if (modo === "centro") return fixa ? centrarFisico(linha, colunas) : centrarPorEspacos(linha);
    if (fixa) return miolo;
    const recuo = linha.length - linha.trimStart().length;
    return recuo >= 10 ? ` ${miolo}` : linha;
  });
  const novo = linhas.join("\n");
  // Título que ocupa quase a linha toda: centralizado, sobra no máximo 1 cela de cada lado, e
  // parece que nada aconteceu. Avisa, para a pessoa dividir o título em duas linhas.
  const largos = modo === "centro" ? linhas.map((linha) => linha.trim()).filter((miolo) => miolo && !miolo.startsWith("<"))
    .map((miolo) => ({ miolo, celas: celasDaLinha(miolo).length })).filter(({ celas }) => colunas - celas < 4) : [];
  if (novo !== valor.slice(ini, fim)) {
    $("texto").focus();
    trocarNoTexto({ de: ini, ate: fim, texto: novo });
    $("texto").setSelectionRange(ini, ini + novo.length);
  }
  if (largos.length) {
    const { miolo, celas } = largos[0];
    avisar("Centralizar", celas > colunas
      ? `“${miolo}” tem ${celas} celas e não cabe numa linha de ${colunas}. Divida o título em duas linhas, cada uma com 10 espaços na frente.`
      : `“${miolo}” ocupa ${celas} das ${colunas} celas da linha: centralizado, fica a ${Math.floor((colunas - celas) / 2)} cela da margem, e mais espaços não mudam nada. Para centralizar de verdade, divida o título em duas linhas, cada uma com 10 espaços na frente.`);
  }
}

// Negrito e itálico: o braille tem um grifo só (*) e o grifo duplo ($*). Negrito ou itálico
// sozinho grava o *; os dois juntos, o $*. Cada botão liga e desliga o seu. Como o * não diz
// qual dos dois foi pedido, o último grifo aplicado fica lembrado enquanto o trecho não muda.
const PALAVRA = /[\p{L}\p{N}-]/u;

function aplicarGrifo(tipo) {
  if (!foraDeComando()) return;
  const area = $("texto");
  const valor = area.value;
  let ini = area.selectionStart ?? 0;
  let fim = area.selectionEnd ?? ini;
  if (ini === fim) {
    while (ini > 0 && PALAVRA.test(valor[ini - 1])) ini -= 1;
    while (fim < valor.length && PALAVRA.test(valor[fim])) fim += 1;
  }
  if (ini === fim) {
    envolverSelecao("*", "*");
    return;
  }
  // A seleção pode incluir as marcas: o trecho grifado é o de dentro.
  const selecionado = valor.slice(ini, fim);
  if (selecionado.length > 4 && selecionado.startsWith("$*") && selecionado.endsWith("$*")) {
    ini += 2;
    fim -= 2;
  } else if (selecionado.length > 2 && /^\*[^*]/.test(selecionado) && /[^*]\*$/.test(selecionado)) {
    ini += 1;
    fim -= 1;
  }
  const duplo = valor.slice(ini - 2, ini) === "$*" && valor.slice(fim, fim + 2) === "$*";
  const simples = !duplo && valor[ini - 1] === "*" && valor[fim] === "*";
  let negrito = duplo || simples;
  let italico = duplo;
  const lembrado = estado.ultimoGrifo;
  if (simples && lembrado && lembrado.ini === ini && lembrado.fim === fim && lembrado.valor === valor) {
    ({ negrito, italico } = lembrado);
  }
  if (tipo === "negrito") negrito = !negrito;
  else italico = !italico;
  const largura = duplo ? 2 : simples ? 1 : 0;
  const marca = negrito && italico ? "$*" : negrito || italico ? "*" : "";
  const miolo = valor.slice(ini, fim);
  area.focus();
  trocarNoTexto({ de: ini - largura, ate: fim + largura, texto: `${marca}${miolo}${marca}` });
  const novoIni = ini - largura + marca.length;
  area.setSelectionRange(novoIni, novoIni + miolo.length);
  estado.ultimoGrifo = { ini: novoIni, fim: novoIni + miolo.length, negrito, italico, valor: area.value };
}

// Busca sem diferença de maiúsculas e minúsculas (a não ser que a caixa esteja marcada). A
// maiúscula do braille digitada como sinal também conta: "brasil" acha "Brasil", "BRASIL" e
// "{brasil".
function padraoDeBusca(termo, diferenciar = false) {
  const letras = [...termo];
  const fonte = letras.map((caractere, i) => {
    const comeco = /\p{L}/u.test(caractere) && !(i > 0 && /\p{L}/u.test(letras[i - 1]));
    return (comeco ? "(?:\\{\\{?)?" : "") + caractere.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return new RegExp(fonte, diferenciar ? "gu" : "giu");
}

// O próximo trecho que casa com a busca a partir de `inicio` (dá a volta no texto):
// { inicio, fim } ou null.
function procurar(de, inicio, diferenciar = false) {
  if (!de) return null;
  const texto = $("texto").value;
  const padrao = padraoDeBusca(de, diferenciar);
  padrao.lastIndex = inicio;
  const achado = padrao.exec(texto) || (padrao.lastIndex = 0, padrao.exec(texto));
  return achado ? { inicio: achado.index, fim: achado.index + achado[0].length } : null;
}

function acao(nome) {
  fecharMenus();
  const variantes = { "var-1": "<M| >", "var-2": "<Mé >", "var-3": "<M|l >" };
  const separadores = {
    "sep-grande": "               õxxxxxxxxxxxxxxxxxxxxxxo",
    "sep-media": "               õoõoõoõoõoõoõoõoõoõoõoõo",
    "sep-pequena": "               ::::::::::::::::::::::::",
  };
  if (nome === "novo") novo();
  else if (nome === "abrir") abrirPeloSeletor();
  else if (nome === "salvar") salvar();
  else if (nome === "salvar-todas") salvarTodas();
  else if (nome === "tinta-todas") exportarTintaDasPartes();
  else if (nome === "finalizar") finalizar();
  else if (nome === "remover-quebras") pedirRemoverQuebras();
  else if (nome === "salvar-como") {
    if (podeGravarNoArquivo()) {
      salvar({ comoNovo: true });
      return;
    }
    const nomeArquivo = window.prompt("Salvar como", estado.nome);
    if (!nomeArquivo || !nomeArquivo.trim()) return;
    estado.nome = nomeArquivo.trim();
    salvar();
  } else if (nome === "desfazer" || nome === "recortar" || nome === "copiar" || nome === "colar") editar(nome);
  else if (nome === "selecionar") {
    $("texto").focus();
    $("texto").select();
  } else if (nome === "localizar") $("localizar").showModal();
  else if (nome === "substituir") $("substituir-dialogo").showModal();
  else if (nome === "pagina") inserirNaLinha("<P>");
  else if (nome === "recuo-codigo") envolver("<R+>", "<R->");
  else if (nome === "ajuste-codigo") envolver("<F->", "<F+>");
  else if (nome === "silabas-codigo") envolver("<S->", "<S+>");
  else if (nome === "ingles-codigo") envolver("<I+>", "<I->");
  else if (nome === "centrar") alinharLinhas("centro");
  else if (nome === "alinhar-esquerda") alinharLinhas("esquerda");
  else if (nome === "pag-tinta") {
    const numero = window.prompt("Número da página em tinta", "");
    if (numero && /^\d+$/.test(numero.trim())) inserirNaLinha(`<${numero.trim()}>`);
  } else if (nome === "anotacao") {
    const nota = window.prompt("Anotar", "");
    if (nota && nota.trim()) inserirNaLinha(`<*** ${nota.trim()} ***>`);
  } else if (nome === "negrito" || nome === "italico") aplicarGrifo(nome);
  else if (nome === "informatica") envolverSelecao("~,", "~,");
  else if (nome === "parenteses") envolverSelecao("?", "*");
  else if (nome === "nota-transcricao") {
    const area = $("texto");
    if (area.selectionEnd > area.selectionStart) envolverSelecao("\n_`[", "_`]\n");
    else envolverSelecao("_`[", "_`]");
  } else if (variantes[nome]) envolver(variantes[nome], "<M>");
  else if (separadores[nome]) inserirNaLinha(separadores[nome]);
  else if (nome === "quadrinho") $("quadro").showModal();
  else if (nome === "quadrinho-ajuda") aplicarQuadrinho("ajuda");
  else if (nome === "configurar") abrirConfiguracao();
  else if (nome === "fonte") {
    const tamanho = window.prompt("Tamanho da fonte na tela", String(estado.fonte));
    if (tamanho && Number(tamanho)) {
      aplicarFonte(tamanho);
      desenharModoPareado(false);
      persistir();
    }
  } else if (nome === "revisor") {
    const ligado = !$("texto").readOnly;
    $("texto").readOnly = ligado;
    $("pareada").classList.toggle("revisor", ligado);
    $("st-revisor").textContent = ligado ? "Modo de revisão - apenas leitura" : "";
  } else if (nome === "simbolos") {
    preencherSimbolos();
    $("simbolos").showModal();
  } else if (nome === "tabela") {
    preencherTabela();
    $("tabela").showModal();
  } else if (nome === "codigo-unificado" || nome === "codigo-antigo") {
    $("codigo").value = nome === "codigo-antigo" ? "antigo" : "unificado";
    $("codigo").dispatchEvent(new Event("change"));
  } else if (nome === "minuscula" || nome === "maiuscula-texto") {
    const area = $("texto");
    const ini = area.selectionStart;
    const fim = area.selectionEnd;
    if (fim <= ini) return;
    const trecho = area.value.slice(ini, fim);
    substituir(ini, fim, nome === "minuscula" ? trecho.toLocaleUpperCase("pt") : trecho.toLocaleLowerCase("pt"));
    area.setSelectionRange(ini, fim);
  } else if (nome === "tinta-word") exportarTinta();
  else if (nome === "salvar-config") {
    const dados = JSON.parse(localStorage.getItem(CHAVE) || "{}");
    delete dados.texto;
    baixar("brauna-config.json", JSON.stringify(dados, null, 2), "application/json");
  } else if (nome === "carregar-config") $("arquivo-config").click();
  else if (nome === "impressora") {
    avisar("Impressora Braille", "Este editor ainda não gera o arquivo para a impressora braille.");
  } else if (nome === "revisar-livro") {
    abrirRevisao();
  } else if (nome === "mencoes") {
    abrirMencoes();
  } else if (nome === "gravar-quebras") {
    gravarQuebrasForcadas();
  } else if (nome === "ligar-sumario") {
    ligarSumarioAgora();
  } else if (nome === "texto-tabela") {
    avisar("Texto para Tabela", "Texto para Tabela ainda não está pronto: vai ser refeito.");
  } else if (nome === "grafias") {
    abrirGrafias();
  } else if (nome === "sobre") {
    $("sobre").showModal();
  }
}


// ---------- Ajuda > Consultar grafias ----------
// Janela não modal (o texto continua à vista): escolhe a grafia, procura por tópico.
function abrirGrafias() {
  const qual = $("grafias-qual");
  if (qual.options.length <= 1) {
    for (const grafia of grafias) qual.add(new Option(`${grafia.nome} (${grafia.itens.length})`, grafia.sigla));
  }
  mostrarGrafias();
  if (!$("grafias").open) $("grafias").show();
  $("grafias-busca").focus();
  $("grafias-busca").select();
}

function mostrarGrafias() {
  const consulta = $("grafias-busca").value.trim();
  const sigla = $("grafias-qual").value;
  const escolhida = grafias.find((grafia) => grafia.sigla === sigla);
  const sobre = $("grafias-sobre");
  sobre.replaceChildren();
  if (escolhida) {
    const titulo = document.createElement("span");
    titulo.textContent = [escolhida.titulo, escolhida.edicao, escolhida.orgao].filter(Boolean).join(" · ");
    sobre.append(titulo);
    if (escolhida.aviso) {
      const aviso = document.createElement("span");
      aviso.className = "grafia-conferir";
      aviso.textContent = escolhida.aviso;
      sobre.append(aviso);
    }
  } else {
    sobre.textContent = "Resumos das grafias para consulta rápida, feitos a partir dos documentos do MEC. Na dúvida, vale o documento original.";
  }
  const lista = $("grafias-lista");
  lista.replaceChildren();
  // Sem grafia e sem busca: a lista das grafias.
  if (!consulta && !escolhida) {
    $("grafias-resumo").textContent = `${grafias.length} grafias. Escolha uma ou procure um tópico em todas.`;
    for (const grafia of grafias) {
      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = "item-revisao";
      botao.dataset.sigla = grafia.sigla;
      const nome = document.createElement("strong");
      nome.textContent = grafia.nome;
      const detalhe = document.createElement("span");
      detalhe.className = "revisao-onde";
      detalhe.textContent = `${grafia.edicao ? `${grafia.edicao} · ` : ""}${grafia.itens.length} ${grafia.sigla === "Símbolos" ? "categorias" : "entradas"}`;
      botao.append(nome, detalhe);
      lista.append(botao);
    }
    return;
  }
  const achados = procurarGrafias(consulta, sigla);
  const LIMITE = 80;
  const onde = escolhida ? `em ${escolhida.nome}` : "em todas as grafias";
  $("grafias-resumo").textContent = !achados.length
    ? `Nada encontrado ${onde}. Tente outra palavra (sem acento também vale).`
    : `${achados.length} ${achados.length === 1 ? "entrada" : "entradas"} ${consulta ? `com “${consulta}” ` : ""}${onde}${achados.length > LIMITE ? ` (mostrando as ${LIMITE} primeiras)` : ""}.`;
  achados.slice(0, LIMITE).forEach((achado, indice) => {
    lista.append(entradaDeGrafia(achado, { aberta: Boolean(consulta) && (achados.length <= 3 || indice === 0), comSigla: !escolhida }));
  });
}

function entradaDeGrafia({ grafia, item, simbolos }, { aberta, comSigla }) {
  const caixa = document.createElement("details");
  caixa.className = "grafia-item";
  caixa.open = aberta;
  const cabeca = document.createElement("summary");
  const tema = document.createElement("strong");
  tema.textContent = item.tema;
  const onde = document.createElement("span");
  onde.className = "revisao-onde";
  onde.textContent = [comSigla ? grafia.nome : "", item.topico === item.tema ? "" : item.topico, item.id.startsWith("SB-C") ? "" : item.id].filter(Boolean).join(" · ");
  cabeca.append(tema, " ", onde);
  if (item.conferir || (item.simbolos || []).some((simbolo) => simbolo.conferir)) {
    const marca = document.createElement("span");
    marca.className = "grafia-marca";
    marca.textContent = "conferir";
    cabeca.append(" ", marca);
  }
  caixa.append(cabeca);
  const paragrafo = (texto, classe) => {
    const p = document.createElement("p");
    if (classe) p.className = classe;
    p.textContent = texto;
    caixa.append(p);
  };
  if (item.conferir) paragrafo(`Conferir: ${item.conferir}`, "grafia-conferir");
  if (item.resumo) paragrafo(item.resumo, "grafia-resumo");
  if (item.texto) paragrafo(item.texto);
  for (const alerta of item.alertas || []) paragrafo(`Atenção: ${alerta}`, "grafia-conferir");
  for (const [rotulo, itens] of [["Exemplos", item.exemplos], ["Exceções", item.excecoes], ["Observações", item.observacoes]]) {
    if (!itens || !itens.length) continue;
    paragrafo(rotulo, "grafia-rotulo");
    const ul = document.createElement("ul");
    for (const texto of itens) {
      const li = document.createElement("li");
      li.textContent = texto;
      ul.append(li);
    }
    caixa.append(ul);
  }
  const todos = item.simbolos || [];
  if (todos.length) caixa.append(tabelaDeSimbolos(simbolos, todos));
  if (item.fonte) paragrafo(item.fonte, "revisao-onde");
  return caixa;
}

function tabelaDeSimbolos(simbolos, todos) {
  const bloco = document.createElement("div");
  const comBf = todos.some((simbolo) => simbolo.bf);
  const comAscii = todos.some((simbolo) => simbolo.ascii);
  const tabela = document.createElement("table");
  tabela.className = "grafia-simbolos";
  const titulos = ["Sinal", "Nome", "Pontos", ...(comBf ? ["Braille Fácil"] : []), ...(comAscii ? ["ASCII"] : [])];
  const cabeca = tabela.createTHead().insertRow();
  for (const titulo of titulos) {
    const th = document.createElement("th");
    th.textContent = titulo;
    cabeca.append(th);
  }
  const corpo = tabela.createTBody();
  for (const simbolo of simbolos) {
    const linha = corpo.insertRow();
    const celulas = [simbolo.sinal, simbolo.nota ? `${simbolo.nome} (${simbolo.nota})` : simbolo.nome, simbolo.pontos || "—", ...(comBf ? [simbolo.bf] : []), ...(comAscii ? [simbolo.ascii] : [])];
    celulas.forEach((texto, indice) => {
      const td = linha.insertCell();
      td.textContent = texto || "";
      if (indice >= 3) td.className = "grafia-codigo";
    });
    if (simbolo.conferir) {
      linha.className = "grafia-linha-conferir";
      linha.cells[1].append(` — conferir: ${simbolo.conferir}`);
    }
  }
  bloco.append(tabela);
  if (simbolos.length < todos.length) {
    const nota = document.createElement("p");
    nota.className = "revisao-onde";
    nota.append(`Mostrando ${simbolos.length} de ${todos.length} símbolos. `);
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "botao-link";
    botao.textContent = "Mostrar todos";
    botao.addEventListener("click", () => bloco.replaceWith(tabelaDeSimbolos(todos, todos)));
    nota.append(botao);
    bloco.append(nota);
  }
  return bloco;
}

function preencherTabela() {
  const grade = $("tabela-grade");
  if (grade.childElementCount) return;
  const letras = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ";
  for (const caractere of letras) {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.textContent = caractere === " " ? "espaço" : caractere;
    botao.addEventListener("click", () => {
      const area = $("texto");
      area.setRangeText(caractere, area.selectionStart, area.selectionEnd, "end");
      estado.sujo = true;
      desenhar();
      persistir();
    });
    grade.append(botao);
  }
}

restaurar();
restaurarAlcas();
preencherSimbolos();
irAoInicio();
desenhar();
desenharAbas();

$("texto").addEventListener("input", () => {
  if ($("quebra-auto").checked && !$("texto").readOnly) {
    const limite = Number($("max-col").value) || 70;
    const linhas = linhasDoTexto();
    if (linhas.some((linha) => apararFim(linha).length > limite)) {
      const area = $("texto");
      const pos = area.selectionStart;
      area.value = dividirLinhas(linhas, limite).join("\n");
      const cursor = Math.min(pos, area.value.length);
      area.setSelectionRange(cursor, cursor);
    }
  }
  estado.sujo = true;
  atualizarStatus();
  agendarPersistir();
});
for (const evento of ["keyup", "click", "select"]) {
  $("texto").addEventListener(evento, () => atualizarStatus());
}
$("texto").addEventListener("keydown", (evento) => {
  const desfazer = (evento.ctrlKey || evento.metaKey) && !evento.shiftKey && evento.key.toLowerCase() === "z";
  if (desfazer && desfazerTroca()) evento.preventDefault();
});
$("texto").addEventListener("keydown", teclaPareada);
// Numa linha vazia, o "<" começa um comando na coluna 1 (sai o recuo que o Enter pôs). No
// beforeinput, vale para qualquer jeito de digitar, inclusive um comando inteiro de uma vez.
$("texto").addEventListener("beforeinput", (evento) => {
  const area = $("texto");
  if (estado.trocaDoPrograma) return;
  // Digitar ou apagar por cima de uma seleção que pega códigos: eles ficam no lugar.
  const tipo = evento.inputType;
  if (area.selectionStart !== area.selectionEnd && !area.readOnly && (tipo.startsWith("delete") || tipo === "insertText" || tipo === "insertLineBreak" || tipo === "insertParagraph")) {
    const novo = tipo.startsWith("delete") ? "" : tipo === "insertText" ? evento.data ?? "" : "\n";
    if (trocarPreservandoCodigos(area.selectionStart, area.selectionEnd, novo)) {
      evento.preventDefault();
      return;
    }
  }
  if (evento.inputType !== "insertText" || !evento.data?.startsWith("<") || area.readOnly || area.selectionStart !== area.selectionEnd) return;
  const troca = aoDigitarMenor(area.value, area.selectionStart, evento.data);
  if (!troca) return;
  evento.preventDefault();
  trocarNoTexto(troca);
});
// Recortar e colar pelo teclado (Ctrl+X, Ctrl+V) com códigos na seleção: o texto sai, os
// códigos ficam. O recortado vai inteiro para a área de transferência.
$("texto").addEventListener("cut", (evento) => {
  const area = $("texto");
  const { selectionStart: de, selectionEnd: ate } = area;
  if (area.readOnly || !trocaPreservandoCodigos(area.value, de, ate, "")) return;
  evento.preventDefault();
  evento.clipboardData.setData("text/plain", area.value.slice(de, ate));
  trocarPreservandoCodigos(de, ate, "");
});
$("texto").addEventListener("paste", (evento) => {
  const area = $("texto");
  const trecho = evento.clipboardData?.getData("text/plain") ?? "";
  if (area.readOnly || !trecho) return;
  if (trocarPreservandoCodigos(area.selectionStart, area.selectionEnd, trecho.replace(/\r\n?/g, "\n"))) evento.preventDefault();
});
// Desfazer e refazer selecionam o trecho que voltou; se ele termina numa linha de código (um
// código arrastado, um <P> apagado), o cursor sai dela, para o código não ficar aberto.
$("texto").addEventListener("input", (evento) => {
  if (evento.inputType !== "historyUndo" && evento.inputType !== "historyRedo") return;
  if (pareado.codigoAberto) return;
  const area = $("texto");
  const fim = area.selectionEnd;
  const ini = area.value.lastIndexOf("\n", fim - 1) + 1;
  let ate = area.value.indexOf("\n", fim);
  if (ate < 0) ate = area.value.length;
  if (ehComando(area.value.slice(ini, ate))) cursorForaDoCodigo(fim, 1);
});
$("aviso-paginas-ver").addEventListener("click", irParaPaginaCurta);
$("aviso-partes-fechar").addEventListener("click", () => {
  partes.trocas = new Map();
  mostrarAvisoDePartes();
  $("texto").focus({ preventScroll: true });
});
$("st-revisao").addEventListener("click", abrirRevisao);
$("aviso-correcoes-fechar").addEventListener("click", () => {
  $("aviso-correcoes").hidden = true;
  $("texto").focus({ preventScroll: true });
});
$("aviso-correcoes-ver").addEventListener("click", abrirRevisao);
$("mencoes-lista").addEventListener("click", (evento) => {
  const botao = evento.target.closest(".item-revisao");
  if (!botao) return;
  const item = mencoes.achadas[Number(botao.dataset.indice)];
  if (!item) return;
  for (const outro of $("mencoes-lista").querySelectorAll(".item-revisao.atual")) outro.classList.remove("atual");
  botao.classList.add("atual");
  irPara(item.linha, item.de);
  const area = $("texto");
  area.setSelectionRange(area.selectionStart, area.selectionStart + (item.ate - item.de));
  atualizarStatus();
  aposMovimentoPareado();
});
$("mencoes-atualizar").addEventListener("click", abrirMencoes);
$("mencoes-fechar").addEventListener("click", () => $("mencoes").close());
{
  const busca = { timer: 0 };
  $("grafias-busca").addEventListener("input", () => {
    window.clearTimeout(busca.timer);
    busca.timer = window.setTimeout(mostrarGrafias, 150);
  });
  $("grafias-qual").addEventListener("change", mostrarGrafias);
  $("grafias-lista").addEventListener("click", (evento) => {
    const botao = evento.target.closest("button[data-sigla]");
    if (!botao) return;
    $("grafias-qual").value = botao.dataset.sigla;
    mostrarGrafias();
  });
  const fecharGrafias = () => {
    $("grafias").close();
    $("texto").focus({ preventScroll: true });
  };
  $("grafias").addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape") return;
    evento.preventDefault();
    fecharGrafias();
  });
  $("grafias-fechar").addEventListener("click", fecharGrafias);
  $("sobre-fechar").addEventListener("click", () => $("sobre").close());
}
$("aviso-paginas-fechar").addEventListener("click", () => {
  pareado.paginasCurtas = new Set();
  mostrarAvisoDePaginas();
  $("texto").focus({ preventScroll: true });
});
for (const evento of ["click", "keyup", "change", "input"]) document.addEventListener(evento, sincronizarPareado);
document.addEventListener("close", sincronizarPareado, true);
// O Chrome zera a seleção do textarea ao fechar um diálogo e devolver o foco a ele, quando o
// texto mudou com o diálogo aberto (símbolos...). Guarda a seleção e devolve.
const fecharDialogo = HTMLDialogElement.prototype.close;
HTMLDialogElement.prototype.close = function fecharGuardandoSelecao(...argumentos) {
  const area = $("texto");
  const { selectionStart: de, selectionEnd: ate, selectionDirection: sentido } = area;
  fecharDialogo.apply(this, argumentos);
  if (area.selectionStart !== de || area.selectionEnd !== ate) area.setSelectionRange(de, ate, sentido);
};
for (const evento of ["keyup", "input"]) {
  $("texto").addEventListener(evento, () => {
    window.requestAnimationFrame(aposMovimentoPareado);
  });
}
// Mouse: clique posiciona, Shift+clique estende, arrastar seleciona, duplo clique pega a palavra.
const arrasto = { ativo: false, ancora: 0, rolagem: 0, ultimo: null };

function indiceNoPonto(x, y) {
  const raiz = $("pareada");
  const caixa = raiz.getBoundingClientRect();
  const yDentro = Math.min(Math.max(y, caixa.top + 2), caixa.bottom - 2);
  const alvo = document.elementFromPoint(Math.min(Math.max(x, caixa.left + 2), caixa.right - 2), yDentro);
  if (!alvo || !raiz.contains(alvo)) return null;
  return indiceDoClique({ target: alvo, clientX: x });
}

function seguirArrasto() {
  if (!arrasto.ativo || !arrasto.ultimo) return;
  const raiz = $("pareada");
  const caixa = raiz.getBoundingClientRect();
  const { x, y } = arrasto.ultimo;
  let passo = 0;
  if (y < caixa.top + 24) passo = -Math.min(40, caixa.top + 24 - y);
  else if (y > caixa.bottom - 24) passo = Math.min(40, y - caixa.bottom + 24);
  if (passo) {
    raiz.scrollTop += passo;
    janelaPareada().desenhar();
  }
  const indice = indiceNoPonto(x, y);
  if (indice != null) {
    const area = $("texto");
    if (indice < arrasto.ancora) area.setSelectionRange(indice, arrasto.ancora, "backward");
    else area.setSelectionRange(arrasto.ancora, indice, "forward");
    atualizarStatus();
    posicionarCursorPareado(false);
  }
  arrasto.rolagem = passo ? window.requestAnimationFrame(seguirArrasto) : 0;
}

// Os atalhos do menu do botão direito seguem o sistema (⌘ no Mac, Ctrl+ no Windows).
if (!/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
  for (const atalho of document.querySelectorAll("#menu-contexto .atalho")) atalho.textContent = atalho.textContent.replace("⌘", "Ctrl+");
}

// Botão direito no editor: recortar, copiar, colar e selecionar tudo. Clicar fora da seleção
// leva o cursor para lá antes, como num editor comum.
$("pareada").addEventListener("contextmenu", (evento) => {
  evento.preventDefault();
  fecharMenus();
  const area = $("texto");
  const indice = indiceDoClique(evento);
  if (indice != null && (indice < area.selectionStart || indice > area.selectionEnd)) {
    area.focus({ preventScroll: true });
    irParaIndice(indice);
    atualizarStatus();
    posicionarCursorPareado(true);
  }
  const menu = $("menu-contexto");
  const vazio = area.selectionEnd <= area.selectionStart;
  menu.querySelector("[data-acao=recortar]").disabled = vazio || area.readOnly;
  menu.querySelector("[data-acao=copiar]").disabled = vazio;
  menu.querySelector("[data-acao=colar]").disabled = area.readOnly;
  menu.hidden = false;
  const largura = menu.offsetWidth;
  const altura = menu.offsetHeight;
  menu.style.left = `${Math.min(evento.clientX, window.innerWidth - largura - 4)}px`;
  menu.style.top = `${Math.min(evento.clientY, window.innerHeight - altura - 4)}px`;
});

// Códigos (<P>, <t título>, <R+>, comentários...) não mudam ao editar o texto. Para alterar um,
// duplo clique na etiqueta dele (ou no rótulo do <P>): a linha do código abre ali mesmo, na
// página, com o cursor no fim. Enter ou Esc (que desfaz o que foi mudado) fecham; sair da linha
// também fecha. Esvaziada, a linha sai do texto junto com o código.
function codigoNoClique(alvo) {
  const etiqueta = alvo.closest(".etiqueta");
  if (etiqueta) return pareado.faixas[Number(etiqueta.dataset.alvo)]?.linha ?? null;
  const quebra = alvo.closest(".faixa-quebra");
  if (quebra && quebra.dataset.linha != null) return Number(quebra.dataset.linha);
  return null;
}

function linhaDoTexto(valor, inicios, linha) {
  return valor.slice(inicios[linha], (inicios[linha + 1] ?? valor.length + 1) - 1);
}

function abrirCodigo(linha) {
  const area = $("texto");
  area.focus({ preventScroll: true });
  if (area.readOnly) return;
  if (pareado.sujo || pareado.texto !== area.value) reconstruirPareado();
  const inicios = pareado.inicios;
  if (inicios[linha] == null) return;
  const original = linhaDoTexto(area.value, inicios, linha);
  pareado.codigoAberto = { linha, original, linhas: inicios.length };
  const fim = inicios[linha] + original.length;
  area.setSelectionRange(fim, fim);
  pareado.ultimoIndice = fim;
  pareado.colunaAlvo = null;
  atualizarStatus();
  posicionarCursorPareado(true);
}

// O código aberto ficou vazio? Tira a linha. Só quando o número de linhas é o mesmo de quando
// abriu: senão a linha `linha` pode já ser outra. Devolve a troca feita (ou null).
function tirarCodigoVazio() {
  const aberto = pareado.codigoAberto;
  pareado.codigoAberto = null;
  const area = $("texto");
  const inicios = iniciosDasLinhas(area.value);
  if (!aberto || inicios.length !== aberto.linhas || linhaDoTexto(area.value, inicios, aberto.linha).trim() !== "") return null;
  const de = inicios[aberto.linha + 1] != null ? inicios[aberto.linha] : Math.max(0, inicios[aberto.linha] - 1);
  const ate = inicios[aberto.linha + 1] ?? area.value.length;
  const cursor = area.selectionStart;
  estado.trocaDoPrograma = true;
  try {
    trocarNoTexto({ de, ate, texto: "" });
  } finally {
    estado.trocaDoPrograma = false;
  }
  const depois = cursor >= ate ? cursor - (ate - de) : Math.min(cursor, de);
  area.setSelectionRange(depois, depois);
  return { de, ate };
}

// Enter ou Esc no código aberto: fecha, e o cursor desce para a linha seguinte (ou sobe, se o
// código era a última linha). Esc devolve o texto que o código tinha ao abrir.
function fecharCodigo(desfazer) {
  const aberto = pareado.codigoAberto;
  const area = $("texto");
  let inicios = iniciosDasLinhas(area.value);
  if (desfazer && inicios.length === aberto.linhas) {
    const atual = linhaDoTexto(area.value, inicios, aberto.linha);
    if (atual !== aberto.original) {
      estado.trocaDoPrograma = true;
      try {
        trocarNoTexto({ de: inicios[aberto.linha], ate: inicios[aberto.linha] + atual.length, texto: aberto.original });
      } finally {
        estado.trocaDoPrograma = false;
      }
    }
  }
  const tirada = tirarCodigoVazio();
  inicios = iniciosDasLinhas(area.value);
  if (tirada) {
    cursorForaDoCodigo(tirada.de, tirada.de < area.value.length ? 1 : -1);
  } else if (inicios[aberto.linha + 1] != null) {
    cursorForaDoCodigo(inicios[aberto.linha + 1], 1);
  } else {
    cursorForaDoCodigo(Math.max(0, inicios[aberto.linha] - 1), -1);
  }
  atualizarStatus();
  posicionarCursorPareado(true);
}

// Arrastar um código: segurar a etiqueta (ou o rótulo do <P>) e soltar entre duas linhas. O
// código vai inteiro para lá, numa linha só dele, antes ou depois da linha do texto apontada
// (nunca no meio de um parágrafo). Uma linha amarela mostra onde ele vai cair. Um passo do Ctrl+Z.
const arrastoCodigo = { linha: null, x: 0, y: 0, ativo: false, destino: null, marca: null };

const primeiraLinhaDaFaixa = (faixa) => (faixa?.trechos?.length ? faixa.trechos[0].linha : faixa?.linha ?? null);
const ultimaLinhaDaFaixa = (faixa) => (faixa?.trechos?.length ? faixa.trechos[faixa.trechos.length - 1].linha : faixa?.linha ?? null);

// A linha do texto antes da qual o código entra, pelo ponto (x, y) da tela; null fora do editor.
function destinoDoCodigo(x, y) {
  const raiz = $("pareada");
  const caixa = raiz.getBoundingClientRect();
  const alvo = document.elementFromPoint(Math.min(Math.max(x, caixa.left + 2), caixa.right - 2), Math.min(Math.max(y, caixa.top + 2), caixa.bottom - 2));
  if (!alvo || !raiz.contains(alvo)) return null;
  const etiqueta = alvo.closest(".etiqueta");
  if (etiqueta) return pareado.faixas[Number(etiqueta.dataset.alvo)]?.linha ?? null;
  const elemento = alvo.closest(".faixa");
  if (!elemento || elemento.dataset.i == null) return null;
  const indice = Number(elemento.dataset.i);
  const faixa = pareado.faixas[indice];
  // Cabeçalho e quebra automática: o código vai para o começo da página.
  if (primeiraLinhaDaFaixa(faixa) == null) {
    const proxima = vizinhaVisivel(indice, 1);
    return proxima == null ? pareado.inicios.length : primeiraLinhaDaFaixa(pareado.faixas[proxima]);
  }
  const caixaDaFaixa = elemento.getBoundingClientRect();
  const cima = y < caixaDaFaixa.top + caixaDaFaixa.height / 2;
  return cima ? primeiraLinhaDaFaixa(faixa) : ultimaLinhaDaFaixa(faixa) + 1;
}

// A linha amarela fica no topo da primeira faixa que mostra a linha `destino` (ou o que vem
// depois dela).
function marcarDestino(destino) {
  const janela = janelaPareada();
  let indice = pareado.faixas.findIndex((faixa) => (faixa.linha ?? -1) >= destino || faixa.trechos?.some((trecho) => trecho.linha >= destino));
  if (indice < 0) indice = pareado.faixas.length;
  if (!arrastoCodigo.marca) {
    arrastoCodigo.marca = document.createElement("div");
    arrastoCodigo.marca.className = "destino-codigo";
  }
  if (!arrastoCodigo.marca.isConnected) $("pareada").append(arrastoCodigo.marca);
  arrastoCodigo.marca.style.top = `${janela.topo(indice)}px`;
}

function soltarCodigo() {
  const { linha, destino } = arrastoCodigo;
  const area = $("texto");
  const troca = destino == null ? null : moverLinha(area.value, linha, destino);
  if (!troca) return;
  estado.trocaDoPrograma = true;
  try {
    trocarNoTexto(troca);
  } finally {
    estado.trocaDoPrograma = false;
  }
  // O cursor vai para a linha logo depois do código, onde ele caiu: a tela segue o cursor, e
  // deixá-lo onde estava (no começo do livro, por exemplo) levava a tela para longe.
  const n = Math.abs(troca.desloca);
  const depois = troca.desloca > 0 ? troca.de + n : troca.ate + 1;
  if (depois <= area.value.length) cursorForaDoCodigo(depois, 1);
  else cursorForaDoCodigo(Math.max(0, troca.ate - n), -1);
  atualizarStatus();
  posicionarCursorPareado(true);
}

window.addEventListener("mousemove", (evento) => {
  if (arrastoCodigo.linha == null) return;
  if (!(evento.buttons & 1)) {
    arrastoCodigo.linha = null;
    return;
  }
  const raiz = $("pareada");
  if (!arrastoCodigo.ativo) {
    if (Math.hypot(evento.clientX - arrastoCodigo.x, evento.clientY - arrastoCodigo.y) < 5) return;
    arrastoCodigo.ativo = true;
    raiz.classList.add("arrastando-codigo");
  }
  // Perto da borda de cima ou de baixo, a tela rola.
  const caixa = raiz.getBoundingClientRect();
  if (evento.clientY < caixa.top + 24) raiz.scrollTop -= 20;
  else if (evento.clientY > caixa.bottom - 24) raiz.scrollTop += 20;
  janelaPareada().desenhar();
  arrastoCodigo.destino = destinoDoCodigo(evento.clientX, evento.clientY);
  if (arrastoCodigo.destino == null) arrastoCodigo.marca?.remove();
  else marcarDestino(arrastoCodigo.destino);
});
window.addEventListener("mouseup", () => {
  if (arrastoCodigo.linha == null) return;
  const ativo = arrastoCodigo.ativo;
  $("pareada").classList.remove("arrastando-codigo");
  arrastoCodigo.marca?.remove();
  if (ativo) soltarCodigo();
  arrastoCodigo.linha = null;
  arrastoCodigo.ativo = false;
});

$("pareada").addEventListener("mousedown", (evento) => {
  if (evento.button !== 0) return;
  const codigo = codigoNoClique(evento.target);
  if (codigo != null) {
    // Um clique não faz nada (o cursor não entra no código); o segundo abre a linha dele.
    // Segurar e arrastar leva o código para outro lugar.
    evento.preventDefault();
    if (evento.detail >= 2) abrirCodigo(codigo);
    else {
      $("texto").focus({ preventScroll: true });
      Object.assign(arrastoCodigo, { linha: codigo, x: evento.clientX, y: evento.clientY, ativo: false, destino: null });
    }
    return;
  }
  const indice = indiceDoClique(evento);
  evento.preventDefault();
  $("texto").focus({ preventScroll: true });
  if (indice == null) return;
  pareado.colunaAlvo = null;
  if (evento.detail === 2) {
    const palavra = palavraEm($("texto").value, indiceDoClique(evento, true) ?? indice);
    $("texto").setSelectionRange(palavra.de, palavra.ate, "forward");
    atualizarStatus();
    posicionarCursorPareado(false);
    return;
  }
  irParaIndice(indice, evento.shiftKey);
  const area = $("texto");
  arrasto.ativo = true;
  arrasto.ancora = area.selectionDirection === "backward" ? area.selectionEnd : area.selectionStart;
  atualizarStatus();
  posicionarCursorPareado(false);
});
window.addEventListener("mousemove", (evento) => {
  if (!arrasto.ativo) return;
  if (!(evento.buttons & 1)) {
    arrasto.ativo = false;
    return;
  }
  arrasto.ultimo = { x: evento.clientX, y: evento.clientY };
  if (!arrasto.rolagem) seguirArrasto();
});
window.addEventListener("mouseup", () => {
  arrasto.ativo = false;
  if (arrasto.rolagem) window.cancelAnimationFrame(arrasto.rolagem);
  arrasto.rolagem = 0;
});
// Configurar > Codificação: o menu marca a escolhida; o select escondido guarda o valor.
function marcarCodificacao() {
  const antigo = $("codigo").value === "antigo";
  document.querySelector("[data-acao=codigo-antigo]").setAttribute("aria-checked", String(antigo));
  document.querySelector("[data-acao=codigo-unificado]").setAttribute("aria-checked", String(!antigo));
}
marcarCodificacao();
$("codigo").addEventListener("change", () => {
  marcarCodificacao();
  desenhar();
  persistir();
});
for (const id of ["matematica", "maiuscula", "maiuscula-palavra", "numero"]) {
  $(id).addEventListener("change", () => {
    desenhar();
    persistir();
  });
}

document.addEventListener("click", (evento) => {
  const botao = evento.target.closest(".menu-item > button");
  if (!botao) {
    if (!evento.target.closest(".menu")) fecharMenus();
    return;
  }
  const item = botao.parentElement;
  const aberto = botao.getAttribute("aria-expanded") === "true";
  const pai = item.parentElement;
  for (const irmao of pai.querySelectorAll(":scope > .menu-item")) {
    irmao.querySelector(":scope > button")?.setAttribute("aria-expanded", "false");
    const sub = irmao.querySelector(":scope > .submenu");
    if (sub) sub.hidden = true;
  }
  if (!aberto) {
    botao.setAttribute("aria-expanded", "true");
    item.querySelector(":scope > .submenu").hidden = false;
  }
});

document.addEventListener("click", (evento) => {
  const botao = evento.target.closest("[data-acao]");
  if (!botao || botao.closest(".menu-item > button")) return;
  acao(botao.dataset.acao);
});

// Vários arquivos de uma vez: as partes do livro, cada uma numa aba (abrirArquivos).
$("arquivo").addEventListener("change", () => {
  const arquivos = [...$("arquivo").files];
  $("arquivo").value = "";
  if (arquivos.length) abrirArquivos(arquivos);
});

document.addEventListener("keydown", (evento) => {
  if (evento.ctrlKey && evento.key.toLowerCase() === "f") {
    evento.preventDefault();
    acao("localizar");
  } else if (evento.ctrlKey && evento.key.toLowerCase() === "a") {
    evento.preventDefault();
    acao("selecionar");
  } else if (evento.ctrlKey && evento.key.toLowerCase() === "s") {
    evento.preventDefault();
    salvar();
  } else if (evento.key === "Escape") {
    fecharMenus();
  }
});

// ── Configurar e o formato do arquivo ──────────────────────────────────────────────────────
// Ao abrir, os campos de formato mostram o que o arquivo declara. Ao fechar, o que a pessoa
// mudou num campo declarado é reescrito no comentário do arquivo (com Ctrl+Z), e o campo volta
// ao padrão do programa, que vale para os arquivos sem declaração. Mudar o tamanho de um arquivo
// que não declara nada grava a declaração na primeira linha.
const formatoAberto = { padroes: null, arquivo: null };

function camposDoFormato() {
  return {
    colunas: Number($("colunas-padrao").value) || 34,
    linhas: Number($("linhas-padrao").value) || 28,
    interponto: $("interponto").checked,
    silabas: $("silabas-padrao").checked,
  };
}

function abrirConfiguracao() {
  const arquivo = formatoDoTexto();
  formatoAberto.padroes = camposDoFormato();
  formatoAberto.arquivo = arquivo;
  if (arquivo.colunas) {
    $("colunas-padrao").value = arquivo.colunas;
    $("linhas-padrao").value = arquivo.linhas;
  }
  if (arquivo.interponto != null) $("interponto").checked = arquivo.interponto;
  if (arquivo.silabas != null) $("silabas-padrao").checked = arquivo.silabas;
  const declarados = [
    arquivo.colunas ? `${arquivo.linhas} linhas × ${arquivo.colunas} caracteres` : null,
    arquivo.interponto != null ? (arquivo.interponto ? "com interponto" : "sem interponto") : null,
    arquivo.silabas != null ? (arquivo.silabas ? "com separação de sílabas" : "sem separação de sílabas") : null,
  ].filter(Boolean);
  $("formato-arquivo").hidden = !declarados.length;
  $("formato-arquivo").textContent = declarados.length
    ? `Este arquivo declara: ${declarados.join(", ")}. O que você mudar aqui é gravado no começo do arquivo.`
    : "";
  $("config").showModal();
}

function fecharConfiguracao() {
  const { padroes, arquivo } = formatoAberto;
  if (!padroes || !arquivo) return;
  formatoAberto.padroes = null;
  const escolha = camposDoFormato();
  const trocas = [];
  const linhas = $("texto").value.split("\n");
  const trocar = (campo, valor) => {
    const numero = arquivo.onde[campo];
    const nova = reescreverFormato(linhas[numero], campo, valor);
    if (nova !== linhas[numero]) trocas.push({ numero, nova });
  };
  if (arquivo.colunas && (escolha.colunas !== arquivo.colunas || escolha.linhas !== arquivo.linhas)) trocar("tamanho", escolha);
  if (arquivo.interponto != null && escolha.interponto !== arquivo.interponto) trocar("interponto", escolha.interponto);
  if (arquivo.silabas != null && escolha.silabas !== arquivo.silabas) trocar("silabas", escolha.silabas);
  // Os campos declarados voltam ao padrão do programa: no arquivo, quem manda é a declaração.
  if (arquivo.colunas) {
    $("colunas-padrao").value = padroes.colunas;
    $("linhas-padrao").value = padroes.linhas;
  }
  if (arquivo.interponto != null) $("interponto").checked = padroes.interponto;
  if (arquivo.silabas != null) $("silabas-padrao").checked = padroes.silabas;
  // De baixo para cima, para as posições de cima continuarem valendo.
  for (const { numero, nova } of trocas.sort((a, b) => b.numero - a.numero)) {
    let inicio = 0;
    for (let i = 0; i < numero; i += 1) inicio += linhas[i].length + 1;
    substituir(inicio, inicio + linhas[numero].length, nova);
  }
  const mudouTamanho = escolha.colunas !== padroes.colunas || escolha.linhas !== padroes.linhas;
  if (!arquivo.colunas && mudouTamanho && $("texto").value.trim()) {
    substituir(0, 0, `<*** ${escolha.linhas} linhas x ${escolha.colunas} caracteres>\n`);
  }
}

$("config").addEventListener("close", () => {
  fecharConfiguracao();
  desenhar();
  persistir();
});
$("config-fechar").addEventListener("click", () => $("config").close());
$("aviso-fechar").addEventListener("click", () => $("aviso").close());
$("tinta-fechar").addEventListener("click", () => $("tinta-dialogo").close());

// ── Revisão do livro (revisor.js) ──────────────────────────────────────────────────────────
// Janela não modal: a lista fica aberta ao lado do texto, e clicar num item leva o cursor até
// o trecho. Depois de corrigir, "Revisar de novo" refaz a lista.
const revisao = { resultado: null };

function abrirRevisao() {
  revisao.resultado = revisarAtual();
  const regras = Object.keys(revisao.resultado.resumo.porRegra).sort();
  const seletor = $("revisao-regra");
  const escolhida = seletor.value;
  seletor.replaceChildren(new Option("Todas as regras", ""));
  for (const id of regras) {
    seletor.append(new Option(`${REGRAS[id].titulo} (${revisao.resultado.resumo.porRegra[id]})`, id));
  }
  if (regras.includes(escolhida)) seletor.value = escolhida;
  mostrarRevisao();
  if (!$("revisao").open) $("revisao").show();
}

function mostrarRevisao() {
  const { ocorrencias, ignoradas, resumo } = revisao.resultado;
  const filtro = document.querySelector('input[name="revisao-filtro"]:checked')?.value || "todos";
  const regra = $("revisao-regra").value;
  const verIgnorados = filtro === "ignorados";
  const fonte = verIgnorados ? ignoradas : ocorrencias;
  const visiveis = fonte
    .map((item, indice) => ({ item, indice }))
    .filter(({ item }) => (verIgnorados || filtro === "todos" || item.gravidade === filtro) && (!regra || item.regra === regra));
  $("revisao-ignorados-rotulo").textContent = `Ignorados (${ignoradas.length})`;
  const deixados = ignoradas.length ? ` ${ignoradas.length} ignorado(s).` : "";
  $("revisao-resumo").textContent = verIgnorados
    ? (ignoradas.length ? "Apontamentos ignorados neste arquivo. Use \"Voltar a apontar\" para que voltem à revisão." : "Nenhum apontamento ignorado neste arquivo.")
    : ocorrencias.length
      ? `${resumo.erros} erro(s) e ${resumo.avisos} aviso(s).${deixados} Nem todo aviso é erro: confira o trecho antes de mudar.`
      : `Nada a apontar.${deixados}`;
  const lista = $("revisao-lista");
  lista.replaceChildren();
  const limite = 500;
  for (const { item, indice } of visiveis.slice(0, limite)) {
    const li = document.createElement("li");
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = `item-revisao ${item.gravidade}`;
    botao.dataset.indice = String(indice);
    if (verIgnorados) botao.dataset.ignorado = "1";
    botao.title = REGRAS[item.regra].explicacao;
    const onde = document.createElement("span");
    onde.className = "revisao-onde";
    onde.textContent = `${item.gravidade === "erro" ? "Erro" : "Aviso"} · ${item.pagina ? `pág. ${item.pagina} · ` : ""}linha ${item.linha + 1}`;
    const titulo = document.createElement("strong");
    titulo.textContent = item.titulo;
    botao.append(onde, titulo);
    // Na ortografia as sugestões viram botões logo abaixo; o texto só diz quando não há nenhuma.
    const sugestao = item.palavra && item.sugestoes?.length ? null : item.sugestao;
    const detalhe = [item.detalhe, sugestao].filter(Boolean).join(" ");
    if (detalhe) {
      const texto = document.createElement("span");
      texto.className = "revisao-detalhe";
      texto.textContent = detalhe;
      botao.append(texto);
    }
    if (item.trecho) {
      const trecho = document.createElement("code");
      trecho.textContent = item.trecho;
      botao.append(trecho);
    }
    const alternar = document.createElement("button");
    alternar.type = "button";
    alternar.className = "revisao-ignorar";
    alternar.dataset.indice = String(indice);
    alternar.textContent = verIgnorados ? "Voltar a apontar" : "Ignorar";
    alternar.title = verIgnorados
      ? "Este apontamento volta a aparecer na revisão e na contagem de erros."
      : "Tira este apontamento da revisão e da contagem de erros deste arquivo. Dá para desfazer em Ignorados.";
    li.append(botao, alternar);
    if (item.palavra && !verIgnorados) {
      // Palavra fora do dicionário: trocar por uma sugestão, ignorar neste livro ou pôr no dicionário.
      const acoes = document.createElement("div");
      acoes.className = "revisao-acoes";
      for (const sugestao of item.sugestoes || []) {
        const trocar = document.createElement("button");
        trocar.type = "button";
        trocar.dataset.trocar = sugestao;
        trocar.dataset.indice = String(indice);
        trocar.textContent = sugestao;
        trocar.title = `Trocar "${item.palavra}" por "${sugestao}"`;
        acoes.append(trocar);
      }
      for (const [acao, rotulo, dica] of [
        ["ignorar", "Ignorar neste livro", "Grava a palavra numa linha de anotação do livro (<*** ortografia: ... ***>), que não vai para o braille."],
        ["dicionario", "Pôr no meu dicionário", "Guarda a palavra neste navegador; vale para todos os livros."],
      ]) {
        const outro = document.createElement("button");
        outro.type = "button";
        outro.className = "secundario";
        outro.dataset[acao] = item.palavra;
        outro.textContent = rotulo;
        outro.title = dica;
        acoes.append(outro);
      }
      li.append(acoes);
    }
    lista.append(li);
  }
  if (visiveis.length > limite) {
    const li = document.createElement("li");
    li.className = "revisao-mais";
    li.textContent = `Mais ${visiveis.length - limite} ocorrência(s). Use o filtro por regra para ver as outras.`;
    lista.append(li);
  }
}

// Troca a palavra apontada pela sugestão, se o texto ainda está como na revisão.
function trocarPalavra(item, sugestao) {
  const linhas = linhasDoTexto();
  if (linhas[item.linha]?.slice(item.de, item.ate) !== item.palavra) {
    avisar("Ortografia", `Não troquei: "${item.palavra}" não está mais nesse lugar ou está partida entre linhas. Corrija no texto e revise de novo.`);
    return;
  }
  let inicio = 0;
  for (let indice = 0; indice < item.linha; indice += 1) inicio += linhas[indice].length + 1;
  substituir(inicio + item.de, inicio + item.ate, sugestao);
  abrirRevisao();
}

$("revisao-lista").addEventListener("click", (evento) => {
  const alternar = evento.target.closest(".revisao-ignorar");
  if (alternar) {
    const verIgnorados = document.querySelector('input[name="revisao-filtro"]:checked')?.value === "ignorados";
    const item = (verIgnorados ? revisao.resultado?.ignoradas : revisao.resultado?.ocorrencias)?.[Number(alternar.dataset.indice)];
    if (!item) return;
    const rolagem = $("revisao-lista").scrollTop;
    marcarIgnorado(item, !verIgnorados);
    abrirRevisao();
    $("revisao-lista").scrollTop = rolagem;
    contarErros();
    return;
  }
  const acao = evento.target.closest(".revisao-acoes button");
  if (acao) {
    if (acao.dataset.trocar != null) {
      const item = revisao.resultado?.ocorrencias[Number(acao.dataset.indice)];
      if (item) trocarPalavra(item, acao.dataset.trocar);
    } else if (acao.dataset.ignorar) {
      trocarTextoComDesfazer(ignorarNoLivro(linhasDoTexto(), acao.dataset.ignorar).join("\n"));
      abrirRevisao();
    } else if (acao.dataset.dicionario) {
      ortografia.pessoal.add(acao.dataset.dicionario.toLocaleLowerCase("pt-BR"));
      gravarOrtografia();
      abrirRevisao();
      agendarContagemDeErros();
    }
    return;
  }
  const botao = evento.target.closest(".item-revisao");
  if (!botao) return;
  const item = (botao.dataset.ignorado ? revisao.resultado?.ignoradas : revisao.resultado?.ocorrencias)?.[Number(botao.dataset.indice)];
  if (!item) return;
  for (const outro of document.querySelectorAll(".item-revisao.atual")) outro.classList.remove("atual");
  botao.classList.add("atual");
  irPara(item.linha, item.de);
  if (item.ate > item.de) {
    const area = $("texto");
    area.setSelectionRange(area.selectionStart, area.selectionStart + (item.ate - item.de));
    atualizarStatus();
    aposMovimentoPareado();
  }
});
for (const radio of document.querySelectorAll('input[name="revisao-filtro"]')) radio.addEventListener("change", mostrarRevisao);
$("revisao-regra").addEventListener("change", mostrarRevisao);
$("revisao-atualizar").addEventListener("click", abrirRevisao);
$("revisao-salvar").addEventListener("click", () => {
  if (!revisao.resultado) return;
  const base = estado.nome.replace(/\.txt$/i, "");
  baixar(`${base} - revisão.txt`, relatorioRevisao(revisao.resultado, estado.nome), "text/plain;charset=utf-8");
});
$("revisao-fechar").addEventListener("click", () => $("revisao").close());
$("tinta-salvar-relatorio").addEventListener("click", () => {
  baixar(`${$("tinta-dialogo").dataset.base} - relatório da tinta.txt`, $("tinta-relatorio").textContent, "text/plain;charset=utf-8");
});
$("remover-quebras-cancela").addEventListener("click", () => $("remover-quebras-dialogo").close());
$("remover-quebras-ok").addEventListener("click", () => {
  $("remover-quebras-dialogo").close();
  trocarTextoComDesfazer(removerQuebras(linhasDoTexto()).linhas.join("\n"));
});
$("localizar-fechar").addEventListener("click", () => $("localizar").close());
$("substituir-fechar").addEventListener("click", () => $("substituir-dialogo").close());
$("quadro-cancela").addEventListener("click", () => $("quadro").close());
$("quadro-ok").addEventListener("click", () => {
  const tipo = document.querySelector("input[name=quadro]:checked")?.value || "padrao";
  $("quadro").close();
  aplicarQuadrinho(tipo);
});
$("tabela-fechar").addEventListener("click", () => $("tabela").close());
$("busca-proxima").addEventListener("click", () => {
  const onde = procurar($("busca").value, $("texto").selectionEnd, $("busca-caixa").checked);
  if (!onde) {
    avisar("Localizar", "Busca terminada");
    return;
  }
  $("texto").focus();
  $("texto").setSelectionRange(onde.inicio, onde.fim);
});
$("troca-uma").addEventListener("click", () => {
  const onde = procurar($("troca-de").value, $("texto").selectionStart, $("troca-caixa").checked);
  if (!onde) {
    avisar("Substituir", "Busca terminada");
    return;
  }
  substituir(onde.inicio, onde.fim, $("troca-para").value);
});
$("troca-todas").addEventListener("click", () => {
  const de = $("troca-de").value;
  if (!de) return;
  const para = $("troca-para").value;
  substituirTextoTodo($("texto").value.replace(padraoDeBusca(de, $("troca-caixa").checked), () => para));
});
$("arquivo-config").addEventListener("change", () => {
  const arquivo = $("arquivo-config").files[0];
  if (!arquivo) return;
  arquivo.text().then((texto) => {
    const dados = JSON.parse(texto);
    persistir();
    localStorage.setItem(CHAVE, JSON.stringify({ ...JSON.parse(localStorage.getItem(CHAVE) || "{}"), ...dados, texto: $("texto").value }));
    restaurar();
    desenhar();
  }).catch(() => avisar("Configuração", "Não consegui ler este arquivo."));
});
$("simbolos-fechar").addEventListener("click", () => $("simbolos").close());
$("inserir-simbolo").addEventListener("click", inserirSimbolo);
$("busca-simbolo").addEventListener("input", preencherSimbolos);
$("lista-simbolos").addEventListener("dblclick", inserirSimbolo);

// ---------- Verificador ortográfico: o dicionário da pessoa ----------
function abrirMeuDicionario() {
  $("ortografia-ligada").checked = ortografia.ligada;
  $("ortografia-pessoal").value = [...ortografia.pessoal].sort((a, b) => a.localeCompare(b, "pt-BR")).join("\n");
  $("ortografia-dialogo").showModal();
}

// A ortografia entra na revisão do livro: o dicionário se abre de dentro dela.
$("revisao-dicionario").addEventListener("click", abrirMeuDicionario);
$("ortografia-gravar").addEventListener("click", () => {
  ortografia.ligada = $("ortografia-ligada").checked;
  ortografia.pessoal = new Set(palavrasDaLista($("ortografia-pessoal").value));
  gravarOrtografia();
  $("ortografia-dialogo").close();
  agendarContagemDeErros();
  if ($("revisao").open) abrirRevisao();
});
$("ortografia-cancelar").addEventListener("click", () => $("ortografia-dialogo").close());
$("ortografia-exportar").addEventListener("click", () => {
  const palavras = palavrasDaLista($("ortografia-pessoal").value);
  baixar("meu dicionário.txt", `${palavras.join("\r\n")}\r\n`, "text/plain;charset=utf-8");
});
$("ortografia-importar").addEventListener("click", () => $("ortografia-arquivo").click());
$("ortografia-arquivo").addEventListener("change", async () => {
  const arquivo = $("ortografia-arquivo").files[0];
  $("ortografia-arquivo").value = "";
  if (!arquivo) return;
  const novas = palavrasDaLista(await arquivo.text());
  const juntas = new Set([...palavrasDaLista($("ortografia-pessoal").value), ...novas]);
  $("ortografia-pessoal").value = [...juntas].sort((a, b) => a.localeCompare(b, "pt-BR")).join("\n");
});
