import { Check, ImagePlus, Sparkles, X } from 'lucide-react';

/** Uma imagem na bandeja, já reduzida, com a miniatura pronta. */
export interface TrayImage {
  /** Estável na tela, mesmo depois de remover outras. */
  id: number;
  name: string;
  /** A imagem reduzida (JPEG), que é o que vai para a IA. */
  blob: Blob;
  /** Endereço local da miniatura (`URL.createObjectURL`), revogado ao sair. */
  url: string;
  selected: boolean;
}

/**
 * Bandeja das imagens da importação de gastos: as miniaturas do que foi
 * anexado (direto ou de dentro de um ZIP), com a escolha do que vai para a
 * IA, a remoção de cada uma e o botão que envia. O envio é limitado a `max`
 * imagens: as que passam do limite entram desmarcadas, e o aviso diz o porquê.
 *
 * O número no canto de cada imagem marcada é a ordem do envio, que é o
 * "imagem N" que a revisão mostra ao lado de cada gasto lido.
 */
export function ImageImportTray(props: {
  images: TrayImage[];
  max: number;
  busy: boolean;
  /** O que a leitura está fazendo agora ("Lendo imagens 1 a 4 de 12…"). */
  progress: string | null;
  /** Recado da última entrada (ZIP com mais imagens que o limite, por exemplo). */
  notice: string | null;
  aiReady: boolean;
  /** Configuração de IA ainda carregando: nem botão, nem aviso de "sem IA". */
  aiLoading: boolean;
  onToggle: (id: number) => void;
  onRemove: (id: number) => void;
  onClear: () => void;
  onRead: () => void;
  onOpenAiSettings: () => void;
}) {
  const { images, max, busy } = props;
  const selected = images.filter((i) => i.selected);
  const full = selected.length >= max;
  const order = new Map(selected.map((img, i) => [img.id, i + 1]));

  return (
    <div className="image-tray">
      <div className="image-tray-head">
        <span className="image-tray-title">
          <ImagePlus size={15} aria-hidden /> Imagens
        </span>
        <span className={`image-tray-count${full ? ' full' : ''}`}>
          <strong>{selected.length}</strong> de {max} para enviar
          {images.length > selected.length && (
            <span className="muted"> · {images.length} na lista</span>
          )}
        </span>
        <button type="button" className="mini-btn" onClick={props.onClear} disabled={busy}>
          Limpar
        </button>
      </div>

      {props.notice && <p className="image-tray-notice">{props.notice}</p>}
      {full && images.length > selected.length && !props.notice && (
        <p className="image-tray-notice">
          Limite de {max} imagens por envio alcançado. Desmarque uma para escolher outra.
        </p>
      )}

      <ul className="image-grid">
        {images.map((img) => {
          const n = order.get(img.id);
          const blocked = !img.selected && full;
          return (
            <li key={img.id} className={`image-tile${img.selected ? ' selected' : ''}`}>
              <button
                type="button"
                className="image-pick"
                aria-pressed={img.selected}
                aria-label={
                  img.selected
                    ? `Imagem ${n}: ${img.name}. Tocar tira do envio`
                    : blocked
                      ? `${img.name}. Limite de ${max} imagens alcançado`
                      : `${img.name}. Tocar inclui no envio`
                }
                title={blocked ? `Limite de ${max} imagens por envio` : img.name}
                disabled={busy || blocked}
                onClick={() => props.onToggle(img.id)}
              >
                <img src={img.url} alt="" loading="lazy" />
                <span className={`check-box${img.selected ? ' checked' : ''}`} aria-hidden>
                  {img.selected && <Check size={14} aria-hidden />}
                </span>
                {n !== undefined && <span className="image-order">{n}</span>}
              </button>
              <button
                type="button"
                className="image-remove"
                aria-label={`Remover ${img.name}`}
                title="Remover"
                disabled={busy}
                onClick={() => props.onRemove(img.id)}
              >
                <X size={13} aria-hidden />
              </button>
              <span className="image-name">{img.name}</span>
            </li>
          );
        })}
      </ul>

      {props.aiLoading ? null : props.aiReady ? (
        <div className="image-tray-actions">
          <button
            type="button"
            className="btn primary"
            onClick={props.onRead}
            disabled={busy || selected.length === 0}
          >
            <Sparkles size={15} aria-hidden />
            {busy && props.progress
              ? props.progress
              : `Ler ${selected.length} ${selected.length === 1 ? 'imagem' : 'imagens'} com IA`}
          </button>
        </div>
      ) : (
        <p className="image-tray-notice">
          A leitura das imagens é feita pela IA, que ainda não está configurada.{' '}
          <button type="button" className="mini-btn" onClick={props.onOpenAiSettings}>
            configurar IA
          </button>
        </p>
      )}
    </div>
  );
}
