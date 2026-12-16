import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  categoryEntriesCol,
  expensesCol,
  fixedEntriesCol,
  importedItemsCol,
  isMonthOpen,
  originEntriesCol,
} from './months';
import type { Category, EntryStatus, ImportedItem, OriginEntry } from '../types';

// ---------------------------------------------------------------------------
// Lançamentos variáveis
// ---------------------------------------------------------------------------

export async function addVariableExpense(
  compartmentId: string,
  ym: string,
  input: {
    categoryId: string;
    categoryName: string;
    amount: number;
    description: string;
    /**
     * Semana corrente do mês (1 a 4), que quem decide é o usuário no botão
     * "Virar semana". A data escolhida não manda aqui: lançar um gasto de
     * ontem continua sendo um gasto da semana em que o mês está.
     */
    week: number;
    /** Data do lançamento; sem ela, o momento atual. */
    date?: Date;
    /** Origem do gasto; sem origem cadastrada, fica null. */
    originId?: string | null;
    originName?: string;
  },
): Promise<void> {
  const { date, description, originId, originName, ...rest } = input;
  const now = Date.now();
  await addDoc(expensesCol(compartmentId, ym), {
    ...rest,
    description: description.trim(),
    createdAt: (date ?? new Date(now)).getTime(),
    // Ordem de cadastro, para o histórico: o `createdAt` de um gasto com data
    // escolhida leva a hora do relógio daquele cadastro e não diz qual entrou
    // antes de outro do mesmo dia lançado em outro momento.
    addedAt: now,
    // Sempre gravados (null/vazio quando não há origem): undefined faz o SDK
    // recusar o documento inteiro.
    originId: originId ?? null,
    originName: originName ?? '',
  });
}

/**
 * Reclassificação de um lançamento: categoria e origem. O nome vai junto do
 * id (denormalizado, como na criação) para o histórico continuar legível se o
 * cadastro for renomeado depois; origem vazia é `null` mais nome em branco,
 * nunca `undefined`, que o SDK recusa.
 */
// Declarado com `type` e não `interface` de propósito: o SDK exige um payload
// com assinatura de índice, e só o alias de tipo ganha a implícita.
export type ExpenseClassification = {
  categoryId?: string;
  categoryName?: string;
  originId?: string | null;
  originName?: string;
};

/**
 * Edita um lançamento já gravado (histórico do mês): valor, descrição, data,
 * semana e classificação. A semana não acompanha a data: ela é a semana do mês
 * em que o gasto foi lançado, contada pelo usuário, e por isso tem campo
 * próprio (é o conserto de quem lançou antes de virar a semana). O mês do
 * documento não muda, porque o mês do app é a referência da fatura.
 */
export type ExpenseEdit = Partial<{
  amount: number;
  description: string;
  date: Date;
  /** Semana do mês (1 a 4). Corrigida à mão quando o gasto entrou na errada. */
  week: number;
}> &
  ExpenseClassification;

export async function updateVariableExpense(
  compartmentId: string,
  ym: string,
  expenseId: string,
  patch: ExpenseEdit,
): Promise<void> {
  const { date, ...rest } = patch;
  await updateDoc(doc(expensesCol(compartmentId, ym), expenseId), {
    ...rest,
    // Sem data no patch, `createdAt` nem é tocado: quem só corrigiu o valor não
    // reescreve a data do lançamento.
    ...(date ? { createdAt: date.getTime() } : {}),
  });
}

// O Firestore aceita no máximo 500 operações por lote; a folga evita ter que
// pensar nisso de novo se a escrita ganhar mais campos.
const BATCH_LIMIT = 400;

/**
 * Aplica a mesma classificação a vários lançamentos de uma vez. Cada fatia vai
 * em um `writeBatch` (tudo ou nada dentro da fatia), o que evita deixar metade
 * da seleção reclassificada quando a rede cai no meio.
 */
export async function updateVariableExpenses(
  compartmentId: string,
  ym: string,
  expenseIds: string[],
  patch: ExpenseClassification,
): Promise<void> {
  if (expenseIds.length === 0 || Object.keys(patch).length === 0) return;
  const col = expensesCol(compartmentId, ym);
  for (let i = 0; i < expenseIds.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const id of expenseIds.slice(i, i + BATCH_LIMIT)) {
      batch.update(doc(col, id), patch);
    }
    await batch.commit();
  }
}

export async function deleteVariableExpense(
  compartmentId: string,
  ym: string,
  expenseId: string,
): Promise<void> {
  await deleteDoc(doc(expensesCol(compartmentId, ym), expenseId));
}

/** O que a limpeza do mês apagou. */
export interface ClearMonthResult {
  /** Lançamentos variáveis apagados. */
  expenses: number;
  /** Compras à vista ignoradas em importações do mês que voltam a aparecer. */
  skipped: number;
}

/**
 * Apaga todos os lançamentos variáveis do mês em aberto (digitados à mão e
 * importados), para recomeçar o mês, por exemplo antes de importar de novo as
 * faturas ou as imagens. Leva junto as compras à vista que as importações do
 * mês registraram como ignoradas: na maioria eram cópias dos lançamentos que
 * saem agora, e sem isso a próxima importação continuaria escondendo essas
 * compras como "já no app". O registro das compras importadas fica: ele guarda
 * o histórico de categorias por estabelecimento, e a importação já confere se
 * o lançamento dele existe (ver `prepareImport`). Gastos fixos, inclusive os
 * parcelados importados, não mudam.
 */
export async function clearVariableExpenses(compartmentId: string, ym: string): Promise<ClearMonthResult> {
  if (!(await isMonthOpen(compartmentId, ym))) {
    throw new Error('O mês não está aberto. Só os gastos do mês corrente em aberto podem ser limpos.');
  }
  const [expensesSnap, registrySnap] = await Promise.all([
    getDocs(expensesCol(compartmentId, ym)),
    getDocs(query(importedItemsCol(compartmentId), where('ym', '==', ym))),
  ]);
  const skipped = registrySnap.docs.filter((d) => {
    const r = d.data() as Pick<ImportedItem, 'kind' | 'until'>;
    return r.kind === 'skipped' && r.until === null;
  });
  // Em lotes, pelo limite do Firestore. Se a rede cair no meio, parte do mês
  // fica limpa; limpar de novo termina o serviço, porque tudo é relido aqui.
  const refs = [...expensesSnap.docs.map((d) => d.ref), ...skipped.map((d) => d.ref)];
  for (let i = 0; i < refs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + BATCH_LIMIT)) batch.delete(ref);
    await batch.commit();
  }
  return { expenses: expensesSnap.size, skipped: skipped.length };
}

// ---------------------------------------------------------------------------
// Gastos fixos (cadastro + linha do mês corrente aberto)
// ---------------------------------------------------------------------------

export interface FixedExpenseInput {
  name: string;
  /** Valor da conta no mês; é também o previsto, e não há ideal separado. */
  amount: number;
  description?: string;
  /** Origem do gasto (de onde o dinheiro sai); sem origem escolhida, fica null. */
  originId?: string | null;
  originName?: string;
  installmentCurrent?: number | null;
  installmentTotal?: number | null;
  /**
   * Planejamento de origem do gasto fixo de planejamento. Ausente em uma
   * edição, a chave não é tocada (ver `normalizeFixedInput`).
   */
  planId?: string | null;
}

function normalizeFixedInput(input: FixedExpenseInput) {
  return {
    name: input.name.trim(),
    amount: input.amount,
    description: input.description?.trim() ?? '',
    // O nome vai junto do id (denormalizado, como no lançamento variável) para
    // a listagem continuar legível se a origem for renomeada ou removida.
    // Sempre gravados: undefined faz o SDK recusar o documento inteiro.
    originId: input.originId ?? null,
    originName: input.originName?.trim() ?? '',
    installmentCurrent: input.installmentTotal ? (input.installmentCurrent ?? 1) : null,
    installmentTotal: input.installmentTotal ?? null,
    // O vínculo com o planejamento só entra quando quem chama o informa. O
    // modal de edição da tela Gerenciar e a edição no lugar não conhecem o
    // plano: gravar `null` por omissão desfaria o vínculo a cada ajuste de
    // valor, e o gasto deixaria de aparecer como gasto fixo de planejamento.
    ...(input.planId !== undefined ? { planId: input.planId } : {}),
  };
}

export async function addFixedExpense(
  compartmentId: string,
  currentMonth: string,
  input: FixedExpenseInput,
): Promise<string> {
  const data = { ...normalizeFixedInput(input), planId: input.planId ?? null };
  const ref = await addDoc(collection(db, 'compartments', compartmentId, 'fixedExpenses'), {
    ...data,
    active: true,
    createdAt: Date.now(),
  });
  // Reflete no mês corrente, se ele estiver aberto.
  if (await isMonthOpen(compartmentId, currentMonth)) {
    await setDoc(doc(fixedEntriesCol(compartmentId, currentMonth), ref.id), {
      ...data,
      status: 'Pendente' satisfies EntryStatus,
    });
  }
  return ref.id;
}

/**
 * Salva a edição completa de um gasto fixo (nome, descrição, valores, origem
 * e parcela) e reflete os campos na linha do mês corrente em aberto.
 */
export async function saveFixedExpense(
  compartmentId: string,
  currentMonth: string,
  id: string,
  input: FixedExpenseInput,
): Promise<void> {
  const data = normalizeFixedInput(input);
  await updateDoc(doc(db, 'compartments', compartmentId, 'fixedExpenses', id), data);
  if (await isMonthOpen(compartmentId, currentMonth)) {
    const entryRef = doc(fixedEntriesCol(compartmentId, currentMonth), id);
    const entry = await getDoc(entryRef);
    if (entry.exists()) {
      await updateDoc(entryRef, data);
    } else {
      // Linha nova precisa do vínculo com o plano mesmo quando quem salvou não
      // o informou: ele vem do cadastro, que acabou de ser gravado.
      const cad = await getDoc(doc(db, 'compartments', compartmentId, 'fixedExpenses', id));
      await setDoc(entryRef, {
        planId: (cad.data()?.planId as string | null | undefined) ?? null,
        ...data,
        status: 'Pendente' satisfies EntryStatus,
      });
    }
  }
}

export async function updateFixedExpense(
  compartmentId: string,
  id: string,
  patch: Partial<{ name: string; amount: number; active: boolean }>,
): Promise<void> {
  await updateDoc(doc(db, 'compartments', compartmentId, 'fixedExpenses', id), patch);
}

/** Desativa o gasto fixo e remove a linha dele do mês corrente em aberto. */
export async function removeFixedExpense(
  compartmentId: string,
  currentMonth: string,
  id: string,
): Promise<void> {
  await updateFixedExpense(compartmentId, id, { active: false });
  if (await isMonthOpen(compartmentId, currentMonth)) {
    await deleteDoc(doc(fixedEntriesCol(compartmentId, currentMonth), id));
  }
}

/**
 * Desativa a categoria e, se ela não tiver lançamentos no mês corrente em
 * aberto, remove também a linha do mês. Com lançamentos, a linha permanece
 * até o mês virar para não sumir com valores já gastos.
 */
export async function removeCategory(
  compartmentId: string,
  currentMonth: string,
  id: string,
): Promise<void> {
  await updateCategory(compartmentId, id, { active: false });
  if (await isMonthOpen(compartmentId, currentMonth)) {
    const used = await getDocs(
      query(expensesCol(compartmentId, currentMonth), where('categoryId', '==', id), limit(1)),
    );
    if (used.empty) {
      await deleteDoc(doc(categoryEntriesCol(compartmentId, currentMonth), id));
    }
  }
}

// ---------------------------------------------------------------------------
// Categorias de gastos variáveis
// ---------------------------------------------------------------------------

export async function addCategory(
  compartmentId: string,
  currentMonth: string,
  input: { name: string; idealAmount: number },
): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(collection(db, 'compartments', compartmentId, 'categories'), {
    name: input.name.trim(),
    idealAmount: input.idealAmount,
    isDefault: false,
    sortOrder: now,
    active: true,
    createdAt: now,
  });
  if (await isMonthOpen(compartmentId, currentMonth)) {
    await setDoc(doc(categoryEntriesCol(compartmentId, currentMonth), ref.id), {
      name: input.name.trim(),
      idealAmount: input.idealAmount,
      status: 'Pendente' satisfies EntryStatus,
    });
  }
  return ref.id;
}

export async function updateCategory(
  compartmentId: string,
  id: string,
  patch: Partial<{ name: string; idealAmount: number; active: boolean }>,
): Promise<void> {
  await updateDoc(doc(db, 'compartments', compartmentId, 'categories', id), patch);
}

/**
 * Move a categoria uma posição para cima ou para baixo, trocando a chave de
 * ordenação com a vizinha (a lista recebida já deve estar na ordem exibida).
 */
export async function moveCategory(
  compartmentId: string,
  ordered: Category[],
  id: string,
  direction: 'up' | 'down',
): Promise<void> {
  const index = ordered.findIndex((c) => c.id === id);
  const other = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || other < 0 || other >= ordered.length) return;

  const a = ordered[index];
  const b = ordered[other];
  const keyA = a.sortOrder ?? a.createdAt;
  const keyB = b.sortOrder ?? b.createdAt;

  const batch = writeBatch(db);
  batch.update(doc(db, 'compartments', compartmentId, 'categories', a.id), { sortOrder: keyB });
  batch.update(doc(db, 'compartments', compartmentId, 'categories', b.id), { sortOrder: keyA });
  await batch.commit();
}

/**
 * Transfere o papel de categoria padrão (pré-selecionada e não removível)
 * para a categoria indicada; a padrão anterior vira uma categoria comum.
 */
export async function setDefaultCategory(
  compartmentId: string,
  categories: Category[],
  id: string,
): Promise<void> {
  const batch = writeBatch(db);
  for (const c of categories) {
    const shouldBeDefault = c.id === id;
    if (c.isDefault !== shouldBeDefault) {
      batch.update(doc(db, 'compartments', compartmentId, 'categories', c.id), {
        isDefault: shouldBeDefault,
      });
    }
  }
  await batch.commit();
}

/**
 * Atualiza o gasto ideal da categoria no cadastro e também na linha do mês
 * corrente em aberto (a tela de novo gasto lê o ideal do mês).
 */
export async function saveCategoryIdeal(
  compartmentId: string,
  currentMonth: string,
  id: string,
  idealAmount: number,
): Promise<void> {
  await updateCategory(compartmentId, id, { idealAmount });
  if (await isMonthOpen(compartmentId, currentMonth)) {
    const entryRef = doc(categoryEntriesCol(compartmentId, currentMonth), id);
    const entry = await getDoc(entryRef);
    if (entry.exists()) await updateDoc(entryRef, { idealAmount });
  }
}

/** Renomeia a categoria no cadastro e na linha do mês corrente em aberto. */
export async function renameCategory(
  compartmentId: string,
  currentMonth: string,
  id: string,
  name: string,
): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) return;
  await updateCategory(compartmentId, id, { name: trimmed });
  if (await isMonthOpen(compartmentId, currentMonth)) {
    const entryRef = doc(categoryEntriesCol(compartmentId, currentMonth), id);
    const entry = await getDoc(entryRef);
    if (entry.exists()) await updateDoc(entryRef, { name: trimmed });
  }
}

// ---------------------------------------------------------------------------
// Linhas do mês (status e valores)
// ---------------------------------------------------------------------------

export async function updateFixedEntry(
  compartmentId: string,
  ym: string,
  entryId: string,
  patch: Partial<{
    amount: number;
    status: EntryStatus;
    /** Só a linha do mês muda; o cadastro segue com a descrição original. */
    description: string;
    /**
     * Valor guardado no gasto fixo de planejamento pago em parte; `null` ao
     * sair desse status, para a linha não carregar um valor que não vale mais.
     */
    paidAmount: number | null;
  }>,
): Promise<void> {
  await updateDoc(doc(fixedEntriesCol(compartmentId, ym), entryId), patch);
}

export async function updateCategoryEntry(
  compartmentId: string,
  ym: string,
  entryId: string,
  patch: Partial<{ idealAmount: number; status: EntryStatus }>,
): Promise<void> {
  await updateDoc(doc(categoryEntriesCol(compartmentId, ym), entryId), patch);
}

/**
 * Conteúdo completo da linha de origem do mês. A linha é sempre gravada
 * inteira (`set`), e não alterada: a aba Pagamento lista as origens do
 * cadastro, então a primeira edição pode ser justamente o que cria a linha do
 * mês (mês reconciliado antes de a origem existir, por exemplo). A tela tem os
 * três campos em mãos, então gravar tudo não perde nada, e o `?? 0` garante
 * que o ideal ausente de uma linha antiga não vire `undefined` na escrita.
 */
function originEntryData(origin: OriginEntry): Omit<OriginEntry, 'id'> {
  return {
    name: origin.name,
    idealAmount: origin.idealAmount ?? 0,
    status: origin.status,
  };
}

/**
 * Define o status da origem no mês e repassa o mesmo status aos gastos fixos
 * que saem dela (cada fixo ainda pode ser ajustado depois, na tabela dele).
 * Os dois vão no mesmo `writeBatch`: marcar a origem como paga e deixar os
 * fixos dela pendentes seria um estado que a tela mostraria como meio pago.
 */
export async function setOriginStatus(
  compartmentId: string,
  ym: string,
  origin: OriginEntry,
  fixedEntryIds: string[],
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(originEntriesCol(compartmentId, ym), origin.id), originEntryData(origin));
  for (const id of fixedEntryIds) {
    batch.update(doc(fixedEntriesCol(compartmentId, ym), id), { status: origin.status });
  }
  await batch.commit();
}

/**
 * Define o gasto ideal da origem no mês (a linha recebida já vem com o valor
 * novo). Só a linha do mês muda, como acontece com o ideal do gasto fixo
 * editado na aba Pagamento: o cadastro segue com o ideal que vale para os
 * próximos meses e é editado na tela Gerenciar.
 */
export async function setOriginIdeal(
  compartmentId: string,
  ym: string,
  origin: OriginEntry,
): Promise<void> {
  await setDoc(doc(originEntriesCol(compartmentId, ym), origin.id), originEntryData(origin));
}
