# 1. Arquitetura

## 1.1 Visão geral

O Cash Organizer Web é um SPA que fala **direto com o Firestore**, sem backend
próprio e sem servidor de API. Não há autenticação do Firebase Auth: o controle
de acesso é o par nome + senha do compartimento, validado no cliente contra o
hash guardado no documento do compartimento.

Fora do Firestore, o navegador fala com um serviço externo, sempre por
`services/`: os provedores de IA (Claude, OpenAI, Gemini ou Ollama), que
organizam os gastos importados, leem as imagens de gastos e escrevem a análise
do mês. Ver [11-importacao-e-ia.md](11-importacao-e-ia.md) e
[12-analise-de-ia.md](12-analise-de-ia.md).

As regras de segurança e as functions do Firebase vivem em outro repositório,
`cash-organizer-functions`. Alterações de permissão de leitura e escrita não são
feitas aqui.

```mermaid
flowchart TD
  A["main.tsx"] --> B["App.tsx"]
  B --> C["LoginScreen"]
  B --> D["Shell (topbar, conteúdo, navbar)"]
  D --> E["AddExpenseScreen"]
  D --> F["MonthScreen (modo estatísticas)"]
  D --> G["MonthScreen (modo pagamento)"]
  D --> H["ManageScreen"]
  D --> P["PlanningScreen (lista, PlanForm, PlanView)"]
  D --> Q["AiSettingsScreen (botão do topo)"]
  E --> R["StatementImport, ImageImportTray e ImportReview"]
  E --> I["hooks useMonthData, useConfig e usePlans"]
  R --> S["services imports, ai, aiImages, aiProviders"]
  Q --> S
  S --> T[("Provedores de IA")]
  F --> U["AiAnalysisView e AnalysisChart (subaba Análise de IA)"]
  U --> V["services insights e aiAnalysis"]
  V --> S
  V --> K
  F --> I
  G --> I
  P --> I
  H --> J
  P --> J
  E --> J["services (months, expenses, origins, plans, compartments, session)"]
  I --> K["firebase.ts (db)"]
  J --> K
  K --> L[("Firestore")]
```

## 1.2 Estrutura de pastas

```
src/
  main.tsx                  boot do React e registro do service worker
  App.tsx                   sessão, shell, navegação entre as cinco telas e a de IA
  firebase.ts               initializeApp e initializeFirestore com cache offline
  styles.css                folha de estilo global única (todo o CSS do app)
  types.ts                  tipos de domínio e ENTRY_STATUSES
  components/
    LoginScreen.tsx         entrada e criação de compartimento
    AddExpenseScreen.tsx    tela principal: lançar à mão ou importar gastos
    StatementImport.tsx     card de importação de gastos (fatura, imagens, ZIP, IA)
    ImageImportTray.tsx     bandeja das imagens: miniaturas, seleção de até 20, envio
    ImportReview.tsx        revisão dos gastos importados, uma linha por compra
    AiSettingsScreen.tsx    configurações de IA (botão do topo)
    AiModelChain.tsx        editor da fila de modelos de IA
    MonthScreen.tsx         mês corrente: pagamento e estatísticas (com as subabas)
    ManageScreen.tsx        renda mensal, cadastro de fixos e categorias
    ClearMonthExpenses.tsx  limpeza dos gastos variáveis do mês (Gerenciar), com dupla confirmação
    StatsView.tsx           subtela de estatísticas usada pelo MonthScreen
    AiAnalysisView.tsx      subaba Análise de IA: indicadores, texto da IA e gráficos
    AnalysisChart.tsx       desenho dos gráficos da análise (barras, rosca, segmentos, colunas, linhas) e tabela
    AnalysisChartGrid.tsx   gráficos da análise em duas colunas independentes no desktop
    analysisSpecs.ts        dados de cada gráfico do catálogo (conta pura, sem JSX)
    AddStatsCard.tsx        card de estatísticas com abas da tela Adicionar
    MonthSummaryCard.tsx    card de resumo do mês (reutilizado)
    ExpenseHistory.tsx      histórico do mês (subabas variáveis e fixos)
    ManageOrigins.tsx       cadastro de origens do gasto e modal de ícone
    OriginIcon.tsx          catálogo de ícones e tons da origem
    PlanningScreen.tsx      aba Planejamento: lista e navegação entre as subpáginas
    PlanForm.tsx            subpágina de criação e edição de um planejamento
    PlanView.tsx            subpágina de visualização (gráfico, mês a mês, inclusão no mês)
    PlanChart.tsx           gráfico da projeção (SVG mais rótulos em HTML)
    PlanSummary.tsx         resultado do plano, usado no formulário e na visualização
    PlanBadge.tsx           selo do gasto fixo de planejamento nas listas do mês
    shared.tsx              componentes genéricos reutilizáveis
  hooks/
    useMonthData.ts         useMonthData, useConfig, usePlans, useAiConfig,
                            useAiAnalysis e useAnalysisContext
    useKeyboardInset.ts     mede o teclado virtual e publica --keyboard-inset
  services/
    compartments.ts         criar, abrir, buscar, preferências e renda do compartimento
    session.ts              sessão no localStorage e a chave dos segredos em memória
    months.ts               ciclo de vida do mês, semana corrente e totais
    expenses.ts             lançamentos, gastos fixos, categorias e linhas do mês
    origins.ts              cadastro de origens e a linha de origem do mês
    plans.ts                planejamentos e o gasto fixo de planejamento
    imports.ts              rascunho da revisão e gravação dos gastos importados
    importExisting.ts       o que já está no app para a importação: cópias e conferência do registro
    ai.ts                   configuração de IA e a organização dos gastos
    aiImages.ts             leitura de gastos por imagem e repetidos entre imagens
    aiProviders.ts          provedores de IA (texto e imagem), fila de modelos e quarentena
    insights.ts             métricas do mês para a análise (conta pura, sem banco)
    aiAnalysis.ts           análise de IA do mês: prompt, validação e gravação
  utils/
    crypto.ts               SHA-256 da senha, AES-GCM da sessão e dos segredos
    csv.ts                  leitura de CSV, valor e data de fatura
    statement.ts            formatos de fatura, parcelas e chaves de importação
    zip.ts                  leitor de ZIP, inclusive protegido por senha
    images.ts               imagens de gastos: limites, ZIP de imagens, redução, base64
    chart.ts                escala dos eixos dos gráficos (passo redondo e marcas)
    dates.ts                chaves de mês e dia, semana do mês, rótulos pt-BR
    money.ts                formatBRL, formatBRLCompact e digitsToCents
    projection.ts           conta da projeção do planejamento (juros, IR, meta)
public/icons/               ícones do PWA
.github/workflows/deploy.yml  build e deploy no GitHub Pages
```

## 1.3 Camadas e responsabilidades

| Camada | Onde | Pode fazer | Não pode fazer |
|---|---|---|---|
| Boot | `main.tsx` | montar o React, registrar o service worker | lógica de negócio |
| Aplicação | `App.tsx` | restaurar sessão, escolher a tela, guardar o mês corrente | ler ou escrever no Firestore direto |
| Telas | `components/*Screen.tsx` | estado de formulário, chamadas a serviços, montagem visual | montar query do Firestore |
| Componentes genéricos | `components/shared.tsx` | UI sem conhecimento de domínio | importar serviços ou tipos de domínio |
| Hooks | `hooks/*.ts` | assinar coleções com `onSnapshot` e devolver estado, ou observar o ambiente do navegador | escrever no banco |
| Serviços | `services/*.ts` | toda leitura e escrita no Firestore, chamadas aos provedores de IA, regras de consistência | renderizar JSX |
| Utilitários | `utils/*.ts` | funções puras, sem React e sem Firestore | acessar `db` |

Regra prática: se um componente precisa de `collection`, `doc` ou `onSnapshot`,
a função está no lugar errado. Ela pertence a `services/` ou a um hook.

## 1.4 Estado da aplicação

Não existe Redux, Zustand, Context nem React Query. O estado vem de três lugares:

1. **Tempo real do Firestore.** `useMonthData` assina o documento do mês e as
   quatro subcoleções (`fixedEntries`, `categoryEntries`, `originEntries`,
   `expenses`); `useConfig` assina os cadastros de `fixedExpenses`, `categories`
   e `origins`, mais a renda mensal líquida do documento do compartimento;
   `usePlans` assina os planejamentos, só enquanto a aba Planejamento está
   aberta; `useAiAnalysis` assina a análise de IA gravada do mês, só enquanto
   a subaba Análise de IA está aberta. Como
   a escrita vai direto ao
   Firestore, a tela se atualiza sozinha depois de qualquer serviço, sem
   invalidação manual de cache.
2. **Estado local de tela.** `useState` dentro de cada componente para formulário,
   modal aberto, `busy` durante gravação e mensagem de `flash`.
3. **Derivado.** `useMemo` sobre os dados assinados, principalmente
   `computeTotals` de [`services/months.ts`](../src/services/months.ts) e
   `projectPlan` de [`utils/projection.ts`](../src/utils/projection.ts). O
   resultado do planejamento nunca é gravado: o plano guarda as entradas da
   simulação e a tela recalcula. A exceção é a análise de IA, que grava o
   retrato das métricas (`computeInsights`) junto com o texto da IA, porque o
   texto fala daqueles números (ver [12-analise-de-ia.md](12-analise-de-ia.md)).

O `App` guarda o `currentMonth` em estado próprio porque o `MonthScreen` pode
mudá-lo (virar mês ou definir outro mês como aberto) e as demais telas precisam
acompanhar. A propagação é feita pelo callback `onCurrentMonthChange`.

## 1.5 Boot e sessão

1. `main.tsx` chama `registerSW({ immediate: true })` e monta `<App />` em
   `StrictMode`.
2. `App` chama `restoreSession()`: lê o `localStorage`, decifra a senha com a
   chave AES do dispositivo e revalida contra o Firestore com `openCompartment`.
   Qualquer falha limpa a sessão e devolve `null`.
3. Com sessão válida, `App` chama `ensureMonth(compartmentId, currentMonth)`, que
   cria o mês se ele não existir e reconcilia as linhas com os cadastros quando
   ele já existe e está aberto.
4. Sem sessão, renderiza `LoginScreen`.

Detalhes de criptografia e chaves do `localStorage` estão em
[06-banco-de-dados.md](06-banco-de-dados.md).

## 1.6 Navegação

Não há router nem URL por tela. O `Shell` guarda `view` (`'add' | 'stats' |
'payment' | 'manage' | 'planning'`, mais `'ai'`) em `useState` e renderiza a tela
correspondente. A tela de IA não é aba: abre pelo botão com o ícone de brilho
no topo, não acende nenhuma aba da navbar e o voltar dela retorna à aba de
onde veio (`lastView`). A navbar fica embaixo no celular e vira uma barra no topo a
partir de 720px, com a ordem visual controlada por `order` no CSS. Um separador
(`.nav-sep`) divide as quatro abas do controle do mês da aba Planejamento, que
olha para os próximos meses e anos. Como não existe rota, também não existe
deep link nem histórico do navegador entre telas: o botão voltar do celular sai
do app.

A aba Estatísticas tem duas subabas no topo, Estatísticas básicas e Análise de
IA. A escolhida fica em `statsTab`, no `Shell`, para sobreviver à troca de aba
na navbar.

As subpáginas do Planejamento (formulário e visualização) seguem a mesma ideia:
o `PlanningScreen` guarda a página aberta em estado (`Page`), com o id do plano,
e o botão de voltar do cabeçalho troca esse estado. Sair da aba volta para a
lista.

## 1.7 Configuração e ambiente

- As credenciais do Firebase chegam por variáveis `VITE_FIREBASE_*` lidas em
  [`src/firebase.ts`](../src/firebase.ts). Em desenvolvimento vêm do `.env`
  (modelo em `.env.example`); no deploy vêm das secrets do GitHub Actions.
- `VITE_BASE_PATH` define o `base` do Vite. Local fica `/`; no GitHub Pages o
  workflow injeta `/cash-organizer-web/`.
- `VITE_FIRESTORE_EMULATOR_HOST` (opcional) aponta o SDK para o emulador local.
- O Firestore é inicializado com `persistentLocalCache` e
  `persistentSingleTabManager`, o que dá cache offline em IndexedDB e sincronismo
  ao reconectar. Por isso o app abre e mostra os últimos dados mesmo sem rede.

## 1.8 Onde colocar código novo

| Preciso de... | Vá para |
|---|---|
| Nova operação de banco | função nova em `services/` (`months.ts` para ciclo do mês, `expenses.ts` para lançamentos, cadastros de fixos e categorias e linhas do mês, `origins.ts` para origens, `plans.ts` para planejamentos e o gasto fixo de planejamento) |
| Nova conta de projeção (juros, imposto, prazo) | função pura em `utils/projection.ts` |
| Novo cálculo sobre dados do mês | `computeTotals` ou uma função pura em `services/months.ts` |
| Nova formatação de valor ou data | `utils/money.ts` ou `utils/dates.ts` |
| Novo formato de fatura ou regra de leitura de CSV | `utils/statement.ts` e `utils/csv.ts` |
| Novo provedor de IA | `services/aiProviders.ts` (ver [11-importacao-e-ia.md](11-importacao-e-ia.md), seção 11.13) |
| Nova funcionalidade que usa IA | função em `services/ai.ts`, ou serviço próprio quando o uso é grande (como `aiImages.ts` e `aiAnalysis.ts`), chamando `runCompletion` |
| Nova métrica do mês para a análise | `computeInsights` em `services/insights.ts` (conta pura) |
| Novo gráfico da Análise de IA | `CHART_KINDS` em `services/aiAnalysis.ts` e `buildSpec` em `components/analysisSpecs.ts` (ver [12-analise-de-ia.md](12-analise-de-ia.md)) |
| Novo campo persistido | tipo em `types.ts` mais escrita no serviço mais documentação em `06-banco-de-dados.md` |
| Novo controle visual usado em duas telas ou mais | `components/shared.tsx` |
| Nova tela | `components/NomeScreen.tsx` mais entrada em `View` e na navbar do `App.tsx` |
