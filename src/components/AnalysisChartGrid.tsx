import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnalysisChart } from './AnalysisChart';
import { buildSpec } from './analysisSpecs';
import type { ChartData } from './analysisSpecs';
import type { AiAnalysis, ChartKind } from '../services/aiAnalysis';

// Mesmo corte do `styles.css`: abaixo dele os gráficos ficam um embaixo do outro.
const WIDE_QUERY = '(min-width: 960px)';
// O `gap` entre os cards de uma coluna (1rem), para somar as alturas.
const GAP_PX = 16;

function useWide(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const onChange = () => setWide(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return wide;
}

/**
 * Distribui os cards entre duas colunas: cada um vai para a coluna mais curta
 * até ali, na ordem em que a IA escolheu. Os dois primeiros ficam lado a lado
 * no topo, e nenhum card deixa vão embaixo de si, como deixava a grade de
 * linhas, em que o card curto esperava o vizinho alto terminar.
 */
function assign(kinds: ChartKind[], heights: Map<ChartKind, number>): [ChartKind[], ChartKind[]] {
  const cols: [ChartKind[], ChartKind[]] = [[], []];
  const total = [0, 0];
  for (const kind of kinds) {
    const h = heights.get(kind) ?? 0;
    const target = total[0] <= total[1] ? 0 : 1;
    cols[target].push(kind);
    total[target] += h + GAP_PX;
  }
  return cols;
}

/**
 * Os gráficos da análise. No celular, um embaixo do outro; no desktop, em
 * duas colunas independentes (alvenaria), montadas pela altura de cada card.
 *
 * A distribuição só é refeita quando a lista de gráficos muda, quando a
 * largura da área muda (a altura dos cards muda com ela) e quando as fontes
 * terminam de carregar. Abrir a tabela de um gráfico não refaz: o card
 * cresce na própria coluna, em vez de pular para a outra no meio da leitura.
 */
export function AnalysisChartGrid(props: { charts: AiAnalysis['charts']; data: ChartData }) {
  const wide = useWide();
  // Gráfico sem dados não desenha nada (`buildSpec` nulo) e fica de fora,
  // senão sobraria o espaço entre cards de uma célula vazia.
  const charts = props.charts.filter((c) => buildSpec(c.kind, props.data) !== null);
  const kinds = charts.map((c) => c.kind);
  const signature = kinds.join('|');
  const [cols, setCols] = useState<[ChartKind[], ChartKind[]] | null>(null);
  const cells = useRef(new Map<ChartKind, HTMLDivElement>());
  const box = useRef<HTMLDivElement>(null);

  // Colunas que valem para a lista atual; antes da primeira medida, alternado.
  const current =
    cols && [...cols[0], ...cols[1]].sort().join('|') === [...kinds].sort().join('|')
      ? cols
      : ([kinds.filter((_, i) => i % 2 === 0), kinds.filter((_, i) => i % 2 === 1)] as [ChartKind[], ChartKind[]]);

  useLayoutEffect(() => {
    if (!wide) return;
    const measure = () => {
      const heights = new Map<ChartKind, number>();
      for (const kind of signature.split('|')) heights.set(kind as ChartKind, cells.current.get(kind as ChartKind)?.offsetHeight ?? 0);
      const next = assign(signature.split('|') as ChartKind[], heights);
      setCols((prev) =>
        prev && prev[0].join('|') === next[0].join('|') && prev[1].join('|') === next[1].join('|') ? prev : next,
      );
    };
    measure();
    let lastWidth = box.current?.offsetWidth ?? 0;
    const ro = new ResizeObserver(() => {
      const width = box.current?.offsetWidth ?? 0;
      if (width === lastWidth) return;
      lastWidth = width;
      measure();
    });
    if (box.current) ro.observe(box.current);
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) measure();
    });
    return () => {
      alive = false;
      ro.disconnect();
    };
  }, [wide, signature, props.data]);

  const byKind = new Map(charts.map((c) => [c.kind, c]));
  const cell = (kind: ChartKind) => {
    const c = byKind.get(kind);
    if (!c) return null;
    return (
      <div
        key={kind}
        className="analysis-cell"
        ref={(el) => {
          if (el) cells.current.set(kind, el);
        }}
      >
        <AnalysisChart kind={c.kind} title={c.title} caption={c.caption} data={props.data} />
      </div>
    );
  };

  if (!wide) {
    return <div className="analysis-charts">{kinds.map(cell)}</div>;
  }
  return (
    <div className="analysis-charts two" ref={box}>
      <div className="analysis-col">{current[0].map(cell)}</div>
      <div className="analysis-col">{current[1].map(cell)}</div>
    </div>
  );
}
