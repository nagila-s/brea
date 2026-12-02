// Monta o Braúna num arquivo só (dist/Braúna.html), para abrir com dois cliques, sem internet
// e sem servidor. O navegador não carrega módulos (import/export) de uma página aberta do disco;
// aqui cada módulo vira uma função dentro do mesmo <script>, e o estilo e o ícone entram na
// página. O código de trabalho não muda.
//
//   node montar.mjs

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pasta = dirname(fileURLToPath(import.meta.url));
const ler = (nome) => readFileSync(join(pasta, nome), "utf8");

// import { a, b as c } from "./x.js?edicao=3";  →  const { a, b: c } = __modulo("x.js");
const IMPORT = /^import\s*\{([\s\S]*?)\}\s*from\s*"\.\/([\w-]+\.js)(?:\?[^"]*)?";?[ \t]*$/gm;
const IMPORT_QUALQUER = /^\s*import\b/m;

function converter(nome, fonte, fila) {
  const exportados = [];
  let codigo = fonte.replace(IMPORT, (_, nomes, arquivo) => {
    fila.push(arquivo);
    const campos = nomes.split(",").map((parte) => parte.trim()).filter(Boolean)
      .map((parte) => parte.replace(/^(\w+)\s+as\s+(\w+)$/, "$1: $2"));
    return `const { ${campos.join(", ")} } = __modulo(${JSON.stringify(arquivo)});`;
  });
  if (IMPORT_QUALQUER.test(codigo)) throw new Error(`${nome}: import que o montador não entende`);
  // export { a, b as c };
  codigo = codigo.replace(/^export\s*\{([\s\S]*?)\};?[ \t]*$/gm, (_, nomes) => {
    for (const parte of nomes.split(",").map((item) => item.trim()).filter(Boolean)) {
      const [interno, externo = interno] = parte.split(/\s+as\s+/);
      exportados.push([externo, interno]);
    }
    return "";
  });
  // export function f / export async function f / export const X / export let / export class
  codigo = codigo.replace(/^export\s+((?:async\s+)?function\*?|const|let|var|class)\s+([\w$]+)/gm, (_, tipo, nomeDele) => {
    exportados.push([nomeDele, nomeDele]);
    return `${tipo} ${nomeDele}`;
  });
  if (/^\s*export\b/m.test(codigo)) throw new Error(`${nome}: export que o montador não entende`);
  // Getters: o valor é lido na hora do uso, como num módulo de verdade.
  const saida = exportados.map(([externo, interno]) => `get ${externo}() { return ${interno}; }`).join(", ");
  return `__modulos[${JSON.stringify(nome)}] = function () {\n"use strict";\n${codigo}\nreturn { ${saida} };\n};\n`;
}

// Os módulos alcançáveis a partir do app.js, cada um uma vez.
const fila = ["app.js"];
const feitos = new Map();
while (fila.length) {
  const nome = fila.shift();
  if (feitos.has(nome)) continue;
  feitos.set(nome, converter(nome, ler(nome), fila));
}

const versao = (ler("index.html").match(/app\.js\?edicao=(\d+)/) || [])[1] || "?";
const data = new Date().toISOString().slice(0, 10);
const programa = [
  `// Braúna, montado em ${data} (app edição ${versao}).`,
  "(function () {",
  "const __modulos = {};",
  "const __prontos = {};",
  "function __modulo(nome) {",
  "  if (!(nome in __prontos)) __prontos[nome] = __modulos[nome]();",
  "  return __prontos[nome];",
  "}",
  ...feitos.values(),
  '__modulo("app.js");',
  "})();",
].join("\n");

// A página: estilo e ícone dentro dela, e o programa no lugar do <script type="module">.
const svg = ler("marca.svg");
const icone = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
let pagina = ler("index.html");
const trocar = (padrao, novo, descricao) => {
  if (!padrao.test(pagina)) throw new Error(`index.html: não achei ${descricao}`);
  pagina = pagina.replace(padrao, novo);
};
trocar(/<link[^>]*href="estilo\.css[^"]*"[^>]*>/, () => `<style>\n${ler("estilo.css")}\n</style>`, "o estilo");
trocar(/<script type="module" src="app\.js[^"]*"><\/script>/, () => `<script>\n${programa.replace(/<\/(script)/gi, "<\\/$1")}\n</script>`, "o script");
pagina = pagina.replace(/(href|src)="marca\.svg"/g, `$1="${icone}"`);
if (/(?:href|src)="(?!data:|#|https?:)[^"]+"/.test(pagina)) throw new Error("index.html: ainda aponta para outro arquivo");

mkdirSync(join(pasta, "dist"), { recursive: true });
const destino = join(pasta, "dist", "Braúna.html");
writeFileSync(destino, pagina);
console.log(`${destino}: ${feitos.size} módulos, ${Math.round(Buffer.byteLength(pagina) / 1024)} KB (edição ${versao}, ${data})`);
