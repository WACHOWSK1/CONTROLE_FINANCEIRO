import type { BasisPoints, Centavos } from './types';

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const brlNumberFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function isSafeCentavos(value: unknown): value is Centavos {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/** Explicit half-away-from-zero monetary rounding to integer centavos. */
export function arredondarCentavos(valorEmCentavosFloat: number): Centavos {
  if (!Number.isFinite(valorEmCentavosFloat)) return 0;
  const sign = valorEmCentavosFloat < 0 ? -1 : 1;
  const res = sign * Math.floor(Math.abs(valorEmCentavosFloat) + 0.5 + 1e-9);
  return res === 0 ? 0 : res;
}

/** Converts reais float to exact integer centavos safely. */
export function reaisParaCentavos(reais: number): Centavos {
  return arredondarCentavos(reais * 100);
}

/**
 * Parses Brazilian user input such as "1.234,56", "1234,56", "-600,00", "R$ 50", "99.90".
 * Returns null if input cannot be safely parsed.
 */
export function parseBRLParaCentavos(input: string): Centavos | null {
  const cleaned = input
    .trim()
    .replace(/R\$/gi, '')
    .replace(/\s+/g, '')
    .replace(/\u2212/g, '-'); // Unicode minus sign

  if (!cleaned) return null;

  const negative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');
  if (!unsigned) return null;

  let normalized: string;
  if (unsigned.includes(',') && unsigned.includes('.')) {
    // e.g. 1.234,56 -> remove thousand separators, replace decimal comma
    const lastComma = unsigned.lastIndexOf(',');
    const lastDot = unsigned.lastIndexOf('.');
    if (lastComma > lastDot) {
      const parts = unsigned.split(',');
      if (parts.length !== 2 || parts[1].length > 2) return null;
      if (!/^\d{1,3}(\.\d{3})+$/.test(parts[0])) return null;
      normalized = `${parts[0].replace(/\./g, '')}.${parts[1]}`;
    } else {
      const parts = unsigned.split('.');
      if (parts.length !== 2 || parts[1].length > 2) return null;
      if (!/^\d{1,3}(,\d{3})+$/.test(parts[0])) return null;
      normalized = `${parts[0].replace(/,/g, '')}.${parts[1]}`;
    }
  } else if (unsigned.includes(',')) {
    const parts = unsigned.split(',');
    if (parts.length > 2) return null;
    if (parts[1].length > 2) return null;
    normalized = `${parts[0]}.${parts[1]}`;
  } else if (unsigned.includes('.')) {
    const parts = unsigned.split('.');
    if (parts.length > 2) {
      // Multiple dots: thousand separators like 1.000.000
      if (parts[0].length >= 1 && parts[0].length <= 3 && !parts[0].startsWith('0') && parts.slice(1).every((p) => p.length === 3)) {
        normalized = parts.join('');
      } else {
        return null;
      }
    } else if (parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3 && !parts[0].startsWith('0')) {
      // Ambiguous Brazilian thousand separator like "1.500" -> 1500 (never "0.500")
      normalized = parts.join('');
    } else if (parts[1].length <= 2) {
      normalized = unsigned;
    } else {
      return null;
    }
  } else {
    normalized = unsigned;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;

  const centavos = arredondarCentavos(num * 100);
  if (!Number.isSafeInteger(centavos)) return null;
  const out = negative ? -centavos : centavos;
  return out === 0 ? 0 : out;
}

export interface FormatBRLOptions {
  privacidade?: boolean;
  mostrarSinal?: boolean;
  semSimbolo?: boolean;
}

export function formatBRL(
  centavos: Centavos | null | undefined,
  options: FormatBRLOptions = {},
): string {
  if (centavos === null || centavos === undefined) return 'A informar';
  if (options.privacidade) return options.semSimbolo ? '•••••' : 'R$ •••••';

  const absReais = Math.abs(centavos) / 100;
  const formatted = options.semSimbolo
    ? brlNumberFormatter.format(absReais)
    : brlFormatter.format(absReais);

  if (centavos < 0) {
    return `\u2212${formatted}`;
  }
  if (centavos > 0 && options.mostrarSinal) {
    return `+${formatted}`;
  }
  return formatted;
}

/** Converts integer basis points (100 bp = 1,00%) to decimal monthly factor (145 bp -> 0.0145). */
export function bpParaFator(bp: BasisPoints): number {
  return bp / 10000;
}

/** Formats basis points in Brazilian percentage format (185 -> "1,85%"). */
export function formatBP(bp: BasisPoints | null | undefined, sufixo = ''): string {
  if (bp === null || bp === undefined) return 'A informar';
  const pct = (bp / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${pct}%${sufixo ? ` ${sufixo}` : ''}`;
}

/**
 * Splits a total amount in centavos into N exact installments whose sum equals totalCentavos.
 * Any remainder centavos are distributed across the FIRST installments (Acceptance Test 7).
 * Example: distribuirParcelas(10000, 3) => [3334, 3333, 3333].
 */
export function distribuirParcelas(totalCentavos: Centavos, quantidade: number): Centavos[] {
  if (!Number.isSafeInteger(totalCentavos)) {
    throw new Error('Valor total deve ser um inteiro seguro em centavos.');
  }
  if (!Number.isInteger(quantidade) || quantidade < 1) {
    throw new Error('Quantidade de parcelas deve ser um inteiro positivo.');
  }

  const sign = totalCentavos < 0 ? -1 : 1;
  const absTotal = Math.abs(totalCentavos);
  const base = Math.floor(absTotal / quantidade);
  const resto = absTotal % quantidade;

  const resultado: Centavos[] = [];
  for (let i = 0; i < quantidade; i++) {
    const valor = base + (i < resto ? 1 : 0);
    resultado.push(sign * valor);
  }
  return resultado;
}

/** Formats centavos cleanly for input editing without currency symbol (e.g. 12345 -> "123,45"). */
export function centavosParaInput(centavos: Centavos | null | undefined): string {
  if (centavos === null || centavos === undefined) return '';
  return (centavos / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Parses Brazilian/international percentage input (e.g. "1,85%", "12.5", "1.000,50")
 * into a finite number, or returns null when empty/invalid.
 */
export function parsePercentualBR(input: string): number | null {
  const cleaned = input
    .trim()
    .replace(/%/g, '')
    .replace(/\s+/g, '')
    .replace(/\u2212/g, '-');
  if (!cleaned) return null;

  const negative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');
  if (!unsigned) return null;

  let normalized: string;
  if (unsigned.includes(',') && unsigned.includes('.')) {
    const lastComma = unsigned.lastIndexOf(',');
    const lastDot = unsigned.lastIndexOf('.');
    if (lastComma > lastDot) {
      normalized = unsigned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = unsigned.replace(/,/g, '');
    }
  } else if (unsigned.includes(',')) {
    if (unsigned.split(',').length > 2) return null;
    normalized = unsigned.replace(',', '.');
  } else {
    if (unsigned.split('.').length > 2) return null;
    normalized = unsigned;
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  const out = negative ? -num : num;
  return out === 0 ? 0 : out;
}

/**
 * Masks any BRL currency amount embedded inside prose strings when Privacy Mode is active
 * (e.g. "Faltam R$ 50,00" -> "Faltam R$ •••••").
 */
export function mascararTextoSePrivado(texto: string, privacidade: boolean): string {
  if (!privacidade) return texto;
  return texto.replace(/(?:[+\-\u2212]\s*)?R\$\s*(?:[+\-\u2212]\s*)?\d+(?:\.\d{3})*(?:,\d+)?/g, 'R$ •••••');
}
