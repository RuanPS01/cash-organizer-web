# 6. Banco de dados e formato dos dados

Banco: **Cloud Firestore**, acessado direto pelo cliente. As regras de segurança
ficam no repositório `cash-organizer-functions`, não aqui.

## 6.1 Regras gerais de formato

| Regra | Detalhe |
|---|---|
| Dinheiro | inteiro em **centavos**. R$ 1.234,56 é gravado como `123456`. Nunca float |
| Taxa (rendimento do planejamento) | inteiro em **centésimos de ponto percentual**. 10,65% é gravado como `1065` e 110% do CDI como `11000`. Nunca float |
| Data e hora | número em milissegundos (`Date.now()` ou `date.getTime()`), nunca `Timestamp` do Firestore |
| Chave de mês | string `YYYY-MM`, usada como id do documento do mês |
| Chave de dia | string `YYYY-MM-DD` apenas na UI (`input[type=date]`), nunca persistida |
| Semana | inteiro de 1 a 4, contado pelo usuário (botão "Virar semana"), não pelo dia do mês. A exceção é o lançamento importado, que cai na semana da data da compra (`importWeeks`, ver 11) |
| Campo vazio | `null` ou chave ausente. **`undefined` faz o SDK rejeitar a escrita** |
| Ordenação de categoria | `sortOrder` numérico (fallback para `createdAt`) |
| Booleano de ciclo de vida | `active` no cadastro; remoção é desativação, não exclusão |

## 6.2 Árvore de coleções

```
compartments/{compartmentId}
  fixedExpenses/{fixedExpenseId}
  categories/{categoryId}
  origins/{originId}
  plans/{planId}
  settings/ai
  importedItems/{hash da chave}
  aiAnalyses/{YYYY-MM}
  months/{YYYY-MM}
    fixedEntries/{fixedExpenseId}
    categoryEntries/{categoryId}
    originEntries/{originId}
    expenses/{autoId}
```

O id do compartimento é o nome passado por `slugify` ("Casa Nova" vira
`casa-nova`), então o nome é único por definição. As linhas do mês reaproveitam o
id do cadastro correspondente, o que torna a reconciliação entre cadastro e mês
uma comparação direta de ids.

## 6.3 `compartments/{id}`

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | nome digitado, com trim |
| `passwordHash` | string | SHA-256 de `${id}::${senha}` em hexadecimal |
| `currentMonth` | string | `YYYY-MM` do mês em aberto |
| `weekCategoryId` | string ou null | categoria acompanhada no card de estatísticas da aba Adicionar. Fica aqui, e não no dispositivo, para a escolha valer em qualquer aparelho |
| `weekOriginId` | string ou null | origem acompanhada no mesmo card, pela mesma razão |
| `addStatsTab` | `'month'`, `'category'` ou `'origin'` | aba aberta no mesmo card; ausente vale `month`, o resumo do mês |
| `addMode` | `'manual'` ou `'import'` | modo da tela Adicionar (lançar à mão ou importar gastos); ausente vale `manual` |
| `monthlyIncome` | number | renda mensal líquida em centavos, editada na tela Gerenciar. Ausente (compartimento criado antes do campo) ou zero significa renda não informada. Cada mês guarda a própria cópia em `months/{ym}.income` |
| `createdAt` | number | ms |

A senha em texto puro nunca sai do dispositivo. O id entra como sal, então o
mesmo texto de senha em compartimentos diferentes gera hashes diferentes.

## 6.4 `fixedExpenses/{id}` (cadastro de gasto fixo)

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | com trim |
| `amount` | number | valor mensal em centavos. É também o previsto do mês: gasto fixo não tem gasto ideal separado |
| `description` | string | comentário livre, `''` quando vazio |
| `originId` | string ou null | origem escolhida no cadastro (coleção `origins`); `null` quando o gasto não tem origem |
| `originName` | string | denormalizado, mantém a listagem legível se a origem for renomeada ou removida |
| `installmentCurrent` | number ou null | parcela atual, começa em 1 |
| `installmentTotal` | number ou null | total de parcelas; `null` significa gasto sem parcelamento |
| `planId` | string ou null | plano que criou o gasto ("gasto fixo de planejamento"); `null` no gasto fixo comum e ausente no cadastrado antes do campo |
| `importKey` | string | chave da compra parcelada que veio de uma fatura importada (`p1\|título\|valor\|parcelas`); ausente no gasto fixo cadastrado à mão. Não vai para a linha do mês |
| `active` | boolean | `false` some dos próximos meses |
| `createdAt` | number | ms |

`normalizeFixedInput` em `services/expenses.ts` é quem garante o formato: faz
trim, grava a origem como `null` mais nome em branco quando não há escolha, e
zera as parcelas para `null` quando não há `installmentTotal`. O `planId` só
entra quando quem chama o informa: `addFixedExpense` grava `null` por padrão, e
uma edição sem o campo (modal da tela Gerenciar, edição no lugar) não toca na
chave, para não desfazer o vínculo com o plano.

O cadastro gravado antes de o gasto fixo perder o ideal próprio ainda carrega a
chave `idealAmount`. Ela não é mais lida nem escrita por lugar nenhum do app, e
continua aceita pelas regras do Firestore só para esses documentos antigos não
serem recusados em uma edição.

## 6.5 `categories/{id}` (cadastro de categoria variável)

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | com trim |
| `idealAmount` | number | gasto ideal do mês em centavos; o ideal semanal é este valor dividido por 4 |
| `isDefault` | boolean | só uma por compartimento; é a pré-selecionada e não pode ser removida |
| `sortOrder` | number | posição nos chips e na lista; ausente usa `createdAt` |
| `active` | boolean | `false` some dos próximos meses |
| `createdAt` | number | ms |

Todo compartimento nasce com a categoria "Avulso" como padrão. O papel de padrão
pode ser transferido para outra categoria com `setDefaultCategory`.

## 6.5.1 `origins/{id}` (cadastro de origem do gasto)

A origem diz de onde o dinheiro saiu ("Cartão C6 (Crédito)", "Pix ou Transf.",
"Cartão Nu"). No lançamento variável ela é o segundo eixo de classificação, ao
lado da categoria; no gasto fixo ela faz parte do cadastro e é copiada para a
linha do mês. O cadastro aqui é do compartimento; o que pertence ao mês são o
status e o gasto ideal, que ficam na linha `originEntries` (seção 6.7): é por
ela que a aba Pagamento acompanha o que já foi pago e qual era o planejado.

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | com trim |
| `idealAmount` | number | gasto ideal do mês para a origem, em centavos. Ausente na origem cadastrada antes do campo existir, e a leitura trata a ausência como zero |
| `icon` | `OriginIconKey` | chave do catálogo em [`types.ts`](../src/types.ts): `pix`, `transfer`, `card`, `cash`, `investment`, `autodebit`, `boleto` |
| `color` | `OriginColorKey` | tom do glifo: `gold`, `silver`, `graphite`, `copper`, `violet`, `teal`, `terracota` |
| `isDefault` | boolean | só uma por compartimento; é a pré-selecionada no novo gasto |
| `sortOrder` | number | posição nos chips e na lista; ausente usa `createdAt` |
| `active` | boolean | `false` some do seletor e dos filtros |
| `createdAt` | number | ms |

O `idealAmount` segue o modelo do ideal da categoria: vale para todo mês e é
copiado para a linha do mês, onde pode ser ajustado só naquele mês. Ele não
entra em `varIdeal` nem em `fixedIdeal`, porque origem e categoria são dois
eixos do mesmo dinheiro e somar os dois contaria cada real duas vezes.

A chave de ícone é gravada, não o desenho: trocar o glifo do lucide-react em
[`components/OriginIcon.tsx`](../src/components/OriginIcon.tsx) não exige migrar
dado. Compartimento nasce sem origem nenhuma; a primeira criada vira a padrão.
Origem criada com o mês em aberto já ganha a linha do mês; remover é desativar,
e os lançamentos antigos seguem com `originName`.

> **Coleção nova exige regra nova.** O Firestore nega tudo que não está
> explicitamente liberado, e as regras vivem em `cash-organizer-functions`. Sem
> o bloco `match /origins/{originId}`, o app não lista nem grava origem, e a
> falha chega como `permission-denied`. O mesmo vale para campo novo em coleção
> existente: a edição de valor e descrição no histórico só funciona porque
> `expenses` passou a permitir `update` desses dois campos, e a origem do gasto
> fixo depende de `originId` e `originName` estarem liberados na escrita de
> `fixedExpenses` e de `fixedEntries`.
>
> Duas liberações a mais chegaram com a aba Pagamento por origem e com a edição
> completa do lançamento:
>
> - `match /months/{ym}/originEntries/{originId}`, a subcoleção nova de linha de
>   mês. Sem ela a aba Pagamento não lista nem grava status de origem;
> - `createdAt` e `week` no `update` de `expenses`, que antes eram recusados. Sem
>   isso a edição do lançamento funciona em tudo, menos quando a data muda;
> - `weekCategoryId`, `weekOriginId` e `addStatsTab` no `update` de
>   `compartments`, que só aceitava `currentMonth`. São as preferências de
>   leitura do card de estatísticas da aba Adicionar, e sem elas a escolha do
>   usuário não fica guardada;
> - `currentWeek` no documento do mês, validado de 1 a 4. Sem isso a virada de
>   semana é recusada;
> - `idealAmount` em `origins` e em `months/{ym}/originEntries`, validado como
>   inteiro em centavos e opcional (o cadastro e a linha criados antes dele não
>   têm a chave). Sem isso o gasto ideal da origem é recusado, e sem a folga do
>   opcional até trocar a origem padrão passaria a falhar.
>
> O plano em curso trouxe mais três campos, liberados e validados nas regras:
> `trackedFrom` (`YYYY-MM` ou `null`) e `progress` (mapa) em `plans`, e
> `paidAmount` (inteiro em centavos ou `null`) em `months/{ym}/fixedEntries`.
> Os três são opcionais, porque plano e linha gravados antes deles não têm as
> chaves.
>
> O planejamento financeiro trouxe mais duas liberações, obrigatórias:
>
> - `match /compartments/{id}/plans/{planId}`, a coleção nova, com a validação
>   de tipo, valores em centavos, prazo de 1 a 600 meses, primeiro mês, modo de
>   rendimento e taxas inteiras. Sem ela a aba Planejamento não lista nem grava;
> - `planId` (string ou `null`, opcional) em `fixedExpenses` e em
>   `months/{ym}/fixedEntries`.
>
> A renda mensal líquida e o fim do ideal do gasto fixo mexeram nas regras de
> novo, e as duas mudanças são obrigatórias:
>
> - `monthlyIncome` entrou na lista de campos que o `update` de `compartments`
>   aceita (a regra usa `hasOnly`, então campo fora da lista é recusado) e
>   `income` passou a ser validado no documento do mês, os dois como inteiro em
>   centavos e opcionais;
> - `idealAmount` virou opcional em `fixedExpenses` e em
>   `months/{ym}/fixedEntries`, onde era obrigatório. Sem isso **toda** gravação
>   de gasto fixo passa a ser recusada, inclusive a criação das linhas de um mês
>   novo, porque o app não escreve mais esse campo.
>
> A renda extra e a ordem de cadastro trouxeram duas validações, sem
> liberação nova (o `create` do mês e o do lançamento não usam `hasOnly`):
> `extraIncome` no documento do mês e `addedAt` no `create` de `expenses`, os
> dois inteiros e opcionais. O `addedAt` fica fora da lista do `update` do
> lançamento, então editar não muda a ordem dele.

## 6.5.2 `plans/{id}` (planejamento financeiro)

Projeção no tempo do que se guarda por mês. O documento guarda **só as entradas
da simulação**: o resultado (valor no fim do prazo, valor mensal da meta, mês a
mês, imposto) é recalculado na tela por `projectPlan`, em
[`utils/projection.ts`](../src/utils/projection.ts). Não existe saldo real
acompanhado: o app é de controle do mês, e o plano é a conta do que acontece se
o valor for guardado todo mês.

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | com trim, até 100 caracteres |
| `kind` | `'accumulate'` ou `'goal'` | "quanto vou juntar" ou "quanto guardar por mês" |
| `monthlyAmount` | number | centavos guardados por mês; entrada do `accumulate`, zero no `goal` |
| `targetAmount` | number | centavos a alcançar; entrada do `goal`, zero no `accumulate` |
| `initialAmount` | number | centavos que já estão guardados no início (zero quando não há) |
| `durationMonths` | number | prazo em meses, de 1 a 600 |
| `durationUnit` | `'months'` ou `'years'` | unidade em que o prazo foi digitado, só para o formulário reabrir igual |
| `startMonth` | string | `YYYY-MM` do primeiro mês do plano |
| `rateMode` | `'none'`, `'annual'` ou `'cdi'` | sem rendimento, taxa fixa ao ano ou percentual do CDI |
| `annualRate` | number | taxa ao ano no modo `annual`, em centésimos de ponto percentual |
| `cdiRate` | number | CDI ao ano no modo `cdi`, em centésimos de ponto percentual |
| `cdiPercent` | number | percentual do CDI no modo `cdi` (`10000` é 100%) |
| `incomeTax` | boolean | desconta o imposto de renda da tabela regressiva no resgate |
| `trackedFrom` | string ou null | `YYYY-MM` em que o plano entrou nos gastos fixos e passou a estar em curso. `null` ou ausente: plano que nunca entrou (ou que foi tirado dos gastos fixos) |
| `progress` | map | `{ "YYYY-MM": { planned, paid } }`, o planejado e o guardado de cada mês fechado desde `trackedFrom`, em centavos, gravado na virada do mês |
| `active` | boolean | remoção é desativação |
| `createdAt` | number | ms |

As taxas de modos que não estão em uso continuam gravadas como foram
digitadas: trocar de volta para o modo reabre o valor anterior. Quem decide o
que vale na conta é o `rateMode`.

**A conta.** Os depósitos entram no fim de cada mês (o primeiro rende a partir
do segundo mês, hipótese conservadora que bate com o gasto fixo, pago ao longo
do mês). A taxa mensal é a equivalente composta da efetiva ao ano; no modo CDI o
percentual incide sobre a taxa diária de 252 dias úteis, que é como o CDB
pós-fixado rende. O imposto, quando ligado, é calculado por depósito, com a
alíquota do tempo que cada um ficou aplicado (até 6 meses 22,5%, até 12 20%,
até 24 17,5%, acima disso 15%). Na meta, o valor mensal é o menor depósito que
chega ao alvo (líquido, quando o imposto está ligado), arredondado para cima
no centavo.

**O vínculo com o mês** é o gasto fixo de planejamento: um `fixedExpenses`
com `planId`, o valor do mês do plano e parcelas (`installmentCurrent` é a
posição do mês em aberto no prazo, `installmentTotal` é o prazo, já com os meses
extras). Ele só existe depois de "Incluir no gasto fixo": o plano sozinho não
mexe no mês. Incluir grava `startMonth` igual ao mês em aberto, que entra como
parcela 1, e recomeça o acompanhamento. Avança na virada e sai depois da última parcela como qualquer
gasto parcelado, mas só muda pela aba Planejamento (a tela Gerenciar e o
histórico o mostram sem edição).

**O plano em curso.** Incluir grava `trackedFrom` igual ao novo `startMonth`.
Planos incluídos antes dessa regra podem ter `trackedFrom` depois do primeiro
mês; os meses entre os dois contam como guardados (`state: 'assumed'`). Cada mês, a linha do gasto fixo no Pagamento diz o que
foi guardado (`planRecordOf`):

| Status da linha | Guardado no mês |
|---|---|
| `Ignorar` ou `Sem gasto` | zero: mês pulado |
| `Parcialmente pago` | `paidAmount` da linha |
| qualquer outro (inclusive `Pendente` no mês em aberto) | o valor da linha, inteiro |

Na virada, `closeMonth` grava `progress[ym]` com o planejado e o guardado e, a
partir da projeção em curso (`projectPlanInProgress`), acerta o gasto fixo:
parcela do mês fechado, total de parcelas e valor do próximo mês. Só então
`advanceInstallments` avança a parcela ou desativa o gasto que terminou. Cada
plano é tratado à parte e a falha de um não segura a virada.

O que faltou vai para o fim. No "quanto vou juntar" o plano é guardar o
planejado de cada mês do prazo original, então a soma do que faltou vira meses
extras com o valor mensal, o último com o resto: um mês pulado acrescenta
exatamente um mês. No "quanto guardar por mês" os meses extras seguem até a
meta, e o último leva só o que falta; com rendimento, pular um mês pode custar
mais de um, porque o depósito pulado deixou de render. O prazo nunca encurta.
A mudança no Pagamento já vale no mês em aberto: `syncPlanFixedExpenses` acerta
as parcelas na hora, e o histórico gravado na virada guarda o resultado.

Salvar o plano reflete nome, valor e parcelas no gasto fixo. Tirar dos gastos
fixos apaga `trackedFrom` e `progress` (o plano deixa de estar em curso e volta
ao planejado). Excluir o plano também tira o gasto fixo. Plano que terminou
(gasto fixo desativado na última parcela) fica com o histórico e aparece como
concluído.

## 6.5.3 `settings/ai` (configuração de IA)

Um documento fixo por compartimento. A chave de API chega cifrada no app
com a chave derivada da senha do compartimento (`sealSecret`, formato `v1.`
mais base64), porque a leitura é aberta a quem sabe o id, como em todo o resto.
Detalhes em [11-importacao-e-ia.md](11-importacao-e-ia.md), seção 11.8.

| Campo | Tipo | Notas |
|---|---|---|
| `chain` | lista (até 6) | fila de modelos, o primeiro é o principal: `{ provider, model, sealedKey, baseUrl }`. `provider` é `claude`, `openai`, `gemini` ou `ollama`; `model` vazio usa o padrão; `sealedKey` vazio herda a chave do item anterior do mesmo provedor; `baseUrl` só no Ollama |
| `instructions` | map | `{ categorize, analysis }`: as regras do usuário para organizar os gastos importados (`categorize`) e para a análise do mês (`analysis`), até 4000 caracteres cada. Documento gravado antes do `analysis` existir abre com o padrão sugerido no lugar dele |
| `updatedAt` | number | ms |

Apagar é permitido (o "Remover" da tela de IA).

## 6.5.4 `importedItems/{hash}` (registro de importação de fatura)

Um documento por compra importada (de fatura ou de imagem) que já passou pela
revisão. A compra lida de imagem que a revisão deixou de fora por ser
repetida de outra imagem do mesmo envio não ganha registro: ela é a mesma
compra que entrou pela outra imagem. O id é o
SHA-256 da chave da compra, e é por ele que a importação seguinte sabe o que já
entrou, em qualquer mês (ver [11-importacao-e-ia.md](11-importacao-e-ia.md),
seção 11.4).

| Campo | Tipo | Notas |
|---|---|---|
| `kind` | `'expense'`, `'fixed'` ou `'skipped'` | virou lançamento variável, gasto fixo parcelado, ou foi desmarcada na revisão |
| `key` | string | a chave em texto: `v1\|data\|título\|valor\|ocorrência` (à vista) ou `p1\|título\|valor\|parcelas` (parcelada) |
| `ym` | string | mês do app em que a compra entrou |
| `refId` | string | id do lançamento ou do gasto fixo criado; vazio quando ignorada |
| `title`, `merchant` | string | título como veio no arquivo e o estabelecimento normalizado (`merchantKey`), que ensina a categoria nas próximas importações |
| `categoryId`, `categoryName` | string | categoria escolhida (vazia no fixo e no ignorado) |
| `amount` | number | centavos |
| `until` | string ou null | último mês em que a compra parcelada ainda aparece nas faturas (`YYYY-MM`); depois dele a chave deixa de bloquear. `null` na compra à vista |
| `createdAt` | number | ms |

O registro de compra importada (`expense` e `fixed`) só esconde a compra
enquanto o que ela criou ainda existe: o lançamento `months/{ym}/expenses/{refId}`
ou o gasto fixo `fixedExpenses/{refId}` ativo. Excluir o lançamento no
histórico, limpar os gastos variáveis do mês (Gerenciar) ou remover o gasto
fixo faz a compra voltar como nova na próxima importação, que então
sobrescreve o registro. Quem confere é o `prepareImport` (ver
[11-importacao-e-ia.md](11-importacao-e-ia.md), seção 11.4); quando a leitura
não passa pelo servidor (sem rede), o registro vale como antes, para não
trazer de volta o que só não estava no cache. O registro de compra importada
não se apaga: ele guarda o histórico de categorias por estabelecimento.

A compra ignorada (`skipped`) esconde a compra sempre, porque foi o usuário
que a tirou. Ela é o único registro que pode ser apagado: a limpeza dos
gastos variáveis do mês apaga as ignoradas à vista (`until == null`) do mês
(`ym`), para a importação seguinte voltar a mostrar o que tinha sido
desmarcado (na maioria, cópias dos lançamentos que saíram). A gravação usa
`set` (o mesmo id volta a ser gravado quando uma parcelada idêntica entra
depois do fim da anterior, ou quando a compra volta depois de o lançamento
dela ter sido apagado).

> As coleções `settings` e `importedItems`, o campo `importKey` (em `expenses`
> e em `fixedExpenses`) e a preferência `addMode` do compartimento precisam
> das regras do `cash-organizer-functions` publicadas. Sem elas a importação
> falha com `permission-denied` e a tela de IA não grava.

## 6.5.5 `aiAnalyses/{YYYY-MM}` (análise de IA do mês)

Um documento por mês analisado, com o id igual à chave do mês. Gerar de novo
substitui o anterior; nada apaga. Detalhes em
[12-analise-de-ia.md](12-analise-de-ia.md).

| Campo | Tipo | Notas |
|---|---|---|
| `payload` | string | JSON com `analysis` (o texto da IA já validado e limpo), `insights` (o retrato das métricas do mês usadas na geração) e `split` (a regra 50/30/20 calculada, ou `null`). Até 450 mil caracteres no app e 500 mil na regra |
| `model` | string | o modelo que respondeu, até 200 caracteres |
| `dataHash` | string | SHA-256 de `dataSignature`: renda, status do mês, linhas de fixos, categorias e origens, e lançamentos. Diferente do atual, a tela avisa que a análise ficou para trás |
| `createdAt` | number | ms |
| `version` | number | formato do `payload` (`PAYLOAD_VERSION`, hoje 1). Versão diferente é lida como "sem análise", e a tela oferece gerar de novo |

O conteúdo vai como texto num campo só para a regra do Firestore conferir
tipo e tamanho sem conhecer cada campo da análise, e para o formato evoluir
sem mexer nas regras. A coleção precisa do bloco `aiAnalyses` nas regras do
`cash-organizer-functions`; sem ele, a gravação falha com `permission-denied`
e a análise gerada não fica guardada.

## 6.6 `months/{YYYY-MM}`

| Campo | Tipo | Notas |
|---|---|---|
| `status` | `'open'` ou `'closed'` | só o mês corrente do compartimento fica aberto |
| `currentWeek` | number | semana corrente, de 1 a 4. O mês nasce em 1 e só avança no botão "Virar semana"; mês sem o campo vale como semana 1 |
| `weekChangedAt` | number | ms da última virada de semana; serve para não sugerir a virada duas vezes no mesmo domingo |
| `income` | number | renda líquida deste mês em centavos, copiada de `compartments.monthlyIncome` quando o mês nasce e atualizada enquanto ele está em aberto. Mês criado antes do campo não tem a chave, e a leitura trata a ausência como zero |
| `extraIncome` | number | renda extra só deste mês em centavos (bico, bônus, venda), informada no card de Renda do Gerenciar enquanto o mês está aberto. O mês novo nasce sem a chave, que vale zero: é assim que ela volta a zero na virada. Toda conta de renda usa `monthIncome(month)`, que soma `income` e `extraIncome` |
| `closedAt` | number | gravado ao virar o mês |
| `totals` | `MonthTotals` | snapshot gravado ao fechar, usado nas estatísticas |

`MonthTotals`:

```ts
{
  fixedIdeal: number;
  fixedActual: number;
  varIdeal: number;
  varActual: number;
  byCategory: Record<categoryId, { name, ideal, actual, ignored? }>;
  byOrigin?: Record<originId, { name, ideal, actual, ignored? }>;
}
```

`fixedIdeal` é o previsto do lado fixo: a soma dos valores dos gastos fixos do
mês, inclusive os que estão em `Ignorar` (o status tira do gasto, não do
planejado). Mês fechado antes de o gasto fixo perder o ideal próprio gravou aqui
a soma daqueles ideais, e segue sendo lido como está.

A renda não entra em `totals`: ela fica no próprio documento do mês (`income`),
que é lido tanto no mês aberto quanto no fechado.

`byCategory` e `byOrigin` são os dois eixos do mesmo dinheiro (no que se gastou
e por onde se pagou), então nenhum dos dois entra em `varIdeal` nem em
`varActual`: eles alimentam as duas listas da aba Estatísticas. O `actual` da
origem é o mesmo total que a aba Pagamento mostra como a fatura dela (gastos
fixos mais lançamentos variáveis). `byOrigin` é opcional porque o mês fechado
antes do campo existir gravou os totais sem ele, e a tela distingue isso de um
mês sem origem nenhuma.

Gravar os totais no fechamento evita reler todos os lançamentos de todos os meses
para montar o comparativo. Meses fechados leem `totals`; o mês visualizado é
recalculado ao vivo por `computeTotals`.

## 6.7 Linhas do mês

### `fixedEntries/{fixedExpenseId}`

Snapshot do cadastro no mês, para que editar o cadastro depois não reescreva o
passado.

| Campo | Tipo | Notas |
|---|---|---|
| `name`, `description` | string | copiados do cadastro |
| `amount` | number | valor efetivo do mês, editável na aba Pagamento. É também o previsto: a linha não tem ideal separado, como o cadastro |
| `status` | `EntryStatus` | nasce `Pendente` |
| `originId` | string ou null | copiado do cadastro; `null` quando o gasto não tem origem |
| `originName` | string | denormalizado, como estava no cadastro na hora da cópia |
| `installmentCurrent`, `installmentTotal` | number ou null | copiados do cadastro |
| `planId` | string ou null | copiado do cadastro; marca a linha como gasto fixo de planejamento |
| `paidAmount` | number ou null | só no gasto fixo de planejamento em `Parcialmente pago`: quanto foi guardado, menor que `amount`. `null` nos outros status |

No gasto fixo de planejamento, o que a linha tira do mês (`fixedEntryAmount`) é
o guardado e não o `amount`: `Sem gasto` é zero e `Parcialmente pago` é o
`paidAmount`. `computeTotals`, a fatura da origem na aba Pagamento e o card da
aba Adicionar usam esse valor; o previsto do mês continua sendo o `amount`.

Linha criada antes de um campo existir fica sem ele. Foi o caso da origem nos
meses que já estavam abertos quando o gasto fixo ganhou origem: essas linhas
caíam em "Sem origem" na aba Pagamento. Por isso o `syncMonthEntries` completa
a linha de fixo que não tem a chave `originId`, uma vez, com o que está no
cadastro, e faz o mesmo com a linha de origem que não tem a chave `idealAmount`.
Fora esses preenchimentos, ele só cria linha que falta e nunca reescreve valor
ou status, que são do mês e não do cadastro.

A linha gravada antes de o gasto fixo perder o ideal próprio ainda tem a chave
`idealAmount`, pelo mesmo motivo do cadastro: ninguém lê, ninguém escreve, e as
regras continuam aceitando para não recusar a edição de uma linha antiga.

### `categoryEntries/{categoryId}`

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | copiado do cadastro |
| `idealAmount` | number | ideal do mês para a categoria |
| `status` | `EntryStatus` | nasce `Pendente` |

O gasto real da categoria não fica aqui: é a soma dos lançamentos. A linha de
categoria não tem status na interface desde que a aba Pagamento passou a
trabalhar por origem: ela existe pelo ideal, que alimenta `varIdeal`.

### `originEntries/{originId}`

Status de pagamento e gasto ideal da origem no mês. É a linha que a aba
Pagamento resolve primeiro: marcar "Cartão C6" como pago é dizer que tudo que
saiu dele naquele mês está pago.

| Campo | Tipo | Notas |
|---|---|---|
| `name` | string | copiado do cadastro (o nome exibido vem do cadastro quando ele ainda existe) |
| `idealAmount` | number | ideal do mês, copiado do cadastro e editável na aba Pagamento. Ausente na linha criada antes do campo existir, até o `syncMonthEntries` completá-la |
| `status` | `EntryStatus` | nasce `Pendente` |

Não tem valor gasto próprio: ele é calculado na tela, somando os lançamentos
variáveis daquela origem e os gastos fixos que saem dela. O ideal fica gravado
porque é planejamento, não soma, e o mês fechado precisa dele para a
comparação continuar valendo.

A linha é sempre gravada inteira (`set`), tanto em `setOriginStatus` quanto em
`setOriginIdeal`: a aba Pagamento lista as origens do cadastro, então a
primeira edição pode ser justamente o que cria a linha do mês.

### `expenses/{autoId}` (lançamento variável)

| Campo | Tipo | Notas |
|---|---|---|
| `categoryId` | string | id da categoria |
| `categoryName` | string | denormalizado, mantém o histórico legível se a categoria for renomeada ou removida |
| `amount` | number | centavos |
| `description` | string | com trim, pode ser `''` |
| `createdAt` | number | ms da data escolhida, com a hora do relógio do cadastro |
| `addedAt` | number | ms do cadastro. O histórico ordena por dia do `createdAt` e, dentro do dia, por `addedAt` (o mais recente no alto). Não muda na edição (fica fora da lista do `update` nas regras). Ausente nos lançamentos antigos, que caem no `createdAt` |
| `week` | number | 1 a 4. No lançamento à mão, a semana em que o mês estava (`month.currentWeek`); no importado, a semana da data da compra (`importWeeks`). Não muda ao editar a data, e tem campo próprio no modal de edição |
| `originId` | string ou null | id da origem escolhida; `null` quando não havia origem cadastrada |
| `originName` | string | denormalizado, mantém o histórico legível se a origem for renomeada ou removida |
| `importKey` | string | chave da compra na fatura importada; ausente no lançamento digitado à mão. Não muda depois de criado (fora da lista do `update` nas regras) |

O lançamento importado nasce com `createdAt` na data da compra, com
`addedAt` decrescente na ordem da revisão (o momento da importação mais um
milissegundo por linha que ainda vem depois dela, de modo que a primeira
compra da revisão fica no alto do dia no histórico) e com a semana da data da
compra: a semana 1 começa no 5º dia útil do mês do app ou no gasto mais antigo
(da importação ou já lançado no mês), o que vier primeiro, e cada semana tem 7
dias corridos; o que passa da 4ª fica nela.

Por que `addedAt` e não a hora do `createdAt`: o gasto com data escolhida leva
a hora do relógio daquele cadastro, e dois gastos do mesmo dia lançados em dias
diferentes (um na hora, outro dois dias depois de manhã) ficavam em ordem que
parecia aleatória.

O modal de edição do histórico grava tudo de uma vez: `amount`, `description`,
`categoryId`, `categoryName`, `originId`, `originName`, `createdAt` (quando a
data muda) e `week` (quando a semana muda; os dois são independentes, porque a
semana é do mês e não da data). A reclassificação em
lote continua tocando só a classificação. `createdAt` só é reescrito quando a
data muda de dia, e leva a hora original junto, para os lançamentos do mesmo dia
manterem a ordem de inclusão.

O documento nunca muda de mês. Ao lançar (ou editar) com data de outro mês,
`createdAt` e `week` seguem a data escolhida, mas o lançamento continua no mês em
que foi feito: o mês do app é a referência da fatura, não o calendário.

## 6.8 Status de linha (`ENTRY_STATUSES`)

Ordem e significado, definidos em [`src/types.ts`](../src/types.ts):

| Valor | Significado | Efeito na soma do mês |
|---|---|---|
| `Pendente` | ainda não resolvido | conta; **bloqueia a virada do mês** quando está em origem ou em gasto fixo |
| `Parcialmente pago` | pago em parte | conta |
| `Agendado/Automático` | débito programado | conta |
| `Pago` | quitado | conta |
| `Sem gasto` | não houve gasto no mês | conta (normalmente com valor zero) |
| `Não disponível ainda` | a fatura ainda não fechou | conta |
| `Ignorar` | deve ficar fora do custo somado | **não conta** no gasto; o ideal continua contando |

Onde cada status vale:

| Linha | Quem edita | O que o status faz |
|---|---|---|
| `originEntries` | aba Pagamento, card de cima | acompanha o pagamento da origem; `Pendente` segura a virada; `Ignorar` tira do gasto do mês tudo que saiu dela |
| `fixedEntries` | aba Pagamento, card de baixo (e pela origem, em cascata) | acompanha o pagamento do gasto fixo; `Pendente` segura a virada; `Ignorar` tira o valor da linha do gasto |
| `categoryEntries` | ninguém, desde que a aba Pagamento passou a trabalhar por origem | a linha existe pelo ideal; `Ignorar` marcado em meses antigos continua valendo no cálculo |

`IGNORED_STATUS` exporta a constante `'Ignorar'`. Use a constante nos cálculos em
vez da string solta. `STATUS_CLASS`, o mapa de status para classe de cor, também
fica em `types.ts` (a aba Pagamento e o histórico do mês leem os dois de lá).

Ao adicionar um status novo: inclua em `ENTRY_STATUSES`, adicione a entrada em
`STATUS_CLASS` (ambos em `types.ts`), crie a classe `.st-*` no `styles.css`,
decida o efeito em `computeTotals` e atualize esta tabela.

## 6.9 Ciclo de vida do mês

| Função | Quando roda | O que faz |
|---|---|---|
| `ensureMonth` | login, restauração de sessão e após virar o mês | cria o mês na semana 1, com a renda copiada do cadastro e as linhas dos cadastros ativos; se o mês já existe e está aberto, reconcilia |
| `seedMonthEntries` | dentro de `ensureMonth` e `setOpenMonth` | popula `fixedEntries` (só o valor, que já é o previsto, mais origem, parcela e `planId`), `categoryEntries` e `originEntries` (com o ideal de cada um) a partir dos cadastros ativos, tudo com status `Pendente` |
| `syncMonthEntries` | dentro de `ensureMonth` quando o mês já existe aberto | remove linhas de cadastros desativados (categoria e origem só saem se não tiverem gasto no mês), cria linhas de cadastros que ainda não estão no mês, completa a linha de fixo que ainda não tem o campo de origem e a linha de origem que ainda não tem o campo de ideal |
| `computeTotals` | a cada render das telas com dados do mês | soma previsto e gasto, deixando de fora do gasto o que está em `Ignorar`: a linha de gasto fixo, a categoria (em meses antigos) e tudo que saiu de uma origem ignorada |
| `setMonthlyIncome` | campo de renda da tela Gerenciar (`services/compartments.ts`) | grava `monthlyIncome` no compartimento e reflete em `income` no mês corrente, se ele estiver aberto |
| `setExtraIncome` | campo de renda extra da tela Gerenciar | grava `extraIncome` no mês corrente; recusa com o mês fechado |
| `monthIncome` | resumo do mês, insights e histórico da Análise de IA | renda do mês para as contas: `income` mais `extraIncome`, cada um zero quando ausente |
| `closeMonth` | botão "Virar mês" | recusa se houver `Pendente` em origem ou em gasto fixo, grava `totals` e `closedAt`, marca `closed`, avança `currentMonth`, grava o mês nos planos em curso e acerta os gastos fixos de planejamento (`recordPlanMonths`), avança parcelas e garante o mês seguinte |
| `advanceInstallments` | dentro de `closeMonth` | incrementa `installmentCurrent`; quem estava na última parcela é desativado |
| `monthWeek` | a cada render das telas que mostram a semana | semana corrente do mês, de 1 a 4; mês sem o campo vale 1 |
| `setCurrentWeek` | botão "Virar semana" | grava a semana nova e o `weekChangedAt`, que evita sugerir a virada duas vezes no mesmo dia |
| `setOpenMonth` | ação "Mover o mês atual para..." | move o conteúdo do mês em aberto (linhas de fixos, de categorias e de origens, mais os lançamentos, todos com o mesmo id) para o mês escolhido, esvazia o mês de partida, troca o `currentMonth` e reconcilia o destino com os cadastros. Com `replaceTarget`, apaga antes o que já existia no destino |

### Mover o mês de referência

`setOpenMonth(compartmentId, fromYm, toYm, replaceTarget)` grava em três fases,
cada uma em lotes de até 400 operações: prepara o destino (apaga o conteúdo
antigo quando pedido e grava `{ status: 'open' }` com a semana, a renda e a
renda extra do mês de partida, o que limpa `closedAt` e `totals` de um mês que já foi fechado), copia o conteúdo da origem e só então
apaga a origem. A ordem é proposital: se a rede cair no meio, o pior caso é o
conteúdo aparecer nos dois meses, e nada se perde.

Os cadastros (`fixedExpenses`, `categories` e `origins`) pertencem ao
compartimento, não ao mês, então não são copiados: já valem para qualquer mês. O
que viaja é a linha de mês de cada um, com o status como estava, mais a semana
corrente e a renda do mês: mover a referência é corrigir o mês de lugar, não
recomeçá-lo.
O `syncMonthEntries` do fim completa o destino com cadastro ativo que ainda não
tinha linha.

O documento do mês de origem permanece, vazio: as regras não permitem apagar
`months`, e um mês sem `totals` não aparece no comparativo mensal.

## 6.10 Escritas em lote

Operações que precisam ser atômicas usam `writeBatch`: criação do compartimento
com a categoria padrão, seed do mês, reordenação de categorias e de origens
(troca de `sortOrder` entre duas), troca da padrão, fechamento do mês,
reinicialização de mês, reclassificação em lote de lançamentos,
`setOriginStatus`, que grava o status da origem junto com o dos gastos fixos
dela, e `commitImport`, que grava cada compra da fatura (lançamento, ou
cadastro e linha do gasto fixo) no mesmo lote que o registro dela, sem partir
uma compra entre dois lotes.

## 6.11 Índices e consultas

O cadastro de origens é lido inteiro por `onSnapshot` (`useConfig`), sem filtro
composto: o volume é de poucas dezenas de documentos. Os planejamentos também
(`usePlans`, ordenados por `createdAt` decrescente, índice de campo único); o
filtro de `active` é feito no cliente, como nos demais cadastros.

A análise de IA é lida por id (`aiAnalyses/{ym}`, por `onSnapshot`), e o
contexto dela por id também: os seis documentos de mês anteriores e a
subcoleção `expenses` inteira do mês anterior, numa leitura só.

O registro de importação é lido de três jeitos, todos com índice de campo
único: por id em grupos de 30 (`where(documentId(), 'in', ...)`), os 400 mais
recentes por `createdAt` decrescente, para aprender a categoria pelo
estabelecimento, e os do mês (`where('ym', '==', ym)`) na limpeza dos gastos
variáveis do mês. Para conferir se a compra registrada ainda existe, o
`prepareImport` reaproveita as leituras da busca de cópias (o mês em aberto,
os dois anteriores e o cadastro de gastos fixos) e só lê por id, em grupos de
30, os lançamentos de meses mais antigos que o registro cita.

As consultas são simples de propósito. As únicas com filtro são as de
desativação: `removeCategory` (`where('categoryId', '==', id)` mais `limit(1)`
dentro de `expenses`) e `removeOrigin` (o mesmo com `originId`, em `expenses` e
em `fixedEntries`, para saber se a linha do mês ainda tem uso). O Firestore
atende as três com índice de campo único.

## 6.12 Armazenamento local

| Chave | Conteúdo |
|---|---|
| `cash-organizer.session` | JSON com `compartmentId`, `name` e a senha cifrada em AES-GCM |
| `cash-organizer.device-key` | chave AES-GCM de 256 bits do dispositivo, em JWK |

A chave dos segredos do compartimento (derivada da senha) fica só em memória,
nunca no `localStorage`.
| IndexedDB do Firestore | cache offline gerenciado pelo SDK, não mexer |

A sessão restaurada é sempre revalidada contra o Firestore antes de liberar o
app. Falha de decifragem, senha trocada ou compartimento inexistente limpam a
sessão.
