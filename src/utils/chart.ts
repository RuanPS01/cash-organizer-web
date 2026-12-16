/**
 * Contas dos gráficos desenhados à mão (projeção do planejamento e análise de
 * IA): passo do eixo e coordenada curta do SVG.
 */

/** Passo "redondo" do eixo (1, 2, 2,5 ou 5 vezes uma potência de 10). */
export function niceStep(raw: number): number {
  if (raw <= 0) return 1;
  const potencia = 10 ** Math.floor(Math.log10(raw));
  const f = raw / potencia;
  const redondo = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return redondo * potencia;
}

/** Arredonda a coordenada em duas casas, só para o atributo do SVG ficar curto. */
export function coord(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Topo do eixo e as marcas, com cerca de quatro divisões. */
export function axisTicks(max: number): { top: number; ticks: number[] } {
  const step = niceStep(Math.max(max, 1) / 4);
  const top = Math.ceil(Math.max(max, 1) / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { top, ticks };
}
