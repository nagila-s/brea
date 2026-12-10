import { ajustarInicio, conferirPartes, inicioDepois, numerarPartes, numeroDaParte, ordenarPartes, tituloDaParte, ultimaPagina } from "./partes.js";

function igual(nome, obtido, esperado) {
  const a = JSON.stringify(obtido);
  const b = JSON.stringify(esperado);
  if (a !== b) throw new Error(`${nome}: esperado ${b}, veio ${a}`);
}

igual("número no nome", numeroDaParte("ACMat7 - Parte 3.txt"), 3);
igual("número com _", numeroDaParte("Ciências 7_parte 06.txt"), 6);
igual("sem número", numeroDaParte("Livro.txt"), null);
igual(
  "ordem",
  ordenarPartes([{ nome: "L - Parte 10.txt" }, { nome: "Outro.txt" }, { nome: "L - Parte 2.txt" }, { nome: "L - parte 1.txt" }]).map((item) => item.nome),
  ["L - parte 1.txt", "L - Parte 2.txt", "L - Parte 10.txt", "Outro.txt"],
);

igual("última numerada", ultimaPagina([{ numero: 1, romano: true }, { numero: 7 }, { numero: 8 }]), 8);
igual("só romanas", ultimaPagina([{ numero: 1, romano: true }]), null);
igual("depois de par", inicioDepois(64), 65);
igual("depois de ímpar", inicioDepois(65), 67);
igual("sem interponto, depois de ímpar", inicioDepois(65, false), 66);

igual("ajusta", ajustarInicio("<t*1>\nrosto\n<t+33>\nTexto.", 35), { texto: "<t*1>\nrosto\n<t+35>\nTexto.", linha: 2, de: 33, para: 35 });
igual("já certo", ajustarInicio("<t+35>\nTexto.", 35), null);
igual("sem <t+N>", ajustarInicio("Texto.", 35), null);

// Paginação de mentira: cada parte diz quantas páginas tem e onde começa.
const paginar = (texto) => {
  const inicio = Number(texto.match(/<t\+(\d+)>/)?.[1] ?? 1);
  const paginas = Number(texto.match(/paginas (\d+)/)[1]);
  return Array.from({ length: paginas }, (_, indice) => ({ numero: inicio + indice }));
};
const textos = ["<t+1>\npaginas 30", "<t+31>\npaginas 11", "<t+41>\npaginas 5"];
const conta = numerarPartes(textos, paginar);
// Parte 1: 1–30 → Parte 2 em 31 (certo), vai até 41 → Parte 3 em 43, não 41.
igual("trocas", conta.trocas, [{ indice: 2, linha: 0, de: 41, para: 43 }]);
igual("texto trocado", conta.textos[2], "<t+43>\npaginas 5");
igual("mesmo texto", conta.textos[1] === textos[1], true);
igual("últimas", conta.ultimas, [30, 41, null]);
// Sem interponto, a parte 3 começa logo em 42 (par).
igual("sem interponto", numerarPartes(textos, paginar, [], [], [true, false, false]).trocas, [{ indice: 2, linha: 0, de: 41, para: 42 }]);

// A parte 1 cresceu: a 2 desloca e a 3 anda junto, sem paginar a 2 de novo.
let paginadas = 0;
const contando = (texto) => {
  paginadas += 1;
  return paginar(texto);
};
const depois = numerarPartes(["<t+1>\npaginas 33", conta.textos[1], conta.textos[2]], contando, [null, 41, 47]);
igual("cascata", depois.trocas.map((troca) => [troca.indice, troca.de, troca.para]), [[1, 31, 35], [2, 43, 47]]);
igual("paginou só a que mudou", paginadas, 1);

igual("título", tituloDaParte(["<t*1>", "<t ara mat 7º ano>", "<t+3>"]), { linha: 1, texto: "ara mat 7º ano" });
igual("sem título", tituloDaParte(["<t+3>", "<T->"]), null);
igual(
  "conferir",
  conferirPartes([
    { nome: "L - Parte 1.txt", texto: "<t ara mat 7º ano>\n<t+1>" },
    { nome: "L - Parte 2.txt", texto: "<t ara  mat 7º ano>\n<t+31>" },
    { nome: "L - Parte 4.txt", texto: "<t ara mat 6º ano>\n<t+61>" },
  ]),
  [
    { tipo: "faltam", partes: [3] },
    { tipo: "titulo", indice: 2, linha: 0, texto: "ara mat 6º ano", esperado: "ara mat 7º ano" },
  ],
);

// Parte 3 não aberta: a 4 não é contada a partir da 2.
igual("buraco", numerarPartes(["<t+1>\npaginas 30", "<t+31>\npaginas 11", "<t+99>\npaginas 5"], paginar, [], [1, 2, 4]).trocas, []);

console.log("partes: ok");
