/** Chave de mês no formato YYYY-MM. */
export function monthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function nextMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m, 1); // m já é o próximo mês (0-based)
  return monthKey(d);
}

export function prevMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return monthKey(d);
}

/** Soma (ou subtrai, com n negativo) meses a uma chave YYYY-MM. */
export function addMonthsKey(key: string, n: number): string {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}

/** Quantos meses vão de `from` até `to` (zero no mesmo mês, negativo se `to` vem antes). */
export function monthsBetween(from: string, to: string): number {
  const [y1, m1] = from.split('-').map(Number);
  const [y2, m2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}

const shortMonthFormatter = new Intl.DateTimeFormat('pt-BR', {
  month: 'short',
  year: '2-digit',
});

/** Rótulo curto de mês ("out. de 26" vira "out/26"), para eixo de gráfico. */
export function monthShortLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  const parts = shortMonthFormatter.formatToParts(new Date(y, m - 1, 1));
  const mes = parts.find((p) => p.type === 'month')?.value.replace('.', '') ?? '';
  const ano = parts.find((p) => p.type === 'year')?.value ?? '';
  return `${mes}/${ano}`;
}

/** Hoje é domingo? É quando o app sugere virar a semana. */
export function isSunday(date: Date = new Date()): boolean {
  return date.getDay() === 0;
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
});

export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number);
  const label = monthFormatter.format(new Date(y, m - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const dayFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
});

export function dayLabel(ms: number): string {
  return dayFormatter.format(new Date(ms));
}

/** Dia no formato YYYY-MM-DD, aceito pelo <input type="date">. */
export function dayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Converte YYYY-MM-DD em um Date local. A hora vem do relógio (por padrão, o
 * momento da inclusão) para que lançamentos do mesmo dia mantenham a ordem em
 * que foram criados; o construtor com string seria interpretado como UTC e
 * poderia cair no dia anterior.
 */
export function dateFromDayKey(key: string, time: Date = new Date()): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(
    y,
    m - 1,
    d,
    time.getHours(),
    time.getMinutes(),
    time.getSeconds(),
    time.getMilliseconds(),
  );
}

/** Rótulo curto (dd/mm) de um dia no formato YYYY-MM-DD. */
export function dayKeyLabel(key: string): string {
  return dayLabel(dateFromDayKey(key).getTime());
}

const fullDayFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** Rótulo completo (dd/mm/aaaa) de um dia no formato YYYY-MM-DD. */
export function dayKeyFullLabel(key: string): string {
  return fullDayFormatter.format(dateFromDayKey(key));
}

/**
 * Domingo de Páscoa do ano (algoritmo de Meeus, Jones e Butcher), para achar
 * a Sexta-feira Santa, o único feriado nacional de data móvel.
 */
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

// Feriados nacionais de data fixa (MM-DD). Carnaval e Corpus Christi são
// ponto facultativo, não feriado nacional, e ficam de fora.
const FIXED_HOLIDAYS = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];

/** Feriados nacionais do ano (YYYY-MM-DD): os de data fixa e a Sexta-feira Santa. */
function nationalHolidays(year: number): Set<string> {
  const easter = easterSunday(year);
  const goodFriday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2);
  return new Set([...FIXED_HOLIDAYS.map((md) => `${year}-${md}`), dayKey(goodFriday)]);
}

/** Dia útil: de segunda a sexta, fora dos feriados nacionais. */
export function isBusinessDay(date: Date): boolean {
  const weekday = date.getDay();
  if (weekday === 0 || weekday === 6) return false;
  return !nationalHolidays(date.getFullYear()).has(dayKey(date));
}

/** O n-ésimo dia útil (YYYY-MM-DD) do mês de chave YYYY-MM. */
export function nthBusinessDay(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number);
  const holidays = nationalHolidays(y);
  let found = 0;
  for (let d = 1; d <= 31; d++) {
    const date = new Date(y, m - 1, d);
    if (date.getMonth() !== m - 1) break;
    const weekday = date.getDay();
    if (weekday === 0 || weekday === 6 || holidays.has(dayKey(date))) continue;
    found++;
    if (found === n) return dayKey(date);
  }
  // Nenhum mês tem menos de 19 dias úteis; o último dia só cobre um n absurdo.
  return dayKey(new Date(y, m, 0));
}

/** Dias corridos de `from` até `to` (YYYY-MM-DD); negativo se `to` vem antes. */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  // Em UTC, a conta não sofre com dia de 23 ou 25 horas.
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}
