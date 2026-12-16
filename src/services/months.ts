import {
  FieldPath,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { WriteBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { monthsBetween, nextMonthKey } from '../utils/dates';
import { projectPlan, projectPlanInProgress } from '../utils/projection';
import type { PlanParams, Projection } from '../utils/projection';
import { IGNORED_STATUS, MONTH_WEEKS } from '../types';
import type {
  Category,
  CategoryEntry,
  FixedEntry,
  FixedExpense,
  MonthDoc,
  MonthTotals,
  Origin,
  OriginEntry,
  OriginTotal,
  Plan,
  PlanMonthRecord,
  VariableExpense,
} from '../types';

export function monthRef(compartmentId: string, ym: string) {
  return doc(db, 'compartments', compartmentId, 'months', ym);
}

export function fixedEntriesCol(compartmentId: string, ym: string) {
  return collection(db, 'compartments', compartmentId, 'months', ym, 'fixedEntries');
}

export function categoryEntriesCol(compartmentId: string, ym: string) {
  return collection(db, 'compartments', compartmentId, 'months', ym, 'categoryEntries');
}

export function originEntriesCol(compartmentId: string, ym: string) {
  return collection(db, 'compartments', compartmentId, 'months', ym, 'originEntries');
}

export function expensesCol(compartmentId: string, ym: string) {
  return collection(db, 'compartments', compartmentId, 'months', ym, 'expenses');
}

/**
 * Registro de importação: um documento por compra já revisada, com id igual
 * ao hash da chave da compra (ver services/imports.ts).
 */
export function importedItemsCol(compartmentId: string) {
  return collection(db, 'compartments', compartmentId, 'importedItems');
}

async function fetchActive<T>(compartmentId: string, colName: string): Promise<(T & { id: string })[]> {
  const snap = await getDocs(collection(db, 'compartments', compartmentId, colName));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as T) }))
    .filter((item) => (item as { active?: boolean }).active !== false);
}

/**
 * Reconcilia o mês em aberto com os cadastros, nos dois sentidos:
 * - remove linhas cujos cadastros foram removidos (fixos desativados, e
 *   categorias e origens desativadas que não têm gasto no mês);
 * - adiciona linhas de fixos, categorias e origens ativos que ainda não
 *   existem no mês (ex.: mês criado antes do cadastro, ou virada para um mês
 *   que já existia). É o que mantém os três cadastros ao virar o mês;
 * - completa a linha de fixo que ainda não tem o campo de origem, criada antes
 *   de o gasto fixo poder ter uma, e a linha de origem que ainda não tem o
 *   campo de gasto ideal, criada antes de a origem poder ter um.
 */
async function syncMonthEntries(compartmentId: string, ym: string): Promise<void> {
  const [fixedCad, catCad, originCad, fixedEntries, catEntries, originEntries, expenses] =
    await Promise.all([
      getDocs(collection(db, 'compartments', compartmentId, 'fixedExpenses')),
      getDocs(collection(db, 'compartments', compartmentId, 'categories')),
      getDocs(collection(db, 'compartments', compartmentId, 'origins')),
      getDocs(fixedEntriesCol(compartmentId, ym)),
      getDocs(categoryEntriesCol(compartmentId, ym)),
      getDocs(originEntriesCol(compartmentId, ym)),
      getDocs(expensesCol(compartmentId, ym)),
    ]);

  const activeFixed = new Set(
    fixedCad.docs.filter((d) => d.data().active !== false).map((d) => d.id),
  );
  const activeCats = new Set(
    catCad.docs.filter((d) => d.data().active !== false).map((d) => d.id),
  );
  const activeOrigins = new Set(
    originCad.docs.filter((d) => d.data().active !== false).map((d) => d.id),
  );
  const usedCats = new Set(expenses.docs.map((d) => d.data().categoryId as string));
  // Origem usada no mês (por lançamento ou por gasto fixo) não perde a linha
  // quando o cadastro é desativado: o status dela ainda vale para este mês.
  const usedOrigins = new Set([
    ...expenses.docs.map((d) => d.data().originId as string | null),
    ...fixedEntries.docs.map((d) => d.data().originId as string | null),
  ]);
  const fixedEntryIds = new Set(fixedEntries.docs.map((d) => d.id));
  const catEntryIds = new Set(catEntries.docs.map((d) => d.id));
  const originEntryIds = new Set(originEntries.docs.map((d) => d.id));

  const batch = writeBatch(db);
  let dirty = false;

  for (const entry of fixedEntries.docs) {
    if (!activeFixed.has(entry.id)) {
      batch.delete(entry.ref);
      dirty = true;
    }
  }
  for (const entry of catEntries.docs) {
    if (!activeCats.has(entry.id) && !usedCats.has(entry.id)) {
      batch.delete(entry.ref);
      dirty = true;
    }
  }
  for (const entry of originEntries.docs) {
    if (!activeOrigins.has(entry.id) && !usedOrigins.has(entry.id)) {
      batch.delete(entry.ref);
      dirty = true;
    }
  }

  // Linha de fixo criada antes de o gasto fixo ter origem não tem os campos, e
  // a aba Pagamento jogaria esse valor todo em "Sem origem". Completa uma vez,
  // com o que está no cadastro, sem tocar em valor nem em status (que são do
  // mês). Depois disso a chave existe e a linha não é mais reescrita.
  for (const entry of fixedEntries.docs) {
    if ('originId' in entry.data()) continue;
    const cad = fixedCad.docs.find((d) => d.id === entry.id);
    // Cadastro sumido ou desativado: a linha está sendo apagada logo acima.
    if (!cad || cad.data().active === false) continue;
    batch.update(entry.ref, {
      originId: cad.data().originId ?? null,
      originName: cad.data().originName ?? '',
    });
    dirty = true;
  }

  // Mesma ideia para a linha de origem criada antes de a origem ter gasto
  // ideal: sem a chave, a aba Pagamento e as estatísticas mostrariam a origem
  // como "sem ideal" mesmo depois de o usuário definir um no cadastro.
  for (const entry of originEntries.docs) {
    if ('idealAmount' in entry.data()) continue;
    const cad = originCad.docs.find((d) => d.id === entry.id);
    // Cadastro sumido ou desativado sem gasto no mês: a linha sai logo acima.
    if (!cad || (cad.data().active === false && !usedOrigins.has(entry.id))) continue;
    batch.update(entry.ref, { idealAmount: cad.data().idealAmount ?? 0 });
    dirty = true;
  }

  for (const cad of fixedCad.docs) {
    const f = cad.data();
    if (f.active === false || fixedEntryIds.has(cad.id)) continue;
    batch.set(doc(fixedEntriesCol(compartmentId, ym), cad.id), {
      name: f.name,
      amount: f.amount,
      status: 'Pendente',
      description: f.description ?? '',
      originId: f.originId ?? null,
      originName: f.originName ?? '',
      installmentCurrent: f.installmentCurrent ?? null,
      installmentTotal: f.installmentTotal ?? null,
      planId: f.planId ?? null,
    } satisfies Omit<FixedEntry, 'id'>);
    dirty = true;
  }
  for (const cad of catCad.docs) {
    const c = cad.data();
    if (c.active === false || catEntryIds.has(cad.id)) continue;
    batch.set(doc(categoryEntriesCol(compartmentId, ym), cad.id), {
      name: c.name,
      idealAmount: c.idealAmount,
      status: 'Pendente',
    } satisfies Omit<CategoryEntry, 'id'>);
    dirty = true;
  }
  for (const cad of originCad.docs) {
    const o = cad.data();
    if (o.active === false || originEntryIds.has(cad.id)) continue;
    batch.set(doc(originEntriesCol(compartmentId, ym), cad.id), {
      name: o.name,
      idealAmount: o.idealAmount ?? 0,
      status: 'Pendente',
    } satisfies Omit<OriginEntry, 'id'>);
    dirty = true;
  }

  if (dirty) await batch.commit();
}

/**
 * Adiciona ao batch as linhas do mês a partir dos cadastros ativos (fixos
 * com valor, descrição, origem, parcela e vínculo com o planejamento;
 * categorias com o ideal; origens com o ideal e o status, que é o que a aba
 * Pagamento acompanha nelas).
 */
async function seedMonthEntries(
  compartmentId: string,
  ym: string,
  batch: WriteBatch,
): Promise<void> {
  const [fixed, categories, origins] = await Promise.all([
    fetchActive<Omit<FixedExpense, 'id'>>(compartmentId, 'fixedExpenses'),
    fetchActive<Omit<Category, 'id'>>(compartmentId, 'categories'),
    fetchActive<Omit<Origin, 'id'>>(compartmentId, 'origins'),
  ]);

  for (const f of fixed) {
    batch.set(doc(fixedEntriesCol(compartmentId, ym), f.id), {
      name: f.name,
      amount: f.amount,
      status: 'Pendente',
      description: f.description ?? '',
      originId: f.originId ?? null,
      originName: f.originName ?? '',
      installmentCurrent: f.installmentCurrent ?? null,
      installmentTotal: f.installmentTotal ?? null,
      planId: f.planId ?? null,
    } satisfies Omit<FixedEntry, 'id'>);
  }
  for (const c of categories) {
    batch.set(doc(categoryEntriesCol(compartmentId, ym), c.id), {
      name: c.name,
      idealAmount: c.idealAmount,
      status: 'Pendente',
    } satisfies Omit<CategoryEntry, 'id'>);
  }
  for (const o of origins) {
    batch.set(doc(originEntriesCol(compartmentId, ym), o.id), {
      name: o.name,
      idealAmount: o.idealAmount ?? 0,
      status: 'Pendente',
    } satisfies Omit<OriginEntry, 'id'>);
  }
}

/**
 * Semana corrente do mês, de 1 a 4. Quem decide é o usuário, no botão "Virar
 * semana": o mês nasce na semana 1 e fica nela até ele virar. Mês criado antes
 * do campo existir (ou recém movido) vale como semana 1.
 */
export function monthWeek(month: MonthDoc | null | undefined): number {
  const week = month?.currentWeek;
  if (typeof week !== 'number') return 1;
  return Math.min(MONTH_WEEKS, Math.max(1, Math.trunc(week)));
}

/**
 * Vira a semana do mês. Grava também o momento da virada, que é o que evita
 * sugerir a virada de novo no mesmo domingo em que ela já foi feita.
 */
export async function setCurrentWeek(
  compartmentId: string,
  ym: string,
  week: number,
): Promise<void> {
  await updateDoc(monthRef(compartmentId, ym), {
    currentWeek: Math.min(MONTH_WEEKS, Math.max(1, Math.trunc(week))),
    weekChangedAt: Date.now(),
  });
}

/**
 * Renda do mês para as contas: a renda líquida mais a renda extra do mês.
 * Mês sem os campos (criado antes deles) vale zero em cada um.
 */
export function monthIncome(month: Pick<MonthDoc, 'income' | 'extraIncome'> | null | undefined): number {
  return (month?.income ?? 0) + (month?.extraIncome ?? 0);
}

/**
 * Renda extra do mês em aberto, em centavos. Fica só no documento do mês, e
 * não no cadastro: o mês seguinte nasce sem ela.
 */
export async function setExtraIncome(compartmentId: string, ym: string, cents: number): Promise<void> {
  if (!(await isMonthOpen(compartmentId, ym))) {
    throw new Error('O mês de referência não está aberto. Abra o mês na aba Pagamento e tente de novo.');
  }
  await updateDoc(monthRef(compartmentId, ym), { extraIncome: Math.max(0, Math.round(cents)) });
}

/**
 * Renda mensal líquida gravada no cadastro do compartimento, em centavos.
 * Cadastro sem a chave (compartimento criado antes da renda existir) vale
 * zero, que é o mesmo que "renda não informada".
 */
async function compartmentIncome(compartmentId: string): Promise<number> {
  const snap = await getDoc(doc(db, 'compartments', compartmentId));
  return (snap.data()?.monthlyIncome as number | undefined) ?? 0;
}

/** O mês existe e está aberto? É a condição para um cadastro refletir nele. */
export async function isMonthOpen(compartmentId: string, ym: string): Promise<boolean> {
  const month = await getDoc(monthRef(compartmentId, ym));
  return month.exists() && month.data().status === 'open';
}

/**
 * Garante que o mês existe: se não existir, cria o documento do mês (com a
 * renda líquida copiada do cadastro) e as linhas de gastos fixos (com o valor
 * do cadastro), de categorias (apenas o ideal; o gasto real vem dos
 * lançamentos) e de origens (apenas o status).
 * Se já existir e estiver aberto, reconcilia as linhas com os cadastros.
 */
export async function ensureMonth(compartmentId: string, ym: string): Promise<void> {
  const ref = monthRef(compartmentId, ym);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    // Reconciliar é manutenção: o mês já existe e o app funciona sem ela. Sem
    // este catch, uma escrita recusada (regra do banco ainda não liberada, por
    // exemplo) derrubaria a entrada no app, como se a sessão fosse inválida.
    if (snap.data().status === 'open') {
      await syncMonthEntries(compartmentId, ym).catch(() => undefined);
    }
    return;
  }

  // A renda do mês é uma cópia do cadastro, tirada no momento em que o mês
  // nasce: mudar a renda depois vale do mês em aberto para a frente e não
  // reescreve o restante de um mês já fechado.
  const income = await compartmentIncome(compartmentId);
  const batch = writeBatch(db);
  // Mês novo começa na semana 1, seja ele criado pela virada de mês ou pela
  // primeira abertura do app em um mês novo.
  batch.set(ref, { status: 'open', currentWeek: 1, income } satisfies Omit<MonthDoc, 'id'>);
  await seedMonthEntries(compartmentId, ym, batch);
  await batch.commit();
}

// O Firestore aceita no máximo 500 operações por lote; a folga evita ter que
// recontar quando uma escrita ganha mais um passo.
const BATCH_LIMIT = 400;

type BatchOp = (batch: WriteBatch) => void;

/** Aplica as operações em lotes de até BATCH_LIMIT, na ordem recebida. */
async function commitInChunks(ops: BatchOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_LIMIT)) op(batch);
    await batch.commit();
  }
}

/**
 * Troca o mês de referência: `toYm` passa a ser o mês em aberto e leva junto
 * todo o conteúdo do mês que estava aberto (linhas de gastos fixos com valor e
 * status, linhas de categorias, linhas de origens e lançamentos), cada
 * documento com o mesmo id.
 * O mês de origem fica vazio.
 *
 * Os cadastros (gastos fixos, categorias e origens) pertencem ao compartimento
 * e não ao mês, então continuam valendo sem cópia nenhuma; o `syncMonthEntries`
 * do fim só completa o destino com cadastro ativo que ainda não tinha linha.
 *
 * Com `replaceTarget`, o que já existia no destino é apagado antes (é o fluxo
 * de dupla confirmação da tela).
 *
 * A ordem importa: copiar, depois apagar a origem, depois trocar o
 * `currentMonth`. Se a rede cair no meio, o pior caso é o conteúdo aparecer
 * nos dois meses, e nada se perde.
 */
export async function setOpenMonth(
  compartmentId: string,
  fromYm: string,
  toYm: string,
  replaceTarget: boolean,
): Promise<void> {
  if (fromYm === toYm) {
    await ensureMonth(compartmentId, toYm);
    await updateDoc(doc(db, 'compartments', compartmentId), { currentMonth: toYm });
    return;
  }

  const [
    fromMonth,
    fromFixed,
    fromCats,
    fromOrigins,
    fromExpenses,
    toFixed,
    toCats,
    toOrigins,
    toExpenses,
  ] = await Promise.all([
    getDoc(monthRef(compartmentId, fromYm)),
    getDocs(fixedEntriesCol(compartmentId, fromYm)),
    getDocs(categoryEntriesCol(compartmentId, fromYm)),
    getDocs(originEntriesCol(compartmentId, fromYm)),
    getDocs(expensesCol(compartmentId, fromYm)),
    getDocs(fixedEntriesCol(compartmentId, toYm)),
    getDocs(categoryEntriesCol(compartmentId, toYm)),
    getDocs(originEntriesCol(compartmentId, toYm)),
    getDocs(expensesCol(compartmentId, toYm)),
  ]);

  const prepara: BatchOp[] = [];
  if (replaceTarget) {
    for (const d of [...toFixed.docs, ...toCats.docs, ...toOrigins.docs, ...toExpenses.docs]) {
      prepara.push((b) => b.delete(d.ref));
    }
  }
  // set sem merge sobrescreve o doc do mês, limpando closedAt e totals de um
  // mês que já tinha sido fechado. A semana corrente e a renda (com a extra)
  // viajam junto com o conteúdo: mover a referência é corrigir o mês de
  // lugar, não recomeçá-lo. Mês de origem sem renda gravada (criado antes do campo) pega
  // a do cadastro, que é a mesma que o destino receberia se nascesse agora.
  const semana = monthWeek(
    fromMonth.exists() ? ({ id: fromYm, ...fromMonth.data() } as MonthDoc) : null,
  );
  const income =
    (fromMonth.data()?.income as number | undefined) ?? (await compartmentIncome(compartmentId));
  const extraIncome = fromMonth.data()?.extraIncome as number | undefined;
  prepara.push((b) =>
    b.set(monthRef(compartmentId, toYm), {
      status: 'open',
      currentWeek: semana,
      income,
      ...(extraIncome ? { extraIncome } : {}),
    } satisfies Omit<MonthDoc, 'id'>),
  );
  await commitInChunks(prepara);

  const copia: BatchOp[] = [
    ...fromFixed.docs.map(
      (d): BatchOp => (b) => b.set(doc(fixedEntriesCol(compartmentId, toYm), d.id), d.data()),
    ),
    ...fromCats.docs.map(
      (d): BatchOp => (b) => b.set(doc(categoryEntriesCol(compartmentId, toYm), d.id), d.data()),
    ),
    ...fromOrigins.docs.map(
      (d): BatchOp => (b) => b.set(doc(originEntriesCol(compartmentId, toYm), d.id), d.data()),
    ),
    ...fromExpenses.docs.map(
      (d): BatchOp => (b) => b.set(doc(expensesCol(compartmentId, toYm), d.id), d.data()),
    ),
  ];
  await commitInChunks(copia);

  await commitInChunks(
    [...fromFixed.docs, ...fromCats.docs, ...fromOrigins.docs, ...fromExpenses.docs].map(
      (d): BatchOp => (b) => b.delete(d.ref),
    ),
  );

  await updateDoc(doc(db, 'compartments', compartmentId), { currentMonth: toYm });
  await syncMonthEntries(compartmentId, toYm);
}

/**
 * Quanto a linha de gasto fixo tira do mês. No gasto fixo comum é o valor da
 * linha. No de planejamento, que é dinheiro guardado e não conta a pagar, "Sem
 * gasto" é zero (nada foi guardado) e o pago parcial é o valor informado no
 * Pagamento: o resto não saiu da conta. "Ignorar" continua sendo tratado por
 * quem soma, como em qualquer linha.
 */
export function fixedEntryAmount(f: FixedEntry): number {
  if (!f.planId) return f.amount;
  if (f.status === 'Sem gasto') return 0;
  if (f.status === 'Parcialmente pago') return f.paidAmount ?? f.amount;
  return f.amount;
}

/**
 * O mês do planejamento em curso segundo a linha do gasto fixo de
 * planejamento: o planejado é o valor da linha, e o guardado é zero quando ela
 * foi ignorada.
 */
export function planRecordOf(f: FixedEntry): PlanMonthRecord {
  return { planned: f.amount, paid: f.status === IGNORED_STATUS ? 0 : fixedEntryAmount(f) };
}

/**
 * Projeção do plano vista do mês em aberto. Plano que nunca entrou nos gastos
 * fixos é o planejado. Plano em curso usa o histórico gravado na virada de cada
 * mês e, para o mês em aberto, a linha do gasto fixo de planejamento: se o
 * Pagamento já disse que ela ficou pulada ou paga em parte, a projeção já se
 * ajusta, sem esperar a virada.
 *
 * O planejado do mês em aberto sai da própria projeção, e não do valor da
 * linha: logo depois de editar o plano a linha ainda tem o valor antigo.
 *
 * Plano incluído antes de o acompanhamento existir não tem `trackedFrom`; ele
 * passa a ser acompanhado a partir do mês em aberto, que é o que a virada
 * grava nele.
 */
export function projectPlanForMonth(
  plan: PlanParams & Pick<Plan, 'trackedFrom' | 'progress'>,
  currentMonth: string,
  ongoing: boolean,
  line: FixedEntry | null,
): Projection {
  const trackedFrom = plan.trackedFrom ?? (ongoing ? currentMonth : null);
  if (!trackedFrom) return projectPlan(plan);
  const projetar = (current?: PlanMonthRecord) =>
    projectPlanInProgress(plan, {
      trackedFrom,
      progress: plan.progress ?? {},
      currentMonth,
      ongoing,
      current,
    });
  const base = projetar();
  if (!ongoing || !line) return base;
  const planned = base.months[monthsBetween(plan.startMonth, currentMonth)]?.planned;
  if (planned === undefined) return base;
  const rec = planRecordOf({ ...line, amount: planned });
  return rec.paid >= rec.planned ? base : projetar(rec);
}

/**
 * Grava no plano o que aconteceu no mês que está fechando e acerta o gasto
 * fixo de planejamento para o próximo: a parcela do mês fechado, o total de
 * parcelas do prazo (que cresce quando um mês foi pulado ou pago em parte) e o
 * valor do próximo mês (o último mês extra leva só o resto). Roda antes de
 * `advanceInstallments`, que avança a parcela e desativa o gasto quando o
 * plano termina.
 *
 * Cada plano é tratado à parte e a falha de um não segura a virada: o mês já
 * fechou, e o pior caso é o plano continuar com a contagem antiga.
 */
async function recordPlanMonths(
  compartmentId: string,
  ym: string,
  fixedEntries: FixedEntry[],
): Promise<void> {
  for (const f of fixedEntries) {
    if (!f.planId) continue;
    try {
      const planRef = doc(db, 'compartments', compartmentId, 'plans', f.planId);
      const snap = await getDoc(planRef);
      if (!snap.exists()) continue;
      const plan = snap.data() as Omit<Plan, 'id'>;
      const rec = planRecordOf(f);
      const trackedFrom = plan.trackedFrom ?? ym;
      await updateDoc(
        planRef,
        new FieldPath('progress', ym),
        rec,
        ...(plan.trackedFrom ? [] : ['trackedFrom', trackedFrom]),
      );
      const projecao = projectPlanForMonth(
        { ...plan, trackedFrom, progress: { ...(plan.progress ?? {}), [ym]: rec } },
        ym,
        true,
        null,
      );
      const atual = monthsBetween(plan.startMonth, ym) + 1;
      if (atual < 1) continue;
      const proximo = projecao.months[atual]?.planned ?? 0;
      await updateDoc(doc(db, 'compartments', compartmentId, 'fixedExpenses', f.id), {
        installmentCurrent: atual,
        installmentTotal: projecao.months.length,
        ...(proximo > 0 ? { amount: proximo } : {}),
      });
    } catch {
      // Ver o comentário da função: a virada não depende disto.
    }
  }
}

/**
 * Totais do mês. Linhas com status "Ignorar" ficam de fora do gasto somado
 * (fixedActual/varActual) mas continuam contando no ideal, que é o orçamento
 * planejado; o valor delas segue visível na tela, marcado como ignorado.
 *
 * O "Ignorar" vale em três lugares: na linha de gasto fixo, na linha de origem
 * (tira do mês tudo que saiu dela, que é como a aba Pagamento trabalha hoje) e
 * na linha de categoria, que não tem mais status na interface mas continua
 * valendo para os meses em que foi marcada.
 *
 * `byCategory` e `byOrigin` são os dois eixos do mesmo dinheiro: a categoria
 * diz no que se gastou e a origem por onde se pagou. Por isso nenhum dos dois
 * entra no ideal nem no gasto do mês, que são a soma de fixos e categorias;
 * eles alimentam as estatísticas, cada um contra o próprio ideal.
 */
export function computeTotals(
  fixedEntries: FixedEntry[],
  categoryEntries: CategoryEntry[],
  expenses: VariableExpense[],
  originEntries: OriginEntry[],
): MonthTotals {
  const ignoredOrigins = new Set(
    originEntries.filter((o) => o.status === IGNORED_STATUS).map((o) => o.id),
  );
  const byCategory: MonthTotals['byCategory'] = {};
  for (const c of categoryEntries) {
    byCategory[c.id] = {
      name: c.name,
      ideal: c.idealAmount,
      actual: 0,
      ignored: c.status === IGNORED_STATUS,
    };
  }
  for (const e of expenses) {
    const cat = (byCategory[e.categoryId] ??= {
      name: e.categoryName,
      ideal: 0,
      actual: 0,
      ignored: false,
    });
    // A categoria continua na lista (o ideal dela vale), mas o dinheiro que
    // saiu de uma origem ignorada não entra em soma nenhuma.
    if (e.originId && ignoredOrigins.has(e.originId)) continue;
    cat.actual += e.amount;
  }
  // Uso por origem: o mesmo total que a aba Pagamento mostra como a fatura da
  // origem (os gastos fixos dela mais os lançamentos variáveis), para as duas
  // telas nunca discordarem do valor. Origem ignorada mantém o gasto visível
  // aqui, marcada, como acontece com a categoria ignorada.
  const byOrigin: Record<string, OriginTotal> = {};
  for (const o of originEntries) {
    byOrigin[o.id] = {
      name: o.name,
      ideal: o.idealAmount ?? 0,
      actual: 0,
      ignored: o.status === IGNORED_STATUS,
    };
  }
  const addToOrigin = (
    item: { originId?: string | null; originName?: string },
    amount: number,
  ) => {
    // Gasto sem origem fica de fora: não há linha, ideal nem status para ele.
    if (!item.originId) return;
    const origin = (byOrigin[item.originId] ??= {
      name: item.originName || 'Origem removida',
      ideal: 0,
      actual: 0,
      ignored: false,
    });
    origin.actual += amount;
  };
  for (const f of fixedEntries) addToOrigin(f, fixedEntryAmount(f));
  for (const e of expenses) addToOrigin(e, e.amount);

  return {
    // Gasto fixo não tem ideal separado: o valor da conta é o próprio
    // previsto. Os ignorados entram aqui e ficam fora do gasto, que é o que
    // mantém o "Ignorar" tirando do gasto sem mexer no planejado.
    fixedIdeal: fixedEntries.reduce((s, f) => s + f.amount, 0),
    fixedActual: fixedEntries
      .filter((f) => f.status !== IGNORED_STATUS)
      .reduce((s, f) => s + fixedEntryAmount(f), 0),
    varIdeal: categoryEntries.reduce((s, c) => s + c.idealAmount, 0),
    varActual: Object.values(byCategory)
      .filter((c) => !c.ignored)
      .reduce((s, c) => s + c.actual, 0),
    byCategory,
    byOrigin,
  };
}

/**
 * Fecha o mês corrente: grava os totais no documento do mês, marca como
 * "closed" e avança o mês corrente do compartimento, inicializando o próximo
 * (gastos fixos, categorias e origens são mantidos).
 *
 * Pré-condição (validada na UI e aqui): nenhuma linha com status "Pendente"
 * entre as que a aba Pagamento resolve, que são as origens e os gastos fixos.
 * A linha de categoria não entra: ela existe pelo ideal, não é paga.
 */
export async function closeMonth(
  compartmentId: string,
  ym: string,
  fixedEntries: FixedEntry[],
  categoryEntries: CategoryEntry[],
  expenses: VariableExpense[],
  originEntries: OriginEntry[],
): Promise<string> {
  const pending = [...originEntries, ...fixedEntries].filter((e) => e.status === 'Pendente');
  if (pending.length > 0) {
    throw new Error(`Ainda há itens pendentes: ${pending.map((p) => p.name).join(', ')}`);
  }

  const totals = computeTotals(fixedEntries, categoryEntries, expenses, originEntries);
  const next = nextMonthKey(ym);

  const batch = writeBatch(db);
  batch.update(monthRef(compartmentId, ym), {
    status: 'closed',
    closedAt: Date.now(),
    totals,
  });
  batch.update(doc(db, 'compartments', compartmentId), { currentMonth: next });
  await batch.commit();

  await recordPlanMonths(compartmentId, ym, fixedEntries);
  await advanceInstallments(compartmentId);
  await ensureMonth(compartmentId, next);
  return next;
}

/**
 * Ao virar o mês, avança a parcela dos gastos fixos parcelados: quem ainda
 * não chegou na última parcela incrementa a atual; quem estava na última é
 * desativado e sai do mês seguinte.
 */
async function advanceInstallments(compartmentId: string): Promise<void> {
  const snap = await getDocs(collection(db, 'compartments', compartmentId, 'fixedExpenses'));
  const batch = writeBatch(db);
  let dirty = false;
  for (const d of snap.docs) {
    const f = d.data();
    if (f.active === false) continue;
    const total = typeof f.installmentTotal === 'number' ? f.installmentTotal : null;
    if (!total || total < 1) continue;
    const current = typeof f.installmentCurrent === 'number' ? f.installmentCurrent : 1;
    if (current >= total) {
      batch.update(d.ref, { active: false });
    } else {
      batch.update(d.ref, { installmentCurrent: current + 1 });
    }
    dirty = true;
  }
  if (dirty) await batch.commit();
}
