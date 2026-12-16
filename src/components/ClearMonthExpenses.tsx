import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { clearVariableExpenses } from '../services/expenses';
import { monthLabel } from '../utils/dates';
import { formatBRL } from '../utils/money';
import { writeErrorMessage } from '../utils/errors';
import { ConfirmModal } from './shared';
import type { VariableExpense } from '../types';

/** Palavra que libera o botão final da segunda confirmação. */
const CONFIRM_WORD = 'APAGAR';

/**
 * Card "Limpar gastos variáveis do mês" da tela Gerenciar. Apagar o mês inteiro
 * não tem volta, então a confirmação é dupla: o primeiro passo mostra o que
 * sai (quantidade, mês e total) e o segundo só libera o botão final depois que
 * a palavra é digitada, o que evita a limpeza por dois toques seguidos no
 * mesmo lugar da tela.
 */
export function ClearMonthExpenses(props: {
  compartmentId: string;
  currentMonth: string;
  monthOpen: boolean;
  expenses: VariableExpense[];
}) {
  const { compartmentId, currentMonth, monthOpen, expenses } = props;
  const [step, setStep] = useState<'idle' | 'review' | 'type'>('idle');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const count = expenses.length;
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const noun = count === 1 ? 'lançamento variável' : 'lançamentos variáveis';
  const matches = typed.trim().toUpperCase() === CONFIRM_WORD;

  const open = () => {
    setFlash(null);
    setError(null);
    setTyped('');
    setStep('review');
  };
  const close = () => {
    if (busy) return;
    setStep('idle');
    setTyped('');
    setError(null);
  };

  const run = async () => {
    if (!matches || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await clearVariableExpenses(compartmentId, currentMonth);
      const parts = [
        `${result.expenses} ${result.expenses === 1 ? 'lançamento apagado' : 'lançamentos apagados'}.`,
      ];
      if (result.skipped > 0) {
        parts.push(
          `${result.skipped} ${result.skipped === 1 ? 'compra desmarcada' : 'compras desmarcadas'} em importações deste mês ${result.skipped === 1 ? 'volta' : 'voltam'} a aparecer na próxima importação.`,
        );
      }
      setFlash(parts.join(' '));
      setStep('idle');
      setTyped('');
    } catch (err) {
      setError(err instanceof Error && !('code' in err) ? err.message : writeErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // Os modais ficam fora do card: o `clip-path` da moldura recortaria o
  // `position: fixed` do fundo do modal.
  return (
    <>
      <section className="card">
        <h3>Limpar gastos variáveis do mês</h3>
        <p className="card-hint">
          Apaga de uma vez todos os lançamentos variáveis do mês corrente, digitados à mão e
          importados, para começar o mês de novo (por exemplo, antes de importar outra vez as
          faturas ou as imagens). Gastos fixos, categorias, origens, planejamentos e meses já
          fechados não mudam. Não dá para desfazer.
        </p>
        <div className="section-totals">
          <span>
            <span className="muted small">Lançamentos</span>
            <strong>{count}</strong>
          </span>
          <span>
            <span className="muted small">Total</span>
            <strong>{formatBRL(total)}</strong>
          </span>
        </div>
        {flash && <p className="flash clear-flash">{flash}</p>}
        <button className="btn danger" disabled={!monthOpen || count === 0} onClick={open}>
          <Trash2 size={15} aria-hidden /> Limpar gastos do mês
        </button>
        {!monthOpen && (
          <p className="card-hint">A limpeza fica disponível quando o mês corrente estiver aberto.</p>
        )}
      </section>

      {step === 'review' && (
        <ConfirmModal
          title="Limpar gastos variáveis do mês?"
          confirmLabel="Continuar"
          danger
          onConfirm={() => setStep('type')}
          onCancel={close}
        >
          <p>
            {count === 1 ? 'O' : 'Os'} <strong>{count} {noun}</strong> de{' '}
            <strong>{monthLabel(currentMonth)}</strong>, que somam{' '}
            <strong>{formatBRL(total)}</strong>,{' '}
            {count === 1 ? 'será apagado' : 'serão apagados'}: os digitados à mão e os importados.
          </p>
          <p>
            As compras desmarcadas em importações deste mês voltam a aparecer na próxima
            importação. Gastos fixos, categorias e origens continuam como estão.
          </p>
          <p>Não dá para desfazer.</p>
        </ConfirmModal>
      )}

      {step === 'type' && (
        <ConfirmModal
          title="Confirme a limpeza"
          confirmLabel={count === 1 ? 'Apagar 1 lançamento' : `Apagar ${count} lançamentos`}
          danger
          busy={busy}
          confirmDisabled={!matches}
          onConfirm={run}
          onCancel={close}
        >
          <div className="modal-form">
            <p>
              Para confirmar, digite <strong>{CONFIRM_WORD}</strong> no campo abaixo.
            </p>
            <span className="field">
              <input
                value={typed}
                autoFocus
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-label={`Digite ${CONFIRM_WORD} para confirmar`}
                placeholder={CONFIRM_WORD}
                disabled={busy}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void run();
                }}
              />
            </span>
            {error && <p className="form-error">{error}</p>}
          </div>
        </ConfirmModal>
      )}
    </>
  );
}
