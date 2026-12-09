// O arquivo salvo tem de abrir no Braille Fácil: windows-1252 e CR LF.
import assert from "node:assert/strict";
import { avisoDeFaltantes, codificarParaBrailleFacil } from "./codificacao.js";

// Como o navegador lê windows-1252. O TextDecoder do Node sem ICU completo lê 0x80..0x9F como
// controles, por isso a tabela à mão.
const FAIXA_80 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
const decodificar = (bytes) => [...bytes].map((b) => (b >= 0x80 && b < 0xa0 ? FAIXA_80[b - 0x80] : String.fromCharCode(b))).join("");

// Acentos portugueses: um byte cada, como no acervo.
{
  const { bytes, faltando } = codificarParaBrailleFacil("ação é º ª ü Ç");
  assert.deepEqual([...bytes.slice(0, 4)], [0x61, 0xe7, 0xe3, 0x6f]);
  assert.equal(bytes.length, "ação é º ª ü Ç".length);
  assert.equal(faltando.length, 0);
}

// A faixa 0x80..0x9F: aspas curvas, travessão, reticências, euro.
{
  const { bytes } = codificarParaBrailleFacil("“x” — … € •");
  assert.deepEqual([...bytes], [0x93, 0x78, 0x94, 0x20, 0x97, 0x20, 0x85, 0x20, 0x80, 0x20, 0x95]);
}

// Fim de linha do Windows, também quando o texto já vinha com CR LF ou CR.
{
  const { bytes } = codificarParaBrailleFacil("a\nb\r\nc\rd");
  assert.deepEqual([...bytes], [0x61, 0x0d, 0x0a, 0x62, 0x0d, 0x0a, 0x63, 0x0d, 0x0a, 0x64]);
}

// Ida e volta: todo caractere do windows-1252 volta igual pelo decodificador do navegador.
{
  let todos = "";
  for (let byte = 0x20; byte < 256; byte += 1) if (byte !== 0x7f) todos += decodificar(Uint8Array.of(byte));
  const { bytes, faltando } = codificarParaBrailleFacil(todos);
  assert.equal(faltando.length, 0);
  assert.equal(decodificar(bytes), todos);
}

// Um livro do acervo: abrir e salvar devolve os mesmos bytes.
{
  const original = Uint8Array.from([0x3c, 0x74, 0x20, 0x36, 0xba, 0x20, 0x61, 0x6e, 0x6f, 0x3e, 0x0d, 0x0a, 0x20, 0x20, 0x41, 0xe7, 0xe3, 0x6f, 0x0d, 0x0a]);
  const lido = decodificar(original).replace(/\r\n/g, "\n");
  assert.deepEqual([...codificarParaBrailleFacil(lido).bytes], [...original]);
}

// Texto colado de fora (Word, sites) pode trazer o que não existe no windows-1252: seta,
// "maior ou igual", o sinal de menos tipográfico. Vira "?" e é avisado, com a linha. O Braúna
// em si não grava nada assim: os símbolos dele são códigos do Braille Fácil (o marcador é õo).
{
  const { bytes, faltando } = codificarParaBrailleFacil("ok\nveja → e x ≥ 2\nfim →");
  assert.equal(decodificar(bytes), "ok\r\nveja ? e x ? 2\r\nfim ?");
  assert.deepEqual(faltando, [{ caractere: "→", linha: 2 }, { caractere: "≥", linha: 2 }, { caractere: "→", linha: 3 }]);
  const aviso = avisoDeFaltantes(faltando);
  assert.ok(aviso.includes("“→” (linhas 2, 3)") && aviso.includes("“≥” (linha 2)"), aviso);
  assert.equal(avisoDeFaltantes([]), "");
}

console.log("test_codificacao: ok");
