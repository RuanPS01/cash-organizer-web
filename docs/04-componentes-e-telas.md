# 4. Componentes e telas

Antes de criar qualquer coisa nova, procure nesta lista. Duplicar um componente
que já existe é o erro mais comum neste repositório.

## 4.1 Telas

### `App.tsx`

Não é uma tela: é o container. Cuida de restaurar a sessão, exibir o
`LoginScreen` quando não há compartimento, e montar o `Shell` (topbar com marca,
o botão de Configurações de IA (ícone de brilho) e o botão Sair, área de
conteúdo e navbar com cinco abas: as quatro do controle do mês e, depois de um
separador, Planejamento). A tela de IA não é aba: o botão do topo a abre e o
voltar dela retorna para a aba de onde veio. Guarda `view`,
`currentMonth` e as preferências do card de estatísticas da aba Adicionar (aba
aberta, categoria e origem acompanhadas, que nascem do compartimento e são
gravadas por `setViewPrefs`), e assina `useConfig` e `useMonthData` para
repassar às telas.

### `LoginScreen`

`props: { onEnter: (compartment: Compartment) => void }`

Formulário de nome do compartimento mais senha. Valida nome com `slugify` (não
pode ficar vazio) e senha com mínimo de 4 caracteres. Se o compartimento não
existe, abre `ConfirmModal` oferecendo criar. Ao entrar com sucesso, salva a
sessão, deriva a chave dos segredos (`unlockSecrets`), garante o mês corrente e
chama `onEnter`.

### `AddExpenseScreen` (aba Adicionar)

`props: { compartmentId, currentMonth, categories, origins, data, prefs, onPrefsChange, onOpenAiSettings }`

Tela principal, com dois modos na fileira de abas logo abaixo do título
(`prefs.addMode`, guardado no compartimento):

- **Lançar à mão** (o padrão, aba da esquerda): o formulário de novo gasto
  descrito abaixo;
- **Importar gastos** (aba da direita): o `StatementImport` e, quando há
  revisão aberta (de uma fatura ou de imagens), o `ImportReview`. O título da
  tela vira "Importar gastos".

O card de estatísticas e o histórico ficam embaixo nos dois modos. O
formulário de lançamento à mão contém:

- linha de chips de categoria, com a categoria padrão pré-selecionada e o chip
  tracejado "+ categoria" para criar uma na hora;
- `MoneyInput` grande com `autoFocus`;
- linha de descrição com o botão de calendário e o botão de borracha;
- linha "Data:" logo abaixo, em cinza quando é hoje e em laranja quando é outra
  data;
- linha de chips de **origem** (de onde o dinheiro saiu), com o glifo colorido
  de cada origem e a origem padrão pré-selecionada; a linha inteira some quando
  não há origem cadastrada;
- `AddStatsCard`, o card de estatísticas com as três abas;
- `ExpenseHistory` no rodapé, com o histórico do mês.

O botão de calendário é um `div` com aparência de botão e um `input[type=date]`
invisível por cima (`.date-native`): no celular o toque cai no input e abre o
seletor nativo; no desktop o `onClick` chama `showPicker()`. Não troque isso por
um botão comum, porque em vários navegadores o clique programático não abre o
calendário.

### `MonthScreen` (abas Pagamento e Estatísticas)

`props: { compartmentId, currentMonth, mode: 'payment' | 'stats', origins, onCurrentMonthChange, statsTab?, onStatsTabChange?, onOpenAiSettings? }`

O mesmo componente serve às duas abas. Cabeçalho com navegação de mês
(anterior e próximo) e selo de aberto ou fechado. Com `mode="stats"` mostra,
logo abaixo do cabeçalho, as subabas **Estatísticas básicas** e **Análise de
IA** (`.subtabs.stats-tabs`; tipo exportado `StatsTab = 'basic' | 'ai'`) e
delega para `StatsView` ou para `AiAnalysisView`, sempre no mês visualizado. A
subaba escolhida vem do `Shell` (`statsTab` e `onStatsTabChange`), para não
voltar à básica a cada troca de aba na navbar. Com `mode="payment"` mostra,
nesta ordem:

- tabela de **origens** (nome com glifo, ideal, fixos, variáveis, total,
  status): uma linha por origem **cadastrada**, na ordem do cadastro, mais as
  origens que saíram do cadastro e ainda têm linha no mês. A lista vem do cadastro e não das
  linhas do mês, que são onde o status e o ideal moram: origem recém criada
  apareceria fora da tabela se dependesse da linha, e sem linha ainda o status
  exibido é `Pendente` e o ideal é o do cadastro, que é o que ela vai receber ao
  nascer. O total é a soma de fixos e variáveis, que é o valor da fatura daquela
  origem no mês, e em telas estreitas o ideal e as duas parcelas descem para a
  sublinha `.cell-sub`. O ideal é editável no lugar e muda só a linha do mês
  (`setOriginIdeal`), como o ideal do gasto fixo logo abaixo. Trocar o status
  aplica o mesmo status aos gastos fixos dela e grava a linha do mês, criando-a
  se ainda não existir (`setOriginStatus`). Lançamento sem origem vira uma linha
  só de leitura, sem ideal, porque não há onde guardar status nem planejado;
- tabela de gastos fixos (nome, valor, status), com o valor editável no lugar
  (menos no gasto fixo de planejamento, cujo valor vem do plano) e
  o selo da origem ao lado do nome (o glifo e o tom vêm do cadastro recebido em
  `origins`; a linha do mês guarda só o id e o nome) e o `PlanBadge` no gasto
  fixo de planejamento. Não há coluna de ideal: o valor da conta já é o
  previsto do mês;
- card de totais (previsto, atual, fixos, variáveis) e o botão "Virar mês",
  liberado só quando não há origem nem gasto fixo em `Pendente`;
- fluxo de dupla confirmação para definir outro mês como o mês em aberto.

Não há tabela de categorias: categoria é orçamento, não forma de pagamento. O
ideal por categoria é editado na tela Gerenciar e os lançamentos ficam no
histórico da aba Adicionar.

Edição só é permitida quando o mês visualizado é o corrente e está aberto
(`editable`).

**Gasto fixo de planejamento.** O valor vem do plano e aparece só para leitura
(`.plan-amount`). Escolher "Parcialmente pago" nele abre o `PartialModal`
(interno), que pede quanto foi guardado (entre um centavo e o planejado) e
grava o status com `paidAmount`; a célula passa a mostrar "R$ 300,00 de R$
500,00", e o toque reabre o modal. Qualquer outro status grava `paidAmount:
null`. Depois de cada mudança, `syncPlanFixedExpenses` refaz a conta do plano
em curso e atualiza as parcelas, para o "faltam N meses" já sair certo no mês.
A cascata do status da origem também alcança os fixos de planejamento, menos
quando o status é "Parcialmente pago": o parcial da fatura não diz quanto foi
guardado.

### `StatementImport` (modo Importar gastos da aba Adicionar)

`props: { compartmentId, currentMonth, categories, origins, data, onOpenAiSettings }`

Card de importação: a fileira "Origem dos gastos" (na fatura vale para todas
as compras; nas imagens é a origem de quem não tiver uma própria), a área de
anexo (`.file-drop`, "Anexar fatura ou imagens", com várias imagens de uma vez,
também por arrastar no desktop), o pedido de senha quando o ZIP é protegido, a
bandeja das imagens (`ImageImportTray`) e a caixa "Organizar com IA"
(desligada sem IA configurada, com o atalho "configurar IA").

- **Fatura** (CSV, ou ZIP com CSV): uma por vez. Lê com `readStatementFile`,
  monta a revisão com `prepareImport`, chama `categorizeWithAi` quando a IA
  está ligada e grava com `commitImport`.
- **Imagens** (soltas, ou ZIP de imagens): cada uma é reduzida
  (`shrinkImage`) e vai para a bandeja. Até 20 entram marcadas; as que passam
  disso entram desmarcadas, com o aviso do limite. "Ler N imagens com IA"
  manda as marcadas para `readImagesWithAi`, procura os repetidos com
  `findImageRepeats` e abre a mesma revisão da fatura, com as notas da
  leitura. Depois de importar, a bandeja esvazia e as miniaturas são
  liberadas (`URL.revokeObjectURL`).

Assina `useAiConfig`. A IA chega depois da revisão aberta: linha que o usuário
já mexeu não muda, a categoria que veio do histórico não é trocada, e a
resposta de uma importação anterior é descartada (contador `run`). Ver
[11-importacao-e-ia.md](11-importacao-e-ia.md).

### `ImageImportTray`

`props: { images, max, busy, progress, notice, aiReady, aiLoading, onToggle, onRemove, onClear, onRead, onOpenAiSettings }`

Bandeja das imagens: título com o contador ("N de 20 para enviar", e quantas
há na lista quando passam do envio), o aviso da última entrada (ZIP com mais
de 20, limite alcançado), a grade de miniaturas (`.image-tile`: a imagem é o
botão de marcar, o número é a ordem no envio e vira o "imagem N" da revisão, o
X remove), "Limpar" e o botão "Ler N imagens com IA". Com o limite cheio, as
desmarcadas ficam travadas até o usuário liberar uma vaga. Sem IA configurada,
o botão dá lugar ao aviso e ao atalho "configurar IA"; enquanto a
configuração carrega, nenhum dos dois aparece. Só desenha e avisa: o estado
(`TrayImage[]`) mora no `StatementImport`.

### `ImportReview`

`props: { draft, categories, origins, origin, weeks, ai, notes, busy, error, onRowChange, onToggleAll, onConfirm, onCancel }`

Revisão dos gastos ("Revisar gastos"): resumo (compras novas, cópias, já no
app, pagamentos e créditos fora, linhas ilegíveis ou imagens sem gasto), a
origem, as notas da leitura por imagem (`notes`: o modelo que leu, as
repetidas, as imagens sem gasto), o estado da IA e uma linha por compra com
caixa de marcação, descrição editável, valor, data, semana ("sem N", de
`weeks`, só nas compras que viram lançamento variável), título original e
cartão, e a classificação: categoria (com o selo da origem da sugestão e as categorias
novas sugeridas pela IA como "Nova: Nome") ou, na compra parcelada, a escolha
entre "Fixo N/M" e "Só esta parcela".

Quando o rascunho veio de imagens (`draft.format === 'images'`), cada linha
mostra também "imagem N", e o valor, a data e a origem ficam editáveis (a IA
pode ter lido errado, e as imagens podem vir de cartões diferentes): valor em
`MoneyInput`, data em `input[type=date]` e um select de origem por linha
(`DraftRow.originId`, que começa com a origem sugerida pela IA). Compra marcada
com valor zero bloqueia a importação, com o aviso "Informe o valor de todas as
compras marcadas.".

Grupos (`rowGroup(row)`, tipo `ReviewGroup`): as compras novas (`fresh`) ficam
na lista principal; as que parecem cópias do que já está no app (`copies`) e,
nas imagens, as repetidas entre imagens (`repeats`, "Repetidas entre imagens",
com o "repete ... da imagem N") ficam desmarcadas em seções recolhidas (a peça
`.plan-collapse`). O `onToggleAll(include, group)` vale para um grupo de cada
vez. No rodapé, os totais de variáveis e de fixos parcelados e o botão que
importa as marcadas. Exporta `AiRunState`, `ReviewGroup` e `rowGroup`.

O `weeks` vem do `StatementImport`, que o calcula com `importWeeks` (de
`services/imports.ts`) a cada mudança no rascunho: a semana acompanha a data
editada e as linhas marcadas, e é a mesma que o `commitImport` grava.

### `AiSettingsScreen` (Configurações de IA)

`props: { compartmentId, onBack }`

Aberta pelo botão do topo. Cabeçalho de subpágina com voltar e duas abas:
"Provedor e credenciais" (a fila de modelos no `AiModelChain`, com o aviso de
chave que não abriu) e "Instruções", com dois cards: "Instruções para
organizar os gastos" (`instructions.categorize`, usado na importação) e
"Instruções para a análise do mês" (`instructions.analysis`, usado na Análise
de IA), cada um com o próprio "Restaurar padrão sugerido". Ações: "Remover" (com
`ConfirmModal`), "Testar" (`testAiChain`, mostra quem respondeu) e "Salvar"
(`saveAiSettings`, com a chave da sessão). Enquanto não há mudança na tela, ela
acompanha o que está gravado.

### `AiModelChain`

`props: { chain, health, onChange }`

Editor da fila: um cartão `.ai-model` por modelo, numerado ("Modelo
principal", "Modelo N (reserva)"), com provedor, modelo (`AiModelSelect`,
interno: "Nome customizado", "Padrão do provedor" e a lista consultada ao vivo
com a chave digitada, ou o catálogo embutido) e chave de API (no Ollama, o
endereço). Reserva do mesmo provedor de um item anterior mostra "Chave já
preenchida no modelo N" com "Usar outra chave". Item em quarentena mostra o
motivo. "Adicionar modelo reserva" até seis.

### `ManageScreen` (aba Gerenciar)

`props: { compartmentId, currentMonth, fixedExpenses, categories, origins, monthlyIncome, monthData }`

Primeira seção: **renda mensal líquida**, a configuração principal do
compartimento. O valor é editável no lugar (`EditableMoney` dentro dos totais da
seção) e salvo por `setMonthlyIncome`, ao lado da **renda extra do mês**
(`month.extraIncome`, salva por `setExtraIncome` no mês corrente, desligada
quando ele não está aberto, zero em todo mês novo), do previsto de gastos
(valor dos fixos mais o ideal das categorias) e da sobra prevista, que já conta
a renda extra. Erro ao salvar a renda extra aparece embaixo dos totais.

Depois vêm o cadastro de gastos fixos (com modal completo: nome, descrição,
valor, origem e parcela; a lista mostra o selo da origem ao lado do nome, o
`PlanBadge` quando o fixo é de planejamento, e não tem mais campo de ideal,
porque o valor do fixo já é o previsto) e o de
categorias (nome editável, ideal editável, reordenação com as setas, "tornar
padrão" e remoção). Mostra totais de cadastro por seção. O gasto fixo de
planejamento aparece na lista sem lápis, sem remoção e com o valor só para
leitura, com a nota "Gerenciado na aba Planejamento": ele espelha o plano, e
qualquer mudança passa por lá. A quarta seção, de
origens do gasto (com o gasto ideal do mês de cada uma), é delegada ao
`ManageOrigins`, e a última, de limpeza dos gastos variáveis do mês, ao
`ClearMonthExpenses`.

### `PlanningScreen` (aba Planejamento)

`props: { compartmentId, currentMonth, fixedExpenses, origins, monthData }`

Projeções no tempo do que se guarda por mês. Assina os planos com `usePlans` e
guarda em estado a subpágina aberta (`Page`: lista, formulário ou
visualização, com o id do plano), porque não há router.

- **Lista** (página inicial da aba): o card "Novo planejamento" com os dois
  tipos (`.plan-kind-option`: "Quanto vou juntar" e "Quanto guardar por mês") e
  o card "Seus planejamentos", uma linha por plano com o tipo, o selo "em
  curso" (está nos gastos fixos) ou "concluído" (esteve e terminou), o número
  que responde a pergunta do plano (valor no fim do prazo ou valor por mês) e,
  em vermelho, o novo fim quando o prazo foi prorrogado.
- **Formulário** e **visualização**: `PlanForm` e `PlanView`, abaixo.

O vínculo com o mês sai do cadastro de gastos fixos recebido em
`fixedExpenses` (o fixo ativo com `planId` igual ao do plano), e a situação do
mês em aberto sai da linha desse fixo em `monthData.fixedEntries`: pulada ou
paga em parte no Pagamento, ela já muda a projeção. Depois de salvar,
um recado de 2,5 segundos diz o que aconteceu com o gasto fixo de planejamento
(atualizado ou retirado do mês). Plano que some da assinatura (excluído em outro
aparelho) leva de volta à lista.

### `PlanForm` (subpágina)

`props: { compartmentId, currentMonth, kind, initial, linked, line, onSaved, onCancel }`

Criação e edição de um plano. Campos: nome, valor mensal (no "quanto vou
juntar") ou meta (no "quanto guardar por mês"), prazo com a unidade (meses ou
anos), primeiro mês (setas, como a navegação de mês) e o valor que já está
guardado. O rendimento fica na seção recolhível `.plan-collapse`, fechada em um
plano novo: tipo (sem rendimento, taxa ao ano ou percentual do CDI), as taxas
em `RateField` (interno, digitado pelos dígitos como o valor em dinheiro, com o
símbolo fora do input para o apagar funcionar) e a caixa de imposto de renda. O
resultado aparece ao vivo abaixo do formulário, no `PlanSummary`. Salva com
`addPlan` ou `savePlan` e devolve em `onSaved` o id e o que aconteceu com o
gasto fixo de planejamento.

Com o plano em curso (`linked`), o primeiro mês fica travado, porque o
histórico dos meses está preso a ele, e a prévia usa a conta em curso
(`projectPlanForMonth`, com a `line` do mês em aberto), mostrando o que salvar
produz de fato.

### `PlanView` (subpágina)

`props: { compartmentId, currentMonth, plan, linked, line, origins, notice, onBack, onEdit, onRemoved }`

Visualização do plano, nesta ordem: a situação do plano em curso ou concluído
(`.plan-progress`: desde quando está nos gastos fixos, quantos meses foram
pulados ou pagos em parte, em vermelho, e quanto o prazo foi prorrogado), o
resultado (`PlanSummary`), o gráfico (`PlanChart`), o card "Gasto fixo de
planejamento" e a listagem "Mês a mês", agrupada por ano em blocos recolhíveis
(abre o ano do mês em aberto). Na listagem, cada mês que já aconteceu mostra o
que foi pago; pulado e parcial vêm em vermelho com o selo `.badge.miss`, o mês
em aberto tem o selo "atual" e os meses acrescentados no fim, "mês extra". No
rodapé, editar e excluir (`ConfirmModal`).

A conta é `projectPlanForMonth` (`services/months.ts`): a planejada enquanto o
plano não entrou nos gastos fixos, a em curso depois disso.

O card "Gasto fixo de planejamento" mostra, conforme o caso: o botão "Incluir
no gasto fixo" (abre o `IncludeModal`, interno, com a escolha da origem e o
aviso de que o primeiro mês passa a ser o mês em aberto), que é a única forma de
o plano mexer no mês e fica disponível sempre que o plano não está em curso (no
concluído, como "Incluir no gasto fixo de novo"); o gasto fixo já incluído (valor,
parcela, meses que faltam, origem e, em vermelho, se o mês em aberto foi pulado
ou pago em parte no Pagamento), com "Tirar dos gastos fixos"; o aviso de que o
gasto fixo ficou diferente do plano (sincronização que não chegou ao banco ou
mês de referência movido), com "Atualizar o gasto fixo"; ou o aviso de que não
há valor mensal a guardar (o valor já guardado alcança a meta).

### `PlanChart`

`props: { months, showDeposited }`

Gráfico da projeção. Os meses pulados ou pagos em parte ganham um traço
vermelho na base (`.plan-chart-miss`), e a leitura diz "pulado" ou "pago em
parte" quando o mês na mira é um deles. O traçado é um SVG esticado para a caixa
(`preserveAspectRatio="none"`, linhas com `vector-effect: non-scaling-stroke`) e
o texto é HTML por cima, para não deformar nem encolher em 360px. A leitura
acima do gráfico é também a legenda: sem toque, mostra o fim do prazo; tocar,
passar o mouse ou usar as setas, Home e End marca o mês na mira. No toque a
leitura fica no mês tocado (o `pointerleave` do dedo é ignorado). Com
`showDeposited` (plano com rendimento) aparece a linha do total depositado em
grafite; sem rendimento as duas linhas seriam a mesma.

### `PlanSummary`

`props: { kind, projection, targetAmount, durationMonths, durationUnit, incomeTax }`

Resultado do plano: o número em destaque (`.plan-hero`: valor no fim do prazo,
líquido quando o imposto está ligado, ou valor por mês) e a composição em
`.totals-grid` (total depositado, rendimento bruto, imposto, saldo). Usado pela
prévia do `PlanForm` e pelo `PlanView`, para os dois nunca mostrarem contas
diferentes. O arquivo também exporta `PLAN_KIND_TEXT`, o título, a explicação e
o selo de cada tipo de plano.

### `PlanBadge`

`props: { current?, total? }`

Selo do gasto fixo de planejamento ("planejamento · faltam 9 meses"), usado nas
três listas de gasto fixo: tela Gerenciar, aba Pagamento e subaba Fixos do
histórico. Fica ao lado do selo da parcela, que continua o mesmo de qualquer
gasto parcelado.

## 4.2 Componentes reutilizáveis

### `components/shared.tsx`

| Componente | Assinatura resumida | Quando usar |
|---|---|---|
| `ConfirmModal` | `{ title, children, confirmLabel, cancelLabel?, busy?, danger?, confirmDisabled?, onConfirm, onCancel }` | qualquer confirmação ou formulário em modal. É a base do `FixedExpenseModal`. `danger` troca o botão de confirmar pelo `.btn.danger` (ação destrutiva); `confirmDisabled` o mantém desligado, como na segunda confirmação da limpeza do mês, até a palavra ser digitada |
| `MoneyInput` | `{ valueCents, onChange, placeholder?, big?, autoFocus?, id? }` | entrada de valor em centavos, sempre formatada enquanto digita |
| `EditableMoney` | `{ valueCents, onSave, disabled?, muted? }` | valor que vira input ao toque e salva no blur ou Enter |
| `EditableText` | `{ value, onSave, disabled?, placeholder?, allowEmpty? }` | texto que vira input ao toque; vazio cancela, a menos que `allowEmpty` (usado na descrição do lançamento, que pode ser apagada). `placeholder` é o texto exibido quando o valor está vazio |
| `ProgressBar` | `{ ratio, danger?, parts? }` | barra de progresso; passa de 1 fica com a classe `over`. Com `parts` (`{ key, ratio, tone }`, tom `gold` ou `silver`) o preenchimento sai dividido em faixas, que é como o resumo do mês separa fixos de variáveis; no excesso as faixas encolhem para caber e o aviso vira o contorno terracota do trilho |
| `BrandMark` | `{ big? }` | marca do app, igual ao ícone do PWA. Use sempre este componente em vez de desenhar a marca de novo |

Esses componentes não conhecem domínio: recebem valores e devolvem eventos.
Mantenha assim.

**Campo com moldura.** `input` e `select` não aceitam pseudo-elemento, e é o
`::before` que desenha o miolo escuro dentro da moldura de ouro. Por isso todo
campo vai dentro de um invólucro: `<span className="field"><input …/></span>`
(com `plate` na placa de valor e `inline` na edição em tabela), e o status usa
`<span className="status-frame st-…"><select …/></span>`. Ao criar um campo
novo, use o invólucro em vez de estilizar o controle direto. Ver
[03-identidade-visual.md](03-identidade-visual.md), seção 3.5.

### `components/AddStatsCard.tsx`

`props: { compartmentId, currentMonth, categories, origins, data, prefs, onPrefsChange }`

Card de estatísticas da aba Adicionar, em um card só com três abas:

- **Resumo do mês** (padrão): o `MonthSummaryCard` no modo `embedded`;
- **Gasto por Categoria, Semana N**: seletor da categoria acompanhada e, para
  ela, restante da semana e do mês com as barras;
- **Gasto por Origem, Semana N**: o mesmo para a origem acompanhada. O gasto do
  mês é o total da aba Pagamento (fixos da origem mais lançamentos), e a semana
  conta só os lançamentos, porque gasto fixo é do mês inteiro; quando a origem
  tem fixos, uma linha abaixo das barras explica a diferença. A aba some quando
  não há origem cadastrada, e a leitura cai no resumo.

Fora das abas ficam o título com a semana corrente, o botão "Virar semana" (com
confirmação, em `ConfirmModal` irmão do card) e o aviso de domingo: o lembrete
de virar a semana não pode depender de o usuário estar na aba certa.

A aba aberta e o que cada uma acompanha vêm de `prefs` e voltam por
`onPrefsChange`, que o `App` grava no compartimento com `setViewPrefs`: a tela
reabre como o usuário deixou, em qualquer aparelho. O bloco de restante da
semana e do mês é o mesmo para categoria e origem (`AcompanhamentoRows`,
interno), porque os dois comparam gasto contra ideal.

### `components/MonthSummaryCard.tsx`

`props: { viewMonth, data, embedded? }`

Card "Resumo do mês": uma linha só, a do mês visualizado, com gasto,
referência, percentual, barra e a linha de detalhe com fixos, variáveis e o
restante (ou o quanto passou, em vermelho).

A referência é a **renda do mês** (`monthIncome(month)`: a renda líquida mais a
renda extra do mês) quando ela está informada, e é isso que o título diz ("total gasto x renda"). É a renda que
responde "quanto sobrou": gasto fixo novo aumenta o gasto sem aumentar a renda,
então o restante cai na hora. Sem renda informada, a referência volta a ser o
ideal planejado (soma dos valores dos fixos mais o ideal das categorias) e o
título volta a dizer "total gasto x ideal".

A barra é dividida em duas faixas, ouro para os fixos e prata para os variáveis,
e a linha de detalhe abaixo é a legenda das duas cores.

Mês fechado usa os totais gravados e a renda gravada no próprio mês; o mês em
aberto é calculado ao vivo. Reutilizado pela aba Estatísticas (como card) e
pelo `AddStatsCard` (com `embedded`, que devolve só o conteúdo, sem o card e sem
o título, porque card dentro de card teria moldura dobrada). Se precisar dele em
outro lugar, reutilize em vez de copiar.

### `components/ExpenseHistory.tsx`

`props: { compartmentId, ym, data, categories, origins }`

Histórico do mês exibido na aba Adicionar, com duas subabas: **Variáveis**
(padrão, do dia mais recente para o mais antigo e, dentro do dia, do cadastro
mais recente para o mais antigo, pelo `addedAt`, em `historyOrder`) e
**Fixos**. Tem barra
de busca (sem acento e sem caixa, cobrindo também o nome da origem nas duas
subabas) e, na aba de variáveis, filtros de categoria, origem e faixa de data.
Na subaba de fixos o selo da origem aparece ao lado do status, sem botão de
troca: a origem do gasto fixo vem do cadastro e muda na aba Gerenciar. O gasto
fixo de planejamento ganha também o `PlanBadge`. Lançamento que veio de fatura
importada (`importKey`) ganha o selo "fatura" na subaba de variáveis.

**Edição do lançamento.** Cada linha de variável tem dois botões: o lápis abre o
`ExpenseEditModal` (arquivo próprio, ao lado), com descrição, valor, data do
gasto, semana, categoria e origem em um formulário só; o X abre a confirmação de
exclusão. Os
selos de categoria e de origem são apenas leitura, e um lançamento sem origem
mostra o selo apagado "sem origem". A data só vai para o patch quando muda de
dia, levando a hora original junto; a semana tem campo próprio e só vai para o
patch quando muda. Editar não mexe no `addedAt`, então o lançamento editado
continua no mesmo lugar dentro do dia.

**Reclassificação em lote.** O botão de seleção na barra de busca liga o modo de
lote: cada item ganha uma caixa de marcação (`.check-box`), os botões de editar e
excluir saem das linhas, a barra `.bulk-bar` mostra o contador com "Selecionar
todos" e o `ReclassifyModal` aplica a troca de categoria e de origem a todos os
marcados de uma vez, com a opção "Manter a atual" em cada campo. A seleção
considera apenas o que está visível: filtrar depois de marcar não deixa um
lançamento fora da tela ser alterado sem querer.

Na subaba de fixos, valor e descrição da linha do mês seguem editáveis no lugar
(`EditableMoney` e `EditableText`), porque ali o cadastro é que manda. O gasto
fixo de planejamento é a exceção: só leitura e sem remoção, com o valor
efetivamente guardado (`fixedEntryAmount`) e a nota "Gerenciado na aba
Planejamento". A remoção
passa por `ConfirmModal`: lançamento variável é excluído de verdade, gasto fixo
usa `removeFixedExpense` (sai do mês e dos próximos, porque uma linha apagada
sozinha voltaria na próxima reconciliação de `ensureMonth`). Edição só é liberada
com o mês em aberto.

### `components/ExpenseEditModal.tsx`

`props: { expense, categories, origins, currentWeek, busy, saveError, onConfirm, onCancel }`

Modal de edição completa de um lançamento variável: descrição, valor, data do
gasto, semana do mês, categoria e origem, com um botão de salvar. O seletor de
semana lista as quatro e marca a corrente com "(atual)"; ele existe porque a
semana é contada pelo usuário, então um gasto lançado antes de virar a semana
cai na anterior e precisa de conserto. Categoria ou origem que saiu
do cadastro continua na lista enquanto o lançamento a usa, senão salvar qualquer
campo trocaria a classificação dele. Devolve em `onConfirm` o patch do
`updateVariableExpense`, com `date` presente só quando o dia muda e `week` só
quando a semana muda.

Saiu do `ExpenseHistory` para arquivo próprio quando o histórico passou de 790
linhas (ver [10-manutencao-e-granularidade.md](10-manutencao-e-granularidade.md),
seção 10.2).

### `components/ClearMonthExpenses.tsx`

`props: { compartmentId, currentMonth, monthOpen, expenses }`

Seção "Limpar gastos variáveis do mês" da tela Gerenciar: quantidade e total
dos lançamentos do mês, o botão "Limpar gastos do mês" (`.btn.danger`,
desligado sem lançamentos ou com o mês fechado) e a confirmação dupla, em dois
`ConfirmModal` irmãos do card. O primeiro mostra o que sai (quantidade, mês e
total) e o segundo só libera "Apagar N lançamentos" depois que `APAGAR` é
digitado. Chama `clearVariableExpenses` e mostra o resultado no card
(`.flash.clear-flash`); erro de gravação fica no segundo modal.

### `components/ManageOrigins.tsx`

`props: { compartmentId, currentMonth, origins }`

Seção "Origens do gasto" da tela Gerenciar mais o modal de criação e edição
(nome, gasto ideal do mês, grade de ícones e fileira de tons, com prévia). A
lista mostra o ideal de cada origem, editável no lugar, e o total dos ideais na
seção. A primeira origem criada já nasce como padrão. Criar, renomear, mudar o
ideal e remover refletem na linha do mês em aberto (é ela que a aba Pagamento
lista), daí o `currentMonth` nas props. Modais ficam fora do `.card` de propósito: `clip-path`
recorta até descendente `position: fixed`.

### `components/OriginIcon.tsx`

`props: { icon?, color?, size? }`

Glifo da origem no tom escolhido, mais os catálogos `ORIGIN_ICON_LABELS`,
`ORIGIN_COLOR_LABELS`, `ORIGIN_ICON_OPTIONS` e `ORIGIN_COLOR_OPTIONS`. As
chaves ficam em `types.ts` e o desenho do lucide-react correspondente fica aqui,
então trocar um ícone não mexe em dado gravado. Sem ícone conhecido (origem
removida do cadastro), cai na carteira em ouro.

### `components/StatsView.tsx`

`props: { viewMonth, data }`

Subtela de estatísticas: o resumo do mês, o uso por categoria no mês visualizado
(com selo "ignorado" quando a categoria está fora da soma), o uso por origem no
mesmo formato (gasto contra o ideal da origem, com o mesmo selo "ignorado") e as
quatro semanas do próprio mês, cada uma com o gasto contra o ideal semanal e o
selo "atual" na semana corrente, quando o mês está em aberto.

O gasto da origem é o mesmo total da aba Pagamento (fixos mais variáveis dela),
para as duas telas não discordarem. Mês fechado antes de `byOrigin` existir não
tem a lista, e a seção diz isso em vez de fingir um mês sem origens.

### `components/AiAnalysisView.tsx`

`props: { compartmentId, viewMonth, data, origins, onOpenAiSettings }`

Subaba Análise de IA das Estatísticas, para o mês visualizado (aberto ou
fechado). Calcula as métricas ao vivo (`computeInsights` com o
`useAnalysisContext`), assina a análise gravada (`useAiAnalysis`) e compara a
assinatura dos dados (`sha256Hex(dataSignature(...))`) com a da análise para
saber se ela ficou para trás. O `origins` (cadastro) diz quais origens têm o
ícone de investimento: o gasto fixo pago por uma delas conta como dinheiro
guardado. Mostra, nesta ordem:

- cabeçalho "Análise de {mês}" com o modelo e o dia em que foi gerada, o aviso
  de que os lançamentos mudaram, e o botão "Gerar análise do mês",
  "Atualizar análise" (desatualizada, botão primário) ou "Refazer análise".
  Sem IA, o atalho "configurar IA"; mês sem gasto e sem renda, o aviso;
- os quatro indicadores (`KpiRow`, interno): gasto projetado (ou do mês) com a
  diferença para a média, taxa de poupança contra a referência de 20% (com o
  valor guardado em planejamentos e investimentos), sobra projetada (com a
  renda, marcada "com extra" quando o mês tem renda extra) e parcelas no mês. Com análise gravada, os números são os do
  retrato gravado, para o texto e os indicadores falarem da mesma coisa;
- o corpo (`AnalysisBody`, interno): o resumo com o selo do tom, os destaques,
  os gráficos escolhidos pela IA (no `AnalysisChartGrid`), as recomendações (com a economia mensal
  estimada somada), as previsões, as comparações e o rodapé com as
  referências e o aviso de que não é recomendação de investimento.

A geração roda um mês por vez (`runningYm`): trocar de mês no meio não mistura
o resultado, e o erro fica preso ao mês em que aconteceu. Ver
[12-analise-de-ia.md](12-analise-de-ia.md).

### `components/AnalysisChart.tsx` e `components/analysisSpecs.ts`

`AnalysisChart` (`props: { kind, title, caption, data }`) é o card de um
gráfico da análise: título e comentário da IA, o desenho e o botão "Ver
tabela" / "Ver gráfico", que troca o desenho pela tabela equivalente. O
`buildSpec(kind, data)` de `analysisSpecs.ts` transforma o retrato do mês na
forma do gráfico (barras, rosca, divergente, segmentos, colunas ou linhas), com
rótulos, séries e tabela; os desenhos são internos do `AnalysisChart`
(`BarsChart`, `PieChart`, `DivergingChart`, `SegmentsChart`, `ColumnsChart`,
`LinesChart`), com a leitura por toque ou teclado (`useActive` e `Readout`) nas
colunas e nas linhas. A rosca (`PieChart`) tem o total no miolo e a legenda em
botões: tocar uma fatia ou um item fixa o realce (as outras fatias apagam e o
miolo mostra o valor e a fatia dela), e o mouse realça de passagem sem mexer
no que foi fixado. Colunas e linhas reaproveitam as peças do `PlanChart`
(`.plan-chart-*`) e a escala de `utils/chart.ts`. O catálogo está em
[12-analise-de-ia.md](12-analise-de-ia.md), seção 12.6.

### `components/AnalysisChartGrid.tsx`

`AnalysisChartGrid` (`props: { charts, data }`) monta os cards de gráfico. No
celular, um embaixo do outro, na ordem da IA. A partir de 960px, duas colunas
independentes: cada card vai para o pé da coluna mais curta, na ordem da IA,
pela altura medida (`offsetHeight`) com a largura da coluna. Assim os dois
primeiros ficam lado a lado no topo e nenhum card deixa vão embaixo de si,
como deixava a grade de linhas. A distribuição só é refeita quando a lista
muda, quando a largura da área muda e quando as fontes terminam de carregar:
abrir a tabela de um gráfico faz o card crescer na própria coluna, sem pular
para a outra no meio da leitura. Gráfico sem dados (`buildSpec` nulo) fica de
fora.

### `StatusSelect` (interno do `MonthScreen`)

Select em formato de pílula com as opções de `ENTRY_STATUSES` e a classe de cor
correspondente, lida do mapa `STATUS_CLASS` de `types.ts`. O componente não é
exportado; se outra tela precisar dele, mova para `shared.tsx` em vez de
duplicar. Quem só precisa da cor (como o selo de status do `ExpenseHistory`)
usa o `STATUS_CLASS` direto.

## 4.3 Hooks

Os de dados ficam em
[`src/hooks/useMonthData.ts`](../src/hooks/useMonthData.ts).

| Hook | Retorno | O que assina |
|---|---|---|
| `useMonthData(compartmentId, ym)` | `{ loading, month, fixedEntries, categoryEntries, originEntries, expenses }` | documento do mês e as quatro subcoleções, em tempo real |
| `useConfig(compartmentId)` | `{ fixedExpenses, categories, origins, monthlyIncome }` | cadastros do compartimento, já filtrados por `active` e ordenados, mais a renda mensal líquida (documento do compartimento) |
| `usePlans(compartmentId)` | `{ loading, plans }` | planejamentos ativos, do mais recente para o mais antigo. Fica fora do `useConfig` porque só a aba Planejamento usa, e as outras telas não precisam manter a assinatura aberta |
| `useAiConfig(compartmentId)` | `{ loading, config }` | `settings/ai`, entregue aberto (`openAiSettings`, chaves decifradas com `compartmentSecret`). Sem documento, a configuração vazia |
| `useAiAnalysis(compartmentId, ym)` | `{ loading, stored }` | `aiAnalyses/{ym}`, lido por `readStoredAnalysis`. Sem documento, de versão antiga ou com erro de leitura, `stored` é `null` |
| `useAnalysisContext(compartmentId, ym)` | `{ loading, context }` | não assina: lê uma vez (`loadAnalysisContext`) os seis meses fechados anteriores e os lançamentos do mês anterior, porque o passado não muda com a tela aberta. Em erro, contexto vazio |

O `useAiConfig` passa pelo `useSecretSettings` interno: a decifragem é
assíncrona, e um snapshot antigo que termine depois do novo é descartado.

`useKeyboardInset`, em
[`src/hooks/useKeyboardInset.ts`](../src/hooks/useKeyboardInset.ts), não devolve
nada: chamado uma vez no `App`, ele acompanha o `visualViewport` e mantém em
`--keyboard-inset` a altura que o teclado virtual cobre da base da janela, que é
o que apoia a `.navbar` na borda visível. O motivo está em
[08-responsividade-mobile.md](08-responsividade-mobile.md), seção 8.2.1.

`useConfig` ordena categorias e origens por `sortOrder ?? createdAt`, que é a
ordem exibida nos chips e na tela Gerenciar. Fixos vêm ordenados por nome. A
renda vem por assinatura, e não da sessão guardada, para a tela Gerenciar
mostrar na hora o que foi salvo em outro aparelho.

## 4.4 Serviços disponíveis

Antes de escrever uma escrita nova, confira se ela já existe.

### `services/compartments.ts`

`slugify`, `compartmentRef`, `fetchCompartment`, `openCompartment` (devolve
`ok`, `not-found` ou `wrong-password`), `createCompartment` (já cria a categoria
padrão "Avulso"), `setViewPrefs` (grava um patch de `ViewPrefs`: a categoria e a
origem acompanhadas e a aba aberta no card de estatísticas da aba Adicionar) e
`setMonthlyIncome` (grava a renda no cadastro e reflete no mês corrente em
aberto; mês fechado fica com a renda que tinha).

### `services/session.ts`

`saveSession`, `clearSession`, `restoreSession`, `unlockSecrets` (deriva da
senha a chave dos segredos e a guarda em memória; roda no login e na
restauração) e `compartmentSecret` (a chave, ou null).

### `services/months.ts`

`monthRef`, `fixedEntriesCol`, `categoryEntriesCol`, `originEntriesCol`,
`expensesCol`, `importedItemsCol` (registro de importação; mora aqui, com as
outras coleções, para `expenses.ts` e `imports.ts` usarem sem import
circular), `isMonthOpen`, `fixedEntryAmount` (quanto a linha de gasto fixo
tira do mês: no de planejamento, "Sem gasto" é zero e o pago parcial é o
`paidAmount`), `planRecordOf` (o planejado e o guardado do mês, a partir da
linha do gasto fixo de planejamento), `projectPlanForMonth` (a projeção do
plano vista do mês em aberto: planejada ou em curso, com a linha do mês),
`ensureMonth` (cria o mês já com a renda copiada
do cadastro), `setOpenMonth` (move o conteúdo do
mês em aberto para outro mês e troca a referência), `computeTotals` (recebe
também as linhas de origem, porque origem ignorada tira do gasto tudo que saiu
dela, e devolve o uso por categoria e por origem, usando `fixedEntryAmount` nos
fixos), `closeMonth` (antes de avançar as parcelas, grava no plano em curso o
mês que fechou e acerta as parcelas e o valor do próximo mês do gasto fixo de
planejamento), `monthWeek` (semana corrente do mês, 1 quando o campo não
existe), `setCurrentWeek` (vira a semana e marca quando isso aconteceu),
`monthIncome` (renda do mês para as contas: `income` mais `extraIncome`) e
`setExtraIncome` (grava a renda extra no mês aberto).

### `services/origins.ts`

`originsCol`, `addOrigin`, `saveOrigin`, `updateOrigin`, `moveOrigin`,
`setDefaultOrigin`, `removeOrigin` (desativa; o histórico segue com o nome
gravado no lançamento). `addOrigin`, `saveOrigin` e `removeOrigin` recebem o
`currentMonth` e mantêm a linha `originEntries` do mês em aberto em dia (nome e
gasto ideal); a remoção só apaga a linha quando nada saiu daquela origem no
mês. O `OriginInput` leva nome, ícone, cor e `idealAmount`.

### `services/expenses.ts`

Lançamentos: `addVariableExpense` (aceita `originId` e `originName`, e grava o
`addedAt` do cadastro), `updateVariableExpense` (valor, descrição,
classificação, data e semana; não toca no `addedAt`), `updateVariableExpenses` (mesma classificação em
vários lançamentos, em `writeBatch` de até 400 por vez), `deleteVariableExpense`,
`clearVariableExpenses` (apaga todos os lançamentos do mês em aberto e os
registros de compra à vista ignorada nas importações do mês, em lotes de até
400; devolve `ClearMonthResult` com as duas contagens).
Gastos fixos: `addFixedExpense` (devolve o id) e `saveFixedExpense` (gravam o
cadastro completo, origem inclusive, e refletem na linha do mês em aberto),
`updateFixedExpense`, `removeFixedExpense`. O `planId` do `FixedExpenseInput` é
a exceção ao "cadastro completo": ausente em uma edição, a chave não é tocada,
porque o modal da tela Gerenciar e a edição no lugar não conhecem o plano e
desfariam o vínculo a cada ajuste.
Categorias: `addCategory`, `updateCategory`, `renameCategory`,
`saveCategoryIdeal`, `moveCategory`, `setDefaultCategory`, `removeCategory`.
Linhas do mês: `updateFixedEntry`, `updateCategoryEntry`, `setOriginStatus`
(status da origem mais o mesmo status nos gastos fixos dela, em um `writeBatch`)
e `setOriginIdeal` (só o ideal do mês da origem). Os dois gravam a linha da
origem inteira, porque ela pode ainda não existir.

### `services/plans.ts`

`plansCol`, `addPlan`, `savePlan` (grava o plano e, se ele está nos gastos
fixos, chama `setPlanFixedExpense`; devolve `'none'`, `'updated'` ou
`'removed'`), `planMonthSchedule` (parcela, total de parcelas e valor planejado
do mês em aberto, a partir de uma projeção), `setPlanFixedExpense` (leva nome,
valor do mês e parcelas do plano em curso para o gasto fixo de planejamento,
lendo a linha do mês em aberto; tira dos gastos fixos quando o mês saiu do
prazo ou não há valor a guardar), `syncPlanFixedExpenses` (o mesmo para as
linhas que a aba Pagamento acabou de mudar), `addPlanFixedExpense` (inclui o
plano no gasto fixo: move `startMonth` para o mês em aberto, que vira a
parcela 1, e recomeça o acompanhamento em `trackedFrom`),
`removePlanFixedExpense` (tira dos gastos fixos e descarta o acompanhamento) e
`removePlan` (desativa o plano e tira o gasto fixo dele). O `PlanInput` é o
que o formulário edita, sem `id`, `active`, `createdAt` e o acompanhamento
(`PlanTracking`: `trackedFrom` e `progress`), que só os serviços e a virada
gravam.

### `services/imports.ts`

`prepareImport` (rascunho da revisão: tira o que já está no
registro e ainda existe no app, já que a compra importada cujo lançamento foi
excluído, ou cujo gasto fixo foi removido, volta como nova; sugere categoria pelo histórico e pela categoria do banco, e marca
como cópia, desmarcada, a compra com a mesma data e o mesmo valor de um
lançamento dos últimos três meses do app ou com o mesmo valor e parcelas de um
gasto fixo parcelado; na leitura por imagem recebe também os repetidos entre
imagens e a origem sugerida de cada compra) e `commitImport` (grava
lançamentos, fixos parcelados, categorias novas e o registro de cada compra,
no mesmo lote, com a origem própria da linha quando ela existe; a repetida
entre imagens desmarcada não vai para o registro). Tipos `DraftRow`,
`CopyMatch`, `ImportDraft`, `SuggestionSource` e `CommitResult`.

### `services/importExisting.ts`

O que já está no app, usado só pelo `prepareImport`: `existingPools` (lê o mês
anterior e o retrasado e o cadastro de gastos fixos, e devolve as filas de
cópia, `CopyPool`, mais os ids que ainda existem, `LiveIds`), `copyKey` (data e
valor, ou valor e parcelas), `completeLive` (lê por id os lançamentos de meses
mais antigos que o registro cita), `stillInApp` (o registro de compra
importada só vale enquanto o lançamento, ou o gasto fixo ativo, existe; o de
compra ignorada vale sempre) e `IN_LIMIT` (30, o teto do filtro `in`).

### `services/aiImages.ts`

`readImagesWithAi` (lê as imagens em grupos de 4 e devolve um
`ParsedStatement` de formato `images`, as origens sugeridas e as imagens sem
gasto), `findImageRepeats` (comparação exata mais a IA, com o que fica sendo o
da primeira imagem) e `repeatMatches` (o "repete ..." da revisão). Tipos
`ImageForAi`, `ImageReadInput`, `ImageReadResult`, `ImageReadProgress` e
`RepeatsResult`.

### `services/ai.ts`

`aiSettingsRef`, `DEFAULT_AI_INSTRUCTIONS`, `EMPTY_AI_CONFIG`,
`openAiSettings`, `saveAiSettings`, `removeAiSettings`, `testAiChain`,
`categorizeWithAi` (prompt, validação, repetição e prazo), `withRetries` e
`withDeadline` (usados também pela leitura de imagens e pela análise). Tipos
`AiConfig`, `CategorizeInput` e `AiSuggestion`.

### `services/insights.ts`

`computeInsights(source)` (as métricas do mês: projeção, taxa de poupança,
parcelas, categorias contra a média, semanas, dias da semana, faixas de
valor, gastos pequenos, estabelecimentos, recorrentes, histórico),
`dataSignature` (assinatura dos dados que diz se a análise ficou para trás),
`budgetSplit` (a regra 50/30/20 com a classificação da IA) e
`SMALL_EXPENSE_MAX`. Tipos `AnalysisSource`, `HistoryMonth`, `MonthInsights`,
`CategoryInsight`, `FixedInsight`, `RangeInsight`, `BudgetClassification` e
`BudgetSplit`. Conta pura: não lê nem grava nada.

### `services/aiAnalysis.ts`

`runAiAnalysis` (prompt, validação, limpeza do texto e escolha dos gráficos),
`saveAiAnalysis`, `readStoredAnalysis`, `aiAnalysisRef`,
`loadAnalysisContext`, `availableCharts` e as listas `CHART_KINDS`,
`ANALYSIS_TONES` e `PRIORITIES`. Tipos `AiAnalysis`, `StoredAnalysis`,
`AnalysisContext`, `ChartKind`, `AnalysisTone` e `Priority`.

### `services/aiProviders.ts`

`runCompletion` (texto, ou texto e imagens em `ChatPart`, com `timeoutMs`
opcional), `resolveAiChain`, `aiChainUsable`, `chainHealth`,
`listModels`, `parseJsonObject`, `providerMessage`, `isProviderError`, as
classes `AiProviderError` e `AiContentError` e as constantes
`AI_PROVIDER_LABEL`, `DEFAULT_AI_MODELS`, `AI_MODEL_CATALOG`,
`DEFAULT_OLLAMA_URL`, `MAX_AI_MODEL_CHAIN` e `CALL_TIMEOUT_MS`.

## 4.5 Utilitários

| Função | Arquivo | O que faz |
|---|---|---|
| `formatBRL(cents)` | `utils/money.ts` | centavos para "R$ 1.234,56" |
| `digitsToCents(text)` | `utils/money.ts` | lê só os dígitos digitados, com teto de R$ 999.999.999,99 |
| `monthKey(date?)` | `utils/dates.ts` | `YYYY-MM` |
| `nextMonthKey`, `prevMonthKey` | `utils/dates.ts` | navegação de mês |
| `addMonthsKey(key, n)`, `monthsBetween(from, to)` | `utils/dates.ts` | mês somado de n meses e distância em meses entre dois `YYYY-MM` |
| `monthShortLabel(key)` | `utils/dates.ts` | "out/26", para o eixo do gráfico |
| `formatBRLCompact(cents)` | `utils/money.ts` | "R$ 12 mil", só para eixo de gráfico |
| `projectPlan(plan)` | `utils/projection.ts` | projeção planejada mês a mês (depósito, rendimento, total depositado e saldo) mais os totais, o imposto e o líquido |
| `projectPlanInProgress(plan, track)` | `utils/projection.ts` | projeção do plano em curso: meses que aconteceram com o que foi guardado, o que faltou empurrado para meses extras no fim, e a situação de cada mês (`state`) |
| `monthlyDepositOf(plan)` | `utils/projection.ts` | valor mensal do plano; na meta, o menor depósito que chega lá, arredondado para cima |
| `annualRateOf`, `monthlyRateOf`, `incomeTaxRate` | `utils/projection.ts` | taxa efetiva ao ano (CDI pela taxa diária), taxa mensal equivalente e alíquota da tabela regressiva |
| `formatRate`, `digitsToRate` | `utils/projection.ts` | taxa em centésimos de ponto percentual para "10,65%" e leitura por dígitos |
| `formatDuration`, `formatPlanRate`, `remainingMonthsLabel` | `utils/projection.ts` | "3 anos", "110,00% do CDI" e "faltam 9 meses" |
| `monthLabel(key)` | `utils/dates.ts` | "Setembro de 2026" |
| `isSunday(date?)` | `utils/dates.ts` | domingo é quando o app sugere virar a semana |
| `dayKey(date?)` | `utils/dates.ts` | `YYYY-MM-DD` para o `input[type=date]` |
| `dateFromDayKey(key, time?)` | `utils/dates.ts` | `YYYY-MM-DD` para `Date` local, com a hora do relógio |
| `dayLabel(ms)`, `dayKeyLabel(key)` | `utils/dates.ts` | "21/08" |
| `dayKeyFullLabel(key)` | `utils/dates.ts` | "21/08/2026" |
| `writeErrorMessage(err)` | `utils/errors.ts` | mensagem legível para falha de gravação no Firestore (trata `permission-denied` e falta de conexão) |
| `sha256Hex`, `hashPassword` | `utils/crypto.ts` | hash da senha com o id como sal |
| `encryptText`, `decryptText` | `utils/crypto.ts` | AES-GCM com a chave do dispositivo |
| `deriveSecretKey`, `sealSecret`, `openSecret` | `utils/crypto.ts` | chave dos segredos derivada da senha (PBKDF2) e AES-GCM com ela |
| `parseCsv`, `detectDelimiter`, `decodeText`, `normalizeText` | `utils/csv.ts` | células com aspas e separador detectado, UTF-8 ou Windows-1252, texto sem acento e sem caixa |
| `parseAmountCents`, `parseDayKey` | `utils/csv.ts` | valor de banco em centavos com sinal; data de fatura em `YYYY-MM-DD` |
| `parseStatement`, `readStatementFile` | `utils/statement.ts` | fatura reconhecida pelo cabeçalho (Nubank, C6, genérico); CSV ou ZIP |
| `parseInstallment`, `splitTitleInstallment` | `utils/statement.ts` | parcela "2/3" da coluna ou do fim do título |
| `purchaseImportKey`, `installmentImportKey`, `occurrences` | `utils/statement.ts` | chaves que impedem a mesma compra de entrar duas vezes |
| `merchantKey`, `merchantHead`, `tidyTitle` | `utils/statement.ts` | estabelecimento para comparar com o histórico; descrição legível sem IA |
| `readZip`, `isZip`, `zipNeedsPassword`, `crc32` | `utils/zip.ts` | ZIP guardado ou deflate, com a criptografia tradicional e a senha do usuário |
| `listZipNames` | `utils/zip.ts` | nomes das entradas do ZIP, sem descompactar (para saber se é fatura ou imagens) |
| `isImageFile`, `isImageName`, `zipContent`, `readZipImages` | `utils/images.ts` | o anexo é imagem; o ZIP tem CSV, imagens ou nada (sem o lixo `__MACOSX`); as imagens de dentro do ZIP |
| `shrinkImage`, `blobToBase64` | `utils/images.ts` | JPEG de no máximo 1600 px respeitando a rotação da foto; conteúdo em base64 para o provedor |
| `niceStep`, `coord`, `axisTicks(max)` | `utils/chart.ts` | passo redondo do eixo, coordenada sem casas demais e as marcas do eixo y (usados pelo `PlanChart` e pelos gráficos da análise) |
