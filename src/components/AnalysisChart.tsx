import { useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { formatBRL, formatBRLCompact } from '../utils/money';
import { monthLabel, monthShortLabel } from '../utils/dates';
import { axisTicks, coord } from '../utils/chart';
import { SMALL_EXPENSE_MAX } from '../services/insights';
import type { BudgetSplit, MonthInsights } from '../services/insights';
import type { AiAnalysis, ChartKind } from '../services/aiAnalysis';

/**
 * Gráficos da Análise de IA. A IA escolhe quais entram e escreve o título e o
 * comentário; os números vêm todos do retrato do mês calculado pelo app.
 *
 * Quatro formas cobrem o catálogo, escolhidas pela tarefa de cada gráfico:
 * - barras horizontais (lista com nome, valor e barra), para comparar
 *   grandezas: categorias, origens, estabelecimentos, faixas e metas;
 * - barras divergentes, para acima ou abaixo da média;
 * - barra segmentada alta, para uma renda dividida em partes;
 * - colunas agrupadas e linhas, para semanas e meses.
 *
 * Cor pela função: ouro é a série do mês, grafite é o contexto (mês anterior,
 * renda, ideal), terracota é excesso, e só a barra segmentada usa as três
 * cores categóricas (validadas para o fundo escuro). Todo valor desenhado
 * também está escrito, no rótulo ou na tabela de cada gráfico.
 */

type Tone = 'base' | 'context' | 'over' | 'cat1' | 'cat2' | 'cat3';

interface Table {
  head: string[];
  rows: string[][];
}

interface BarRow {
  key: string;
  label: string;
  value: number;
  display: string;
  sub?: string;
  /** Marca de referência (ideal, meta) na mesma escala do valor. */
  ref?: number | null;
  tone: Tone;
}

interface Series {
  name: string;
  tone: Tone;
  values: (number | null)[];
  dashed?: boolean;
}

type Spec =
  | { form: 'bars'; rows: BarRow[]; refName?: string; note?: string; table: Table }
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

function pct(v: number): string {
  return `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;
}

function signedBRL(v: number): string {
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}${formatBRL(Math.abs(v))}`;
}

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const WEEK_LABELS = ['Sem 1', 'Sem 2', 'Sem 3', 'Sem 4'];

/** Monta o desenho de um gráfico do catálogo; null quando faltam dados. */
function buildSpec(kind: ChartKind, data: ChartData): Spec | null {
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
      const rows = m.categories
        .filter((c) => !c.ignored && (c.actual > 0 || c.ideal > 0))
        .slice(0, 10)
        .map((c) => ({
          key: c.id,
          label: c.name,
          value: c.actual,
          display: formatBRL(c.actual),
          sub: c.ideal > 0 ? `ideal ${formatBRL(c.ideal)} · ${pct(c.actual / c.ideal)}` : 'sem ideal',
          ref: c.ideal > 0 ? c.ideal : null,
          tone: (c.ideal > 0 && c.actual > c.ideal ? 'over' : 'base') as Tone,
        }));
      if (rows.length === 0) return null;
      return {
        form: 'bars',
        rows,
        refName: 'ideal da categoria',
        table: {
          head: ['Categoria', 'Gasto', 'Ideal', '% do ideal'],
          rows: rows.map((r) => {
            const c = m.categories.find((x) => x.id === r.key)!;
            return [c.name, formatBRL(c.actual), c.ideal > 0 ? formatBRL(c.ideal) : 'sem ideal', c.ideal > 0 ? pct(c.actual / c.ideal) : ''];
          }),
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

// ---------------------------------------------------------------------------
// Formas
// ---------------------------------------------------------------------------

function BarsChart(props: { rows: BarRow[]; refName?: string }) {
  const max = Math.max(...props.rows.map((r) => Math.max(r.value, r.ref ?? 0)), 1);
  return (
    <>
      <ul className="ac-bars">
        {props.rows.map((r) => (
          <li key={r.key}>
            <div className="ac-bar-head">
              <span className="ac-bar-label">{r.label}</span>
              <strong className="ac-bar-value">{r.display}</strong>
            </div>
            <div className="ac-bar-track" aria-hidden>
              <span className={`ac-bar-fill t-${r.tone}`} style={{ width: `${(Math.max(0, r.value) / max) * 100}%` }} />
              {r.ref ? <span className="ac-bar-ref" style={{ left: `${(r.ref / max) * 100}%` }} /> : null}
            </div>
            {r.sub && <span className="ac-bar-sub">{r.sub}</span>}
          </li>
        ))}
      </ul>
      {props.refName && (
        <div className="ac-legend" aria-hidden>
          <span className="legend-item">
            <span className="legend-ref" /> {props.refName}
          </span>
        </div>
      )}
    </>
  );
}

function DivergingChart(props: { rows: BarRow[] }) {
  const max = Math.max(...props.rows.map((r) => Math.abs(r.value)), 1);
  return (
    <>
      <ul className="ac-bars diverging">
        {props.rows.map((r) => {
          const w = (Math.abs(r.value) / max) * 50;
          return (
            <li key={r.key}>
              <div className="ac-bar-head">
                <span className="ac-bar-label">{r.label}</span>
                <strong className="ac-bar-value">{r.display}</strong>
              </div>
              <div className="ac-bar-track center" aria-hidden>
                <span
                  className={`ac-bar-fill t-${r.tone}${r.value < 0 ? ' neg' : ''}`}
                  style={r.value < 0 ? { right: '50%', width: `${w}%` } : { left: '50%', width: `${w}%` }}
                />
              </div>
              {r.sub && <span className="ac-bar-sub">{r.sub}</span>}
            </li>
          );
        })}
      </ul>
      <div className="ac-legend" aria-hidden>
        <span className="legend-item">
          <span className="legend-swatch t-base" /> abaixo da média
        </span>
        <span className="legend-item">
          <span className="legend-swatch t-over" /> acima da média
        </span>
      </div>
    </>
  );
}

function SegmentsChart(props: Extract<Spec, { form: 'segments' }>) {
  const used = props.parts.reduce((s, p) => s + p.value, 0);
  const scale = Math.max(props.base, used, 1);
  const rest = Math.max(0, props.base - used);
  return (
    <>
      <div
        className="ac-segments"
        role="img"
        aria-label={props.parts.map((p) => `${p.label}: ${formatBRL(p.value)}`).join('; ') + (rest > 0 ? `; ${props.restName}: ${formatBRL(rest)}` : '')}
      >
        {props.parts.map((p) => {
          const share = p.value / scale;
          return (
            <span key={p.key} className={`ac-segment t-${p.tone}`} style={{ width: `${share * 100}%` }}>
              {/* O rótulo só entra quando cabe com folga: cortado, ele
                  confundiria mais do que ajuda. O valor fica na legenda. */}
              {share >= 0.13 && <span className="ac-segment-label">{pct(p.value / props.base)}</span>}
            </span>
          );
        })}
        {rest > 0 && <span className="ac-segment rest" style={{ width: `${(rest / scale) * 100}%` }} />}
      </div>
      <ul className="ac-legend list">
        {props.parts.map((p) => (
          <li key={p.key} className="legend-item">
            <span className={`legend-swatch t-${p.tone}`} aria-hidden />
            {p.label} <strong>{formatBRL(p.value)}</strong>
          </li>
        ))}
        {rest > 0 && (
          <li className="legend-item">
            <span className="legend-swatch rest" aria-hidden />
            {props.restName} <strong>{formatBRL(rest)}</strong>
          </li>
        )}
      </ul>
    </>
  );
}

/** Leitura do ponto tocado: substitui a dica flutuante, que em 360px seria cortada. */
function useActive(n: number) {
  const [active, setActive] = useState<number | null>(null);
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const f = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
    setActive(Math.min(n - 1, Math.max(0, n === 1 ? 0 : Math.round(f * (n - 1)))));
  };
  const pickBand = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const f = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
    setActive(Math.min(n - 1, Math.max(0, Math.floor(f * n))));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const now = active ?? n - 1;
    const next =
      e.key === 'ArrowLeft' ? now - 1 : e.key === 'ArrowRight' ? now + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (next === null) return;
    e.preventDefault();
    setActive(Math.min(n - 1, Math.max(0, next)));
  };
  return {
    active,
    pick,
    pickBand,
    onKey,
    // No toque o navegador dispara pointerleave logo que o dedo sai da tela:
    // só o mouse limpa ao sair.
    onLeave: (e: PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse') setActive(null);
    },
    clear: () => setActive(null),
  };
}

function Readout(props: { title: string; series: Series[]; index: number }) {
  return (
    <div className="plan-chart-readout" aria-live="polite">
      <span className="plan-chart-month">{props.title}</span>
      <span className="plan-chart-values">
        {props.series.map((s) => {
          const v = s.values[props.index];
          if (v === null || v === undefined) return null;
          return (
            <span key={s.name} className="legend-item">
              <span className={`legend-line t-${s.tone}${s.dashed ? ' dashed' : ''}`} aria-hidden />
              <strong>{formatBRL(v)}</strong> {s.name.toLowerCase()}
            </span>
          );
        })}
      </span>
    </div>
  );
}

const W = 1000;
const H = 100;

function ColumnsChart(props: Extract<Spec, { form: 'columns' }>) {
  const n = props.labels.length;
  const { active, pickBand, onKey, onLeave, clear } = useActive(n);
  const max = Math.max(...props.series.flatMap((s) => s.values.map((v) => v ?? 0)), props.ref?.value ?? 0, 1);
  const { top, ticks } = axisTicks(max);
  const at = active ?? props.initial.index;
  return (
    <div className="plan-chart">
      <Readout title={active === null ? props.initial.title : props.labels[at]} series={props.series} index={at} />
      <div className="plan-chart-body">
        <div className="plan-chart-y" aria-hidden>
          {ticks.map((v) => (
            <span key={v} style={{ top: `${100 - (v / top) * 100}%` }}>
              {formatBRLCompact(v)}
            </span>
          ))}
        </div>
        <div
          className="plan-chart-plot ac-columns"
          role="img"
          tabIndex={0}
          aria-label={`${props.series.map((s) => `${s.name}: ${s.values.map((v, i) => `${props.labels[i]} ${formatBRL(v ?? 0)}`).join(', ')}`).join('. ')}. Use as setas para percorrer.`}
          onPointerDown={pickBand}
          onPointerMove={pickBand}
          onPointerLeave={onLeave}
          onKeyDown={onKey}
          onBlur={clear}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            {ticks.map((v) => (
              <line key={v} className="plan-chart-grid" x1={0} x2={W} y1={H - (v / top) * H} y2={H - (v / top) * H} />
            ))}
          </svg>
          <div className="ac-col-groups" aria-hidden>
            {props.labels.map((l, i) => (
              <div key={l} className={`ac-col-group${active === i ? ' active' : ''}`}>
                {props.series.map((s) => (
                  <span
                    key={s.name}
                    className={`ac-col t-${s.tone}`}
                    style={{ height: `${((s.values[i] ?? 0) / top) * 100}%` }}
                  />
                ))}
              </div>
            ))}
          </div>
          {props.ref && (
            <>
              <span className="ac-ref-line" style={{ bottom: `${(props.ref.value / top) * 100}%` }} aria-hidden />
            </>
          )}
        </div>
      </div>
      <div className="ac-col-x" aria-hidden>
        {props.labels.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
      <div className="ac-legend" aria-hidden>
        {props.series.map((s) => (
          <span key={s.name} className="legend-item">
            <span className={`legend-swatch t-${s.tone}`} /> {s.name}
          </span>
        ))}
        {props.ref && (
          <span className="legend-item">
            <span className="legend-ref" /> {props.ref.name} {formatBRL(props.ref.value)}
          </span>
        )}
      </div>
    </div>
  );
}

function LinesChart(props: Extract<Spec, { form: 'lines' }>) {
  const n = props.labels.length;
  const { active, pick, onKey, onLeave, clear } = useActive(n);
  const max = Math.max(...props.series.flatMap((s) => s.values.map((v) => v ?? 0)), 1);
  const { top, ticks } = axisTicks(max);
  const x = (i: number) => (n === 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - (v / top) * H;
  const path = (values: (number | null)[]) => {
    let d = '';
    let pen = false;
    values.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${coord(x(i))},${coord(y(v))} `;
      pen = true;
    });
    return d.trim();
  };
  const at = active ?? n - 1;
  // Rótulos do eixo: todos até cinco; acima disso, quatro espalhados, que é o
  // que cabe em 360px sem atropelar.
  const xTicks =
    n <= 5 ? props.labels.map((_, i) => i) : [...new Set([0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1])];
  return (
    <div className="plan-chart">
      <Readout title={(props.marks ?? props.labels)[at]} series={props.series} index={at} />
      <div className="plan-chart-body">
        <div className="plan-chart-y" aria-hidden>
          {ticks.map((v) => (
            <span key={v} style={{ top: `${(y(v) / H) * 100}%` }}>
              {formatBRLCompact(v)}
            </span>
          ))}
        </div>
        <div
          className="plan-chart-plot"
          role="img"
          tabIndex={0}
          aria-label={`${props.series
            .map((s) => `${s.name}: ${s.values.map((v, i) => (v === null ? '' : `${props.labels[i]} ${formatBRL(v)}`)).filter(Boolean).join(', ')}`)
            .join('. ')}. Use as setas para percorrer.`}
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerLeave={onLeave}
          onKeyDown={onKey}
          onBlur={clear}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            {ticks.map((v) => (
              <line key={v} className="plan-chart-grid" x1={0} x2={W} y1={y(v)} y2={y(v)} />
            ))}
            {props.series.map((s) => (
              <path key={s.name} className={`plan-chart-line t-${s.tone}${s.dashed ? ' dashed' : ''}`} d={path(s.values)} />
            ))}
            {active !== null && <line className="plan-chart-cross" x1={x(at)} x2={x(at)} y1={0} y2={H} />}
          </svg>
          {props.series.map((s) => {
            const v = s.values[at];
            if (v === null || v === undefined) return null;
            return (
              <span
                key={s.name}
                className={`plan-chart-dot t-${s.tone}`}
                style={{ left: `${(x(at) / W) * 100}%`, top: `${(y(v) / H) * 100}%` }}
                aria-hidden
              />
            );
          })}
        </div>
      </div>
      <div className="plan-chart-x" aria-hidden>
        {xTicks.map((i, k) => (
          <span
            key={i}
            className={k === 0 ? 'first' : k === xTicks.length - 1 ? 'last' : ''}
            style={{ left: `${(x(i) / W) * 100}%` }}
          >
            {props.labels[i]}
          </span>
        ))}
      </div>
      <div className="ac-legend" aria-hidden>
        {props.series.map((s) => (
          <span key={s.name} className="legend-item">
            <span className={`legend-line t-${s.tone}${s.dashed ? ' dashed' : ''}`} /> {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

function DataTable(props: { table: Table }) {
  return (
    <div className="ac-table-wrap">
      <table className="ac-table">
        <thead>
          <tr>
            {props.table.head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.table.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Um gráfico da análise, com o título e o comentário da IA, o desenho e a
 * tabela com os mesmos números (o equivalente acessível do desenho).
 */
export function AnalysisChart(props: { kind: ChartKind; title: string; caption: string; data: ChartData }) {
  const [showTable, setShowTable] = useState(false);
  const spec = buildSpec(props.kind, props.data);
  if (!spec) return null;
  const note = 'note' in spec ? spec.note : undefined;
  return (
    <section className="card analysis-chart">
      <div className="analysis-chart-head">
        <h3>{props.title}</h3>
        <button type="button" className="mini-btn" aria-pressed={showTable} onClick={() => setShowTable((v) => !v)}>
          {showTable ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>
      {props.caption && <p className="card-hint analysis-caption">{props.caption}</p>}
      {showTable ? (
        <DataTable table={spec.table} />
      ) : spec.form === 'bars' ? (
        <BarsChart rows={spec.rows} refName={spec.refName} />
      ) : spec.form === 'diverging' ? (
        <DivergingChart rows={spec.rows} />
      ) : spec.form === 'segments' ? (
        <SegmentsChart {...spec} />
      ) : spec.form === 'columns' ? (
        <ColumnsChart {...spec} />
      ) : (
        <LinesChart {...spec} />
      )}
      {note && <p className="muted small analysis-chart-note">{note}</p>}
    </section>
  );
}
