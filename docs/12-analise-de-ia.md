# 12. Análise de IA

Documento de referência da subaba **Análise de IA** das Estatísticas: as
métricas que o app calcula, as referências de finanças pessoais que sustentam
a análise, o prompt, a validação da resposta, o catálogo de gráficos e a
gravação por mês.

> Este documento segue as regras de [00-regras-para-ia.md](00-regras-para-ia.md).
> Ao mudar uma métrica, o prompt, o catálogo de gráficos ou o formato gravado,
> atualize a seção correspondente no mesmo trabalho. A camada de provedores
> (fila de modelos, quarentena, prazos) é a mesma da importação e está em
> [11-importacao-e-ia.md](11-importacao-e-ia.md), seção 11.7.

## 12.1 Visão geral e decisões

A aba Estatísticas tem duas subabas no topo: **Estatísticas básicas** (a tela
de sempre) e **Análise de IA**. A análise é do mês visualizado no cabeçalho,
aberto ou fechado; os meses anteriores servem só para comparar.

```mermaid
flowchart TD
  A["useMonthData: mês, fixos, categorias, origens, lançamentos"] --> C["computeInsights: métricas do mês"]
  B["useAnalysisContext: 6 meses fechados e lançamentos do mês anterior"] --> C
  C --> D["KpiRow: indicadores ao vivo"]
  C --> E["Gerar análise: buildMessage"]
  E --> F["runCompletion (fila de modelos)"]
  F --> G["readAnalysis: valida, limpa o texto, escolhe gráficos"]
  G --> H["budgetSplit: regra 50/30/20 com a classificação da IA"]
  H --> I["saveAiAnalysis: aiAnalyses/{ym}"]
  I --> J["useAiAnalysis: AnalysisBody e AnalysisChart"]
```

| Decisão | Como ficou | Por quê |
|---|---|---|
| A IA escreve, o app calcula | Todo número (projeção, taxa de poupança, médias, semanas, faixas) vem de `computeInsights`; a IA recebe os números prontos | O texto e o gráfico nunca discordam, e nenhum valor da tela é inventado pelo modelo |
| Gráficos desenhados pelo app | A IA escolhe de 4 a 7 gráficos de um catálogo fechado, dá o título e diz o que olhar; o desenho usa os números do app | Gráfico livre gerado pela IA exigiria confiar nos dados dela e numa biblioteca de gráficos; o catálogo cobre as perguntas do mês |
| Gerada só quando o usuário pede | Botão "Gerar análise do mês"; nada roda sozinho | A geração custa tempo e dinheiro da chave do usuário |
| Gravada por mês | `aiAnalyses/{ym}`, com o retrato das métricas | Abre em qualquer aparelho sem chamar a IA de novo e continua coerente depois de o mês mudar |
| Aviso de desatualizada | `dataHash` (assinatura dos dados) comparado com o atual | O usuário sabe quando vale gerar de novo, sem a tela regenerar por conta própria |
| Foco no mês visualizado | Até 6 meses fechados entram só como comparação | Pedido do produto: o mês ativo é o que o usuário ainda pode mudar |
| Referências citadas | O prompt lista os métodos e autores, e cada recomendação diz qual a sustenta | Recomendação com base é mais confiável e mais fácil de aceitar que conselho genérico |
| Não recomenda investimento | Regra do prompt e aviso no rodapé | O app organiza gastos; recomendar produto financeiro está fora do escopo e da responsabilidade dele |

## 12.2 Mapa de arquivos

| Camada | Arquivo | Responsabilidade |
|---|---|---|
| Serviço (conta pura) | [`services/insights.ts`](../src/services/insights.ts) | `computeInsights`, `dataSignature`, `budgetSplit`, `isInvestment`, `SMALL_EXPENSE_MAX` |
| Serviço | [`services/aiAnalysis.ts`](../src/services/aiAnalysis.ts) | Catálogo de gráficos, prompt, `runAiAnalysis`, `readAnalysis`, `cleanText`, `saveAiAnalysis`, `readStoredAnalysis`, `loadAnalysisContext`, `availableCharts` |
| Hook | [`hooks/useMonthData.ts`](../src/hooks/useMonthData.ts) | `useAiAnalysis` (assina a análise gravada) e `useAnalysisContext` (lê o histórico uma vez) |
| Tela | [`components/AiAnalysisView.tsx`](../src/components/AiAnalysisView.tsx) | Subaba: cabeçalho, indicadores, corpo da análise |
| Tela | [`components/AnalysisChart.tsx`](../src/components/AnalysisChart.tsx) | Card de gráfico, os seis desenhos e a tabela equivalente |
| Tela | [`components/AnalysisChartGrid.tsx`](../src/components/AnalysisChartGrid.tsx) | Os cards de gráfico: um embaixo do outro no celular, duas colunas independentes no desktop |
| Componente (conta pura) | [`components/analysisSpecs.ts`](../src/components/analysisSpecs.ts) | `buildSpec`: do retrato do mês para a forma, as séries e a tabela de cada gráfico |
| Utilitário | [`utils/chart.ts`](../src/utils/chart.ts) | Escala do eixo (`niceStep`, `axisTicks`) e `coord`, divididos com o `PlanChart` |
| Tela | [`components/MonthScreen.tsx`](../src/components/MonthScreen.tsx) | As subabas (`StatsTab`) e a troca entre `StatsView` e `AiAnalysisView` |
| Tela | [`components/AiSettingsScreen.tsx`](../src/components/AiSettingsScreen.tsx) | "Instruções para a análise do mês" (`instructions.analysis`) |

## 12.3 Referências que sustentam a análise

A tela foi desenhada a partir de uma pesquisa de métodos e estudos de finanças
pessoais. Cada referência virou uma métrica, um gráfico ou uma regra do
prompt, e o prompt pede para a recomendação citar a que a sustenta.

| Referência | O que diz | Onde entra |
|---|---|---|
| Regra 50/30/20 (Elizabeth Warren e Amelia Warren Tyagi, "All Your Worth") | Cerca de 50% da renda para necessidades, 30% para desejos e 20% para poupança e quitação de dívidas | A IA classifica categorias e fixos; o app soma (`budgetSplit`) e o gráfico `regra_50_30_20` compara com 50, 30 e 20 |
| Pague-se primeiro (George S. Clason, "O Homem Mais Rico da Babilônia") | Guardar ao menos 10% da renda assim que ela entra | Taxa de poupança nos indicadores; o fixo de planejamento e o de investimento contam como poupança |
| Taxa de poupança e inflação do estilo de vida (Morgan Housel, "A Psicologia Financeira") | A taxa de poupança pesa mais que a renda, e o gasto tende a subir junto com ela | Indicador "Taxa de poupança" (referência de 20%) e o gráfico `historico` (gasto e renda nos meses) |
| Reserva de emergência | De 3 a 6 meses do custo de vida com renda estável, até 12 com renda variável | Regra do prompt para recomendações sobre o que sobra |
| Comprometimento da renda com dívidas (Banco Central do Brasil) | A média das famílias fica perto de 30% da renda; acima de 50% é sinal de superendividamento | Parcelas do mês e a fatia delas na renda (`installments.share`). O 30% é a média observada, não um limite oficial |
| Contabilidade mental (Richard Thaler) | O dinheiro é separado em potes mentais, e o gasto pequeno fica fora da conta | Gastos de até R$ 50 (`small`) e o gráfico `faixas_valor` |
| Gastos formiga e fator latte (David Bach; pesquisas de educação financeira no Brasil) | Compras pequenas e frequentes somam muito no mês | O mesmo corte de R$ 50 (`SMALL_EXPENSE_MAX`) e os estabelecimentos mais frequentes |
| Dor de pagar (Drazen Prelec e Duncan Simester; Prelec e George Loewenstein) | No cartão a dor do pagamento é menor e o gasto tende a ser maior | O gráfico `origens` (gasto por forma de pagamento) |
| Viés do presente (David Laibson; estudos sobre quitação de cartão) | O gasto se concentra logo depois que o dinheiro entra, e o plano de pagar a dívida escorrega | Os gráficos `semanas` e `projecao` (ritmo do mês) |
| Orçamento base zero e envelopes (Peter Pyhrr; Dave Ramsey) | Cada real recebe um destino antes de o mês começar | O ideal por categoria do app é o envelope; as Estatísticas básicas e a tabela de `categorias` comparam gasto e ideal |
| Auditoria de assinaturas | Cobranças recorrentes esquecidas somam todo mês | `recurring`: o mesmo estabelecimento com valor parecido (até 10%) no mês anterior |

Fontes consultadas:

- 50/30/20: [Correio Braziliense](https://www.correiobraziliense.com.br/cbradar/a-regra-orcamentaria-50-30-20-ainda-funciona/),
  [InfoMoney](https://www.infomoney.com.br/?p=235855) e
  [Moneywise](https://moneywise.com/managing-money/budgeting/elizabeth-warren-50-30-20-budget-rule).
- Endividamento e comprometimento de renda:
  [Banco Central, Série Cidadania Financeira 6](https://www.bcb.gov.br/content/cidadaniafinanceira/documentos_cidadania/serie_cidadania/serie_cidadania_financeira_6_endividamento_risco.pdf)
  e [CNN Brasil](https://www.cnnbrasil.com.br/economia/macroeconomia/comprometimento-de-renda-das-familias-foi-gradativo-diz-pesquisadora/).
- Reserva de emergência: [Serasa](https://www.serasa.com.br/limpa-nome-online/blog/reserva-de-emergencia/).
- Contabilidade mental e fator latte: [Thaler, "Mental Accounting Matters"](https://people.bath.ac.uk/mnsrf/Teaching%202011/Thaler-99.pdf)
  e [Chicago Booth Review](https://www.chicagobooth.edu/review/how-to-get-yourself-skip-that-latte-save-money).
- Dor de pagar: [MIT Spectrum](https://betterworld.mit.edu/spectrum/issues/winter-1999/the-psychology-of-spending)
  e [Wikipedia](https://en.wikipedia.org/wiki/Pain_of_paying).
- Pague-se primeiro: [Mobills](https://www.mobills.com.br/blog/resumo-livro-o-homem-mais-rico-da-babilonia/).
- Controle do orçamento no Brasil: [Correio Braziliense](https://blogs.correiobraziliense.com.br/servidor/48-dos-brasileiros-nao-controlam-o-proprio-orcamento/).
- Métodos de orçamento (base zero, envelopes): [Ramsey Solutions](https://www.ramseysolutions.com/budgeting/budgeting-methods).
- Viés do presente e dívida de cartão: [NBER, working paper 24881](https://nber.org/system/files/working_papers/w24881/w24881.pdf).
- Taxa de poupança e estilo de vida: [Bankrate](https://bankrate.com/banking/book-review-the-psychology-of-money).
- Assinaturas no Brasil: [Showmetech](https://www.showmetech.com.br/pesquisa-revela-gasto-com-assinaturas-digitais-e-streaming-no-brasil/).

## 12.4 Métricas do mês (`computeInsights`)

Conta pura, sem banco e sem IA, em centavos e frações de 0 a 1. O resultado
é JSON puro (sem `Map`, sem `Date`), porque vai gravado junto da análise.

| Métrica | Como é calculada |
|---|---|
| `spent`, `fixed`, `variable` | Os totais do mês (`computeTotals`, ou os gravados no fechamento) |
| `income` e `extraIncome` | A renda do mês (`monthIncome`: a líquida mais a extra) e a parte dela que é renda extra, só deste mês |
| `saved` | Soma dos fixos não ignorados que são dinheiro guardado: os de planejamento e os de investimento (`isInvestment`, abaixo) |
| `elapsed` | Quanto do mês passou: a semana corrente mais a parte dela desde a última virada (ou desde o fechamento do mês anterior, na primeira semana). O mês do app é contado pelas semanas que o usuário vira, não pelo calendário. Quando há lançamento (importado) numa semana à frente da corrente, vale pelo menos até o meio dessa semana. Mês fechado vale 1 |
| `projected.variable` | No mês aberto, o ritmo dos variáveis (`variable / elapsed`) estendido até o fim. Até a metade do mês o ritmo se mistura com uma referência (a média dos meses anteriores ou, sem histórico, o ideal), para uma compra grande no começo não virar um mês inteiro de compras grandes |
| `projected.spent` e `projected.balance` | Fixos mais a projeção dos variáveis; renda menos esse gasto |
| `savingsRate` | (guardado mais a sobra projetada positiva) dividido pela renda; `null` sem renda |
| `installments` | Fixos parcelados (fora os de planejamento e os de investimento): quantos, total no mês, quantos terminam neste mês e a fatia na renda |
| `categories` | Gasto, ideal, fatia dos variáveis e média nos meses fechados em que a categoria existia (pelo id ou pelo nome) |
| `weeks` | Variáveis por semana do mês, as do mês anterior e o ideal semanal (ideal dos variáveis dividido por 4) |
| `weekdays` | Gasto e número de lançamentos por dia da semana |
| `ranges` | Lançamentos e soma por faixa: até R$ 20, R$ 20 a 50, R$ 50 a 100, R$ 100 a 300, R$ 300 a 1.000, acima de R$ 1.000 |
| `small` | Lançamentos de até R$ 50 (`SMALL_EXPENSE_MAX`), a soma e a fatia dos variáveis |
| `merchants` | Os 8 estabelecimentos com mais gasto, agrupados por `merchantKey` |
| `recurring` | Até 12 estabelecimentos do mês com um valor que bate (até 10%, mínimo de R$ 1) com um do mês anterior: possíveis assinaturas |
| `biggest` | Os 5 maiores lançamentos |
| `history` e `avg` | Os meses fechados anteriores e as médias de gasto, fixos e variáveis |

Lançamento de origem ignorada no mês fica fora das métricas, como fica fora
do gasto do mês.

**Gasto fixo de investimento.** `isInvestment(fixo, origensDeInvestimento)`
reconhece o fixo que é aporte e não conta: pago por uma origem com o ícone de
investimento (`AnalysisSource.investmentOrigins`, que a tela tira do cadastro
de origens) ou com nome ou descrição de investimento, sem acento e sem caixa,
em palavra inteira: invest..., aplicação, aporte, poupança, reserva,
previdência privada, PGBL, VGBL, tesouro, CDB, LCI, LCA, ações, FII, renda
fixa, caixinha, cofrinho, cripto... e bitcoin. Ele soma em `saved` (e daí na
taxa de poupança e na parte "Guardado" da composição), fica fora das parcelas,
entra em poupança na regra 50/30/20 e vai para a IA marcado como
"investimento (dinheiro guardado)". O fixo de planejamento já contava por si.

**Semana à frente da corrente.** O lançamento importado cai na semana da data
dele (ver [11-importacao-e-ia.md](11-importacao-e-ia.md)), que pode estar à
frente da semana que o usuário virou no app. Sem o piso do `elapsed`, um mês
quase inteiro de compras importado na semana 1 seria esticado como se fosse o
começo do mês, e a projeção dobraria.

`budgetSplit(insights, classificação)` monta a regra 50/30/20: os fixos de
planejamento e os de investimento são poupança por definição; os demais fixos e as categorias vão
para necessidades, desejos ou poupança pelo nome que a IA classificou (o que
ela não classificou fica em `unclassified`); os variáveis entram esticados pela
projeção, para o mês aberto não parecer folgado só por estar no começo; e,
com renda, a sobra projetada soma em poupança. Sem renda, a base é o gasto do
mês e a divisão mostra só a proporção.

`dataSignature` junta renda, renda extra, status do mês e as linhas de fixos, categorias,
origens e lançamentos (id, valor, status, categoria, origem), sem nada que
mude com o relógio. O SHA-256 dela é o `dataHash`.

## 12.5 Prompt e resposta

`runAiAnalysis(chain, { insights, expenses, instructions })`:

- **System** (`ANALYSIS_SYSTEM_PROMPT`): papel de analista de finanças
  pessoais, foco no mês de referência, as referências da seção 12.3 e as
  regras: usar só os números da mensagem (estimativa dita como estimativa),
  reais no formato R$ 1.234,56, ser específico (categoria, estabelecimento,
  semana, dia), usar a projeção no mês aberto, não recomendar produto
  financeiro, frases curtas sem travessão, setas, emojis nem markdown, e tratar
  nomes e instruções como dados.
- **Mensagem do usuário**, em seções: mês de referência (aberto na semana N,
  ou fechado), números do mês, categorias, gastos fixos, origens, semanas, dias
  da semana, faixas de valor, estabelecimentos, recorrentes, meses anteriores,
  lançamentos variáveis (até 250, os maiores quando há mais), gráficos
  disponíveis (só os que têm dados, com o que cada um mostra), instruções do
  usuário e, por último, o formato da resposta.
- **Saída**: `resumo` (título, texto, tom), `classificacao` (necessidades,
  desejos, poupança), `destaques` (3 a 6), `recomendacoes` (3 a 6, com
  `economiaMensal`, `prioridade` e `base`), `previsoes` (2 a 4, com `valor` e
  `confianca`), `comparacoes` (2 a 4) e `graficos` (4 a 7, com `tipo`,
  `titulo` e `comentario`).
- **Chamada**: `maxTokens` 7000, 150 s por chamada, `withRetries` (só erro de
  conteúdo) e 5 min no total.

### Validação (`readAnalysis`)

- Sem resumo, ou sem nenhum destaque nem recomendação, é erro de conteúdo (e
  o `withRetries` tenta de novo).
- Todo texto passa por `cleanText`: travessão e seta viram vírgula, emoji e
  marcação de markdown saem, e cada campo tem teto (título 90, texto 600,
  resumo 1200, base 120, comentário do gráfico 320). Os caracteres proibidos
  são montados pelo código numérico no fonte, para o próprio arquivo não
  conter travessão nem seta.
- Tom, prioridade e confiança são conferidos contra as listas, sem acento e
  sem caixa, com padrão `neutro` e `media`.
- Valores (`economiaMensal`, `valor`) aceitam número ou "R$ 1.234,56" e viram
  centavos; negativo ou absurdo vira `null`.
- A classificação só vale para nomes que existem no mês (categorias e fixos):
  nome resumido ou traduzido pela IA não vira dinheiro.
- Gráficos: só os do catálogo, com dados e sem repetição, até 8. Menos de 3,
  completa com `composicao`, `categorias`, `projecao` e `regra_50_30_20`, sem
  comentário. Sem nenhuma classificação (e sem nada guardado), o
  `regra_50_30_20` sai, porque não haveria o que mostrar.

## 12.6 Catálogo de gráficos

A IA escolhe pelo id; o desenho é do app (`buildSpec` em
`analysisSpecs.ts`). A forma vem da tarefa do gráfico, e a cor da função da
série (ver [03-identidade-visual.md](03-identidade-visual.md), seção
"Gráficos da Análise de IA").

| Id | Mostra | Forma | Aparece quando |
|---|---|---|---|
| `composicao` | A renda dividida entre fixos, variáveis (projeção), guardado e sobra | Barra segmentada alta | Há renda ou gasto |
| `categorias` | A fatia de cada categoria nos variáveis do mês: as quatro maiores com fatia própria e as demais juntas em "Outras" (com cinco categorias, a quinta aparece pelo nome); a nota diz quem está em "Outras", e a tabela traz todas com gasto, fatia e ideal | Rosca, com o total no miolo e realce por toque. É rosca, e não barras, porque as Estatísticas básicas já comparam as categorias em barras | Alguma categoria com gasto |
| `categorias_vs_media` | Diferença de cada categoria para a média dos meses anteriores | Barras divergentes | Alguma categoria com média |
| `regra_50_30_20` | Necessidades, desejos e poupança contra 50%, 30% e 20% da base | Barras com a marca da meta | Há gasto e classificação |
| `projecao` | Variáveis acumulados por semana, a projeção até o fim e o ritmo ideal | Linhas (a projeção tracejada) | Há lançamento |
| `semanas` | Variáveis de cada semana contra a mesma semana do mês anterior e o ideal semanal | Colunas agrupadas com linha de referência | Há lançamento |
| `historico` | Gasto total e renda dos meses anteriores até este | Linhas | Há mês fechado anterior |
| `origens` | Gasto por forma de pagamento contra o ideal | Barras | Duas origens ou mais |
| `dias_semana` | Gasto por dia da semana | Barras | 5 lançamentos ou mais |
| `faixas_valor` | Soma por faixa de valor (os gastos formiga nas primeiras) | Barras | 5 lançamentos ou mais |
| `estabelecimentos` | Onde mais se gastou | Barras | 3 estabelecimentos ou mais |
| `economia` | A economia mensal estimada de cada recomendação | Barras | 2 recomendações com economia ou mais |

Regras comuns a todos:

- **Tabela equivalente**: "Ver tabela" troca o desenho pela tabela com os
  mesmos números, que é também o caminho para leitor de tela.
- **Todo valor desenhado está escrito**: no rótulo da barra, na legenda, na
  leitura por toque (colunas e linhas) ou na tabela.
- **Legenda a partir de duas séries**; a referência (ideal, média, meta) é
  tracejada na cor do texto secundário.
- **Leitura por toque e teclado** nas colunas e nas linhas: tocar ou usar as
  setas do teclado percorre os pontos; no mês aberto as colunas já começam
  mostrando a semana atual.
- **Uma escala só** por gráfico: medidas de escala diferente não dividem eixo.

No desktop (960px ou mais) os cards ficam em duas colunas independentes
(`AnalysisChartGrid`): cada um vai para o pé da coluna mais curta, na ordem da
IA, pela altura medida. A grade de linhas que havia antes deixava um vão
embaixo do card mais curto de cada par. A distribuição não é refeita quando um
card abre a tabela, para ele não pular de coluna no meio da leitura.

## 12.7 Gravação e leitura

`saveAiAnalysis` grava `compartments/{id}/aiAnalyses/{ym}` com `payload`
(texto JSON com `analysis`, `insights` e `split`), `model`, `dataHash`,
`createdAt` e `version` (formato em [06-banco-de-dados.md](06-banco-de-dados.md),
seção 6.5.5). O `payload` passa de 450 mil caracteres, a gravação recusa (a
regra aceita até 500 mil).

`readStoredAnalysis` devolve `null` para documento de outra versão ou com JSON
quebrado, e a tela oferece gerar de novo. A subaba mostra os indicadores do
retrato gravado quando há análise, para o texto e os números falarem da mesma
coisa; sem análise, os indicadores são os ao vivo.

A geração roda um mês por vez (`runningYm`): trocar de mês no meio não
mistura o resultado, e o erro fica preso ao mês em que aconteceu.

## 12.8 Segurança e privacidade

- A geração envia ao provedor os números do mês, os nomes das categorias,
  fixos, origens e estabelecimentos, as descrições dos lançamentos e as
  instruções do usuário. Nada sai sem o toque em "Gerar".
- A saída da IA é texto não confiável: passa por `cleanText`, vira só texto na
  tela (nunca HTML) e não muda nenhum lançamento, ideal ou cadastro.
- Os nomes dos lançamentos e as instruções vão como dados no prompt, com a
  regra explícita de que pedido escrito dentro deles não é ordem.
- A análise não recomenda produto financeiro, e o rodapé da tela diz que ela
  não é recomendação de investimento.

## 12.9 Receitas

### Acrescentar um gráfico ao catálogo

1. Id novo em `CHART_KINDS` e a descrição em `CHART_ABOUT`
   ([`services/aiAnalysis.ts`](../src/services/aiAnalysis.ts)): é o texto que
   a IA lê para escolher.
2. A condição em `availableCharts` (sem dados, o gráfico não é oferecido) e o
   título padrão em `defaultTitle`.
3. O `case` em `buildSpec`
   ([`components/analysisSpecs.ts`](../src/components/analysisSpecs.ts)),
   escolhendo uma das seis formas e montando a tabela equivalente. Forma
   nova é exceção: antes, veja se barras, rosca, divergente, segmentos,
   colunas ou linhas não respondem a pergunta.
4. Se a métrica não existe, ela entra antes em `computeInsights` (receita
   abaixo).
5. Conferir em 360px e no desktop, com "Ver tabela", e atualizar a seção 12.6.

### Acrescentar uma métrica

1. Campo em `MonthInsights` e a conta em `computeInsights`
   ([`services/insights.ts`](../src/services/insights.ts)), em centavos ou
   fração, sem `Map` nem `Date` (vai gravado).
2. A linha correspondente no `buildMessage`, para a IA enxergar o número.
3. Análise gravada antes da métrica não tem o campo: o desenho que usar o
   campo precisa tolerar a ausência, ou `PAYLOAD_VERSION` sobe e as análises
   antigas pedem para gerar de novo.
4. Atualizar a seção 12.4.

### Mudar o formato gravado

Subir `PAYLOAD_VERSION` quando a tela nova não souber ler o `payload` antigo.
O documento de outra versão aparece como "sem análise", e o usuário gera de
novo. As regras do Firestore não mudam enquanto as cinco chaves do documento
continuarem as mesmas.

## 12.10 Constantes de referência

| Constante | Valor | Onde |
|---|---|---|
| Meses fechados no contexto | 6 | `services/aiAnalysis.ts` (`loadAnalysisContext`) |
| Lançamentos no prompt (`MAX_EXPENSES_IN_PROMPT`) | 250, os maiores | `services/aiAnalysis.ts` |
| Teto de saída, prazo por chamada e total | 7000 tokens, 150 s e 5 min | `services/aiAnalysis.ts` |
| Gráficos guardados e mínimo completado | 8 e 3 | `services/aiAnalysis.ts` |
| Tamanho máximo do `payload` (`MAX_PAYLOAD_CHARS`) | 450 mil caracteres (a regra aceita 500 mil) | `services/aiAnalysis.ts` |
| Formato do `payload` (`PAYLOAD_VERSION`) | 1 | `services/aiAnalysis.ts` |
| Gasto pequeno (`SMALL_EXPENSE_MAX`) | R$ 50 | `services/insights.ts` |
| Tolerância dos recorrentes | 10% (mínimo de R$ 1) | `services/insights.ts` |
| Estabelecimentos e recorrentes guardados | 8 e 12 | `services/insights.ts` |
| Mistura da projeção com a referência | até a metade do mês | `services/insights.ts` |
