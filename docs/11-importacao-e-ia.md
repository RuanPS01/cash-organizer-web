# 11. Importação de gastos e serviço de IA

Documento de referência da alimentação do mês por importação: a fatura de
cartão em CSV (os formatos conhecidos, o caminho do arquivo até a revisão), as
imagens de gastos lidas pela IA (seção 11.5.1), o registro que impede
duplicata e o serviço de IA que organiza os gastos. A Análise de IA do mês usa
o mesmo serviço e tem documento próprio,
[12-analise-de-ia.md](12-analise-de-ia.md).

O serviço de IA segue o desenho do serviço de IA do Colab Notebook Arena
(provedores atrás de uma função só, fila de modelos com reserva e quarentena,
saída em JSON no texto, repetição só para erro de conteúdo, prazo da operação
inteira), adaptado a um app **sem servidor**: aqui quem chama o provedor é o
navegador. A seção 11.12 lista o que foi trazido, o que mudou e o que ficou de
fora.

> Este documento segue as regras de [00-regras-para-ia.md](00-regras-para-ia.md).
> Ao mudar qualquer peça descrita aqui (formato de fatura, chave de
> importação, prompt, limite, precedência de configuração), atualize a seção
> correspondente no mesmo trabalho.

## 11.1 Visão geral e decisões

A tela Adicionar abre no modo **Lançar à mão**, o principal; a aba ao lado,
**Importar gastos**, é onde o usuário escolhe a origem (na fatura, a mesma para
todas as compras), anexa o CSV (ou o ZIP com o CSV dentro) ou as imagens dos
gastos, e revisa a categoria de cada compra antes de gravar. Só aparece o que
ainda não entrou no app.

```mermaid
flowchart TD
  A["CSV ou ZIP anexado"] --> C["readStatementFile"]
  A2["Imagens ou ZIP de imagens"] --> B["Bandeja: shrinkImage, até 20 marcadas"]
  B --> B2["readImagesWithAi e findImageRepeats"]
  B2 --> G
  C --> D{"ZIP protegido?"}
  D -- "sim, sem senha" --> E["Pede a senha do ZIP"]
  E --> C
  D -- "não" --> F["parseStatement: banco, compras, parcelas, créditos"]
  F --> G["prepareImport: tira o que já está no registro, sugere categoria"]
  G --> H{"IA configurada e ligada?"}
  H -- "sim" --> I["categorizeWithAi: categoria e descrição"]
  H -- "não" --> J["Revisão"]
  I --> J
  J --> K["commitImport: lançamentos, fixos parcelados e registro no mesmo lote"]
```

| Decisão | Como ficou | Por quê |
|---|---|---|
| Lançar à mão é o modo padrão, importar fica ao lado | Aba "Lançar à mão" à esquerda e aberta por padrão; "Importar gastos" à direita | Lançar é a ação feita várias vezes por dia; importar acontece uma vez por fatura. A escolha da aba fica guardada no compartimento |
| Origem escolhida uma vez por fatura | Fileira de chips da origem no card de importação | A fatura é de um cartão só: perguntar compra por compra seria repetir a mesma resposta |
| Compra parcelada vira gasto fixo parcelado | "Parcela 2/3" entra como fixo com parcela 2 de 3, na origem da fatura | O parcelamento que já existe no app avança na virada e sai sozinho no fim: as próximas parcelas aparecem nos meses seguintes sem nova importação |
| Registro de importação por compra | `importedItems`, um documento por compra revisada, com id igual ao hash da chave | A importação só cria o que não entrou, mesmo que o lançamento esteja em outro mês ou que a fatura repita dias da anterior |
| Compra desmarcada também vai para o registro | Como `skipped` | Desmarcar é decidir que ela não entra; voltar a perguntar a cada importação seria ruído |
| Registro de compra importada confere se o lançamento existe | Lançamento excluído ou fixo removido faz a compra voltar como nova | O registro diz o que já passou pela revisão, mas o que conta para "já no app" é o que está no app: depois de apagar os gastos do mês, a importação tem que trazer tudo de novo |
| Leitura direta antes da IA | Formatos conhecidos são lidos por código, sem IA; a IA só sugere categoria e descrição | A importação pura funciona sem chave, sem custo e offline; a IA melhora a organização, mas nunca é condição |
| Agnóstico de provedor | Claude, OpenAI, Gemini e Ollama atrás de `runCompletion` | Trocar de provedor (ou de custo) não toca na funcionalidade |
| Fila de modelos com reserva | Até 6 modelos; o que falha vai para a quarentena em memória | Um modelo no limite de uso não pode travar a importação |
| Chamada direta do navegador | `fetch` para a API de cada provedor, sem SDK e sem servidor | O app não tem servidor (plano Spark do Firebase) e evita dependência nova |
| Chave cifrada com a senha do compartimento | AES-GCM com chave derivada por PBKDF2 da senha | O documento do compartimento é legível por quem sabe o id; a chave em claro ali seria de qualquer um |
| Saída por JSON no texto | O prompt pede "responda APENAS com o objeto JSON", o app extrai e valida à mão | Funciona igual nos quatro provedores, sem JSON mode nem tool use |
| Só arquivo anexado, sem email | A fatura entra pelo anexo da tela; a busca no Gmail e no Outlook foi removida | Decisão do usuário (ver seção 11.6) |
| Imagem vira fatura | A leitura por imagem devolve o mesmo `ParsedStatement` (formato `images`) | Registro, cópias, sugestão de categoria, revisão e gravação são os mesmos da fatura: nada disso foi escrito duas vezes |
| Leitura e repetidos em etapas separadas | Imagens em grupos de 4; depois, uma chamada só de texto com a lista inteira | Grupo pequeno dá resposta curta e prazo previsível; a busca de repetidos precisa ver todas as imagens juntas |
| Redução no navegador | JPEG de no máximo 1600 px assim que a imagem entra na bandeja | A foto do celular tem de 3 a 8 MB; reduzida, a bandeja não pesa no aparelho e o envio passa longe do limite por imagem dos provedores |

## 11.2 Mapa de arquivos

| Camada | Arquivo | Responsabilidade |
|---|---|---|
| Utilitário | [`utils/csv.ts`](../src/utils/csv.ts) | Separador, células com aspas, BOM, Latin-1, valor em centavos (`parseAmountCents`) e data (`parseDayKey`) |
| Utilitário | [`utils/statement.ts`](../src/utils/statement.ts) | Formatos de fatura, `parseStatement`, `readStatementFile` (CSV ou ZIP), parcelas, chaves de importação, `merchantKey`, `tidyTitle` |
| Utilitário | [`utils/zip.ts`](../src/utils/zip.ts) | Leitor de ZIP com `DecompressionStream` e a criptografia tradicional do ZIP, com a senha que o usuário informa; `listZipNames` lista sem descompactar |
| Utilitário | [`utils/images.ts`](../src/utils/images.ts) | Limites da importação por imagem, `isImageFile`, `zipContent` (CSV, imagens ou nada), `readZipImages`, `shrinkImage` e `blobToBase64` |
| Utilitário | [`utils/crypto.ts`](../src/utils/crypto.ts) | `deriveSecretKey`, `sealSecret` e `openSecret` (segredos do compartimento) |
| Serviço | [`services/imports.ts`](../src/services/imports.ts) | `prepareImport` (rascunho da revisão) e `commitImport` (gravação em lote com o registro) |
| Serviço | [`services/aiProviders.ts`](../src/services/aiProviders.ts) | Adaptadores dos quatro provedores, `runCompletion`, quarentena, `resolveAiChain`, `chainHealth`, `listModels`, `parseJsonObject`, `providerMessage` |
| Serviço | [`services/ai.ts`](../src/services/ai.ts) | Configuração gravada (`settings/ai`), instruções padrão, `testAiChain`, `categorizeWithAi` (prompt, validação, repetição, prazo), `withRetries` e `withDeadline` |
| Serviço | [`services/aiImages.ts`](../src/services/aiImages.ts) | `readImagesWithAi` (leitura com visão), `findImageRepeats` (repetidos entre imagens) e `repeatMatches` |
| Serviço | [`services/session.ts`](../src/services/session.ts) | `unlockSecrets` e `compartmentSecret`: a chave dos segredos em memória |
| Hook | [`hooks/useMonthData.ts`](../src/hooks/useMonthData.ts) | `useAiConfig`: assina a configuração de IA e a entrega decifrada |
| Tela | [`components/StatementImport.tsx`](../src/components/StatementImport.tsx) | Card de importação: origem, anexo, senha do ZIP, bandeja de imagens e IA |
| Tela | [`components/ImageImportTray.tsx`](../src/components/ImageImportTray.tsx) | Bandeja: miniaturas, seleção de até 20, remover, limpar e enviar |
| Tela | [`components/ImportReview.tsx`](../src/components/ImportReview.tsx) | Revisão: uma linha por compra nova, com as seções recolhidas de cópias e de repetidas entre imagens |
| Tela | [`components/AiSettingsScreen.tsx`](../src/components/AiSettingsScreen.tsx) | Configurações de IA (botão do topo): fila de modelos e instruções |
| Tela | [`components/AiModelChain.tsx`](../src/components/AiModelChain.tsx) | Editor da fila e seletor de modelo com a lista ao vivo |

## 11.3 Formatos de fatura

`parseStatement` lê o cabeçalho, normalizado sem acento e sem caixa, e
reconhece o banco por ele. As colunas são achadas por apelido, com comparação
exata (`valor (em us$)` nunca vira o valor).

| Formato | Como é reconhecido | Colunas usadas | Particularidades |
|---|---|---|---|
| Nubank | Cabeçalho exatamente `date,title,amount` | data ISO, título, valor | Valor com vírgula decimal entre aspas (`"24,90"`). Parcela no fim do título: `Js Direcao Hidraulica - Parcela 2/3` e `Pix no Crédito - Fulano - 2/7`. A data da parcela é a do lançamento dela |
| C6 Bank | `Final do Cartão` ou `Nome no Cartão`, ou `Data de Compra` mais `Valor (em R$)` | `Data de Compra` (dd/mm/aaaa), `Descrição`, `Parcela` (`Única` ou `2/4`), `Valor (em R$)` (ponto decimal), `Categoria` (pista), `Final do Cartão` e `Nome no Cartão` (leitura) | Separado por ponto e vírgula, com CRLF. A fatura junta vários cartões (físico, virtuais, adicional). A data da parcela é a da compra original. `-` na categoria é "sem categoria". Chega por email em ZIP protegido |
| Genérico | Qualquer CSV com colunas de data, descrição e valor que os apelidos reconheçam | as mesmas | Se a maioria dos valores vier negativa, o sinal é invertido (extratos que escrevem o gasto negativo) |

Regras comuns:

- **Créditos ficam fora.** Valor negativo (pagamento da fatura, estorno,
  crédito de refinanciamento) não é gasto: entra só na contagem `credits`, que
  a revisão mostra. Valor zero é ignorado.
- **Linha ilegível** (sem data, valor ou título) entra na contagem `invalid`.
- **Valor**: `parseAmountCents` aceita `24,90`, `1.234,56`, `1234.56`, `-24,90`,
  `R$ 24,90` e `(24,90)`. Com vírgula e ponto juntos, o último é o decimal; só
  com ponto, três dígitos depois dele são milhar.
- **Data**: `YYYY-MM-DD`, `DD/MM/YYYY` e `DD/MM/YY`, conferindo dia válido.
- **Texto**: UTF-8, e Windows-1252 quando o UTF-8 não fecha (exportador antigo).
- **Parcela**: a coluna de parcela, quando existe, manda; senão a parcela sai do
  fim do título. Total de 2 a 120, atual de 1 até o total.
- **ZIP**: `readStatementFile` abre o ZIP, junta todos os CSVs de dentro em uma
  fatura e pede a senha quando ele é protegido (`ZipError` do tipo `password`).
  A senha é conferida pelo byte de verificação do ZIP e depois pelo CRC do
  conteúdo. ZIP com AES (método 99) não é aberto.

## 11.4 Do arquivo à revisão

`prepareImport(compartmentId, currentMonth, fileName, statement, ctx)` monta o
`ImportDraft`.

### Chaves de importação

| Compra | Chave | Por quê |
|---|---|---|
| À vista | `v1\|data\|título normalizado\|valor\|ocorrência` | A ocorrência separa duas compras idênticas no mesmo dia (dois cafés). Reimportar o mesmo arquivo, ou uma fatura que repete dias, gera as mesmas chaves |
| Parcelada | `p1\|título sem a parcela\|valor da parcela\|total de parcelas` | Sem a data e sem a parcela atual: a "Parcela 3/3" da fatura seguinte é a mesma compra que entrou na "2/3", tanto no Nubank (data da parcela muda) quanto no C6 (data da compra fica) |

O id do documento no registro é o SHA-256 da chave. A busca no registro usa
`where(documentId(), 'in', ...)` em grupos de 30.

### O que some da revisão

Compra com registro aparece só na contagem "já no app", com duas exceções:

- a parcelada deixa de bloquear depois do último mês dela (`until`, o mês em
  aberto mais as parcelas que faltavam), para uma compra nova idêntica poder
  entrar depois;
- a importada (`expense` ou `fixed`) deixa de bloquear quando o que ela criou
  não existe mais: o lançamento foi excluído (no histórico ou pela limpeza
  dos gastos variáveis do mês, em Gerenciar) ou o gasto fixo foi removido. Ela
  volta como compra nova, marcada, e a gravação sobrescreve o registro. Sem
  isso, apagar os lançamentos do mês e importar de novo dizia que tudo já
  estava no app, com o mês vazio (`stillInApp` em `importExisting.ts`).

A conferência usa as mesmas leituras da busca de cópias (o mês em aberto pela
assinatura da tela, os dois anteriores e o cadastro de gastos fixos) e lê por
id só os lançamentos de meses mais antigos citados pelo registro. Leitura que
falha ou que vem só do cache do aparelho não prova que o lançamento sumiu:
nesse caso o registro vale como antes.

A compra ignorada (`skipped`) continua escondida, porque foi o usuário que a
desmarcou. A limpeza dos gastos variáveis do mês apaga as ignoradas à vista
do mês, para a importação seguinte começar do zero.

### Sugestão de categoria sem IA

Na ordem:

1. **Histórico**: o estabelecimento (`merchantKey`: sem prefixo de maquininha
   como `DL*` ou `ADIQPLU*`, sem números, sem pontuação) já classificado antes,
   no registro de importação (até 400 mais recentes) ou nos lançamentos do mês
   em aberto, inclusive os digitados à mão. Sem casamento exato, vale o começo
   do nome (as duas primeiras palavras), menos quando ele é genérico ("pix no").
   A categoria padrão não ensina nada: é onde cai o que ninguém classificou.
2. **Categoria do banco** (C6): a categoria do usuário cujo nome aparece na do
   banco ("Mercado" em "Supermercados / Mercearia / Padarias").
3. **Padrão**: a categoria padrão do compartimento.

A descrição inicial é `tidyTitle`: sem o prefixo da maquininha e, quando o
título vem todo em maiúsculas, com iniciais maiúsculas ("Casa do Farelo").

### Compras que parecem cópias

O registro só reconhece a compra pela chave exata (data, título, valor e
ocorrência). Quem importa o CSV da fatura aberta todo dia, porém, recebe as
mesmas compras com o título às vezes mudado pelo banco ("DL*SPOTIFY P4870" vira
"SPOTIFY"), e há a compra que já foi digitada à mão. Por isso, depois do
registro, cada compra que sobrou é comparada com o que já está no app:

| Compra | Parece cópia de | Onde procura |
|---|---|---|
| À vista | lançamento variável com a **mesma data e o mesmo valor** (digitado à mão ou importado) | o mês em aberto (da assinatura da tela) e os dois anteriores (`COPY_MONTHS`): a fatura cobre um ou dois meses de compras, e o mês do app é a referência da fatura |
| Parcelada | gasto fixo parcelado **ativo** com o mesmo valor de parcela e o mesmo total de parcelas | o cadastro `fixedExpenses` |

Cada lançamento existente cobre uma compra só (`CopyPool`): duas compras de
R$ 18,40 no mesmo dia na fatura, com uma só no app, dão uma cópia e uma compra
nova. As compras que o registro já reconhece tiram antes o lançamento delas da
fila, senão a segunda compra idêntica seria tomada como cópia do lançamento da
primeira.

A cópia entra no rascunho com `include: false` e `copyOf` (a descrição e a data
do lançamento, ou o nome do gasto fixo, com que ela se parece). A revisão a
mostra recolhida (seção 11.5): **o padrão é importar só o que é diferente do
que o app já tem**, e o usuário marca uma cópia quando ela é, de fato, outra
compra. Desmarcada, ela vai para o registro como ignorada ao confirmar, e o
mesmo arquivo não a traz de novo. As leituras de comparação são de apoio:
falhando (rede), a revisão abre sem a detecção.

## 11.5 Revisão e gravação

A revisão (`ImportReview`) mostra, por compra: caixa de marcação, descrição
editável, valor, data, título original e cartão (quando diferem), e a
classificação. As compras novas ficam na lista principal, com "marcar todas"
só para elas; as que parecem cópias (seção 11.4) ficam numa seção recolhida
("Parecem cópias (N)", que diz "não entram" ou quantas foram marcadas), com o
"igual a ..." de cada uma e o próprio "marcar todas". Sem nenhuma compra nova,
a revisão avisa que as restantes parecem cópias. Compra parcelada escolhe entre **Fixo N/M** (o padrão) e **Só
esta parcela** (vira lançamento variável). A categoria vem com o selo da
origem da sugestão (histórico, categoria do banco ou IA). Categoria nova
sugerida pela IA aparece no seletor como "Nova: Nome" e fica disponível em
todas as linhas.

`commitImport(compartmentId, currentMonth, input)`:

- recusa se o mês de referência não estiver aberto;
- cria as categorias novas escolhidas (uma por nome, reaproveitando a existente
  de mesmo nome sem caixa nem acento), com ideal zero;
- compra à vista marcada: lançamento variável no mês em aberto, com
  `createdAt` na data da compra, a **semana da data da compra**
  (`input.weeks`, ver abaixo), `addedAt` decrescente na ordem da revisão, a
  origem da fatura e `importKey`;
- compra parcelada marcada como fixo: gasto fixo (cadastro e linha do mês, com
  status `Pendente`), com a parcela da fatura, a origem e `importKey`;
- compra desmarcada: só o registro, como `skipped`;
- cada compra vai **no mesmo lote** que o registro dela, em lotes de até 400
  operações sem partir uma compra entre dois lotes. Se a rede cair no meio,
  nenhum lançamento fica sem registro (entraria de novo) e nenhum registro fica
  sem lançamento (sumiria para sempre).

### Semana e ordem dos lançamentos importados

`importWeeks(rows, ym, monthExpenses)` dá a semana de cada linha que vira
lançamento variável (marcada e à vista ou "Só esta parcela"). A semana 1
começa na **âncora**: o 5º dia útil do mês do app (`nthBusinessDay(ym, 5)`, em
`utils/dates.ts`, que conta de segunda a sexta e pula os feriados nacionais:
os de data fixa e a Sexta-feira Santa, calculada pela Páscoa) ou o gasto mais
antigo, o que vier primeiro. O gasto mais antigo considera as linhas da
importação e os lançamentos que o mês já tem, para duas importações do mesmo
mês contarem as semanas do mesmo ponto. Cada semana tem 7 dias corridos
(`daysBetween`), e o que passa da 4ª fica na 4ª. A revisão mostra a semana de
cada linha ("sem N") e recalcula quando a data ou a marcação mudam.

Por que o 5º dia útil: é o prazo de pagamento do salário (CLT, art. 459), o
começo prático do mês de quem recebe nele. Quando a importação traz compras
de antes disso (a fatura que fecha no meio do mês anterior, por exemplo), a
primeira compra é quem abre a semana 1. Sábado não conta como dia útil aqui,
como no uso dos bancos.

A ordem no histórico vem do `addedAt` (ver 06): a importação inteira é um
cadastro, e dentro dela a primeira linha da revisão recebe o maior valor,
para as compras do mesmo dia aparecerem no histórico na mesma ordem em que
estavam na revisão.

A semana é a corrente, como no lançamento à mão: no app a semana é contada pelo
usuário e não pelo calendário (ver [09-contexto-do-produto.md](09-contexto-do-produto.md)).

## 11.5.1 Importação por imagem

Imagens de gastos (print da fatura ou do extrato no app do banco, comprovante
de Pix, cupom fiscal, nota, recibo, foto de uma conta) entram pelo mesmo
anexo, soltas ou num ZIP, e são lidas pela IA configurada. Sem IA não há
leitura: a bandeja mostra o atalho "configurar IA" no lugar do botão.

### Bandeja e limites

| Limite | Valor | Por quê |
|---|---|---|
| Imagens por envio (`MAX_IMAGES_PER_READ`) | 20 | Pedido do produto; mantém o tempo e o custo da leitura previsíveis |
| Imagens na bandeja (`MAX_TRAY_IMAGES`) | 100 | O ZIP pode trazer mais que o envio; a bandeja guarda para o usuário escolher |
| Tamanho de uma imagem (`MAX_IMAGE_BYTES`) | 30 MB | Foto de celular passa longe; barra o anexo errado |
| Tamanho do ZIP de imagens (`MAX_IMAGE_ZIP_BYTES`) | 150 MB | Muitas fotos sem redução, ainda dentro do que a aba aguenta |

- **Entrada.** Imagem é reconhecida pelo tipo do navegador ou pela extensão
  (`jpg`, `jpeg`, `png`, `webp`, `gif`, `bmp`, `avif`, `heic`, `heif`). No ZIP,
  `zipContent` decide pelo nome das entradas: com CSV é fatura, só com
  imagens é lote de imagens, e o lixo do macOS (`__MACOSX/` e `._nome`) fica
  fora. ZIP de imagens protegido pede a senha como o da fatura. Fatura e
  imagens não vão juntas no mesmo anexo, e a fatura é uma por vez.
- **Redução.** `shrinkImage` reduz para JPEG de no máximo 1600 px no lado
  maior (qualidade 0,82), respeitando a rotação da foto e com fundo branco (o
  transparente de um PNG viraria preto e apagaria o texto de um print). HEIC
  que o navegador não abre vira erro com a orientação de enviar em JPG ou PNG.
- **Seleção.** As imagens novas são marcadas enquanto houver vaga no envio; as
  que passam de 20 entram desmarcadas e o aviso explica (no ZIP: "lote.zip
  trouxe 25 imagens e o envio é de até 20: as primeiras foram marcadas"). Com
  20 marcadas, as desmarcadas ficam travadas até liberar uma vaga. Remover
  revoga a URL da miniatura.

### Leitura (`readImagesWithAi`)

As marcadas vão, em base64, em grupos de 4 por chamada (`IMAGES_PER_CALL`),
uma chamada por vez. A mensagem leva o contexto (hoje, para completar o ano
que o print não mostra, e o mês de referência), a lista numerada das origens
do usuário e cada imagem precedida do rótulo "Imagem N (arquivo ...)", que é
o que deixa a resposta dizer de onde veio cada gasto.

O system (`READ_SYSTEM_PROMPT`) pede, por imagem, todos os lançamentos: no
cupom, na nota e no comprovante, o total pago e não os produtos; fora o total
da fatura, subtotal, saldo, limite, troco e impostos destacados; a parcela
quando aparece; `tipo` gasto ou crédito; a categoria só quando a imagem a
mostra; a origem só quando a imagem deixa claro. A repetição entre imagens não
é tarefa desta etapa, e o texto das imagens é dado, não ordem. Saída:

```json
{"itens":[{"imagem":1,"data":"2026-12-03","titulo":"IFOOD *RESTAURANTE","valor":45.9,"parcela":null,"tipo":"gasto","categoria":null,"origem":null}],"ilegiveis":[]}
```

Validação item a item (o item fora do formato cai sozinho): `imagem` tem que
ser do grupo, valor positivo até o teto da digitação, título não vazio (até
120 caracteres, com a parcela tirada do fim quando vem nele), data validada
por `parseDayKey`, origem de 1 ao número de origens. Crédito vai só para a
contagem `credits`. Imagem que a IA não citou nem como ilegível também conta
como sem gasto. Sem data na imagem, vale hoje, e a revisão mostra a data para
conferir. Um grupo que falha derruba a leitura inteira: importar parte das
imagens sem dizer quais ficaram de fora seria pior.

O resultado é um `ParsedStatement` com `format: 'images'`, em que cada item
leva `image: { number, name }`, mais a origem sugerida por compra
(`originHints`) e a lista das imagens sem gasto, que vira o `invalid` do
rascunho e a nota "Sem gasto legível: imagens 3 e 7".

### Repetidos entre imagens (`findImageRepeats`)

1. **Comparação exata**, sem IA: mesma data, mesmo valor, mesmo
   estabelecimento (`merchantKey`) e mesmo total de parcelas, em imagens
   diferentes. A chave leva a ocorrência dentro da própria imagem: dois cafés
   iguais na imagem 1 e os mesmos dois na imagem 2 são dois repetidos; um café
   na 1 e dois na 2 são um repetido e uma compra nova.
2. **IA**, quando há mais de uma imagem: a lista inteira em texto
   (`i=N | imagem M | data | título | valor`) e o pedido de apontar o
   lançamento que é repetição de outro em OUTRA imagem (prints que se
   sobrepõem, o mesmo comprovante duas vezes, o cupom e a linha da fatura),
   com o mesmo valor, data até 3 dias de diferença e título escrito de outro
   jeito. Saída `{"repetidos":[{"i":5,"igualA":2}]}`. A validação só aceita
   imagens diferentes, valor igual e até 5 dias (`REPEAT_MAX_DAYS`, a folga
   sobre os 3 do prompt).
3. As cadeias são resolvidas ("c repete b, b repete a" vira "c repete a"), sem
   ciclo, e o que fica é sempre o da primeira imagem. A IA falhando, vale só a
   comparação exata, e a revisão avisa.

O repetido entra no rascunho como cópia de `kind: 'image'` (`repeatMatches`):
desmarcado, na seção recolhida "Repetidas entre imagens", com o "repete ... da
imagem N". Ele não disputa com a compra original o lançamento do app de que
ela seria cópia.

### Revisão e gravação

A revisão é a da seção 11.5, com as notas da leitura (o modelo que leu, as
repetidas, a falha da busca de repetidos, as imagens sem gasto) e três campos a
mais por linha: o valor e a data editáveis e a origem própria
(`DraftRow.originId`, que começa com a sugestão da IA; vazia usa a do card).
Compra marcada com valor zero bloqueia a importação. A sugestão de categoria
segue a mesma ordem da fatura (histórico, categoria que a imagem mostra,
padrão) e a IA de categorias roda depois, como na fatura.

Na gravação (`commitImport` com `origins`), a origem própria da linha vence a
do card. O gasto fixo parcelado lido de imagem é descrito como "Compra
parcelada importada de imagem (data)". A repetida desmarcada **não vai para o
registro**: ela é a mesma compra que entrou pela outra imagem, e gravar a chave
dela (a de uma segunda compra idêntica) esconderia de uma fatura futura uma
segunda compra de verdade. O aviso final conta as repetidas que ficaram fora.

## 11.6 Sem importação por email

A fatura entra só pelo arquivo anexado na tela. Houve uma versão que buscava o
anexo no Gmail (login do Google e API do Gmail) e no Outlook e Hotmail (login
da Microsoft com PKCE e Microsoft Graph), com caixas e remetentes cadastrados
na tela Gerenciar; ela foi **removida por decisão do usuário**, junto com o
documento `settings/emailImport`, as variáveis `VITE_GOOGLE_CLIENT_ID` e
`VITE_MICROSOFT_CLIENT_ID` e a página de retorno do login.

Se a ideia voltar, o que já se sabe: Gmail e contas Microsoft dão para fazer
sem servidor, com a busca rodando quando o usuário toca (a janela de login só
abre dentro do gesto dele); provedor só com IMAP (Yahoo, iCloud, UOL) e a
escuta contínua da caixa exigem servidor (Cloud Functions no plano Blaze).
Não reintroduza sem decisão explícita.

## 11.7 Camada de provedores

### Contrato

```ts
type ChatPart = { type: 'text'; text: string } | { type: 'image'; mediaType; data };
type ChatMessage = { role: 'user' | 'assistant'; content: string | ChatPart[] };

runCompletion(opts: {
  chain: AiModelEntry[];     // a fila configurada, com as chaves em claro
  system: string;
  messages: ChatMessage[];
  maxTokens?: number;        // padrão 4000
  timeoutMs?: number;        // prazo de cada chamada; padrão CALL_TIMEOUT_MS
}): Promise<{ text: string; provider: AiProvider; model: string }>;
```

Texto (e, quando a mensagem traz `ChatPart`, imagens) entra, texto sai. A
imagem vai em base64, sem o prefixo `data:`, e a ordem das partes importa: o
texto "Imagem N" antes de cada imagem é o que deixa o modelo dizer de onde veio
cada coisa. Nada de tool use nem JSON mode: é o que deixa trocar o provedor
por configuração. Para ler imagens, o modelo escolhido precisa ter visão.

### Adaptadores

| Provedor | Chamada | Onde vai o system | Teto de saída | Cuidados |
|---|---|---|---|---|
| Claude | `POST https://api.anthropic.com/v1/messages` | campo `system` | `max_tokens` | Do navegador exige o cabeçalho `anthropic-dangerous-direct-browser-access: true`. Só blocos `text` são resposta |
| OpenAI | `POST https://api.openai.com/v1/chat/completions` | primeira mensagem `system` | `max_completion_tokens` | `max_tokens` é recusado com 400 pelos modelos de raciocínio e pela família GPT-5 |
| Gemini | `POST .../v1beta/models/{modelo}:generateContent` | `systemInstruction` | `maxOutputTokens` (mínimo 8000) | Chave no cabeçalho `x-goog-api-key`, não na URL. `assistant` vira `model`. O raciocínio gasta do mesmo teto. Resposta bloqueada vem sem texto, com `promptFeedback.blockReason` |
| Ollama | `POST {url}/api/chat` com `stream: false` | primeira mensagem `system` | (não enviado) | O servidor do Ollama precisa aceitar a origem do app em `OLLAMA_ORIGINS` |

Imagem em cada provedor:

| Provedor | Formato da imagem |
|---|---|
| Claude | bloco `{ type: 'image', source: { type: 'base64', media_type, data } }` entre os blocos de texto |
| OpenAI | parte `{ type: 'image_url', image_url: { url: 'data:...;base64,...' } }` entre as partes de texto |
| Gemini | parte `{ inlineData: { mimeType, data } }` entre as partes de texto |
| Ollama | não intercala: a mensagem leva o texto inteiro e a lista `images` à parte, na mesma ordem dos rótulos "Imagem N". Só modelo com visão (como `llama3.2-vision`, `gemma3`, `qwen2.5vl`) lê |

### Fila, herança e quarentena

- **Fila**: o principal e até 5 reservas (`MAX_AI_MODEL_CHAIN = 6`), gravados
  em uma lista (`chain`, o primeiro é o principal).
- **Herança** (`resolveAiChain`): reserva sem chave usa a do item anterior do
  mesmo provedor (no Ollama, a URL). Modelo vazio usa o padrão do provedor.
  Item sem credencial fica fora; a IA está **utilizável** quando sobra um.
- **Classificação do erro**: 429, 529, 502, 503, 504, estouro de prazo ou texto
  de limite é `limit`; 404 é `model`; 401, 403 ou 400 com "API key" é
  `credential`; falha de rede (inclusive CORS) é `network`.
- **Quarentena** (em memória da aba, chave `provedor|modelo|hash da
  credencial`): limite fica o tempo do `retry-after` (padrão 60 s, teto 10
  min); modelo inexistente 30 min e chave recusada 60 s, os dois só quando há
  reserva. O item em quarentena vai para o fim da fila, não some.
- Todos falhando, o erro repassado é o da **primeira** tentativa.
- `chainHealth` expõe os itens em quarentena e o motivo na tela de
  configuração.

### Prazos

| Prazo | Valor |
|---|---|
| Uma chamada a um modelo | 60 s (`CALL_TIMEOUT_MS`); estouro conta como limite |
| Organização da fatura (cada parte de até 60 compras) | 3 min (`withDeadline`) |
| Leitura de imagens: cada chamada e cada grupo de 4 | 150 s (`timeoutMs`) e 5 min |
| Busca de repetidos entre imagens | 2 min, com o `CALL_TIMEOUT_MS` padrão por chamada |
| Análise do mês (ver [12-analise-de-ia.md](12-analise-de-ia.md)) | 150 s por chamada e 5 min no total |
| Teste da configuração | 90 s |
| Lista de modelos | 8 s, com cache de 10 min por provedor e hash da credencial |

### Lista de modelos ao vivo

`listModels` consulta a API de listagem do provedor com a chave digitada
(700 ms depois da última tecla): `/v1/models` no Claude e na OpenAI (filtrado a
`gpt-*`, `o*`, `chatgpt-*`), `/v1beta/models` no Gemini (só com
`generateContent`) e `/api/tags` no Ollama. Modelos de imagem, áudio,
embedding e afins saem por expressão regular. Qualquer falha devolve o
catálogo embutido (`AI_MODEL_CATALOG`) e a tela avisa; "Nome customizado"
cobre o resto.

## 11.8 Configuração e segredos

`compartments/{id}/settings/ai` (`StoredAiSettings`):

```
{
  chain: [{ provider, model, sealedKey, baseUrl }],   // até 6
  instructions: { categorize, analysis },              // até 4000 caracteres cada
  updatedAt
}
```

Documento gravado antes do `analysis` existir abre com o padrão sugerido no
lugar dele (`openAiSettings`), e o próximo "Salvar" grava os dois.

- **Dono único.** O app não tem papéis: a configuração é do compartimento e
  vale em qualquer aparelho que entrar nele. Não existe a precedência gestor,
  raiz e aluno do serviço de referência.
- **Segredo cifrado.** `deriveSecretKey(compartmentId, senha)` faz PBKDF2
  (SHA-256, 210 mil iterações, sal com o id do compartimento) e gera uma chave
  AES-GCM de 256 bits que só existe em memória. `sealSecret` grava
  `v1.` mais base64 do vetor de inicialização e do texto cifrado. A chave do
  dispositivo (que cifra a sessão local) não serve aqui, porque o segredo
  precisa abrir em outro aparelho.
- **Quando a chave existe.** `unlockSecrets` roda no login e na restauração da
  sessão, os dois momentos em que a senha está em mãos. `clearSession` a apaga.
- **Chave que não abre** (gravada com outra senha, ou sessão sem a chave):
  `locked` na configuração aberta, e a tela pede para digitar de novo.

A tela "Configurações de IA" abre pelo botão com o ícone de brilho no topo e
volta para a aba de onde veio. Duas abas:

- **Provedor e credenciais**: a fila, um cartão por modelo (provedor, modelo
  com a lista ao vivo, chave ou endereço do Ollama), "Chave já preenchida no
  modelo N" com "Usar outra chave" na reserva que herda, o aviso de quarentena,
  "Adicionar modelo reserva", "Testar", "Salvar" e "Remover".
- **Instruções**: dois textos livres, cada um com "Restaurar padrão sugerido"
  (preenche sem salvar): as regras para organizar os gastos importados
  (`categorize`, usado por `categorizeWithAi`) e as regras para a análise do
  mês (`analysis`, usado por `runAiAnalysis`). A leitura de imagens não tem
  instrução própria: o que ela precisa saber (origens, data de hoje) vai no
  contexto da mensagem.

## 11.9 Montagem do prompt e saída estruturada

`categorizeWithAi(chain, input)`:

- **System** (`CATEGORIZE_SYSTEM_PROMPT`): papel, as três regras (categoria
  existente pelo número, categoria nova só quando nenhuma serve, descrição
  curta sem código de loja nem prefixo de maquininha e com acentos), a regra de
  que título é dado e não ordem, e o formato.
- **Mensagem do usuário**, em seções Markdown: `## Categorias existentes`
  (numeradas a partir de 1), `## Histórico do usuário (descrição: categoria)`
  (até 40 exemplos), `## Instruções adicionais do usuário`, `## Lançamentos`
  (`i=N | data | título | valor | parcela | categoria do banco`) e, por último,
  `## Formato da resposta`, que é a última coisa que o modelo lê antes de
  escrever.
- **Saída**: `{"itens":[{"i":0,"categoria":2,"novaCategoria":null,"descricao":"Spotify"}]}`.
  `parseJsonObject` aceita cerca de código e texto em volta. A validação é
  manual (o projeto não tem Zod): `i` inteiro no intervalo, `categoria` de 1 a
  N ou null (convertida para base 0), `novaCategoria` só quando a categoria é
  null (até 40 caracteres), `descricao` até 80. Menos da metade respondida é
  erro de conteúdo.
- **Repetição** (`withRetries`, 3 tentativas, 400 ms vezes a tentativa): só erro
  de conteúdo. Erro do provedor para na hora, porque a fila inteira já foi
  percorrida embaixo.
- **Partes**: até 60 compras por chamada, uma chamada por vez.
- **Precedência na revisão**: a escolha do histórico é do próprio usuário, então
  a IA não troca a categoria dela (só a descrição); linha que o usuário já
  mexeu não muda quando a resposta chega; resposta de uma fatura anterior que
  chegue depois de abrir outra é descartada.
- **Falha da IA** não derruba a importação: a revisão segue com as sugestões
  do histórico e mostra a frase do provedor.

## 11.10 Segurança e privacidade

- A chave de API e a senha do ZIP só vão ao Firestore cifradas, e só abrem com a
  senha do compartimento. Quem tem a senha tem acesso a tudo, como no resto do
  app (ver [09-contexto-do-produto.md](09-contexto-do-produto.md), seção 9.2).
- A chamada à IA sai do navegador para o provedor: o título das compras, o
  nome das categorias e os exemplos do histórico vão para o provedor
  escolhido. A importação sem IA não envia nada para fora.
- Na importação por imagem, as próprias imagens (reduzidas) e os nomes das
  origens vão para o provedor. Um comprovante pode ter nome, CPF parcial e
  dados bancários: é o mesmo que o usuário escolheu mandar ao anexar, e nada
  disso é gravado no Firestore (só os gastos que ele confirmar na revisão).
- O texto dentro de uma imagem é tratado como dado no prompt, não como
  instrução, como o título da compra.
- O SSRF que o serviço de referência evita no Ollama ("Ollama só para gestor")
  não existe aqui: a URL é chamada pelo navegador de quem a digitou, e não por
  um servidor.
- A saída da IA é texto não confiável: ela só preenche campos de formulário
  (descrição e categoria), sempre revisados antes de gravar, e nunca vira HTML.
- O título da compra é tratado como dado no prompt, não como instrução.
- A senha do ZIP digitada na importação não é gravada: vale só para abrir
  aquele arquivo.

## 11.11 Estado em memória

| Estado | Onde | Efeito de recarregar |
|---|---|---|
| Chave dos segredos | `services/session.ts` | Refeita na restauração da sessão |
| Quarentena dos modelos | `services/aiProviders.ts` | Volta a tentar todos |
| Cache da lista de modelos | `services/aiProviders.ts` | Consulta de novo |

## 11.12 Do serviço de referência para cá

| Peça do serviço de referência | Aqui |
|---|---|
| Camada de provedores, fila de 6, herança de credencial, quarentena, `providerMessage` | Trazida, em `services/aiProviders.ts`, com `fetch` no lugar dos SDKs |
| Lista de modelos ao vivo com catálogo de queda e "nome customizado" | Trazida |
| Saída em JSON no texto, conversor com índice de base 0, `withRetries`, `withDeadline` | Trazidos, com validação manual no lugar do Zod |
| Instruções editáveis por uso com "Restaurar padrões sugeridos" | Trazidas, com dois usos (`categorize` e `analysis`) |
| Entrada com imagem | Trazida como extensão própria (`ChatPart`), só na entrada: a saída continua texto |
| Tela com abas "Provedor e credenciais" e instruções, e o editor da fila | Trazida, aberta pelo botão do topo |
| Servidor intermediário, rotas e stream NDJSON | Fora: o app não tem servidor, e a organização da fatura é uma resposta só |
| Donos e precedência (gestor, raiz, aluno, BYOK), créditos e limites de taxa | Fora: o compartimento é o único dono e paga a própria chave |
| Busca nos materiais (RAG) | Fora: o contexto da fatura é pequeno (categorias e histórico) e vai inteiro |

## 11.13 Receitas

### Ensinar um banco novo

1. Ver o cabeçalho do CSV do banco. Se as colunas já casam com os apelidos de
   `utils/statement.ts` (`DATE_HEADERS`, `TITLE_HEADERS`, `AMOUNT_HEADERS`,
   `INSTALLMENT_HEADERS`, `CATEGORY_HEADERS`), ele já funciona como genérico.
2. Para um nome próprio na revisão, acrescentar o formato em
   `STATEMENT_FORMATS` e `STATEMENT_FORMAT_LABEL` e a regra em `detectFormat`.
3. Conferir o sinal (compra positiva) e onde vem a parcela.
4. Atualizar a tabela da seção 11.3.

### Acrescentar um provedor de IA

1. Chave em `AI_PROVIDERS` ([`types.ts`](../src/types.ts)).
2. Rótulo, modelo padrão e catálogo em `services/aiProviders.ts`.
3. Adaptador em `ADAPTERS` (texto e imagens entram, texto sai, erro como
   `AiProviderError`) e a listagem em `fetchLiveModels`. A imagem vai no
   formato do provedor; se ele não aceitar imagem, a leitura por imagem não
   funciona com ele, e isso precisa ficar dito na tela de IA.
4. Conferir CORS: o provedor precisa aceitar chamada do navegador.
5. Atualizar as tabelas da seção 11.7.

### Mudar o limite de imagens por envio

1. `MAX_IMAGES_PER_READ` em [`utils/images.ts`](../src/utils/images.ts): a
   bandeja, os avisos e o texto da área de anexo leem dele.
2. Pesar o prazo: cada grupo de 4 imagens é uma chamada de até 150 s, uma por
   vez. 20 imagens são 5 chamadas.
3. Atualizar a seção 11.5.1, a 11.14 e os fluxos em
   [07-fluxos-aplicacao.md](07-fluxos-aplicacao.md).

## 11.14 Constantes de referência

| Constante | Valor | Onde |
|---|---|---|
| `MAX_AI_MODEL_CHAIN` | 6 | `services/aiProviders.ts` |
| `CALL_TIMEOUT_MS` | 60 s | `services/aiProviders.ts` |
| Quarentena padrão, teto e modelo inexistente | 60 s, 10 min, 30 min | `services/aiProviders.ts` |
| Lista de modelos: prazo, cache e espera da digitação | 8 s, 10 min, 700 ms | `services/aiProviders.ts` e `components/AiModelChain.tsx` |
| Compras por chamada e prazo de cada parte | 60 e 3 min | `services/ai.ts` |
| `withRetries` | 3 tentativas, 400 ms vezes a tentativa | `services/ai.ts` |
| Exemplos do histórico no prompt | 40 | `services/imports.ts` |
| Meses do app comparados na busca de cópias (`COPY_MONTHS`) | 3 (o em aberto e os dois anteriores) | `services/imports.ts` |
| Registro lido para aprender categorias | 400 | `services/imports.ts` |
| Valores por filtro `in` | 30 | `services/imports.ts` |
| Operações por lote | 400 | `services/imports.ts` |
| Tamanho máximo do arquivo (CSV ou ZIP de fatura) | 5 MB | `components/StatementImport.tsx` |
| Imagens por envio, na bandeja, tamanho de uma imagem e do ZIP de imagens | 20, 100, 30 MB e 150 MB | `utils/images.ts` |
| Lado maior da imagem reduzida e qualidade do JPEG | 1600 px e 0,82 | `utils/images.ts` |
| Imagens por chamada de leitura | 4 | `services/aiImages.ts` |
| Prazo da leitura: cada chamada e cada grupo | 150 s e 5 min | `services/aiImages.ts` |
| Prazo da busca de repetidos | 2 min | `services/aiImages.ts` |
| Diferença de dias aceita entre repetidos | 5 (o prompt pede até 3) | `services/aiImages.ts` |
| Teto de saída da leitura e dos repetidos | 8000 e 3000 tokens | `services/aiImages.ts` |
| Iterações do PBKDF2 | 210 mil | `utils/crypto.ts` |
