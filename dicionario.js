// Verificador ortográfico: diz se uma palavra está no dicionário e sugere correções.
// Função pura: não toca no DOM.
//
// O dicionário (dicionario_dados.js) é o VERO, o Hunspell pt-BR do LibreOffice, no formato dele:
// cada entrada traz as marcas das regras de sufixo e prefixo que aceita ("brincar/akYMjL"). Em
// vez de gerar as 10 milhões de formas, a conferência faz o caminho de volta: tira da palavra
// um sufixo ou prefixo conhecido e procura a raiz com a marca certa. Mais os nomes do BF, a lista
// da equipe e as palavras de cada pessoa; menos os pedaços de palavra (FORA).
//
// Caixa: entrada em minúscula vale em qualquer caixa ("casa", "Casa", "CASA"); entrada com
// maiúscula ("Brasil", "ONU") vale como está ou toda em maiúscula.

import { AFIXOS, EQUIPE, FORA, NOMES, PALAVRAS } from "./dicionario_dados.js?edicao=1";

const minusc = (texto) => texto.toLocaleLowerCase("pt-BR");
const maiusc = (texto) => texto.toLocaleUpperCase("pt-BR");
const capital = (texto) => maiusc(texto[0]) + minusc(texto.slice(1));
const semAcento = (texto) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").normalize("NFC");

let dic = null;

function carregar() {
  if (dic) return dic;
  // Regras: marca → { tipo, cruzado, itens: [{ tirar, por, cond }] }
  const regras = new Map();
  let proibida = null;
  const trocas = []; // REP: erros comuns ("ss" → "ç") para as sugestões
  for (const linha of AFIXOS.split("\n")) {
    const c = linha.split(" ");
    if (c[0] === "FORBIDDENWORD") { proibida = c[1]; continue; }
    if (c[0] === "REP") { if (c.length >= 3) trocas.push([c[1].replace(/_/g, " "), c[2].replace(/_/g, " ")]); continue; }
    if (c.length === 4 && /^\d+$/.test(c[3])) { regras.set(c[1], { tipo: c[0], cruzado: c[2] === "Y", itens: [] }); continue; }
    const regra = regras.get(c[1]);
    if (!regra || c.length < 5) continue;
    regra.itens.push({
      marca: c[1],
      regra,
      tirar: c[2] === "0" ? "" : c[2],
      por: c[3] === "0" ? "" : c[3].split("/")[0],
      cond: c[4] === "." ? null : new RegExp(regra.tipo === "SFX" ? `${c[4]}$` : `^${c[4]}`, "u"),
    });
  }
  // Índices: o que o sufixo acrescenta (fim da palavra) e o que o prefixo acrescenta (começo).
  const sufixos = new Map();
  const prefixos = new Map();
  let maiorSufixo = 0;
  let maiorPrefixo = 0;
  for (const regra of regras.values()) {
    for (const item of regra.itens) {
      const indice = regra.tipo === "SFX" ? sufixos : prefixos;
      if (!indice.has(item.por)) indice.set(item.por, []);
      indice.get(item.por).push(item);
      if (regra.tipo === "SFX") maiorSufixo = Math.max(maiorSufixo, item.por.length);
      else maiorPrefixo = Math.max(maiorPrefixo, item.por.length);
    }
  }
  // Entradas: palavra → marcas. Entrada proibida fica de fora (com tudo o que deriva dela).
  const minusculas = new Map();
  const comMaiuscula = new Map();
  for (const linha of PALAVRAS.split("\n")) {
    const barra = linha.indexOf("/");
    const palavra = barra < 0 ? linha.trim() : linha.slice(0, barra);
    const marcas = barra < 0 ? "" : linha.slice(barra + 1).trim();
    if (!palavra || (proibida && marcas.includes(proibida))) continue;
    const mapa = palavra === minusc(palavra) ? minusculas : comMaiuscula;
    mapa.set(palavra, (mapa.get(palavra) || "") + marcas);
  }
  dic = {
    sufixos, prefixos, maiorSufixo, maiorPrefixo, minusculas, comMaiuscula, trocas,
    nomes: new Set(NOMES.split("\n").filter(Boolean)),
    fora: new Set(FORA.split("\n").filter(Boolean)),
    equipe: new Set(EQUIPE.split("\n").filter(Boolean).map(minusc)),
    memoria: new Map(),
  };
  return dic;
}

// A forma vem de alguma entrada de "entradas" (só raiz, raiz + sufixo, prefixo + raiz,
// ou prefixo + raiz + sufixo quando as duas regras permitem)?
function gerada(forma, entradas, d) {
  if (entradas.has(forma)) return true;
  if (comSufixo(forma, entradas, d, null)) return true;
  for (let n = 0; n <= Math.min(d.maiorPrefixo, forma.length); n += 1) {
    const itens = d.prefixos.get(forma.slice(0, n));
    if (!itens) continue;
    for (const item of itens) {
      const resto = item.tirar + forma.slice(n);
      const marcas = entradas.get(resto);
      if (marcas != null && marcas.includes(item.marca) && (!item.cond || item.cond.test(resto))) return true;
      // Prefixo sobre palavra com sufixo: as duas regras têm de ser cruzadas.
      if (item.regra.cruzado && comSufixo(resto, entradas, d, item)) return true;
    }
  }
  return false;
}

function comSufixo(forma, entradas, d, prefixo) {
  for (let n = 0; n <= Math.min(d.maiorSufixo, forma.length); n += 1) {
    const itens = d.sufixos.get(forma.slice(forma.length - n));
    if (!itens) continue;
    const base = forma.slice(0, forma.length - n);
    for (const item of itens) {
      const raiz = base + item.tirar;
      const marcas = entradas.get(raiz);
      if (marcas == null || !marcas.includes(item.marca)) continue;
      if (item.cond && !item.cond.test(raiz)) continue;
      if (prefixo) {
        if (!item.regra.cruzado || !marcas.includes(prefixo.marca)) continue;
        if (prefixo.cond && !prefixo.cond.test(raiz)) continue;
      }
      return true;
    }
  }
  return false;
}

// A palavra está no dicionário? opcoes.pessoal: Set das palavras da pessoa (em minúscula).
// opcoes.semCompor: composto com hífen só vale se estiver inteiro no dicionário.
export function conhecida(palavra, opcoes = {}) {
  const d = carregar();
  const baixa = minusc(palavra);
  if (opcoes.pessoal?.has(baixa)) return true;
  const chave = opcoes.semCompor ? `${palavra}\u0001` : palavra;
  if (d.memoria.has(chave)) return d.memoria.get(chave);
  const todaMaiuscula = palavra.length > 1 && palavra === maiusc(palavra) && palavra !== baixa;
  let sim;
  if (d.fora.has(baixa)) sim = false;
  else if (d.equipe.has(baixa)) sim = true;
  else if (gerada(baixa, d.minusculas, d)) sim = true;
  else if (gerada(palavra, d.comMaiuscula, d) || (todaMaiuscula && gerada(capital(palavra), d.comMaiuscula, d))) sim = true;
  else if (d.nomes.has(palavra) || (todaMaiuscula && d.nomes.has(capital(palavra)))) sim = true;
  // Composto com hífen e verbo com pronome ("verde-claro", "lê-se"): vale se cada parte vale.
  else if (palavra.includes("-") && !opcoes.semCompor) {
    const partes = palavra.split("-");
    sim = partes.every((parte) => parte.length > 0) && partes.every((parte) => conhecida(parte, opcoes));
  } else sim = false;
  d.memoria.set(chave, sim);
  return sim;
}

// Sugestões, nesta ordem: só o acento muda (inclusive acento no lugar errado: "cilindríco"); as
// trocas comuns da tabela do VERO ("excessão" → "exceção"); uma letra trocada, a mais, a menos ou
// duas trocadas de lugar; e a palavra partida em duas ("hospedagemde").
const LETRAS = [..."aáàâãbcçdeéêfghiíjklmnoóôõpqrstuúüvwxyz"];
const ACENTOS = { a: "áâãà", e: "éê", i: "í", o: "óôõ", u: "úü", c: "ç" };
export function sugerir(palavra, opcoes = {}, limite = 5) {
  const d = carregar();
  const baixa = minusc(palavra);
  // Acento: a palavra sem nenhum acento, e com um acento em cada vogal possível.
  const crua = semAcento(baixa);
  const acentuadas = new Set([crua]);
  for (let i = 0; i < crua.length; i += 1) {
    for (const letra of ACENTOS[crua[i]] || "") acentuadas.add(crua.slice(0, i) + letra + crua.slice(i + 1));
  }
  // Tabela de trocas do VERO.
  const trocadas = new Set();
  for (const [de, para] of d.trocas) {
    for (let i = baixa.indexOf(de); i >= 0; i = baixa.indexOf(de, i + 1)) trocadas.add(baixa.slice(0, i) + para + baixa.slice(i + de.length));
  }
  const candidatas = new Set();
  for (let i = 0; i <= baixa.length; i += 1) {
    for (const letra of LETRAS) candidatas.add(baixa.slice(0, i) + letra + baixa.slice(i));
    if (i < baixa.length) {
      candidatas.add(baixa.slice(0, i) + baixa.slice(i + 1));
      for (const letra of LETRAS) if (letra !== baixa[i]) candidatas.add(baixa.slice(0, i) + letra + baixa.slice(i + 1));
      if (i + 1 < baixa.length) candidatas.add(baixa.slice(0, i) + baixa[i + 1] + baixa[i] + baixa.slice(i + 2));
    }
  }
  candidatas.delete(baixa);
  // Na sugestão, composto só se estiver inteiro no dicionário ("inter-relacionar", não "para-lizar"),
  // e cada pedaço separado por espaço com 2 letras ou mais ("com certeza", não "na o").
  const inteira = { ...opcoes, semCompor: true };
  const vale = (c) => c !== baixa && (c.includes(" ")
    ? c.split(" ").every((p) => p.length > 1 && conhecida(p, inteira))
    : conhecida(c, inteira));
  const mesmoSemAcento = [...acentuadas, ...candidatas].filter((c) => semAcento(c) === crua && vale(c));
  const daTabela = [...trocadas].filter(vale);
  const outras = [...candidatas].filter((c) => semAcento(c) !== crua && vale(c));
  // Falta de espaço: "hospedagemde" → "hospedagem de".
  const partidas = [];
  for (let i = 2; i <= baixa.length - 1; i += 1) {
    const a = baixa.slice(0, i), b = baixa.slice(i);
    if (b.length > 1 && conhecida(a, inteira) && conhecida(b, inteira)) partidas.push(`${a} ${b}`);
  }
  const ordem = [...mesmoSemAcento, ...daTabela, ...outras, ...partidas.sort((x, y) => Math.abs(x.indexOf(" ") - baixa.length / 2) - Math.abs(y.indexOf(" ") - baixa.length / 2))];
  // Devolve na caixa da palavra: "Particulamente" → "Particularmente".
  const naCaixa = (s) => (palavra === maiusc(palavra) && palavra.length > 1 ? maiusc(s) : palavra[0] !== minusc(palavra[0]) ? maiusc(s[0]) + s.slice(1) : s);
  return [...new Set(ordem)].slice(0, limite).map(naCaixa);
}
