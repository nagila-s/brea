// Arquivo no formato do Braille Fácil: windows-1252 (um byte por caractere) e fim de linha do
// Windows (CR LF), como os .txt do acervo. O Braille Fácil não lê UTF-8: os acentos sairiam
// trocados. Função pura: não toca no DOM.

// 0x80..0x9F do windows-1252. Os cinco bytes sem caractere (81, 8D, 8F, 90, 9D) voltam para o
// controle de mesmo número, como o TextDecoder("windows-1252") os lê.
const FAIXA_80 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
const BYTE = new Map();
for (let byte = 0; byte < 256; byte += 1) {
  const caractere = byte >= 0x80 && byte < 0xa0 ? FAIXA_80[byte - 0x80] : String.fromCharCode(byte);
  BYTE.set(caractere, byte);
}

// Texto → bytes do arquivo. O que não existe no windows-1252 vira "?" e volta em `faltando`,
// com a linha (contada a partir de 1), para quem salva poder avisar.
export function codificarParaBrailleFacil(texto) {
  const linhas = String(texto).replace(/\r\n?/g, "\n").split("\n");
  const bytes = [];
  const faltando = [];
  linhas.forEach((linha, indice) => {
    if (indice > 0) bytes.push(0x0d, 0x0a);
    for (const caractere of linha) {
      const byte = BYTE.get(caractere);
      if (byte == null) {
        faltando.push({ caractere, linha: indice + 1 });
        bytes.push(0x3f);
      } else bytes.push(byte);
    }
  });
  return { bytes: Uint8Array.from(bytes), faltando };
}

// Aviso curto para quem salvou: quais caracteres viraram "?" e em que linhas.
export function avisoDeFaltantes(faltando, limite = 8) {
  if (!faltando.length) return "";
  const porCaractere = new Map();
  for (const { caractere, linha } of faltando) {
    if (!porCaractere.has(caractere)) porCaractere.set(caractere, []);
    const linhas = porCaractere.get(caractere);
    if (!linhas.includes(linha)) linhas.push(linha);
  }
  const itens = [...porCaractere].slice(0, limite).map(([caractere, linhas]) => {
    const onde = linhas.length > 3 ? `linhas ${linhas.slice(0, 3).join(", ")} e mais ${linhas.length - 3}` : `linha${linhas.length > 1 ? "s" : ""} ${linhas.join(", ")}`;
    return `“${caractere}” (${onde})`;
  });
  const resto = porCaractere.size > limite ? ` e mais ${porCaractere.size - limite} caractere(s)` : "";
  return `O formato do Braille Fácil não tem ${porCaractere.size === 1 ? "este caractere, que foi gravado" : "estes caracteres, que foram gravados"} como “?”: ${itens.join("; ")}${resto}.`;
}
