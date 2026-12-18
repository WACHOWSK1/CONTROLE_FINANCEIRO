import type {
  CartaoCredito,
  Centavos,
  Competencia,
  DataCivil,
  EstadoCobertura,
  ParcelamentoObservado,
  RecorrenciaCartao,
  StatusFatura,
} from './types';
import { adicionarMeses, compararCompetencias, resolverDiaNoMes } from './date';

export interface ParcelaObservadaGerada {
  chave: string; // `${cartaoId}:${parcelamentoId}:${numeroParcela}`
  parcelamentoId: string;
  estabelecimento: string;
  numeroParcela: number;
  quantidadeOriginal: number;
  mesVencimento: Competencia;
  valorCentavos: Centavos;
  estimativa: boolean;
  cobertura: EstadoCobertura;
  dataLancamento: DataCivil | null;
  diaPrevistoLancamento: number | null;
}

export interface ItemFaturaDetalhado {
  chave: string;
  origem: 'recorrencia' | 'parcelamento_observado' | 'compra_nova' | 'estorno';
  tipo: 'assinatura' | 'seguro' | 'parcela' | 'compra_avista' | 'estorno';
  titulo: string;
  valorCentavos: Centavos; // negative for refunds
  cobertura: EstadoCobertura;
  estimativa: boolean;
  dataLancamento: DataCivil | null;
  diaIndicativo: number | null;
  entidadeId: string;
  numeroParcela?: number;
  totalParcelas?: number;
  categoriaId?: string | null;
  observacao?: string | null;
}

export interface ResumoFaturaMes {
  cartaoId: string;
  cartaoNome: string;
  mesVencimento: Competencia;
  status: StatusFatura;
  modoCalculo: 'fechada' | 'referencia' | 'media' | 'incompleta';
  incompleta: boolean;
  mensagemIncompleta: string | null;
  dataFechamento: DataCivil | null;
  dataVencimento: DataCivil | null;
  dataConferenciaReferencia: DataCivil | null;

  totalReferenciaCentavos: Centavos | null;
  totalFechadoCentavos: Centavos | null;
  mediaMensalCentavos: Centavos | null;

  /** Known floor from active recurrences, anchored installments and purchases (net of refunds) */
  pisoConhecidoCentavos: Centavos;
  /** Minimum forecast (includes only confirmed missing items) */
  totalMinimoCentavos: Centavos;
  /** Prudent forecast (also reserves 'a_conferir' items) */
  totalPrudenteCentavos: Centavos;
  /** Effective total according to chosen hypothesis ('prudente' | 'minima') */
  totalSelecionadoCentavos: Centavos;
  /** Remaining room inside average (only meaningful when modoCalculo === 'media') */
  espacoRestanteMediaCentavos: Centavos | null;

  // Breakdown buckets
  subtotais: {
    lancadoBancoCentavos: Centavos;
    assinaturasCentavos: Centavos;
    seguroCentavos: Centavos;
    parcelasCentavos: Centavos;
    comprasAVistaCentavos: Centavos;
    estornosCentavos: Centavos;
    aLancarConfirmadoCentavos: Centavos;
    aConferirCentavos: Centavos;
  };

  itens: ItemFaturaDetalhado[];
  candidatasAConfirmar: RecorrenciaCartao[];
  filaRevisaoParcelas: ParcelamentoObservado[];

  // Payment & reconciliation state
  totalPagoCentavos: Centavos;
  saldoPendenteCentavos: Centavos;
  creditoAFavorCentavos: Centavos;
  divergenciaFechamentoCentavos: Centavos;
  encargosParcialPendentes: boolean;
}

/**
 * Generates ONLY valid installments (1..N) for an observed installment plan
 * from either `primeiroMesVencimento` or (`proximaParcelaNumero` + `proximoMesVencimento`).
 * Never uses `dataCompra` alone as due date (Acceptance Tests 26 & 27).
 */
export function gerarCronogramaParcelamentoObservado(
  cartaoId: string,
  parc: ParcelamentoObservado,
  origemReferencia?: string | null,
): {
  emRevisao: boolean;
  motivoRevisao: string | null;
  parcelas: ParcelaObservadaGerada[];
} {
  // Unanchored installment explicitly marked as ended/cancelled leaves the review queue cleanly
  if (
    parc.canceladoAPartirDe &&
    parc.primeiroMesVencimento === null &&
    (parc.proximaParcelaNumero === null || parc.proximoMesVencimento === null)
  ) {
    return {
      emRevisao: false,
      motivoRevisao: null,
      parcelas: [],
    };
  }

  if (parc.quantidadeOriginal === null || parc.quantidadeOriginal < 1) {
    return {
      emRevisao: true,
      motivoRevisao: 'Falta confirmar a quantidade de parcelas.',
      parcelas: [],
    };
  }

  const valorBase = parc.valorParcelaCentavos ?? parc.valorAproximadoCentavos;
  const estimativa = parc.valorParcelaCentavos === null;
  if (valorBase === null) {
    return {
      emRevisao: true,
      motivoRevisao: 'Falta confirmar o valor da parcela.',
      parcelas: [],
    };
  }

  let inicioNumero: number;
  let inicioMes: Competencia;

  if (parc.proximaParcelaNumero !== null && parc.proximoMesVencimento !== null) {
    inicioNumero = parc.proximaParcelaNumero;
    inicioMes = parc.proximoMesVencimento;
  } else if (parc.primeiroMesVencimento !== null) {
    inicioNumero = 1;
    inicioMes = parc.primeiroMesVencimento;
  } else {
    return {
      emRevisao: true,
      motivoRevisao: 'Falta informar o mês da primeira ou da próxima parcela.',
      parcelas: [],
    };
  }

  if (inicioNumero < 1 || inicioNumero > parc.quantidadeOriginal) {
    return {
      emRevisao: false,
      motivoRevisao: null,
      parcelas: [],
    };
  }

  const defaultCob: EstadoCobertura =
    origemReferencia === 'somente_lancamentos_ja_registrados' ? 'nao_incluida' : 'a_conferir';

  const parcelas: ParcelaObservadaGerada[] = [];
  for (let num = inicioNumero; num <= parc.quantidadeOriginal; num++) {
    const offset = num - inicioNumero;
    const mesVenc = adicionarMeses(inicioMes, offset);

    if (parc.canceladoAPartirDe && compararCompetencias(mesVenc, parc.canceladoAPartirDe) >= 0) {
      break;
    }

    const conf = parc.conferencias.find(
      (c) => c.numeroParcela === num && c.mesVencimento === mesVenc,
    );

    const valorParc =
      conf?.valorRealCentavos !== undefined && conf.valorRealCentavos !== null
        ? conf.valorRealCentavos
        : num === parc.quantidadeOriginal &&
            parc.valorUltimaParcelaCentavos !== undefined &&
            parc.valorUltimaParcelaCentavos !== null
          ? parc.valorUltimaParcelaCentavos
          : valorBase;

    parcelas.push({
      chave: `${cartaoId}:${parc.id}:${num}`,
      parcelamentoId: parc.id,
      estabelecimento: parc.estabelecimento,
      numeroParcela: num,
      quantidadeOriginal: parc.quantidadeOriginal,
      mesVencimento: mesVenc,
      valorCentavos: valorParc,
      estimativa: conf?.valorRealCentavos != null ? false : estimativa,
      cobertura: conf?.estado ?? defaultCob,
      dataLancamento: conf?.dataLancamento ?? null,
      diaPrevistoLancamento: parc.diaPrevistoLancamento,
    });
  }

  return { emRevisao: false, motivoRevisao: null, parcelas };
}

export function obterCoberturaRecorrencia(
  cartao: CartaoCredito,
  mesVencimento: Competencia,
  recorrenciaId: string,
  temReferencia: boolean,
): EstadoCobertura {
  const override = cartao.coberturaPorFatura.find(
    (cf) => cf.mesVencimento === mesVencimento && cf.idRecorrencia === recorrenciaId,
  );
  if (override) return override.estado;

  if (cartao.coberturaPadraoRecorrencias === 'media_total') {
    return temReferencia ? 'a_conferir' : 'incluida';
  }
  return cartao.coberturaPadraoRecorrencias;
}

export interface OpcoesCalculoFatura {
  hipotese?: 'prudente' | 'minima';
  /** Optional "what-if" hypotheses for review-queue installments: map of parcId -> valorProvisorioCentavos */
  hipotesesParcelasRevisao?: Record<string, Centavos>;
}

/**
 * Pure invoice calculation engine supporting all rules from the Briefing:
 * - Closed invoices override reference and average, even if <= 0 (Tests 8, 9, 21)
 * - Open reference invoices distinguish included details vs missing vs a_conferir (Tests 8, 21, 23, 25)
 * - Average-based invoices take max(media, knownNet) unless explicitly opted out (Tests 9, 22)
 * - Missing reference & average -> incomplete invoice with known floor (Tests 6, 24)
 * - Observed installments with known index generate only valid indices (Tests 26, 27)
 * - Partial payments, overpayments, and refunds reconciled cleanly (Test 10)
 */
export function calcularFaturaMes(
  cartao: CartaoCredito,
  mesVencimento: Competencia,
  opcoes: OpcoesCalculoFatura = {},
): ResumoFaturaMes {
  const hipotese = opcoes.hipotese ?? 'prudente';
  const fatura = cartao.faturas.find((f) => f.mesVencimento === mesVencimento) ?? null;

  const dataVencimento =
    fatura?.dataVencimentoEfetiva ??
    (cartao.diaVencimento !== null ? resolverDiaNoMes(mesVencimento, cartao.diaVencimento) : null);

  const dataFechamento =
    fatura?.dataFechamentoEfetiva ??
    (cartao.diaFechamento !== null
      ? resolverDiaNoMes(
          cartao.diaVencimento !== null && cartao.diaVencimento <= cartao.diaFechamento
            ? adicionarMeses(mesVencimento, -1)
            : mesVencimento,
          cartao.diaFechamento,
        )
      : null);

  const temReferencia = fatura !== null && fatura.totalReferenciaCentavos !== null;
  const estaFechada =
    fatura !== null &&
    fatura.totalFechadoCentavos !== null &&
    (fatura.status === 'fechada' || fatura.status === 'paga' || fatura.status === 'parcial');

  const itens: ItemFaturaDetalhado[] = [];
  const candidatasAConfirmar: RecorrenciaCartao[] = [];
  const filaRevisaoParcelas: ParcelamentoObservado[] = [];

  // 1. Monthly recurrences active for mesVencimento
  const inicioRec = cartao.primeiroMesVencimentoRecorrencias;
  for (const rec of cartao.recorrenciasMensais) {
    if (rec.situacao === 'inativa') continue;
    if (rec.substituidaPorDetalhes) continue;
    if (inicioRec && compararCompetencias(mesVencimento, inicioRec) < 0) continue;
    if (rec.pausadaAPartirDe && compararCompetencias(mesVencimento, rec.pausadaAPartirDe) >= 0) {
      continue;
    }

    const ajuste = rec.ajustesPorMes[mesVencimento];
    if (ajuste?.canceladaNoMes) continue;

    if (rec.situacao === 'a_confirmar' && !ajuste?.confirmadaNoMes) {
      candidatasAConfirmar.push(rec);
      continue;
    }

    const valor = ajuste?.valorRealCentavos ?? rec.valorPrevistoCentavos;
    const cobertura = obterCoberturaRecorrencia(cartao, mesVencimento, rec.id, temReferencia);

    itens.push({
      chave: `${cartao.id}:rec:${rec.id}:${mesVencimento}`,
      origem: 'recorrencia',
      tipo: rec.tipo === 'seguro' ? 'seguro' : 'assinatura',
      titulo: rec.nome,
      valorCentavos: valor,
      cobertura,
      estimativa: ajuste?.valorRealCentavos === undefined && rec.situacao === 'provavel',
      dataLancamento: ajuste?.dataLancamento ?? null,
      diaIndicativo: rec.diaIndicativoConferencia,
      entidadeId: rec.id,
      observacao: rec.observacao,
    });
  }

  // 2. Observed installments
  for (const parc of cartao.parcelamentosObservados) {
    const cron = gerarCronogramaParcelamentoObservado(cartao.id, parc, cartao.origemReferencia);
    if (cron.emRevisao) {
      filaRevisaoParcelas.push(parc);
      // Support on-demand "what if this installment falls on this invoice?" hypothesis
      const hipoteseValor = opcoes.hipotesesParcelasRevisao?.[parc.id];
      if (hipoteseValor !== undefined && hipoteseValor > 0) {
        itens.push({
          chave: `${cartao.id}:hipotese:${parc.id}:${mesVencimento}`,
          origem: 'parcelamento_observado',
          tipo: 'parcela',
          titulo: `${parc.estabelecimento} (hipótese em revisão)`,
          valorCentavos: hipoteseValor,
          cobertura: 'nao_incluida',
          estimativa: true,
          dataLancamento: null,
          diaIndicativo: parc.diaPrevistoLancamento,
          entidadeId: parc.id,
          observacao: 'Simulação provisória — não altera o extrato.',
        });
      }
      continue;
    }

    const parcelaMes = cron.parcelas.find((p) => p.mesVencimento === mesVencimento);
    if (parcelaMes) {
      itens.push({
        chave: parcelaMes.chave,
        origem: 'parcelamento_observado',
        tipo: 'parcela',
        titulo: `${parcelaMes.estabelecimento} (${parcelaMes.numeroParcela}/${parcelaMes.quantidadeOriginal})`,
        valorCentavos: parcelaMes.valorCentavos,
        cobertura: parcelaMes.cobertura,
        estimativa: parcelaMes.estimativa,
        dataLancamento: parcelaMes.dataLancamento,
        diaIndicativo: parcelaMes.diaPrevistoLancamento,
        entidadeId: parc.id,
        numeroParcela: parcelaMes.numeroParcela,
        totalParcelas: parcelaMes.quantidadeOriginal,
        observacao: parc.observacao,
      });
    }
  }

  // 3. Registered purchases and refunds
  for (const compra of cartao.compras) {
    const parcela = compra.parcelas.find((p) => p.mesVencimento === mesVencimento);
    if (!parcela) continue;

    const valorAssinado = compra.ehEstorno ? -Math.abs(parcela.valorCentavos) : parcela.valorCentavos;
    const cobertura: EstadoCobertura = parcela.incluidaNaReferencia ? 'incluida' : 'nao_incluida';

    itens.push({
      chave: `${cartao.id}:compra:${compra.id}:${parcela.numeroParcela}`,
      origem: compra.ehEstorno ? 'estorno' : 'compra_nova',
      tipo: compra.ehEstorno
        ? 'estorno'
        : compra.quantidadeParcelas > 1
          ? 'parcela'
          : 'compra_avista',
      titulo:
        compra.quantidadeParcelas > 1
          ? `${compra.descricao} (${parcela.numeroParcela}/${compra.quantidadeParcelas})`
          : compra.descricao,
      valorCentavos: valorAssinado,
      cobertura,
      estimativa: false,
      dataLancamento: parcela.dataLancamento ?? compra.dataCompra,
      diaIndicativo: null,
      entidadeId: compra.id,
      numeroParcela: parcela.numeroParcela,
      totalParcelas: compra.quantidadeParcelas,
      categoriaId: compra.categoriaId,
      observacao: compra.nota,
    });
  }

  // Compute subtotals & coverage buckets
  let assinaturasCentavos = 0;
  let seguroCentavos = 0;
  let parcelasCentavos = 0;
  let comprasAVistaCentavos = 0;
  let estornosCentavos = 0;

  let incluidosLiquidos = 0;
  let ausentesConfirmadosLiquidos = 0;
  let aConferirLiquidos = 0;
  let estornosForaReferencia = 0;
  let totalEstornosAbs = 0;
  let positivosConhecidosMin = 0;
  let positivosConhecidosPrudente = 0;

  for (const item of itens) {
    if (item.tipo === 'assinatura') assinaturasCentavos += item.valorCentavos;
    else if (item.tipo === 'seguro') seguroCentavos += item.valorCentavos;
    else if (item.tipo === 'parcela') parcelasCentavos += item.valorCentavos;
    else if (item.tipo === 'compra_avista') comprasAVistaCentavos += item.valorCentavos;
    else if (item.tipo === 'estorno') {
      estornosCentavos += Math.abs(item.valorCentavos);
      totalEstornosAbs += Math.abs(item.valorCentavos);
      if (item.cobertura !== 'incluida') {
        estornosForaReferencia += Math.abs(item.valorCentavos);
      }
    }

    if (item.cobertura === 'incluida') {
      incluidosLiquidos += item.valorCentavos;
      if (item.valorCentavos > 0) {
        positivosConhecidosMin += item.valorCentavos;
        positivosConhecidosPrudente += item.valorCentavos;
      }
    } else if (item.cobertura === 'nao_incluida') {
      ausentesConfirmadosLiquidos += item.valorCentavos;
      if (item.valorCentavos > 0) {
        positivosConhecidosMin += item.valorCentavos;
        positivosConhecidosPrudente += item.valorCentavos;
      }
    } else {
      aConferirLiquidos += item.valorCentavos;
      if (item.valorCentavos > 0) {
        positivosConhecidosPrudente += item.valorCentavos;
      }
    }
  }

  const pisoConhecidoMin = incluidosLiquidos + ausentesConfirmadosLiquidos;
  const pisoConhecidoPrudente = incluidosLiquidos + ausentesConfirmadosLiquidos + aConferirLiquidos;

  let modoCalculo: ResumoFaturaMes['modoCalculo'];
  let incompleta = false;
  let mensagemIncompleta: string | null = null;
  let totalMinimoCentavos: Centavos;
  let totalPrudenteCentavos: Centavos;
  let espacoRestanteMediaCentavos: Centavos | null = null;
  let divergenciaFechamentoCentavos = 0;

  if (estaFechada && fatura && fatura.totalFechadoCentavos !== null) {
    modoCalculo = 'fechada';
    totalMinimoCentavos = fatura.totalFechadoCentavos;
    totalPrudenteCentavos = fatura.totalFechadoCentavos;

    // Divergence against known detailed items or prior reference (skip when already reconciled or paid)
    if (!fatura.divergenciaConciliada && fatura.status !== 'paga') {
      const baseEsperada =
        fatura.totalReferenciaCentavos !== null
          ? fatura.totalReferenciaCentavos + ausentesConfirmadosLiquidos
          : pisoConhecidoMin;
      if (baseEsperada !== 0 && baseEsperada !== fatura.totalFechadoCentavos) {
        divergenciaFechamentoCentavos = fatura.totalFechadoCentavos - baseEsperada;
      }
    }
  } else if (temReferencia && fatura && fatura.totalReferenciaCentavos !== null) {
    modoCalculo = 'referencia';
    const ref = fatura.totalReferenciaCentavos;
    const minBruto = ref + ausentesConfirmadosLiquidos;
    const prudBruto = ref + ausentesConfirmadosLiquidos + aConferirLiquidos;
    totalMinimoCentavos = Math.max(minBruto, pisoConhecidoMin);
    totalPrudenteCentavos = Math.max(prudBruto, pisoConhecidoPrudente);
  } else if (cartao.mediaMensalCentavos !== null) {
    const antesDoInicioCartao =
      Boolean(
        cartao.primeiroMesVencimentoRecorrencias &&
          compararCompetencias(mesVencimento, cartao.primeiroMesVencimentoRecorrencias) < 0,
      ) &&
      fatura === null &&
      itens.length === 0;
    if (antesDoInicioCartao) {
      modoCalculo = 'referencia';
      totalMinimoCentavos = 0;
      totalPrudenteCentavos = 0;
    } else {
      modoCalculo = 'media';
      const media = cartao.mediaMensalCentavos;
      if (cartao.mediaCobreApenasDemaisGastos) {
        totalMinimoCentavos = media + positivosConhecidosMin - totalEstornosAbs;
        totalPrudenteCentavos = media + positivosConhecidosPrudente - totalEstornosAbs;
        espacoRestanteMediaCentavos = media;
      } else {
        const mediaLiquida = media - estornosForaReferencia;
        totalMinimoCentavos = Math.max(mediaLiquida, pisoConhecidoMin);
        totalPrudenteCentavos = Math.max(mediaLiquida, pisoConhecidoPrudente);
        espacoRestanteMediaCentavos = Math.max(0, media - positivosConhecidosPrudente);
      }
    }
  } else {
    modoCalculo = 'incompleta';
    incompleta = true;
    mensagemIncompleta = `Falta a fatura do ${cartao.nome}`;
    totalMinimoCentavos = Math.max(0, pisoConhecidoMin);
    totalPrudenteCentavos = Math.max(0, pisoConhecidoPrudente);
  }

  const totalSelecionadoCentavos =
    hipotese === 'minima' ? totalMinimoCentavos : totalPrudenteCentavos;

  // Payments made for this invoice
  const totalPagoCentavos = cartao.pagamentos
    .filter((p) => p.mesVencimento === mesVencimento && !p.cancelado)
    .reduce((acc, p) => acc + p.valorCentavos, 0);

  const totalBasePagamento = estaFechada && fatura?.totalFechadoCentavos !== null
    ? fatura.totalFechadoCentavos
    : totalSelecionadoCentavos;

  const saldoPendenteCentavos = Math.max(0, totalBasePagamento - totalPagoCentavos);
  const creditoAFavorCentavos =
    totalBasePagamento < 0
      ? Math.abs(totalBasePagamento) + totalPagoCentavos
      : Math.max(0, totalPagoCentavos - totalBasePagamento);

  let status: StatusFatura = fatura?.status ?? 'aberta';
  if (totalPagoCentavos > 0) {
    if (saldoPendenteCentavos === 0 && (estaFechada || totalBasePagamento > 0)) {
      status = 'paga';
    } else if (saldoPendenteCentavos > 0) {
      status = 'parcial';
    }
  }

  return {
    cartaoId: cartao.id,
    cartaoNome: cartao.nome,
    mesVencimento,
    status,
    modoCalculo,
    incompleta,
    mensagemIncompleta,
    dataFechamento,
    dataVencimento,
    dataConferenciaReferencia: fatura?.dataConferenciaReferencia ?? null,
    totalReferenciaCentavos: fatura?.totalReferenciaCentavos ?? null,
    totalFechadoCentavos: fatura?.totalFechadoCentavos ?? null,
    mediaMensalCentavos: cartao.mediaMensalCentavos,
    pisoConhecidoCentavos: pisoConhecidoMin,
    totalMinimoCentavos,
    totalPrudenteCentavos,
    totalSelecionadoCentavos,
    espacoRestanteMediaCentavos,
    subtotais: {
      lancadoBancoCentavos: fatura?.totalReferenciaCentavos ?? 0,
      assinaturasCentavos,
      seguroCentavos,
      parcelasCentavos,
      comprasAVistaCentavos,
      estornosCentavos,
      aLancarConfirmadoCentavos: Math.max(0, ausentesConfirmadosLiquidos),
      aConferirCentavos: Math.max(0, aConferirLiquidos),
    },
    itens,
    candidatasAConfirmar,
    filaRevisaoParcelas,
    totalPagoCentavos,
    saldoPendenteCentavos,
    creditoAFavorCentavos,
    divergenciaFechamentoCentavos,
    encargosParcialPendentes:
      Boolean(fatura?.encargosParcialPendentes) ||
      (status === 'parcial' && saldoPendenteCentavos > 0),
  };
}
