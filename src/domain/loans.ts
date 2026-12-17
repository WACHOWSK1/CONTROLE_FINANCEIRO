import type {
  BasisPoints,
  Centavos,
  ConfiguracaoFolha,
  EmprestimoConsignado,
  PropostaEmprestimo,
} from './types';
import { arredondarCentavos, bpParaFator } from './money';

export interface SimulacaoFolhaConsignado {
  liquidoAntesConsignadoCentavos: Centavos;
  parcelaAtualCentavos: Centavos;
  liquidoRealAtualCentavos: Centavos;
  parcelaSimuladaCentavos: Centavos;
  liquidoHipoteticoCentavos: Centavos;
  economiaMensalCentavos: Centavos;
  comprometimentoAtualPct: number;
  comprometimentoSimuladoPct: number;
}

/**
 * Simulates a new payroll loan installment WITHOUT touching real payroll or statement (Test 4).
 */
export function simularFolhaComNovaParcela(
  folha: ConfiguracaoFolha,
  parcelaAtualCentavos: Centavos,
  novaParcelaCentavos: Centavos,
): SimulacaoFolhaConsignado {
  const liquidoAntes = folha.liquidoAntesConsignadoCentavos;
  const liquidoHipotetico = Math.max(0, liquidoAntes - novaParcelaCentavos);
  const economiaMensal = parcelaAtualCentavos - novaParcelaCentavos;

  return {
    liquidoAntesConsignadoCentavos: liquidoAntes,
    parcelaAtualCentavos,
    liquidoRealAtualCentavos: folha.liquidoCreditadoCentavos,
    parcelaSimuladaCentavos: novaParcelaCentavos,
    liquidoHipoteticoCentavos: liquidoHipotetico,
    economiaMensalCentavos: economiaMensal,
    comprometimentoAtualPct:
      liquidoAntes > 0 ? Math.round((parcelaAtualCentavos / liquidoAntes) * 1000) / 10 : 0,
    comprometimentoSimuladoPct:
      liquidoAntes > 0 ? Math.round((novaParcelaCentavos / liquidoAntes) * 1000) / 10 : 0,
  };
}

// ============================================================================
// Price Amortization Engine (Acceptance Test 15)
// ============================================================================

export interface LinhaCronogramaPrice {
  mes: number;
  saldoInicialCentavos: Centavos;
  jurosCentavos: Centavos;
  prestacaoObrigatoriaCentavos: Centavos;
  extraAplicadoCentavos: Centavos;
  desembolsoTotalCentavos: Centavos;
  amortizacaoTotalCentavos: Centavos;
  saldoFinalCentavos: Centavos;
}

export interface OpcoesSimulacaoPrice {
  extraMensalCentavos?: Centavos;
  /** 1-based month index when voluntary extra amortization starts (default: 1) */
  mesInicioExtra?: number;
  /** Optional 1-based month indices where voluntary extra is paused */
  mesesPausaExtra?: number[];
  /** Whether extra payment reduces term ('prazo') or keeps term & recalculates payment ('prestacao') */
  modoAmortizacao?: 'prazo' | 'prestacao';
}

export interface ResultadoSimulacaoPrice {
  saldoInicialCentavos: Centavos;
  taxaMensalBp: BasisPoints;
  prazoOriginalMeses: number;
  prestacaoObrigatoriaCentavos: Centavos;
  desembolsoMensalComExtraCentavos: Centavos;
  mesesAteQuitar: number;
  mesesEconomizados: number;
  totalJurosCentavos: Centavos;
  totalNominalPagoCentavos: Centavos;
  totalNominalReferenciaSemExtraCentavos: Centavos;
  economiaNominalCentavos: Centavos;
  toleranciaArredondamentoCentavos: Centavos;
  cronograma: LinhaCronogramaPrice[];
}

/**
 * Exact theoretical monthly payment under Price system:
 * P = B * i / [1 - (1 + i)^(-n)], or B / n when i = 0.
 * Uses floating-point IEEE-754 double precision for compound factor, rounded explicitly to centavos.
 */
export function calcularPrestacaoPrice(
  saldoCentavos: Centavos,
  taxaMensalBp: BasisPoints,
  prazoMeses: number,
): Centavos {
  if (saldoCentavos <= 0 || prazoMeses <= 0) return 0;
  if (taxaMensalBp <= 0) {
    return arredondarCentavos(saldoCentavos / prazoMeses);
  }
  const i = bpParaFator(taxaMensalBp);
  const fator = 1 - Math.pow(1 + i, -prazoMeses);
  const prestacao = (saldoCentavos * i) / fator;
  return arredondarCentavos(prestacao);
}

/**
 * Simulates a Price loan schedule with optional voluntary extra amortization,
 * starting month, pause months, and exact final-installment adjustment.
 */
export function simularEmprestimoPrice(
  saldoCentavos: Centavos,
  taxaMensalBp: BasisPoints,
  prazoMeses: number,
  opcoes: OpcoesSimulacaoPrice = {},
): ResultadoSimulacaoPrice {
  const extraMensal = Math.max(0, opcoes.extraMensalCentavos ?? 0);
  const mesInicioExtra = Math.max(1, opcoes.mesInicioExtra ?? 1);
  const pausas = new Set(opcoes.mesesPausaExtra ?? []);
  const modo = opcoes.modoAmortizacao ?? 'prazo';

  // Baseline without extra for exact savings comparison
  const referencia =
    extraMensal > 0
      ? simularInternoPrice(saldoCentavos, taxaMensalBp, prazoMeses, 0, 1, new Set(), 'prazo')
      : null;

  const simulado = simularInternoPrice(
    saldoCentavos,
    taxaMensalBp,
    prazoMeses,
    extraMensal,
    mesInicioExtra,
    pausas,
    modo,
  );

  const totalRef = referencia ? referencia.totalNominalPagoCentavos : simulado.totalNominalPagoCentavos;
  const mesesRef = referencia ? referencia.mesesAteQuitar : simulado.mesesAteQuitar;

  return {
    saldoInicialCentavos: saldoCentavos,
    taxaMensalBp,
    prazoOriginalMeses: prazoMeses,
    prestacaoObrigatoriaCentavos: simulado.prestacaoBaseCentavos,
    desembolsoMensalComExtraCentavos: simulado.prestacaoBaseCentavos + extraMensal,
    mesesAteQuitar: simulado.mesesAteQuitar,
    mesesEconomizados: Math.max(0, mesesRef - simulado.mesesAteQuitar),
    totalJurosCentavos: simulado.totalJurosCentavos,
    totalNominalPagoCentavos: simulado.totalNominalPagoCentavos,
    totalNominalReferenciaSemExtraCentavos: totalRef,
    economiaNominalCentavos: Math.max(0, totalRef - simulado.totalNominalPagoCentavos),
    toleranciaArredondamentoCentavos: 1,
    cronograma: simulado.cronograma,
  };
}

function simularInternoPrice(
  saldoCentavos: Centavos,
  taxaMensalBp: BasisPoints,
  prazoMeses: number,
  extraMensal: Centavos,
  mesInicioExtra: number,
  pausas: Set<number>,
  modo: 'prazo' | 'prestacao',
) {
  if (saldoCentavos <= 0 || prazoMeses <= 0) {
    return {
      prestacaoBaseCentavos: 0,
      mesesAteQuitar: 0,
      totalJurosCentavos: 0,
      totalNominalPagoCentavos: 0,
      cronograma: [] as LinhaCronogramaPrice[],
    };
  }

  const i = bpParaFator(taxaMensalBp);
  const prestacaoBase = calcularPrestacaoPrice(saldoCentavos, taxaMensalBp, prazoMeses);
  let prestacaoAtual = prestacaoBase;
  let saldo = saldoCentavos;
  let totalJuros = 0;
  let totalPago = 0;
  const cronograma: LinhaCronogramaPrice[] = [];

  // Safety bound prevents infinite loop if rate exceeds payment
  const maxIter = Math.max(prazoMeses + 12, 600);
  let extraAplicadoTotal = 0;

  for (let mes = 1; mes <= maxIter && saldo > 0; mes++) {
    const juros = taxaMensalBp > 0 ? arredondarCentavos(saldo * i) : 0;
    const saldoComJuros = saldo + juros;

    // On the exact original last month (when no term-reducing extra ran), settle final rounding remainder cleanly
    let obrigatoria: Centavos;
    if (mes === prazoMeses && (extraAplicadoTotal === 0 || modo === 'prestacao')) {
      obrigatoria = saldoComJuros;
    } else {
      obrigatoria = Math.min(prestacaoAtual, saldoComJuros);
    }

    const restanteAposObrigatoria = saldoComJuros - obrigatoria;
    const extraElegivel =
      extraMensal > 0 && mes >= mesInicioExtra && !pausas.has(mes) && restanteAposObrigatoria > 0;
    const extraAplicado = extraElegivel ? Math.min(extraMensal, restanteAposObrigatoria) : 0;
    extraAplicadoTotal += extraAplicado;

    const desembolsoTotal = obrigatoria + extraAplicado;
    const amortizacaoTotal = desembolsoTotal - juros;
    const saldoFinal = Math.max(0, saldo - amortizacaoTotal);

    totalJuros += juros;
    totalPago += desembolsoTotal;

    cronograma.push({
      mes,
      saldoInicialCentavos: saldo,
      jurosCentavos: juros,
      prestacaoObrigatoriaCentavos: obrigatoria,
      extraAplicadoCentavos: extraAplicado,
      desembolsoTotalCentavos: desembolsoTotal,
      amortizacaoTotalCentavos: amortizacaoTotal,
      saldoFinalCentavos: saldoFinal,
    });

    saldo = saldoFinal;

    // In 'prestacao' mode, recalculate mandatory installment over remaining term after extra principal reduction
    if (modo === 'prestacao' && extraAplicado > 0 && saldo > 0) {
      const mesesRestantes = prazoMeses - mes;
      if (mesesRestantes > 0) {
        prestacaoAtual = calcularPrestacaoPrice(saldo, taxaMensalBp, mesesRestantes);
      }
    }
  }

  return {
    prestacaoBaseCentavos: prestacaoBase,
    mesesAteQuitar: cronograma.length,
    totalJurosCentavos: totalJuros,
    totalNominalPagoCentavos: totalPago,
    cronograma,
  };
}

// ============================================================================
// Proposals Comparison Matrix
// ============================================================================

export interface AlertaProposta {
  codigo:
    | 'troco'
    | 'prazo_maior'
    | 'modalidade_diferente'
    | 'cobranca_adicional'
    | 'primeira_prestacao_diferida'
    | 'dados_insuficientes'
    | 'data_base_diferente'
    | 'cet_maior';
  mensagem: string;
}

export interface ComparacaoProposta {
  propostaId: string;
  instituicao: string;
  tipo: 'contraproposta' | 'portabilidade';
  parcelaPropostaCentavos: Centavos;
  economiaMensalCentavos: Centavos;
  prazoPropostaMeses: number;
  mudancaPrazoMeses: number | null;
  totalNominalRestanteContratoCentavos: Centavos | null;
  totalNominalPropostaComCustosAParteCentavos: Centavos;
  diferencaTotalNominalCentavos: Centavos | null;
  custosPagosAParteCentavos: Centavos;
  cetAnualBp: BasisPoints;
  alertas: AlertaProposta[];
  vantajosa: boolean;
}

/**
 * Compares saved proposals against the current contract.
 * - Costs financed inside the loan are already inside the installments.
 * - Separate/upfront costs (`custosPagosAParteCentavos`) are added ONCE.
 * - Never alters real payroll or bank statement.
 */
export function compararPropostasConsignado(
  contrato: EmprestimoConsignado,
  propostas: PropostaEmprestimo[],
): ComparacaoProposta[] {
  const ultimoDDC =
    contrato.ddcs.length > 0
      ? [...contrato.ddcs].sort((a, b) => b.dataBase.localeCompare(a.dataBase))[0]
      : null;

  const prazoRestanteContrato = ultimoDDC?.prazoRestanteMeses ?? contrato.prazoRestanteMeses;
  const dataBaseContrato = ultimoDDC?.dataBase ?? contrato.dataBaseDDC;
  const totalRestanteContrato =
    prazoRestanteContrato !== null ? contrato.parcelaCentavos * prazoRestanteContrato : null;

  return propostas.map((prop) => {
    const alertas: AlertaProposta[] = [];

    if (prop.incluiTroco) {
      alertas.push({
        codigo: 'troco',
        mensagem: 'Inclui troco (aumenta o principal da dívida).',
      });
    }
    if (!prop.mesmaModalidade) {
      alertas.push({
        codigo: 'modalidade_diferente',
        mensagem: 'Modalidade diferente do contrato atual.',
      });
    }
    if (prop.cobrancaAdicional || prop.custosPagosAParteCentavos > 0) {
      alertas.push({
        codigo: 'cobranca_adicional',
        mensagem: 'Possui cobrança adicional ou custo pago à parte.',
      });
    }
    if (prop.primeiraPrestacaoDiferida) {
      alertas.push({
        codigo: 'primeira_prestacao_diferida',
        mensagem: 'Primeira prestação diferida (carência pode elevar juros acumulados).',
      });
    }
    if (prazoRestanteContrato === null || dataBaseContrato === null) {
      alertas.push({
        codigo: 'dados_insuficientes',
        mensagem: 'Falta DDC atualizado do contrato atual para comparação exata.',
      });
    } else {
      if (prop.prazoMeses > prazoRestanteContrato) {
        alertas.push({
          codigo: 'prazo_maior',
          mensagem: `Amplia o prazo em ${prop.prazoMeses - prazoRestanteContrato} mês(es) — pode aliviar parcela custando mais no total.`,
        });
      }
      if (prop.dataBase !== dataBaseContrato) {
        alertas.push({
          codigo: 'data_base_diferente',
          mensagem: 'Data-base da proposta difere da data-base do DDC.',
        });
      }
    }
    if (contrato.cetAnualBp !== null && prop.cetAnualBp > contrato.cetAnualBp) {
      alertas.push({
        codigo: 'cet_maior',
        mensagem: 'CET anual superior ao do contrato atual.',
      });
    }

    const totalPrestacoesProposta =
      prop.totalRemanescenteCentavos ?? prop.parcelaCentavos * prop.prazoMeses;
    const totalPropostaComCustosAParte = totalPrestacoesProposta + prop.custosPagosAParteCentavos;

    const economiaMensal = contrato.parcelaCentavos - prop.parcelaCentavos;
    const mudancaPrazo =
      prazoRestanteContrato !== null ? prop.prazoMeses - prazoRestanteContrato : null;
    const diferencaTotalNominal =
      totalRestanteContrato !== null
        ? totalPropostaComCustosAParte - totalRestanteContrato
        : null;

    const vantajosa =
      economiaMensal >= 0 &&
      diferencaTotalNominal !== null &&
      diferencaTotalNominal < 0 &&
      mudancaPrazo !== null &&
      mudancaPrazo <= 0 &&
      (contrato.cetAnualBp === null || prop.cetAnualBp <= contrato.cetAnualBp) &&
      !prop.primeiraPrestacaoDiferida &&
      dataBaseContrato !== null &&
      prop.dataBase === dataBaseContrato &&
      !prop.incluiTroco &&
      prop.mesmaModalidade;

    return {
      propostaId: prop.id,
      instituicao: prop.instituicao,
      tipo: prop.tipo,
      parcelaPropostaCentavos: prop.parcelaCentavos,
      economiaMensalCentavos: economiaMensal,
      prazoPropostaMeses: prop.prazoMeses,
      mudancaPrazoMeses: mudancaPrazo,
      totalNominalRestanteContratoCentavos: totalRestanteContrato,
      totalNominalPropostaComCustosAParteCentavos: totalPropostaComCustosAParte,
      diferencaTotalNominalCentavos: diferencaTotalNominal,
      custosPagosAParteCentavos: prop.custosPagosAParteCentavos,
      cetAnualBp: prop.cetAnualBp,
      alertas,
      vantajosa,
    };
  });
}
