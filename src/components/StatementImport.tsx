import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import { Check, FileUp } from 'lucide-react';
import { readStatementFile, StatementError } from '../utils/statement';
import type { ParsedStatement } from '../utils/statement';
import { isZip, ZipError } from '../utils/zip';
import {
  ImageError,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_ZIP_BYTES,
  MAX_IMAGES_PER_READ,
  MAX_TRAY_IMAGES,
  blobToBase64,
  isImageFile,
  readZipImages,
  shrinkImage,
  zipContent,
} from '../utils/images';
import { dayKey, monthLabel } from '../utils/dates';
import { writeErrorMessage } from '../utils/errors';
import { commitImport, importWeeks, prepareImport } from '../services/imports';
import type { CopyMatch, DraftRow, ImportDraft } from '../services/imports';
import { categorizeWithAi } from '../services/ai';
import { findImageRepeats, readImagesWithAi, repeatMatches } from '../services/aiImages';
import type { ImageReadProgress } from '../services/aiImages';
import { aiChainUsable, providerMessage } from '../services/aiProviders';
import { useAiConfig } from '../hooks/useMonthData';
import type { MonthData } from '../hooks/useMonthData';
import { ImportReview, rowGroup } from './ImportReview';
import type { AiRunState, ReviewGroup } from './ImportReview';
import { ImageImportTray } from './ImageImportTray';
import type { TrayImage } from './ImageImportTray';
import { OriginIcon } from './OriginIcon';
import type { Category, Origin } from '../types';

/** Arquivo lido, aguardando a senha do ZIP. */
interface PendingFile {
  name: string;
  bytes: Uint8Array;
  wrong: boolean;
}

// Fatura em CSV passa longe disso; o teto evita travar a aba com um anexo
// errado (um PDF de 30 MB, por exemplo). ZIP tem o teto próprio, porque pode
// trazer fotos (`MAX_IMAGE_ZIP_BYTES`).
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function progressText(p: ImageReadProgress): string {
  if (p.stage === 'repeats') return 'Procurando gastos repetidos…';
  return p.from === p.to
    ? `Lendo imagem ${p.from} de ${p.total}…`
    : `Lendo imagens ${p.from} a ${p.to} de ${p.total}…`;
}

/** "imagens 3 e 7", "imagem 2". */
function imagesList(numbers: number[]): string {
  if (numbers.length === 1) return `imagem ${numbers[0]}`;
  return `imagens ${numbers.slice(0, -1).join(', ')} e ${numbers[numbers.length - 1]}`;
}

/**
 * Importação de gastos da aba Adicionar. Dois caminhos que terminam na mesma
 * revisão:
 * - a fatura do cartão em CSV (ou o ZIP com o CSV dentro), lida direto, sem
 *   IA;
 * - imagens dos gastos (prints da fatura, comprovantes, cupons), anexadas uma
 *   a uma ou num ZIP, que ficam numa bandeja para escolher até 20 e são lidas
 *   pela IA.
 *
 * A origem escolhida vale para a fatura inteira e é a padrão das imagens. A
 * revisão só mostra o que ainda não entrou no app, e com a IA ligada as
 * categorias e descrições vêm sugeridas.
 */
export function StatementImport(props: {
  compartmentId: string;
  currentMonth: string;
  categories: Category[];
  origins: Origin[];
  data: MonthData;
  onOpenAiSettings: () => void;
}) {
  const { compartmentId, currentMonth, categories, origins, data } = props;
  const ai = useAiConfig(compartmentId);
  const aiReady = aiChainUsable(ai.config.chain);

  const defaultOrigin = origins.find((o) => o.isDefault) ?? origins[0];
  const [originId, setOriginId] = useState<string | null>(null);
  const origin = origins.find((o) => o.id === originId) ?? defaultOrigin ?? null;
  const [useAi, setUseAi] = useState(true);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [password, setPassword] = useState('');
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [aiState, setAiState] = useState<AiRunState>({ status: 'off' });
  const [readNotes, setReadNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tray, setTray] = useState<TrayImage[]>([]);
  const [trayNotice, setTrayNotice] = useState<string | null>(null);
  const nextImageId = useRef(1);
  // Semana de cada compra pela data dela; muda junto com a data editada na
  // revisão e com as linhas marcadas.
  const weeks = useMemo(
    () => (draft ? importWeeks(draft.rows, currentMonth, data.expenses) : new Map<number, number>()),
    [draft, currentMonth, data.expenses],
  );
  // Linhas que o usuário já mexeu: a sugestão da IA que chega depois não
  // passa por cima da escolha dele.
  const touched = useRef(new Set<number>());
  // Cada leitura ganha um número: a resposta da IA de uma fatura anterior,
  // que chegue depois de o usuário abrir outra, é descartada.
  const run = useRef(0);

  // As miniaturas são endereços locais que seguram a imagem na memória até
  // serem revogados: ao sair da tela, todos os que sobraram são soltos.
  const trayRef = useRef<TrayImage[]>([]);
  trayRef.current = tray;
  useEffect(() => () => trayRef.current.forEach((img) => URL.revokeObjectURL(img.url)), []);

  const reset = () => {
    run.current++;
    setDraft(null);
    setPending(null);
    setPassword('');
    setAiState({ status: 'off' });
    setReadNotes([]);
    setReviewError(null);
    touched.current = new Set();
  };

  const runAi = async (current: ImportDraft, mine: number) => {
    setAiState({ status: 'running' });
    try {
      const { suggestions, model } = await categorizeWithAi(ai.config.chain, {
        categories: categories.map((c) => c.name),
        examples: current.examples,
        instructions: ai.config.instructions.categorize,
        items: current.rows.map((r) => ({
          title: r.item.title,
          amount: r.item.amount,
          date: r.item.date,
          installment: r.item.installment,
          bankCategory: r.item.bankCategory,
        })),
      });
      if (run.current !== mine) return;
      setDraft((d) => {
        if (!d) return d;
        const rows = d.rows.map((row, i): DraftRow => {
          const s = suggestions[i];
          if (!s || touched.current.has(row.id)) return row;
          const next: DraftRow = { ...row, description: s.description ?? row.description };
          // A escolha que veio do histórico é do próprio usuário: a IA só
          // completa o que o histórico não sabia.
          if (row.source === 'history') return next;
          if (s.categoryIndex !== null && categories[s.categoryIndex]) {
            return { ...next, categoryId: categories[s.categoryIndex].id, newCategory: null, source: 'ai' };
          }
          if (s.newCategory) return { ...next, categoryId: null, newCategory: s.newCategory, source: 'ai' };
          return next;
        });
        return { ...d, rows };
      });
      setAiState({ status: 'done', model });
    } catch (err) {
      if (run.current !== mine) return;
      setAiState({ status: 'failed', message: providerMessage(err) });
    }
  };

  /** Monta a revisão a partir dos gastos lidos (do CSV ou das imagens). */
  const openDraft = async (
    name: string,
    statement: ParsedStatement,
    mine: number,
    extra?: { repeats: Map<number, CopyMatch>; originHints: Map<number, string> },
  ) => {
    const prepared = await prepareImport(compartmentId, currentMonth, name, statement, {
      categories,
      monthExpenses: data.expenses,
      ...extra,
    });
    if (run.current !== mine) return;
    setDraft(prepared);
    if (prepared.rows.length > 0 && useAi && aiReady) void runAi(prepared, mine);
  };

  // ---------------------------------------------------------------------------
  // Fatura em CSV
  // ---------------------------------------------------------------------------

  const openStatement = async (name: string, bytes: Uint8Array, mine: number, zipPassword?: string) => {
    const statement = await readStatementFile(name, bytes, zipPassword);
    if (statement.items.length === 0) {
      setError(
        statement.credits > 0
          ? 'A fatura só tem pagamentos e créditos: nenhuma compra para importar.'
          : 'Nenhuma compra encontrada no arquivo.',
      );
      return;
    }
    await openDraft(name, statement, mine);
  };

  // ---------------------------------------------------------------------------
  // Imagens: bandeja e leitura pela IA
  // ---------------------------------------------------------------------------

  /**
   * Reduz as imagens e as põe na bandeja. Cabem até 20 marcadas para o
   * envio; as que passam disso entram desmarcadas, para o usuário escolher
   * (é o caso do ZIP com mais imagens que o limite).
   */
  const addImages = async (entries: { name: string; blob: Blob }[], fromZip: string | null) => {
    const room = MAX_TRAY_IMAGES - trayRef.current.length;
    const accepted = entries.slice(0, Math.max(0, room));
    const failed: string[] = [];
    const ready: TrayImage[] = [];
    for (let i = 0; i < accepted.length; i++) {
      const entry = accepted[i];
      setProgress(`Preparando imagem ${i + 1} de ${accepted.length}…`);
      if (entry.blob.size > MAX_IMAGE_BYTES) {
        failed.push(`${entry.name} (passa de 30 MB)`);
        continue;
      }
      try {
        const { blob } = await shrinkImage(entry.blob);
        ready.push({
          id: nextImageId.current++,
          name: entry.name,
          blob,
          url: URL.createObjectURL(blob),
          selected: false,
        });
      } catch (err) {
        failed.push(`${entry.name} (${err instanceof ImageError ? err.message : 'não abriu'})`);
      }
    }
    setProgress(null);

    let freeSlots = MAX_IMAGES_PER_READ - trayRef.current.filter((img) => img.selected).length;
    for (const img of ready) {
      if (freeSlots <= 0) break;
      img.selected = true;
      freeSlots--;
    }
    const left = ready.filter((img) => !img.selected).length;
    setTray((prev) => [...prev, ...ready]);

    const notes: string[] = [];
    if (fromZip && left > 0) {
      notes.push(
        `${fromZip} trouxe ${entries.length} imagens e o envio é de até ${MAX_IMAGES_PER_READ}: as primeiras foram marcadas. Escolha abaixo as que vão para a IA.`,
      );
    } else if (left > 0) {
      notes.push(
        `Limite de ${MAX_IMAGES_PER_READ} imagens por envio: ${left} ${left === 1 ? 'entrou desmarcada' : 'entraram desmarcadas'}. Troque a seleção ou remova as que não quer.`,
      );
    }
    if (entries.length > accepted.length) {
      notes.push(
        `A lista guarda até ${MAX_TRAY_IMAGES} imagens: ${entries.length - accepted.length} ficaram de fora.`,
      );
    }
    setTrayNotice(notes.length > 0 ? notes.join(' ') : null);
    if (failed.length > 0) {
      setError(
        `Não foi possível abrir ${failed.length === 1 ? 'a imagem' : `${failed.length} imagens`}: ${failed.slice(0, 3).join('; ')}${failed.length > 3 ? '…' : ''}`,
      );
    }
  };

  const toggleImage = (id: number) => {
    setTrayNotice(null);
    setTray((prev) => {
      const target = prev.find((img) => img.id === id);
      if (!target) return prev;
      const count = prev.filter((img) => img.selected).length;
      // A tela já desliga a miniatura no limite; a conta aqui é a garantia.
      if (!target.selected && count >= MAX_IMAGES_PER_READ) return prev;
      return prev.map((img) => (img.id === id ? { ...img, selected: !img.selected } : img));
    });
  };

  const removeImage = (id: number) => {
    setTrayNotice(null);
    setTray((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((img) => img.id !== id);
    });
  };

  const clearTray = () => {
    trayRef.current.forEach((img) => URL.revokeObjectURL(img.url));
    setTray([]);
    setTrayNotice(null);
  };

  /** Envia as imagens marcadas para a IA e abre a revisão com o que ela leu. */
  const readImages = async () => {
    const chosen = tray.filter((img) => img.selected).slice(0, MAX_IMAGES_PER_READ);
    if (chosen.length === 0 || busy) return;
    reset();
    const mine = run.current;
    setError(null);
    setFlash(null);
    setBusy(true);
    setProgress('Preparando o envio…');
    try {
      const images = await Promise.all(
        chosen.map(async (img) => ({
          name: img.name,
          image: { mediaType: 'image/jpeg' as const, data: await blobToBase64(img.blob) },
        })),
      );
      const result = await readImagesWithAi(
        ai.config.chain,
        { images, today: dayKey(), monthLabel: monthLabel(currentMonth), origins: origins.map((o) => o.name) },
        (p) => setProgress(progressText(p)),
      );
      if (run.current !== mine) return;
      const { statement } = result;
      if (statement.items.length === 0) {
        setError(
          statement.credits > 0
            ? 'As imagens só mostram pagamentos e créditos: nenhum gasto para importar.'
            : 'A IA não encontrou nenhum gasto legível nas imagens.',
        );
        return;
      }
      setProgress(progressText({ stage: 'repeats' }));
      const { repeats, aiError } = await findImageRepeats(ai.config.chain, statement.items);
      if (run.current !== mine) return;

      const notes = [`Imagens lidas por ${result.model}.`];
      if (repeats.size > 0) {
        notes.push(
          `${repeats.size} ${repeats.size === 1 ? 'gasto aparece' : 'gastos aparecem'} em mais de uma imagem e ${repeats.size === 1 ? 'ficou' : 'ficaram'} de fora, na seção de repetidos.`,
        );
      }
      if (aiError) {
        notes.push(`A busca de repetidos pela IA falhou (${aiError}); valeu só a comparação exata.`);
      }
      if (result.unreadable.length > 0) {
        notes.push(`Sem gasto legível: ${imagesList(result.unreadable)}.`);
      }
      setReadNotes(notes);

      const originHints = new Map<number, string>();
      for (const [index, pos] of result.originHints) {
        const o = origins[pos];
        if (o) originHints.set(index, o.id);
      }
      const name = `${chosen.length} ${chosen.length === 1 ? 'imagem' : 'imagens'}`;
      await openDraft(name, { ...statement, invalid: result.unreadable.length }, mine, {
        repeats: repeatMatches(statement.items, repeats),
        originHints,
      });
    } catch (err) {
      if (run.current !== mine) return;
      setError(err instanceof Error && !('code' in err) ? providerMessage(err) : writeErrorMessage(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  // ---------------------------------------------------------------------------
  // Anexo
  // ---------------------------------------------------------------------------

  /**
   * Lê o CSV ou o ZIP (pedindo a senha se for protegido). ZIP com CSV abre a
   * revisão da fatura; ZIP com imagens leva as imagens para a bandeja.
   */
  const openFile = async (name: string, bytes: Uint8Array, zipPassword?: string) => {
    reset();
    const mine = run.current;
    setError(null);
    setFlash(null);
    const zip = isZip(bytes);
    if (bytes.length > (zip ? MAX_IMAGE_ZIP_BYTES : MAX_FILE_BYTES)) {
      setError(
        zip
          ? 'O ZIP passa de 150 MB. Separe as imagens em ZIPs menores.'
          : 'O arquivo passa de 5 MB e não parece uma fatura em CSV.',
      );
      return;
    }
    setBusy(true);
    try {
      const content = zip ? zipContent(bytes) : 'csv';
      if (content === 'none') {
        setError(`O arquivo ${name} não tem fatura em CSV nem imagens dentro.`);
      } else if (content === 'images') {
        const entries = await readZipImages(bytes, zipPassword);
        if (run.current !== mine) return;
        await addImages(entries, name);
      } else {
        await openStatement(name, bytes, mine, zipPassword);
      }
    } catch (err) {
      if (err instanceof ZipError && err.kind === 'password') {
        setPending({ name, bytes, wrong: Boolean(zipPassword) });
        setPassword('');
      } else if (err instanceof ZipError || err instanceof StatementError) {
        setError(err.message);
      } else {
        setError(writeErrorMessage(err));
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  /**
   * Imagens vão para a bandeja (várias de uma vez); CSV e ZIP vão um por vez,
   * porque cada um é uma fatura com a revisão própria.
   */
  const pickFiles = async (files: FileList | null | undefined) => {
    const list = [...(files ?? [])];
    if (list.length === 0 || busy) return;
    const images = list.filter(isImageFile);
    const others = list.filter((f) => !isImageFile(f));
    if (others.length > 1) {
      setError('Anexe uma fatura por vez. Imagens podem ir várias juntas.');
      return;
    }
    if (others.length === 1 && images.length > 0) {
      setError('Anexe a fatura e as imagens separadamente.');
      return;
    }
    if (images.length > 0) {
      setError(null);
      setFlash(null);
      setBusy(true);
      try {
        await addImages(
          images.map((f) => ({ name: f.name, blob: f })),
          null,
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    const file = others[0];
    const bytes = new Uint8Array(await file.arrayBuffer());
    await openFile(file.name, bytes);
  };

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    if (!pending || !password) return;
    void openFile(pending.name, pending.bytes, password);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void pickFiles(e.dataTransfer.files);
  };

  // ---------------------------------------------------------------------------
  // Revisão
  // ---------------------------------------------------------------------------

  const changeRow = (id: number, patch: Partial<DraftRow>) => {
    touched.current.add(id);
    setDraft((d) => (d ? { ...d, rows: d.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) } : d));
  };

  // Vale só para um dos grupos da revisão: "marcar todas" nas compras novas
  // não pode puxar junto as cópias nem as repetidas, que ficam de fora por
  // padrão.
  const toggleAll = (include: boolean, group: ReviewGroup) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            rows: d.rows.map((r) => (rowGroup(r) === group ? { ...r, include } : r)),
          }
        : d,
    );

  const confirm = async () => {
    if (!draft || busy) return;
    setBusy(true);
    setReviewError(null);
    const fromImages = draft.format === 'images';
    try {
      const result = await commitImport(compartmentId, currentMonth, {
        rows: draft.rows,
        origin: origin ? { id: origin.id, name: origin.name } : null,
        origins: origins.map((o) => ({ id: o.id, name: o.name })),
        weeks,
        categories,
        format: draft.format,
      });
      reset();
      // As imagens já viraram gastos: a bandeja esvazia para o próximo envio.
      if (fromImages) clearTray();
      const parts = [
        result.expenses > 0 && `${result.expenses} ${result.expenses === 1 ? 'gasto variável' : 'gastos variáveis'}`,
        result.fixed > 0 && `${result.fixed} ${result.fixed === 1 ? 'fixo parcelado' : 'fixos parcelados'}`,
        result.skipped > 0 && `${result.skipped} ${result.skipped === 1 ? 'ignorada' : 'ignoradas'}`,
        result.repeated > 0 && `${result.repeated} ${result.repeated === 1 ? 'repetida fora' : 'repetidas fora'}`,
        result.newCategories > 0 &&
          `${result.newCategories} ${result.newCategories === 1 ? 'categoria nova' : 'categorias novas'}`,
      ].filter(Boolean);
      setFlash(`${fromImages ? 'Gastos importados' : 'Fatura importada'}: ${parts.join(', ')}.`);
      setTimeout(() => setFlash(null), 4000);
    } catch (err) {
      setReviewError(err instanceof Error && !('code' in err) ? err.message : writeErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className="card import-card">
        {origins.length > 0 && (
          <div className="origin-picker">
            <span className="origin-label">Origem dos gastos</span>
            <div className="chip-row" role="radiogroup" aria-label="Origem dos gastos">
              {origins.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={`chip${origin?.id === o.id ? ' selected' : ''}`}
                  onClick={() => setOriginId(o.id)}
                  disabled={busy}
                >
                  <OriginIcon icon={o.icon} color={o.color} />
                  {o.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <label
          className={`file-drop${dragging ? ' dragging' : ''}${busy ? ' busy' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <FileUp size={26} aria-hidden />
          <span className="file-drop-title">
            {busy && !draft ? (progress ?? 'Lendo o arquivo…') : 'Anexar fatura ou imagens'}
          </span>
          <span className="muted small">
            Fatura em CSV ou ZIP (Nubank, C6 e outros), ou imagens dos gastos: prints, comprovantes e
            cupons, soltas ou num ZIP, até {MAX_IMAGES_PER_READ} por envio
          </span>
          <input
            type="file"
            multiple
            accept=".csv,.zip,text/csv,application/zip,image/*,.heic,.heif"
            disabled={busy}
            onChange={(e) => {
              void pickFiles(e.target.files);
              // Permite anexar o mesmo arquivo de novo depois de cancelar.
              e.target.value = '';
            }}
          />
        </label>

        {pending && (
          <form className="zip-password" onSubmit={submitPassword}>
            <p className={pending.wrong ? 'neg small' : 'muted small'}>
              {pending.wrong
                ? 'A senha não confere. Tente de novo.'
                : `${pending.name} é um ZIP protegido por senha.`}
            </p>
            <span className="field">
              <input
                type="password"
                placeholder="Senha do ZIP"
                value={password}
                autoFocus
                autoComplete="off"
                onChange={(e) => setPassword(e.target.value)}
              />
            </span>
            <button className="btn small" type="submit" disabled={!password || busy}>
              Abrir
            </button>
          </form>
        )}

        {tray.length > 0 && (
          <ImageImportTray
            images={tray}
            max={MAX_IMAGES_PER_READ}
            busy={busy}
            progress={progress}
            notice={trayNotice}
            aiReady={aiReady}
            aiLoading={ai.loading}
            onToggle={toggleImage}
            onRemove={removeImage}
            onClear={clearTray}
            onRead={() => void readImages()}
            onOpenAiSettings={props.onOpenAiSettings}
          />
        )}

        <div className="import-options">
          <button
            type="button"
            className={`plan-check ai-toggle${aiReady ? '' : ' off'}`}
            role="switch"
            aria-checked={aiReady && useAi}
            disabled={!aiReady}
            onClick={() => setUseAi((v) => !v)}
          >
            <span className={`check-box${aiReady && useAi ? ' checked' : ''}`} aria-hidden>
              {aiReady && useAi && <Check size={12} aria-hidden />}
            </span>
            Organizar com IA
          </button>
          {!ai.loading && !aiReady && (
            <button type="button" className="mini-btn" onClick={props.onOpenAiSettings}>
              configurar IA
            </button>
          )}
        </div>
        <p className="muted small import-mode-hint">
          {aiReady && useAi
            ? 'A IA sugere categoria e descrição de cada gasto a partir das suas categorias e do que você já importou.'
            : 'Sem organizar com IA, a categoria vem do que você já importou e da categoria do banco; o resto cai na categoria padrão.'}{' '}
          As imagens são lidas sempre pela IA.
        </p>

        {error && <p className="form-error">{error}</p>}
        {flash && <p className="flash">{flash}</p>}
      </section>

      {draft && (
        <ImportReview
          draft={draft}
          categories={categories}
          origins={origins}
          origin={origin}
          weeks={weeks}
          ai={aiState}
          notes={readNotes}
          busy={busy}
          error={reviewError}
          onRowChange={changeRow}
          onToggleAll={toggleAll}
          onConfirm={confirm}
          onCancel={reset}
        />
      )}
    </>
  );
}
