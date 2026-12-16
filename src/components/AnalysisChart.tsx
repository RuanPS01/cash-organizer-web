import { useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { formatBRL, formatBRLCompact } from '../utils/money';
import { axisTicks, coord } from '../utils/chart';
import type { ChartKind } from '../services/aiAnalysis';
import { buildSpec, pct } from './analysisSpecs';
import type { BarRow, ChartData, Series, Slice, Spec, Table } from './analysisSpecs';

/**
 * Desenho dos gráficos da Análise de IA. A IA escolhe quais entram e escreve o
 * título e o comentário; os dados de cada um vêm de `analysisSpecs.ts`, com os
 * números do retrato do mês calculado pelo app.
 *
 * Barras, segmentos e colunas são HTML (rótulo sempre legível, sem a escala
 * do SVG); a grade das colunas e as linhas são SVG esticado com os rótulos em
 * HTML por cima, como o `PlanChart`. A rosca é SVG quadrado, com o total no
 * miolo e a legenda em HTML. Todo valor desenhado também está
 * escrito, no rótulo, na leitura por toque ou na tabela de cada gráfico.
 */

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

// Rosca no viewBox 0 0 100 100: raio do meio do anel e espessura dele.
const PIE_R = 40;
const PIE_STROKE = 18;
const PIE_C = 2 * Math.PI * PIE_R;
// Folga entre as fatias, em unidades do viewBox (uns 2px no tamanho da tela).
const PIE_GAP = 1.4;

/** Valor do miolo da rosca: inteiro até R$ 10 mil, que ainda cabe; acima, compacto. */
function centerMoney(cents: number): string {
  return cents < 1_000_000 ? formatBRL(cents) : formatBRLCompact(cents);
}

function PieChart(props: { slices: Slice[]; total: number; centerLabel: string }) {
  const { slices, total } = props;
  // Fatia realçada: tocar uma fatia ou um item da legenda fixa o realce e
  // põe o valor dela no miolo; tocar de novo volta ao total. O mouse realça
  // de passagem, sem mexer no que foi fixado: se a passagem e o clique
  // usassem o mesmo estado, o clique desfaria o realce que a passagem acabou
  // de pôr.
  const [pinned, setPinned] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? pinned;
  const toggle = (i: number) => setPinned((a) => (a === i ? null : i));
  const hover = (i: number | null) => (e: PointerEvent) => {
    if (e.pointerType === 'mouse') setHovered(i);
  };
  const gap = slices.length > 1 ? PIE_GAP : 0;
  let start = 0;
  const arcs = slices.map((s) => {
    const len = (s.value / total) * PIE_C;
    const arc = { from: start, len };
    start += len;
    return arc;
  });
  const shown = active !== null ? slices[active] : null;
  return (
    <div className="ac-pie">
      <div
        className="ac-pie-ring"
        role="img"
        aria-label={slices.map((s) => `${s.label}: ${formatBRL(s.value)}, ${pct(s.value / total)}`).join('; ')}
      >
        <svg viewBox="0 0 100 100" aria-hidden>
          {slices.map((s, i) => {
            const len = Math.max(0, arcs[i].len - gap);
            if (len <= 0) return null;
            return (
              <circle
                key={s.key}
                className={`ac-pie-slice t-${s.tone}${active !== null && active !== i ? ' dim' : ''}`}
                cx={50}
                cy={50}
                r={PIE_R}
                strokeWidth={PIE_STROKE}
                strokeDasharray={`${len} ${PIE_C - len}`}
                strokeDashoffset={-(arcs[i].from + gap / 2)}
                transform="rotate(-90 50 50)"
                onClick={() => toggle(i)}
                onPointerEnter={hover(i)}
                onPointerLeave={hover(null)}
              />
            );
          })}
        </svg>
        <div className="ac-pie-center" aria-hidden>
          <strong>{centerMoney(shown ? shown.value : total)}</strong>
          <span>{shown ? pct(shown.value / total) : props.centerLabel}</span>
        </div>
      </div>
      <ul className="ac-pie-legend">
        {slices.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              className={`ac-pie-key${active === i ? ' active' : ''}`}
              aria-pressed={pinned === i}
              onClick={() => toggle(i)}
              onPointerEnter={hover(i)}
              onPointerLeave={hover(null)}
            >
              <span className={`legend-swatch t-${s.tone}`} aria-hidden />
              <span className="ac-pie-name">{s.label}</span>
              <strong>{formatBRL(s.value)}</strong>
              <span className="ac-pie-share">{pct(s.value / total)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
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
      ) : spec.form === 'pie' ? (
        <PieChart slices={spec.slices} total={spec.total} centerLabel={spec.centerLabel} />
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
