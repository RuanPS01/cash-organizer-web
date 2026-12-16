import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';
import { formatBRL } from '../utils/money';
import { dayLabel, monthLabel } from '../utils/dates';
import { sha256Hex } from '../utils/crypto';
import { writeErrorMessage } from '../utils/errors';
import { computeInsights, dataSignature } from '../services/insights';
import type { MonthInsights } from '../services/insights';
import { runAiAnalysis, saveAiAnalysis } from '../services/aiAnalysis';
import type { AnalysisTone, Priority, StoredAnalysis } from '../services/aiAnalysis';
import { aiChainUsable, providerMessage } from '../services/aiProviders';
import { useAiAnalysis, useAiConfig, useAnalysisContext } from '../hooks/useMonthData';
import type { MonthData } from '../hooks/useMonthData';
import { AnalysisChartGrid } from './AnalysisChartGrid';
import type { Origin } from '../types';

const TONE_LABEL: Record<AnalysisTone, string> = {
  positivo: 'No caminho',
  neutro: 'Estável',
  atencao: 'Atenção',
  alerta: 'Alerta',
};

const PRIORITY_LABEL: Record<Priority, string> = {
  alta: 'prioridade alta',
  media: 'prioridade média',
  baixa: 'prioridade baixa',
};

const CONFIDENCE_LABEL: Record<Priority, string> = {
  alta: 'confiança alta',
  media: 'confiança média',
  baixa: 'confiança baixa',
};

function pct(v: number): string {
  return `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;
}

/** Os quatro números do mês, no topo da análise. */
function KpiRow(props: { m: MonthInsights }) {
  const { m } = props;
  const vsAvg = m.avg && m.avg.spent > 0 ? m.projected.spent / m.avg.spent - 1 : null;
  return (
    <section className="card totals-card">
      <div className="totals-grid analysis-kpis">
        <div>
          <span className="muted">{m.open ? 'Gasto projetado' : 'Gasto do mês'}</span>
          <strong>{formatBRL(m.projected.spent)}</strong>
          <span className="kpi-sub">
            {m.open
              ? `${formatBRL(m.spent)} até agora`
              : vsAvg !== null
                ? `${vsAvg >= 0 ? '+' : ''}${pct(vsAvg)} da média`
                : 'sem histórico'}
          </span>
        </div>
        <div>
          <span className="muted">Taxa de poupança</span>
          <strong className={m.savingsRate === null ? '' : m.savingsRate >= 0.2 ? 'pos' : m.savingsRate < 0.1 ? 'neg' : ''}>
            {m.savingsRate === null ? 'sem renda' : pct(m.savingsRate)}
          </strong>
          <span className="kpi-sub">
            {m.saved > 0 ? `${formatBRL(m.saved)} guardado; ref. 20%` : 'referência: 20% da renda'}
          </span>
        </div>
        <div>
          <span className="muted">{m.open ? 'Sobra projetada' : 'Sobra do mês'}</span>
          <strong className={m.income <= 0 ? '' : m.projected.balance >= 0 ? 'pos' : 'neg'}>
            {m.income > 0 ? formatBRL(m.projected.balance) : 'sem renda'}
          </strong>
          <span className="kpi-sub">{m.income > 0
              ? `renda ${formatBRL(m.income)}${(m.extraIncome ?? 0) > 0 ? ' com extra' : ''}`
              : 'informe a renda em Gerenciar'}</span>
        </div>
        <div>
          <span className="muted">Parcelas no mês</span>
          <strong className={m.installments.share !== null && m.installments.share > 0.3 ? 'neg' : ''}>
            {formatBRL(m.installments.total)}
          </strong>
          <span className="kpi-sub">
            {m.installments.share !== null
              ? `${pct(m.installments.share)} da renda`
              : `${m.installments.count} ${m.installments.count === 1 ? 'compra' : 'compras'}`}
          </span>
        </div>
      </div>
    </section>
  );
}

function AnalysisBody(props: { stored: StoredAnalysis }) {
  const { analysis } = props.stored;
  // Estável entre renders: a grade dos gráficos remede os cards quando os
  // dados mudam, e um objeto novo a cada render a faria remedir à toa.
  const data = useMemo(
    () => ({ insights: props.stored.insights, split: props.stored.split, analysis: props.stored.analysis }),
    [props.stored],
  );
  const totalSaving = analysis.recommendations.reduce((s, r) => s + (r.monthlySaving ?? 0), 0);

  return (
    <>
      <section className={`card analysis-summary tone-${analysis.summary.tone}`}>
        <div className="analysis-summary-head">
          <h3>{analysis.summary.title}</h3>
          <span className={`badge tone tone-${analysis.summary.tone}`}>{TONE_LABEL[analysis.summary.tone]}</span>
        </div>
        <p className="analysis-text">{analysis.summary.text}</p>
      </section>

      {analysis.highlights.length > 0 && (
        <section className="card">
          <h3>Destaques do mês</h3>
          <ul className="analysis-list">
            {analysis.highlights.map((h, i) => (
              <li key={i} className={`tone-${h.tone}`}>
                <span className="analysis-marker" aria-hidden />
                <div>
                  <strong>{h.title}</strong>
                  <span className="visually-hidden"> ({TONE_LABEL[h.tone]})</span>
                  <p>{h.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {analysis.charts.length > 0 && <AnalysisChartGrid charts={analysis.charts} data={data} />}

      {analysis.recommendations.length > 0 && (
        <section className="card">
          <h3>Recomendações</h3>
          {totalSaving > 0 && (
            <p className="card-hint">
              Juntas, as recomendações liberam cerca de <strong>{formatBRL(totalSaving)}</strong> por mês
              ({formatBRL(totalSaving * 12)} em 12 meses), pelas estimativas da IA.
            </p>
          )}
          <ol className="analysis-list numbered">
            {analysis.recommendations.map((r, i) => (
              <li key={i}>
                <span className="analysis-number" aria-hidden>
                  {i + 1}
                </span>
                <div>
                  <strong>{r.title}</strong>
                  <p>{r.text}</p>
                  <span className="analysis-meta">
                    <span className={`badge priority-${r.priority}`}>{PRIORITY_LABEL[r.priority]}</span>
                    {r.monthlySaving !== null && (
                      <span className="analysis-saving">
                        economia estimada <strong>{formatBRL(r.monthlySaving)}</strong>/mês
                      </span>
                    )}
                    {r.basis && <span className="analysis-basis">Base: {r.basis}</span>}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {analysis.predictions.length > 0 && (
        <section className="card">
          <h3>Previsões</h3>
          <ul className="analysis-list">
            {analysis.predictions.map((p, i) => (
              <li key={i}>
                <span className="analysis-marker" aria-hidden />
                <div>
                  <strong>
                    {p.title}
                    {p.value !== null && <span className="analysis-value"> {formatBRL(p.value)}</span>}
                  </strong>
                  <p>{p.text}</p>
                  <span className="analysis-meta">
                    <span className="badge confidence">{CONFIDENCE_LABEL[p.confidence]}</span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {analysis.comparisons.length > 0 && (
        <section className="card">
          <h3>Comparações</h3>
          <ul className="analysis-list">
            {analysis.comparisons.map((c, i) => (
              <li key={i}>
                <span className="analysis-marker" aria-hidden />
                <div>
                  <strong>{c.title}</strong>
                  <p>{c.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="muted small analysis-foot">
        Os números e os gráficos são calculados pelo app com os seus lançamentos; o texto é escrito
        pela IA ({props.stored.model}) a partir deles. A análise se apoia em referências de finanças
        pessoais (regra 50/30/20 de Elizabeth Warren e Amelia Warren Tyagi, "pague-se primeiro" de
        George S. Clason, taxa de poupança de Morgan Housel, contabilidade mental de Richard Thaler,
        dor de pagar de Drazen Prelec e indicadores de endividamento do Banco Central) e não é
        recomendação de investimento.
      </p>
    </>
  );
}

/**
 * Subaba "Análise de IA" das Estatísticas. Mostra a análise gravada do mês
 * visto (texto da IA, retrato das métricas e gráficos escolhidos por ela) e
 * gera uma nova sob pedido. Antes da primeira análise, os quatro números do
 * mês já aparecem, calculados ao vivo.
 *
 * A análise não é refeita sozinha: cada chamada custa no provedor do usuário.
 * Quando os lançamentos mudam depois dela, a tela avisa e oferece atualizar.
 */
export function AiAnalysisView(props: {
  compartmentId: string;
  viewMonth: string;
  data: MonthData;
  /** Cadastro de origens: a de ícone de investimento marca o gasto fixo como guardado. */
  origins: Origin[];
  onOpenAiSettings: () => void;
}) {
  const { compartmentId, viewMonth, data, origins } = props;
  const ai = useAiConfig(compartmentId);
  const aiReady = aiChainUsable(ai.config.chain);
  const { loading, stored } = useAiAnalysis(compartmentId, viewMonth);
  const ctx = useAnalysisContext(compartmentId, viewMonth);
  const [hash, setHash] = useState<string | null>(null);
  const [runningYm, setRunningYm] = useState<string | null>(null);
  const [error, setError] = useState<{ ym: string; text: string } | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const investmentOrigins = useMemo(
    () => origins.filter((o) => o.icon === 'investment').map((o) => o.id),
    [origins],
  );

  const live = useMemo(() => {
    if (data.loading || !data.month || !ctx.context) return null;
    return computeInsights({
      ym: viewMonth,
      month: data.month,
      fixedEntries: data.fixedEntries,
      categoryEntries: data.categoryEntries,
      originEntries: data.originEntries,
      expenses: data.expenses,
      ...ctx.context,
      investmentOrigins,
      now: Date.now(),
    });
  }, [data, ctx.context, viewMonth, investmentOrigins]);

  useEffect(() => {
    let cancelled = false;
    setHash(null);
    if (data.loading) return;
    sha256Hex(dataSignature(data)).then((h) => {
      if (!cancelled) setHash(h);
    });
    return () => {
      cancelled = true;
    };
  }, [data]);

  const running = runningYm === viewMonth;
  const stale = Boolean(stored && hash && stored.dataHash !== hash);
  const monthError = error?.ym === viewMonth ? error.text : null;
  const empty = live !== null && live.spent === 0 && live.income === 0;

  const generate = async () => {
    if (!live || !hash || runningYm) return;
    const ym = viewMonth;
    setRunningYm(ym);
    setError(null);
    try {
      const result = await runAiAnalysis(ai.config.chain, {
        insights: live,
        expenses: data.expenses,
        instructions: ai.config.instructions.analysis,
      });
      await saveAiAnalysis(compartmentId, ym, {
        ...result,
        insights: live,
        dataHash: hash,
        createdAt: Date.now(),
      });
    } catch (err) {
      if (!mounted.current) return;
      const text =
        err instanceof Error && !('code' in err) ? providerMessage(err) : writeErrorMessage(err);
      setError({ ym, text });
    } finally {
      if (mounted.current) setRunningYm(null);
    }
  };

  if (data.loading || loading) return <p className="muted center">Carregando…</p>;
  if (!data.month) return <p className="muted center">Sem dados para este mês.</p>;

  const shown = stored?.insights ?? live;

  return (
    <div className="stats ai-analysis">
      <section className="card analysis-head">
        <h3 className="ai-title">
          <Sparkles size={16} aria-hidden /> Análise de {monthLabel(viewMonth)}
        </h3>
        {!stored && (
          <p className="card-hint">
            A IA lê os números do mês (renda, fixos, categorias, semanas, estabelecimentos e o
            histórico dos meses anteriores) e escreve um diagnóstico com destaques, recomendações,
            previsões e comparações, além de escolher os gráficos que melhor contam o mês.
          </p>
        )}
        {stored && (
          <p className="muted small">
            Gerada por {stored.model} em {dayLabel(stored.createdAt)}.
            {stale && ' Os lançamentos do mês mudaram desde então.'}
          </p>
        )}

        {!ai.loading && !aiReady ? (
          <p className="analysis-ai-off">
            A análise usa a IA, que ainda não está configurada.{' '}
            <button type="button" className="mini-btn" onClick={props.onOpenAiSettings}>
              configurar IA
            </button>
          </p>
        ) : empty ? (
          <p className="muted">Ainda não há gastos nem renda neste mês para analisar.</p>
        ) : (
          <div className="analysis-actions">
            <button
              type="button"
              className={`btn${!stored || stale ? ' primary' : ''}`}
              onClick={() => void generate()}
              disabled={running || runningYm !== null || !live || !hash || ai.loading}
            >
              {stored ? <RefreshCw size={15} aria-hidden /> : <Sparkles size={15} aria-hidden />}
              {running
                ? 'Analisando o mês…'
                : !stored
                  ? 'Gerar análise do mês'
                  : stale
                    ? 'Atualizar análise'
                    : 'Refazer análise'}
            </button>
            {running && <span className="muted small">Pode levar um ou dois minutos.</span>}
          </div>
        )}
        {monthError && <p className="form-error">{monthError}</p>}
      </section>

      {shown && <KpiRow m={shown} />}
      {stored && <AnalysisBody stored={stored} />}
    </div>
  );
}
