# 9. Contexto do produto

## 9.1 O que é

Cash Organizer é um organizador de gastos mensais de uso pessoal ou doméstico. O
objetivo não é contabilidade completa: é responder rápido a duas perguntas.

1. Posso gastar isso agora?
2. Como está o mês em relação ao que eu planejei?

A aba Planejamento acrescenta uma terceira, que olha para a frente: quanto
guardar por mês, e por quanto tempo, para chegar onde quero? A resposta volta
para o controle do mês como um gasto fixo, e é isso que liga o planejamento ao
resto do app.

Por isso a tela de abertura é a de adicionar gasto, e não um painel. Lançar um
gasto à mão é o modo padrão e tem que caber em poucos toques, com o contexto
(quanto resta na semana e no mês) visível na mesma tela. Na aba ao lado,
"Importar gastos", a fatura do cartão pode ser **importada**: o CSV (ou o ZIP
com o CSV) vira os gastos do mês depois de uma revisão de categorias, e a IA,
quando configurada, adianta essa revisão. Com a IA, a mesma aba também lê
**imagens** de gastos (prints, comprovantes, cupons), até 20 por envio.

Nas Estatísticas, além dos números do mês, a **Análise de IA** transforma o
mês em diagnóstico: o que está acontecendo, o que merece atenção, o que fazer,
o que esperar do fechamento e como o mês se compara aos anteriores, com
gráficos escolhidos para cada mês. O foco é o mês visualizado; o histórico
serve de comparação.

## 9.2 Para quem

Uso doméstico, por uma ou duas pessoas que compartilham as mesmas contas. Não há
conta de usuário nem papéis: quem tem o nome e a senha do compartimento tem
acesso total a ele. Isso é uma escolha de simplicidade, não um descuido, e limita
o produto a esse cenário de confiança mútua.

## 9.3 Conceitos

**Compartimento financeiro.** A subdivisão que guarda contas e gastos, com nome e
senha. Funciona como login. Serve para separar contextos ("casa", "pessoal",
"viagem") sem misturar dados.

**Renda mensal líquida.** O que entra por mês, já descontado o que não chega na
conta. É configuração do compartimento, editada na tela Gerenciar, e é a
referência do restante do mês: restante é renda menos total gasto. Cada mês
guarda uma cópia da renda que valia nele, para o mês fechado continuar
comparável. Não informada (zero), o resumo do mês volta a comparar o gasto com
o previsto.

**Renda extra do mês.** O que entra só naquele mês (um bico, um bônus, uma
venda). Fica no mês, não no compartimento: vem em zero, soma com a renda
líquida em todas as contas do mês e volta a zero quando o mês vira.

**Gasto fixo.** Conta que se repete todo mês (aluguel, internet, mensalidade). O
valor cadastrado é o previsto dele: gasto fixo não tem gasto ideal separado,
porque uma conta que se repete já é o próprio planejamento. Pode ser parcelado
("2 de 4"), e nesse caso a parcela avança a cada virada de mês e o gasto sai
sozinho depois da última.

**Categoria de gasto variável.** Agrupa lançamentos avulsos (mercado, gasolina).
Tem um gasto ideal do mês, e o ideal da semana é esse valor dividido por 4. Todo
compartimento nasce com a categoria "Avulso", que é a padrão até o usuário
transferir esse papel para outra.

**Origem do gasto.** De onde o dinheiro saiu: "Cartão C6 (Crédito)", "Pix ou
Transf.", "Cartão Nu", "Dinheiro". No lançamento variável é um segundo eixo de
classificação, independente da categoria (a categoria diz no que se gastou, a
origem diz por onde se pagou); no gasto fixo é parte do cadastro e responde "de
onde sai esta conta todo mês". É também a unidade de pagamento do mês: a aba
Pagamento pergunta, origem por origem, se aquela fatura já foi paga. Cada origem
tem um ícone e um tom, um gasto ideal do mês (como o da categoria, mas no eixo
de quem paga) e uma delas é a padrão, já escolhida ao adicionar gasto e ao
cadastrar um fixo.

**Gasto ideal.** O planejado, não o limite rígido. Nada impede o usuário de
gastar acima: a interface apenas mostra o excesso em vermelho. Existe na
categoria e na origem, não no gasto fixo. O previsto do mês é a soma dos valores
dos fixos com o ideal das categorias, e o da origem é uma comparação à parte,
porque é o mesmo dinheiro pelo outro eixo.

**Mês.** Unidade de tudo. O mês em aberto é o único que recebe lançamentos e
edições. Os anteriores ficam consultáveis, congelados.

**Status da linha.** Como está cada gasto fixo e cada categoria no mês. Existe
para que a virada de mês seja uma revisão consciente, e não automática.

**Planejamento.** Projeção no tempo do que se guarda por mês. Dois tipos:
"quanto vou juntar" (guardando um valor fixo por mês durante um prazo, quanto
haverá no fim) e "quanto guardar por mês" (com uma meta e um prazo, quanto é
preciso guardar por mês). Os dois aceitam o valor que já está guardado e um
rendimento opcional de renda fixa (taxa ao ano ou percentual do CDI, com
imposto de renda opcional), e mostram o resultado em gráfico e mês a mês.

**Gasto fixo de planejamento.** O valor mensal de um planejamento, incluído nos
gastos fixos pelo botão "Incluir no gasto fixo" (é a única forma de um plano
mexer no mês). Incluir é começar agora: o primeiro mês do plano passa a ser o
mês em aberto. É um gasto fixo parcelado (uma parcela por mês do prazo), com
selo próprio que mostra quantos meses faltam, pago na aba Pagamento como os
outros, mas só editado pela aba Planejamento.

**Planejamento em curso.** O plano que está nos gastos fixos. O que o Pagamento
diz de cada mês volta para ele: mês pago segue o planejado; mês pulado
(`Ignorar` ou `Sem gasto`) ou pago em parte (com o valor guardado informado)
aparece em vermelho, e o que faltou vai para o fim, prorrogando o prazo e
refazendo a projeção. Na última parcela o plano fica concluído.

**Importação de fatura.** O CSV da fatura do cartão (Nubank, C6 ou genérico)
lido direto, sem IA, e revisado antes de gravar. A origem é a mesma para a
fatura inteira; a categoria é revisada compra por compra. Compra à vista vira
lançamento variável; compra parcelada vira gasto fixo parcelado.

**Registro de importação.** O que impede a mesma compra de entrar duas vezes:
cada compra revisada fica registrada (importada ou ignorada), e a importação
seguinte só mostra o que ainda não entrou.

**Importação por imagem.** Imagens de gastos lidas pela IA e revisadas como
uma fatura. A IA lista os gastos de cada imagem e aponta a mesma compra vista
em mais de uma imagem, que fica de fora da revisão (recolhida, desmarcada).
Cada compra pode ter a própria origem, porque as imagens podem ser de lugares
diferentes.

**IA do compartimento.** Configuração opcional (provedor, modelos de reserva,
chave e instruções) que sugere a categoria e uma descrição legível de cada
compra importada, a partir das categorias do usuário e do que ele já
classificou, lê as imagens de gastos e escreve a análise do mês.

**Análise de IA.** O diagnóstico do mês escrito pela IA sobre números que o
app calculou (projeção, taxa de poupança, categorias contra a média, semanas,
parcelas, gastos pequenos, recorrentes). Fica gravada por mês e avisa quando os
lançamentos mudaram depois dela. Não é recomendação de investimento.

**Virada de mês.** Fecha o mês atual (gravando os totais para estatísticas) e
abre o próximo mantendo fixos e categorias. Só é liberada quando não há nenhuma
linha `Pendente`.

## 9.4 Decisões de produto que valem manter

| Decisão | Por quê |
|---|---|
| Adicionar gasto é a tela inicial | é a ação feita várias vezes por dia; as outras são semanais ou mensais |
| Valor em campo grande com `autoFocus` | o lançamento típico é valor mais categoria, nada mais |
| Semana virada pelo usuário, não pelo calendário | a semana de quem usa o app começa quando ele diz que começou (o mês vira no dia que ele fecha as contas, não no dia 1); quatro semanas fixas mantêm a comparação entre meses direta |
| Gasto importado cai na semana da data dele | a importação traz semanas de compras de uma vez; jogar tudo na semana corrente deixaria as outras vazias e a projeção do mês sem sentido. As semanas contam de 7 em 7 dias a partir do 5º dia útil do mês (o dia do salário) ou da compra mais antiga, o que vier primeiro |
| Histórico do mesmo dia na ordem de cadastro | é a ordem em que a pessoa lembra de ter lançado; a hora do relógio de um gasto com data escolhida não diz nada |
| Aviso de domingo em vez de virada automática | lembrar é barato e reversível, virar sozinho mexeria na conta da semana sem o usuário pedir |
| Ideal semanal é o ideal do mês dividido por 4 | mesma razão: previsibilidade acima de exatidão de calendário |
| Virada bloqueada por linha `Pendente` | força revisar cada conta antes de fechar o mês |
| Totais gravados ao fechar o mês | estatísticas baratas, sem reler o histórico inteiro |
| Remoção é desativação | o histórico dos meses fechados não pode mudar |
| `categoryName` copiado no lançamento | renomear ou remover a categoria não deixa o histórico ilegível |
| Pagamento acompanhado por origem, não por categoria | quem paga paga a fatura do cartão, não a categoria "mercado"; categoria é orçamento e continua valendo nas estatísticas e no ideal |
| Status da origem desce para os gastos fixos dela | marcar o cartão como pago e deixar as contas dele pendentes seria um estado que a própria tela mostra como meio pago; ainda assim cada fixo pode ser ajustado depois |
| Origem com linha de mês de status e ideal, sem valor gasto | o gasto dela é a soma do que saiu no mês, e soma calculada não precisa ser gravada; o ideal é planejamento e precisa ficar guardado para o mês fechado continuar comparável |
| Cor só no ícone da origem | o usuário precisa distinguir dois cartões de relance, e a identidade continua ouro sobre preto porque moldura e preenchimento não mudam |
| Ideal da origem fora do ideal do mês | categoria e origem são o mesmo dinheiro por eixos diferentes; somar os dois no total do mês contaria cada gasto duas vezes |
| Histórico do mês na aba Adicionar | é onde o usuário está depois de lançar; conferir e corrigir o gasto recém-incluído não deveria exigir trocar de tela |
| Data do lançamento livre, mas sempre dentro do mês em aberto | o mês do app é a referência da fatura, não o calendário |
| Trocar o mês de referência move o conteúdo junto | quem percebe no meio do mês que estava lançando na referência errada quer corrigir, não recomeçar; os cadastros não se movem porque já valem para todos os meses |
| Status `Ignorar` tira do gasto, mas não do previsto | serve para gasto que não deve entrar na conta do mês (reembolso, pagamento de terceiro) sem mexer no orçamento planejado |
| Restante do mês é contra a renda, não contra o previsto | o previsto cresce junto com cada gasto fixo novo (o valor da conta é o previsto dela), então o restante contra o previsto nunca se mexia ao incluir um fixo. Contra a renda, gasto novo diminui o restante na hora, que é a pergunta "quanto ainda tenho" |
| Gasto fixo sem gasto ideal próprio | o valor da conta já é o previsto do mês; um segundo número para a mesma coisa só criava a ilusão de orçamento nos fixos |
| Renda copiada para dentro do mês | mudar a renda de hoje não pode reescrever o restante de um mês já fechado, pela mesma razão que o ideal da categoria fica na linha do mês |
| Fixos em ouro e variáveis em prata na barra do mês | as duas metades do gasto respondem a perguntas diferentes (conta que chega e escolha do dia), e a linha de detalhe abaixo da barra já era a legenda natural das duas cores |
| Planejamento sem saldo informado | o app é de controle do mês; acompanhar o saldo real exigiria lançar aportes e rendimentos, que é extrato. O plano em curso conta com o que foi pago no Pagamento, e é isso que o mantém honesto sem virar extrato |
| Plano só mexe no mês pelo botão "Incluir no gasto fixo" | planejar é experimentar valores e prazos; se cada plano salvo mexesse no previsto do mês, simular viraria comprometer dinheiro |
| Incluir move o primeiro mês do plano para o mês em aberto | o botão está sempre disponível: um plano pensado para começar depois não fica esperando o mês chegar, e um que começaria antes não entra com meses que ninguém pagou |
| Limpar os gastos variáveis do mês com confirmação dupla | quem importou errado (ou quer importar de novo) não deveria apagar lançamento por lançamento; mas apagar o mês inteiro não tem volta, então o primeiro passo mostra o que sai e o segundo pede a palavra digitada, que não sai de dois toques no mesmo lugar |
| "Já no app" é o que existe no app, não o que já foi importado | o registro de importação lembra o que passou pela revisão, mas depois de apagar o lançamento a compra não está mais no app; escondê-la deixaria o mês vazio com a importação dizendo que está tudo lá |
| Gasto fixo de planejamento só editado pela aba Planejamento | ele espelha o plano; editado na tela Gerenciar, o valor e as parcelas discordariam do plano até a próxima gravação dele |
| O que faltou vai para o fim, prorrogando o prazo | pular um mês não muda o objetivo do plano, muda quando ele chega; aumentar o valor dos meses seguintes mexeria no orçamento de todos eles sem o usuário pedir |
| Pago em parte pede o valor guardado | o status sozinho não diz quanto faltou, e o plano precisa do número para saber quanto empurrar |
| Tirar dos gastos fixos descarta o histórico | sem o gasto fixo o plano não está mais em curso; manter o histórico de um curso interrompido deixaria a projeção presa a meses que não vão continuar |
| Plano guarda as entradas, não o resultado | o resultado depende da conta (juros, imposto, arredondamento); guardando só as entradas, melhorar a conta corrige todos os planos sem migrar dado |
| Valor mensal do plano entra como gasto fixo parcelado | o parcelamento já existente mostra a posição no prazo, avança na virada e sai sozinho no fim; "quantos meses faltam" é a própria parcela |
| Planejamento depois de um separador na navegação | as quatro primeiras abas são o controle do mês; o planejamento olha para meses e anos à frente, e o separador diz isso sem texto |
| Rendimento recolhível e opcional | o plano mais comum (guardar um valor por um tempo) não precisa dele, e aberto ele dobraria o formulário no celular |
| Depósito no fim do mês na projeção | é a hipótese conservadora e bate com o gasto fixo, que é pago ao longo do mês |
| Meta arredondada para cima no centavo | um centavo a menos por mês deixaria a meta para trás |
| Lançar à mão é o modo padrão; importar gastos fica na aba da direita | lançar é a ação feita várias vezes por dia; importar acontece uma vez por fatura (ou por lote de comprovantes) e já traz vários gastos de uma vez |
| Leitura direta do CSV primeiro, IA depois | a importação funciona sem chave, sem custo e offline; a IA melhora a organização, mas nunca é condição. A imagem é a exceção: sem IA não há quem a leia |
| Até 20 imagens por envio, escolhidas na bandeja | cada imagem pesa no tempo e no custo da leitura; com o limite à vista, o usuário escolhe o que importa em vez de o app cortar sem avisar. O ZIP pode trazer mais, e as que sobram entram desmarcadas |
| Repetida entre imagens fica de fora, mas visível | prints que se sobrepõem são o caso comum; a IA pode errar, então a repetida fica na revisão, recolhida, para o usuário marcar |
| Valor, data e origem editáveis na revisão de imagens | a leitura de uma foto pode errar o número, e os comprovantes de um envio podem ser de cartões diferentes |
| A IA escreve, o app calcula | todo número da análise e dos gráficos vem das contas do app; a IA interpreta, escolhe os gráficos e estima a economia das recomendações, mas não inventa valor. O texto e o gráfico nunca discordam |
| Análise gravada por mês, gerada só quando o usuário pede | a geração custa tempo e dinheiro da chave; gravada, abre em qualquer aparelho, e o aviso de desatualizada diz quando vale gerar de novo |
| Análise sustentada por referências conhecidas | regra 50/30/20, pague-se primeiro, reserva de emergência, comprometimento de renda (BCB), contabilidade mental, gastos formiga: recomendação com base é mais confiável e mais fácil de aceitar que conselho genérico |
| Origem uma vez por fatura, categoria por compra | a fatura é de um cartão só; a categoria é que muda de compra para compra |
| Revisão antes de gravar, sempre | a categoria sugerida (pela IA ou pelo histórico) é palpite; gravar sem olhar espalharia erro pelo orçamento do mês |
| Compra parcelada vira gasto fixo parcelado | o parcelamento do app já avança na virada e sai no fim: as próximas parcelas aparecem sozinhas, sem esperar a próxima fatura |
| Compra com a mesma data e valor de algo do app vem desmarcada, como cópia | o CSV da fatura aberta pode ser importado todo dia, e o banco muda o título da compra de um dia para o outro: sem isso as mesmas compras voltariam sempre. Data e valor iguais não provam que é a mesma compra, então ela fica na revisão, recolhida, para o usuário marcar |
| Compra desmarcada não volta | desmarcar é decidir; perguntar de novo a cada importação seria ruído |
| Excluir um lançamento importado não o faz voltar | a compra já foi revisada; voltar na próxima importação desfaria a exclusão |
| Escolha do histórico vence a sugestão da IA | o histórico é a classificação do próprio usuário; a IA completa o que ele ainda não sabia |
| Categoria padrão não ensina | é onde cai o que ninguém classificou; aprender com ela travaria a compra no padrão |
| IA chamada do navegador, chave cifrada com a senha | o app não tem servidor, e a chave em claro no Firestore seria de quem soubesse o id do compartimento |
| Tema único e escuro, sem botão de troca | a identidade é ouro sobre preto puro; uma versão clara exigiria uma segunda paleta e não traria nada ao uso no celular |

## 9.5 O que o produto não faz (e não deveria fazer sem decisão explícita)

- não tem múltiplos usuários, permissões nem trilha de auditoria;
- importa fatura de cartão em CSV (direto ou em ZIP) e imagens de gastos
  lidas pela IA: não lê PDF e não importa extrato de conta corrente em
  arquivo (o Pix entra à mão ou pela imagem do comprovante);
- não busca a fatura no email: ela entra só pelo arquivo anexado na tela (a
  busca no Gmail e no Outlook existiu e foi removida por decisão do usuário,
  ver [11-importacao-e-ia.md](11-importacao-e-ia.md), seção 11.6);
- não tem lançamento de receita, extrato nem saldo acumulado: a renda é um
  número só, configurado no compartimento, que serve de referência do mês;
- o planejamento acompanha só o que foi pago no Pagamento: não registra aportes
  avulsos nem o rendimento real, não consulta taxas do mercado (o CDI é
  digitado) e não considera taxa de custódia nem variação da taxa no prazo;
- não tem carteira de investimentos nem relatórios exportáveis;
- a Análise de IA não recomenda produto financeiro, banco, corretora nem
  investimento específico, e não é gerada sozinha: só quando o usuário pede;
- não faz conversão de moeda: tudo é BRL;
- não tem recuperação de senha.

## 9.6 Glossário rápido

| Termo na interface | No código |
|---|---|
| Compartimento | `Compartment`, coleção `compartments` |
| Gasto fixo (cadastro) | `FixedExpense`, coleção `fixedExpenses` |
| Gasto fixo (linha do mês) | `FixedEntry`, subcoleção `fixedEntries` |
| Categoria (cadastro) | `Category`, coleção `categories` |
| Categoria (linha do mês) | `CategoryEntry`, subcoleção `categoryEntries` |
| Lançamento | `VariableExpense`, subcoleção `expenses` |
| Origem do gasto (cadastro) | `Origin`, coleção `origins` |
| Origem do gasto (linha do mês) | `OriginEntry`, subcoleção `originEntries` |
| Gasto ideal (da categoria ou da origem) | `idealAmount` |
| Renda mensal líquida (cadastro) | `compartment.monthlyIncome` |
| Renda mensal líquida (do mês) | `month.income` |
| Valor | `amount` |
| Mês em aberto | `compartment.currentMonth` com `month.status === 'open'` |
| Planejamento | `Plan`, coleção `plans` |
| Quanto vou juntar / Quanto guardar por mês | `kind: 'accumulate'` / `kind: 'goal'` |
| Gasto fixo de planejamento | `FixedExpense` (e `FixedEntry`) com `planId` |
| Planejamento em curso | `Plan.trackedFrom` preenchido e o gasto fixo dele ativo |
| Mês pulado / pago em parte | `PlanMonthRecord` com `paid` zero / menor que `planned`; na linha, `paidAmount` |
| Virar mês | `closeMonth` |
| Importar gastos (fatura ou imagens) | `prepareImport` e `commitImport` |
| Bandeja de imagens | `ImageImportTray`, `TrayImage` |
| Repetidas entre imagens | `CopyMatch` com `kind: 'image'`, `findImageRepeats` |
| Estatísticas básicas / Análise de IA | `StatsTab` (`'basic'` / `'ai'`) |
| Análise de IA (gravada) | `StoredAnalysis`, coleção `aiAnalyses` |
| Registro de importação | `ImportedItem`, coleção `importedItems` |
| Configurações de IA | `settings/ai`, `AiSettingsScreen` |
