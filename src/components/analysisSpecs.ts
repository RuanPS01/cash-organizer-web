/**
 * Dados dos gráficos da Análise de IA: para cada gráfico do catálogo
 * (`CHART_KINDS`), a forma, as séries, os rótulos e a tabela equivalente, tudo
 * tirado do retrato do mês calculado pelo app. Conta pura, sem JSX: o desenho
 * fica em `AnalysisChart.tsx`, e um gráfico novo começa aqui.
 *
 * Cinco formas cobrem o catálogo, escolhidas pela tarefa de cada gráfico:
 * - barras horizontais (lista com nome, valor e barra), para comparar
 *   grandezas: origens, estabelecimentos, faixas e metas;
 * - rosca (pizza), para a parte de cada categoria no todo dos variáveis: as
 *   Estatísticas básicas já comparam as categorias em barras;
 * - barras divergentes, para acima ou abaixo da média;
 * - barra segmentada alta, para uma renda dividida em partes;
 * - colunas agrupadas e linhas, para semanas e meses.
 *
 * Cor pela função (`Tone`): ouro é a série do mês, grafite é o contexto (mês
 * anterior, renda, ideal), terracota é excesso, e só a barra segmentada e a
 * rosca usam as cores categóricas (validadas para o fundo escuro). Ver
 * docs/12-analise-de-ia.md.
 */
import { formatBRL } from '../utils/money';
import { monthLabel, monthShortLabel } from '../utils/dates';
import { SMALL_EXPENSE_MAX } from '../services/insights';
import type { BudgetSplit, MonthInsights } from '../services/insights';
import type { AiAnalysis, ChartKind } from '../services/aiAnalysis';

export type Tone = 'base' | 'context' | 'over' | 'cat1' | 'cat2' | 'cat3' | 'cat4' | 'other';

export interface Slice {
  key: string;
  label: string;
  value: number;
  tone: Tone;
}

export interface Table {
  head: string[];
  rows: string[][];
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  display: string;
  sub?: string;
  /** Marca de referência (ideal, meta) na mesma escala do valor. */
  ref?: number | null;
  tone: Tone;
}

export interface Series {
  name: string;
  tone: Tone;
  values: (number | null)[];
  dashed?: boolean;
}

export type Spec =
  | { form: 'bars'; rows: BarRow[]; refName?: string; note?: string; table: Table }
  | { form: 'pie'; slices: Slice[]; total: number; centerLabel: string; note?: string; table: Table }
  | { form: 'diverging'; rows: BarRow[]; note?: string; table: Table }
  | {
      form: 'segments';
      parts: { key: string; label: string; value: number; tone: Tone }[];
      base: number;
      restName: string;
      note?: string;
      table: Table;
    }
  | {
      form: 'columns';
      labels: string[];
      series: Series[];
      ref?: { value: number; name: string };
      /** Grupo que a leitura mostra antes de qualquer toque, com o título dele. */
      initial: { index: number; title: string };
      table: Table;
    }
  | { form: 'lines'; labels: string[]; series: Series[]; marks?: string[]; note?: string; table: Table };

export interface ChartData {
  insights: MonthInsights;
  split: BudgetSplit | null;
  analysis: AiAnalysis;
}

export function pct(v: number): string {
  return `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;
}

function signedBRL(v: number): string {
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}${formatBRL(Math.abs(v))}`;
}

// Ordem fixa das fatias da rosca. Ouro, violeta e cobre são os mesmos da
// barra segmentada; o azul aço completa as quatro e "Outras" fica no cinza
// (`--chart-other`). O cobre e o ouro ficam longe um do outro no anel, porque
// lado a lado eles quase não se distinguem.
const PIE_TONES: Tone[] = ['cat1', 'cat2', 'cat3', 'cat4'];

/** "A, B e C". */
function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const WEEK_LABELS = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'];

/** Monta o desenho de um gráfico do catálogo; null quando faltam dados. */
export function buildSpec(kind: ChartKind, data: ChartData): Spec | null {
  const m = data.insights;
  // No mês em aberto os variáveis vão pela projeção do fechamento, para a
  // comparação com a renda, a média e as metas não parecer folgada só porque
  // o mês ainda está no começo.
  const stretch = m.open && m.variable > 0 ? m.projected.variable / m.variable : 1;

  switch (kind) {
    case 'composicao': {
      const fixedOnly = Math.max(0, m.fixed - m.saved);
      const variable = m.projected.variable;
      const base = m.income > 0 ? m.income : m.fixed + variable;
      if (base <= 0) return null;
      const parts = [
        { key: 'fixed', label: 'Gastos fixos', value: fixedOnly, tone: 'cat1' as Tone },
        { key: 'variable', label: m.open ? 'Variáveis (projeção)' : 'Variáveis', value: variable, tone: 'cat2' as Tone },
        { key: 'saved', label: 'Guardado', value: m.saved, tone: 'cat3' as Tone },
      ].filter((p) => p.value > 0);
      const used = parts.reduce((s, p) => s + p.value, 0);
      const over = m.income > 0 ? used - m.income : 0;
      return {
        form: 'segments',
        parts,
        base,
        restName: 'Sobra',
        note:
          over > 0
            ? `O gasto ${m.open ? 'projetado ' : ''}passa a renda em ${formatBRL(over)}.`
            : m.income > 0
              ? undefined
              : 'Sem renda informada: as partes são do gasto do mês.',
        table: {
          head: ['Parte', 'Valor', m.income > 0 ? '% da renda' : '% do gasto'],
          rows: [
            ...parts.map((p) => [p.label, formatBRL(p.value), pct(p.value / base)]),
            ...(m.income > 0 ? [['Sobra', formatBRL(m.income - used), pct((m.income - used) / base)]] : []),
          ],
        },
      };
    }

    case 'categorias': {
      // As quatro maiores têm fatia própria, nas quatro cores categóricas, e
      // o resto vira "Outras" em cinza: mais fatias que isso já não se
      // distinguem pela cor. A tabela traz todas, uma por linha.
      const list = m.categories.filter((c) => !c.ignored && c.actual > 0);
      const total = list.reduce((sum, c) => sum + c.actual, 0);
      if (total <= 0) return null;
      const keep = list.length <= PIE_TONES.length + 1 ? list.length : PIE_TONES.length;
      const rest = list.slice(keep);
      const slices: Slice[] = list.slice(0, keep).map((c, i) => ({
        key: c.id,
        label: c.name,
        value: c.actual,
        tone: PIE_TONES[i] ?? 'other',
      }));
      if (rest.length > 0) {
        slices.push({ key: 'outras', label: 'Outras', value: rest.reduce((sum, c) => sum + c.actual, 0), tone: 'other' });
      }
      const notes = [
        rest.length > 0 ? `Outras: ${joinNames(rest.map((c) => c.name))}.` : '',
        m.open ? 'Mês em aberto: a divisão é do que já foi gasto.' : '',
      ].filter(Boolean);
      return {
        form: 'pie',
        slices,
        total,
        centerLabel: 'variáveis',
        note: notes.join(' ') || undefined,
        table: {
          head: ['Categoria', 'Gasto', 'Fatia', 'Ideal'],
          rows: list.map((c) => [
            c.name,
            formatBRL(c.actual),
            pct(c.actual / total),
            c.ideal > 0 ? formatBRL(c.ideal) : 'sem ideal',
          ]),
        },
      };
    }

    case 'categorias_vs_media': {
      const rows = m.categories
        .filter((c) => c.avg !== null && !c.ignored)
        .map((c) => {
          const now = Math.round(c.actual * stretch);
          const diff = now - (c.avg ?? 0);
          return {
            key: c.id,
            label: c.name,
            value: diff,
            display: signedBRL(diff),
            sub: `${m.open ? 'projeção' : 'gasto'} ${formatBRL(now)} · média ${formatBRL(c.avg ?? 0)}`,
            tone: (diff > 0 ? 'over' : 'base') as Tone,
          };
        })
        .filter((r) => r.value !== 0)
        .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
        .slice(0, 10);
      if (rows.length === 0) return null;
      return {
        form: 'diverging',
        rows,
        note: m.open ? 'Mês em aberto: cada categoria vai pela projeção do fechamento.' : undefined,
        table: {
          head: ['Categoria', 'Diferença', 'Detalhe'],
          rows: rows.map((r) => [r.label, r.display, r.sub ?? '']),
        },
      };
    }

    case 'regra_50_30_20': {
      const s = data.split;
      if (!s || s.base <= 0) return null;
      const groups = [
        { key: 'needs', label: 'Necessidades', amount: s.needs, target: 0.5, overIsBad: true },
        { key: 'wants', label: 'Desejos', amount: s.wants, target: 0.3, overIsBad: true },
        { key: 'savings', label: 'Poupança', amount: s.savings, target: 0.2, overIsBad: false },
      ];
      const rows: BarRow[] = groups.map((g) => {
        const share = g.amount / s.base;
        const off = g.overIsBad ? share > g.target : share < g.target;
        return {
          key: g.key,
          label: g.label,
          value: share,
          display: pct(share),
          sub: `${formatBRL(g.amount)} · meta ${Math.round(g.target * 100)}%`,
          ref: g.target,
          tone: off ? 'over' : 'base',
        };
      });
      if (s.unclassified > 0) {
        rows.push({
          key: 'none',
          label: 'Sem classificação',
          value: s.unclassified / s.base,
          display: pct(s.unclassified / s.base),
          sub: formatBRL(s.unclassified),
          tone: 'context',
        });
      }
      return {
        form: 'bars',
        rows,
        refName: 'meta da regra',
        note: s.baseIsIncome
          ? m.open
            ? 'Fatias da renda, com os variáveis e a sobra pela projeção do fechamento.'
            : 'Fatias da renda do mês; a sobra conta como poupança.'
          : 'Sem renda informada: as fatias são do gasto do mês.',
        table: {
          head: ['Grupo', 'Valor', 'Fatia', 'Meta'],
          rows: rows.map((r) => {
            const g = groups.find((x) => x.key === r.key);
            const amount = g ? g.amount : s.unclassified;
            return [r.label, formatBRL(amount), r.display, g ? `${Math.round(g.target * 100)}%` : ''];
          }),
        },
      };
    }

    case 'projecao': {
      const cum = [0];
      m.weeks.current.forEach((v, i) => cum.push(cum[i] + v));
      const last = m.open ? m.week : 4;
      const actual = cum.map((v, i) => (i <= last ? v : null));
      const series: Series[] = [{ name: m.open ? 'Realizado' : 'Acumulado', tone: 'base', values: actual }];
      if (m.open && last < 4) {
        const from = cum[last];
        const to = Math.max(from, m.projected.variable);
        series.push({
          name: 'Projeção',
          tone: 'base',
          dashed: true,
          values: cum.map((_, i) => (i < last ? null : from + ((to - from) * (i - last)) / (4 - last))),
        });
      }
      if (m.varIdeal > 0) {
        series.push({
          name: 'Ritmo ideal',
          tone: 'context',
          dashed: true,
          values: cum.map((_, i) => Math.round((m.varIdeal * i) / 4)),
        });
      }
      const labels = ['Início', ...WEEK_LABELS];
      return {
        form: 'lines',
        labels,
        series,
        note: m.open ? `Semana ${m.week} em curso: o ponto dela é parcial.` : undefined,
        table: {
          head: ['Semana', ...series.map((s) => s.name)],
          rows: labels.map((l, i) => [l, ...series.map((s) => (s.values[i] === null ? '' : formatBRL(s.values[i] ?? 0)))]),
        },
      };
    }

    case 'semanas': {
      const series: Series[] = [{ name: 'Este mês', tone: 'base', values: m.weeks.current }];
      if (m.weeks.previous) series.push({ name: 'Mês anterior', tone: 'context', values: m.weeks.previous });
      return {
        form: 'columns',
        labels: WEEK_LABELS,
        series,
        ref: m.weeks.idealWeekly > 0 ? { value: m.weeks.idealWeekly, name: 'ideal semanal' } : undefined,
        initial: m.open
          ? { index: m.week - 1, title: `Semana ${m.week} (atual)` }
          : { index: 3, title: 'Semana 4' },
        table: {
          head: ['Semana', ...series.map((s) => s.name), ...(m.weeks.idealWeekly > 0 ? ['Ideal'] : [])],
          rows: WEEK_LABELS.map((l, i) => [
            l,
            ...series.map((s) => formatBRL(s.values[i] ?? 0)),
            ...(m.weeks.idealWeekly > 0 ? [formatBRL(m.weeks.idealWeekly)] : []),
          ]),
        },
      };
    }

    case 'historico': {
      if (m.history.length === 0) return null;
      const months = [...m.history.map((h) => h.ym), m.ym];
      const spent = [...m.history.map((h) => h.fixed + h.variable), m.projected.spent];
      const income = [...m.history.map((h) => h.income), m.income];
      const series: Series[] = [{ name: 'Gasto total', tone: 'base', values: spent }];
      if (income.some((v) => v > 0)) {
        series.push({ name: 'Renda', tone: 'context', values: income.map((v) => (v > 0 ? v : null)) });
      }
      return {
        form: 'lines',
        labels: months.map(monthShortLabel),
        marks: months.map((ym, i) => `${monthLabel(ym)}${i === months.length - 1 && m.open ? ' (projeção)' : ''}`),
        series,
        note: m.open ? 'O mês em aberto entra pela projeção do fechamento.' : undefined,
        table: {
          head: ['Mês', ...series.map((s) => s.name)],
          rows: months.map((ym, i) => [
            monthLabel(ym),
            ...series.map((s) => (s.values[i] === null ? '' : formatBRL(s.values[i] ?? 0))),
          ]),
        },
      };
    }

    case 'origens': {
      const rows = m.origins
        .filter((o) => o.actual > 0 || o.ideal > 0)
        .slice(0, 8)
        .map((o, i) => ({
          key: `${i}`,
          label: o.name,
          value: o.actual,
          display: formatBRL(o.actual),
          sub: o.ideal > 0 ? `ideal ${formatBRL(o.ideal)} · ${pct(o.actual / o.ideal)}` : undefined,
          ref: o.ideal > 0 ? o.ideal : null,
          tone: (o.ideal > 0 && o.actual > o.ideal ? 'over' : 'base') as Tone,
        }));
      if (rows.length === 0) return null;
      return {
        form: 'bars',
        rows,
        refName: rows.some((r) => r.ref) ? 'ideal da origem' : undefined,
        table: {
          head: ['Origem', 'Gasto', 'Ideal'],
          rows: m.origins.map((o) => [o.name, formatBRL(o.actual), o.ideal > 0 ? formatBRL(o.ideal) : '']),
        },
      };
    }

    case 'dias_semana': {
      const top = Math.max(...m.weekdays.sum);
      const rows = WEEKDAYS.map((d, i) => ({
        key: d,
        label: d,
        value: m.weekdays.sum[i],
        display: formatBRL(m.weekdays.sum[i]),
        sub: `${m.weekdays.count[i]} ${m.weekdays.count[i] === 1 ? 'lançamento' : 'lançamentos'}`,
        // Ênfase: o dia que mais pesa em ouro, os outros como contexto.
        tone: (m.weekdays.sum[i] === top && top > 0 ? 'base' : 'context') as Tone,
      }));
      return {
        form: 'bars',
        rows,
        table: { head: ['Dia', 'Gasto', 'Lançamentos'], rows: rows.map((r, i) => [r.label, r.display, `${m.weekdays.count[i]}`]) },
      };
    }

    case 'faixas_valor': {
      const rows = m.ranges.map((r, i) => ({
        key: r.label,
        label: r.label,
        value: r.sum,
        display: formatBRL(r.sum),
        sub: `${r.count} ${r.count === 1 ? 'compra' : 'compras'}`,
        // As duas primeiras faixas são os gastos formiga: ficam em ouro.
        tone: (i < 2 ? 'base' : 'context') as Tone,
      }));
      return {
        form: 'bars',
        rows,
        note: `Até ${formatBRL(SMALL_EXPENSE_MAX)}: ${m.small.count} compras somando ${formatBRL(m.small.sum)}, ${pct(m.small.share)} dos variáveis.`,
        table: { head: ['Faixa', 'Soma', 'Compras'], rows: m.ranges.map((r) => [r.label, formatBRL(r.sum), `${r.count}`]) },
      };
    }

    case 'estabelecimentos': {
      if (m.merchants.length === 0) return null;
      const rows = m.merchants.map((x, i) => ({
        key: `${i}`,
        label: x.name,
        value: x.sum,
        display: formatBRL(x.sum),
        sub: `${x.count} ${x.count === 1 ? 'vez' : 'vezes'}`,
        tone: 'base' as Tone,
      }));
      return {
        form: 'bars',
        rows,
        table: { head: ['Estabelecimento', 'Soma', 'Vezes'], rows: m.merchants.map((x) => [x.name, formatBRL(x.sum), `${x.count}`]) },
      };
    }

    case 'economia': {
      const recs = data.analysis.recommendations.filter((r) => (r.monthlySaving ?? 0) > 0);
      if (recs.length === 0) return null;
      const total = recs.reduce((s, r) => s + (r.monthlySaving ?? 0), 0);
      const rows = recs
        .map((r, i) => ({
          key: `${i}`,
          label: r.title,
          value: r.monthlySaving ?? 0,
          display: `${formatBRL(r.monthlySaving ?? 0)}/mês`,
          tone: 'base' as Tone,
        }))
        .sort((a, b) => b.value - a.value);
      return {
        form: 'bars',
        rows,
        note: `Somadas, ${formatBRL(total)} por mês, ou ${formatBRL(total * 12)} em 12 meses. Estimativas da IA.`,
        table: { head: ['Recomendação', 'Economia por mês'], rows: rows.map((r) => [r.label, r.display]) },
      };
    }
  }
}
