import { useMemo, useState } from 'react';
import { Check, ChevronDown, Images, Sparkles } from 'lucide-react';
import { formatBRL } from '../utils/money';
import { dayKeyLabel } from '../utils/dates';
import { STATEMENT_FORMAT_LABEL } from '../utils/statement';
import type { DraftRow, ImportDraft, SuggestionSource } from '../services/imports';
import { OriginIcon } from './OriginIcon';
import { MoneyInput } from './shared';
import type { Category, Origin } from '../types';

/** Como a IA está indo na organização dos gastos abertos. */
export type AiRunState =
  | { status: 'off' }
  | { status: 'running' }
  | { status: 'done'; model: string }
  | { status: 'failed'; message: string };

/**
 * Os três grupos da revisão: o que é novo, o que parece cópia de um
 * lançamento do app e, na leitura por imagem, o que se repete entre imagens.
 */
export type ReviewGroup = 'fresh' | 'copies' | 'repeats';

export function rowGroup(row: DraftRow): ReviewGroup {
  if (!row.copyOf) return 'fresh';
  return row.copyOf.kind === 'image' ? 'repeats' : 'copies';
}

const SOURCE_LABEL: Record<SuggestionSource, string> = {
  history: 'histórico',
  bank: 'categoria do banco',
  ai: 'IA',
  default: 'padrão',
};

// O valor do seletor junta categoria existente e categoria nova sugerida pela
// IA, que ainda não tem id: "c:" mais o id, ou "n:" mais o nome.
function selectValue(row: DraftRow): string {
  if (row.categoryId) return `c:${row.categoryId}`;
  if (row.newCategory) return `n:${row.newCategory}`;
  return '';
}

/**
 * Revisão dos gastos importados: uma linha por compra nova, com a descrição
 * editável, a categoria (sugerida pelo histórico, pela categoria do banco ou
 * pela IA) e a caixa que decide se ela entra. Compra parcelada entra como
 * gasto fixo parcelado, e pode virar lançamento só desta parcela.
 *
 * Compras que já estavam no app (pelo registro de importação) não aparecem: o
 * resumo de cima só conta quantas eram. As que **parecem cópias** (mesma data e
 * mesmo valor de um lançamento que já existe) vêm desmarcadas, numa seção
 * recolhida abaixo da lista: o padrão é importar só o que é diferente do que o
 * app já tem, e quem quiser considerar uma delas abre a seção e a marca.
 *
 * Na leitura por imagem a linha ganha mais três coisas: o número da imagem de
 * onde veio, a origem própria (sugerida pela IA) e o valor e a data
 * editáveis, porque a leitura de uma foto pode errar um dígito. As compras
 * que aparecem em mais de uma imagem ficam numa seção recolhida própria.
 */
export function ImportReview(props: {
  draft: ImportDraft;
  categories: Category[];
  origins: Origin[];
  /** Origem escolhida no card: a de todas as linhas sem origem própria. */
  origin: Origin | null;
  /** Semana de cada linha que vira lançamento variável (`importWeeks`). */
  weeks: ReadonlyMap<number, number>;
  ai: AiRunState;
  /** Avisos da leitura por imagem (modelo, repetidas, imagens sem gasto). */
  notes: string[];
  busy: boolean;
  error: string | null;
  onRowChange: (id: number, patch: Partial<DraftRow>) => void;
  /** Marca ou desmarca todas as compras de um dos grupos da revisão. */
  onToggleAll: (include: boolean, group: ReviewGroup) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { draft, categories, origins, origin, ai, busy } = props;
  const rows = draft.rows;
  const fromImages = draft.format === 'images';
  const fresh = rows.filter((r) => rowGroup(r) === 'fresh');
  const copies = rows.filter((r) => rowGroup(r) === 'copies');
  const repeats = rows.filter((r) => rowGroup(r) === 'repeats');
  const [showCopies, setShowCopies] = useState(false);
  const [showRepeats, setShowRepeats] = useState(false);

  // Categorias novas sugeridas em qualquer linha ficam disponíveis em todas:
  // a IA pode ter sugerido "Pet" para uma compra e o usuário querer o mesmo
  // nome em outra.
  const suggestedNew = useMemo(() => {
    const names = new Map<string, string>();
    for (const r of rows) {
      if (r.newCategory && !categories.some((c) => c.name.toLowerCase() === r.newCategory?.toLowerCase())) {
        names.set(r.newCategory.toLowerCase(), r.newCategory);
      }
    }
    return [...names.values()];
  }, [rows, categories]);

  const totals = useMemo(() => {
    let expenses = 0;
    let expensesSum = 0;
    let fixed = 0;
    let fixedSum = 0;
    for (const r of rows) {
      if (!r.include) continue;
      if (r.kind === 'fixed') {
        fixed++;
        fixedSum += r.item.amount;
      } else {
        expenses++;
        expensesSum += r.item.amount;
      }
    }
    return { expenses, expensesSum, fixed, fixedSum };
  }, [rows]);

  const included = totals.expenses + totals.fixed;
  const freshIncluded = fresh.filter((r) => r.include).length;
  const copiesIncluded = copies.filter((r) => r.include).length;
  const allFresh = fresh.length > 0 && freshIncluded === fresh.length;
  const allCopies = copies.length > 0 && copiesIncluded === copies.length;
  const repeatsIncluded = repeats.filter((r) => r.include).length;
  const allRepeats = repeats.length > 0 && repeatsIncluded === repeats.length;
  // Na leitura por imagem o valor é editável e pode ficar vazio: a linha
  // marcada sem valor segura a importação até o usuário corrigir.
  const missingValue = rows.some((r) => r.include && r.item.amount <= 0);

  const changeCategory = (row: DraftRow, value: string) => {
    if (value.startsWith('c:')) {
      props.onRowChange(row.id, { categoryId: value.slice(2), newCategory: null });
    } else if (value.startsWith('n:')) {
      props.onRowChange(row.id, { categoryId: null, newCategory: value.slice(2) });
    }
  };

  const renderRow = (row: DraftRow) => {
    const { item, copyOf } = row;
    const original = item.rawTitle !== row.description ? item.rawTitle : null;
    return (
      <li key={row.id} className={row.include ? '' : 'row-off'}>
        <button
          type="button"
          className={`check-box${row.include ? ' checked' : ''}`}
          aria-label={row.include ? 'Não importar esta compra' : 'Importar esta compra'}
          onClick={() => props.onRowChange(row.id, { include: !row.include })}
        >
          {row.include && <Check size={14} aria-hidden />}
        </button>

        <span className="field inline review-desc">
          <input
            value={row.description}
            aria-label="Descrição"
            maxLength={120}
            disabled={!row.include}
            onChange={(e) => props.onRowChange(row.id, { description: e.target.value })}
          />
        </span>

        {fromImages ? (
          <span className={`review-value-edit${row.include && item.amount <= 0 ? ' missing' : ''}`}>
            <MoneyInput
              valueCents={item.amount}
              onChange={(amount) => props.onRowChange(row.id, { item: { ...item, amount } })}
            />
          </span>
        ) : (
          <strong className="review-value">{formatBRL(item.amount)}</strong>
        )}

        <span className="review-meta">
          {fromImages ? (
            <span className="field inline review-date">
              <input
                type="date"
                value={item.date}
                aria-label="Data da compra"
                disabled={!row.include}
                onChange={(e) => {
                  if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                    props.onRowChange(row.id, { item: { ...item, date: e.target.value } });
                  }
                }}
              />
            </span>
          ) : (
            <span className="when">{dayKeyLabel(item.date)}</span>
          )}
          {props.weeks.has(row.id) && <span className="review-week">sem {props.weeks.get(row.id)}</span>}
          {item.image && (
            <span className="review-image" title={item.image.name}>
              imagem {item.image.number}
            </span>
          )}
          {original && <span className="review-original">{original}</span>}
          {item.card && <span className="review-original">{item.card}</span>}
          {copyOf && copyOf.kind !== 'image' && (
            <span className="review-copy-of">
              igual a{copyOf.kind === 'fixed' ? 'o gasto fixo' : ''} "{copyOf.description}"
              {copyOf.date ? ` de ${dayKeyLabel(copyOf.date)}` : ''}
            </span>
          )}
          {copyOf && copyOf.kind === 'image' && (
            <span className="review-copy-of">
              repete "{copyOf.description}"{copyOf.image ? ` da imagem ${copyOf.image}` : ''}
            </span>
          )}
        </span>

        <span className="review-class">
          {item.installment && (
            <span className="review-kind" role="radiogroup" aria-label="Como importar a parcela">
              <button
                type="button"
                className={`chip${row.kind === 'fixed' ? ' selected' : ''}`}
                disabled={!row.include}
                onClick={() => props.onRowChange(row.id, { kind: 'fixed' })}
              >
                Fixo {item.installment.current}/{item.installment.total}
              </button>
              <button
                type="button"
                className={`chip${row.kind === 'expense' ? ' selected' : ''}`}
                disabled={!row.include}
                onClick={() => props.onRowChange(row.id, { kind: 'expense' })}
              >
                Só esta parcela
              </button>
            </span>
          )}
          {row.kind === 'expense' && (
            <>
              <span className="field review-category">
                <select
                  value={selectValue(row)}
                  aria-label="Categoria"
                  disabled={!row.include}
                  onChange={(e) => changeCategory(row, e.target.value)}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={`c:${c.id}`}>
                      {c.name}
                    </option>
                  ))}
                  {suggestedNew.map((name) => (
                    <option key={name} value={`n:${name}`}>
                      Nova: {name}
                    </option>
                  ))}
                </select>
              </span>
              {row.include && row.source !== 'default' && (
                <span className={`badge source${row.source === 'ai' ? ' ai' : ''}`}>
                  {SOURCE_LABEL[row.source]}
                </span>
              )}
            </>
          )}
          {fromImages && origins.length > 0 && (
            <span className="field review-origin">
              <select
                value={row.originId ?? origin?.id ?? ''}
                aria-label="Origem"
                disabled={!row.include}
                onChange={(e) => props.onRowChange(row.id, { originId: e.target.value || null })}
              >
                {!origin && !row.originId && <option value="">Sem origem</option>}
                {origins.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </span>
          )}
        </span>
      </li>
    );
  };

  return (
    <section className="card import-review">
      <div className="import-review-head">
        <h3>Revisar gastos</h3>
        <span className="muted small">
          {draft.fileName} · {STATEMENT_FORMAT_LABEL[draft.format]}
        </span>
      </div>

      <p className="card-hint">
        {fromImages
          ? 'Confira o que a IA leu em cada imagem (valor, data, categoria e origem) e toque em importar. '
          : 'Confira a categoria de cada compra e toque em importar. '}
        Compra desmarcada não entra e <strong>não volta</strong> nas próximas importações. Compra
        parcelada entra como <strong>gasto fixo parcelado</strong>, e as próximas parcelas já ficam
        nos meses seguintes.
      </p>

      <div className="import-summary">
        <span>
          <strong>{fresh.length}</strong> {fresh.length === 1 ? 'compra nova' : 'compras novas'}
        </span>
        {copies.length > 0 && (
          <span>
            <strong>{copies.length}</strong> {copies.length === 1 ? 'parece cópia' : 'parecem cópias'}
          </span>
        )}
        {repeats.length > 0 && (
          <span>
            <strong>{repeats.length}</strong>{' '}
            {repeats.length === 1 ? 'repetida entre imagens' : 'repetidas entre imagens'}
          </span>
        )}
        {draft.alreadyImported > 0 && (
          <span>
            <strong>{draft.alreadyImported}</strong> já no app
          </span>
        )}
        {draft.credits > 0 && (
          <span>
            <strong>{draft.credits}</strong> {draft.credits === 1 ? 'pagamento ou crédito' : 'pagamentos e créditos'} fora
          </span>
        )}
        {draft.invalid > 0 && (
          <span className="neg">
            <strong>{draft.invalid}</strong>{' '}
            {fromImages
              ? draft.invalid === 1
                ? 'imagem sem gasto legível'
                : 'imagens sem gasto legível'
              : draft.invalid === 1
                ? 'linha ilegível'
                : 'linhas ilegíveis'}
          </span>
        )}
      </div>

      <p className="import-origin">
        {fromImages ? 'Origem padrão:' : 'Origem:'}{' '}
        {origin ? (
          <span className="badge origin">
            <OriginIcon icon={origin.icon} color={origin.color} />
            {origin.name}
          </span>
        ) : (
          <span className="badge origin empty">sem origem</span>
        )}
      </p>

      {props.notes.map((note) => (
        <p key={note} className="import-ai-status">
          <Images size={14} aria-hidden />
          {note}
        </p>
      ))}

      {ai.status !== 'off' && (
        <p className={`import-ai-status${ai.status === 'failed' ? ' neg' : ''}`}>
          <Sparkles size={14} aria-hidden />
          {ai.status === 'running' && 'Organizando com IA…'}
          {ai.status === 'done' && `Categorias e descrições sugeridas por ${ai.model}.`}
          {ai.status === 'failed' &&
            `A IA não respondeu (${ai.message}). As sugestões vieram do histórico.`}
        </p>
      )}

      {rows.length === 0 && (
        <p className="muted">
          {fromImages
            ? 'Nada novo nas imagens: todos os gastos já estavam no app ou foram ignorados antes.'
            : 'Nada novo nesta fatura: todas as compras já estavam no app ou foram ignoradas antes.'}
        </p>
      )}

      {rows.length > 0 && fresh.length === 0 && (
        <p className="muted">
          Nenhuma compra diferente do que já está no app: as restantes parecem cópias ou se repetem
          entre as imagens e ficam de fora, a menos que você as marque abaixo.
        </p>
      )}

      {fresh.length > 0 && (
        <>
          <div className="bulk-bar">
            <button
              type="button"
              className={`check-box${allFresh ? ' checked' : ''}`}
              aria-label={allFresh ? 'Desmarcar todas as compras novas' : 'Marcar todas as compras novas'}
              onClick={() => props.onToggleAll(!allFresh, 'fresh')}
            >
              {allFresh && <Check size={14} aria-hidden />}
            </button>
            <span className="muted small">
              {freshIncluded} de {fresh.length} marcadas
            </span>
          </div>

          <ul className="review-list">{fresh.map(renderRow)}</ul>
        </>
      )}

      {/* As cópias ficam recolhidas: importar o CSV todo dia traria sempre as
          mesmas compras, e elas só atrapalhariam a lista do que é novo. */}
      {copies.length > 0 && (
        <section className={`plan-collapse review-copies${showCopies ? ' open' : ''}`}>
          <button
            type="button"
            className="plan-collapse-head"
            aria-expanded={showCopies}
            aria-controls="review-copies"
            onClick={() => setShowCopies((v) => !v)}
          >
            <span className="plan-collapse-title">
              Parecem cópias <span className="muted">({copies.length})</span>
            </span>
            <span className="plan-collapse-summary">
              {copiesIncluded === 0
                ? 'não entram'
                : `${copiesIncluded} ${copiesIncluded === 1 ? 'marcada' : 'marcadas'} para importar`}
            </span>
            <ChevronDown size={16} className="plan-collapse-chevron" aria-hidden />
          </button>
          {showCopies && (
            <div id="review-copies" className="plan-collapse-body">
              <p className="card-hint">
                Mesma data e mesmo valor de um lançamento que já está no app (na compra parcelada,
                o mesmo valor e as mesmas parcelas de um gasto fixo). Ficam de fora, a menos que
                você marque.
              </p>
              <div className="bulk-bar">
                <button
                  type="button"
                  className={`check-box${allCopies ? ' checked' : ''}`}
                  aria-label={allCopies ? 'Desmarcar todas as cópias' : 'Marcar todas as cópias'}
                  onClick={() => props.onToggleAll(!allCopies, 'copies')}
                >
                  {allCopies && <Check size={14} aria-hidden />}
                </button>
                <span className="muted small">
                  {copiesIncluded} de {copies.length} marcadas
                </span>
              </div>
              <ul className="review-list">{copies.map(renderRow)}</ul>
            </div>
          )}
        </section>
      )}

      {/* As repetidas entre imagens também ficam recolhidas: é a mesma compra
          lida duas vezes (o cupom e a linha da fatura, ou dois prints que se
          sobrepõem), e marcar uma delas a lançaria em dobro. */}
      {repeats.length > 0 && (
        <section className={`plan-collapse review-copies${showRepeats ? ' open' : ''}`}>
          <button
            type="button"
            className="plan-collapse-head"
            aria-expanded={showRepeats}
            aria-controls="review-repeats"
            onClick={() => setShowRepeats((v) => !v)}
          >
            <span className="plan-collapse-title">
              Repetidas entre imagens <span className="muted">({repeats.length})</span>
            </span>
            <span className="plan-collapse-summary">
              {repeatsIncluded === 0
                ? 'não entram'
                : `${repeatsIncluded} ${repeatsIncluded === 1 ? 'marcada' : 'marcadas'} para importar`}
            </span>
            <ChevronDown size={16} className="plan-collapse-chevron" aria-hidden />
          </button>
          {showRepeats && (
            <div id="review-repeats" className="plan-collapse-body">
              <p className="card-hint">
                O mesmo gasto aparece em mais de uma imagem (mesmo valor e data próxima, como o
                comprovante e a linha da fatura, ou dois prints que se sobrepõem). Fica só uma vez,
                na imagem indicada. Marque se for mesmo outra compra.
              </p>
              <div className="bulk-bar">
                <button
                  type="button"
                  className={`check-box${allRepeats ? ' checked' : ''}`}
                  aria-label={allRepeats ? 'Desmarcar todas as repetidas' : 'Marcar todas as repetidas'}
                  onClick={() => props.onToggleAll(!allRepeats, 'repeats')}
                >
                  {allRepeats && <Check size={14} aria-hidden />}
                </button>
                <span className="muted small">
                  {repeatsIncluded} de {repeats.length} marcadas
                </span>
              </div>
              <ul className="review-list">{repeats.map(renderRow)}</ul>
            </div>
          )}
        </section>
      )}

      {rows.length > 0 && (
        <div className="import-totals">
          <span>
            <span className="muted small">Variáveis ({totals.expenses})</span>
            <strong>{formatBRL(totals.expensesSum)}</strong>
          </span>
          <span>
            <span className="muted small">Fixos parcelados ({totals.fixed})</span>
            <strong>{formatBRL(totals.fixedSum)}</strong>
          </span>
        </div>
      )}

      {missingValue && <p className="form-error">Informe o valor de todas as compras marcadas.</p>}
      {props.error && <p className="form-error">{props.error}</p>}

      <div className="import-actions">
        <button type="button" className="btn ghost" onClick={props.onCancel} disabled={busy}>
          {rows.length === 0 ? 'Fechar' : 'Cancelar'}
        </button>
        {rows.length > 0 && (
          <button
            type="button"
            className="btn primary"
            onClick={props.onConfirm}
            disabled={busy || missingValue}
          >
            {busy
              ? 'Importando…'
              : included === 0
                ? 'Ignorar todas'
                : `Importar ${included} ${included === 1 ? 'compra' : 'compras'}`}
          </button>
        )}
      </div>
    </section>
  );
}
