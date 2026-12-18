import type {
  BasisPoints,
  CartaoCredito,
  CategoriaOrcamento,
  Centavos,
  Competencia,
  CompraCartao,
  Conta,
  DataCivil,
  DividaInventario,
  EmprestimoConsignado,
  EstadoAlertaPersistido,
  EstadoApp,
  EstadoCobertura,
  HistoricoDDC,
  MetaFinanceira,
  MovimentoCaixa,
  PagamentoFatura,
  ParcelaCompra,
  PerfilFinanceiroUsuario,
  PosicaoReserva,
  PropostaEmprestimo,
  ProvisaoAnual,
  RecorrenciaCartao,
  RegistroRevisaoSemanal,
  ServicoRendaExtra,
  SituacaoRecorrencia,
  TipoMeioPagamento,
  TipoRecorrencia,
} from './types';
import {
  adicionarMeses,
  compararCompetencias,
  compararDatas,
  extrairCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
  hojeSaoPaulo,
  resolverDiaNoMes,
} from './date';
import { distribuirParcelas, formatBRL } from './money';
import { calcularPrevisaoMensal, calcularRendaExtra } from './cashflow';

function gerarId(prefixo: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefixo}-${Date.now().toString(36)}-${rand}`;
}

function avancarRevisao(estado: EstadoApp): EstadoApp {
  return {
    ...estado,
    revisaoLocal: estado.revisaoLocal + 1,
    atualizadoEm: new Date().toISOString(),
  };
}

// ============================================================================
// Quick Cash Movement Entry & Confirmation of Predicted Events
// ============================================================================

export interface ParamsMovimentoRapido {
  tipo: 'entrada' | 'saida';
  descricao: string;
  valorCentavos: Centavos;
  contaId: string;
  categoriaId: string | null;
  meioPagamento: Exclude<TipoMeioPagamento, 'credito' | 'transferencia'>;
  data: DataCivil;
  mesFinanciado?: Competencia;
  estadoInicial?: 'confirmado' | 'previsto';
  essencial?: boolean;
  extraordinaria?: boolean;
  nota?: string | null;
  idempotencyKey?: string;
}

export function registrarMovimentoCaixa(
  estado: EstadoApp,
  params: ParamsMovimentoRapido,
): { estado: EstadoApp; movimentoId: string } {
  if (params.idempotencyKey) {
    const existente = estado.movimentos.find((m) => m.idempotencyKey === params.idempotencyKey);
    if (existente) {
      return { estado, movimentoId: existente.id };
    }
  }

  const id = gerarId('mov');
  const mesFin = params.mesFinanciado ?? extrairCompetencia(params.data);
  const estadoMov = params.estadoInicial ?? 'confirmado';
  const novoMov: MovimentoCaixa = {
    id,
    chaveOcorrencia: null,
    tipo: params.tipo,
    descricao: params.descricao.trim() || (params.tipo === 'saida' ? 'Despesa' : 'Receita'),
    contaId: params.contaId,
    categoriaId: params.categoriaId,
    meioPagamento: params.meioPagamento,
    estado: estadoMov,
    origem: 'informado',
    valorPrevistoCentavos: params.valorCentavos,
    valorRealizadoCentavos: estadoMov === 'confirmado' ? params.valorCentavos : null,
    desvioCentavos: 0,
    dataOcorrencia: params.data,
    dataVencimento: params.data,
    dataPagamento: estadoMov === 'confirmado' ? params.data : null,
    mesFinanciado: mesFin,
    essencial: params.essencial ?? false,
    extraordinaria: params.extraordinaria ?? false,
    idempotencyKey: params.idempotencyKey ?? null,
    nota: params.nota ?? null,
    criadoEm: new Date().toISOString(),
  };

  return {
    movimentoId: id,
    estado: avancarRevisao({
      ...estado,
      movimentos: [novoMov, ...estado.movimentos],
      preferencias: {
        ...estado.preferencias,
        ultimoMeioPagamento: params.meioPagamento,
        ultimaCategoriaId: params.categoriaId ?? estado.preferencias.ultimaCategoriaId,
      },
    }),
  };
}

/**
 * Confirms a predicted cash event, replacing its predicted value by the realized amount
 * and tracking the deviation (e.g., R$ 100 predicted paid as R$ 103 -> 1 outflow of R$ 103, deviation +R$ 3).
 */
export function confirmarMovimentoPrevisto(
  estado: EstadoApp,
  movimentoId: string,
  valorRealizadoCentavos: Centavos,
  dataEfetiva: DataCivil,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    movimentos: estado.movimentos.map((m) => {
      if (m.id !== movimentoId) return m;
      return {
        ...m,
        estado: 'confirmado',
        origem: 'informado',
        valorRealizadoCentavos,
        desvioCentavos: valorRealizadoCentavos - m.valorPrevistoCentavos,
        dataPagamento: dataEfetiva,
        dataOcorrencia: m.dataOcorrencia ?? dataEfetiva,
        dataVencimento: m.dataVencimento ?? dataEfetiva,
      };
    }),
  });
}

export function cancelarOuExcluirMovimento(estado: EstadoApp, movimentoId: string): EstadoApp {
  const mov = estado.movimentos.find((m) => m.id === movimentoId);
  if (!mov) return estado;

  // If this movement is linked to a card invoice payment, cleanly undo the payment link too (Test 20)
  let cartoes = estado.cartoes;
  if (mov.faturaVinculo) {
    const { cartaoId, pagamentoId } = mov.faturaVinculo;
    cartoes = estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      return {
        ...c,
        pagamentos: c.pagamentos.map((p) =>
          p.id === pagamentoId ? { ...p, cancelado: true } : p,
        ),
      };
    });
  }

  // If linked to a transfer pair, remove both sides cleanly
  const idsParaRemover = new Set([movimentoId]);
  if (mov.transferenciaVinculoId) {
    for (const m of estado.movimentos) {
      if (m.transferenciaVinculoId === mov.transferenciaVinculoId) {
        idsParaRemover.add(m.id);
      }
    }
  }

  return avancarRevisao({
    ...estado,
    cartoes,
    movimentos: estado.movimentos.filter((m) => !idsParaRemover.has(m.id)),
  });
}

/**
 * Edits the effective payment date of an existing movement and syncs linked invoice payment (Test 20).
 */
export function editarDataMovimento(
  estado: EstadoApp,
  movimentoId: string,
  novaData: DataCivil,
): EstadoApp {
  const mov = estado.movimentos.find((m) => m.id === movimentoId);
  if (!mov) return estado;

  let cartoes = estado.cartoes;
  if (mov.faturaVinculo) {
    const { cartaoId, pagamentoId } = mov.faturaVinculo;
    cartoes = estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      return {
        ...c,
        pagamentos: c.pagamentos.map((p) =>
          p.id === pagamentoId ? { ...p, dataPagamento: novaData } : p,
        ),
      };
    });
  }

  return avancarRevisao({
    ...estado,
    cartoes,
    movimentos: estado.movimentos.map((m) => {
      if (m.id !== movimentoId) return m;
      return {
        ...m,
        dataPagamento: m.estado === 'confirmado' ? novaData : m.dataPagamento,
        dataVencimento: novaData,
        dataOcorrencia: novaData,
        editadoManual: true,
      };
    }),
  });
}

// ============================================================================
// Transfers Between Own Accounts & Provision-Backed Payments (Test 13)
// ============================================================================

export function transferirEntreContas(
  estado: EstadoApp,
  contaOrigemId: string,
  contaDestinoId: string,
  valorCentavos: Centavos,
  data: DataCivil,
  descricao = 'Transferência entre contas próprias',
): EstadoApp {
  if (contaOrigemId === contaDestinoId || valorCentavos <= 0) return estado;
  const vinculo = gerarId('transf');
  const comp = extrairCompetencia(data);
  const agora = new Date().toISOString();

  const saida: MovimentoCaixa = {
    id: `${vinculo}-out`,
    tipo: 'transferencia_saida',
    descricao,
    contaId: contaOrigemId,
    categoriaId: null,
    meioPagamento: 'transferencia',
    estado: 'confirmado',
    origem: 'informado',
    valorPrevistoCentavos: valorCentavos,
    valorRealizadoCentavos: valorCentavos,
    desvioCentavos: 0,
    dataOcorrencia: data,
    dataVencimento: data,
    dataPagamento: data,
    mesFinanciado: comp,
    transferenciaVinculoId: vinculo,
    criadoEm: agora,
  };

  const entrada: MovimentoCaixa = {
    id: `${vinculo}-in`,
    tipo: 'transferencia_entrada',
    descricao,
    contaId: contaDestinoId,
    categoriaId: null,
    meioPagamento: 'transferencia',
    estado: 'confirmado',
    origem: 'informado',
    valorPrevistoCentavos: valorCentavos,
    valorRealizadoCentavos: valorCentavos,
    desvioCentavos: 0,
    dataOcorrencia: data,
    dataVencimento: data,
    dataPagamento: data,
    mesFinanciado: comp,
    transferenciaVinculoId: vinculo,
    criadoEm: agora,
  };

  // Track reserve deposits/withdrawals automatically when target/source is reserve account
  const contaDestino = estado.contas.find((c) => c.id === contaDestinoId);
  const contaOrigem = estado.contas.find((c) => c.id === contaOrigemId);
  const novosAportes = [...estado.aportesReserva];
  if (contaDestino?.tipo === 'reserva') {
    novosAportes.unshift({
      id: gerarId('ap'),
      data,
      tipo: 'aporte',
      valorCentavos,
      descricao,
      movimentoId: entrada.id,
    });
  } else if (contaOrigem?.tipo === 'reserva') {
    novosAportes.unshift({
      id: gerarId('ap'),
      data,
      tipo: 'retirada',
      valorCentavos,
      descricao,
      movimentoId: saida.id,
    });
  }

  return avancarRevisao({
    ...estado,
    movimentos: [entrada, saida, ...estado.movimentos],
    aportesReserva: novosAportes,
  });
}

/**
 * Pays an expense covered by a provision inside the account balance:
 * consumes cash ONCE and releases the provision earmark (Test 13).
 */
export function pagarDespesaComProvisao(
  estado: EstadoApp,
  provisaoId: string,
  valorCentavos: Centavos,
  dataPagamento: DataCivil,
): EstadoApp {
  const prov = estado.provisoes.find((p) => p.id === provisaoId);
  if (!prov || prov.liquidada) return estado;

  const movId = gerarId('mov-prov');
  const mov: MovimentoCaixa = {
    id: movId,
    tipo: 'saida',
    descricao: `${prov.nome} (pago com provisão)`,
    contaId: prov.contaId,
    categoriaId: prov.categoriaId,
    meioPagamento: 'pix',
    estado: 'confirmado',
    origem: 'informado',
    valorPrevistoCentavos: prov.custoEsperadoCentavos,
    valorRealizadoCentavos: valorCentavos,
    desvioCentavos: valorCentavos - prov.custoEsperadoCentavos,
    dataOcorrencia: dataPagamento,
    dataVencimento: prov.dataVencimento ?? dataPagamento,
    dataPagamento,
    mesFinanciado: extrairCompetencia(dataPagamento),
    provisaoId: prov.id,
    criadoEm: new Date().toISOString(),
  };

  return avancarRevisao({
    ...estado,
    movimentos: [mov, ...estado.movimentos],
    provisoes: estado.provisoes.map((p) =>
      p.id === provisaoId
        ? {
            ...p,
            reservadoCentavos: Math.max(0, p.reservadoCentavos - valorCentavos),
            liquidada: true,
            ativa: false,
            movimentoLiquidacaoId: movId,
          }
        : p,
    ),
  });
}

// ============================================================================
// Credit Card Purchases, Refunds, Reconciliation & Idempotent Invoice Payment
// ============================================================================

export interface ParamsCompraCartao {
  cartaoId: string;
  descricao: string;
  categoriaId: string | null;
  dataCompra: DataCivil;
  valorTotalCentavos: Centavos;
  quantidadeParcelas: number;
  primeiroMesVencimento: Competencia;
  incluidaNaReferencia?: boolean;
  ehEstorno?: boolean;
  compraOriginalId?: string | null;
  nota?: string | null;
  idempotencyKey?: string;
}

export function registrarCompraCartao(
  estado: EstadoApp,
  params: ParamsCompraCartao,
): { estado: EstadoApp; compraId: string } {
  const cartao = estado.cartoes.find((c) => c.id === params.cartaoId);
  if (!cartao) return { estado, compraId: '' };

  if (params.idempotencyKey) {
    const existente = cartao.compras.find((c) => c.idempotencyKey === params.idempotencyKey);
    if (existente) return { estado, compraId: existente.id };
  }

  const compraId = gerarId(params.ehEstorno ? 'estorno' : 'compra');
  const qtd = Math.max(1, Math.trunc(params.quantidadeParcelas));
  const valoresParcelas = distribuirParcelas(Math.abs(params.valorTotalCentavos), qtd);

  const parcelas: ParcelaCompra[] = valoresParcelas.map((valorCentavos, idx) => ({
    numeroParcela: idx + 1,
    totalParcelas: qtd,
    mesVencimento: adicionarMeses(params.primeiroMesVencimento, idx),
    valorCentavos,
    // Only the first installment can already be inside the current bank reference; future months start unchecked
    incluidaNaReferencia: idx === 0 ? Boolean(params.incluidaNaReferencia) : false,
    dataLancamento: idx === 0 ? params.dataCompra : null,
  }));

  const compra: CompraCartao = {
    id: compraId,
    cartaoId: params.cartaoId,
    descricao: params.descricao.trim() || (params.ehEstorno ? 'Estorno' : 'Compra no cartão'),
    categoriaId: params.categoriaId,
    dataCompra: params.dataCompra,
    valorTotalCentavos: Math.abs(params.valorTotalCentavos),
    quantidadeParcelas: qtd,
    primeiroMesVencimento: params.primeiroMesVencimento,
    incluidaNaReferencia: Boolean(params.incluidaNaReferencia),
    ehEstorno: Boolean(params.ehEstorno),
    compraOriginalId: params.compraOriginalId ?? null,
    parcelas,
    nota: params.nota ?? null,
    idempotencyKey: params.idempotencyKey ?? null,
  };

  return {
    compraId,
    estado: avancarRevisao({
      ...estado,
      cartoes: estado.cartoes.map((c) =>
        c.id === params.cartaoId ? { ...c, compras: [compra, ...c.compras] } : c,
      ),
      preferencias: {
        ...estado.preferencias,
        ultimoMeioPagamento: 'credito',
        ultimoCartaoId: params.cartaoId,
        ultimaCategoriaId: params.categoriaId ?? estado.preferencias.ultimaCategoriaId,
      },
    }),
  };
}

/**
 * Pays a credit card invoice (full or partial) with strict idempotency key (Tests 10 & 20).
 * A double-click with the same idempotencyKey NEVER creates a duplicate debit!
 */
export function pagarFaturaCartao(
  estado: EstadoApp,
  params: {
    cartaoId: string;
    mesVencimento: Competencia;
    contaId: string;
    valorCentavos: Centavos;
    dataPagamento: DataCivil;
    idempotencyKey: string;
  },
): { estado: EstadoApp; pagamentoId: string; duplicado: boolean } {
  const cartao = estado.cartoes.find((c) => c.id === params.cartaoId);
  if (!cartao || params.valorCentavos <= 0) {
    return { estado, pagamentoId: '', duplicado: false };
  }

  const existente = params.idempotencyKey
    ? cartao.pagamentos.find(
        (p) => p.idempotencyKey === params.idempotencyKey && !p.cancelado,
      )
    : undefined;
  if (existente) {
    return { estado, pagamentoId: existente.id, duplicado: true };
  }

  const pagamentoId = gerarId('pagfat');
  const movimentoId = gerarId('movfat');

  const pagamento: PagamentoFatura = {
    id: pagamentoId,
    cartaoId: params.cartaoId,
    mesVencimento: params.mesVencimento,
    contaId: params.contaId,
    valorCentavos: params.valorCentavos,
    dataPagamento: params.dataPagamento,
    movimentoId,
    idempotencyKey: params.idempotencyKey,
  };

  const mov: MovimentoCaixa = {
    id: movimentoId,
    chaveOcorrencia: null,
    tipo: 'saida',
    descricao: `Pagamento fatura ${cartao.nome} (${params.mesVencimento})`,
    contaId: params.contaId,
    categoriaId: null,
    meioPagamento: 'pix',
    estado: 'confirmado',
    origem: 'informado',
    valorPrevistoCentavos: params.valorCentavos,
    valorRealizadoCentavos: params.valorCentavos,
    desvioCentavos: 0,
    dataOcorrencia: params.dataPagamento,
    dataVencimento: params.dataPagamento,
    dataPagamento: params.dataPagamento,
    mesFinanciado: params.mesVencimento,
    essencial: true,
    faturaVinculo: {
      cartaoId: params.cartaoId,
      mesVencimento: params.mesVencimento,
      pagamentoId,
    },
    idempotencyKey: params.idempotencyKey,
    criadoEm: new Date().toISOString(),
  };

  return {
    pagamentoId,
    duplicado: false,
    estado: avancarRevisao({
      ...estado,
      movimentos: [mov, ...estado.movimentos],
      cartoes: estado.cartoes.map((c) =>
        c.id === params.cartaoId ? { ...c, pagamentos: [pagamento, ...c.pagamentos] } : c,
      ),
    }),
  };
}

/**
 * Reconciles an updated open bank invoice total and atomically marks selected recurrences,
 * observed installments, and purchases as 'incluida' without altering other months (Tests 8, 23, 25).
 */
export function atualizarReferenciaFatura(
  estado: EstadoApp,
  params: {
    cartaoId: string;
    mesVencimento: Competencia;
    novoTotalReferenciaCentavos: Centavos;
    dataConferencia: DataCivil;
    recorrenciasIncluidasIds?: string[];
    parcelamentosIncluidos?: Array<{ parcelamentoId: string; numeroParcela: number; dataLancamento?: DataCivil | null }>;
    parcelamentosDesmarcados?: Array<{ parcelamentoId: string; numeroParcela: number }>;
    comprasIncluidasIds?: string[];
    comprasDesmarcadasIds?: string[];
  },
): EstadoApp {
  const recSet = new Set(params.recorrenciasIncluidasIds ?? []);
  const compraSet = new Set(params.comprasIncluidasIds ?? []);
  const compraDesmarcadaSet = new Set(params.comprasDesmarcadasIds ?? []);

  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== params.cartaoId) return c;

      // Update or add fatura reference
      const existeFat = c.faturas.some((f) => f.mesVencimento === params.mesVencimento);
      const faturas = existeFat
        ? c.faturas.map((f) =>
            f.mesVencimento === params.mesVencimento
              ? {
                  ...f,
                  totalReferenciaCentavos: params.novoTotalReferenciaCentavos,
                  dataConferenciaReferencia: params.dataConferencia,
                }
              : f,
          )
        : [
            ...c.faturas,
            {
              mesVencimento: params.mesVencimento,
              totalReferenciaCentavos: params.novoTotalReferenciaCentavos,
              dataConferenciaReferencia: params.dataConferencia,
              status: 'aberta' as const,
              totalFechadoCentavos: null,
              dataFechamentoEfetiva: null,
              dataVencimentoEfetiva: null,
              encargosParcialPendentes: false,
              divergenciaConciliada: false,
            },
          ];

      // Mark selected recurrences as 'incluida' for this month
      let coberturaPorFatura = [...c.coberturaPorFatura];
      for (const recId of recSet) {
        coberturaPorFatura = upsertCobertura(
          coberturaPorFatura,
          params.mesVencimento,
          recId,
          'incluida',
        );
      }

      // Mark selected observed installments as 'incluida' and explicitly unchecked ones as 'nao_incluida' for this month
      const parcelamentosObservados = c.parcelamentosObservados.map((p) => {
        const matchInc = (params.parcelamentosIncluidos ?? []).find(
          (pi) => pi.parcelamentoId === p.id,
        );
        const matchDes = (params.parcelamentosDesmarcados ?? []).find(
          (pd) => pd.parcelamentoId === p.id,
        );
        if (!matchInc && !matchDes) return p;

        const targetNum = matchInc ? matchInc.numeroParcela : matchDes!.numeroParcela;
        const novoEstado: 'incluida' | 'nao_incluida' = matchInc ? 'incluida' : 'nao_incluida';
        const novaData = matchInc ? (matchInc.dataLancamento ?? params.dataConferencia) : null;

        const existeConf = p.conferencias.some(
          (cf) =>
            cf.numeroParcela === targetNum &&
            cf.mesVencimento === params.mesVencimento,
        );
        const conferencias = existeConf
          ? p.conferencias.map((cf) =>
              cf.numeroParcela === targetNum &&
              cf.mesVencimento === params.mesVencimento
                ? {
                    ...cf,
                    estado: novoEstado,
                    dataLancamento: matchInc ? (matchInc.dataLancamento ?? cf.dataLancamento) : null,
                  }
                : cf,
            )
          : [
              ...p.conferencias,
              {
                numeroParcela: targetNum,
                mesVencimento: params.mesVencimento,
                estado: novoEstado,
                dataLancamento: novaData,
              },
            ];

        return { ...p, conferencias, editadoManual: true };
      });

      // Mark selected purchases as incluidaNaReferencia (and unset explicitly unchecked ones) for this month
      const compras = c.compras.map((comp) => {
        const marcada = compraSet.has(comp.id);
        const desmarcada = compraDesmarcadaSet.has(comp.id);
        if (!marcada && !desmarcada) return comp;
        return {
          ...comp,
          parcelas: comp.parcelas.map((parc) =>
            parc.mesVencimento === params.mesVencimento
              ? { ...parc, incluidaNaReferencia: marcada }
              : parc,
          ),
        };
      });

      return {
        ...c,
        faturas,
        coberturaPorFatura,
        parcelamentosObservados,
        compras,
      };
    }),
  });
}

/**
 * Confirms a closed invoice total, replacing both reference and average (Tests 8, 9, 21).
 * NEVER debits bank cash until payment is recorded!
 */
export function fecharFaturaCartao(
  estado: EstadoApp,
  cartaoId: string,
  mesVencimento: Competencia,
  totalFechadoCentavos: Centavos,
  dataFechamento?: DataCivil | null,
  dataVencimentoEfetiva?: DataCivil | null,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      const existe = c.faturas.some((f) => f.mesVencimento === mesVencimento);
      const faturas = existe
        ? c.faturas.map((f) =>
            f.mesVencimento === mesVencimento
              ? {
                  ...f,
                  status: 'fechada' as const,
                  totalFechadoCentavos,
                  dataFechamentoEfetiva: dataFechamento ?? f.dataFechamentoEfetiva,
                  dataVencimentoEfetiva: dataVencimentoEfetiva ?? f.dataVencimentoEfetiva,
                }
              : f,
          )
        : [
            ...c.faturas,
            {
              mesVencimento,
              totalReferenciaCentavos: null,
              dataConferenciaReferencia: null,
              status: 'fechada' as const,
              totalFechadoCentavos,
              dataFechamentoEfetiva: dataFechamento ?? null,
              dataVencimentoEfetiva: dataVencimentoEfetiva ?? null,
              encargosParcialPendentes: false,
              divergenciaConciliada: false,
            },
          ];
      return { ...c, faturas };
    }),
  });
}

/**
 * Marks an invoice as already paid prior to or outside the app WITHOUT debiting any bank account
 * (prevents double-subtracting from the opening balance when the user starts mid-month).
 */
export function marcarFaturaJaPagaSemDebitarSaldo(
  estado: EstadoApp,
  cartaoId: string,
  mesVencimento: Competencia,
  dataConferencia?: DataCivil,
): EstadoApp {
  const alvo = estado.cartoes.find((c) => c.id === cartaoId);
  if (!alvo) return estado;
  // Never overwrite an invoice that already has active recorded bank payments (would create phantom credit)
  const temPagamentoAtivo = alvo.pagamentos.some(
    (p) => p.mesVencimento === mesVencimento && !p.cancelado && p.valorCentavos > 0,
  );
  if (temPagamentoAtivo) return estado;

  const dataRef = dataConferencia ?? estado.dataReferenciaHoje;
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      const existe = c.faturas.some((f) => f.mesVencimento === mesVencimento);
      const faturas = existe
        ? c.faturas.map((f) =>
            f.mesVencimento === mesVencimento
              ? {
                  ...f,
                  status: 'paga' as const,
                  totalFechadoCentavos: 0,
                  totalAtualizadoCredorCentavos: null,
                  dataConferenciaReferencia: dataRef,
                  encargosParcialPendentes: false,
                  divergenciaConciliada: true,
                  rotativoAtivo: false,
                }
              : f,
          )
        : [
            ...c.faturas,
            {
              mesVencimento,
              totalReferenciaCentavos: null,
              dataConferenciaReferencia: dataRef,
              status: 'paga' as const,
              totalFechadoCentavos: 0,
              totalAtualizadoCredorCentavos: null,
              dataFechamentoEfetiva: null,
              dataVencimentoEfetiva: null,
              encargosParcialPendentes: false,
              divergenciaConciliada: true,
              rotativoAtivo: false,
            },
          ];
      return { ...c, faturas };
    }),
  });
}

/**
 * Reopens a closed or already-paid invoice so the user can edit its reference/closed total again.
 * Preserves any recorded bank payments intact.
 */
export function reabrirFaturaCartao(
  estado: EstadoApp,
  cartaoId: string,
  mesVencimento: Competencia,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      return {
        ...c,
        faturas: c.faturas.map((f) => {
          if (f.mesVencimento !== mesVencimento) return f;
          const eraPagaSinteticaZerada =
            f.status === 'paga' &&
            f.totalFechadoCentavos === 0 &&
            f.totalReferenciaCentavos === 0;
          return {
            ...f,
            status: 'aberta' as const,
            totalReferenciaCentavos: eraPagaSinteticaZerada ? null : f.totalReferenciaCentavos,
            totalFechadoCentavos: null,
            divergenciaConciliada: false,
          };
        }),
      };
    }),
  });
}

function upsertCobertura(
  lista: CartaoCredito['coberturaPorFatura'],
  mesVencimento: Competencia,
  idRecorrencia: string,
  estado: EstadoCobertura,
): CartaoCredito['coberturaPorFatura'] {
  const idx = lista.findIndex(
    (item) => item.mesVencimento === mesVencimento && item.idRecorrencia === idRecorrencia,
  );
  if (idx >= 0) {
    return lista.map((item, i) => (i === idx ? { ...item, estado } : item));
  }
  return [...lista, { mesVencimento, idRecorrencia, estado }];
}

export function definirCoberturaRecorrenciaMes(
  estado: EstadoApp,
  cartaoId: string,
  mesVencimento: Competencia,
  idRecorrencia: string,
  cobertura: EstadoCobertura,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            coberturaPorFatura: upsertCobertura(
              c.coberturaPorFatura,
              mesVencimento,
              idRecorrencia,
              cobertura,
            ),
          }
        : c,
    ),
  });
}

/**
 * Details a grouped subscription into individual services, replacing the group without double-counting (Test 22).
 */
export function detalharGrupoAssinaturas(
  estado: EstadoApp,
  cartaoId: string,
  grupoRecorrenciaId: string,
  servicosDetalhados: Array<{ nome: string; valorPrevistoCentavos: Centavos; observacao?: string }>,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      const grupo = c.recorrenciasMensais.find((r) => r.id === grupoRecorrenciaId);
      if (!grupo) return c;

      const atualizadas: RecorrenciaCartao[] = c.recorrenciasMensais.map((r) =>
        r.id === grupoRecorrenciaId ? { ...r, substituidaPorDetalhes: true, editadoManual: true } : r,
      );

      const novas: RecorrenciaCartao[] = servicosDetalhados.map((s, idx) => ({
        id: `${grupoRecorrenciaId}-det-${idx + 1}`,
        nome: s.nome,
        valorPrevistoCentavos: s.valorPrevistoCentavos,
        tipo: 'assinatura',
        situacao: 'confirmada',
        observacao: s.observacao ?? `Detalhado de "${grupo.nome}".`,
        diaIndicativoConferencia: null,
        pausadaAPartirDe: null,
        substituidaPorDetalhes: false,
        agrupamentoPaiId: grupoRecorrenciaId,
        ajustesPorMes: {},
        editadoManual: true,
      }));

      return {
        ...c,
        recorrenciasMensais: [...atualizadas, ...novas],
      };
    }),
  });
}

export function vincularValorRealRecorrenciaMes(
  estado: EstadoApp,
  cartaoId: string,
  recorrenciaId: string,
  mesVencimento: Competencia,
  valorRealCentavos: Centavos,
  cobertura?: EstadoCobertura,
  confirmadaNoMes = true,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      return {
        ...c,
        coberturaPorFatura: cobertura
          ? upsertCobertura(c.coberturaPorFatura, mesVencimento, recorrenciaId, cobertura)
          : c.coberturaPorFatura,
        recorrenciasMensais: c.recorrenciasMensais.map((r) =>
          r.id === recorrenciaId
            ? {
                ...r,
                editadoManual: true,
                ajustesPorMes: {
                  ...r.ajustesPorMes,
                  [mesVencimento]: {
                    ...r.ajustesPorMes[mesVencimento],
                    valorRealCentavos,
                    confirmadaNoMes,
                  },
                },
              }
            : r,
        ),
      };
    }),
  });
}

export function pausarRecorrenciaAPartirDe(
  estado: EstadoApp,
  cartaoId: string,
  recorrenciaId: string,
  mesInicioPausa: Competencia | null,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            recorrenciasMensais: c.recorrenciasMensais.map((r) =>
              r.id === recorrenciaId
                ? { ...r, pausadaAPartirDe: mesInicioPausa, editadoManual: true }
                : r,
            ),
          }
        : c,
    ),
  });
}

export function confirmarAncoraParcelamentoObservado(
  estado: EstadoApp,
  cartaoId: string,
  parcelamentoId: string,
  dados: {
    quantidadeOriginal?: number;
    valorParcelaCentavos?: Centavos;
    primeiroMesVencimento?: Competencia | null;
    proximaParcelaNumero?: number | null;
    proximoMesVencimento?: Competencia | null;
    diaPrevistoLancamento?: number | null;
  },
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            parcelamentosObservados: c.parcelamentosObservados.map((p) =>
              p.id === parcelamentoId
                ? {
                    ...p,
                    quantidadeOriginal: dados.quantidadeOriginal ?? p.quantidadeOriginal,
                    valorParcelaCentavos: dados.valorParcelaCentavos ?? p.valorParcelaCentavos,
                    primeiroMesVencimento:
                      dados.primeiroMesVencimento !== undefined
                        ? dados.primeiroMesVencimento
                        : p.primeiroMesVencimento,
                    proximaParcelaNumero:
                      dados.proximaParcelaNumero !== undefined
                        ? dados.proximaParcelaNumero
                        : p.proximaParcelaNumero,
                    proximoMesVencimento:
                      dados.proximoMesVencimento !== undefined
                        ? dados.proximoMesVencimento
                        : p.proximoMesVencimento,
                    diaPrevistoLancamento:
                      dados.diaPrevistoLancamento !== undefined
                        ? dados.diaPrevistoLancamento
                        : p.diaPrevistoLancamento,
                    editadoManual: true,
                  }
                : p,
            ),
          }
        : c,
    ),
  });
}

// ============================================================================
// Extra Income, Provisions, DDC, Proposals & Weekly Review Actions
// ============================================================================

export function adicionarOuAtualizarRendaExtra(
  estado: EstadoApp,
  servico: Omit<ServicoRendaExtra, 'id' | 'movimentoRecebimentoId'> & { id?: string },
): EstadoApp {
  const id = servico.id ?? gerarId('extra');
  const existe = estado.rendasExtras.some((s) => s.id === id);
  const novo: ServicoRendaExtra = {
    ...servico,
    id,
    movimentoRecebimentoId: existe
      ? (estado.rendasExtras.find((s) => s.id === id)?.movimentoRecebimentoId ?? null)
      : null,
  };

  return avancarRevisao({
    ...estado,
    rendasExtras: existe
      ? estado.rendasExtras.map((s) => (s.id === id ? novo : s))
      : [novo, ...estado.rendasExtras],
  });
}

/**
 * Confirms receipt of extra income, crediting net or gross appropriately without double-subtracting
 * already-recorded cash costs (Test 14).
 */
export function confirmarRecebimentoRendaExtra(
  estado: EstadoApp,
  servicoId: string,
  contaId: string,
  dataRecebimento: DataCivil,
): EstadoApp {
  const serv = estado.rendasExtras.find((s) => s.id === servicoId);
  if (!serv || serv.estado === 'recebido') return estado;

  const calc = calcularRendaExtra(serv);
  const valorCredito = serv.custosJaRegistradosNoCaixa
    ? serv.valorCombinadoCentavos
    : calc.liquidoCentavos;

  const movId = gerarId('mov-extra');
  const mov: MovimentoCaixa = {
    id: movId,
    tipo: 'entrada',
    descricao: `Renda extra: ${serv.descricao}`,
    contaId,
    categoriaId: null,
    meioPagamento: 'pix',
    estado: 'confirmado',
    origem: 'informado',
    valorPrevistoCentavos: valorCredito,
    valorRealizadoCentavos: valorCredito,
    desvioCentavos: 0,
    dataOcorrencia: dataRecebimento,
    dataVencimento: dataRecebimento,
    dataPagamento: dataRecebimento,
    mesFinanciado: extrairCompetencia(dataRecebimento),
    rendaExtraId: serv.id,
    criadoEm: new Date().toISOString(),
  };

  return avancarRevisao({
    ...estado,
    movimentos: [mov, ...estado.movimentos],
    rendasExtras: estado.rendasExtras.map((s) =>
      s.id === servicoId
        ? { ...s, estado: 'recebido', dataRecebimento, movimentoRecebimentoId: movId }
        : s,
    ),
  });
}

export function adicionarProvisaoAnual(
  estado: EstadoApp,
  dados: Omit<ProvisaoAnual, 'id' | 'liquidada' | 'movimentoLiquidacaoId'>,
): EstadoApp {
  const nova: ProvisaoAnual = {
    ...dados,
    id: gerarId('prov'),
    liquidada: false,
    movimentoLiquidacaoId: null,
  };
  return avancarRevisao({
    ...estado,
    provisoes: [nova, ...estado.provisoes],
  });
}

export function registrarDDC(
  estado: EstadoApp,
  ddc: Omit<HistoricoDDC, 'id' | 'criadoEm'>,
): EstadoApp {
  if (!estado.consignado) return estado;
  const novo: HistoricoDDC = {
    ...ddc,
    id: gerarId('ddc'),
    criadoEm: new Date().toISOString(),
  };
  return avancarRevisao({
    ...estado,
    consignado: {
      ...estado.consignado,
      saldoQuitacaoCentavos: ddc.saldoQuitacaoCentavos,
      prazoRestanteMeses: ddc.prazoRestanteMeses,
      dataBaseDDC: ddc.dataBase,
      sistemaAmortizacao: ddc.sistemaAmortizacao,
      ddcs: [novo, ...estado.consignado.ddcs],
    },
  });
}

export function adicionarPropostaConsignado(
  estado: EstadoApp,
  proposta: Omit<PropostaEmprestimo, 'id'>,
): EstadoApp {
  if (!estado.consignado) return estado;
  const nova: PropostaEmprestimo = {
    ...proposta,
    id: gerarId('prop'),
  };
  return avancarRevisao({
    ...estado,
    consignado: {
      ...estado.consignado,
      propostas: [nova, ...estado.consignado.propostas],
    },
  });
}

export function registrarAjusteConciliacaoBancaria(
  estado: EstadoApp,
  contaId: string,
  diferencaCentavos: Centavos,
  data: DataCivil,
  motivo: string,
): EstadoApp {
  if (diferencaCentavos === 0) return estado;
  const mov: MovimentoCaixa = {
    id: gerarId('ajuste'),
    tipo: 'ajuste_conciliacao',
    descricao: `Ajuste de conciliação: ${motivo.trim() || 'diferença observada no extrato'}`,
    contaId,
    categoriaId: null,
    meioPagamento: 'pix',
    estado: 'confirmado',
    origem: 'informado',
    valorPrevistoCentavos: diferencaCentavos,
    valorRealizadoCentavos: diferencaCentavos,
    desvioCentavos: 0,
    dataOcorrencia: data,
    dataVencimento: data,
    dataPagamento: data,
    mesFinanciado: extrairCompetencia(data),
    nota: 'Ajuste identificado após conferência de saldo bancário, preservando histórico anterior.',
    criadoEm: new Date().toISOString(),
  };

  return avancarRevisao({
    ...estado,
    movimentos: [mov, ...estado.movimentos],
  });
}

export function concluirRevisaoSemanal(
  estado: EstadoApp,
  registro: Omit<RegistroRevisaoSemanal, 'id'>,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    revisoesSemanais: [{ ...registro, id: gerarId('rev') }, ...estado.revisoesSemanais],
  });
}

// ============================================================================
// Additional Management Actions (Charges, Cards, Subscriptions, Categories, Loans)
// ============================================================================

/**
 * Turns pending bank charges (encargosPendentesCentavos > 0) into a single confirmed
 * cash movement and zeros the pending field atomically so it is NEVER double-counted.
 */
export function debitarEncargosPendentesNoExtrato(
  estado: EstadoApp,
  contaId: string,
  data: DataCivil,
  valorCentavos?: Centavos,
): EstadoApp {
  const conta = estado.contas.find((c) => c.id === contaId);
  if (!conta) return estado;
  const val = valorCentavos ?? conta.encargosPendentesCentavos ?? 0;
  if (val <= 0) return estado;

  const mov: MovimentoCaixa = {
    id: gerarId('mov-enc'),
    tipo: 'saida',
    descricao: `Encargos bancários / IOF (${conta.nome})`,
    contaId,
    categoriaId: null,
    meioPagamento: 'debito',
    estado: 'confirmado',
    origem: 'informado',
    valorPrevistoCentavos: val,
    valorRealizadoCentavos: val,
    desvioCentavos: 0,
    dataOcorrencia: data,
    dataVencimento: data,
    dataPagamento: data,
    mesFinanciado: extrairCompetencia(data),
    essencial: true,
    nota: 'Débito efetivo de juros/IOF conciliado a partir dos encargos pendentes.',
    criadoEm: new Date().toISOString(),
  };

  return avancarRevisao({
    ...estado,
    movimentos: [mov, ...estado.movimentos],
    contas: estado.contas.map((c) =>
      c.id === contaId ? { ...c, encargosPendentesCentavos: 0, encargosPendentesData: null } : c,
    ),
  });
}

export function adicionarNovoCartao(
  estado: EstadoApp,
  dados: {
    nome: string;
    diaFechamento: number | null;
    diaVencimento: number | null;
    limiteTotalCentavos: Centavos | null;
    mediaMensalCentavos: Centavos | null;
    primeiroMesRecorrencias: Competencia;
  },
): EstadoApp {
  const id = gerarId('card');
  const novo: CartaoCredito = {
    id,
    nome: dados.nome.trim() || 'Novo cartão',
    diaFechamento: dados.diaFechamento,
    diaVencimento: dados.diaVencimento,
    limiteTotalCentavos: dados.limiteTotalCentavos,
    mediaMensalCentavos: dados.mediaMensalCentavos,
    mediaCobreApenasDemaisGastos: false,
    origemReferencia: null,
    primeiroMesVencimentoRecorrencias: dados.primeiroMesRecorrencias,
    coberturaPadraoRecorrencias: dados.mediaMensalCentavos !== null ? 'media_total' : 'nao_incluida',
    coberturaPorFatura: [],
    recorrenciasMensais: [],
    parcelamentosObservados: [],
    faturas: [],
    compras: [],
    pagamentos: [],
    editadoManual: true,
  };
  return avancarRevisao({
    ...estado,
    cartoes: [...estado.cartoes, novo],
  });
}

export function atualizarConfiguracaoCartao(
  estado: EstadoApp,
  cartaoId: string,
  dados: {
    diaFechamento: number | null;
    diaVencimento: number | null;
    limiteTotalCentavos: Centavos | null;
    mediaMensalCentavos: Centavos | null;
    mediaCobreApenasDemaisGastos: boolean;
  },
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            ...dados,
            editadoManual: true,
          }
        : c,
    ),
  });
}

export function adicionarRecorrenciaCartao(
  estado: EstadoApp,
  cartaoId: string,
  dados: {
    nome: string;
    valorPrevistoCentavos: Centavos;
    tipo: TipoRecorrencia;
    situacao: SituacaoRecorrencia;
    observacao?: string | null;
    diaIndicativoConferencia?: number | null;
  },
): EstadoApp {
  const nova: RecorrenciaCartao = {
    id: gerarId('rec'),
    nome: dados.nome.trim(),
    valorPrevistoCentavos: dados.valorPrevistoCentavos,
    tipo: dados.tipo,
    situacao: dados.situacao,
    observacao: dados.observacao?.trim() || null,
    diaIndicativoConferencia: dados.diaIndicativoConferencia ?? null,
    pausadaAPartirDe: null,
    substituidaPorDetalhes: false,
    agrupamentoPaiId: null,
    ajustesPorMes: {},
    editadoManual: true,
  };
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? { ...c, recorrenciasMensais: [...c.recorrenciasMensais, nova] }
        : c,
    ),
  });
}

/**
 * Edits a recurring subscription/insurance on a card, optionally moving it to another card
 * or recording an actual variable amount for the current invoice month.
 */
export function editarRecorrenciaOuTrocarCartao(
  estado: EstadoApp,
  cartaoOrigemId: string,
  recorrenciaId: string,
  dados: {
    nome: string;
    valorPrevistoCentavos: Centavos;
    tipo: TipoRecorrencia;
    situacao: SituacaoRecorrencia;
    novoCartaoId: string;
    mesValorReal?: Competencia;
    valorRealNoMesCentavos?: Centavos | null;
  },
): EstadoApp {
  const origem = estado.cartoes.find((c) => c.id === cartaoOrigemId);
  const rec = origem?.recorrenciasMensais.find((r) => r.id === recorrenciaId);
  if (!origem || !rec) return estado;

  const ajustesPorMes = { ...rec.ajustesPorMes };
  if (dados.mesValorReal && dados.valorRealNoMesCentavos !== undefined && dados.valorRealNoMesCentavos !== null) {
    ajustesPorMes[dados.mesValorReal] = {
      ...ajustesPorMes[dados.mesValorReal],
      valorRealCentavos: dados.valorRealNoMesCentavos,
      confirmadaNoMes: true,
    };
  }

  const atualizada: RecorrenciaCartao = {
    ...rec,
    nome: dados.nome.trim() || rec.nome,
    valorPrevistoCentavos: dados.valorPrevistoCentavos,
    tipo: dados.tipo,
    situacao: dados.situacao,
    ajustesPorMes,
    editadoManual: true,
  };

  if (dados.novoCartaoId === cartaoOrigemId) {
    return avancarRevisao({
      ...estado,
      cartoes: estado.cartoes.map((c) =>
        c.id === cartaoOrigemId
          ? {
              ...c,
              recorrenciasMensais: c.recorrenciasMensais.map((r) =>
                r.id === recorrenciaId ? atualizada : r,
              ),
            }
          : c,
      ),
    });
  }

  // Move recurrence cleanly to target card
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id === cartaoOrigemId) {
        return {
          ...c,
          recorrenciasMensais: c.recorrenciasMensais.filter((r) => r.id !== recorrenciaId),
          coberturaPorFatura: c.coberturaPorFatura.filter((cf) => cf.idRecorrencia !== recorrenciaId),
        };
      }
      if (c.id === dados.novoCartaoId) {
        return {
          ...c,
          recorrenciasMensais: [...c.recorrenciasMensais, atualizada],
        };
      }
      return c;
    }),
  });
}

export function adicionarOuEditarCategoria(
  estado: EstadoApp,
  cat: Omit<CategoriaOrcamento, 'id' | 'icone' | 'ativa'> & { id?: string },
): EstadoApp {
  if (cat.id && estado.categorias.some((c) => c.id === cat.id)) {
    return avancarRevisao({
      ...estado,
      categorias: estado.categorias.map((c) =>
        c.id === cat.id ? { ...c, ...cat } : c,
      ),
    });
  }
  const nova: CategoriaOrcamento = {
    id: gerarId('cat'),
    nome: cat.nome.trim() || 'Nova categoria',
    baseMensalCentavos: Math.max(0, cat.baseMensalCentavos),
    metaTesteCentavos: Math.max(0, cat.metaTesteCentavos),
    diaVencimento: cat.diaVencimento,
    essencial: cat.essencial,
    flexivelSemanal: cat.flexivelSemanal,
    icone: 'Tag',
    ativa: true,
  };
  return avancarRevisao({
    ...estado,
    categorias: [...estado.categorias, nova],
  });
}

export function aportarNaProvisao(
  estado: EstadoApp,
  provisaoId: string,
  valorCentavos: Centavos,
): EstadoApp {
  if (valorCentavos <= 0) return estado;
  return avancarRevisao({
    ...estado,
    provisoes: estado.provisoes.map((p) =>
      p.id === provisaoId ? { ...p, reservadoCentavos: p.reservadoCentavos + valorCentavos } : p,
    ),
  });
}

export function cadastrarEmprestimoConsignado(
  estado: EstadoApp,
  dados: {
    credor: string;
    parcelaCentavos: Centavos;
    prazoOriginalMeses: number;
    jurosMensaisBp: BasisPoints | null;
    cetAnualBp: BasisPoints | null;
    contratadoEm: DataCivil | null;
  },
): EstadoApp {
  const novo: EmprestimoConsignado = {
    id: 'consignado-principal',
    credor: dados.credor.trim() || 'Instituição financeira',
    contratadoEm: dados.contratadoEm,
    valorSemIofCentavos: null,
    iofCentavos: null,
    valorFinanciadoCentavos: null,
    jurosMensaisBp: dados.jurosMensaisBp,
    cetMensalBp: null,
    cetAnualBp: dados.cetAnualBp,
    prazoOriginalMeses: dados.prazoOriginalMeses,
    parcelaCentavos: dados.parcelaCentavos,
    parcelaIndicadaEmFolha: null,
    proximoVencimentoExibido: null,
    primeiraParcelaCompensada: true,
    saldoQuitacaoCentavos: null,
    prazoRestanteMeses: null,
    dataBaseDDC: null,
    sistemaAmortizacao: null,
    pendenciaConciliacaoResolvida: true,
    debitoBancarioAdicionalCentavos: null,
    ddcs: [],
    propostas: [],
  };
  return avancarRevisao({
    ...estado,
    consignado: novo,
  });
}

export function removerPropostaConsignado(estado: EstadoApp, propostaId: string): EstadoApp {
  if (!estado.consignado) return estado;
  return avancarRevisao({
    ...estado,
    consignado: {
      ...estado.consignado,
      propostas: estado.consignado.propostas.filter((p) => p.id !== propostaId),
    },
  });
}

// ============================================================================
// Complete CRUD Actions: Edit/Delete Movements, Accounts, Cards, Items, Goals & Alerts
// ============================================================================

export function editarMovimentoCaixa(
  estado: EstadoApp,
  movimentoId: string,
  dados: {
    descricao: string;
    valorCentavos: Centavos;
    data: DataCivil | null;
    essencial?: boolean;
    extraordinaria?: boolean;
  },
): EstadoApp {
  const mov = estado.movimentos.find((m) => m.id === movimentoId);
  if (!mov || dados.valorCentavos < 0) return estado;

  let cartoes = estado.cartoes;
  if (mov.faturaVinculo) {
    const { cartaoId, pagamentoId } = mov.faturaVinculo;
    cartoes = estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            pagamentos: c.pagamentos.map((p) =>
              p.id === pagamentoId
                ? {
                    ...p,
                    dataPagamento: dados.data ?? p.dataPagamento,
                    valorCentavos: dados.valorCentavos,
                  }
                : p,
            ),
          }
        : c,
    );
  }

  return avancarRevisao({
    ...estado,
    cartoes,
    movimentos: estado.movimentos.map((m) => {
      if (m.id !== movimentoId) return m;
      const confirmado = m.estado === 'confirmado';
      return {
        ...m,
        descricao: dados.descricao.trim() || m.descricao,
        valorPrevistoCentavos: confirmado ? m.valorPrevistoCentavos : dados.valorCentavos,
        valorRealizadoCentavos: confirmado ? dados.valorCentavos : m.valorRealizadoCentavos,
        desvioCentavos: confirmado ? dados.valorCentavos - m.valorPrevistoCentavos : 0,
        dataOcorrencia: dados.data,
        dataVencimento: dados.data,
        dataPagamento: confirmado ? (dados.data ?? m.dataPagamento) : null,
        essencial: dados.essencial !== undefined ? dados.essencial : m.essencial,
        extraordinaria:
          dados.extraordinaria !== undefined ? dados.extraordinaria : m.extraordinaria,
        editadoManual: true,
      };
    }),
  });
}

export function adicionarContaBancaria(
  estado: EstadoApp,
  dados: {
    nome: string;
    tipo: Conta['tipo'];
    saldoInicialSemLimiteCentavos: Centavos;
    incluirNoCaixaOperacional: boolean;
    encargosPendentesCentavos: Centavos | null;
  },
): EstadoApp {
  const nova: Conta = {
    id: gerarId('conta'),
    nome: dados.nome.trim() || 'Nova conta',
    tipo: dados.tipo,
    saldoInicialSemLimiteCentavos: dados.saldoInicialSemLimiteCentavos,
    dataBaseSaldo: estado.dataReferenciaHoje,
    incluirNoCaixaOperacional: dados.incluirNoCaixaOperacional,
    encargosPendentesCentavos: dados.encargosPendentesCentavos,
    encargosPendentesData: null,
  };
  return avancarRevisao({
    ...estado,
    contas: [...estado.contas, nova],
  });
}

export function editarContaBancaria(
  estado: EstadoApp,
  contaId: string,
  dados: {
    nome: string;
    saldoInicialSemLimiteCentavos: Centavos;
    incluirNoCaixaOperacional: boolean;
    encargosPendentesCentavos: Centavos | null;
  },
): EstadoApp {
  const alvo = estado.contas.find((c) => c.id === contaId);
  if (!alvo) return estado;
  const qtdOperacionais = estado.contas.filter((c) => c.incluirNoCaixaOperacional).length;
  // Never allow demoting the sole operational account so daily cashflow stays valid
  const incluirFinal =
    alvo.incluirNoCaixaOperacional && qtdOperacionais <= 1 ? true : dados.incluirNoCaixaOperacional;

  return avancarRevisao({
    ...estado,
    contas: estado.contas.map((c) =>
      c.id === contaId
        ? {
            ...c,
            nome: dados.nome.trim() || c.nome,
            tipo: incluirFinal ? (c.tipo === 'reserva' ? 'corrente' : c.tipo) : 'reserva',
            saldoInicialSemLimiteCentavos: dados.saldoInicialSemLimiteCentavos,
            incluirNoCaixaOperacional: incluirFinal,
            encargosPendentesCentavos: dados.encargosPendentesCentavos,
          }
        : c,
    ),
  });
}

export function excluirContaBancaria(estado: EstadoApp, contaId: string): EstadoApp {
  if (estado.contas.length <= 1) return estado;
  const alvo = estado.contas.find((c) => c.id === contaId);
  if (!alvo) return estado;
  const qtdOperacionais = estado.contas.filter((c) => c.incluirNoCaixaOperacional).length;
  // Protect the last operational checking account from deletion
  if (alvo.incluirNoCaixaOperacional && qtdOperacionais <= 1) return estado;

  const restantes = estado.contas.filter((c) => c.id !== contaId);
  const contaFallbackId =
    restantes.find((c) => c.incluirNoCaixaOperacional)?.id ?? restantes[0].id;

  // Cancel card invoice payments whose movements belonged to the removed account
  const movsRemovidos = estado.movimentos.filter((m) => m.contaId === contaId);
  const pagamentosCancelados = new Set(
    movsRemovidos.filter((m) => m.faturaVinculo).map((m) => m.faturaVinculo!.pagamentoId),
  );
  const vinculosTransfRemovidos = new Set(
    movsRemovidos
      .map((m) => m.transferenciaVinculoId)
      .filter((v): v is string => Boolean(v)),
  );

  const cartoes =
    pagamentosCancelados.size > 0
      ? estado.cartoes.map((c) => ({
          ...c,
          pagamentos: c.pagamentos.map((p) =>
            pagamentosCancelados.has(p.id) ? { ...p, cancelado: true } : p,
          ),
        }))
      : estado.cartoes;

  return avancarRevisao({
    ...estado,
    contas: restantes,
    cartoes,
    provisoes: estado.provisoes.map((p) =>
      p.contaId === contaId ? { ...p, contaId: contaFallbackId } : p,
    ),
    movimentos: estado.movimentos.filter(
      (m) =>
        m.contaId !== contaId &&
        !(m.transferenciaVinculoId && vinculosTransfRemovidos.has(m.transferenciaVinculoId)),
    ),
  });
}

export function excluirCartaoCredito(estado: EstadoApp, cartaoId: string): EstadoApp {
  const restantes = estado.cartoes.filter((c) => c.id !== cartaoId);
  if (restantes.length === estado.cartoes.length) return estado;
  return avancarRevisao({
    ...estado,
    cartoes: restantes,
    // Keep historical bank statement entries intact, just detach deleted card reference
    movimentos: estado.movimentos.map((m) =>
      m.faturaVinculo?.cartaoId === cartaoId ? { ...m, faturaVinculo: null } : m,
    ),
    preferencias: {
      ...estado.preferencias,
      ultimoCartaoId:
        estado.preferencias.ultimoCartaoId === cartaoId
          ? (restantes[0]?.id ?? null)
          : estado.preferencias.ultimoCartaoId,
    },
  });
}

export function excluirRecorrenciaCartao(
  estado: EstadoApp,
  cartaoId: string,
  recorrenciaId: string,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            recorrenciasMensais: c.recorrenciasMensais.filter((r) => r.id !== recorrenciaId),
            coberturaPorFatura: c.coberturaPorFatura.filter(
              (cf) => cf.idRecorrencia !== recorrenciaId,
            ),
          }
        : c,
    ),
  });
}

export function alternarSinalizacaoRecorrencia(
  estado: EstadoApp,
  cartaoId: string,
  recorrenciaId: string,
  campo: 'poucoUsada' | 'sobreposicaoConfirmada',
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            recorrenciasMensais: c.recorrenciasMensais.map((r) =>
              r.id === recorrenciaId ? { ...r, [campo]: !r[campo], editadoManual: true } : r,
            ),
          }
        : c,
    ),
  });
}

export function editarParcelamentoObservado(
  estado: EstadoApp,
  cartaoId: string,
  parcelamentoId: string,
  dados: {
    estabelecimento: string;
    valorParcelaCentavos: Centavos;
    quantidadeOriginal?: number | null;
  },
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            parcelamentosObservados: c.parcelamentosObservados.map((p) =>
              p.id === parcelamentoId
                ? {
                    ...p,
                    estabelecimento: dados.estabelecimento.trim() || p.estabelecimento,
                    valorParcelaCentavos: dados.valorParcelaCentavos,
                    quantidadeOriginal:
                      dados.quantidadeOriginal !== undefined
                        ? dados.quantidadeOriginal
                        : p.quantidadeOriginal,
                    editadoManual: true,
                  }
                : p,
            ),
          }
        : c,
    ),
  });
}

export function excluirParcelamentoObservado(
  estado: EstadoApp,
  cartaoId: string,
  parcelamentoId: string,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            parcelamentosObservados: c.parcelamentosObservados.filter(
              (p) => p.id !== parcelamentoId,
            ),
          }
        : c,
    ),
  });
}

export function editarCompraCartao(
  estado: EstadoApp,
  cartaoId: string,
  compraId: string,
  dados: { descricao: string; valorTotalCentavos: Centavos },
): EstadoApp {
  if (dados.valorTotalCentavos <= 0) return estado;
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      return {
        ...c,
        compras: c.compras.map((comp) => {
          if (comp.id !== compraId) return comp;
          const novosValores = distribuirParcelas(
            Math.abs(dados.valorTotalCentavos),
            Math.max(1, comp.quantidadeParcelas),
          );
          return {
            ...comp,
            descricao: dados.descricao.trim() || comp.descricao,
            valorTotalCentavos: Math.abs(dados.valorTotalCentavos),
            parcelas: comp.parcelas.map((p, idx) => ({
              ...p,
              valorCentavos: novosValores[idx] ?? p.valorCentavos,
            })),
          };
        }),
      };
    }),
  });
}

export function excluirCompraCartao(
  estado: EstadoApp,
  cartaoId: string,
  compraId: string,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? { ...c, compras: c.compras.filter((comp) => comp.id !== compraId) }
        : c,
    ),
  });
}

export function excluirCategoriaOrcamento(estado: EstadoApp, categoriaId: string): EstadoApp {
  const restantes = estado.categorias.filter((c) => c.id !== categoriaId);
  return avancarRevisao({
    ...estado,
    categorias: restantes,
    movimentos: estado.movimentos.map((m) =>
      m.categoriaId === categoriaId ? { ...m, categoriaId: null } : m,
    ),
    provisoes: estado.provisoes.map((p) =>
      p.categoriaId === categoriaId ? { ...p, categoriaId: null } : p,
    ),
    preferencias: {
      ...estado.preferencias,
      ultimaCategoriaId:
        estado.preferencias.ultimaCategoriaId === categoriaId
          ? (restantes[0]?.id ?? null)
          : estado.preferencias.ultimaCategoriaId,
    },
  });
}

export function excluirProvisaoAnual(estado: EstadoApp, provisaoId: string): EstadoApp {
  return avancarRevisao({
    ...estado,
    provisoes: estado.provisoes.filter((p) => p.id !== provisaoId),
    movimentos: estado.movimentos.map((m) =>
      m.provisaoId === provisaoId ? { ...m, provisaoId: null } : m,
    ),
  });
}

export function excluirServicoRendaExtra(estado: EstadoApp, servicoId: string): EstadoApp {
  return avancarRevisao({
    ...estado,
    rendasExtras: estado.rendasExtras.filter((s) => s.id !== servicoId),
    movimentos: estado.movimentos.map((m) =>
      m.rendaExtraId === servicoId ? { ...m, rendaExtraId: null } : m,
    ),
  });
}

export function excluirConsignado(estado: EstadoApp): EstadoApp {
  if (!estado.consignado) return estado;
  return avancarRevisao({
    ...estado,
    consignado: null,
  });
}

export function removerDDC(estado: EstadoApp, ddcId: string): EstadoApp {
  if (!estado.consignado) return estado;
  const restantes = estado.consignado.ddcs.filter((d) => d.id !== ddcId);
  const ultimo = restantes[0] ?? null;
  return avancarRevisao({
    ...estado,
    consignado: {
      ...estado.consignado,
      ddcs: restantes,
      saldoQuitacaoCentavos: ultimo?.saldoQuitacaoCentavos ?? null,
      prazoRestanteMeses: ultimo?.prazoRestanteMeses ?? null,
      dataBaseDDC: ultimo?.dataBase ?? null,
      sistemaAmortizacao: ultimo?.sistemaAmortizacao ?? null,
    },
  });
}

export function adicionarPosicaoReserva(
  estado: EstadoApp,
  dados: Omit<PosicaoReserva, 'id'>,
): EstadoApp {
  const nova: PosicaoReserva = { ...dados, id: gerarId('posres') };
  return avancarRevisao({
    ...estado,
    posicoesReserva: [nova, ...(estado.posicoesReserva ?? [])],
  });
}

export function excluirPosicaoReserva(estado: EstadoApp, posicaoId: string): EstadoApp {
  return avancarRevisao({
    ...estado,
    posicoesReserva: (estado.posicoesReserva ?? []).filter((p) => p.id !== posicaoId),
    metasFinanceiras: (estado.metasFinanceiras ?? []).map((m) =>
      m.posicaoVinculadaId === posicaoId ? { ...m, posicaoVinculadaId: null } : m,
    ),
  });
}

export function adicionarMetaFinanceira(
  estado: EstadoApp,
  dados: Omit<MetaFinanceira, 'id'>,
): EstadoApp {
  const nova: MetaFinanceira = { ...dados, id: gerarId('meta') };
  return avancarRevisao({
    ...estado,
    metasFinanceiras: [nova, ...(estado.metasFinanceiras ?? [])],
  });
}

export function excluirMetaFinanceira(estado: EstadoApp, metaId: string): EstadoApp {
  return avancarRevisao({
    ...estado,
    metasFinanceiras: (estado.metasFinanceiras ?? []).filter((m) => m.id !== metaId),
  });
}

export function atualizarEstadoAlerta(
  estado: EstadoApp,
  chave: string,
  patch: Omit<EstadoAlertaPersistido, 'chave'>,
): EstadoApp {
  return avancarRevisao({
    ...estado,
    alertasEstado: {
      ...(estado.alertasEstado ?? {}),
      [chave]: { ...patch, chave },
    },
  });
}

// ============================================================================
// Financial Reality Profile, Multi-Debt Inventory & 90-Day Plan Progress
// ============================================================================

export function criarPerfilFinanceiroPadrao(): PerfilFinanceiroUsuario {
  return {
    focoPrincipal: 'fechar_mes',
    focosSelecionados: ['fechar_mes'],
    estabilidadeRenda: 'estavel',
    rendaMesFracoCentavos: null,
    possuiDependentes: false,
    possuiSegundaRendaCasa: false,
    valorSegundaRendaCentavos: null,
    habitoDesafio: 'sem_destino',
    habitosSelecionados: ['sem_destino'],
    temGarantiaEmRisco: false,
    usaChequeEspecialOuRotativo: false,
    parcelasNaoCabemNaRenda: false,
    pisoCaixaDesejadoCentavos: 30000,
    valorGatilhoImpulsoCentavos: 15000,
    possuiInvestimentos: false,
    patrimonioInvestidoCentavos: null,
    toleranciaQuedaPct: null,
    preenchidoEm: null,
  };
}

export function atualizarPerfilFinanceiro(
  estado: EstadoApp,
  patch: Partial<PerfilFinanceiroUsuario>,
  opcoes: { marcarPreenchido?: boolean } = {},
): EstadoApp {
  const base = criarPerfilFinanceiroPadrao();
  const atual = { ...base, ...(estado.perfilFinanceiro ?? {}) };
  const mesclado: PerfilFinanceiroUsuario = { ...atual, ...patch };

  const focosLimpos = (() => {
    if (patch.focosSelecionados !== undefined) {
      const dedup = Array.from(new Set(patch.focosSelecionados));
      if (dedup.length > 0) return dedup;
      return [patch.focoPrincipal ?? atual.focoPrincipal];
    }
    if (patch.focoPrincipal !== undefined) {
      return [patch.focoPrincipal];
    }
    const exist = atual.focosSelecionados?.length
      ? Array.from(new Set([atual.focoPrincipal, ...atual.focosSelecionados]))
      : [atual.focoPrincipal];
    return exist;
  })();

  const habitosLimpos = (() => {
    if (patch.habitosSelecionados !== undefined) {
      const dedup = Array.from(new Set(patch.habitosSelecionados));
      if (dedup.length > 0) return dedup;
      return [patch.habitoDesafio ?? atual.habitoDesafio];
    }
    if (patch.habitoDesafio !== undefined) {
      return [patch.habitoDesafio];
    }
    const exist = atual.habitosSelecionados?.length
      ? Array.from(new Set([atual.habitoDesafio, ...atual.habitosSelecionados]))
      : [atual.habitoDesafio];
    return exist;
  })();

  const pisoLimpo =
    typeof mesclado.pisoCaixaDesejadoCentavos === 'number' &&
    Number.isFinite(mesclado.pisoCaixaDesejadoCentavos)
      ? Math.max(0, Math.round(mesclado.pisoCaixaDesejadoCentavos))
      : base.pisoCaixaDesejadoCentavos;
  const gatilhoLimpo =
    typeof mesclado.valorGatilhoImpulsoCentavos === 'number' &&
    Number.isFinite(mesclado.valorGatilhoImpulsoCentavos)
      ? Math.max(0, Math.round(mesclado.valorGatilhoImpulsoCentavos))
      : base.valorGatilhoImpulsoCentavos;

  const limparPositivoOuNull = (val: number | null | undefined): number | null =>
    typeof val === 'number' && Number.isFinite(val) && Math.round(val) > 0
      ? Math.round(val)
      : null;

  const estabilidade = mesclado.estabilidadeRenda;
  const possuiSegunda = Boolean(mesclado.possuiSegundaRendaCasa);
  const possuiInv = Boolean(mesclado.possuiInvestimentos);
  const marcarPreenchido = opcoes.marcarPreenchido !== false;

  const preenchidoEmFinal =
    patch.preenchidoEm !== undefined
      ? patch.preenchidoEm
      : marcarPreenchido
        ? new Date().toISOString()
        : atual.preenchidoEm;

  return avancarRevisao({
    ...estado,
    perfilFinanceiro: {
      ...mesclado,
      focoPrincipal: focosLimpos[0],
      focosSelecionados: focosLimpos,
      habitoDesafio: habitosLimpos[0],
      habitosSelecionados: habitosLimpos,
      pisoCaixaDesejadoCentavos: pisoLimpo,
      valorGatilhoImpulsoCentavos: gatilhoLimpo,
      rendaMesFracoCentavos:
        estabilidade === 'estavel' ? null : limparPositivoOuNull(mesclado.rendaMesFracoCentavos),
      possuiSegundaRendaCasa: possuiSegunda,
      valorSegundaRendaCentavos: possuiSegunda
        ? limparPositivoOuNull(mesclado.valorSegundaRendaCentavos)
        : null,
      possuiInvestimentos: possuiInv,
      patrimonioInvestidoCentavos: possuiInv
        ? limparPositivoOuNull(mesclado.patrimonioInvestidoCentavos)
        : null,
      toleranciaQuedaPct:
        typeof mesclado.toleranciaQuedaPct === 'number' && Number.isFinite(mesclado.toleranciaQuedaPct)
          ? Math.max(0, Math.min(100, Math.round(mesclado.toleranciaQuedaPct)))
          : null,
      preenchidoEm: preenchidoEmFinal,
    },
  });
}

const IDS_DIVIDA_RESERVADOS = new Set(['consignado-contrato-principal']);

export function adicionarOuEditarDividaInventario(
  estado: EstadoApp,
  dados: Omit<DividaInventario, 'id'> & { id?: string },
): EstadoApp {
  const credorLimpo = dados.credor.trim();
  const saldoLimpo = Number.isFinite(dados.saldoQuitacaoCentavos)
    ? Math.round(dados.saldoQuitacaoCentavos)
    : 0;
  if (!credorLimpo || saldoLimpo <= 0) return estado;

  const taxaLimpa = Number.isFinite(dados.taxaMensalBp)
    ? Math.max(0, Math.min(10000, Math.round(dados.taxaMensalBp)))
    : 0;
  const minimoLimpo = Number.isFinite(dados.pagamentoMinimoCentavos)
    ? Math.max(0, Math.round(dados.pagamentoMinimoCentavos))
    : 0;
  const cetLimpo =
    dados.cetAnualBp !== null && Number.isFinite(dados.cetAnualBp)
      ? Math.max(0, Math.min(1000000, Math.round(dados.cetAnualBp)))
      : null;
  const mesesLimpos =
    dados.mesesRestantes !== null &&
    Number.isFinite(dados.mesesRestantes) &&
    Math.round(dados.mesesRestantes) > 0
      ? Math.round(dados.mesesRestantes)
      : null;
  const diaLimpo =
    dados.diaVencimento !== null &&
    Number.isInteger(dados.diaVencimento) &&
    dados.diaVencimento >= 1 &&
    dados.diaVencimento <= 31
      ? dados.diaVencimento
      : null;

  const lista = estado.dividasInventario ?? [];
  const rawId = dados.id?.trim() ?? '';
  const idSeguro =
    rawId && !IDS_DIVIDA_RESERVADOS.has(rawId) && !rawId.startsWith('rotativo-')
      ? rawId
      : gerarId('div');

  const normalizada: DividaInventario = {
    ...dados,
    id: idSeguro,
    credor: credorLimpo,
    saldoQuitacaoCentavos: saldoLimpo,
    taxaMensalBp: taxaLimpa,
    cetAnualBp: cetLimpo,
    pagamentoMinimoCentavos: minimoLimpo,
    mesesRestantes: mesesLimpos,
    diaVencimento: diaLimpo,
    proximaAcao: dados.proximaAcao?.trim() || null,
  };

  if (rawId && lista.some((d) => d.id === rawId)) {
    return avancarRevisao({
      ...estado,
      dividasInventario: lista.map((d) => (d.id === rawId ? normalizada : d)),
    });
  }
  return avancarRevisao({
    ...estado,
    dividasInventario: [normalizada, ...lista],
  });
}

export function excluirDividaInventario(estado: EstadoApp, dividaId: string): EstadoApp {
  const lista = estado.dividasInventario ?? [];
  const filtrada = lista.filter((d) => d.id !== dividaId);
  if (filtrada.length === lista.length) return estado;
  return avancarRevisao({
    ...estado,
    dividasInventario: filtrada,
  });
}

export function alternarMarcoPlano90Dias(
  estado: EstadoApp,
  marcoId: string,
  concluido?: boolean,
): EstadoApp {
  const chave = marcoId.trim();
  if (!chave) return estado;
  const mapa = { ...(estado.plano90Dias ?? {}) };
  mapa[chave] = concluido !== undefined ? concluido : !mapa[chave];
  return avancarRevisao({
    ...estado,
    plano90Dias: mapa,
  });
}

// ============================================================================
// Exports: CSV Movements (read-only) & Local .ics Weekly Reminder
// ============================================================================

export function exportarMovimentosCSV(estado: EstadoApp): string {
  const header = [
    'Data',
    'Competência',
    'Tipo',
    'Estado',
    'Descrição',
    'Conta',
    'Categoria',
    'Meio',
    'Previsto (BRL)',
    'Realizado (BRL)',
    'Desvio (BRL)',
    'Nota',
  ];

  const contaMap = new Map(estado.contas.map((c) => [c.id, c.nome]));
  const catMap = new Map(estado.categorias.map((c) => [c.id, c.nome]));

  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const rows = estado.movimentos.map((m) => [
    formatarDataBR(m.dataPagamento ?? m.dataVencimento ?? m.dataOcorrencia),
    m.mesFinanciado,
    m.tipo,
    m.estado,
    m.descricao,
    contaMap.get(m.contaId) ?? m.contaId,
    m.categoriaId ? (catMap.get(m.categoriaId) ?? m.categoriaId) : '',
    m.meioPagamento,
    formatBRL(m.valorPrevistoCentavos),
    m.valorRealizadoCentavos !== null ? formatBRL(m.valorRealizadoCentavos) : '',
    formatBRL(m.desvioCentavos),
    m.nota ?? '',
  ]);

  return [header, ...rows].map((r) => r.map(escapeCsv).join(';')).join('\r\n');
}

/**
 * Generates a neutral local .ics calendar file for weekly 10-minute review (zero financial values exposed!).
 */
export function gerarICSRevisaoSemanal(diaSemana: number, hora: string): string {
  const diasRRULE = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const byDay = diasRRULE[Math.max(0, Math.min(6, diaSemana))] ?? 'SU';
  const [hh, mm] = (hora || '09:30').split(':').map((n) => String(Number(n) || 0).padStart(2, '0'));

  const [y, m, d] = hojeSaoPaulo().split('-');
  const dtStart = `${y}${m}${d}T${hh}${mm}00`;
  const uid = `prumo-revisao-semanal-${y}${m}${d}@local`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Prumo//Rotina Semanal//PT-BR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTART;TZID=America/Sao_Paulo:${dtStart}`,
    'DURATION:PT10M',
    `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
    'SUMMARY:Rotina semanal de organização (10 min)',
    'DESCRIPTION:Conferir saldo em conta, faturas dos cartões, vencimentos dos próximos 7 dias e escolher uma ação prática para a semana.',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Updates payroll credit day, optional monthly help credit day, and whether the current
 * calendar month's bills are already paid (so the next salary funds the following month).
 * Synchronizes the predicted salary movement cleanly without touching confirmed movements.
 */
export function atualizarCicloSalarioEPrimeiroMes(
  estado: EstadoApp,
  params: {
    diaHabitualCredito?: number | null;
    diaAjuda?: number | null;
    mesAtualJaPago?: boolean;
  },
): EstadoApp {
  const hoje = estado.dataReferenciaHoje;
  const compHoje = extrairCompetencia(hoje);
  const proximaComp = adicionarMeses(compHoje, 1);

  const folhaAnterior = estado.folha;
  const estavaNoMesFuturo = Boolean(
    folhaAnterior && compararCompetencias(folhaAnterior.primeiroMesFinanciado, compHoje) > 0,
  );
  const revertendoMesFuturoParaAtual =
    params.mesAtualJaPago === false && estavaNoMesFuturo;

  const ajudaAnterior = estado.ajudaMensal;
  const novaAjuda = ajudaAnterior
    ? {
        ...ajudaAnterior,
        diaCredito:
          params.diaAjuda !== undefined ? params.diaAjuda : ajudaAnterior.diaCredito,
        aPartirDe:
          params.mesAtualJaPago === true && folhaAnterior !== null
            ? compararCompetencias(ajudaAnterior.aPartirDe, proximaComp) > 0
              ? ajudaAnterior.aPartirDe
              : proximaComp
            : revertendoMesFuturoParaAtual &&
                compararCompetencias(ajudaAnterior.aPartirDe, compHoje) > 0
              ? compHoje
              : ajudaAnterior.aPartirDe,
      }
    : null;

  const ajudaMudou =
    novaAjuda !== null &&
    ajudaAnterior !== null &&
    (novaAjuda.diaCredito !== ajudaAnterior.diaCredito ||
      novaAjuda.aPartirDe !== ajudaAnterior.aPartirDe);

  if (!folhaAnterior) {
    if (!ajudaMudou) return estado;
    return avancarRevisao({
      ...estado,
      ajudaMensal: novaAjuda,
    });
  }

  const novoDia =
    params.diaHabitualCredito !== undefined
      ? params.diaHabitualCredito
      : folhaAnterior.diaHabitualCredito;

  const novoPrimeiroMes: Competencia =
    params.mesAtualJaPago === true
      ? compararCompetencias(folhaAnterior.primeiroMesFinanciado, proximaComp) > 0
        ? folhaAnterior.primeiroMesFinanciado
        : proximaComp
      : revertendoMesFuturoParaAtual
        ? compHoje
        : folhaAnterior.primeiroMesFinanciado;

  let novaDataPrimeiroCredito: DataCivil | null = folhaAnterior.dataPrimeiroCreditoPrevisto;

  if (revertendoMesFuturoParaAtual) {
    novaDataPrimeiroCredito = null;
  } else if (compararCompetencias(novoPrimeiroMes, compHoje) > 0) {
    if (novoDia !== null) {
      const candidatoMesAtual = resolverDiaNoMes(compHoje, novoDia);
      novaDataPrimeiroCredito =
        compararDatas(candidatoMesAtual, hoje) > 0
          ? candidatoMesAtual
          : resolverDiaNoMes(novoPrimeiroMes, novoDia);
    } else if (
      folhaAnterior.diaHabitualCredito === null &&
      folhaAnterior.dataPrimeiroCreditoPrevisto &&
      novoPrimeiroMes === folhaAnterior.primeiroMesFinanciado
    ) {
      // User never had a habitual day and did not alter it: preserve imported first credit date
      novaDataPrimeiroCredito = folhaAnterior.dataPrimeiroCreditoPrevisto;
    } else {
      novaDataPrimeiroCredito = null;
    }
  } else if (novoDia !== null && folhaAnterior.dataPrimeiroCreditoPrevisto) {
    // Preserve rollover competence (e.g., Dec -> Jan) while updating the credit day
    novaDataPrimeiroCredito = resolverDiaNoMes(
      extrairCompetencia(folhaAnterior.dataPrimeiroCreditoPrevisto),
      novoDia,
    );
  } else if (novoDia === null && folhaAnterior.diaHabitualCredito !== null) {
    novaDataPrimeiroCredito = null;
  }

  const contaPrincipalId =
    estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
    estado.contas[0]?.id ??
    'principal';

  const chaveAlvo = `salario:${novoPrimeiroMes}`;
  const chaveAnterior = `salario:${folhaAnterior.primeiroMesFinanciado}`;
  const precisaMovimentoPrevisto =
    compararCompetencias(novoPrimeiroMes, compHoje) > 0 &&
    novaDataPrimeiroCredito !== null &&
    folhaAnterior.liquidoCreditadoCentavos > 0;

  const jaConfirmadoAlvo = estado.movimentos.some(
    (m) => m.chaveOcorrencia === chaveAlvo && m.estado === 'confirmado',
  );

  // Strip stale auto-managed unconfirmed salary predictions (and legacy unconfirmed future salary when reverting)
  let movimentosAtualizados = estado.movimentos.filter((m) => {
    if (m.estado !== 'previsto') return true;
    if (m.id.startsWith('mov-salario-ciclo:') && m.chaveOcorrencia !== chaveAlvo) {
      return false;
    }
    if (
      revertendoMesFuturoParaAtual &&
      m.chaveOcorrencia === chaveAnterior &&
      (m.id.startsWith('mov-salario-ciclo:') ||
        m.id === `mov-salario-${folhaAnterior.primeiroMesFinanciado}`)
    ) {
      return false;
    }
    return true;
  });

  if (precisaMovimentoPrevisto && novaDataPrimeiroCredito && !jaConfirmadoAlvo) {
    const existePrevistoAlvo = movimentosAtualizados.some(
      (m) => m.chaveOcorrencia === chaveAlvo && m.estado === 'previsto',
    );
    if (existePrevistoAlvo) {
      movimentosAtualizados = movimentosAtualizados.map((m) =>
        m.chaveOcorrencia === chaveAlvo && m.estado === 'previsto'
          ? {
              ...m,
              valorPrevistoCentavos: folhaAnterior.liquidoCreditadoCentavos,
              dataOcorrencia: novaDataPrimeiroCredito,
              dataVencimento: novaDataPrimeiroCredito,
              mesFinanciado: novoPrimeiroMes,
              origem: 'informado',
            }
          : m,
      );
    } else {
      const novoMov: MovimentoCaixa = {
        id: `mov-salario-ciclo:${novoPrimeiroMes}`,
        chaveOcorrencia: chaveAlvo,
        tipo: 'entrada',
        descricao: `Salário líquido (${formatarCompetenciaBR(novoPrimeiroMes, true)})`,
        contaId: contaPrincipalId,
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: folhaAnterior.liquidoCreditadoCentavos,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: novaDataPrimeiroCredito,
        dataVencimento: novaDataPrimeiroCredito,
        dataPagamento: null,
        mesFinanciado: novoPrimeiroMes,
        essencial: true,
        criadoEm: new Date().toISOString(),
      };
      movimentosAtualizados = [novoMov, ...movimentosAtualizados];
    }
  } else if (!precisaMovimentoPrevisto) {
    movimentosAtualizados = movimentosAtualizados.filter((m) => {
      if (m.estado !== 'previsto') return true;
      if (m.id.startsWith('mov-salario-ciclo:')) return false;
      if (
        novaDataPrimeiroCredito === null &&
        m.id === `mov-salario-${novoPrimeiroMes}` &&
        m.chaveOcorrencia === chaveAlvo
      ) {
        return false;
      }
      return true;
    });
  }

  return avancarRevisao({
    ...estado,
    folha: {
      ...folhaAnterior,
      diaHabitualCredito: novoDia,
      primeiroMesFinanciado: novoPrimeiroMes,
      dataPrimeiroCreditoPrevisto: novaDataPrimeiroCredito,
    },
    ajudaMensal: novaAjuda,
    movimentos: movimentosAtualizados,
  });
}

/**
 * Marks or unmarks a single monthly budget category as already paid outside the app for a given
 * competence (zeroes its remaining cash obligation for that month without double-debiting current bank balance).
 */
export function marcarCategoriaJaPagaNoMes(
  estado: EstadoApp,
  categoriaId: string,
  competencia: Competencia,
  jaPaga: boolean,
): EstadoApp {
  const existe = estado.categorias.some((c) => c.id === categoriaId);
  if (!existe) return estado;

  return avancarRevisao({
    ...estado,
    categorias: estado.categorias.map((c) => {
      if (c.id !== categoriaId) return c;
      const atuais = c.mesesJaPagosSemDebito ?? [];
      const atualizados = jaPaga
        ? Array.from(new Set([...atuais, competencia])).sort()
        : atuais.filter((comp) => comp !== competencia);
      return {
        ...c,
        mesesJaPagosSemDebito: atualizados,
      };
    }),
  });
}

/**
 * Marks or unmarks all active monthly categories with positive budget as already paid outside the app
 * for a given competence without touching bank account balances.
 */
export function marcarTodasCategoriasJaPagasNoMes(
  estado: EstadoApp,
  competencia: Competencia,
  jaPagas: boolean,
): EstadoApp {
  const prevMes = jaPagas ? calcularPrevisaoMensal(estado, competencia, 0) : null;
  const idsComRestante = new Set(
    prevMes
      ? prevMes.categoriasDetalhe
          .filter((c) => c.restanteCentavos > 0)
          .map((c) => c.categoriaId)
      : [],
  );
  let alterou = false;

  const categorias = estado.categorias.map((c) => {
    if (!c.ativa) return c;
    if (jaPagas && !idsComRestante.has(c.id)) return c;

    const atuais = c.mesesJaPagosSemDebito ?? [];
    const jaEsta = atuais.includes(competencia);
    if (jaPagas && !jaEsta) {
      alterou = true;
      return {
        ...c,
        mesesJaPagosSemDebito: Array.from(new Set([...atuais, competencia])).sort(),
      };
    }
    if (!jaPagas && jaEsta) {
      alterou = true;
      return {
        ...c,
        mesesJaPagosSemDebito: atuais.filter((comp) => comp !== competencia),
      };
    }
    return c;
  });

  if (!alterou) return estado;
  return avancarRevisao({
    ...estado,
    categorias,
  });
}
