# Plano: editor de faixas pareadas

## O problema de hoje

Hoje o editor tem dois lados que vivem separados:

- **Esquerda:** um `<textarea>` com quebra automática do navegador. É monoespaçado e tem mais ou menos a largura das colunas braille.
- **Direita:** a vista braille, montada pelo `formatar()` com as quebras reais (hifenização, recuo, centralização, cabeçalho e página).

Para os dois andarem juntos, o `app.js` *estima* onde cada linha de texto começa no textarea. Ele faz isso com uma div espelho (`geometriaDoTexto`), depois interpola as duas rolagens e acrescenta folgas no fim. Como o navegador quebra as linhas diferente do braille, a esquerda nunca bate linha a linha com a direita, e a interpolação só disfarça a diferença:

- uma palavra que o braille hifeniza o navegador joga inteira para a linha seguinte;
- o `<R+>` recua no braille e não na tinta;
- o centralizado sai torto;
- a troca de página não aparece na tinta.

## A ideia

**Uma única lista de linhas, e cada linha mostra os dois lados.** Quem decide onde a linha quebra é o braille, e a tinta só reflete essa decisão:

```
┌──────────────────────────────────┬──────────────────────────────────┐
│ O braille é um sistema de escri- │ ⠠⠕⠀⠃⠗⠁⠊⠇⠇⠑⠀⠿⠀⠥⠍⠀⠎⠊⠎⠞⠑⠍⠁⠀⠙⠑⠀⠑⠎⠉⠗⠊⠤ │  ← fundo azul (R+)
│   ta tátil.                      │ ⠀⠀⠞⠁⠀⠞⠁⠞⠊⠇⠄                       │  ← fundo azul (R+)
│ ━━━━━━━━━━━━━━━━━━ quebra <P> ━━━┿━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━│
│ título do livro               2  │ ⠞⠊⠞⠥⠇⠕⠀⠙⠕⠀⠇⠊⠧⠗⠕⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠀⠼⠃ │  ← cabeçalho, só leitura
└──────────────────────────────────┴──────────────────────────────────┘
```

Rolar é uma coisa só, porque as duas metades são a mesma linha. Não sobra nenhuma geometria para estimar.

Isso é possível porque o tradutor já guarda a origem de cada cela:

- `de` e `ate`: o trecho exato do texto de onde ela veio (`motor.js`, `faixa()`);
- `linhaOrigem`: a linha do texto de origem (`pagina.js`).

A partir de cada linha braille dá para recortar o pedaço de tinta que a gerou, incluindo o hífen do corte, o recuo e o centralizado.

## Arquitetura

1. **O modelo continua sendo o texto puro.** O arquivo `.txt` é salvo exatamente como hoje, com os mesmos comandos `<R+>`, `<P>` e `<T+1>`. Nada muda no formato.
2. **Faixas** (módulo novo, `faixas.js`): uma função pura transforma o resultado do `formatar()` numa lista de linhas visuais, `{ tinta: [trechos com de/ate no texto], braille: celas, tipo, pagina }`.
   - **Tipos:** texto, comentário, cabeçalho, quebra de página (inserida ou automática) e linha em branco. Cada trecho também leva a lista de marcações ativas (R+, F- e as outras), que vira o fundo colorido.
   - **Marcações e comentários:** os códigos de marcação não ganham linha própria (ver "Decisões tomadas"). Os comentários aparecem como linhas só de tinta, com o braille vazio.
   - **Testes:** com testes de unidade, como os de hoje.
3. **Editor próprio** (substitui o textarea), no padrão dos editores de código, como o CodeMirror:
   - um `<textarea>` invisível captura teclado, acentos (incluindo teclas mortas), colar e desfazer;
   - as linhas visíveis são desenhadas a partir das faixas;
   - o cursor é uma posição no texto puro. Para desenhá-lo, o editor procura a faixa que contém essa posição;
   - setas ↑/↓ andam pelas linhas visuais, e Home/End vão ao começo e ao fim da linha visual;
   - seleção com mouse e Shift, copiar e colar, buscar e substituir: tudo opera sobre o texto puro.
4. **Reformatação incremental:**
   - ao digitar, o editor reformata a partir do parágrafo alterado e reaproveita o cache de tradução que já existe;
   - **meta:** menos de 16 ms por tecla num livro de cerca de 70 páginas;
   - **se não alcançar:** só as linhas visíveis são desenhadas (virtualização).
5. **Sai do `app.js`:** `geometriaDoTexto`, a div espelho, `mapaDeLinhas`, a interpolação de rolagem e as folgas. Esse é o código que hoje gera as dessincronias.

## Etapas

| # | Etapa | Resultado verificável |
|---|---|---|
| 1 | `faixas.js` e testes | Para o livro de exemplo, cada linha braille tem a tinta correspondente; juntar as tintas reproduz o texto original. |
| 2 | Vista pareada só de leitura | Ligada por uma opção: tinta e braille lado a lado, linha a linha, com páginas. |
| 3 | Cursor e digitação | Inserir e apagar texto, acentos, Enter e Backspace na junção de linhas, colar e desfazer. |
| 4 | Navegação e seleção | Setas, Home/End, PgUp/PgDn, Ctrl+setas, mouse, Shift e seleção entre páginas. |
| 5 | Ligar as ferramentas existentes ao novo editor | Menus, barras, Perkins, buscar, ortografia, revisor, impressão e arquivos recentes. |
| 6 | Desempenho e virtualização | Digitação fluida no livro real. |
| 7 | Remover o textarea antigo e a sincronia por estimativa | Testes verdes e verificação no navegador. |
| 8 | Palavra inteira na última linha, Finalizar e Remover quebras | No livro real: nenhuma palavra separada entre páginas; braille idêntico antes e depois de finalizar; remover devolve a paginação automática. |

Até a etapa 6, o editor antigo continuou sendo o padrão e o novo entrava pela opção "Pareado". Desde a etapa 7, o pareado é o único editor: a opção, a vista braille antiga e a sincronia por estimativa saíram.

## Decisões tomadas

**Público:** a plataforma é para pessoas videntes editarem em braille e produzirem material acessível. A acessibilidade fica no mínimo razoável: textarea oculto com rótulo, foco visível e atalhos de teclado. Leitor de tela não é foco.

**Fundo da área de edição:** cinza claro (`--papel`), com texto escuro. As barras continuam pretas e cinza, com destaques em amarelo.

**Tudo é visual.** O `.txt` continua guardando os códigos (`<R+>`, `<P>` e os outros) exatamente como hoje. O editor só mostra esses códigos de outro jeito.

### Marcações que afetam o bloco seguinte (`<R±>`, `<F±>`, `<S±>`, `<I±>`, `<T…>`, `<M…>`)

- **Sem linha própria:** a linha do código não aparece na tinta.
- **Fundo colorido:** o trecho que ela afeta, até a marcação que a desliga ou até o fim do documento, ganha uma cor de fundo atrás do texto.
- **Cores:** cada código tem a sua (por exemplo, recuo em azul-claro e sem auto-ajuste em lilás). As cores ficam em variáveis no CSS, para poderem ser ajustadas.
- **Sobreposição:** quando duas marcações valem ao mesmo tempo, as faixas se sobrepõem. A proposta é mostrar uma barra fina na margem esquerda para cada código ativo, além do fundo do mais interno.
- **Hover:** passar o mouse sobre o trecho mostra uma dica com os códigos que valem ali, por exemplo "R+ recuo · F- sem auto-ajuste".
- **Criar e apagar:** por enquanto, só pelos botões da barra (R±, F±, S±, I±). Eles inserem e removem o código no texto. Apagar a marcação fica disponível na dica do hover.

### Quebra de página

- **`<P>` inserido pela pessoa:** vira um risco horizontal na tinta e no braille. É um código como os outros (ver "Comandos e comentários não ocupam linha"): Backspace e Delete encostados nele não o apagam; para tirá-lo, duplo clique no rótulo do risco e esvaziar a caixa.
- **Quebra automática** (a página encheu): também vira um risco no mesmo lugar visual. A diferença:
  - o risco automático tem um estilo mais discreto (tracejado), para distinguir do `<P>` inserido;
  - durante a edição ela é só visual e se recalcula a cada mudança;
  - **não pode ser apagada:** Backspace nela só junta com a linha anterior, como em qualquer quebra de linha.
- **Botão "Finalizar"** (menu Arquivo e barra): grava um `<P>` no `.txt` em cada quebra automática. Depois disso elas passam a ser quebras inseridas, como as da pessoa.
  - **Verificação:** o braille gerado depois de finalizar tem de ser idêntico ao de antes. Um teste automático compara os dois.
  - **Quebra no meio de um parágrafo:** o Finalizar parte a linha do texto exatamente onde o braille parte e põe o `<P>` entre as duas partes.
    - **Fora do recuo:** a continuação começa na coluna 1 e por isso não vira parágrafo novo, que só começa com dois espaços.
    - **Dentro de um trecho com recuo (`<R+>`):** a continuação recebe dois espaços no início, no começo da página seguinte. Assim ela segue a forma das outras linhas do recuo, em que toda linha depois da primeira começa com dois espaços.
- **Palavra separada na última linha da página:** a paginação corta como o BF (02/12: o Braúna e o BF têm de perceber a mesma quebra). Onde o BF deixaria hífen na última linha, o Braúna grava no texto uma quebra forçada antes da palavra (quebras.js, ver AUTO-17 em regras-braille-tinta.md), e o Finalizar grava essas quebras antes de gravar os `<P>`.
  - Até 02/12 isto era uma regra silenciosa da paginação, que o BF não seguia: o livro aberto no BF quebrava diferente.
  - Quebra que não pôde ser forçada fica automática no Finalizar (não há `<P>` no meio de uma palavra separada).
- **Botão "Remover quebras de página":** apaga todas as linhas `<P>` do texto, sem distinguir as inseridas pela pessoa das gravadas pelo Finalizar.
  - As linhas partidas pelo Finalizar continuam partidas. Isso não muda o braille, porque a continuação na coluna 1 se junta ao parágrafo.
  - Os dois espaços acrescentados dentro do recuo podem ficar. No recuo, toda linha depois da primeira já começa com dois espaços, então eles não abrem parágrafo.
- **Ao salvar:** não finaliza sozinho. O botão deixa a pessoa escolher quando o livro está pronto.

#### Como ficou (etapa 8)

- **Exceção à palavra inteira:** quando a palavra não cabe na linha seguinte sem deixar a de cima com menos de 10 celas (o pontilhado de um sumário, por exemplo), o corte forçado continua valendo, em qualquer linha.
- **Quebra que fica automática:** o tradutor trabalha linha a linha do texto, então partir uma linha pode mudar o braille na junção (um ")" sem o "(" na mesma linha). Nesse caso, e quando o pedaço de cima teria só espaços, o Finalizar não grava aquela quebra e o aviso mostra o trecho.
- **Página em tinta:** a página automática leva a página em tinta da linha que a abriu, que pode vir de um `<nnn>` logo abaixo. Quando o valor difere do que vale no ponto do `<P>`, o Finalizar grava o `<nnn>` certo antes dele (`<0>` para tirar).
- **Continuação no recuo:** os dois espaços entram quando a primeira linha da página nova começa com os espaços que o recuo acrescenta, conferido no próprio braille.
- **Remover quebras:** pede confirmação com a contagem e avisa que leva também os `<P>` inseridos à mão.
- **Desfazer:** Finalizar e Remover trocam o texto inteiro de uma vez; o Ctrl+Z seguinte (ou Editar > Desfazer) devolve o texto de antes. O desfazer do navegador levaria uns 10 segundos num livro de 70 páginas.
- **Marca no recuo:** uma linha dentro de `<R+>` que começa com dois espaços e minúscula ganha uma barra laranja à esquerda, com dica: pode ser um parágrafo partido pelo Finalizar, e editar acima não a junta de volta.
- **Verificação:** `test_finalizar.mjs` finaliza o livro (como veio e sem nenhum `<P>`, em três medidas) e confere que o braille não muda, que não sobra quebra automática além das mantidas, que finalizar de novo não muda nada e que remover devolve o braille original.

### Cabeçalho e número da página

- Aparecem na tinta como texto normal, na linha do cabeçalho de cada página, alinhados como no braille.
- Não são editáveis: o cursor pula essas linhas.
- Para mudar o título, a pessoa usa o código `<T…>`, que aparece como marcação.

### Comentários (`<texto qualquer>`)

- Continuam visíveis só na tinta, com fundo próprio e sem braille.
- Ficam numa linha própria, porque são texto que a pessoa escreveu e precisa ler.

## Decisões em aberto

- **Paleta das marcações:** a primeira versão sai com cores provisórias para ajuste.
- **Comandos de página em tinta (`<12>`):** a proposta é mostrar como uma etiqueta discreta na margem, "pág. tinta 12", em vez de fundo, porque eles marcam um ponto e não um bloco.

## Ajustes depois da etapa 8

- **Comandos e comentários não ocupam linha, como no braille:** cada `<R+>`, `<T título>`, `<12>`, `<comentário>`... vira uma etiqueta pequena na divisa entre a linha de cima e a de baixo, no fim da metade da tinta; comandos seguidos dividem a mesma etiqueta. O braille fica corrido. Os códigos não mudam ao editar o texto:
  - o cursor não entra neles: ←/→ e ↑/↓ pulam os códigos, e um clique na etiqueta não faz nada;
  - Backspace e Delete encostados num código não fazem nada (também com Alt ou Ctrl). Numa linha em branco encostada num código, é a linha em branco que sai;
  - apagar, digitar, recortar ou colar por cima de uma seleção que pega códigos (por exemplo, entre duas páginas) tira só o texto: os códigos ficam no lugar, cada um na sua linha. O começo da primeira linha fica antes deles, e o resto da última, depois. Tudo num passo do Ctrl+Z;
  - **para alterar:** duplo clique na etiqueta (ou no rótulo do `<P>` e da nova numeração) abre a linha do código ali mesmo, na página, com moldura e o cursor no fim. Enter fecha (sem abrir linha nova), Esc fecha devolvendo o que o código tinha, e sair da linha com as setas ou o mouse também fecha. Esvaziada, a linha sai do texto junto com o código. Enquanto está aberta, Backspace no começo e Delete no fim não a juntam com as vizinhas;
  - **para mudar de lugar:** segurar a etiqueta (ou o rótulo do `<P>`) e arrastar. Uma linha amarela mostra onde ele vai cair; o código vai inteiro, numa linha só dele, antes ou depois da linha do texto apontada (nunca no meio de um parágrafo). Um passo do Ctrl+Z; depois de soltar, o cursor vai para a linha logo depois do código (a tela não sai do lugar), e depois de desfazer o cursor não fica dentro do código;
  - **para criar:** digitar o código numa linha. Enquanto o cursor está nela, a linha fica aberta; ao dar Enter (ou sair dela), vira etiqueta.
- **Aviso de redistribuir:** os `<P>` gravados não se movem sozinhos. Quando uma edição deixa a página antes de um `<P>` com menos da metade das linhas (apagou muito texto, ou o texto passou do fim e sobraram poucas linhas numa página nova), aparece uma faixa acima das páginas: "A página I ficou com 9 de 27 linhas antes de uma quebra <P>... as páginas precisam ser redistribuídas", com **Ver** (leva o cursor ao fim da página) e **×**. Páginas que já eram curtas (capa, fim de capítulo) não avisam. O aviso some quando a página volta a encher. A redistribuição em si ainda é manual.
- **A quebra de página também não ocupa linha:** é um traço colado entre a última linha da página e o cabeçalho da seguinte, com o rótulo em cima.
- **Linhas que o braille omite** (a linha em branco do topo da página, com "Elimina linhas brancas após o cabeçalho") também aparecem, em branco, na tinta.
- **"Elimina linhas brancas após o cabeçalho"** vem desligada: a linha em branco depois do cabeçalho fica no braille, como no texto.
- **Metade da tela para cada lado:** tinta (com as barras das marcações) à esquerda e braille à direita.
- **Braille do maior tamanho que cabe:** uma linha inteira de celas (as colunas da página) na metade do braille, e os pontos dentro da altura da faixa, que é a mesma da tinta. Recalculado quando a largura da tela, as colunas ou a fonte mudam (`tamanhoDoBraille` no `app.js`).
- **Enter desce o resto da linha, sem abrir parágrafo** (`aoEnter` no `cursor_pareado.js`). Com o Enter puro, a linha nova, sem espaço no começo, continuava o parágrafo de cima: o primeiro Enter não mudava nada e o segundo pulava uma linha. Agora a linha nova começa com um espaço no texto comum (vai para a margem; com um espaço a mais vira parágrafo) e com dois dentro do `<R+>` (alinhada com as outras linhas do recuo; com um a menos vira item novo). No `<F->` é só a quebra; **Shift+Enter** é a quebra pura. Digitar `<` numa linha que só tem espaços tira os espaços, para o comando começar na coluna 1.
- **Linhas vazias recebem o cursor e o destaque na tinta:** o lado da tinta ocupa a altura toda da faixa (antes encolhia, e o cursor sumia).

## Conferência com um livro revisado (Araribá Conecta Arte 6, parte 1)

A tinta gerada foi comparada linha a linha com o .docx revisado pela produção, feito a partir do braille. O que estava diferente e como ficou:

- **Interponto: verso sem cabeçalho.** Com interponto, a página par não tem linha de cabeçalho e usa as 28 linhas para o texto. Antes o verso perdia uma linha, e em livro já diagramado (um `<P>` no fim de cada página) sobrava uma página com 2 ou 3 linhas: 92 páginas em vez de 86. O verso continua numerado (`numeroTexto`), só não grava o cabeçalho (`pagina.js`, `comCabecalho`).
- **Linha vazia no `<F->` é linha em branco** no braille (o sumário perdia todas).
- **Aspas e parêntese com estado no documento inteiro**: o ")" cujo "(" ficou na linha de cima do texto não vira o parêntese de expressão numérica (que tem uma cela a menos e mudava a quebra da linha). O estado entra na chave dos caches de linha e de parágrafo (`traduzirLinhaDoTexto` e `linhasDoParagrafo` no `pagina.js`, `opcoes.estado` no `motor.js`).
- **Na tinta (Word):**
  - linha centralizada no braille vira parágrafo centralizado, sem os espaços; vale também para linha que já está no meio no `<F->` e para o cabeçalho;
  - linha separadora (só ":") vira travessões, e ":•:•:" vira "—•—•—";
  - o pontilhado do sumário ("Título ::::: 12") vira uma tabulação com pontilhado até a margem direita;
  - o grifo vale no `<F->` quando abre e fecha na mesma linha;
  - "?e" vira "è"; o vezes ("3\"4", "2`*3") sai "×" (decisão de 09/12/2026; antes era a letra x, tirada do Araribá revisado);
  - a lista de símbolos braille troca o código pelo símbolo em tinta, ou pelos pontos nos sinais exclusivos do braille (tabela `LISTA_DE_SIMBOLOS` no `tinta.js`);
  - o hífen de corte dentro de um grifo sai grifado.

## Conferência com a tinta do fornecedor (Ápis Mais História 4, cinco partes, 09/12)

A tinta do Braúna foi comparada página a página com os .docm do fornecedor, gerados dos mesmos .txt. Das 514 páginas, 281 têm o texto idêntico, 191 só diferem na tipografia (aspas curvas, marcador •, hífen) e 25 nos quadros e tabelas. O que mudou no Braúna:

- **Quadro e tabela sem marca viram tabela do Word.** O desenho fechado em grade (moldura com os lados `l` e `_`) vira tabela do Word com ou sem `<*** tabela>`; o quadro de uma coluna vira tabela de uma célula. Continua desenhado com traços quando não cabe inteiro na página ou quando o braille está torto (abaixo).
- **Códigos convertidos:** ordinal (`2ío` → 2º, `1ía` → 1ª), circunflexo de letra estrangeira (`^i` → î), trema separado (`¬ u` → ü), `?` dentro de endereço eletrônico (fica `?`, não vira acento grave), `$` depois de maiúsculas no endereço (`{{hz$e` → HZe), linha do fim da parte (`h:::: Fim da Quarta Parte` → `—— Fim da Quarta Parte`, como o fornecedor).
- **Vão para a conferência (relatório da tinta):** ponto entre algarismos digitado com `'` (`372'89` → 372.89), ordinal separado do número (`1 ío`), trema separado, e grifo com o asterisco colado (`*legislação*trabalhista`, `e*stábulo*`): o grifo vale, e o trecho é listado.
- **Revisão:** ERRO-25, entrada do sumário maior que a linha braille (o número vai sozinho para a linha de baixo); ERRO-26, lado do quadro fora do lugar no braille (o sinal de maiúscula ocupa cela e empurra o `_` para fora do canto).
- **Erros do fornecedor que o Braúna não comete:** hífen trocado por meia-risca (Beira–Mar, CEP 01418–002), código do Braille Fácil cru na tinta (`::õo::õo::`), setas sem o símbolo na lista de símbolos, ponto final apagado de endereço.

## Mais duas coleções do fornecedor e as macros dele (Ápis Mais Arte 3 e Educação Digital e Midiática, 09/12)

Comparação com a tinta do fornecedor e com o livro impresso (os PDFs da editora vieram nas pastas). Arte 3: 387 páginas, 230 idênticas, 134 só de tipografia. Educação Digital: 319 páginas, 173 idênticas, 79 só de tipografia. O que sobra é quase todo erro do fornecedor (código do Braille Fácil cru, setas da fonte Symbol, "&y" no lugar de "çy", "(1,b)" em vez de "(1, B)").

**Como o fornecedor faz a tinta:** uma macro do Word (BrailleTinta, cerca de 11 mil linhas de VBA), que trabalha no documento já voltado do braille para letras, uma linha braille por parágrafo, em Verdana 20. Não pagina (usa a paginação do braille). A maior parte são ferramentas manuais: a pessoa seleciona o trecho e roda. Uma segunda macro (MesclarDadosBrailleTinta) traz do Word original da editora as fórmulas e tabelas. As macros têm uma trava de data: a partir de 28/01/2027 pedem senha e, sem ela, fecham o documento sem salvar.

O que o Braúna aprendeu:
- **Grifo:** "$*…$*" dentro de "*…*" (grifo dentro de grifo); "*" com espaço antes fechando o grifo ("(Four Cats) *]", o espaço some); letra grifada no meio da palavra ("(*r*ed)"); o "*" colado entre duas palavras vira o espaço que faltava.
- **Códigos:** "N.º 11.556" e "N.o 11.556" → Nº (o braille dos dois é o mesmo); "–" ou "—" colado do Word entre espaços → — (o Braille Fácil faz o travessão); menos na conta com "=" ("654-100=554") → "–", como no livro; setas compridas ("õ:::", ":::o", "õ:::o"); ≥ (o=) e ≤ (õ=); "$" sobrando depois da palavra em maiúsculas ("{{onu$"), que vai para a conferência; pontilhado de sumário com só dois pontos (":: 85").
- **Desenhos:** caixa de celas cheias ("====" em cima e embaixo, "é" nos lados) vira quadro; a legenda de desenho em celas ("wr = Amarelo", "éé = Preto") sai nas mesmas celas do desenho; rótulo sozinho no desenho ("a)", "Sol.") e palavra composta ("Centro-Oeste") ficam em tinta; "éé" e "ééwrwr" deixam de contar como palavra.
- **Revisão:** AVISO-30, "–" do Word entre números (vira travessão no braille); AVISO-31, grifo para conferir (o mesmo pareamento da tinta); AVISO-32, palavra repetida ("dentro dentro", e no História 4 "onde onde" e "mulher mulher", que ninguém tinha apontado).
- **Decidido (09/12), revisto em 10/12:** a divisão "40ÿ4" continua "40/4" na tinta, mesmo com o livro impresso usando "40 : 4". (Em 10/12 a divisão na conta passou a sair ÷; ver abaixo.)
- **Decidido (09/12):** o vezes sai "×", como no livro impresso ("36,2 cm × 28,6"), e não mais a letra x. O "x" de "versus" ({") continua.
- **Ficou de fora:** palavra partida ("Ciga no", "pro dutos") e erro de digitação ("particapação") pedem um dicionário. (Resolvido em 10/12 com o verificador ortográfico: ERRO-24 e AVISO-29. "particapação" continua passando porque está dentro de um grifo, que o verificador não confere.)

## Pedidos dos editores sobre a tinta (10/12)

- **Fontes dos desenhos:** o edital aceita só Helvetica, Arial e Verdana na tinta. Os desenhos em celas vão na **Braille Brasil thing** (a cela é o caractere do Braille Fácil que a fonte desenha; tabela de 64 celas lida da própria fonte) e o texto deles na **Verdana Braille**; as duas têm todos os caracteres com 740/1024 da altura, então cela e letra ocupam o mesmo espaço. São as fontes (e os nomes) que o fornecedor usa. A Consolas saiu de vez e a Segoe UI Symbol saiu dos desenhos.
- **Símbolos do texto (lista de símbolos):** a tabela de larguras da Verdana (`verdana.js`) tinha só 362 dos 738 caracteres da fonte, e ‰ ─ ′ ″ € ● ≥ ≤ iam para a Segoe sem precisar; foi completada (752). O que a Verdana não tem e o Arial tem vai no **Arial** (as setas, ♀ ♂, ■). Só ★ ✝ ⚧ ✓ continuam na Segoe UI Symbol: nenhuma das três fontes do edital os tem. O fornecedor usa Symbol, Wingdings, Wingdings 2 e Segoe nesses lugares (e caracteres da Symbol escritos em Verdana, que saem quebrados), e ’ e ’’ para minuto e segundo.
- **Decidido:** todo quadro ou tabela desenhado com moldura vira **tabela do Word**, e o que não seguiu o desenho certinho vai para a conferência no relatório da tinta: tabela aberta (sem moldura de fora, "====" e "gggg" como régua), lado do quadro fora do lugar ("lAntepassado _"), texto fora da moldura (vira uma coluna a mais) e quadro que passa de página (uma tabela em cada página). A tabela pode abrir a página (a quebra vai na primeira linha dela) e terminar o arquivo (um parágrafo mínimo depois dela, que a conferência pula). Nas 16 partes dos livros do fornecedor: 78 tabelas, 49 para conferir, nenhum desenho com traços.
- **Conta armada** no <F-> (traço ":::::" e linhas só de números e sinais): antes saía como texto comum, em Verdana proporcional, com os algarismos desalinhados. Agora cada algarismo e sinal fica na sua cela, em Verdana Braille (a cela do sinal de número fica vazia antes do número, e as unidades ficam uma embaixo da outra), o vezes no começo da linha ("#c) sai ×, e o traço sai em pontos, na Braille Brasil. A conta de dividir com chave (com ÿ) continua como desenho livre.
- **Decidido:** fechamento da parte ("l", "l", "h:::: Fim da Quarta Parte"): dentro e fora do <F->, cada "l" vira "|" e o "h::::" vira "——". Antes, dentro do <F-> saía │ └─── e fora os "l" ficavam como letra.
- **Decidido:** a divisão na conta sai **÷**: "40 ÿ 4 = 10" (com espaços) e "12ÿ4=3" (número ÿ número = número, sozinho). A fração continua "/" ("1ÿ4", "1ÿ4 + 1ÿ4 = 1ÿ2", "3ÿ4 = 6ÿ8"), e "`/" também. "#abÿ#d" agora é convertido.
- **Decidido:** o versus ({") também sai **×** ("Brasil ×Argentina"), nunca a letra x; e o vezes com espaço ("30 cm "18 cm", "6 " 7 = 42") sai × quando vem depois de número (com ou sem unidade) e antes de número. Aspas de verdade ("disse "18 de março"") continuam aspas.
- **Página em branco no fim:** sem interponto, o <P> no fim do arquivo não deixa página vazia (o Braille Fácil não a imprime). Com interponto ela fica (é o verso). Isso muda também o número de páginas da parte e o começo da parte seguinte.

## Menus e barra de ferramentas

- **Barra de menus:** Arquivo, Editar, Configurar, Revisão e Ajuda. O logo e o nome Braúna ficam à esquerda, da altura das duas linhas (menus e ferramentas).
- **Editar:** desfazer, recortar, copiar, colar, localizar, substituir, selecionar tudo, os trechos sem ajuste e com recuo, centrar, minúscula/MAIÚSCULA, MAIÚSCULA/minúscula, Texto para Tabela (a refazer) e o submenu **Inserir**: símbolos especiais, página em tinta, anotação, delimitador informático, parênteses auxiliares (?*), nota de transcrição, peça orientação, quadrinhos, separador de textos e variante tipográfica.
- **Configurar:** inclui a **Codificação** (braille unificado ou antigo), que saiu da barra.
- **Revisão:** Revisar o livro, Menções de página, Gravar quebras forçadas e Ligar sumário aos títulos. A ortografia entra na própria revisão do livro (ERRO-24 e AVISO-29); o item "Verificador ortográfico" saiu do menu (10/12) e o dicionário da pessoa (ligar/desligar, importar, exportar) abre pelo botão "Meu dicionário…" da janela da revisão.
- **Ajuda:** Tabela de caracteres, Consultar grafias e Sobre o Braúna (02/12: saíram os itens de atualização). Consultar grafias é uma janela não modal com as 6 grafias (NT, GBP, CMU, Química, Informática e Tabela de Símbolos) e busca por tópico, sem acento. Os dados ficam em `grafias_dados.js`, gerado por `node gerar_grafias.mjs` a partir dos JSON em `D:\teste braúna\grafias`; os pontos que o levantamento achou errados nos JSON aparecem marcados “conferir”.
- **Barra de ferramentas (uma linha só):** centralizar e alinhar à esquerda, B e I, e os códigos `<P>`, R±, F±, S± e I±.
- **Saíram:** o menu Gráficos inteiro; de Utilitários, alto-relevo, macro-processador, retoques em braille, conversões DOS/Windows, eliminar formatações e folhear anotações. Os comandos de gráfico que já estão num texto (`<G ...>`) continuam sendo lidos pela paginação.

## Formato do arquivo salvo

- **Salvar e Salvar todas as partes gravam no formato do Braille Fácil** (`codificacao.js`, 07/12): windows-1252, um byte por caractere, e fim de linha CR LF, como os .txt do acervo. Em UTF-8, o Braille Fácil abriria os acentos trocados.
- Abrir e salvar um arquivo do acervo devolve os mesmos bytes (conferido nas partes 1 e 2 do Araribá Conecta Arte 6).
- O Braúna só grava no texto caracteres do windows-1252: os símbolos que ele insere são códigos do Braille Fácil (o marcador é `õo`; o ● só aparece no .docx da tinta). O que vier fora disso em texto colado do Word ou de sites (→, ≥, o sinal de menos tipográfico, emoji) é gravado como "?", e um aviso diz qual caractere e em que linha.
- O .docx da tinta não muda: ele é XML em UTF-8 e não é aberto no Braille Fácil.
- Os relatórios (revisão e tinta) continuam em UTF-8: são para ler, não para o Braille Fácil.
- **Salvar grava no próprio arquivo aberto** (`arquivos.js`, 09/12) no Chrome e no Edge: o Abrir guarda o acesso ao arquivo, e a primeira gravação pede licença ao navegador. O acesso fica guardado no navegador (IndexedDB) e vale depois de recarregar a página. Texto que não veio de um arquivo pergunta onde gravar; Salvar como sempre pergunta. Salvar todas as partes grava cada parte no seu arquivo. No Safari e no Firefox, que não dão esse acesso, o Salvar continua baixando o arquivo.

## Coleção Comeback (inglês, 10/12)

Comparada com o PDF do fornecedor (3 partes, 381 páginas): 264 páginas idênticas, 21 só de tipografia, 15 só de quebra de linha. O que mudou no Braúna:

- **Grifo no meio da palavra** (`*dis*honest`, `*un*friendly`, `reli*able*`, `fear*ful*`): sai grifado só o pedaço, sem o espaço que antes era posto depois do `*` (e sem conferência). O espaço continua quando o grifado tem mais de 3 letras (`*legislação*trabalhista`).
- **Grifo de várias palavras com `*` antes da última** (`*site de *penpals*`): o `*` do meio sai da tinta, e o trecho vai para a conferência.
- **Sinal mostrado em celas** na explicação dos sinais (`Maiúscula: (6) éý`): o `é…` depois dos pontos sai como está, como o fornecedor faz. Os pontos entre os parênteses antigos (`ê#f#fã`, `ê6#bcfã`) saem `(66)`, `(6236)`.
- **Acento estrangeiro:** `tr?es-ch?ere` sai `très-chère`; o `?` colado numa letra e numa vogal deixou de abrir os parênteses auxiliares (estragava a nota `(**)`).
- **Transcrição fonética** (`¬í'mer'id¬í`): as barras saem (`/'mer'id/`), mas os símbolos fonéticos de dentro não têm tabela e vão para a conferência.
- **Outros:** `–` colado na palavra depois de espaço (`: –At six`) → `—`; `‘` do Word entre letras (`It‘s`) → `’`; `~&` → `&`; o primeiro `l` do fechamento com um espaço a menos também vira a barra.
- **Ficou como está:** aspas retas digitadas no texto. As diferenças de quebra de linha com o PDF da Comeback não são do Braúna: ver a seção seguinte.
- **Revisão:** AVISO-33, código para conferir na tinta (número digitado com # e letras, trema separado, transcrição fonética, versus entre medidas): os mesmos trechos da conferência da tinta, um por linha e fora do desenho. O grifo de várias palavras entra no AVISO-31.

## Confiança da tinta (10/12)

**Como se mede:** a tinta de cada livro é digitada de novo no tradutor do Braúna e comparada, palavra a palavra, com o braille do livro (quem confere é o braille, não uma das tintas). Ficam de fora os desenhos (`<F->`), em que o fornecedor deixa o código cru e o Braúna desenha. Conta à parte a palavra com código do Braille Fácil cru na tinta (`:o`, `$"`, `{no`...), que volta ao braille igual mas está errada na tinta. Confiança = (palavras fiéis − palavras com código cru) / palavras do braille.

| Coleção | Palavras | Braúna | Fornecedor | Erros só do Braúna | Erros só do fornecedor |
|---|---|---|---|---|---|
| Comeback (3 partes) | 34.817 | 99,32% | 99,24% | 6 | 36 |
| Ápis História 4 (5) | 46.717 | 99,50% | 99,03% | 12 | 223 |
| Ápis EDM 3-5 (3) | 23.286 | 99,20% | 98,01% | 10 | 155 |
| Ápis Arte 3 (4) | 36.875 | 99,36% | 98,63% | 5 | 238 |
| **Total (15 partes)** | **141.695** | **99,37%** | **98,81%** | **33** | **652** |

As 837 palavras que nenhuma das duas acerta são limite da própria medida (moldura de quadro, translineação de endereço, sinais mostrados em celas). Os 33 "erros só do Braúna" foram olhados um a um: são escolhas de propósito (o separador `::õo::õo::`, a legenda em celas do desenho, as barras da transcrição fonética, o espaço em `*legislação*trabalhista`) ou efeito da medida (grifo que passa de uma linha para outra, palavra partida entre duas páginas); nenhum é texto trocado. Os do fornecedor: setas da fonte Symbol que saem quebradas, maiúscula e grifo perdidos, hífen trocado por travessão entre números, código cru. O fornecedor é o método antigo (a macro BrailleTinta sobre o arquivo do Braille Fácil, com revisão manual).

## Quebra de linha igual à do BF (10/12)

A conferência dos livros é feita no Braille Fácil, então cada linha e cada página do Braúna têm de sair iguais às do BF. A referência confiável é a saída formatada do próprio BF: os `.docm` do Ápis e os `OK.docx` do Araribá trazem as linhas do braille com recuo e o cabeçalho de cada página (`29  ám hist 4 ef  71`).

- **Ápis (12 partes) e Araribá Arte 6 (2 partes):** 26.287 linhas do BF, 5.491 delas terminadas em hífen, e 519 páginas. Todas as linhas de texto têm a mesma quebra e a mesma hifenização no Braúna. Das 519 páginas, 506 começam na mesma linha de texto; as outras 13 começam com separador, quadro ou desenho (que a tinta não reproduz como linha), e a página seguinte começa igual, então nada se deslocou. As linhas que a conta não pareou foram olhadas uma a uma: a quebra é igual e a diferença está no texto da tinta (× nas medidas, aspas, a lista de símbolos e o sumário, que a tinta do fornecedor arruma com tabulação).
- **Regra desfeita:** a nota de transcrição (`_`[`) no começo da linha do texto, depois de frase terminada, abria linha nova (regra tirada do PDF da Comeback, mais cedo neste dia). Na saída do BF ela segue na mesma linha (`(BA), em 2016. [Fotogra-`, 9 casos no Araribá), e o Braúna voltou a fazer assim.
- **O PDF da Comeback não serve de referência de quebra:** foi gerado de uma versão anterior do txt e tem linhas arrumadas à mão. No txt atual há quebras forçadas que o PDF não tem (`*next to the` / `  hotel*.`, onde o PDF ainda mostra `ho-tel`) e parágrafos novos que o PDF junta (` _`[Imagem. Duas pessoas` começa com espaço, e o PDF mostra `/optimistic. [Imagem. Duas`). Há também linhas de 35 a 40 celas, que não cabem no braille (`Descrevendo relações por meio do 's`, `grau de   intimidade`), feitas para tirar o hífen da tinta.
- **Onde a regra da equipe pede outra quebra** (letra sozinha junto do hífen, hífen na última linha da página), o Braúna não muda o corte em silêncio: grava a quebra forçada no txt (quebras.js), e o BF abre igual.
