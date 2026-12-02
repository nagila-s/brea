// Ajuda > Consultar grafias: procura nos resumos das grafias (grafias_dados.js) por tópico.
// A busca não liga para maiúsculas nem acentos; cada palavra digitada tem de aparecer na entrada.
// Na Tabela de Símbolos (e nas tabelas das outras grafias), quando só alguns símbolos batem,
// a entrada mostra só esses.

import { grafias } from "./grafias_dados.js?edicao=1";

function normalizar(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt");
}

function palavrasDa(consulta) {
  return normalizar(consulta).split(/\s+/).filter(Boolean);
}

const textoDoSimbolo = (simbolo) => normalizar([simbolo.id, simbolo.sinal, simbolo.nome, simbolo.pontos, simbolo.bf, simbolo.ascii, simbolo.nota].join(" "));

function textoDoItem(item) {
  return normalizar([
    item.id, item.topico, item.tema, item.resumo, item.texto,
    ...(item.exemplos || []), ...(item.excecoes || []), ...(item.observacoes || []), ...(item.alertas || []),
  ].join(" "));
}

// Resultado: [{ grafia, item, simbolos, pontos }], do mais ao menos parecido. `simbolos` são os
// símbolos a mostrar (todos, ou só os que batem quando o texto da entrada não bate sozinho).
// Sem consulta, todas as entradas da grafia escolhida (ou de todas), na ordem do documento.
function procurarGrafias(consulta, sigla = "", lista = grafias) {
  const palavras = palavrasDa(consulta);
  const escolhidas = lista.filter((grafia) => !sigla || grafia.sigla === sigla);
  const achados = [];
  for (const grafia of escolhidas) {
    for (const item of grafia.itens) {
      const simbolos = item.simbolos || [];
      if (!palavras.length) {
        achados.push({ grafia, item, simbolos, pontos: 0 });
        continue;
      }
      const texto = textoDoItem(item);
      const titulo = normalizar(`${item.tema} ${item.topico}`);
      const textosDosSimbolos = simbolos.map(textoDoSimbolo);
      // Cada palavra tem de estar na entrada ou em algum símbolo dela.
      const cobre = palavras.every((palavra) => texto.includes(palavra) || textosDosSimbolos.some((linha) => linha.includes(palavra)));
      if (!cobre) continue;
      const doTexto = palavras.every((palavra) => texto.includes(palavra));
      const batem = simbolos.filter((_, indice) => palavras.every((palavra) => textosDosSimbolos[indice].includes(palavra)));
      let pontos = 0;
      for (const palavra of palavras) {
        if (titulo.includes(palavra)) pontos += 3;
        else if (texto.includes(palavra)) pontos += 1;
      }
      if (batem.length) pontos += 2;
      achados.push({ grafia, item, simbolos: batem.length && !palavras.every((palavra) => titulo.includes(palavra)) ? batem : simbolos, pontos, soSimbolos: !doTexto });
    }
  }
  if (palavras.length) achados.sort((a, b) => b.pontos - a.pontos);
  return achados;
}

export { grafias, normalizar, procurarGrafias };
