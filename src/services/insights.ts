/**
 * Métricas do mês para a Análise de IA. Tudo aqui é conta, sem banco e sem
 * IA: a IA recebe estes números prontos e escreve sobre eles, e os gráficos
 * da análise desenham estes mesmos números. Assim o texto e o gráfico nunca
 * discordam, e nenhum valor que aparece na tela foi inventado pelo modelo.
 *
 * Valores em centavos, frações de 0 a 1. O resultado é JSON puro (sem Map,
 * sem Date), porque vai gravado junto da análise como retrato do mês.
 */
import { computeTotals, fixedEntryAmount, monthIncome, monthWeek } from './months';
import { merchantKey, tidyTitle } from '../utils/statement';
import { dayKey } from '../utils/dates';
import { IGNORED_STATUS, MONTH_WEEKS } from '../types';
import type {
  CategoryEntry,
  CategoryTotal,
  FixedEntry,
  MonthDoc,
  OriginEntry,
  VariableExpense,
} from '../types';

/** Um mês anterior, do jeito que ficou gravado ao fechar. */
export interface HistoryMonth {
  ym: string;
  income: number;
  fixed: number;
  variable: number;
  byCategory: Record<string, CategoryTotal>;
}

/** O que a análise lê: o mês e o contexto dos meses anteriores. */
export interface AnalysisSource {
  ym: string;
  month: MonthDoc | null;
  fixedEntries: FixedEntry[];
  categoryEntries: CategoryEntry[];
  originEntries: OriginEntry[];
  expenses: VariableExpense[];
  /** Até 6 meses fechados antes deste, do mais antigo para o mais recente. */
  history: HistoryMonth[];
  /** Lançamentos do mês anterior (vazio quando não há). */
  prevExpenses: VariableExpense[];
  /** Quando o mês anterior foi fechado: é o começo deste. */
  prevClosedAt: number | null;
  /**
   * Origens cadastradas com o ícone de investimento: o gasto fixo pago por
   * uma delas é dinheiro guardado, não conta (`isInvestment`).
   */
  investmentOrigins?: string[];
  now: number;
}

export interface CategoryInsight {
  id: string;
  name: string;
  actual: number;
  ideal: number;
  /** Fatia dos gastos variáveis do mês. */
  share: number;
  /** Média dos meses anteriores em que a categoria existia; null sem histórico. */
  avg: number | null;
  ignored: boolean;
}

export interface FixedInsight {
  name: string;
  amount: number;
  status: string;
  /** Gasto fixo de planejamento: dinheiro guardado, não conta a pagar. */
  plan: boolean;
  /**
   * Gasto fixo de investimento (aporte, reserva, previdência), reconhecido
   * pela origem ou pelo nome (`isInvestment`): também é dinheiro guardado.
   */
  investment: boolean;
  /** "3 de 10" na compra parcelada; null no gasto fixo comum. */
  installment: string | null;
  ignored: boolean;
}

export interface RangeInsight {
  label: string;
  count: number;
  sum: number;
}

export interface MonthInsights {
  ym: string;
  open: boolean;
  week: number;
  /** Fração do mês já decorrida (1 no mês fechado). */
  elapsed: number;
  /** Renda do mês, já com a renda extra. */
  income: number;
  /** Parte da renda que é renda extra, só deste mês (ausente nas análises antigas). */
  extraIncome?: number;
  /** Gasto do mês: fixos (com os de planejamento) mais variáveis. */
  spent: number;
  fixed: number;
  variable: number;
  varIdeal: number;
  /** Guardado nos gastos fixos de planejamento e de investimento. */
  saved: number;
  /** Gasto sem o que foi guardado: o que de fato foi consumido. */
  consumption: number;
  /** Renda menos o gasto do mês (negativo é gasto acima da renda). */
  balance: number;
  /** Projeção do fechamento; no mês fechado, igual ao realizado. */
  projected: { variable: number; spent: number; balance: number };
  /** (guardado + sobra projetada) sobre a renda; null sem renda. */
  savingsRate: number | null;
  installments: { total: number; count: number; ending: number; share: number | null };
  categories: CategoryInsight[];
  fixedItems: FixedInsight[];
  origins: { name: string; actual: number; ideal: number }[];
  weeks: { current: number[]; previous: number[] | null; idealWeekly: number };
  /** Gasto por dia da semana, de domingo (0) a sábado (6). */
  weekdays: { sum: number[]; count: number[] };
  ranges: RangeInsight[];
  /** Gastos de até R$ 50, os "gastos formiga". */
  small: { count: number; sum: number; share: number };
  merchants: { name: string; count: number; sum: number }[];
  /** Estabelecimentos que apareceram no mês anterior com valor parecido. */
  recurring: { name: string; amount: number; prevAmount: number }[];
  biggest: { description: string; category: string; amount: number; date: string }[];
  /** Meses anteriores (do mais antigo ao mais recente) e a média deles. */
  history: { ym: string; income: number; fixed: number; variable: number }[];
  avg: { spent: number; fixed: number; variable: number; months: number } | null;
  expenseCount: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// "Gasto formiga" é o pequeno e frequente que passa despercebido. O corte em
// R$ 50 segue o uso das pesquisas de educação financeira (SPC Brasil/CNDL):
// café, lanche, app de entrega, taxa.
export const SMALL_EXPENSE_MAX = 5000;
// Faixas de valor dos lançamentos variáveis, em centavos (teto de cada faixa).
const RANGES: { label: string; max: number | null }[] = [
  { label: 'Até R$ 20', max: 2000 },
  { label: 'R$ 20 a 50', max: 5000 },
  { label: 'R$ 50 a 100', max: 10000 },
  { label: 'R$ 100 a 300', max: 30000 },
  { label: 'R$ 300 a 1.000', max: 100000 },
  { label: 'Acima de R$ 1.000', max: null },
];
// Diferença aceita para dizer que o gasto do mês anterior "se repetiu".
const RECURRING_TOLERANCE = 0.1;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// Palavras que marcam um gasto fixo como investimento, sem acento e sem
// caixa. Cada uma é palavra inteira (ou começo de palavra, nas com \w*), para
// "aplicação" não pegar "aplicativo" e "ações" não pegar "doações".
const INVESTMENT_WORDS =
  /\b(invest\w*|aplicac(ao|oes)|aporte\w*|poupanca|reserva|previdencia privada|pgbl|vgbl|tesouro|cdb|lci|lca|acoes|fii|fiis|renda fixa|caixinha|cofrinho|cripto\w*|bitcoin)\b/;

function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/**
 * Gasto fixo que é investimento, e portanto dinheiro guardado e não conta:
 * pago por uma origem com o ícone de investimento ou com nome ou descrição de
 * investimento ("Aporte Tesouro", "Reserva de emergência", "Caixinha"). O
 * gasto fixo de planejamento já conta como guardado por si.
 */
export function isInvestment(
  fixed: Pick<FixedEntry, 'name' | 'description' | 'originId'>,
  investmentOrigins: ReadonlySet<string>,
): boolean {
  if (fixed.originId && investmentOrigins.has(fixed.originId)) return true;
  return INVESTMENT_WORDS.test(foldText(`${fixed.name} ${fixed.description ?? ''}`));
}

/**
 * Quanto do mês já passou. O mês do app não é o do calendário: ele começa
 * quando o anterior é fechado e anda pelas quatro semanas que o usuário vira.
 * Então a conta é a semana corrente mais a parte dela que já passou (desde a
 * última virada, ou desde o fechamento do mês anterior na primeira semana).
 */
function elapsedOf(source: AnalysisSource): number {
  if (source.month?.status !== 'open') return 1;
  const week = monthWeek(source.month);
  const since = week > 1 ? source.month.weekChangedAt : source.prevClosedAt;
  const within = since ? clamp((source.now - since) / (7 * DAY_MS), 0, 1) : 0.5;
  return clamp((week - 1 + within) / MONTH_WEEKS, 0.05, 1);
}

/**
 * Projeção dos variáveis até o fim do mês. No começo do mês o ritmo de poucos
 * dias engana (uma compra grande no dia 1 viraria um mês inteiro de compras
 * grandes), então até a metade do mês o ritmo se mistura com uma referência:
 * a média dos meses anteriores ou, sem histórico, o ideal planejado.
 */
function projectVariable(variable: number, elapsed: number, reference: number | null): number {
  if (elapsed >= 1) return variable;
  const pace = variable / elapsed;
  const ref = reference && reference > 0 ? reference : pace;
  const weight = Math.min(1, elapsed / 0.5);
  const monthlyRate = weight * pace + (1 - weight) * ref;
  return Math.round(Math.max(variable, variable + (1 - elapsed) * monthlyRate));
}

function weeklySums(expenses: VariableExpense[]): number[] {
  const weeks = Array<number>(MONTH_WEEKS).fill(0);
  for (const e of expenses) weeks[clamp(e.week, 1, MONTH_WEEKS) - 1] += e.amount;
  return weeks;
}

/** Agrupa os lançamentos pelo estabelecimento, com o nome mais usado. */
function byMerchant(expenses: VariableExpense[]) {
  type Group = { names: Map<string, number>; count: number; sum: number; amounts: number[] };
  const groups = new Map<string, Group>();
  for (const e of expenses) {
    const key = merchantKey(e.description) || e.description.trim().toLowerCase();
    if (!key) continue;
    const g: Group = groups.get(key) ?? { names: new Map(), count: 0, sum: 0, amounts: [] };
    const name = tidyTitle(e.description.trim());
    g.names.set(name, (g.names.get(name) ?? 0) + 1);
    g.count++;
    g.sum += e.amount;
    g.amounts.push(e.amount);
    groups.set(key, g);
  }
  return [...groups.entries()].map(([key, g]) => ({
    key,
    name: [...g.names.entries()].sort((a, b) => b[1] - a[1])[0][0],
    count: g.count,
    sum: g.sum,
    amounts: g.amounts,
  }));
}

export function computeInsights(source: AnalysisSource): MonthInsights {
  const { month, fixedEntries, categoryEntries, originEntries, expenses, history } = source;
  const totals = month?.totals ?? computeTotals(fixedEntries, categoryEntries, expenses, originEntries);
  const open = month?.status === 'open';
  const income = monthIncome(month);
  const ignoredOrigins = new Set(originEntries.filter((o) => o.status === IGNORED_STATUS).map((o) => o.id));
  // Os lançamentos que contam: os de origem ignorada estão fora do gasto do
  // mês e ficam fora das métricas também.
  const counted = expenses.filter((e) => !(e.originId && ignoredOrigins.has(e.originId)));

  const fixed = totals.fixedActual;
  const variable = totals.varActual;
  const spent = fixed + variable;
  const investmentOrigins = new Set(source.investmentOrigins ?? []);
  const keeps = (f: FixedEntry) => Boolean(f.planId) || isInvestment(f, investmentOrigins);
  const saved = fixedEntries
    .filter((f) => keeps(f) && f.status !== IGNORED_STATUS)
    .reduce((s, f) => s + fixedEntryAmount(f), 0);

  const avg =
    history.length > 0
      ? {
          spent: Math.round(history.reduce((s, h) => s + h.fixed + h.variable, 0) / history.length),
          fixed: Math.round(history.reduce((s, h) => s + h.fixed, 0) / history.length),
          variable: Math.round(history.reduce((s, h) => s + h.variable, 0) / history.length),
          months: history.length,
        }
      : null;

  // Compra importada cai na semana da data dela, que pode estar à frente da
  // semana que o usuário virou no app. O mês já foi pelo menos até o meio da
  // última semana com gasto, senão a projeção esticaria um mês quase inteiro
  // de compras como se fosse o começo dele.
  const lastWeek = counted.reduce((w, e) => Math.max(w, clamp(e.week, 1, MONTH_WEEKS)), 0);
  const elapsed =
    open && lastWeek > monthWeek(month)
      ? Math.max(elapsedOf(source), (lastWeek - 0.5) / MONTH_WEEKS)
      : elapsedOf(source);
  const projectedVariable = open
    ? projectVariable(variable, elapsed, avg?.variable ?? (totals.varIdeal || null))
    : variable;
  const projectedSpent = fixed + projectedVariable;
  const projected = { variable: projectedVariable, spent: projectedSpent, balance: income - projectedSpent };

  const installmentLines = fixedEntries.filter(
    (f) => !keeps(f) && (f.installmentTotal ?? 0) > 0 && f.status !== IGNORED_STATUS,
  );
  const installmentsTotal = installmentLines.reduce((s, f) => s + f.amount, 0);

  const categories: CategoryInsight[] = Object.entries(totals.byCategory)
    .map(([id, c]) => {
      const past = history
        .map((h) => h.byCategory[id] ?? Object.values(h.byCategory).find((x) => x.name.toLowerCase() === c.name.toLowerCase()))
        .filter((x): x is CategoryTotal => Boolean(x));
      return {
        id,
        name: c.name,
        actual: c.actual,
        ideal: c.ideal,
        share: variable > 0 && !c.ignored ? c.actual / variable : 0,
        avg: past.length > 0 ? Math.round(past.reduce((s, x) => s + x.actual, 0) / past.length) : null,
        ignored: Boolean(c.ignored),
      };
    })
    .sort((a, b) => b.actual - a.actual);

  const fixedItems: FixedInsight[] = fixedEntries
    .map((f) => ({
      name: f.name,
      amount: fixedEntryAmount(f),
      status: f.status,
      plan: Boolean(f.planId),
      investment: !f.planId && isInvestment(f, investmentOrigins),
      installment:
        (f.installmentTotal ?? 0) > 0 ? `${f.installmentCurrent ?? 1} de ${f.installmentTotal}` : null,
      ignored: f.status === IGNORED_STATUS,
    }))
    .sort((a, b) => b.amount - a.amount);

  const origins = Object.values(totals.byOrigin ?? {})
    .filter((o) => !o.ignored)
    .map((o) => ({ name: o.name, actual: o.actual, ideal: o.ideal }))
    .sort((a, b) => b.actual - a.actual);

  const weekdays = { sum: Array<number>(7).fill(0), count: Array<number>(7).fill(0) };
  for (const e of counted) {
    const d = new Date(e.createdAt).getDay();
    weekdays.sum[d] += e.amount;
    weekdays.count[d]++;
  }

  const ranges: RangeInsight[] = RANGES.map((r) => ({ label: r.label, count: 0, sum: 0 }));
  for (const e of counted) {
    const i = RANGES.findIndex((r) => r.max === null || e.amount <= r.max);
    ranges[i].count++;
    ranges[i].sum += e.amount;
  }
  const smallList = counted.filter((e) => e.amount <= SMALL_EXPENSE_MAX);
  const smallSum = smallList.reduce((s, e) => s + e.amount, 0);

  const merchants = byMerchant(counted).sort((a, b) => b.sum - a.sum);
  const prevMerchants = new Map(byMerchant(source.prevExpenses).map((m) => [m.key, m]));
  const recurring = merchants
    .flatMap((m) => {
      const prev = prevMerchants.get(m.key);
      if (!prev) return [];
      // Mesmo estabelecimento e um valor que bate com algum do mês anterior
      // (dentro de 10%): assinatura, mensalidade ou hábito fixo.
      for (const amount of m.amounts) {
        const match = prev.amounts.find((p) => Math.abs(p - amount) <= Math.max(100, p * RECURRING_TOLERANCE));
        if (match !== undefined) return [{ name: m.name, amount, prevAmount: match }];
      }
      return [];
    })
    .slice(0, 12);

  const biggest = [...counted]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map((e) => ({
      description: e.description,
      category: e.categoryName,
      amount: e.amount,
      date: dayKey(new Date(e.createdAt)),
    }));

  return {
    ym: source.ym,
    open,
    week: monthWeek(month),
    elapsed,
    income,
    extraIncome: month?.extraIncome ?? 0,
    spent,
    fixed,
    variable,
    varIdeal: totals.varIdeal,
    saved,
    consumption: spent - saved,
    balance: income - spent,
    projected,
    savingsRate: income > 0 ? (saved + Math.max(0, projected.balance)) / income : null,
    installments: {
      total: installmentsTotal,
      count: installmentLines.length,
      ending: installmentLines.filter((f) => (f.installmentCurrent ?? 1) >= (f.installmentTotal ?? 0)).length,
      share: income > 0 ? installmentsTotal / income : null,
    },
    categories,
    fixedItems,
    origins,
    weeks: {
      current: weeklySums(counted),
      previous: source.prevExpenses.length > 0 ? weeklySums(source.prevExpenses) : null,
      idealWeekly: Math.round(totals.varIdeal / MONTH_WEEKS),
    },
    weekdays,
    ranges,
    small: { count: smallList.length, sum: smallSum, share: variable > 0 ? smallSum / variable : 0 },
    merchants: merchants.slice(0, 8).map(({ name, count, sum }) => ({ name, count, sum })),
    recurring,
    biggest,
    history: history.map((h) => ({ ym: h.ym, income: h.income, fixed: h.fixed, variable: h.variable })),
    avg,
    expenseCount: counted.length,
  };
}

/**
 * Assinatura dos dados do mês: muda quando um lançamento, um gasto fixo, uma
 * categoria, uma origem ou a renda mudam, e não muda com o relógio. É o que
 * diz à tela que a análise gravada ficou para trás.
 */
export function dataSignature(source: Pick<AnalysisSource, 'month' | 'fixedEntries' | 'categoryEntries' | 'originEntries' | 'expenses'>): string {
  const parts = [
    `i:${source.month?.income ?? 0}|x:${source.month?.extraIncome ?? 0}|s:${source.month?.status ?? ''}`,
    ...source.fixedEntries.map((f) => `f:${f.id}|${f.amount}|${f.status}|${f.paidAmount ?? ''}`).sort(),
    ...source.categoryEntries.map((c) => `c:${c.id}|${c.idealAmount}|${c.status}`).sort(),
    ...source.originEntries.map((o) => `o:${o.id}|${o.idealAmount ?? 0}|${o.status}`).sort(),
    ...source.expenses.map((e) => `e:${e.id}|${e.amount}|${e.categoryId}|${e.originId ?? ''}`).sort(),
  ];
  return parts.join('\n');
}

// ---------------------------------------------------------------------------
// Regra 50/30/20
// ---------------------------------------------------------------------------

/** Como a IA classificou cada categoria e gasto fixo (pelos nomes). */
export interface BudgetClassification {
  needs: string[];
  wants: string[];
  savings: string[];
}

/**
 * Divisão do mês na regra 50/30/20 (Elizabeth Warren e Amelia Warren Tyagi,
 * "All Your Worth", 2005): necessidades, desejos e poupança, cada uma como
 * fração da renda. A IA só diz a que grupo cada nome pertence; os valores
 * são as contas do app. O gasto fixo de planejamento e o de investimento são
 * poupança por definição, e a sobra projetada do mês também entra em
 * poupança, porque é o dinheiro que não foi gasto.
 *
 * Sem renda, a base vira o gasto do mês, e a divisão mostra só a proporção
 * entre os grupos.
 */
export interface BudgetSplit {
  base: number;
  baseIsIncome: boolean;
  needs: number;
  wants: number;
  savings: number;
  /** O que a IA não classificou (fica fora dos três grupos). */
  unclassified: number;
}

export function budgetSplit(insights: MonthInsights, cls: BudgetClassification): BudgetSplit {
  const norm = (s: string) => s.trim().toLowerCase();
  const needs = new Set(cls.needs.map(norm));
  const wants = new Set(cls.wants.map(norm));
  const savingsNames = new Set(cls.savings.map(norm));
  const split = { needs: 0, wants: 0, savings: 0, unclassified: 0 };
  const put = (name: string, amount: number) => {
    const key = norm(name);
    if (savingsNames.has(key)) split.savings += amount;
    else if (needs.has(key)) split.needs += amount;
    else if (wants.has(key)) split.wants += amount;
    else split.unclassified += amount;
  };
  for (const f of insights.fixedItems) {
    if (f.ignored) continue;
    if (f.plan || f.investment) split.savings += f.amount;
    else put(f.name, f.amount);
  }
  // Os variáveis entram pela projeção: a mesma proporção do realizado,
  // esticada até o fim do mês, para o mês em aberto não parecer folgado só
  // porque ainda está no começo.
  const stretch = insights.variable > 0 ? insights.projected.variable / insights.variable : 1;
  for (const c of insights.categories) {
    if (c.ignored || c.actual <= 0) continue;
    put(c.name, Math.round(c.actual * stretch));
  }
  const baseIsIncome = insights.income > 0;
  if (baseIsIncome) split.savings += Math.max(0, insights.projected.balance);
  return {
    base: baseIsIncome ? insights.income : split.needs + split.wants + split.savings + split.unclassified,
    baseIsIncome,
    ...split,
  };
}
