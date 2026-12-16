# 3. Identidade visual (UI/UX)

A identidade é **Ouro sobre preto puro**, vinda do protótipo "Cash Organizer
Gold" feito no Claude Design. Todo o CSS está em
[`src/styles.css`](../src/styles.css), em arquivo único, organizado por seções
com comentário de cabeçalho. Não há CSS Modules, CSS-in-JS nem framework de
utilitários.

Três marcas registradas definem a linguagem: **preto puro** como fundo, **ouro
em gradiente** como única cor de destaque e **cantos chanfrados** em toda peça
de interface.

## 3.1 Tema único

O app tem **um só tema, escuro**. Não existe versão clara e não se deve criar
uma: a identidade é construída sobre o preto puro, e o ouro em gradiente perde
o sentido sobre fundo claro. O `:root` declara `color-scheme: dark`, o que faz
os controles nativos (calendário do `input[type=date]`, lista do `select`)
virem escuros.

## 3.2 Tokens de cor

Todos declarados em `:root`.

### Fundos

| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#000` | fundo da página |
| `--surface` | `#060606` | miolo padrão das molduras |
| `--surface-2` | `#080808` | miolo de campos e chips |
| `--surface-3` | `#0d0d0d` | trilho da barra de progresso |
| `--surface-card` | radial de `#0c0c0c` para `#000` | miolo dos cards e do modal |
| `--surface-plate` | radial de `#151515` para `#000` | miolo da placa de valor |

### Ouro

| Token | Valor | Uso |
|---|---|---|
| `--gold` | `#d4af37` | ouro base, foco de campo |
| `--gold-bright` | `#e7c95f` | realce |
| `--gold-soft` | `#e2c86a` | texto em ouro (valores, rótulos ativos) |
| `--gold-pale` | `#fff4c6` | brilho do gradiente |
| `--gold-cream` | `#fff8dc` | brilho máximo |
| `--gold-deep` | `#8a6a1f` | sombra do gradiente |
| `--gold-shadow` | `#6d5316` | sombra profunda |
| `--gold-ink` | `#191204` | texto sobre ouro preenchido |
| `--gold-tint` | `#1e1908` | ouro a 14% já composto sobre o preto |
| `--gold-tint-strong` | `#231d0b` | ouro a 16% já composto sobre o preto |

Os dois últimos existem porque dentro do sistema de moldura (3.5) o fundo do
próprio elemento é ouro: preenchimento translúcido vazaria e a peça viraria um
bloco dourado. **Preenchimento de moldura tem que ser opaco.**

### Gradientes

| Token | Uso |
|---|---|
| `--gold-edge` | moldura padrão (botões, campos, cards) |
| `--gold-edge-bright` | moldura de destaque (botão primário, chip selecionado, aba ativa) |
| `--gold-fill` | preenchimento do botão primário |
| `--gold-fill-soft` | preenchimento do chip selecionado e do selo padrão |
| `--gold-lettering` | texto vazado em ouro (marca, títulos de tela, valor grande) |
| `--gold-bar` | barra de progresso dentro da referência, e faixa dos gastos fixos no resumo do mês |

### Prata

Segundo tom da barra do resumo do mês: os gastos variáveis ficam em prata ao
lado dos fixos em ouro, e a linha de detalhe abaixo da barra é a legenda das
duas cores. Fora dessa leitura e do glifo de origem, a identidade continua
sendo ouro sobre preto.

| Token | Valor | Uso |
|---|---|---|
| `--silver` | `#cfd4dc` | prata base |
| `--silver-soft` | `#b6bcc7` | prata apagada |
| `--silver-bar` | gradiente horizontal | faixa dos gastos variáveis na barra |
| `--silver-fill` | gradiente vertical | chanfro da legenda (em 9px o gradiente horizontal deixaria metade quase preta) |

### Gráfico da projeção

O gráfico do planejamento tem duas séries: o saldo com rendimento, que é a
série em destaque, e o total depositado, que é a referência. Ouro contra prata
foi descartado: a diferença entre os dois ficou abaixo do mínimo para quem
enxerga todas as cores (13,4 no OKLab, contra 15). Ouro contra grafite passa
com folga para visão normal e para daltonismo (acima de 20), e o grafite
neutro deixa claro qual linha é a história e qual é o pano de fundo.

| Token | Valor | Uso |
|---|---|---|
| `--chart-balance` | `var(--gold-bright)` | linha, marcador e traço da legenda do saldo |
| `--chart-balance-wash` | ouro a 10% | área sob a linha do saldo |
| `--chart-deposit` | `#8d93a0` | linha, marcador e traço da legenda do total depositado |

Sem rendimento as duas linhas seriam a mesma, e só a do saldo aparece.

### Gráficos da Análise de IA

Os gráficos da subaba Análise de IA seguem a mesma ideia, com a cor escolhida
pela função da série e nunca pela posição:

- **ouro** (`--gold`) é a série do mês;
- **grafite** (`--chart-context`, o mesmo `#8d93a0` do total depositado) é o
  contexto: mês anterior, renda, ideal, média;
- **terracota** (`--danger`) é o excesso (categoria acima do ideal ou da
  média, sobra negativa);
- as **cores categóricas** só aparecem quando um todo é dividido, sempre em
  ordem fixa: as três primeiras na barra segmentada da renda (necessidades,
  desejos e poupança; fixos, variáveis e guardado) e as quatro na rosca das
  categorias, com "Outras" no cinza `--chart-other`. No anel o ouro e o cobre
  nunca se encostam (a violeta fica entre eles), porque lado a lado eles quase
  não se distinguem; o cinza de "Outras" é mais escuro que o grafite para se
  separar do azul e do ouro, que encostam nele.

As categóricas foram validadas com o validador de paleta da skill de
visualização de dados contra o `--surface` (`#060606`): faixa de
luminosidade, croma mínimo, separação para os três tipos de daltonismo,
separação para visão normal e contraste, todos aprovados entre vizinhas,
inclusive o fechamento do anel (azul com ouro) e o cinza de "Outras" com as
duas cores ao lado dele. O ouro contra o
grafite passou na separação para daltonismo e para visão normal. Trocar
qualquer um desses valores pede rodar o validador de novo.

| Token | Valor | Uso |
|---|---|---|
| `--chart-context` | `var(--chart-deposit)` | série de contexto (mês anterior, renda, ideal) |
| `--chart-cat-1` | `#b8952b` | primeira parte da barra segmentada (ouro escurecido) |
| `--chart-cat-2` | `#9a7fd6` | segunda parte (violeta) |
| `--chart-cat-3` | `#c4834a` | terceira parte (cobre) |
| `--chart-cat-4` | `#5b8ec9` | quarta fatia da rosca (azul aço) |
| `--chart-other` | `#5f646d` | fatia "Outras" da rosca (cinza) |

Cada forma recebe a cor por uma classe de tom, que só define a variável
`--series` (`.t-base`, `.t-context`, `.t-over`, `.t-cat1`, `.t-cat2`,
`.t-cat3`, `.t-cat4`, `.t-other`); a barra, a linha, o marcador e a amostra da legenda leem
`var(--series)`. O texto (valores, rótulos, legenda) fica sempre nas cores de
texto, e a cor da série vai só na marca ao lado dele.

### Texto

| Token | Valor | Uso |
|---|---|---|
| `--text` | `#f0ead8` | texto principal |
| `--text-strong` | `#e8e2d0` | títulos de card |
| `--text-soft` | `#cfc7ad` | texto de apoio em linhas e tabelas |
| `--muted` | `rgba(232,226,208,.5)` | rótulos e legendas |
| `--muted-dim` | `rgba(232,226,208,.35)` | placeholder e estado ignorado |

### Atenção e excesso

| Token | Valor | Uso |
|---|---|---|
| `--danger` | `#e2603f` | erro, pendência, excesso, excluir |
| `--danger-deep` | `#c74a2a` | sombra da barra estourada |
| `--danger-bar` | gradiente terracota | barra acima do ideal |
| `--danger-line` | `rgba(226,96,63,.5)` | moldura de pendência e de erro |
| `--danger-tint` | `#150a07` | miolo da caixa de erro e do botão de ação destrutiva |
| `--danger-glow` | sombra terracota de 16px | brilho do botão de ação destrutiva no hover |

### Tons da origem do gasto

| Token | Valor | Uso |
|---|---|---|
| `--oc-gold` | `#e2c86a` | ouro (padrão do glifo de origem) |
| `--oc-silver` | `#cfd4dc` | prata |
| `--oc-graphite` | `#8d93a0` | grafite |
| `--oc-copper` | `#cf8f52` | cobre |
| `--oc-violet` | `#ab8ee0` | violeta |
| `--oc-teal` | `#5fb6ab` | turquesa |
| `--oc-terracota` | `#e2603f` | terracota |

Esta é a **única exceção ao ouro** na identidade e existe por uma razão de
produto: o usuário precisa distinguir "Cartão C6" de "Cartão Nu" de relance na
lista. A cor vive só no glifo (classes `.oc-*`, aplicadas pelo componente
`OriginIcon`), nunca na moldura nem no preenchimento, então a peça continua
sendo ouro sobre preto. Dentro do chip selecionado o glifo troca para
`--gold-ink`, porque sobre ouro preenchido o tom perderia contraste.

**Não existe verde nesta identidade.** O positivo é o próprio ouro: "Pago" é
ouro, o valor dentro do ideal é ouro, a barra saudável é ouro.

### Linhas e brilhos

| Token | Valor | Uso |
|---|---|---|
| `--line` | `rgba(212,175,55,.14)` | divisórias de tabela e lista |
| `--line-soft` | `rgba(212,175,55,.26)` | moldura discreta (chip, campo, selo) |
| `--line-strong` | `rgba(212,175,55,.4)` | moldura de selo e status neutro |
| `--glow` | `0 0 22px rgba(212,175,55,.3)` | brilho de hover e foco |
| `--glow-strong` | `0 0 26px rgba(212,175,55,.38)` | brilho do botão primário |

## 3.3 Tipografia

Duas famílias, carregadas do Google Fonts em [`index.html`](../index.html):

| Token | Família | Uso |
|---|---|---|
| `--font-ui` | **Chakra Petch** | toda a interface |
| `--font-num` | **Oxanium** | números: valores, totais, datas, percentuais, parcelas |

Números sempre em `--font-num` com `font-variant-numeric: tabular-nums`, para
que as colunas de valor fiquem alinhadas. A lista de seletores que recebe a
fonte numérica está logo abaixo dos utilitários no `styles.css`.

Escala e tratamento:

- `h1` 1.35rem (login), `h2` 1.25rem (título de tela), `h3` 0.95rem (card).
  Todos em **caixa alta**, peso 700 e `letter-spacing` de 0.05em.
- Títulos de tela e a marca usam a classe `.h2-gold` / `.brand-name`, que vaza
  o texto no gradiente `--gold-lettering`.
- Rótulos pequenos (cabeçalho de tabela, legendas de totais, `.cell-sub`) vão
  em caixa alta, 0.62rem a 0.75rem, com `letter-spacing` de 0.12em a 0.16em.
- Botões em caixa alta, `letter-spacing` de 0.12em a 0.14em.
- O valor grande (`.money-input.big`) é 2.1rem, peso 800, vazado em ouro, com
  `caret-color` sólido para o cursor não sumir. Com o campo vazio, a regra
  `:placeholder-shown` desliga o gradiente e usa ouro sólido a 30%: como
  `background-clip: text` pinta o gradiente atrás de qualquer texto do
  elemento, inclusive do placeholder, uma cor translúcida sozinha não o
  esconderia e o campo pareceria preenchido.

## 3.4 Chanfro

Nenhum canto é arredondado: todos são cortados em 45 graus com `clip-path`.
O tamanho do corte vem da variável `--c`, definida por componente:

| `--c` | Onde |
|---|---|
| 5px | selos, `.mini-btn`, campo inline |
| 6px a 7px | status, botão de ícone, chip |
| 8px a 9px | campos, botões, totais de seção, aba ativa |
| 12px a 14px | placa de valor, cards, modal, login |

## 3.5 Sistema de moldura (.frame)

`clip-path` corta a borda junto com o elemento, então uma `border` comum some
nas diagonais do chanfro. A moldura é feita assim:

1. o **fundo do elemento** é o gradiente de ouro, ou seja, é a moldura;
2. o **`::before`** desenha o miolo escuro por dentro, deslocado por
   `--frame-w` (1px a 2px) e com o mesmo chanfro, 1px menor;
3. o elemento leva `isolation: isolate`, o que cria contexto de empilhamento e
   garante que o `::before` (`z-index: -1`) fique acima do fundo do elemento e
   abaixo do conteúdo, em qualquer lugar da árvore, inclusive dentro do modal.

Quem participa do sistema está na regra agrupada no topo do `styles.css`:
`.frame`, `.btn`, `.mini-btn`, `.chip`, `.card`, `.field`, `.badge`,
`.status-frame`, `.form-error`, `.section-totals`, `.subtab`, `.icon-option`,
`.color-swatch`, `.check-box`, `.plan-kind-option`, `.plan-collapse`,
`.file-drop`, `.ai-model`, `.ai-inherit`, `.image-tile` e `.modal`.

`clip-path` também recorta **descendente `position: fixed`**. Por isso um modal
nunca pode ser renderizado dentro de um `.card`: ele apareceria cortado pelos
limites do card (e sem receber clique fora dele). Renderize o modal como irmão
do card, com um fragmento, como fazem `ManageOrigins` e `ExpenseHistory`. Para criar uma
peça nova com moldura, **acrescente o seletor nos dois grupos** (elemento e
`::before`) em vez de repetir o código, e ajuste só as variáveis:

| Variável | Significa |
|---|---|
| `--c` | tamanho do chanfro |
| `--frame-edge` | cor ou gradiente da moldura |
| `--frame-fill` | preenchimento do miolo (sempre opaco) |
| `--frame-w` | espessura da moldura |

`input` e `select` não aceitam pseudo-elemento, por isso ficam **dentro** de um
invólucro `.field` (ou `.status-frame`, no caso do status), transparentes e sem
borda própria. Ver [04-componentes-e-telas.md](04-componentes-e-telas.md).

## 3.6 Componentes visuais e suas classes

| Elemento | Classe base | Variantes |
|---|---|---|
| Subaba de card | `.subtab` | `.active` (moldura de ouro e brilho), `.stacked` (rótulo em duas linhas, com `.subtab-week`) |
| Caixa de marcação | `.check-box` | `.checked` (ouro preenchido com o ícone Check) |
| Barra de ação em lote | `.bulk-bar` | |
| Escolha de ícone | `.icon-option` | `.selected` |
| Escolha de tom | `.color-swatch` | `.selected` |
| Botão | `.btn` | `.primary` (ouro preenchido), `.ghost`, `.block`, `.small`, `.icon`, `.icon.danger`, `.danger` (ação destrutiva com texto: moldura e texto terracota sobre `--danger-tint`; desligado, fica no estado comum) |
| Botão de texto discreto | `.mini-btn` | usado em "tornar padrão" |
| Campo | `.field` | `.plate` (placa de valor), `.inline` (edição em tabela) |
| Chip de categoria ou de origem | `.chip` | `.selected` (ouro preenchido), `.new` (moldura tracejada); em modal a fileira quebra de linha em vez de rolar. O peso da fonte é o mesmo nos dois estados, senão o chip selecionado fica mais largo e a fileira se mexe a cada toque |
| Card | `.card` | `.table-card`, `.totals-card`, `.info` (com `.info-head`, `.info-category` e `.week-hint` no card de estatísticas da aba Adicionar) |
| Selo | `.badge` | `.open`, `.closed`, `.installment`, `.padrao`, `.ignored`, `.cat`, `.origin`, `.status`, `.week` (semana corrente e mês atual na listagem do plano), `.empty` (sem origem), `.plan` (gasto fixo de planejamento, moldura de ouro pleno com o cofrinho; na lista de planos diz "no mês"), `.kind` (tipo do plano, neutro) |
| Separador da navegação | `.nav-sep` | fio vertical de ouro que some nas pontas, entre Gerenciar e Planejamento |
| Cabeçalho de subpágina | `.subpage-header` mais `.subpage-title` | botão de voltar ao lado do título (formulário e visualização do plano) |
| Escolha do tipo de plano | `.plan-kinds` mais `.plan-kind-option` | peça com moldura, ícone, título em ouro e a pergunta que o plano responde |
| Lista de planos | `.plan-list` mais `.plan-item` | a linha inteira é botão; `.plan-item-value` leva o número do plano à direita |
| Seção recolhível | `.plan-collapse` mais `.plan-collapse-head` e `.plan-collapse-body` | `.open` troca a moldura para ouro e gira o `.plan-collapse-chevron` |
| Campo de taxa | `.field.rate` mais `.rate-suffix` | o símbolo fica fora do valor do input |
| Caixa de marcação com texto | `.plan-check` | usa a `.check-box` do histórico |
| Número em destaque do plano | `.plan-hero` mais `.plan-hero-label` | vazado em ouro, algarismos proporcionais |
| Gráfico da projeção | `.plan-chart` | `.plan-chart-readout` (leitura e legenda), `.plan-chart-plot`, `.plan-chart-line.balance`/`.deposit`, `.plan-chart-dot` (losango de 9px com anel de 2px), `.plan-chart-cross` (mira), `.plan-chart-x` e `.plan-chart-y` (eixos em HTML) |
| Traço de legenda de linha | `.legend-line` | `.balance`, `.deposit`, `.none` (invisível, só alinha) |
| Mês a mês do plano | `.plan-years`, `.plan-year-head`, `.plan-month-list` | `li.current` marca o mês em aberto |
| Mês em falta do plano | `.badge.miss` | moldura e texto terracota: "pulado", "parcial" e a contagem do ano |
| Situação do plano em curso | `.card.plan-progress` mais `.plan-progress-line` | moldura de ouro; `.neg` em terracota quando há mês pulado ou parcial |
| Valor só de leitura do fixo de planejamento | `.plan-amount` | número sem o sublinhado tracejado de "toque para editar" |
| Pago em parte na aba Pagamento | `.money-cell.plan-paid` | o guardado e, apagado, o planejado |
| Nota do fixo de planejamento no histórico | `.history-plan-note` | |
| Mês em falta no gráfico | `.plan-chart-miss` | traço terracota de 2px na base, na posição do mês |
| Glifo de origem | `.origin-icon` | tons `.oc-*`; `.origin-cell` põe o glifo ao lado do nome na tabela do mês |
| Histórico do mês | `.history-card` | `.history-list`, `.history-desc`, `.history-text`, `.history-meta`, `.history-value`, `.history-actions` (lápis mais excluir), `.history-filters`, `.history-summary` |
| Marca | `.brand-mark` (via `BrandMark`) | `.big` (login e abertura) |
| Barra de progresso | `.progress` mais `.progress-fill` | `.over` no preenchimento troca para o gradiente terracota. Com faixas (resumo do mês), `.progress-fill.gold` e `.progress-fill.silver` dividem a barra e o excesso vira `.progress.over`, um contorno terracota no trilho, porque as duas cores são a legenda e não podem sumir |
| Legenda de cor | `.legend-item` mais `.legend-dot` | `.gold` e `.silver`; vive dentro da `.summary-detail`, a linha de detalhe do resumo do mês |
| Subabas das Estatísticas | `.subtabs.stats-tabs` | duas `.subtab` (Estatísticas básicas e Análise de IA) logo abaixo do cabeçalho do mês |
| Bandeja de imagens | `.image-tray` | `.image-tray-head`, `.image-tray-title`, `.image-tray-count`, `.image-tray-notice` (aviso do limite), `.image-grid` (colunas de no mínimo 80px, três em 360px), `.image-tray-actions` |
| Miniatura de imagem | `.image-tile` (moldura do sistema `.frame`) | `.selected` (moldura e miolo de ouro); `.image-pick` (a imagem é o botão de marcar), `.image-order` (número no envio), `.image-remove` (X dentro do chanfro), `.image-name` |
| Linha da revisão de imagens | `.review-image` | "imagem N" ao lado da data; `.review-value-edit` (valor editável, `.missing` com moldura terracota quando é zero), `.field.review-date` e `.field.review-origin` |
| Cabeçalho da análise | `.analysis-head` | `.analysis-actions` (gerar, atualizar ou refazer), `.analysis-ai-off` (IA sem configuração) |
| Indicadores da análise | `.totals-grid.analysis-kpis` | `.kpi-sub` (linha de apoio de cada indicador) |
| Resumo da análise | `.analysis-summary` | `.tone-alerta` troca a moldura para terracota; `.analysis-summary-head` e `.analysis-text` (até 70 caracteres por linha) |
| Selo do tom | `.badge.tone-*` | `.tone-neutro` (neutro), `.tone-atencao` (cobre), `.tone-alerta` (terracota); o positivo usa o selo padrão. Sempre com a palavra |
| Lista da análise | `.analysis-list` | `.analysis-marker` (losango de 8px na cor do tom), `.analysis-number` (posição da recomendação), `.analysis-meta` com `.badge.priority-media`, `.badge.priority-baixa` e `.badge.confidence`, `.analysis-saving`, `.analysis-basis`, `.analysis-value` |
| Card de gráfico da análise | `.card.analysis-chart` | `.analysis-chart-head` (título e "Ver tabela"), `.analysis-caption` (comentário da IA), `.analysis-chart-note` (nota do app) |
| Barras da análise | `.ac-bars` | `.diverging` (zero no meio); `.ac-bar-head`, `.ac-bar-label`, `.ac-bar-value`, `.ac-bar-sub`, `.ac-bar-track` (`.center` no divergente), `.ac-bar-fill`, `.ac-bar-ref` (marca do ideal) |
| Barra segmentada | `.ac-segments` | `.ac-segment` (2px de folga entre partes), `.ac-segment-label` (percentual quando a parte tem 13% ou mais), `.rest` (sobra) |
| Colunas da análise | `.plan-chart` mais `.ac-columns` | `.ac-col-groups`, `.ac-col-group` (`.active` com o fundo `--chart-balance-wash`), `.ac-col`, `.ac-ref-line` (referência tracejada), `.ac-col-x` (rótulos) |
| Legenda da análise | `.ac-legend` | `.list` (uma parte por linha), `.legend-swatch` (quadrado da série), `.legend-ref` (traço da referência), `.legend-line` com `.dashed` |
| Tabela do gráfico | `.ac-table-wrap` mais `.ac-table` | continua tabela em 360px (as tabelas comuns viram blocos abaixo de 560px) |
| Texto só para leitor de tela | `.visually-hidden` | |
| Valor editável | `.money-cell` | `.muted`, `.text-cell` |
| Status | `.status-frame` mais `.status-select` | classes `.st-*` da tabela abaixo |
| Caixa de erro | `.form-error` | moldura terracota |
| Mensagem de sucesso | `.flash` | ouro; `.clear-flash` alinha à esquerda a frase longa do resultado da limpeza do mês |
| Modal | `.modal-backdrop`, `.modal`, `.modal-body`, `.modal-actions` | `.modal-form` para formulário |
| Texto de apoio do card | `.card-hint` | |
| Modo da tela Adicionar | `.subtabs.add-mode` | as mesmas `.subtab` do histórico, coladas no título: "Lançar à mão" à esquerda, "Importar gastos" à direita |
| Área de anexo da fatura | `.file-drop` | moldura tracejada (o sinal do chip "+ categoria"), com o input de arquivo invisível cobrindo a peça; `.dragging` e o hover trocam para ouro pleno, `.busy` apaga |
| Senha do ZIP | `.zip-password` | campo e botão em grade, com a mensagem em cima |
| Liga e desliga a IA da importação | `.plan-check.ai-toggle` | `.off` quando a IA não está configurada |
| Revisão da fatura | `.import-review`, `.import-summary`, `.import-origin`, `.import-ai-status`, `.review-list`, `.import-totals`, `.import-actions` | `li.row-off` apaga a compra desmarcada e risca o valor |
| Linha da revisão | `.review-desc` (campo inline), `.review-value`, `.review-meta`, `.review-class`, `.review-kind`, `.review-category` | grade com a caixa de marcação à esquerda nas três linhas |
| Compras que parecem cópias | `.plan-collapse.review-copies`, `.review-copy-of` | a peça recolhível do planejamento, fechada por padrão, com a lista da revisão dentro; o "igual a ..." em ouro suave |
| Origem da sugestão | `.badge.source` | `.ai` em ouro (sugestão da IA); neutro para histórico e banco |
| Lançamento importado no histórico | `.badge.imported` | "fatura", neutro e pequeno |
| Botão de IA no topo | `.btn.icon.topbar-ai` | `.active` com a tela de IA aberta |
| Fila de modelos de IA | `.ai-chain`, `.ai-model` (peça com moldura), `.ai-model-head`, `.ai-model-num` (número em quadrado chanfrado), `.ai-model-grid` | uma coluna no celular, duas a partir de 560px |
| Chave herdada da reserva | `.ai-inherit` | faixa discreta com moldura no lugar do campo de chave |
| Subtítulo dentro do card | `.settings-subtitle` | "Modelos", na tela de IA |
| Texto longo em campo | `.field > textarea` | cresce só na vertical (instruções da IA) |

Utilitários globais: `.muted`, `.small`, `.center`, `.neg` (terracota),
`.pos` (ouro), `.center-self`, `.h2-gold`.

Detalhes de acabamento que fazem parte da identidade:

- a **placa de valor** (`.field.plate`) tem rebites: quatro pontos claros nos
  cantos, desenhados no `::after` com quatro `radial-gradient`;
- a **marca** (`.brand-mark`, componente `BrandMark`) é o mesmo desenho do
  ícone do PWA instalado: ladrilho preto com moldura chanfrada de ouro e a
  carteira em gradiente de ouro. Ela aparece na topbar, no login e na tela de
  abertura do compartimento, sempre pelo mesmo componente, para que app e
  ícone nunca divirjam;
- a **aba ativa** no desktop ganha moldura chanfrada e brilho;
- a **barra de rolagem** horizontal dos chips e das tabelas é fina, com trilho
  escuro e polegar em gradiente de ouro.

## 3.7 Cores de status

Aplicadas pelo mapa `STATUS_CLASS` de [`types.ts`](../src/types.ts), no
invólucro `.status-frame` (aba Pagamento) e no selo `.badge.status` (histórico
do mês):

| Status | Classe | Aparência |
|---|---|---|
| Pendente | `.st-pending` | moldura e texto terracota |
| Parcialmente pago | `.st-partial` | moldura terracota fraca, texto âmbar |
| Agendado/Automático | `.st-scheduled` | moldura e texto em ouro suave |
| Pago | `.st-paid` | moldura em ouro pleno, texto em ouro claro |
| Sem gasto | `.st-none` | moldura discreta, texto apagado |
| Não disponível ainda | `.st-unavailable` | moldura discreta, texto apagado |
| Ignorar | `.st-ignored` | moldura quase invisível, texto mais apagado |

A linha com status `Ignorar` recebe `.row-ignored` no `<tr>`: opacidade 0.7 e
valor da coluna Valor/Soma riscado. O ideal não é riscado, porque continua
contando no orçamento.

## 3.8 Convenções de UX

- **Ouro é o positivo e o ativo.** Valor dentro do ideal, status Pago, item de
  navegação selecionado, categoria escolhida e confirmação de sucesso.
- **Cheio contra vazado é o sinal mais forte.** Peça preenchida de ouro
  significa "selecionado ou principal" (botão primário, chip selecionado, data
  personalizada); peça vazada é o estado neutro.
- **Terracota (`--danger`) é pendência, erro ou excesso**, nunca decoração.
- **Na Análise de IA o tom tem quatro graus**: positivo em ouro, neutro em
  grafite, atenção em cobre (`--oc-copper`) e alerta em terracota. A cor
  acompanha sempre a palavra do tom ou o título do item, nunca fala sozinha.
- **Edição no lugar**: valores e nomes viram campo ao toque (`EditableMoney`,
  `EditableText`), com sublinhado tracejado em ouro sinalizando que dá para
  editar. Salvam no `blur` ou no Enter e cancelam no Escape.
- **Ação destrutiva sempre passa por `ConfirmModal`**, com o texto explicando a
  consequência exata. A que apaga muita coisa de uma vez e não tem volta (a
  limpeza dos gastos variáveis do mês) tem confirmação dupla: o primeiro modal
  mostra o que sai e o segundo só libera o botão final (`danger`) depois que o
  usuário digita a palavra pedida (`confirmDisabled`).
- **Estado ocupado** desabilita o botão e troca o rótulo por gerúndio com
  reticências ("Salvando…", "Entrando…", "Aguarde…").
- **Ícone sempre acompanha rótulo ou `title`/`aria-label`.** Ícones decorativos
  levam `aria-hidden`.
- **Foco visível**: campo em foco troca a moldura para ouro pleno e ganha
  brilho.

## 3.9 Ícone do app (PWA)

Os PNGs em [`public/icons/`](../public/icons) são a cara do app instalado e
seguem a mesma identidade: **fundo preto sangrando**, glifo da carteira em
gradiente de ouro (`#fff8dc`, `#e7c95f`, `#b78f24`, `#f2e0a2`, de cima para
baixo) e um brilho radial suave de ouro no topo.

| Arquivo | Lado | Particularidade |
|---|---|---|
| `icon-192.png` | 192 | moldura chanfrada de ouro, glifo em 52% do lado |
| `icon-512.png` | 512 | idem |
| `icon-maskable-512.png` | 512 | sem moldura e glifo em 42%: a máscara do Android corta até 20% da borda, então tudo fica na zona segura |
| `apple-touch-icon.png` | 180 | sem moldura: o iOS aplica a máscara arredondada dele |

Ao trocar o ícone, gere os quatro juntos e mantenha os nomes. Vale lembrar que
o sistema operacional guarda o ícone escolhido na instalação: no celular, ver o
ícone novo exige **reinstalar o app** (remover da tela inicial e adicionar de
novo), mesmo com o deploy publicado.

O favicon do navegador é um SVG embutido no [`index.html`](../index.html), com
o mesmo glifo em `--gold` sólido.

## 3.10 Ícones da interface

Todos do `lucide-react`, tamanho 14 a 20 conforme o contexto (14 a 16 em linhas
e chips, 18 em botões de ícone, 20 na navegação, 34 na marca grande do login).
Em uso hoje: `Wallet`, `Plus`, `BarChart3`, `Banknote`, `Settings`,
`CalendarDays`, `Eraser`, `Pencil`, `X`, `ChevronLeft`, `ChevronRight`,
`ChevronUp`, `ChevronDown`, `Search`, `SlidersHorizontal`, `ListChecks`,
`Check`, `Trash2` (excluir planejamento), `PiggyBank` (aba Planejamento e selo
do gasto fixo de planejamento), `Coins` ("quanto vou juntar"), `Target`
("quanto guardar por mês"), `Sparkles` (botão e tela de IA, subaba Análise de
IA, leitura de imagens e gerar análise), `FileUp` (importar gastos e área de
anexo), `ImagePlus` (bandeja de imagens), `Images` (notas da leitura de imagens
na revisão), `BarChart3` (subaba Estatísticas básicas), `RefreshCw` (atualizar ou
refazer a análise), `PenLine` (lançar à mão), `KeyRound` (credenciais e chave
herdada), e os glifos de
origem `QrCode` (Pix), `ArrowLeftRight` (transferência), `CreditCard` (cartão),
`Banknote` (dinheiro), `TrendingUp` (investimento), `CalendarSync` (débito
automático) e `Barcode` (boleto).

## 3.11 Listas de seleção (select)

O popup do `select` é desenhado pelo navegador, e sem cor declarada ele vinha
branco no desktop, mesmo com `color-scheme: dark`. A regra da seção "Listas de
seleção" do `styles.css` resolve em três partes:

1. cor de fundo e de texto no `option` (é ele que o navegador usa para pintar
   cada linha da lista) mais `option:checked` em ouro;
2. `appearance: none` no `select`, tirando a seta do sistema;
3. um chevron desenhado com bordas no `::after` do invólucro (`.status-frame` e
   `.field:has(> select)`), que herda `currentColor` e portanto vem na cor do
   status na aba Pagamento e em cinza nos filtros.

Campo novo com `select` não precisa de nada: basta ficar dentro de `.field`.
