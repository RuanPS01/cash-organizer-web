import { useMemo, useState } from 'react';
import { BarChart3, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { closeMonth, computeTotals, fixedEntryAmount, setOpenMonth } from '../services/months';
import { setOriginIdeal, setOriginStatus, updateFixedEntry } from '../services/expenses';
import { syncPlanFixedExpenses } from '../services/plans';
import { formatBRL } from '../utils/money';
import { monthLabel, nextMonthKey, prevMonthKey } from '../utils/dates';
import { writeErrorMessage } from '../utils/errors';
import { useMonthData } from '../hooks/useMonthData';
import { ConfirmModal, EditableMoney, MoneyInput } from './shared';
import { StatsView } from './StatsView';
import { AiAnalysisView } from './AiAnalysisView';
import { OriginIcon } from './OriginIcon';
import { PlanBadge } from './PlanBadge';
import { ENTRY_STATUSES, IGNORED_STATUS, STATUS_CLASS } from '../types';
import type { EntryStatus, FixedEntry, Origin, OriginColorKey, OriginIconKey } from '../types';

/** Status do gasto fixo de planejamento que pede o valor guardado. */
const PARTIAL_STATUS: EntryStatus = 'Parcialmente pago';

/** Subabas das Estatísticas: os números do mês e a análise escrita pela IA. */
export type StatsTab = 'basic' | 'ai';

/**
 * Linha da tabela de origens da aba Pagamento: a origem (do cadastro ou de uma
 * linha de mês órfã), o ideal e o status do mês e o que saiu dela. Nomeada
 * porque as ações de status e de ideal recebem a linha inteira.
 */
type OriginRow = {
  id: string;
  name: string;
  /** Ausentes na origem que saiu do cadastro: sobra só o que a linha gravou. */
  icon?: OriginIconKey;
  color?: OriginColorKey;
  ideal: number;
  status: EntryStatus;
  fixed: number;
  variable: number;
  total: number;
};

function StatusSelect(props: {
  value: EntryStatus;
  disabled: boolean;
  onChange: (s: EntryStatus) => void;
}) {
  return (
    <span className={`status-frame ${STATUS_CLASS[props.value] ?? ''}`}>
      <select
        className="status-select"
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value as EntryStatus)}
      >
        {ENTRY_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </span>
  );
}

/**
 * Valor guardado no gasto fixo de planejamento pago em parte. É o que o plano
 * usa para saber quanto faltou e quanto empurrar para o fim do prazo, então o
 * valor precisa ficar entre um centavo e o planejado: o inteiro é "Pago" e
 * nada guardado é "Ignorar".
 */
function PartialModal(props: {
  entry: FixedEntry;
  busy: boolean;
  onConfirm: (paid: number) => void;
  onCancel: () => void;
}) {
  const { entry } = props;
  const [paid, setPaid] = useState(entry.paidAmount ?? 0);
  const [error, setError] = useState<string | null>(null);

  const confirm = () => {
    if (paid <= 0 || paid >= entry.amount) {
      setError(
        `Informe um valor menor que ${formatBRL(entry.amount)}. Para o valor inteiro, use "Pago"; para nada guardado, "Ignorar".`,
      );
      return;
    }
    props.onConfirm(paid);
  };

  return (
    <ConfirmModal
      title="Pagamento parcial"
      confirmLabel="Salvar"
      busy={props.busy}
      onConfirm={confirm}
      onCancel={props.onCancel}
    >
      <div className="modal-form">
        <p>
          Quanto foi guardado em <strong>{entry.name}</strong> neste mês? O planejado era{' '}
          <strong>{formatBRL(entry.amount)}</strong>.
        </p>
        <MoneyInput valueCents={paid} onChange={setPaid} placeholder="Valor guardado" />
        <p className="card-hint">
          O que faltou vai para o fim do planejamento, que ganha o tempo necessário para repor.
        </p>
        {error && <p className="form-error">{error}</p>}
      </div>
    </ConfirmModal>
  );
}

export function MonthScreen(props: {
  compartmentId: string;
  currentMonth: string;
  mode: 'payment' | 'stats';
  /** Cadastro de origens: a linha do mês guarda só o id e o nome da origem. */
  origins: Origin[];
  onCurrentMonthChange: (next: string) => void;
  /** Subaba aberta nas Estatísticas; fica no Shell para sobreviver à troca de aba. */
  statsTab?: StatsTab;
  onStatsTabChange?: (tab: StatsTab) => void;
  onOpenAiSettings?: () => void;
}) {
  const { compartmentId, currentMonth, mode, origins } = props;
  const [viewMonth, setViewMonth] = useState(currentMonth);
  const [confirmClose, setConfirmClose] = useState(false);
  const [openStep, setOpenStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data = useMonthData(compartmentId, viewMonth);
  const originById = useMemo(() => new Map(origins.map((o) => [o.id, o])), [origins]);
  const isCurrent = viewMonth === currentMonth;
  const editable = isCurrent && data.month?.status === 'open';

  // Um mês de onde tudo já foi movido continua com o documento, mas vazio: é o
  // conteúdo, e não a existência do mês, que decide se há algo a substituir.
  const targetHasData =
    data.fixedEntries.length + data.categoryEntries.length + data.expenses.length > 0;

  const totals = useMemo(
    () => computeTotals(data.fixedEntries, data.categoryEntries, data.expenses, data.originEntries),
    [data],
  );
  /**
   * Uma linha por origem cadastrada, na ordem do cadastro, com o que saiu dela
   * no mês. A lista vem do cadastro, e não das linhas do mês: origem recém
   * criada (ou mês que ainda não foi reconciliado) apareceria fora da tabela se
   * dependesse da linha, que é só onde o status mora. Sem linha ainda, o status
   * exibido é "Pendente", que é com o que ela nasce.
   *
   * Origem que saiu do cadastro mas ainda tem linha no mês entra depois das
   * cadastradas: o gasto dela é do mês e o status ainda vale.
   */
  const { originRows, noOrigin } = useMemo(() => {
    const somarPorOrigem = (itens: { originId?: string | null; amount: number }[]) => {
      const porOrigem = new Map<string, number>();
      for (const item of itens) {
        const chave = item.originId ?? '';
        porOrigem.set(chave, (porOrigem.get(chave) ?? 0) + item.amount);
      }
      return porOrigem;
    };
    const variaveis = somarPorOrigem(data.expenses);
    // O gasto fixo de planejamento pago em parte tira do mês só o que foi
    // guardado, e a fatura da origem acompanha.
    const fixos = somarPorOrigem(
      data.fixedEntries.map((f) => ({ originId: f.originId, amount: fixedEntryAmount(f) })),
    );
    const linha = (chave: string) => {
      const variable = variaveis.get(chave) ?? 0;
      const fixed = fixos.get(chave) ?? 0;
      // O total é o que o usuário confere quando marca a origem como paga: a
      // fatura do cartão inclui as contas fixas debitadas nele.
      return { variable, fixed, total: variable + fixed };
    };
    const porLinha = new Map(data.originEntries.map((e) => [e.id, e]));
    // Sem linha no mês, o ideal exibido é o do cadastro, pela mesma razão do
    // status "Pendente": é o que a linha vai receber quando for criada.
    const cadastradas: OriginRow[] = origins.map((o) => ({
      id: o.id,
      name: o.name,
      icon: o.icon,
      color: o.color,
      ideal: porLinha.get(o.id)?.idealAmount ?? o.idealAmount ?? 0,
      status: porLinha.get(o.id)?.status ?? ('Pendente' satisfies EntryStatus),
      ...linha(o.id),
    }));
    const removidas: OriginRow[] = data.originEntries
      .filter((e) => !originById.has(e.id))
      .map((e) => ({
        id: e.id,
        name: e.name,
        icon: undefined,
        color: undefined,
        ideal: e.idealAmount ?? 0,
        status: e.status,
        ...linha(e.id),
      }));
    return { originRows: [...cadastradas, ...removidas], noOrigin: linha('') };
  }, [data.expenses, data.fixedEntries, data.originEntries, origins, originById]);

  // Só o que a aba Pagamento resolve bloqueia a virada: origens e gastos fixos.
  // A linha de categoria existe pelo ideal, ela não é paga.
  const pendingCount = useMemo(
    () =>
      [...originRows, ...data.fixedEntries].filter((e) => e.status === 'Pendente').length,
    [originRows, data.fixedEntries],
  );

  // A edição de status e de valor não tem botão de confirmar: sem este catch, a
  // gravação recusada voltaria o valor anterior na tela, sem dizer por quê.
  const run = (promise: Promise<void>) => {
    setError(null);
    promise.catch((err) => setError(writeErrorMessage(err)));
  };

  // Gasto fixo de planejamento cujo pagamento parcial está sendo informado.
  const [partialTarget, setPartialTarget] = useState<FixedEntry | null>(null);
  const [partialBusy, setPartialBusy] = useState(false);

  // Depois de mudar o status de um gasto fixo de planejamento, o plano em curso
  // recalcula o prazo e a contagem de parcelas na hora: o selo "faltam N
  // meses" já sai certo neste mês, sem esperar a virada.
  const syncPlans = (entries: FixedEntry[]) =>
    syncPlanFixedExpenses(
      compartmentId,
      viewMonth,
      entries.filter((f) => f.planId),
    );

  const changeFixedStatus = (f: FixedEntry, status: EntryStatus) => {
    // O pago parcial do gasto fixo de planejamento precisa do valor guardado:
    // o status só é gravado quando o modal confirma.
    if (f.planId && status === PARTIAL_STATUS) {
      setPartialTarget(f);
      return;
    }
    run(
      (async () => {
        await updateFixedEntry(compartmentId, viewMonth, f.id, {
          status,
          ...(f.planId ? { paidAmount: null } : {}),
        });
        await syncPlans([f]);
      })(),
    );
  };

  const confirmPartial = async (paid: number) => {
    if (!partialTarget) return;
    setPartialBusy(true);
    setError(null);
    try {
      await updateFixedEntry(compartmentId, viewMonth, partialTarget.id, {
        status: PARTIAL_STATUS,
        paidAmount: paid,
      });
      await syncPlans([partialTarget]);
      setPartialTarget(null);
    } catch (err) {
      setError(writeErrorMessage(err));
      setPartialTarget(null);
    } finally {
      setPartialBusy(false);
    }
  };

  // O status da origem desce para os gastos fixos que saem dela; o nome, o
  // ideal e os ids saem daqui porque a tela já tem o cadastro e as linhas do
  // mês, e a linha da origem é gravada inteira (ela pode ainda não existir).
  // "Parcialmente pago" não desce para o gasto fixo de planejamento: o pago em
  // parte da fatura não diz quanto foi guardado, e ele pede o valor no modal.
  const changeOriginStatus = async (origin: OriginRow, status: EntryStatus) => {
    const alvos = data.fixedEntries.filter(
      (f) => f.originId === origin.id && !(f.planId && status === PARTIAL_STATUS),
    );
    await setOriginStatus(
      compartmentId,
      viewMonth,
      { id: origin.id, name: origin.name, idealAmount: origin.ideal, status },
      alvos.map((f) => f.id),
    );
    await syncPlans(alvos);
  };

  // Só o ideal do mês muda aqui, como no ideal do gasto fixo logo abaixo: o
  // cadastro da origem continua com o ideal que vale para os próximos meses.
  const changeOriginIdeal = (origin: OriginRow, idealAmount: number) =>
    setOriginIdeal(compartmentId, viewMonth, {
      id: origin.id,
      name: origin.name,
      idealAmount,
      status: origin.status,
    });

  const doCloseMonth = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await closeMonth(
        compartmentId,
        currentMonth,
        data.fixedEntries,
        data.categoryEntries,
        data.expenses,
        data.originEntries,
      );
      setConfirmClose(false);
      setViewMonth(next);
      props.onCurrentMonthChange(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao virar o mês.');
      setConfirmClose(false);
    } finally {
      setBusy(false);
    }
  };

  const doSetOpenMonth = async (replaceTarget: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await setOpenMonth(compartmentId, currentMonth, viewMonth, replaceTarget);
      props.onCurrentMonthChange(viewMonth);
      setOpenStep(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao definir o mês em aberto.');
      setOpenStep(0);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <header className="screen-header month-nav">
        <button
          className="btn icon"
          aria-label="Mês anterior"
          onClick={() => setViewMonth(prevMonthKey(viewMonth))}
        >
          <ChevronLeft size={18} aria-hidden />
        </button>
        <div className="month-title">
          <h2 className="h2-gold">{monthLabel(viewMonth)}</h2>
          {data.month?.status === 'closed' && <span className="badge closed">Fechado</span>}
          {editable && <span className="badge open">Em aberto</span>}
        </div>
        <button
          className="btn icon"
          aria-label="Próximo mês"
          onClick={() => setViewMonth(nextMonthKey(viewMonth))}
        >
          <ChevronRight size={18} aria-hidden />
        </button>
      </header>

      {!isCurrent && !data.loading && (
        <button className="btn ghost small center-self" onClick={() => setOpenStep(1)}>
          Mover o mês atual para {monthLabel(viewMonth)}
        </button>
      )}

      {/* As subabas ficam abaixo do mês porque o mês escolhido vale para as
          duas: trocar de subaba não troca de mês. */}
      {mode === 'stats' && (
        <div className="subtabs stats-tabs" role="tablist" aria-label="Tipo de estatística">
          <button
            type="button"
            role="tab"
            aria-selected={props.statsTab !== 'ai'}
            className={`subtab${props.statsTab !== 'ai' ? ' active' : ''}`}
            onClick={() => props.onStatsTabChange?.('basic')}
          >
            <BarChart3 size={14} aria-hidden /> Estatísticas básicas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={props.statsTab === 'ai'}
            className={`subtab${props.statsTab === 'ai' ? ' active' : ''}`}
            onClick={() => props.onStatsTabChange?.('ai')}
          >
            <Sparkles size={14} aria-hidden /> Análise de IA
          </button>
        </div>
      )}

      {mode === 'stats' && props.statsTab === 'ai' ? (
        <AiAnalysisView
          compartmentId={compartmentId}
          viewMonth={viewMonth}
          data={data}
          origins={origins}
          onOpenAiSettings={() => props.onOpenAiSettings?.()}
        />
      ) : mode === 'stats' ? (
        <StatsView viewMonth={viewMonth} data={data} />
      ) : data.loading ? (
        <p className="muted center">Carregando…</p>
      ) : !data.month ? (
        <p className="muted center">Sem dados para este mês.</p>
      ) : (
        <>
          <section className="card table-card">
            <h3>Origens do gasto</h3>
            <p className="card-hint">
              O total da origem é tudo que saiu dela no mês: os gastos fixos dela mais os
              lançamentos variáveis. O ideal é o gasto planejado para a origem no mês, editável
              aqui como o do gasto fixo (o cadastro segue com o que vale para os próximos meses).
              Ao trocar o status, os gastos fixos daquela origem recebem o mesmo status, e cada um
              ainda pode ser ajustado na tabela de baixo.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Origem</th>
                    <th className="num hide-narrow">Ideal</th>
                    <th className="num hide-narrow">Fixos</th>
                    <th className="num hide-narrow">Variáveis</th>
                    <th className="num">Total</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {originRows.map((o) => (
                    <tr key={o.id} className={o.status === IGNORED_STATUS ? 'row-ignored' : ''}>
                      <td>
                        <span className="origin-cell">
                          <OriginIcon icon={o.icon} color={o.color} size={15} />
                          {o.name}
                        </span>
                        <span className="cell-sub">
                          ideal
                          <EditableMoney
                            valueCents={o.ideal}
                            disabled={!editable}
                            muted
                            onSave={(v) => run(changeOriginIdeal(o, v))}
                          />
                          · fixos <span className="sub-value">{formatBRL(o.fixed)}</span> ·
                          variáveis <span className="sub-value">{formatBRL(o.variable)}</span>
                        </span>
                      </td>
                      <td className="num hide-narrow">
                        <EditableMoney
                          valueCents={o.ideal}
                          disabled={!editable}
                          muted
                          onSave={(v) => run(changeOriginIdeal(o, v))}
                        />
                      </td>
                      <td className="num hide-narrow">{formatBRL(o.fixed)}</td>
                      <td className="num hide-narrow">{formatBRL(o.variable)}</td>
                      <td className="num">
                        <strong>{formatBRL(o.total)}</strong>
                      </td>
                      <td>
                        <StatusSelect
                          value={o.status}
                          disabled={!editable}
                          onChange={(s) => run(changeOriginStatus(o, s))}
                        />
                      </td>
                    </tr>
                  ))}
                  {/* Lançamento sem origem não tem onde guardar status: entra
                      como linha de leitura, para o dinheiro do mês não sumir da
                      conferência. Dar uma origem a ele no histórico o traz para
                      uma das linhas de cima. */}
                  {noOrigin.total > 0 && (
                    <tr>
                      <td>
                        <span className="muted">Sem origem</span>
                        <span className="cell-sub">
                          fixos <span className="sub-value">{formatBRL(noOrigin.fixed)}</span> ·
                          variáveis{' '}
                          <span className="sub-value">{formatBRL(noOrigin.variable)}</span>
                        </span>
                      </td>
                      {/* Sem origem não há cadastro nem linha de mês, então
                          não há ideal para comparar nem onde gravar um. */}
                      <td className="num hide-narrow muted">sem ideal</td>
                      <td className="num hide-narrow">{formatBRL(noOrigin.fixed)}</td>
                      <td className="num hide-narrow">{formatBRL(noOrigin.variable)}</td>
                      <td className="num">
                        <strong>{formatBRL(noOrigin.total)}</strong>
                      </td>
                      <td>
                        <span className="muted small">sem status</span>
                      </td>
                    </tr>
                  )}
                  {originRows.length === 0 && noOrigin.total === 0 && (
                    <tr>
                      <td colSpan={6} className="muted">
                        Nenhuma origem cadastrada.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card table-card">
            <h3>Gastos fixos</h3>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th className="num">Valor</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.fixedEntries.map((f) => {
                    const origin = f.originId ? originById.get(f.originId) : undefined;
                    return (
                      <tr key={f.id} className={f.status === IGNORED_STATUS ? 'row-ignored' : ''}>
                        <td>
                          {f.name}
                          {f.installmentTotal ? (
                            <span className="badge installment">
                              {f.installmentCurrent ?? 1}/{f.installmentTotal}
                            </span>
                          ) : null}
                          {f.planId ? (
                            <PlanBadge current={f.installmentCurrent} total={f.installmentTotal} />
                          ) : null}
                          {f.originId || f.originName ? (
                            <span className="badge origin">
                              <OriginIcon icon={origin?.icon} color={origin?.color} />
                              {origin?.name ?? f.originName}
                            </span>
                          ) : null}
                          {f.description && (
                            <span className="row-desc muted small">{f.description}</span>
                          )}
                        </td>
                        <td className="num">
                          {/* O valor do gasto fixo de planejamento vem do plano e
                              não é editado aqui. No pago parcial aparece o que foi
                              guardado, com o toque reabrindo o modal. */}
                          {!f.planId ? (
                            <EditableMoney
                              valueCents={f.amount}
                              disabled={!editable}
                              onSave={(v) =>
                                run(updateFixedEntry(compartmentId, viewMonth, f.id, { amount: v }))
                              }
                            />
                          ) : f.status === PARTIAL_STATUS && f.paidAmount != null ? (
                            <button
                              type="button"
                              className="money-cell plan-paid"
                              disabled={!editable}
                              title={editable ? 'Alterar o valor guardado' : undefined}
                              onClick={() => setPartialTarget(f)}
                            >
                              {formatBRL(f.paidAmount)}{' '}
                              <span className="muted">de {formatBRL(f.amount)}</span>
                            </button>
                          ) : (
                            <span className="plan-amount" title="Valor definido na aba Planejamento">
                              {formatBRL(f.amount)}
                            </span>
                          )}
                        </td>
                        <td>
                          <StatusSelect
                            value={f.status}
                            disabled={!editable}
                            onChange={(s) => changeFixedStatus(f, s)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                  {data.fixedEntries.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted">
                        Nenhum gasto fixo cadastrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card totals-card">
            <div className="totals-grid">
              <div>
                {/* "Previsto", e não "ideal": o gasto fixo não tem mais ideal
                    próprio, o valor dele é o previsto do mês. O que sobra de
                    ideal aqui é o das categorias. */}
                <span className="muted">Previsto (fixos + variáveis)</span>
                <strong>{formatBRL(totals.fixedIdeal + totals.varIdeal)}</strong>
              </div>
              <div>
                <span className="muted">Atual (fixos + variáveis)</span>
                <strong
                  className={
                    totals.fixedActual + totals.varActual > totals.fixedIdeal + totals.varIdeal
                      ? 'neg'
                      : 'pos'
                  }
                >
                  {formatBRL(totals.fixedActual + totals.varActual)}
                </strong>
              </div>
              <div>
                <span className="muted">Fixos</span>
                <strong>{formatBRL(totals.fixedActual)}</strong>
              </div>
              <div>
                <span className="muted">Variáveis</span>
                <strong>{formatBRL(totals.varActual)}</strong>
              </div>
            </div>

            {editable && (
              <>
                <button
                  className="btn primary block"
                  disabled={pendingCount > 0 || busy}
                  onClick={() => setConfirmClose(true)}
                >
                  Virar mês
                </button>
                {pendingCount > 0 && (
                  <p className="muted center small">
                    {pendingCount} item(ns) com status "Pendente". Atualize-os para poder virar o
                    mês.
                  </p>
                )}
              </>
            )}
            {error && <p className="form-error">{error}</p>}
          </section>
        </>
      )}

      {partialTarget && (
        <PartialModal
          entry={partialTarget}
          busy={partialBusy}
          onConfirm={confirmPartial}
          onCancel={() => setPartialTarget(null)}
        />
      )}

      {confirmClose && (
        <ConfirmModal
          title="Virar o mês?"
          confirmLabel="Virar mês"
          busy={busy}
          onConfirm={doCloseMonth}
          onCancel={() => setConfirmClose(false)}
        >
          <p>
            O mês de <strong>{monthLabel(currentMonth)}</strong> será fechado como pago/quitado e o
            próximo mês será iniciado mantendo os cadastros de gastos fixos, categorias e
            origens.
          </p>
          <p className="muted small">
            Gastos parcelados avançam uma parcela; os que estiverem na última saem do próximo mês.
          </p>
        </ConfirmModal>
      )}

      {openStep === 1 && !targetHasData && (
        <ConfirmModal
          title="Mover o mês para cá?"
          confirmLabel="Mover e abrir o mês"
          busy={busy}
          onConfirm={() => doSetOpenMonth(false)}
          onCancel={() => setOpenStep(0)}
        >
          <p>
            Todo o conteúdo de <strong>{monthLabel(currentMonth)}</strong> (gastos fixos com valor
            e status, categorias, origens com status e lançamentos) será movido para{' '}
            <strong>{monthLabel(viewMonth)}</strong>, que passa a ser o mês em aberto.
          </p>
          <p className="muted small">
            Os cadastros de gastos fixos, categorias e origens não mudam: eles valem para qualquer
            mês. {monthLabel(currentMonth)} fica vazio.
          </p>
        </ConfirmModal>
      )}

      {openStep === 1 && targetHasData && (
        <ConfirmModal
          title="Mover o mês para cá?"
          confirmLabel="Continuar"
          busy={busy}
          onConfirm={() => setOpenStep(2)}
          onCancel={() => setOpenStep(0)}
        >
          <p>
            <strong>{monthLabel(viewMonth)}</strong> já possui informações ({data.fixedEntries.length}{' '}
            gasto(s) fixo(s), {data.categoryEntries.length} categoria(s) e {data.expenses.length}{' '}
            lançamento(s)).
          </p>
          <p>
            Para defini-lo como mês em aberto, essas informações serão <strong>substituídas</strong>{' '}
            pelo conteúdo de {monthLabel(currentMonth)}, que será movido para cá.
          </p>
        </ConfirmModal>
      )}

      {openStep === 2 && (
        <ConfirmModal
          title="Tem certeza?"
          confirmLabel="Substituir e mover o mês"
          busy={busy}
          onConfirm={() => doSetOpenMonth(true)}
          onCancel={() => setOpenStep(0)}
        >
          <p>
            Os dados existentes de <strong>{monthLabel(viewMonth)}</strong>, incluindo os{' '}
            {data.expenses.length} lançamento(s), serão apagados e substituídos pelo conteúdo de{' '}
            {monthLabel(currentMonth)}. <strong>Esta ação não pode ser desfeita.</strong>
          </p>
        </ConfirmModal>
      )}
    </div>
  );
}
