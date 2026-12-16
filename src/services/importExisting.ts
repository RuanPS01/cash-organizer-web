/**
 * O que já está no app, para a importação comparar com o arquivo lido: a busca
 * de cópias (lançamentos e gastos fixos parecidos com a compra) e a
 * conferência do registro de importação (se o que a compra criou ainda
 * existe). Só o `prepareImport` usa; saiu de `imports.ts` quando ele passou de
 * 650 linhas. Ver docs/11-importacao-e-ia.md, seção 11.4.
 */
import { collection, documentId, getDocs, query, where } from 'firebase/firestore';
import type { QuerySnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { addMonthsKey, dayKey } from '../utils/dates';
import type { StatementItem } from '../utils/statement';
import { expensesCol } from './months';
import type { CopyMatch } from './imports';
import type { FixedExpense, ImportedItem, VariableExpense } from '../types';

// O Firestore aceita até 30 valores no filtro `in`.
export const IN_LIMIT = 30;

// Meses do app lidos para achar cópias: o mês em aberto e os dois anteriores.
// A fatura cobre de um a dois meses de compras, e o mês do app é a referência
// da fatura, não o calendário: três meses cobrem a data de qualquer compra da
// fatura que ainda pode estar no app.
const COPY_MONTHS = 3;

/**
 * Fila de "já existe" por chave: cada lançamento existente só cobre uma
 * compra do arquivo. Duas compras de R$ 4,00 no mesmo dia na fatura, com uma
 * só no app, dão uma cópia e uma compra nova.
 */
export class CopyPool {
  private readonly map = new Map<string, CopyMatch[]>();
  add(key: string, match: CopyMatch) {
    const list = this.map.get(key);
    if (list) list.push(match);
    else this.map.set(key, [match]);
  }
  take(key: string): CopyMatch | null {
    return this.map.get(key)?.shift() ?? null;
  }
}

/**
 * Ids do que se sabe que existe, para conferir o registro de importação:
 * lançamentos variáveis por mês e gastos fixos ativos. `null` quando a
 * leitura falhou ou veio só do cache do aparelho (sem rede): aí não dá para
 * afirmar que algo sumiu, e o registro vale como antes.
 */
export interface LiveIds {
  expenses: Map<string, Set<string> | null>;
  fixed: Set<string> | null;
}

/**
 * O que já está no app para comparar com a fatura: os lançamentos variáveis
 * dos últimos meses (digitados à mão ou importados), por data e valor, e os
 * gastos fixos parcelados ativos, por valor e total de parcelas. O mês em
 * aberto vem da assinatura da tela, que já tem o que acabou de ser gravado.
 * As mesmas leituras dizem quais lançamentos e fixos ainda existem (`live`).
 */
export async function existingPools(
  compartmentId: string,
  currentMonth: string,
  monthExpenses: VariableExpense[],
): Promise<{ expenses: CopyPool; fixed: CopyPool; live: LiveIds }> {
  const older = Array.from({ length: COPY_MONTHS - 1 }, (_, i) => addMonthsKey(currentMonth, -(i + 1)));
  // Leituras de apoio: falhando, a revisão abre sem a detecção de cópias, que
  // é ajuda e não condição para importar.
  const [olderSnaps, fixedSnap] = await Promise.all([
    Promise.all(older.map((ym) => getDocs(expensesCol(compartmentId, ym)).catch(() => null))),
    getDocs(collection(db, 'compartments', compartmentId, 'fixedExpenses')).catch(() => null),
  ]);
  const live: LiveIds = {
    expenses: new Map([[currentMonth, new Set(monthExpenses.map((e) => e.id))]]),
    fixed: null,
  };
  older.forEach((ym, i) => live.expenses.set(ym, liveIdsOf(olderSnaps[i])));
  const expenses = new CopyPool();
  const all = [
    ...monthExpenses,
    ...olderSnaps.flatMap((snap) => (snap?.docs ?? []).map((d) => d.data() as Omit<VariableExpense, 'id'>)),
  ];
  for (const e of all) {
    const date = dayKey(new Date(e.createdAt));
    expenses.add(`${date}|${e.amount}`, {
      kind: 'expense',
      description: e.description || e.categoryName,
      date,
    });
  }
  const fixed = new CopyPool();
  const activeFixed = new Set<string>();
  for (const d of fixedSnap?.docs ?? []) {
    const f = d.data() as Omit<FixedExpense, 'id'>;
    if (f.active === false) continue;
    activeFixed.add(d.id);
    if (!f.installmentTotal) continue;
    fixed.add(`${f.amount}|${f.installmentTotal}`, { kind: 'fixed', description: f.name, date: null });
  }
  if (fixedSnap && !fixedSnap.metadata.fromCache) live.fixed = activeFixed;
  return { expenses, fixed, live };
}

/** Ids de uma leitura, ou `null` se ela falhou ou não passou pelo servidor. */
function liveIdsOf(snap: QuerySnapshot | null): Set<string> | null {
  return snap && !snap.metadata.fromCache ? new Set(snap.docs.map((d) => d.id)) : null;
}

/**
 * Completa `live` com os meses mais antigos que o registro cita, lendo só os
 * lançamentos que ele aponta.
 */
export async function completeLive(compartmentId: string, live: LiveIds, entries: ImportedItem[]): Promise<void> {
  const wanted = new Map<string, string[]>();
  for (const e of entries) {
    if (e.kind !== 'expense' || !e.refId || live.expenses.has(e.ym)) continue;
    const list = wanted.get(e.ym);
    if (list) list.push(e.refId);
    else wanted.set(e.ym, [e.refId]);
  }
  await Promise.all(
    [...wanted].map(async ([ym, ids]) => {
      const found = new Set<string>();
      const unique = [...new Set(ids)];
      for (let i = 0; i < unique.length; i += IN_LIMIT) {
        const chunk = unique.slice(i, i + IN_LIMIT);
        const snap = await getDocs(query(expensesCol(compartmentId, ym), where(documentId(), 'in', chunk))).catch(
          () => null,
        );
        const got = liveIdsOf(snap);
        if (!got) {
          live.expenses.set(ym, null);
          return;
        }
        got.forEach((id) => found.add(id));
      }
      live.expenses.set(ym, found);
    }),
  );
}

/**
 * O registro ainda vale? A compra ignorada vale sempre (foi o usuário que a
 * tirou). A importada só vale enquanto o lançamento variável, ou o gasto fixo
 * ativo, que ela criou ainda existe: apagar o lançamento (um a um ou pela
 * limpeza do mês) ou remover o fixo faz a compra voltar como nova na próxima
 * importação, em vez de ser contada como "já no app" sem estar no app.
 */
export function stillInApp(prev: ImportedItem, live: LiveIds): boolean {
  if (prev.kind === 'skipped' || !prev.refId) return true;
  if (prev.kind === 'fixed') return live.fixed ? live.fixed.has(prev.refId) : true;
  const ids = live.expenses.get(prev.ym);
  return ids ? ids.has(prev.refId) : true;
}

/** Chave de comparação com o que já existe: data e valor, ou valor e parcelas. */
export function copyKey(item: StatementItem): { pool: 'expenses' | 'fixed'; key: string } {
  return item.installment
    ? { pool: 'fixed', key: `${item.amount}|${item.installment.total}` }
    : { pool: 'expenses', key: `${item.date}|${item.amount}` };
}
