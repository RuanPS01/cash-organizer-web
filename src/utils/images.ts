/**
 * Imagens de gastos (print da fatura no app do banco, comprovante de Pix,
 * cupom fiscal, foto de uma conta) preparadas para a IA ler: reduzidas no
 * próprio navegador para JPEG de no máximo 1600 px no lado maior.
 *
 * A redução acontece assim que a imagem entra na bandeja, e não no envio: a
 * foto do celular tem de 3 a 8 MB, e guardar dezenas delas em memória até o
 * envio pesaria no aparelho. Reduzida, cada uma fica com algumas centenas de
 * KB, e é esse arquivo que a miniatura mostra e que vai para a IA. 1600 px
 * ainda deixa legível a letra miúda de um cupom fiscal, e passa longe do
 * limite de tamanho por imagem dos quatro provedores.
 *
 * Sem React e sem Firestore: só as APIs de imagem do navegador
 * (`createImageBitmap` e canvas). Ver docs/11-importacao-e-ia.md.
 */
import { isZip, listZipNames, readZip } from './zip';

/** Imagens lidas pela IA em um envio. */
export const MAX_IMAGES_PER_READ = 20;
/**
 * Imagens na bandeja (selecionadas ou não). O ZIP pode trazer mais que o
 * envio; a bandeja guarda até este número para o usuário escolher.
 */
export const MAX_TRAY_IMAGES = 100;
/** Uma foto de celular passa longe disso; o teto barra o anexo errado. */
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
/** ZIP de imagens: muitas fotos sem redução, ainda dentro do que a aba aguenta. */
export const MAX_IMAGE_ZIP_BYTES = 150 * 1024 * 1024;

const MAX_SIDE = 1600;
const JPEG_QUALITY = 0.82;

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
};

/** Falha de leitura de uma imagem, com mensagem pronta para a tela. */
export class ImageError extends Error {}

/** Nome sem as pastas ("fotos/dez/IMG_1.jpg" vira "IMG_1.jpg"). */
export function baseName(name: string): string {
  return name.split('/').pop() || name;
}

/**
 * Nome de arquivo de imagem. Fica de fora o lixo que o macOS põe no ZIP
 * (`__MACOSX/` e os `._nome.jpg`), que tem a extensão mas não é imagem.
 */
export function isImageName(name: string): boolean {
  if (name.startsWith('__MACOSX/') || baseName(name).startsWith('.')) return false;
  return IMAGE_EXT.test(name);
}

/** Arquivo anexado é imagem? O tipo do navegador vem vazio para HEIC em alguns sistemas. */
export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || isImageName(file.name);
}

function mimeOf(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

/** O que há dentro do ZIP: fatura em CSV, imagens de gastos ou nada útil. */
export function zipContent(bytes: Uint8Array): 'csv' | 'images' | 'none' {
  if (!isZip(bytes)) return 'none';
  const names = listZipNames(bytes);
  if (names.some((n) => /\.csv$/i.test(n))) return 'csv';
  if (names.some(isImageName)) return 'images';
  return 'none';
}

/**
 * As imagens do ZIP, na ordem dele, ainda sem redução. A senha só é usada se
 * o ZIP for protegido; sem ela, `readZip` lança `ZipError` do tipo `password`.
 */
export async function readZipImages(
  bytes: Uint8Array,
  password?: string,
): Promise<{ name: string; blob: Blob }[]> {
  const entries = await readZip(bytes, isImageName, password);
  return entries.map((e) => ({
    name: baseName(e.name),
    // Cópia para um ArrayBuffer próprio: o Blob não aceita a fatia de um
    // buffer compartilhado em todos os navegadores.
    blob: new Blob([e.bytes.slice()], { type: mimeOf(e.name) }),
  }));
}

/**
 * Reduz a imagem para JPEG de no máximo 1600 px no lado maior, respeitando a
 * rotação da foto (EXIF). O fundo branco evita que o transparente de um PNG
 * vire preto no JPEG, o que apagaria o texto escuro de um print.
 */
export async function shrinkImage(source: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  } catch {
    throw new ImageError('o navegador não abre este formato (HEIC, por exemplo). Envie em JPG ou PNG.');
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ImageError('o navegador não conseguiu preparar a imagem.');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) throw new ImageError('o navegador não conseguiu preparar a imagem.');
    return { blob, width, height };
  } finally {
    bitmap.close();
  }
}

/** Conteúdo do arquivo em base64, sem o prefixo `data:`, que é como os provedores recebem. */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new ImageError('Não foi possível ler a imagem.'));
    reader.readAsDataURL(blob);
  });
}
