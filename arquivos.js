// Gravar no próprio arquivo que foi aberto.
//
// Nos navegadores com acesso a arquivos (Chrome e Edge), o Abrir guarda a "alça" de cada
// arquivo, e o Salvar escreve nela: o arquivo aberto é trocado, sem baixar outro. A primeira
// gravação pede licença ao navegador ("Salvar alterações em ...?"). As alças ficam guardadas no
// navegador (IndexedDB), para o Salvar continuar indo para o mesmo arquivo depois de recarregar
// a página. Nos outros navegadores (Safari, Firefox), o Salvar continua baixando o arquivo.

const TIPOS = [{ description: "Texto do Braille Fácil", accept: { "text/plain": [".txt"] } }];

export function podeGravarNoArquivo() {
  return typeof window.showOpenFilePicker === "function" && typeof window.showSaveFilePicker === "function";
}

// Escolhe os arquivos a abrir. Devolve [{ arquivo: File, alca }], ou null se a pessoa desistiu.
export async function escolherParaAbrir() {
  try {
    const alcas = await window.showOpenFilePicker({ id: "brauna-txt", multiple: true, types: TIPOS });
    return Promise.all(alcas.map(async (alca) => ({ arquivo: await alca.getFile(), alca })));
  } catch (erro) {
    if (erro?.name === "AbortError") return null;
    throw erro;
  }
}

// Escolhe onde gravar um arquivo novo (Salvar como, ou texto que não veio de um arquivo).
export async function escolherParaSalvar(nome) {
  try {
    return await window.showSaveFilePicker({ id: "brauna-txt", suggestedName: nome, types: TIPOS });
  } catch (erro) {
    if (erro?.name === "AbortError") return null;
    throw erro;
  }
}

// Pede licença de escrita (se ainda não tem) e grava. Devolve true se gravou.
export async function gravarNoArquivo(alca, bytes) {
  if (!alca) return false;
  const modo = { mode: "readwrite" };
  if (typeof alca.queryPermission === "function" && (await alca.queryPermission(modo)) !== "granted") {
    if ((await alca.requestPermission(modo)) !== "granted") return false;
  }
  const escrita = await alca.createWritable();
  await escrita.write(bytes);
  await escrita.close();
  return true;
}

// ── Alças guardadas no navegador ──────────────────────────────────────────────────────────
const BANCO = "brauna-arquivos";
const LOJA = "alcas";

function abrirBanco() {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(BANCO, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(LOJA);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

// alcas: { unica: alca | null, abas: [alca | null] }
export async function guardarAlcas(alcas) {
  try {
    const banco = await abrirBanco();
    await new Promise((resolve, reject) => {
      const transacao = banco.transaction(LOJA, "readwrite");
      transacao.objectStore(LOJA).put(alcas, "atuais");
      transacao.oncomplete = resolve;
      transacao.onerror = () => reject(transacao.error);
    });
    banco.close();
  } catch {
    /* sem IndexedDB: o Salvar volta a perguntar onde gravar depois de recarregar */
  }
}

export async function lerAlcas() {
  try {
    const banco = await abrirBanco();
    const alcas = await new Promise((resolve, reject) => {
      const pedido = banco.transaction(LOJA, "readonly").objectStore(LOJA).get("atuais");
      pedido.onsuccess = () => resolve(pedido.result || null);
      pedido.onerror = () => reject(pedido.error);
    });
    banco.close();
    return alcas;
  } catch {
    return null;
  }
}
