import assert from "node:assert/strict";
import { grafias, procurarGrafias } from "./grafias.js";

assert.deepEqual(grafias.map((g) => g.sigla), ["NT", "GBP", "CMU", "Química", "Informática", "Símbolos"]);
// Sem consulta: todas as entradas da grafia escolhida, na ordem.
assert.equal(procurarGrafias("", "NT").length, grafias[0].itens.length);
// Acento e maiúscula não importam.
const parenteses = procurarGrafias("PARENTESES");
assert.ok(parenteses.length > 0);
assert.ok(parenteses[0].item.tema.toLowerCase().includes("parênteses"), parenteses[0].item.tema);
// Todas as palavras têm de aparecer.
assert.equal(procurarGrafias("parenteses zzzz").length, 0);
// Na tabela, só os símbolos que batem.
const pertence = procurarGrafias("pertence", "Símbolos");
assert.ok(pertence.length >= 1);
assert.ok(pertence[0].simbolos.length < pertence[0].item.simbolos.length);
assert.ok(pertence[0].simbolos.some((s) => s.id === "SB-229" && s.conferir));
// Problema conhecido marcado.
assert.ok(grafias[1].itens.find((i) => i.id === "GBP-012").conferir.includes("235"));
// Procurar pelo próprio sinal.
assert.ok(procurarGrafias("∈").some((r) => r.simbolos.some((s) => s.sinal === "∈")));
console.log("test_grafias: ok", parenteses.length, "resultados para parênteses");
