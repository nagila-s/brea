// Gera dicionario_dados.js, o dicionário do verificador ortográfico embutido no Braúna:
//
//   VERO, o Hunspell pt-BR do LibreOffice (../levantamento-ortografia/vero-oficial/pt_BR.aff e .dic)
//   + nomes próprios e siglas do Braille Fácil (../brfacil/diciona.nom)
//   + lista da equipe (dicionario_equipe.txt)
//   − pedaços de palavra que o VERO aceita (dicionario_fora.txt)
//
//   node gerar_dicionario.mjs
//
// Do .aff ficam só as regras de prefixo e sufixo, a marca de palavra proibida e a tabela de trocas
// comuns para as sugestões (REP); o resto o verificador não usa.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pasta = dirname(fileURLToPath(import.meta.url));
const VERO = join(pasta, "../levantamento-ortografia/vero-oficial/");
const NOMES = join(pasta, "../brfacil/diciona.nom");

const utf8 = (caminho) => readFileSync(caminho, "utf8").replace(/^\uFEFF/, "").replace(/\r/g, "");
const cp1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ";
const ansi = (caminho) => [...readFileSync(caminho)].map((x) => (x >= 0x80 && x <= 0x9f ? cp1252[x - 0x80] : String.fromCharCode(x))).join("").replace(/\r/g, "");
const lista = (nome) => utf8(join(pasta, nome)).split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

const afixos = utf8(join(VERO, "pt_BR.aff")).split("\n").filter((l) => /^(SFX|PFX|FORBIDDENWORD|REP)\s/.test(l))
  .map((l) => l.replace(/\s+#.*$/, "").replace(/\s+/g, " ").trim());
const palavras = utf8(join(VERO, "pt_BR.dic")).split("\n").slice(1).filter(Boolean);
const nomes = ansi(NOMES).split("\n").slice(1).map((l) => l.trim()).filter(Boolean);
const fora = lista("dicionario_fora.txt");
const equipe = lista("dicionario_equipe.txt");

const texto = [
  "// Dicionário do verificador ortográfico. Gerado por gerar_dicionario.mjs; não editar.",
  "//",
  "// AFIXOS e PALAVRAS: VERO, Verificador Ortográfico do LibreOffice para o português do Brasil",
  "// (Raimundo Moura e colaboradores, 2006-2013), licenciado sob a LGPL versão 3 ou a MPL; fonte:",
  "// https://github.com/LibreOffice/dictionaries/tree/master/pt_BR. Do .aff ficaram só as regras de",
  "// prefixo e sufixo, a marca de palavra proibida e a tabela de trocas para as sugestões (REP).",
  "// NOMES: nomes próprios e siglas do verificador do Braille Fácil (diciona.nom, versão 5.11).",
  "// FORA: dicionario_fora.txt. EQUIPE: dicionario_equipe.txt.",
  `export const AFIXOS = ${JSON.stringify(afixos.join("\n"))};`,
  `export const PALAVRAS = ${JSON.stringify(palavras.join("\n"))};`,
  `export const NOMES = ${JSON.stringify(nomes.join("\n"))};`,
  `export const FORA = ${JSON.stringify(fora.join("\n"))};`,
  `export const EQUIPE = ${JSON.stringify(equipe.join("\n"))};`,
  "",
].join("\n");
writeFileSync(join(pasta, "dicionario_dados.js"), texto);
console.log(`dicionario_dados.js: ${palavras.length} entradas do VERO, ${afixos.length} linhas de afixos, ${nomes.length} nomes, ${fora.length} fora, ${equipe.length} da equipe; ${(texto.length / 1024 / 1024).toFixed(1)} MB`);
