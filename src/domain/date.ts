import type { Competencia, DataCivil } from './types';

const REGEX_DATA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
const REGEX_COMPETENCIA = /^(\d{4})-(\d{2})$/;

const MESES_CURTOS = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

const MESES_LONGOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export function ehAnoBissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

export function diasNoMes(ano: number, mes: number): number {
  if (mes < 1 || mes > 12) return 0;
  if (mes === 2) return ehAnoBissexto(ano) ? 29 : 28;
  if ([4, 6, 9, 11].includes(mes)) return 30;
  return 31;
}

export function validarDataCivil(valor: unknown): valor is DataCivil {
  if (typeof valor !== 'string') return false;
  const m = REGEX_DATA_CIVIL.exec(valor);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (ano < 1900 || ano > 2200) return false;
  if (mes < 1 || mes > 12) return false;
  const maxDia = diasNoMes(ano, mes);
  return dia >= 1 && dia <= maxDia;
}

export function validarCompetencia(valor: unknown): valor is Competencia {
  if (typeof valor !== 'string') return false;
  const m = REGEX_COMPETENCIA.exec(valor);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  return ano >= 1900 && ano <= 2200 && mes >= 1 && mes <= 12;
}

/** Returns today's civil date in America/Sao_Paulo without UTC shift. */
export function hojeSaoPaulo(agora: Date = new Date()): DataCivil {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(agora);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function extrairCompetencia(data: DataCivil): Competencia {
  return data.slice(0, 7);
}

export function extrairDia(data: DataCivil): number {
  return Number(data.slice(8, 10));
}

export function parsearCompetencia(comp: Competencia): { ano: number; mes: number } {
  return {
    ano: Number(comp.slice(0, 4)),
    mes: Number(comp.slice(5, 7)),
  };
}

export function criarCompetencia(ano: number, mes: number): Competencia {
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}`;
}

export function adicionarMeses(comp: Competencia, delta: number): Competencia {
  const { ano, mes } = parsearCompetencia(comp);
  const totalMeses = ano * 12 + (mes - 1) + delta;
  const novoAno = Math.floor(totalMeses / 12);
  const novoMes = (totalMeses % 12 + 12) % 12 + 1;
  return criarCompetencia(novoAno, novoMes);
}

export function diferencaMeses(inicio: Competencia, fim: Competencia): number {
  const a = parsearCompetencia(inicio);
  const b = parsearCompetencia(fim);
  return (b.ano - a.ano) * 12 + (b.mes - a.mes);
}

/** Resolves a day of month into a civil date, clamping to the last valid day of the month. */
export function resolverDiaNoMes(comp: Competencia, dia: number): DataCivil {
  const { ano, mes } = parsearCompetencia(comp);
  const max = diasNoMes(ano, mes);
  const clamped = Math.max(1, Math.min(Math.trunc(dia), max));
  return `${comp}-${String(clamped).padStart(2, '0')}`;
}

export function ultimoDiaDoMes(comp: Competencia): DataCivil {
  const { ano, mes } = parsearCompetencia(comp);
  return `${comp}-${String(diasNoMes(ano, mes)).padStart(2, '0')}`;
}

export function primeiroDiaDoMes(comp: Competencia): DataCivil {
  return `${comp}-01`;
}

export function compararDatas(a: DataCivil, b: DataCivil): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compararCompetencias(a: Competencia, b: Competencia): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Civil day difference (b - a) using pure UTC midnight arithmetic on validated YYYY-MM-DD strings. */
export function diferencaDias(inicio: DataCivil, fim: DataCivil): number {
  const [y1, m1, d1] = inicio.split('-').map(Number);
  const [y2, m2, d2] = fim.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function adicionarDias(data: DataCivil, delta: number): DataCivil {
  const [y, m, d] = data.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatarDataBR(data: DataCivil | null | undefined): string {
  if (!data || !validarDataCivil(data)) return 'Sem data';
  const [y, m, d] = data.split('-');
  return `${d}/${m}/${y}`;
}

export function formatarDataCurtaBR(data: DataCivil | null | undefined): string {
  if (!data || !validarDataCivil(data)) return 'Sem data';
  const [, m, d] = data.split('-');
  return `${d}/${m}`;
}

export function formatarCompetenciaBR(comp: Competencia | null | undefined, curto = false): string {
  if (!comp || !validarCompetencia(comp)) return 'Mês indefinido';
  const { ano, mes } = parsearCompetencia(comp);
  return curto ? `${MESES_CURTOS[mes - 1]}/${ano}` : `${MESES_LONGOS[mes - 1]} de ${ano}`;
}

export function listarCompetencias(inicio: Competencia, quantidade: number): Competencia[] {
  const lista: Competencia[] = [];
  for (let i = 0; i < quantidade; i++) {
    lista.push(adicionarMeses(inicio, i));
  }
  return lista;
}

/**
 * Converts an ISO timestamp string into a civil date in America/Sao_Paulo timezone,
 * preventing post-21:00 BRT dates from showing as tomorrow via UTC `.slice(0, 10)`.
 */
export function isoParaDataCivilSaoPaulo(iso: string | null | undefined): DataCivil | null {
  if (!iso || typeof iso !== 'string') return null;
  if (validarDataCivil(iso)) return iso;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return hojeSaoPaulo(parsed);
}

/**
 * Suggests first invoice due competence for a credit card purchase given closing day & due day.
 * If closing day is unknown or purchase date is invalid, returns null (caller asks user explicitly).
 */
export function sugerirPrimeiraFaturaCompra(
  dataCompra: DataCivil,
  diaFechamento: number | null,
  diaVencimento: number | null,
): Competencia | null {
  if (diaFechamento === null || !validarDataCivil(dataCompra)) return null;
  const compCompra = extrairCompetencia(dataCompra);
  const { ano, mes } = parsearCompetencia(compCompra);
  const diaCompra = extrairDia(dataCompra);
  const diaFechamentoEfetivo = Math.min(diaFechamento, diasNoMes(ano, mes));

  // If purchase is strictly before closing day, enters current cycle; on or after closing day -> next cycle.
  const cicloFechamento = diaCompra < diaFechamentoEfetivo ? compCompra : adicionarMeses(compCompra, 1);

  // If due day <= closing day, the invoice closing in month M is due in M+1.
  if (diaVencimento !== null && diaVencimento <= diaFechamento) {
    return adicionarMeses(cicloFechamento, 1);
  }
  return cicloFechamento;
}
