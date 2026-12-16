import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { ChevronDown, ChevronUp, Pencil, Plus, X } from 'lucide-react';
import { setMonthlyIncome } from '../services/compartments';
import {
  addCategory,
  addFixedExpense,
  moveCategory,
  removeCategory,
  removeFixedExpense,
  renameCategory,
  saveCategoryIdeal,
  saveFixedExpense,
  setDefaultCategory,
} from '../services/expenses';
import type { FixedExpenseInput } from '../services/expenses';
import { setExtraIncome } from '../services/months';
import { formatBRL } from '../utils/money';
import { writeErrorMessage } from '../utils/errors';
import { EditableMoney, EditableText, MoneyInput, ConfirmModal } from './shared';
import { ClearMonthExpenses } from './ClearMonthExpenses';
import { ManageOrigins } from './ManageOrigins';
import { OriginIcon } from './OriginIcon';
import { PlanBadge } from './PlanBadge';
import type { MonthData } from '../hooks/useMonthData';
import type { Category, FixedExpense, Origin, OriginColorKey, OriginIconKey } from '../types';

function parsePositiveInt(text: string): number | null {
  const n = Number.parseInt(text.trim(), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Origem que pode ser escolhida no modal (o cadastro ou a já gravada no gasto). */
type OriginOption = { id: string; name: string; icon?: OriginIconKey; color?: OriginColorKey };

/** Modal de criação/edição de gasto fixo com todos os campos. */
function FixedExpenseModal(props: {
  initial: FixedExpense | null;
  origins: Origin[];
  busy: boolean;
  onSave: (input: FixedExpenseInput) => void;
  onCancel: () => void;
}) {
  const { initial, origins } = props;
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amount, setAmount] = useState(initial?.amount ?? 0);
  // Mesma regra do lançamento variável: a origem padrão já vem escolhida em um
  // cadastro novo. Na edição vale o que está gravado, para que salvar um gasto
  // antigo (sem origem) não passe a marcar a padrão sem o usuário pedir.
  const defaultOrigin = origins.find((o) => o.isDefault) ?? origins[0];
  const [originId, setOriginId] = useState<string | null>(
    initial ? (initial.originId ?? null) : (defaultOrigin?.id ?? null),
  );
  const [instCur, setInstCur] = useState(
    initial?.installmentCurrent ? String(initial.installmentCurrent) : '',
  );
  const [instTot, setInstTot] = useState(
    initial?.installmentTotal ? String(initial.installmentTotal) : '',
  );
  const [error, setError] = useState<string | null>(null);

  // Origem já gravada que saiu do cadastro (foi removida) continua na fileira:
  // sem isso ela sumiria da tela e salvar qualquer outro campo apagaria a
  // origem do gasto sem o usuário pedir.
  const originOptions: OriginOption[] =
    initial?.originId && !origins.some((o) => o.id === initial.originId)
      ? [...origins, { id: initial.originId, name: initial.originName || 'Origem removida' }]
      : origins;

  const submit = () => {
    setError(null);
    if (!name.trim()) {
      setError('Informe o nome do gasto fixo.');
      return;
    }
    if (amount <= 0) {
      setError('Informe o valor do gasto fixo.');
      return;
    }
    const hasCur = instCur.trim() !== '';
    const hasTot = instTot.trim() !== '';
    let installmentCurrent: number | null = null;
    let installmentTotal: number | null = null;
    if (hasCur || hasTot) {
      if (!hasTot) {
        setError('Informe até qual parcela vai (ex.: 2 de 4).');
        return;
      }
      installmentCurrent = hasCur ? parsePositiveInt(instCur) : 1;
      installmentTotal = parsePositiveInt(instTot);
      if (!installmentCurrent || !installmentTotal || installmentCurrent > installmentTotal) {
        setError('Parcela inválida: a atual deve ser de 1 até a parcela final.');
        return;
      }
    }
    const origin = originOptions.find((o) => o.id === originId);
    props.onSave({
      name,
      amount,
      description: description || undefined,
      originId: origin?.id ?? null,
      originName: origin?.name ?? '',
      installmentCurrent,
      installmentTotal,
    });
  };

  return (
    <ConfirmModal
      title={initial ? 'Editar gasto fixo' : 'Novo gasto fixo'}
      confirmLabel="Salvar"
      busy={props.busy}
      onConfirm={submit}
      onCancel={props.onCancel}
    >
      <div className="modal-form">
        <span className="field">
          <input
            placeholder="Nome (ex.: Aluguel)"
            value={name}
            autoFocus={!initial}
            onChange={(e) => setName(e.target.value)}
          />
        </span>
        <span className="field">
          <input
            placeholder="Comentário/descrição (opcional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </span>
        <MoneyInput valueCents={amount} onChange={setAmount} placeholder="Valor do mês" />

        {originOptions.length > 0 && (
          <div className="origin-picker">
            <span className="origin-label">Origem</span>
            <div className="chip-row" role="radiogroup" aria-label="Origem do gasto fixo">
              {originOptions.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={originId === o.id}
                  className={`chip${originId === o.id ? ' selected' : ''}`}
                  onClick={() => setOriginId(o.id)}
                >
                  <OriginIcon icon={o.icon} color={o.color} />
                  {o.name}
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={originId === null}
                className={`chip${originId === null ? ' selected' : ''}`}
                onClick={() => setOriginId(null)}
              >
                Sem origem
              </button>
            </div>
          </div>
        )}

        <div className="inline-pair installments">
          <span className="muted small">Parcela (opcional):</span>
          <span className="field">
            <input
              inputMode="numeric"
              placeholder="2"
              value={instCur}
              onChange={(e) => setInstCur(e.target.value.replace(/\D/g, ''))}
            />
          </span>
          <span className="muted">de</span>
          <span className="field">
            <input
              inputMode="numeric"
              placeholder="4"
              value={instTot}
              onChange={(e) => setInstTot(e.target.value.replace(/\D/g, ''))}
            />
          </span>
        </div>
        <p className="card-hint">
          Em gastos parcelados, a parcela avança a cada virada de mês; após a última, o gasto sai
          dos próximos meses automaticamente.
        </p>
        {error && <p className="form-error">{error}</p>}
      </div>
    </ConfirmModal>
  );
}

export function ManageScreen(props: {
  compartmentId: string;
  currentMonth: string;
  fixedExpenses: FixedExpense[];
  categories: Category[];
  origins: Origin[];
  /** Renda mensal líquida do cadastro, em centavos (zero: ainda não informada). */
  monthlyIncome: number;
  monthData: MonthData;
}) {
  const {
    compartmentId,
    currentMonth,
    fixedExpenses,
    categories,
    origins,
    monthlyIncome,
    monthData,
  } = props;

  const totals = useMemo(() => {
    const fixedAmount = fixedExpenses.reduce((s, f) => s + f.amount, 0);
    const varIdeal = categories.reduce((s, c) => s + c.idealAmount, 0);
    return {
      fixedAmount,
      varIdeal,
      varSpent: monthData.expenses.reduce((s, e) => s + e.amount, 0),
      // Previsto do mês: o valor dos fixos (que é o próprio previsto deles)
      // mais o ideal das categorias. É o que a renda precisa cobrir.
      planned: fixedAmount + varIdeal,
    };
  }, [fixedExpenses, categories, monthData.expenses]);

  // A linha guarda o id e o nome da origem; o cadastro é quem tem o ícone e o
  // tom, então o mapa liga um ao outro sem varrer a lista a cada gasto fixo.
  const originById = useMemo(() => new Map(origins.map((o) => [o.id, o])), [origins]);

  // Renda extra: é do mês corrente, e só enquanto ele está aberto. A virada
  // cria o mês novo sem ela, que é o "volta a zero".
  const monthOpen = monthData.month?.status === 'open';
  const extraIncome = monthData.month?.extraIncome ?? 0;
  const totalIncome = monthlyIncome + extraIncome;
  const [incomeError, setIncomeError] = useState<string | null>(null);
  const saveExtraIncome = (cents: number) => {
    setIncomeError(null);
    setExtraIncome(compartmentId, currentMonth, cents).catch((err) =>
      setIncomeError(err instanceof Error && !('code' in err) ? err.message : writeErrorMessage(err)),
    );
  };

  const [fixedModal, setFixedModal] = useState<'closed' | 'new' | FixedExpense>('closed');
  const [catName, setCatName] = useState('');
  const [catIdeal, setCatIdeal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<
    { kind: 'fixed'; item: FixedExpense } | { kind: 'category'; item: Category } | null
  >(null);

  const saveFixed = async (input: FixedExpenseInput) => {
    setBusy(true);
    try {
      if (fixedModal === 'new') {
        await addFixedExpense(compartmentId, currentMonth, input);
      } else if (fixedModal !== 'closed') {
        await saveFixedExpense(compartmentId, currentMonth, fixedModal.id, input);
      }
      setFixedModal('closed');
    } finally {
      setBusy(false);
    }
  };

  const inlineSaveFixed = (f: FixedExpense, patch: Partial<FixedExpenseInput>) =>
    saveFixedExpense(compartmentId, currentMonth, f.id, {
      name: f.name,
      amount: f.amount,
      description: f.description,
      originId: f.originId,
      originName: f.originName,
      installmentCurrent: f.installmentCurrent,
      installmentTotal: f.installmentTotal,
      ...patch,
    });

  const submitCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || busy) return;
    setBusy(true);
    try {
      await addCategory(compartmentId, currentMonth, { name: catName, idealAmount: catIdeal });
      setCatName('');
      setCatIdeal(0);
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    setBusy(true);
    try {
      if (removeTarget.kind === 'fixed') {
        await removeFixedExpense(compartmentId, currentMonth, removeTarget.item.id);
      } else {
        await removeCategory(compartmentId, currentMonth, removeTarget.item.id);
      }
      setRemoveTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <header className="screen-header">
        <h2 className="h2-gold">Gerenciar</h2>
      </header>

      <section className="card">
        <h3>Renda mensal líquida</h3>
        <p className="card-hint">
          O que entra por mês, já descontado o que não chega na sua conta. É a referência do
          resumo do mês: o restante passa a ser a renda menos o total gasto, então gasto fixo
          novo diminui o restante na hora. Sem renda informada, o resumo volta a comparar o
          gasto com o ideal planejado. O valor salvo vale para o mês corrente em aberto e para
          os próximos; meses já fechados ficam com a renda que tinham.
        </p>
        <div className="section-totals">
          <span>
            <span className="muted small">Renda</span>
            <EditableMoney
              valueCents={monthlyIncome}
              onSave={(v) => setMonthlyIncome(compartmentId, currentMonth, v)}
            />
          </span>
          <span>
            <span className="muted small">Renda extra do mês</span>
            <EditableMoney
              valueCents={extraIncome}
              disabled={!monthOpen}
              muted={extraIncome === 0}
              onSave={saveExtraIncome}
            />
          </span>
          <span>
            <span className="muted small">Previsto de gastos</span>
            <strong>{formatBRL(totals.planned)}</strong>
          </span>
          {totalIncome > 0 && (
            <span>
              <span className="muted small">Sobra prevista</span>
              <strong className={totalIncome - totals.planned < 0 ? 'neg' : ''}>
                {formatBRL(totalIncome - totals.planned)}
              </strong>
            </span>
          )}
        </div>
        {incomeError && <p className="form-error">{incomeError}</p>}
        <p className="card-hint">
          A renda extra (um bico, um bônus, uma venda) soma com a renda só no mês corrente e
          volta a zero quando o mês vira.{' '}
          {monthOpen ? '' : 'Ela fica disponível quando o mês corrente estiver aberto. '}O previsto
          soma os gastos fixos (o valor deles já é o previsto) com o gasto ideal das categorias
          variáveis.
        </p>
      </section>

      <section className="card">
        <h3>Gastos fixos</h3>
        <p className="card-hint">
          O valor do gasto fixo é o próprio previsto do mês: conta que se repete não tem gasto
          ideal separado. A origem diz de onde o dinheiro sai e acompanha o gasto na listagem,
          no histórico e na aba Pagamento. Novos fixos entram no mês corrente em aberto.
        </p>
        <div className="section-totals">
          <span>
            <span className="muted small">Total valor</span>
            <strong>{formatBRL(totals.fixedAmount)}</strong>
          </span>
        </div>
        <ul className="manage-list">
          {fixedExpenses.map((f) => {
            const origin = f.originId ? originById.get(f.originId) : undefined;
            return (
              <li key={f.id}>
                <div className="row-main">
                  <span className="name">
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
                  </span>
                  <span className="values">
                    <span className="pair">
                      <span className="muted small">valor</span>
                      {f.planId ? (
                        <span className="plan-amount">{formatBRL(f.amount)}</span>
                      ) : (
                        <EditableMoney
                          valueCents={f.amount}
                          onSave={(v) => inlineSaveFixed(f, { amount: v })}
                        />
                      )}
                    </span>
                  </span>
                  {f.description && <span className="row-desc muted small">{f.description}</span>}
                  {f.planId && (
                    <span className="row-desc muted small">
                      Gerenciado na aba Planejamento: valor, parcelas e remoção são feitos lá.
                    </span>
                  )}
                </div>
                {/* O gasto fixo de planejamento não tem edição aqui: ele espelha o
                    plano, e uma mudança direta o faria discordar do plano até a
                    próxima gravação dele. */}
                {!f.planId && (
                  <>
                    <button
                      className="btn icon"
                      title="Editar gasto fixo"
                      onClick={() => setFixedModal(f)}
                    >
                      <Pencil size={15} aria-hidden />
                    </button>
                    <button
                      className="btn icon danger"
                      title="Remover gasto fixo"
                      onClick={() => setRemoveTarget({ kind: 'fixed', item: f })}
                    >
                      <X size={16} aria-hidden />
                    </button>
                  </>
                )}
              </li>
            );
          })}
          {fixedExpenses.length === 0 && <li className="muted">Nenhum gasto fixo ainda.</li>}
        </ul>
        <button className="btn primary" onClick={() => setFixedModal('new')}>
          <Plus size={16} aria-hidden /> Novo gasto fixo
        </button>
      </section>

      <section className="card">
        <h3>Categorias de gastos variáveis</h3>
        <p className="card-hint">
          Defina o gasto ideal do mês por categoria. Use as setas para mudar a ordem (refletida
          nos chips de novo gasto). A categoria <strong>padrão</strong> vem pré-selecionada ao
          adicionar um gasto; use "tornar padrão" para trocar.
        </p>
        <div className="section-totals">
          <span>
            <span className="muted small">Gasto no mês</span>
            <strong>{formatBRL(totals.varSpent)}</strong>
          </span>
          <span>
            <span className="muted small">Total ideal</span>
            <strong>{formatBRL(totals.varIdeal)}</strong>
          </span>
        </div>
        <ul className="manage-list">
          {categories.map((c, i) => {
            return (
              <li key={c.id}>
                <div className="row-main">
                  <span className="name">
                    <EditableText
                      value={c.name}
                      onSave={(name) => renameCategory(compartmentId, currentMonth, c.id, name)}
                    />
                    {c.isDefault ? (
                      <span className="badge padrao">padrão</span>
                    ) : (
                      <button
                        className="mini-btn"
                        title="Tornar esta a categoria padrão (pré-selecionada ao adicionar gasto)"
                        onClick={() => setDefaultCategory(compartmentId, categories, c.id)}
                      >
                        tornar padrão
                      </button>
                    )}
                  </span>
                  <span className="values">
                    <span className="pair">
                      <span className="muted small">ideal</span>
                      <EditableMoney
                        valueCents={c.idealAmount}
                        onSave={(v) => saveCategoryIdeal(compartmentId, currentMonth, c.id, v)}
                      />
                    </span>
                  </span>
                </div>
                <button
                  className="btn icon"
                  title="Mover para cima"
                  disabled={i === 0}
                  onClick={() => moveCategory(compartmentId, categories, c.id, 'up')}
                >
                  <ChevronUp size={15} aria-hidden />
                </button>
                <button
                  className="btn icon"
                  title="Mover para baixo"
                  disabled={i === categories.length - 1}
                  onClick={() => moveCategory(compartmentId, categories, c.id, 'down')}
                >
                  <ChevronDown size={15} aria-hidden />
                </button>
                {!c.isDefault ? (
                  <button
                    className="btn icon danger"
                    title="Remover categoria"
                    onClick={() => setRemoveTarget({ kind: 'category', item: c })}
                  >
                    <X size={16} aria-hidden />
                  </button>
                ) : (
                  <span className="btn-placeholder" />
                )}
              </li>
            );
          })}
        </ul>
        <form className="inline-form" onSubmit={submitCategory}>
          <span className="field">
            <input
              placeholder="Nome (ex.: Mercado)"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
            />
          </span>
          <MoneyInput valueCents={catIdeal} onChange={setCatIdeal} placeholder="Ideal do mês" />
          <button className="btn primary" type="submit" disabled={busy}>
            Adicionar
          </button>
        </form>
      </section>

      <ManageOrigins
        compartmentId={compartmentId}
        currentMonth={currentMonth}
        origins={origins}
      />

      <ClearMonthExpenses
        compartmentId={compartmentId}
        currentMonth={currentMonth}
        monthOpen={monthOpen}
        expenses={monthData.expenses}
      />

      {fixedModal !== 'closed' && (
        <FixedExpenseModal
          initial={fixedModal === 'new' ? null : fixedModal}
          origins={origins}
          busy={busy}
          onSave={saveFixed}
          onCancel={() => setFixedModal('closed')}
        />
      )}

      {removeTarget && (
        <ConfirmModal
          title={removeTarget.kind === 'fixed' ? 'Remover gasto fixo?' : 'Remover categoria?'}
          confirmLabel="Remover"
          busy={busy}
          onConfirm={confirmRemove}
          onCancel={() => setRemoveTarget(null)}
        >
          {removeTarget.kind === 'fixed' ? (
            <p>
              <strong>{removeTarget.item.name}</strong> será removido do mês atual em aberto e não
              aparecerá nos próximos meses. Meses já fechados não são alterados.
            </p>
          ) : (
            <p>
              <strong>{removeTarget.item.name}</strong> não estará mais disponível para novos
              gastos. Se já houver lançamentos neste mês, a linha permanece na tabela até o mês
              virar; caso contrário, é removida agora.
            </p>
          )}
        </ConfirmModal>
      )}
    </div>
  );
}
