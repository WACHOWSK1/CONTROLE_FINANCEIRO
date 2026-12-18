import type {
  Centavos,
  Competencia,
  DataCivil,
  EstadoApp,
  ProvisaoAnual,
  ServicoRendaExtra,
} from './types';
import { calcularFaturaMes, type ResumoFaturaMes } from './cards';
import {
  adicionarDias,
  adicionarMeses,
  compararCompetencias,
  compararDatas,
  diferencaDias,
  extrairCompetencia,
  listarCompetencias,
  resolverDiaNoMes,
  ultimoDiaDoMes,
} from './date';
import { distribuirParcelas } from './money';

export interface OpcoesCenario {
  usarMetasCorte?: boolean;
  incluirAjudaMensal?: boolean;
  provisaoTesteAtiva?: boolean;
  hipoteseFatura?: 'prudente' | 'minima';
  incluirRendaExtraCombinada?: boolean;
  parcelaConsignadoSimuladaCentavos?: Centavos | null;
  extraAmortizacaoCentavos?: Centavos;
  /** Map of `${cartaoId}:${mesVencimento}` -> extra centavos (for purchase simulations) */
  acrescimoFaturaSimulado?: Record<string, Centavos>;
  /** Map of `${cartaoId}:${mesVencimento}` -> map of parcId -> valorProvisorioCentavos */
  hipotesesParcelasRevisao?: Record<string, Record<string, Centavos>>;
}

export interface ResumoSaldoContas {
  saldoOperacionalRealCentavos: Centavos;
  saldoReservaSeparadaCentavos: Centavos;
  patrimonioAgregadoCentavos: Centavos;
  porConta: Record<string, Centavos>;
}

/**
 * Computes real balance of each account starting from `saldoInicialSemLimiteCentavos`
 * plus ONLY confirmed ('confirmado') cash movements. Overdraft and card limits are NEVER included.
 */
export function calcularSaldosContas(estado: EstadoApp): ResumoSaldoContas {
  const porConta: Record<string, Centavos> = {};
  for (const conta of estado.contas) {
    porConta[conta.id] = conta.saldoInicialSemLimiteCentavos;
  }

  for (const mov of estado.movimentos) {
    if (mov.estado !== 'confirmado') continue;
    const valor = mov.valorRealizadoCentavos ?? mov.valorPrevistoCentavos;
    if (!(mov.contaId in porConta)) {
      porConta[mov.contaId] = 0;
    }
    if (mov.tipo === 'entrada' || mov.tipo === 'transferencia_entrada') {
      porConta[mov.contaId] += valor;
    } else if (mov.tipo === 'saida' || mov.tipo === 'transferencia_saida') {
      porConta[mov.contaId] -= valor;
    } else if (mov.tipo === 'ajuste_conciliacao') {
      porConta[mov.contaId] += valor;
    }
  }

  let saldoOperacionalRealCentavos = 0;
  let saldoReservaSeparadaCentavos = 0;

  for (const conta of estado.contas) {
    const saldo = porConta[conta.id] ?? 0;
    if (conta.incluirNoCaixaOperacional) {
      saldoOperacionalRealCentavos += saldo;
    } else {
      saldoReservaSeparadaCentavos += saldo;
    }
  }

  return {
    saldoOperacionalRealCentavos,
    saldoReservaSeparadaCentavos,
    patrimonioAgregadoCentavos: saldoOperacionalRealCentavos + saldoReservaSeparadaCentavos,
    porConta,
  };
}

export interface ResumoVirada {
  competenciaDezembro: Competencia;
  primeiroMesFinanciado: Competencia;
  saldoInicialOperacionalCentavos: Centavos;
  /** Actual confirmed balance right now in operational accounts */
  saldoRealAtualCentavos: Centavos;
  /** Projected bank statement at end of December including next-month salary */
  saldoExtratoFimDezembroCentavos: Centavos;
  /** Salary already credited (or projected) in December earmarked for primeiroMesFinanciado */
  salarioReservadoProximoMesCentavos: Centavos;
  /** Transition cash carried into January planning EXCLUDING January's salary (Regra de virada) */
  caixaTransicaoCentavos: Centavos;
  /** Confirmed portion of transition cash */
  caixaTransicaoRealizadoCentavos: Centavos;
  encargosPendentesInformadosCentavos: Centavos;
  encargosPendentesIndefinidos: boolean;
  ajudaDezembroIndefinida: boolean;
}

/**
 * Resolves the expected salary credit date for a given financed competence (`comp`).
 * If the payroll cycle is configured with end-of-month rollover (i.e. `dataPrimeiroCreditoPrevisto`
 * falls in a calendar month strictly prior to `primeiroMesFinanciado`, such as Dec 30 paying Jan),
 * subsequent competences resolve `diaHabitualCredito` in the preceding calendar month (`comp - 1`).
 */
export function calcularDataCreditoSalarioCompetencia(
  folha: NonNullable<EstadoApp['folha']>,
  comp: Competencia,
): DataCivil | null {
  if (comp === folha.primeiroMesFinanciado && folha.dataPrimeiroCreditoPrevisto) {
    return folha.dataPrimeiroCreditoPrevisto;
  }
  if (folha.diaHabitualCredito === null) return null;
  const salarioCaiNoMesAnterior = Boolean(
    folha.dataPrimeiroCreditoPrevisto &&
      compararCompetencias(
        extrairCompetencia(folha.dataPrimeiroCreditoPrevisto),
        folha.primeiroMesFinanciado,
      ) < 0,
  );
  const compCredito = salarioCaiNoMesAnterior ? adicionarMeses(comp, -1) : comp;
  return resolverDiaNoMes(compCredito, folha.diaHabitualCredito);
}

/**
 * Rollover Rule ("Regra de virada", Acceptance Test 2):
 * A salary paid in late December finances January. In the bank statement it appears in December,
 * but in planning it belongs to January. Transition cash excludes the salary earmarked for January
 * and only aggregates movements strictly prior to `primeiroMesFinanciado` (preventing double count
 * when starting from scratch in the current month).
 */
export function calcularVirada(estado: EstadoApp): ResumoVirada {
  const saldos = calcularSaldosContas(estado);
  const compDez = estado.dezembro
    ? `${estado.dezembro.ano}-12`
    : extrairCompetencia(estado.dataReferenciaHoje);
  const primeiroMes =
    estado.folha?.primeiroMesFinanciado ?? (estado.dezembro ? adicionarMeses(compDez, 1) : compDez);

  const contasOp = estado.contas.filter((c) => c.incluirNoCaixaOperacional);
  const contasOpIds = new Set(contasOp.map((c) => c.id));
  const saldoInicialOp = contasOp.reduce((acc, c) => acc + c.saldoInicialSemLimiteCentavos, 0);

  let deltaAnteriorConfirmado = 0;
  let deltaAnteriorPrevisto = 0;
  let salarioReservadoConfirmado = 0;
  let salarioReservadoPrevisto = 0;

  for (const mov of estado.movimentos) {
    if (mov.estado === 'cancelado') continue;
    if (!contasOpIds.has(mov.contaId)) continue;

    const valor =
      mov.estado === 'confirmado'
        ? (mov.valorRealizadoCentavos ?? mov.valorPrevistoCentavos)
        : mov.valorPrevistoCentavos;

    const sinal =
      mov.tipo === 'entrada' || mov.tipo === 'transferencia_entrada'
        ? valor
        : mov.tipo === 'saida' || mov.tipo === 'transferencia_saida'
          ? -valor
          : valor;

    const ehSalarioProximoMes =
      mov.chaveOcorrencia === `salario:${primeiroMes}` ||
      (mov.meioPagamento === 'folha' &&
        mov.tipo === 'entrada' &&
        mov.mesFinanciado === primeiroMes);

    if (ehSalarioProximoMes) {
      if (mov.estado === 'confirmado') {
        salarioReservadoConfirmado += valor;
      } else {
        salarioReservadoPrevisto += valor;
      }
      continue;
    }

    // Strictly prior to primeiroMesFinanciado avoids double counting when starting from scratch!
    if (compararCompetencias(mov.mesFinanciado, primeiroMes) < 0) {
      if (mov.estado === 'confirmado') {
        deltaAnteriorConfirmado += sinal;
      } else {
        deltaAnteriorPrevisto += sinal;
      }
    }
  }

  const salarioReservadoProximoMesCentavos =
    salarioReservadoConfirmado > 0 ? salarioReservadoConfirmado : salarioReservadoPrevisto;

  const encargosPendentesInformadosCentavos = contasOp.reduce(
    (acc, c) => acc + (c.encargosPendentesCentavos !== null && c.encargosPendentesCentavos > 0 ? c.encargosPendentesCentavos : 0),
    0,
  );

  const caixaTransicaoRealizadoCentavos = saldoInicialOp + deltaAnteriorConfirmado;
  const caixaTransicaoCentavos =
    saldoInicialOp +
    deltaAnteriorConfirmado +
    deltaAnteriorPrevisto -
    encargosPendentesInformadosCentavos;
  const saldoExtratoFimDezembroCentavos =
    caixaTransicaoCentavos + salarioReservadoProximoMesCentavos;

  const encargosPendentesIndefinidos = contasOp.some(
    (c) => c.encargosPendentesCentavos === null,
  );
  const ajudaDezembroIndefinida =
    estado.dezembro !== null && estado.dezembro.contribuicaoDezembroRecebida === null;

  return {
    competenciaDezembro: compDez,
    primeiroMesFinanciado: primeiroMes,
    saldoInicialOperacionalCentavos: saldoInicialOp,
    saldoRealAtualCentavos: saldos.saldoOperacionalRealCentavos,
    saldoExtratoFimDezembroCentavos,
    salarioReservadoProximoMesCentavos,
    caixaTransicaoCentavos,
    caixaTransicaoRealizadoCentavos,
    encargosPendentesInformadosCentavos,
    encargosPendentesIndefinidos,
    ajudaDezembroIndefinida,
  };
}

export interface ResumoCategoriaMes {
  categoriaId: string;
  nome: string;
  planejadoCentavos: Centavos;
  realizadoCentavos: Centavos;
  /** Effective budget consumption: max(planejado, realizado) so purchases consume rather than duplicate budget (0 extra if marked already paid outside app) */
  efetivoProjetadoCentavos: Centavos;
  restanteCentavos: Centavos;
  percentualConsumido: number;
  essencial: boolean;
  flexivelSemanal: boolean;
  /** True when explicitly marked "Já foi pago" without debiting bank balance again for this competence */
  jaPagoSemDebito: boolean;
}

export interface ResumoPrevisaoMensal {
  competencia: Competencia;
  receitasPrevistasCentavos: Centavos;
  receitasRealizadasCentavos: Centavos;
  salarioConsideradoCentavos: Centavos;
  ajudaConsideradaCentavos: Centavos;
  rendaExtraConsideradaCentavos: Centavos;

  despesasForaCartoesPrevistasCentavos: Centavos;
  despesasForaCartoesRealizadasCentavos: Centavos;
  categoriasDetalhe: ResumoCategoriaMes[];

  faturasCartoesPrevistasCentavos: Centavos;
  faturasCartoesMinimoCentavos: Centavos;
  faturasCartoesPrudenteCentavos: Centavos;
  faturasCartoesPagasCentavos: Centavos;
  faturasDetalhe: ResumoFaturaMes[];

  provisoesMesCentavos: Centavos;
  extraAmortizacaoCentavos: Centavos;

  /** Operational monthly result before provisions/extra amortization */
  resultadoAntesProvisoesCentavos: Centavos;
  /** Net monthly result after provisions and optional extra amortization */
  resultadoMesCentavos: Centavos;
  /** Accumulated planning balance at end of this month */
  caixaAcumuladoCentavos: Centavos;

  incompleto: boolean;
  motivosIncompletos: string[];
  parcelasEmRevisaoTotal: number;
}

export function calcularPrevisaoMensal(
  estado: EstadoApp,
  competencia: Competencia,
  caixaAcumuladoAnterior: Centavos,
  opcoes: OpcoesCenario = {},
): ResumoPrevisaoMensal {
  const usarMetasCorte = opcoes.usarMetasCorte ?? estado.planejamento.metasDeCorteAtivas;
  const incluirAjudaMensal = opcoes.incluirAjudaMensal ?? true;
  const provisaoTesteAtiva =
    opcoes.provisaoTesteAtiva ?? estado.planejamento.provisaoTesteAtiva;
  const hipoteseFatura =
    opcoes.hipoteseFatura ?? estado.planejamento.hipoteseFaturaNoCalendario;
  const extraAmortizacaoCentavos =
    opcoes.extraAmortizacaoCentavos ??
    (estado.planejamento.extraAmortizacaoAtivo
      ? estado.planejamento.valorExtraAmortizacaoCentavos
      : 0);

  const motivosIncompletos: string[] = [];
  const contasOpIds = new Set(
    estado.contas.filter((c) => c.incluirNoCaixaOperacional).map((c) => c.id),
  );

  // 1. Income (Salary + Ajuda Mensal + Extra Income + Ad-hoc inflows)
  let salarioConsideradoCentavos = 0;
  let receitasRealizadasCentavos = 0;

  const movSalario = estado.movimentos.find(
    (m) => m.chaveOcorrencia === `salario:${competencia}` && m.estado !== 'cancelado',
  );

  if (estado.folha && compararCompetencias(competencia, estado.folha.primeiroMesFinanciado) >= 0) {
    if (opcoes.parcelaConsignadoSimuladaCentavos != null && estado.folha.consignadoJaRetido) {
      salarioConsideradoCentavos = Math.max(
        0,
        estado.folha.liquidoAntesConsignadoCentavos - opcoes.parcelaConsignadoSimuladaCentavos,
      );
    } else if (movSalario) {
      salarioConsideradoCentavos =
        movSalario.estado === 'confirmado'
          ? (movSalario.valorRealizadoCentavos ?? movSalario.valorPrevistoCentavos)
          : movSalario.valorPrevistoCentavos;
      if (movSalario.estado === 'confirmado') {
        receitasRealizadasCentavos += salarioConsideradoCentavos;
      }
    } else {
      salarioConsideradoCentavos = estado.folha.liquidoCreditadoCentavos;
    }
  }

  let ajudaConsideradaCentavos = 0;
  const movAjuda = estado.movimentos.find(
    (m) => m.chaveOcorrencia === `ajuda:${competencia}` && m.estado !== 'cancelado',
  );
  if (
    incluirAjudaMensal &&
    estado.ajudaMensal &&
    estado.ajudaMensal.ativa &&
    compararCompetencias(competencia, estado.ajudaMensal.aPartirDe) >= 0
  ) {
    if (movAjuda) {
      ajudaConsideradaCentavos =
        movAjuda.estado === 'confirmado'
          ? (movAjuda.valorRealizadoCentavos ?? movAjuda.valorPrevistoCentavos)
          : movAjuda.valorPrevistoCentavos;
      if (movAjuda.estado === 'confirmado') {
        receitasRealizadasCentavos += ajudaConsideradaCentavos;
      }
    } else {
      ajudaConsideradaCentavos = estado.ajudaMensal.valorCentavos;
    }
  } else if (movAjuda && movAjuda.estado === 'confirmado') {
    const val = movAjuda.valorRealizadoCentavos ?? movAjuda.valorPrevistoCentavos;
    ajudaConsideradaCentavos = val;
    receitasRealizadasCentavos += val;
  }

  let rendaExtraConsideradaCentavos = 0;
  for (const serv of estado.rendasExtras) {
    if (serv.estado === 'cancelado') continue;
    const compServ = serv.dataRecebimento
      ? extrairCompetencia(serv.dataRecebimento)
      : serv.dataPrevistaPagamento
        ? extrairCompetencia(serv.dataPrevistaPagamento)
        : null;
    if (compServ !== competencia) continue;

    const calc = calcularRendaExtra(serv);
    if (serv.estado === 'recebido') {
      // Only add if not already represented by a confirmed ad-hoc cash movement
      if (!serv.movimentoRecebimentoId) {
        rendaExtraConsideradaCentavos += calc.liquidoCentavos;
        receitasRealizadasCentavos += calc.liquidoCentavos;
      }
    } else if (serv.estado === 'combinado' && opcoes.incluirRendaExtraCombinada) {
      rendaExtraConsideradaCentavos += calc.liquidoCentavos;
    }
  }

  // Ad-hoc inflows & reconciliation adjustments in this competence
  let outrasEntradasPrevistas = 0;
  for (const m of estado.movimentos) {
    if (m.estado === 'cancelado') continue;
    if (!contasOpIds.has(m.contaId)) continue;
    if (m.mesFinanciado !== competencia) continue;
    if (m.tipo !== 'entrada' && m.tipo !== 'ajuste_conciliacao') continue;
    if (m.chaveOcorrencia === `salario:${competencia}`) continue;
    if (m.chaveOcorrencia === `ajuda:${competencia}`) continue;

    const val =
      m.estado === 'confirmado'
        ? (m.valorRealizadoCentavos ?? m.valorPrevistoCentavos)
        : m.valorPrevistoCentavos;
    outrasEntradasPrevistas += val;
    if (m.estado === 'confirmado') {
      receitasRealizadasCentavos += val;
    }
  }

  const receitasPrevistasCentavos =
    salarioConsideradoCentavos +
    ajudaConsideradaCentavos +
    rendaExtraConsideradaCentavos +
    outrasEntradasPrevistas;

  // 2. Outside-card expenses by category (realized + predicted purchases CONSUME budget, never double-sum!)
  const gastoRealizadoPorCat: Record<string, Centavos> = {};
  const gastoPrevistoPorCat: Record<string, Centavos> = {};
  let saidasSemCategoriaPrevistas = 0;
  let saidasSemCategoriaRealizadas = 0;

  for (const m of estado.movimentos) {
    if (m.estado === 'cancelado') continue;
    if (!contasOpIds.has(m.contaId)) continue;
    if (m.mesFinanciado !== competencia) continue;
    if (m.tipo !== 'saida') continue;
    // Exclude card invoice payments (counted via cards block to prevent double counting)
    if (m.faturaVinculo) continue;
    // Exclude expenses covered by a previously funded provision (count only overrun if any)
    if (m.provisaoId) continue;

    const val =
      m.estado === 'confirmado'
        ? (m.valorRealizadoCentavos ?? m.valorPrevistoCentavos)
        : m.valorPrevistoCentavos;

    if (m.categoriaId && estado.categorias.some((c) => c.id === m.categoriaId && c.ativa)) {
      if (m.estado === 'confirmado') {
        gastoRealizadoPorCat[m.categoriaId] = (gastoRealizadoPorCat[m.categoriaId] ?? 0) + val;
      } else {
        gastoPrevistoPorCat[m.categoriaId] = (gastoPrevistoPorCat[m.categoriaId] ?? 0) + val;
      }
    } else {
      saidasSemCategoriaPrevistas += val;
      if (m.estado === 'confirmado') {
        saidasSemCategoriaRealizadas += val;
      }
    }
  }

  const ehMesDeOrcamentoBase =
    !estado.folha || compararCompetencias(competencia, estado.folha.primeiroMesFinanciado) >= 0;

  const categoriasDetalhe: ResumoCategoriaMes[] = estado.categorias
    .filter((c) => c.ativa)
    .map((cat) => {
      const planejado = ehMesDeOrcamentoBase
        ? usarMetasCorte
          ? cat.metaTesteCentavos
          : cat.baseMensalCentavos
        : 0;
      const realizado = gastoRealizadoPorCat[cat.id] ?? 0;
      const previstoCat = gastoPrevistoPorCat[cat.id] ?? 0;
      const jaPagoSemDebito =
        planejado > 0 && Boolean(cat.mesesJaPagosSemDebito?.includes(competencia));
      const efetivo = jaPagoSemDebito
        ? realizado + previstoCat
        : Math.max(planejado, realizado + previstoCat);
      const restante = jaPagoSemDebito
        ? 0
        : Math.max(0, planejado - realizado - previstoCat);
      const percentualConsumido = jaPagoSemDebito
        ? 100
        : planejado > 0
          ? Math.round((realizado / planejado) * 100)
          : realizado > 0
            ? 100
            : 0;

      return {
        categoriaId: cat.id,
        nome: cat.nome,
        planejadoCentavos: planejado,
        realizadoCentavos: realizado,
        efetivoProjetadoCentavos: efetivo,
        restanteCentavos: restante,
        percentualConsumido,
        essencial: cat.essencial,
        flexivelSemanal: cat.flexivelSemanal,
        jaPagoSemDebito,
      };
    });

  const despesasForaCartoesPrevistasCentavos =
    categoriasDetalhe.reduce((acc, c) => acc + c.efetivoProjetadoCentavos, 0) +
    saidasSemCategoriaPrevistas;
  const despesasForaCartoesRealizadasCentavos =
    categoriasDetalhe.reduce((acc, c) => acc + c.realizadoCentavos, 0) +
    saidasSemCategoriaRealizadas;

  // 3. Credit card invoices
  let faturasCartoesPrevistasCentavos = 0;
  let faturasCartoesMinimoCentavos = 0;
  let faturasCartoesPrudenteCentavos = 0;
  let faturasCartoesPagasCentavos = 0;
  let parcelasEmRevisaoTotal = 0;

  const faturasDetalhe: ResumoFaturaMes[] = estado.cartoes.map((cartao) => {
    const hipotesesParc = opcoes.hipotesesParcelasRevisao?.[cartao.id];
    const resumo = calcularFaturaMes(cartao, competencia, {
      hipotese: hipoteseFatura,
      hipotesesParcelasRevisao: hipotesesParc,
    });
    const acrescimoSim = opcoes.acrescimoFaturaSimulado?.[`${cartao.id}:${competencia}`] ?? 0;

    // For average-based cards during purchase simulation: check whether extra commitment exceeds remaining room
    let totalSim = resumo.totalSelecionadoCentavos;
    if (acrescimoSim !== 0) {
      if (resumo.modoCalculo === 'media' && !cartao.mediaCobreApenasDemaisGastos) {
        const novoPiso = resumo.pisoConhecidoCentavos + acrescimoSim;
        totalSim = Math.max(resumo.totalSelecionadoCentavos, novoPiso);
      } else {
        totalSim = resumo.totalSelecionadoCentavos + acrescimoSim;
      }
    }

    const resumoFinal: ResumoFaturaMes =
      totalSim !== resumo.totalSelecionadoCentavos
        ? {
            ...resumo,
            totalSelecionadoCentavos: totalSim,
            totalMinimoCentavos: resumo.totalMinimoCentavos + (totalSim - resumo.totalSelecionadoCentavos),
            totalPrudenteCentavos:
              resumo.totalPrudenteCentavos + (totalSim - resumo.totalSelecionadoCentavos),
          }
        : resumo;

    faturasCartoesPrevistasCentavos += resumoFinal.totalSelecionadoCentavos;
    faturasCartoesMinimoCentavos += resumoFinal.totalMinimoCentavos;
    faturasCartoesPrudenteCentavos += resumoFinal.totalPrudenteCentavos;
    faturasCartoesPagasCentavos += resumoFinal.totalPagoCentavos;
    parcelasEmRevisaoTotal += resumoFinal.filaRevisaoParcelas.length;

    if (resumoFinal.incompleta && resumoFinal.mensagemIncompleta) {
      motivosIncompletos.push(resumoFinal.mensagemIncompleta);
    }

    return resumoFinal;
  });

  // 4. Monthly provisions & extra amortization
  const provisoesMesCentavos =
    ehMesDeOrcamentoBase && provisaoTesteAtiva
      ? estado.planejamento.provisaoTesteMensalCentavos
      : 0;

  const resultadoAntesProvisoesCentavos =
    receitasPrevistasCentavos -
    despesasForaCartoesPrevistasCentavos -
    faturasCartoesPrevistasCentavos;

  const resultadoMesCentavos =
    resultadoAntesProvisoesCentavos - provisoesMesCentavos - extraAmortizacaoCentavos;

  const caixaAcumuladoCentavos = caixaAcumuladoAnterior + resultadoMesCentavos;

  return {
    competencia,
    receitasPrevistasCentavos,
    receitasRealizadasCentavos,
    salarioConsideradoCentavos,
    ajudaConsideradaCentavos,
    rendaExtraConsideradaCentavos,
    despesasForaCartoesPrevistasCentavos,
    despesasForaCartoesRealizadasCentavos,
    categoriasDetalhe,
    faturasCartoesPrevistasCentavos,
    faturasCartoesMinimoCentavos,
    faturasCartoesPrudenteCentavos,
    faturasCartoesPagasCentavos,
    faturasDetalhe,
    provisoesMesCentavos,
    extraAmortizacaoCentavos,
    resultadoAntesProvisoesCentavos,
    resultadoMesCentavos,
    caixaAcumuladoCentavos,
    incompleto: motivosIncompletos.length > 0,
    motivosIncompletos,
    parcelasEmRevisaoTotal,
  };
}

/**
 * Generates up to 12-month planning forecast starting from `primeiroMesFinanciado`
 * chained cleanly from December's transition cash (excluding next-month salary).
 */
export function calcularProjecaoMultiMeses(
  estado: EstadoApp,
  quantidadeMeses = 6,
  opcoes: OpcoesCenario = {},
): {
  virada: ResumoVirada;
  meses: ResumoPrevisaoMensal[];
} {
  const virada = calcularVirada(estado);
  const inicio = virada.primeiroMesFinanciado;
  const comps = listarCompetencias(inicio, Math.max(1, Math.min(60, quantidadeMeses)));

  const meses: ResumoPrevisaoMensal[] = [];
  let acumulado = virada.caixaTransicaoCentavos;

  for (const comp of comps) {
    const prev = calcularPrevisaoMensal(estado, comp, acumulado, opcoes);
    meses.push(prev);
    acumulado = prev.caixaAcumuladoCentavos;
  }

  return { virada, meses };
}

export interface ResumoProspeccaoCompetencia {
  competencia: Competencia;
  competenciaHoje: Competencia;
  ehMesFuturo: boolean;
  antesDoPrimeiroMesFinanciado: boolean;
  /** Index inside projecao.meses (0 = primeiroMesFinanciado, >0 = subsequent months, -1 = outside range) */
  indiceNaProjecao: number;
  competenciaAnterior: Competencia | null;
  /** Real operational balance today (always honest, never hidden) */
  saldoRealHojeCentavos: Centavos;
  /** Projected balance entering this competence before this month's inflows */
  saldoAberturaCentavos: Centavos;
  /** Projected inflows for this competence (salary + help + extra income + ad-hoc) */
  entradasMesCentavos: Centavos;
  /** Projected balance in account once this competence's inflows credit (saldoAbertura + entradasMes) */
  saldoComEntradasCentavos: Centavos;
  faturasMesCentavos: Centavos;
  gastosMensaisCentavos: Centavos;
  outrasSaidasMesCentavos: Centavos;
  totalSaidasMesCentavos: Centavos;
  /** Isolated monthly result (entradas - totalSaidas) */
  resultadoIsoladoMesCentavos: Centavos;
  /** Projected ending account balance at end of this competence (saldoComEntradas - totalSaidas) */
  saldoFinalProjetadoCentavos: Centavos;
  dataEntradaSalario: DataCivil | null;
  /** True when at least one card in this month has no reference/closed total and no monthly average */
  possuiCartaoParcialSemMedia: boolean;
  mes: ResumoPrevisaoMensal;
  projecao: {
    virada: ResumoVirada;
    meses: ResumoPrevisaoMensal[];
  };
}

/**
 * Computes the complete chained cashflow prospect for ANY selected competence (current or future up to 24 months ahead).
 * For future competences, automatically chains prior months' ending balance + upcoming salary/inflows
 * (avoiding double counting when a rollover salary is already confirmed) minus cards & monthly expenses.
 */
export function calcularProspeccaoCompetencia(
  estado: EstadoApp,
  competencia: Competencia,
  opcoes: OpcoesCenario = {},
  horizonteMinimo = 6,
): ResumoProspeccaoCompetencia {
  const saldosHoje = calcularSaldosContas(estado);
  const virada = calcularVirada(estado);
  const compHoje = extrairCompetencia(estado.dataReferenciaHoje);
  const ehMesFuturo = compararCompetencias(competencia, compHoje) > 0;
  const inicio = virada.primeiroMesFinanciado;

  const distanciaMeses =
    (Number(competencia.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 +
    (Number(competencia.slice(5, 7)) - Number(inicio.slice(5, 7))) +
    1;
  const quantidadeMeses = Math.min(
    60,
    Math.max(Math.max(1, horizonteMinimo), distanciaMeses),
  );
  const projecao = calcularProjecaoMultiMeses(estado, quantidadeMeses, opcoes);
  const idx = projecao.meses.findIndex((m) => m.competencia === competencia);

  const antesDoPrimeiroMesFinanciado = compararCompetencias(competencia, inicio) < 0;
  const ehMesPassadoAnterior =
    antesDoPrimeiroMesFinanciado && compararCompetencias(competencia, compHoje) < 0;

  // For compHoje prior to primeiroMesFinanciado, start from pre-month operational opening balance
  // (excluding confirmed movements already inside compHoje and rollover salaries) to prevent double-counting.
  let saldoAberturaPreInicio = 0;
  if (antesDoPrimeiroMesFinanciado && !ehMesPassadoAnterior) {
    const contasOpIds = new Set(
      estado.contas.filter((c) => c.incluirNoCaixaOperacional).map((c) => c.id),
    );
    let deltaEstritamenteAnterior = 0;
    for (const m of estado.movimentos) {
      if (m.estado !== 'confirmado') continue;
      if (!contasOpIds.has(m.contaId)) continue;
      if (compararCompetencias(m.mesFinanciado, competencia) >= 0) continue;
      const val = m.valorRealizadoCentavos ?? m.valorPrevistoCentavos;
      if (m.tipo === 'entrada' || m.tipo === 'transferencia_entrada' || m.tipo === 'ajuste_conciliacao') {
        deltaEstritamenteAnterior += val;
      } else {
        deltaEstritamenteAnterior -= val;
      }
    }
    saldoAberturaPreInicio = virada.saldoInicialOperacionalCentavos + deltaEstritamenteAnterior;
  }

  const saldoAberturaCentavos =
    idx === 0
      ? virada.caixaTransicaoCentavos
      : idx > 0
        ? projecao.meses[idx - 1].caixaAcumuladoCentavos
        : ehMesPassadoAnterior
          ? 0
          : antesDoPrimeiroMesFinanciado
            ? saldoAberturaPreInicio
            : (projecao.meses[projecao.meses.length - 1]?.caixaAcumuladoCentavos ??
                virada.caixaTransicaoCentavos);

  const mes: ResumoPrevisaoMensal =
    idx >= 0
      ? projecao.meses[idx]
      : calcularPrevisaoMensal(estado, competencia, saldoAberturaCentavos, opcoes);

  const competenciaAnterior =
    idx > 0
      ? projecao.meses[idx - 1].competencia
      : idx === 0 && compararCompetencias(inicio, compHoje) > 0
        ? compHoje
        : null;

  const entradasMesCentavos = mes.receitasPrevistasCentavos;
  const saldoComEntradasCentavos = saldoAberturaCentavos + entradasMesCentavos;
  const faturasMesCentavos = mes.faturasCartoesPrevistasCentavos;
  const gastosMensaisCentavos = mes.despesasForaCartoesPrevistasCentavos;
  const encargosPreInicio =
    antesDoPrimeiroMesFinanciado && competencia === compHoje
      ? virada.encargosPendentesInformadosCentavos
      : 0;
  const outrasSaidasMesCentavos =
    mes.provisoesMesCentavos + mes.extraAmortizacaoCentavos + encargosPreInicio;
  const totalSaidasMesCentavos =
    faturasMesCentavos + gastosMensaisCentavos + outrasSaidasMesCentavos;
  const resultadoIsoladoMesCentavos = mes.resultadoMesCentavos - encargosPreInicio;
  const saldoFinalProjetadoCentavos =
    idx >= 0
      ? mes.caixaAcumuladoCentavos
      : saldoComEntradasCentavos - totalSaidasMesCentavos;

  const movSalario = estado.movimentos.find(
    (m) => m.chaveOcorrencia === `salario:${competencia}` && m.estado !== 'cancelado',
  );
  const dataEntradaSalario =
    movSalario?.dataPagamento ??
    movSalario?.dataVencimento ??
    movSalario?.dataOcorrencia ??
    (estado.folha && mes.salarioConsideradoCentavos > 0
      ? calcularDataCreditoSalarioCompetencia(estado.folha, competencia)
      : null);

  const possuiCartaoParcialSemMedia = mes.faturasDetalhe.some(
    (f) => f.modoCalculo === 'incompleta',
  );

  return {
    competencia,
    competenciaHoje: compHoje,
    ehMesFuturo,
    antesDoPrimeiroMesFinanciado,
    indiceNaProjecao: idx,
    competenciaAnterior,
    saldoRealHojeCentavos: saldosHoje.saldoOperacionalRealCentavos,
    saldoAberturaCentavos,
    entradasMesCentavos,
    saldoComEntradasCentavos,
    faturasMesCentavos,
    gastosMensaisCentavos,
    outrasSaidasMesCentavos,
    totalSaidasMesCentavos,
    resultadoIsoladoMesCentavos,
    saldoFinalProjetadoCentavos,
    dataEntradaSalario,
    possuiCartaoParcialSemMedia,
    mes,
    projecao,
  };
}

// ============================================================================
// Safe-to-Spend Today ("Quanto cabe gastar hoje") & Prudent Horizon Calendar
// ============================================================================

export interface EventoCalendarioDiario {
  id: string;
  data: DataCivil | null;
  competencia: Competencia;
  titulo: string;
  tipo: 'entrada' | 'saida' | 'fatura';
  valorCentavos: Centavos;
  estado: 'previsto' | 'confirmado';
  firme: boolean;
  essencial: boolean;
  provisaoId?: string | null;
  cartaoId?: string;
  movimentoId?: string;
}

export interface PontoLinhaDoTempo {
  data: DataCivil;
  entradasCentavos: Centavos;
  saidasCentavos: Centavos;
  /** Lowest intraday balance (debits before credits when times are unknown) */
  saldoMinimoNoDiaCentavos: Centavos;
  saldoFimDoDiaCentavos: Centavos;
  eventos: EventoCalendarioDiario[];
}

export interface ResultadoQuantoCabeHoje {
  dataHoje: DataCivil;
  dataFimHorizonte: DataCivil | null;
  proximaEntradaSalarialData: DataCivil | null;
  saldoInicialOperacionalCentavos: Centavos;
  reservasEProvisoesProtegidasCentavos: Centavos;
  entradasFirmesNoHorizonteCentavos: Centavos;
  compromissosNoHorizonteCentavos: Centavos;
  orcamentoEssencialRestanteCentavos: Centavos;
  menorSaldoProjetadoCentavos: Centavos;
  primeiraDataCritica: DataCivil | null;
  saldoFimHorizonteCentavos: Centavos;
  diferencaFimVsPontoCriticoCentavos: Centavos;
  /** null when inconclusive with non-negative real balance (never declares false safe room!) */
  disponivelParaExtrasHojeCentavos: Centavos | null;
  conclusivo: boolean;
  pendenciasBloqueantes: string[];
  eventosSemData: EventoCalendarioDiario[];
  linhaDoTempo: PontoLinhaDoTempo[];
}

export function calcularQuantoCabeGastarHoje(
  estado: EstadoApp,
  dataHoje: DataCivil = estado.dataReferenciaHoje,
): ResultadoQuantoCabeHoje {
  const saldos = calcularSaldosContas(estado);
  const saldoInicialOp = saldos.saldoOperacionalRealCentavos;
  const contasOpIds = new Set(
    estado.contas.filter((c) => c.incluirNoCaixaOperacional).map((c) => c.id),
  );

  const pendenciasBloqueantes: string[] = [];

  // Check pending bank charges (null = unknown blocking; >0 = real pending debit in horizon!)
  const eventosEncargos: EventoCalendarioDiario[] = [];
  for (const conta of estado.contas) {
    if (!conta.incluirNoCaixaOperacional) continue;
    if (conta.encargosPendentesCentavos === null) {
      pendenciasBloqueantes.push(
        `Confirmar encargos bancários pendentes (${conta.nome}).`,
      );
    } else if (conta.encargosPendentesCentavos > 0) {
      eventosEncargos.push({
        id: `encargos:${conta.id}`,
        data: conta.encargosPendentesData ?? dataHoje,
        competencia: extrairCompetencia(conta.encargosPendentesData ?? dataHoje),
        titulo: `Encargos bancários pendentes (${conta.nome})`,
        tipo: 'saida',
        valorCentavos: conta.encargosPendentesCentavos,
        estado: 'previsto',
        firme: true,
        essencial: true,
      });
    }
  }

  // Find next confirmed-date salary inflow after dataHoje
  const salariosFuturos = estado.movimentos
    .filter(
      (m) =>
        m.estado === 'previsto' &&
        m.tipo === 'entrada' &&
        m.meioPagamento === 'folha' &&
        m.chaveOcorrencia?.startsWith('salario:') &&
        m.dataOcorrencia !== null &&
        compararDatas(m.dataOcorrencia, dataHoje) > 0,
    )
    .sort((a, b) => compararDatas(a.dataOcorrencia!, b.dataOcorrencia!));

  let proximaEntradaSalarialData: DataCivil | null = salariosFuturos[0]?.dataOcorrencia ?? null;

  // If no scheduled salary movement found, walk upcoming unconfirmed salary competences using
  // calcularDataCreditoSalarioCompetencia (respecting early-confirmed salaries & end-of-month rollover)
  if (!proximaEntradaSalarialData && estado.folha) {
    const chavesSalarioConfirmadas = new Set(
      estado.movimentos
        .filter(
          (m) =>
            m.estado === 'confirmado' &&
            m.tipo === 'entrada' &&
            Boolean(m.chaveOcorrencia?.startsWith('salario:')),
        )
        .map((m) => m.chaveOcorrencia!),
    );
    const compAtual = extrairCompetencia(dataHoje);
    const compInicioBusca =
      compararCompetencias(compAtual, estado.folha.primeiroMesFinanciado) > 0
        ? compAtual
        : estado.folha.primeiroMesFinanciado;
    let cursor = compInicioBusca;
    for (let i = 0; i < 6; i++) {
      if (!chavesSalarioConfirmadas.has(`salario:${cursor}`)) {
        const dtSal = calcularDataCreditoSalarioCompetencia(estado.folha, cursor);
        if (dtSal && compararDatas(dtSal, dataHoje) > 0) {
          proximaEntradaSalarialData = dtSal;
          break;
        }
      }
      cursor = adicionarMeses(cursor, 1);
    }
  }

  if (estado.folha !== null && !proximaEntradaSalarialData) {
    pendenciasBloqueantes.push('Falta informar a data do próximo crédito salarial.');
  }

  const dataFimHorizonte: DataCivil = proximaEntradaSalarialData
    ? adicionarDias(proximaEntradaSalarialData, -1)
    : ultimoDiaDoMes(extrairCompetencia(dataHoje));

  const eventosComData: EventoCalendarioDiario[] = [...eventosEncargos];
  const eventosSemData: EventoCalendarioDiario[] = [];

  // 1. Predicted cash movements in operational accounts
  for (const m of estado.movimentos) {
    if (m.estado !== 'previsto') continue;
    if (!contasOpIds.has(m.contaId)) continue;

    const dataEfetiva = m.dataVencimento ?? m.dataOcorrencia;
    const direcao: 'entrada' | 'saida' =
      m.tipo === 'entrada' || m.tipo === 'transferencia_entrada' ? 'entrada' : 'saida';
    const evento: EventoCalendarioDiario = {
      id: m.id,
      data: dataEfetiva,
      competencia: m.mesFinanciado,
      titulo: m.descricao,
      tipo: direcao,
      valorCentavos: m.valorPrevistoCentavos,
      estado: 'previsto',
      // Only explicitly informed or documented inflows are treated as firm (never unconfirmed estimates!)
      firme: m.origem === 'informado' || m.origem === 'documentado',
      essencial: Boolean(m.essencial),
      provisaoId: m.provisaoId,
      movimentoId: m.id,
    };

    if (!dataEfetiva) {
      eventosSemData.push(evento);
      if (direcao === 'saida' && m.essencial) {
        pendenciasBloqueantes.push(`Falta informar a data de "${m.descricao}".`);
      }
      continue;
    }

    // Overdue unpaid operational outflows (< dataHoje) hit immediately today; future events stay within horizon
    if (direcao === 'saida' && compararDatas(dataEfetiva, dataHoje) < 0) {
      eventosComData.push({ ...evento, data: dataHoje });
    } else if (
      compararDatas(dataEfetiva, dataHoje) >= 0 &&
      compararDatas(dataEfetiva, dataFimHorizonte) <= 0
    ) {
      // Only include FIRM inflows inside horizon
      if (evento.tipo === 'entrada' && !evento.firme) continue;
      eventosComData.push(evento);
    }
  }

  // 2. Card invoices falling in horizon (or overdue unpaid from previous month, or missing due date)
  const compHoje = extrairCompetencia(dataHoje);
  const compFim = extrairCompetencia(dataFimHorizonte);
  const compsNoHorizonte: Competencia[] = [];
  let cursorComp = compHoje;
  for (let i = 0; i < 12; i++) {
    compsNoHorizonte.push(cursorComp);
    if (compararCompetencias(cursorComp, compFim) >= 0) break;
    cursorComp = adicionarMeses(cursorComp, 1);
  }
  const compsParaFaturas = [adicionarMeses(compHoje, -1), ...compsNoHorizonte];

  for (const cartao of estado.cartoes) {
    if (cartao.diaVencimento === null) {
      pendenciasBloqueantes.push(`Falta informar o vencimento do ${cartao.nome}.`);
    }

    for (const comp of compsParaFaturas) {
      const ehMesAnterior = compararCompetencias(comp, compHoje) < 0;
      const temRegistroFatura = cartao.faturas.some((f) => f.mesVencimento === comp);
      const antesDoInicioCartao = Boolean(
        cartao.primeiroMesVencimentoRecorrencias &&
          compararCompetencias(comp, cartao.primeiroMesVencimentoRecorrencias) < 0,
      );
      const fatura = calcularFaturaMes(cartao, comp, {
        hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      });

      if (
        ehMesAnterior &&
        fatura.modoCalculo === 'media' &&
        !temRegistroFatura &&
        !fatura.itens.some(
          (i) =>
            i.origem === 'compra_nova' ||
            i.origem === 'estorno' ||
            i.origem === 'parcelamento_observado',
        )
      ) {
        continue;
      }

      if (!ehMesAnterior && fatura.incompleta && (!antesDoInicioCartao || temRegistroFatura)) {
        pendenciasBloqueantes.push(fatura.mensagemIncompleta ?? `Falta a fatura do ${cartao.nome}.`);
      }

      if (fatura.saldoPendenteCentavos <= 0) continue;

      const ev: EventoCalendarioDiario = {
        id: `fatura:${cartao.id}:${comp}`,
        data: fatura.dataVencimento,
        competencia: comp,
        titulo: `Fatura ${cartao.nome} (${comp})`,
        tipo: 'fatura',
        valorCentavos: fatura.saldoPendenteCentavos,
        estado: 'previsto',
        firme: true,
        essencial: true,
        cartaoId: cartao.id,
      };

      if (!fatura.dataVencimento) {
        if (!ehMesAnterior) eventosSemData.push(ev);
      } else if (compararDatas(fatura.dataVencimento, dataHoje) < 0) {
        // Unpaid overdue invoice hits immediately on day 0
        eventosComData.push({ ...ev, data: dataHoje });
      } else if (compararDatas(fatura.dataVencimento, dataFimHorizonte) <= 0) {
        eventosComData.push(ev);
      }
    }
  }

  // 3. Protected provisions currently held inside operational accounts
  const provisoesNoCaixa = estado.provisoes.filter(
    (p) => p.ativa && !p.liquidada && contasOpIds.has(p.contaId) && p.reservadoCentavos > 0,
  );
  const mapaProvisoes = new Map<string, Centavos>(
    provisoesNoCaixa.map((p) => [p.id, p.reservadoCentavos]),
  );
  const reservasEProvisoesProtegidasCentavos = provisoesNoCaixa.reduce(
    (acc, p) => acc + p.reservadoCentavos,
    0,
  );

  // 4. Essential category budgets still unspent in current competence + dated essential bills in next month before salary
  let orcamentoEssencialRestanteCentavos = 0;
  for (const comp of compsNoHorizonte) {
    if (estado.folha && compararCompetencias(comp, estado.folha.primeiroMesFinanciado) < 0) continue;
    const prevComp = calcularPrevisaoMensal(estado, comp, 0);
    for (const cat of prevComp.categoriasDetalhe) {
      if (!cat.essencial || cat.restanteCentavos <= 0) continue;
      if (comp === compHoje) {
        orcamentoEssencialRestanteCentavos += cat.restanteCentavos;
      } else {
        const catObj = estado.categorias.find((c) => c.id === cat.categoriaId);
        if (catObj && catObj.diaVencimento !== null) {
          const dtCat = resolverDiaNoMes(comp, catObj.diaVencimento);
          if (compararDatas(dtCat, dataFimHorizonte) <= 0) {
            orcamentoEssencialRestanteCentavos += cat.restanteCentavos;
          }
        }
      }
    }
  }

  // 5. Walk day by day from dataHoje to dataFimHorizonte
  // Within the same day, ALWAYS apply debits BEFORE credits (prudent rule, Test 11).
  // A bill covered by an operational provision consumes that provision ONCE (Test 13).
  const eventosPorData = new Map<DataCivil, EventoCalendarioDiario[]>();
  for (const ev of eventosComData) {
    if (!ev.data) continue;
    const list = eventosPorData.get(ev.data) ?? [];
    list.push(ev);
    eventosPorData.set(ev.data, list);
  }

  const datasOrdenadas = Array.from(new Set([dataHoje, ...eventosPorData.keys()])).sort(
    compararDatas,
  );

  let saldoCorrente = saldoInicialOp;
  let provisoesRestantes = reservasEProvisoesProtegidasCentavos;
  let menorSaldoLivre = saldoInicialOp - provisoesRestantes - orcamentoEssencialRestanteCentavos;
  let primeiraDataCritica: DataCivil | null = dataHoje;
  let entradasFirmesNoHorizonteCentavos = 0;
  let compromissosNoHorizonteCentavos = 0;

  const linhaDoTempo: PontoLinhaDoTempo[] = [];

  for (const data of datasOrdenadas) {
    if (compararDatas(data, dataFimHorizonte) > 0) break;
    const eventosDia = eventosPorData.get(data) ?? [];

    let saidasDia = 0;
    let entradasDia = 0;

    // Debits first!
    for (const ev of eventosDia) {
      if (ev.tipo === 'saida' || ev.tipo === 'fatura') {
        saidasDia += ev.valorCentavos;
        compromissosNoHorizonteCentavos += ev.valorCentavos;
        // Release earmarked provision once if this bill consumes it
        if (ev.provisaoId && mapaProvisoes.has(ev.provisaoId)) {
          const coberto = Math.min(ev.valorCentavos, mapaProvisoes.get(ev.provisaoId) ?? 0);
          mapaProvisoes.set(ev.provisaoId, (mapaProvisoes.get(ev.provisaoId) ?? 0) - coberto);
          provisoesRestantes = Math.max(0, provisoesRestantes - coberto);
        }
      }
    }

    const saldoAposDebitos = saldoCorrente - saidasDia;
    const saldoLivreAposDebitos =
      saldoAposDebitos - provisoesRestantes - orcamentoEssencialRestanteCentavos;

    if (saldoLivreAposDebitos < menorSaldoLivre) {
      menorSaldoLivre = saldoLivreAposDebitos;
      primeiraDataCritica = data;
    }

    // Credits second!
    for (const ev of eventosDia) {
      if (ev.tipo === 'entrada') {
        entradasDia += ev.valorCentavos;
        entradasFirmesNoHorizonteCentavos += ev.valorCentavos;
      }
    }

    saldoCorrente = saldoAposDebitos + entradasDia;

    linhaDoTempo.push({
      data,
      entradasCentavos: entradasDia,
      saidasCentavos: saidasDia,
      saldoMinimoNoDiaCentavos: saldoAposDebitos,
      saldoFimDoDiaCentavos: saldoCorrente,
      eventos: eventosDia,
    });
  }

  const saldoFimHorizonteCentavos = saldoCorrente;
  const diferencaFimVsPontoCriticoCentavos = saldoFimHorizonteCentavos - menorSaldoLivre;
  const conclusivo = pendenciasBloqueantes.length === 0;

  // Rule: With negative real balance, we already know R$ 0 for extras today!
  // Otherwise, if inconclusive, NEVER declare a safe number (return null).
  let disponivelParaExtrasHojeCentavos: Centavos | null;
  if (saldoInicialOp < 0 || menorSaldoLivre <= 0) {
    disponivelParaExtrasHojeCentavos = 0;
  } else if (!conclusivo) {
    disponivelParaExtrasHojeCentavos = null;
  } else {
    disponivelParaExtrasHojeCentavos = Math.max(0, menorSaldoLivre);
  }

  return {
    dataHoje,
    dataFimHorizonte,
    proximaEntradaSalarialData,
    saldoInicialOperacionalCentavos: saldoInicialOp,
    reservasEProvisoesProtegidasCentavos,
    entradasFirmesNoHorizonteCentavos,
    compromissosNoHorizonteCentavos,
    orcamentoEssencialRestanteCentavos,
    menorSaldoProjetadoCentavos: menorSaldoLivre,
    primeiraDataCritica,
    saldoFimHorizonteCentavos,
    diferencaFimVsPontoCriticoCentavos,
    disponivelParaExtrasHojeCentavos,
    conclusivo,
    pendenciasBloqueantes,
    eventosSemData,
    linhaDoTempo,
  };
}

// ============================================================================
// Weekly Flexible Envelope (Acceptance Test 12)
// ============================================================================

export interface ResultadoEnvelopeSemanal {
  saldoRestanteEnvelopeCentavos: Centavos;
  diasRestantesCiclo: number;
  tetoSemanalSugeridoCentavos: Centavos;
  limitadoPorCaixa: boolean;
  status: 'disponivel' | 'esgotado' | 'fora_do_ciclo';
  mensagem: string;
}

/**
 * Computes weekly suggestion for a flexible category (e.g. Alimentação):
 * suggestion = round(saldoRestante * min(7, diasRestantes) / diasRestantes)
 * capped by remaining envelope and usable cash (Acceptance Test 12).
 */
export function calcularEnvelopeSemanal(
  saldoRestanteEnvelopeCentavos: Centavos,
  diasRestantesIncluindoHoje: number,
  caixaUtilizavelCentavos: Centavos,
): ResultadoEnvelopeSemanal {
  if (diasRestantesIncluindoHoje <= 0) {
    return {
      saldoRestanteEnvelopeCentavos,
      diasRestantesCiclo: 0,
      tetoSemanalSugeridoCentavos: 0,
      limitadoPorCaixa: false,
      status: 'fora_do_ciclo',
      mensagem: 'Data atual fora do ciclo mensal desta categoria.',
    };
  }

  if (saldoRestanteEnvelopeCentavos <= 0) {
    return {
      saldoRestanteEnvelopeCentavos: 0,
      diasRestantesCiclo: diasRestantesIncluindoHoje,
      tetoSemanalSugeridoCentavos: 0,
      limitadoPorCaixa: false,
      status: 'esgotado',
      mensagem: 'Envelope mensal esgotado. Novos gastos ultrapassam o valor planejado.',
    };
  }

  const janela = Math.min(7, diasRestantesIncluindoHoje);
  const proporcional = Math.round(
    (saldoRestanteEnvelopeCentavos * janela) / diasRestantesIncluindoHoje,
  );
  const limitadoEnvelope = Math.min(saldoRestanteEnvelopeCentavos, proporcional);
  const caixaSeguro = Math.max(0, caixaUtilizavelCentavos);
  const tetoFinal = Math.min(limitadoEnvelope, caixaSeguro);
  const limitadoPorCaixa = caixaSeguro < limitadoEnvelope;

  return {
    saldoRestanteEnvelopeCentavos,
    diasRestantesCiclo: diasRestantesIncluindoHoje,
    tetoSemanalSugeridoCentavos: tetoFinal,
    limitadoPorCaixa,
    status: 'disponivel',
    mensagem: limitadoPorCaixa
      ? 'Limitado pelo caixa utilizável no momento.'
      : janela < 7
        ? `Reta final do ciclo (${janela} dia(s) restante(s)): teto igual ao saldo do envelope.`
        : `Distribuído para os próximos 7 de ${diasRestantesIncluindoHoje} dias do ciclo.`,
  };
}

export function diasRestantesNoMes(dataHoje: DataCivil, competencia: Competencia): number {
  const fim = ultimoDiaDoMes(competencia);
  const inicio = `${competencia}-01`;
  if (compararDatas(dataHoje, inicio) < 0 || compararDatas(dataHoje, fim) > 0) {
    return 0;
  }
  return diferencaDias(dataHoje, fim) + 1;
}

// ============================================================================
// Annual Provisions by Remaining Salaries (Acceptance Test 19)
// ============================================================================

export interface ResumoProvisaoAnual {
  provisaoId: string;
  nome: string;
  custoEsperadoCentavos: Centavos;
  reservadoCentavos: Centavos;
  faltaReservarCentavos: Centavos;
  salariosDisponiveisAteVencimento: number;
  contribuicaoPorSalarioCentavos: Centavos;
  necessarioAgoraCentavos: Centavos;
  percentualConcluido: number;
}

export function calcularProvisaoAnual(
  provisao: Pick<ProvisaoAnual, 'id' | 'nome' | 'custoEsperadoCentavos' | 'reservadoCentavos'>,
  salariosDisponiveisAteVencimento: number,
): ResumoProvisaoAnual {
  const falta = Math.max(0, provisao.custoEsperadoCentavos - provisao.reservadoCentavos);
  const percentualConcluido =
    provisao.custoEsperadoCentavos > 0
      ? Math.min(100, Math.round((provisao.reservadoCentavos / provisao.custoEsperadoCentavos) * 100))
      : 100;

  if (falta === 0) {
    return {
      provisaoId: provisao.id,
      nome: provisao.nome,
      custoEsperadoCentavos: provisao.custoEsperadoCentavos,
      reservadoCentavos: provisao.reservadoCentavos,
      faltaReservarCentavos: 0,
      salariosDisponiveisAteVencimento,
      contribuicaoPorSalarioCentavos: 0,
      necessarioAgoraCentavos: 0,
      percentualConcluido,
    };
  }

  if (salariosDisponiveisAteVencimento <= 0) {
    return {
      provisaoId: provisao.id,
      nome: provisao.nome,
      custoEsperadoCentavos: provisao.custoEsperadoCentavos,
      reservadoCentavos: provisao.reservadoCentavos,
      faltaReservarCentavos: falta,
      salariosDisponiveisAteVencimento: 0,
      contribuicaoPorSalarioCentavos: falta,
      necessarioAgoraCentavos: falta,
      percentualConcluido,
    };
  }

  const porSalario = Math.ceil(falta / salariosDisponiveisAteVencimento);
  return {
    provisaoId: provisao.id,
    nome: provisao.nome,
    custoEsperadoCentavos: provisao.custoEsperadoCentavos,
    reservadoCentavos: provisao.reservadoCentavos,
    faltaReservarCentavos: falta,
    salariosDisponiveisAteVencimento,
    contribuicaoPorSalarioCentavos: porSalario,
    necessarioAgoraCentavos: 0,
    percentualConcluido,
  };
}

// ============================================================================
// Extra Income Calculation (Acceptance Test 14)
// ============================================================================

export interface ResumoRendaExtra {
  brutoCentavos: Centavos;
  custosTotaisCentavos: Centavos;
  liquidoCentavos: Centavos;
  ganhoPorHoraCentavos: Centavos | null;
  entraNoExtratoReal: boolean;
}

export function calcularRendaExtra(servico: ServicoRendaExtra): ResumoRendaExtra {
  const custosTotaisCentavos =
    servico.custoDirectoCentavos + servico.provisaoTributosCentavos + servico.taxaPlataformaCentavos;
  const liquidoCentavos = servico.valorCombinadoCentavos - custosTotaisCentavos;
  const ganhoPorHoraCentavos =
    servico.horasTotais > 0 ? Math.round(liquidoCentavos / servico.horasTotais) : null;

  return {
    brutoCentavos: servico.valorCombinadoCentavos,
    custosTotaisCentavos,
    liquidoCentavos,
    ganhoPorHoraCentavos,
    entraNoExtratoReal: servico.estado === 'recebido',
  };
}

// ============================================================================
// "Cabe comprar?" Pure Purchase Simulator (Acceptance Test 16)
// ============================================================================

export interface ParametrosSimulacaoCompra {
  valorTotalCentavos: Centavos;
  meioPagamento: 'pix' | 'debito' | 'dinheiro' | 'credito';
  cartaoId?: string | null;
  quantidadeParcelas: number;
  primeiroMesVencimento: Competencia;
  categoriaId?: string | null;
  /** For cash/Pix/debit in the current month: true checks today's balance before next salary; false evaluates after salary credit */
  gastarAntesDoProximoSalario?: boolean;
}

export interface AvaliacaoCaixaAntesSalario {
  aplicavel: boolean;
  totalImediatoCentavos: Centavos;
  proximaEntradaSalarialData: DataCivil | null;
  saldoAtualContaCentavos: Centavos;
  saldoLivreAntesSalarioCentavos: Centavos;
  disponivelHojeCentavos: Centavos | null;
  conclusivo: boolean;
  inconclusivoHoje: boolean;
  cabeHojeAntesSalario: boolean;
  faltaHojeCentavos: Centavos;
  cabeAposProximoSalario: boolean;
}

export interface ImpactoMesCompra {
  competencia: Competencia;
  parcelaCentavos: Centavos;
  resultadoAntesCentavos: Centavos;
  resultadoDepoisCentavos: Centavos;
  acumuladoAntesCentavos: Centavos;
  acumuladoDepoisCentavos: Centavos;
  incompleto: boolean;
  usaMediaNoCartao: boolean;
}

export interface ResultadoSimulacaoCompra {
  parcelasValores: Centavos[];
  mesesAfetados: ImpactoMesCompra[];
  /** Full multi-month horizon (before vs after), including any pre-horizon affected months */
  projecaoCompletaMeses: ImpactoMesCompra[];
  avaliacaoCaixaHoje: AvaliacaoCaixaAntesSalario;
  primeiroMesNegativo: Competencia | null;
  impactoNaReservaCentavos: Centavos;
  avisoMediaCartao: string | null;
  mesesComConferenciaNecessaria: Competencia[];
  cabeSemNegativar: boolean;
}

function avaliarCaixaImediatoAntesSalario(
  estado: EstadoApp,
  totalImediatoCentavos: Centavos,
  cabeMensalSemNegativar: boolean,
): AvaliacaoCaixaAntesSalario {
  const hojeCalc = calcularQuantoCabeGastarHoje(estado);
  const inconclusivoBase = !hojeCalc.conclusivo && hojeCalc.disponivelParaExtrasHojeCentavos === null;

  if (totalImediatoCentavos <= 0) {
    return {
      aplicavel: false,
      totalImediatoCentavos: 0,
      proximaEntradaSalarialData: hojeCalc.proximaEntradaSalarialData,
      saldoAtualContaCentavos: hojeCalc.saldoInicialOperacionalCentavos,
      saldoLivreAntesSalarioCentavos: hojeCalc.menorSaldoProjetadoCentavos,
      disponivelHojeCentavos: hojeCalc.disponivelParaExtrasHojeCentavos,
      conclusivo: hojeCalc.conclusivo,
      inconclusivoHoje: inconclusivoBase,
      cabeHojeAntesSalario: !inconclusivoBase,
      faltaHojeCentavos: 0,
      cabeAposProximoSalario: cabeMensalSemNegativar,
    };
  }

  if (inconclusivoBase) {
    return {
      aplicavel: true,
      totalImediatoCentavos,
      proximaEntradaSalarialData: hojeCalc.proximaEntradaSalarialData,
      saldoAtualContaCentavos: hojeCalc.saldoInicialOperacionalCentavos,
      saldoLivreAntesSalarioCentavos: hojeCalc.menorSaldoProjetadoCentavos,
      disponivelHojeCentavos: null,
      conclusivo: false,
      inconclusivoHoje: true,
      cabeHojeAntesSalario: false,
      faltaHojeCentavos: 0,
      cabeAposProximoSalario: cabeMensalSemNegativar,
    };
  }

  const margemReal = Math.min(
    hojeCalc.saldoInicialOperacionalCentavos,
    hojeCalc.menorSaldoProjetadoCentavos,
  );
  const cabeHojeAntesSalario = margemReal >= totalImediatoCentavos;
  const faltaHojeCentavos = cabeHojeAntesSalario
    ? 0
    : Math.max(0, totalImediatoCentavos - Math.max(0, margemReal));

  return {
    aplicavel: true,
    totalImediatoCentavos,
    proximaEntradaSalarialData: hojeCalc.proximaEntradaSalarialData,
    saldoAtualContaCentavos: hojeCalc.saldoInicialOperacionalCentavos,
    saldoLivreAntesSalarioCentavos: hojeCalc.menorSaldoProjetadoCentavos,
    disponivelHojeCentavos: hojeCalc.disponivelParaExtrasHojeCentavos,
    conclusivo: hojeCalc.conclusivo,
    inconclusivoHoje: false,
    cabeHojeAntesSalario,
    faltaHojeCentavos,
    cabeAposProximoSalario: cabeMensalSemNegativar,
  };
}

function calcularDeltaCartaoNaCompetencia(
  estado: EstadoApp,
  cartaoId: string,
  comp: Competencia,
  acrescimoCentavos: Centavos,
  hipotese: 'prudente' | 'minima',
): { deltaCentavos: Centavos; incompleta: boolean; usaMedia: boolean } {
  const cartao = estado.cartoes.find((c) => c.id === cartaoId);
  if (!cartao || acrescimoCentavos === 0) {
    return { deltaCentavos: acrescimoCentavos, incompleta: false, usaMedia: false };
  }
  const resumo = calcularFaturaMes(cartao, comp, { hipotese });
  if (resumo.modoCalculo === 'media' && !cartao.mediaCobreApenasDemaisGastos) {
    const novoTotal = Math.max(
      resumo.totalSelecionadoCentavos,
      resumo.pisoConhecidoCentavos + acrescimoCentavos,
    );
    return {
      deltaCentavos: novoTotal - resumo.totalSelecionadoCentavos,
      incompleta: resumo.incompleta,
      usaMedia: true,
    };
  }
  return {
    deltaCentavos: acrescimoCentavos,
    incompleta: resumo.incompleta,
    usaMedia: resumo.modoCalculo === 'media',
  };
}

export function simularCompraCabeComprar(
  estado: EstadoApp,
  params: ParametrosSimulacaoCompra,
  opcoesCenario: OpcoesCenario = {},
): ResultadoSimulacaoCompra {
  const ehCartaoValido = params.meioPagamento === 'credito' && Boolean(params.cartaoId);
  const parcelasValores = ehCartaoValido
    ? distribuirParcelas(params.valorTotalCentavos, Math.max(1, params.quantidadeParcelas))
    : [params.valorTotalCentavos];

  const virada = calcularVirada(estado);
  const inicioProjecao = virada.primeiroMesFinanciado;
  const hipotese = opcoesCenario.hipoteseFatura ?? estado.planejamento.hipoteseFaturaNoCalendario;

  const mesesCompra = parcelasValores.map((_, idx) =>
    adicionarMeses(params.primeiroMesVencimento, idx),
  );
  const ultimoMesCompra = mesesCompra[mesesCompra.length - 1];

  const distanciaFim =
    (Number(ultimoMesCompra.slice(0, 4)) - Number(inicioProjecao.slice(0, 4))) * 12 +
    (Number(ultimoMesCompra.slice(5, 7)) - Number(inicioProjecao.slice(5, 7))) +
    1;
  const totalMesesProj = Math.max(6, Math.min(24, distanciaFim));

  const antes = calcularProjecaoMultiMeses(estado, totalMesesProj, opcoesCenario);

  let avisoMediaCartao: string | null = null;
  const acrescimoFaturaSimulado: Record<string, Centavos> = {
    ...(opcoesCenario.acrescimoFaturaSimulado ?? {}),
  };

  // Track simulated impacts falling strictly before inicioProjecao (e.g., rollover month Dec before Jan)
  const preInicioBruto = new Map<Competencia, Centavos>();
  const preInicioDelta = new Map<Competencia, Centavos>();
  const preInicioMeta = new Map<Competencia, { incompleta: boolean; usaMedia: boolean }>();

  if (ehCartaoValido && params.cartaoId) {
    const cartao = estado.cartoes.find((c) => c.id === params.cartaoId);
    mesesCompra.forEach((comp, idx) => {
      const val = parcelasValores[idx];
      if (compararCompetencias(comp, inicioProjecao) < 0) {
        const calc = calcularDeltaCartaoNaCompetencia(estado, params.cartaoId!, comp, val, hipotese);
        preInicioBruto.set(comp, (preInicioBruto.get(comp) ?? 0) + val);
        preInicioDelta.set(comp, (preInicioDelta.get(comp) ?? 0) + calc.deltaCentavos);
        const prevM = preInicioMeta.get(comp);
        preInicioMeta.set(comp, {
          incompleta: Boolean(prevM?.incompleta || calc.incompleta),
          usaMedia: Boolean(prevM?.usaMedia || calc.usaMedia),
        });
      } else {
        const key = `${params.cartaoId}:${comp}`;
        acrescimoFaturaSimulado[key] = (acrescimoFaturaSimulado[key] ?? 0) + val;
      }
    });
    if (cartao && cartao.mediaMensalCentavos !== null && !cartao.mediaCobreApenasDemaisGastos) {
      avisoMediaCartao = `O ${cartao.nome} usa média mensal como previsão. Esta parcela pode ocupar parte da previsão existente sem elevar o total estimado, mas passa a ser um compromisso certo na fatura.`;
    }
  } else if (compararCompetencias(params.primeiroMesVencimento, inicioProjecao) < 0) {
    preInicioBruto.set(params.primeiroMesVencimento, params.valorTotalCentavos);
    preInicioDelta.set(params.primeiroMesVencimento, params.valorTotalCentavos);
  }

  let deltaTotalPreInicio = 0;
  for (const d of preInicioDelta.values()) deltaTotalPreInicio += d;

  const depoisBase = ehCartaoValido
    ? calcularProjecaoMultiMeses(estado, totalMesesProj, {
        ...opcoesCenario,
        acrescimoFaturaSimulado,
      })
    : {
          virada: antes.virada,
          meses: antes.meses.map((m) => {
            if (compararCompetencias(m.competencia, params.primeiroMesVencimento) < 0) return m;
            const deltaMes =
              m.competencia === params.primeiroMesVencimento ? -params.valorTotalCentavos : 0;
            const subAcum =
              compararCompetencias(params.primeiroMesVencimento, inicioProjecao) >= 0
                ? params.valorTotalCentavos
                : 0;
            return {
              ...m,
              resultadoMesCentavos: m.resultadoMesCentavos + deltaMes,
              caixaAcumuladoCentavos: m.caixaAcumuladoCentavos - subAcum,
            };
          }),
        };

  const depois =
    deltaTotalPreInicio !== 0
      ? {
          virada: depoisBase.virada,
          meses: depoisBase.meses.map((m) => ({
            ...m,
            caixaAcumuladoCentavos: m.caixaAcumuladoCentavos - deltaTotalPreInicio,
          })),
        }
      : depoisBase;

  const parcelaPorMes = new Map<Competencia, Centavos>();
  mesesCompra.forEach((comp, idx) => {
    parcelaPorMes.set(comp, (parcelaPorMes.get(comp) ?? 0) + parcelasValores[idx]);
  });

  // Build pre-horizon rows chronologically if purchase hits months before inicioProjecao
  const compsPreInicio = Array.from(preInicioBruto.keys()).sort(compararCompetencias);
  const saldoTrans = antes.virada.caixaTransicaoCentavos;
  let deltaPreInicioAcum = 0;
  const linhasPreInicio: ImpactoMesCompra[] = compsPreInicio.map((comp) => {
    const bruto = preInicioBruto.get(comp) ?? 0;
    const delta = preInicioDelta.get(comp) ?? 0;
    const meta = preInicioMeta.get(comp);
    const resAntes = saldoTrans - deltaPreInicioAcum;
    deltaPreInicioAcum += delta;
    const resDepois = saldoTrans - deltaPreInicioAcum;
    return {
      competencia: comp,
      parcelaCentavos: bruto,
      resultadoAntesCentavos: resAntes,
      resultadoDepoisCentavos: resDepois,
      acumuladoAntesCentavos: saldoTrans,
      acumuladoDepoisCentavos: resDepois,
      incompleto: Boolean(meta?.incompleta),
      usaMediaNoCartao: Boolean(meta?.usaMedia),
    };
  });

  const projecaoCompletaMeses: ImpactoMesCompra[] = [
    ...linhasPreInicio,
    ...antes.meses.map((mAntes, idx) => {
      const mDepois = depois.meses[idx] ?? mAntes;
      const fatAntes = params.cartaoId
        ? mAntes.faturasDetalhe.find((f) => f.cartaoId === params.cartaoId)
        : undefined;
      return {
        competencia: mAntes.competencia,
        parcelaCentavos: parcelaPorMes.get(mAntes.competencia) ?? 0,
        resultadoAntesCentavos: mAntes.resultadoMesCentavos,
        resultadoDepoisCentavos: mDepois.resultadoMesCentavos,
        acumuladoAntesCentavos: mAntes.caixaAcumuladoCentavos,
        acumuladoDepoisCentavos: mDepois.caixaAcumuladoCentavos,
        incompleto: mAntes.incompleto,
        usaMediaNoCartao: fatAntes?.modoCalculo === 'media',
      };
    }),
  ];

  const mesesAfetados: ImpactoMesCompra[] = mesesCompra.map((comp) => {
    const linha = projecaoCompletaMeses.find((m) => m.competencia === comp);
    if (linha) return linha;
    const saldoTransicao = antes.virada.caixaTransicaoCentavos;
    const bruto = parcelaPorMes.get(comp) ?? 0;
    return {
      competencia: comp,
      parcelaCentavos: bruto,
      resultadoAntesCentavos: saldoTransicao,
      resultadoDepoisCentavos: saldoTransicao - bruto,
      acumuladoAntesCentavos: saldoTransicao,
      acumuladoDepoisCentavos: saldoTransicao - bruto,
      incompleto: false,
      usaMediaNoCartao: false,
    };
  });

  const primeiroMesNegativo =
    projecaoCompletaMeses.find(
      (m) =>
        compararCompetencias(m.competencia, params.primeiroMesVencimento) >= 0 &&
        ((m.parcelaCentavos > 0 &&
          (m.resultadoDepoisCentavos < 0 || m.acumuladoDepoisCentavos < 0)) ||
          (m.acumuladoDepoisCentavos < 0 && m.acumuladoAntesCentavos >= 0)),
    )?.competencia ??
    mesesAfetados.find((m) => m.resultadoDepoisCentavos < 0 || m.acumuladoDepoisCentavos < 0)
      ?.competencia ??
    null;

  const mesesComConferenciaNecessaria = mesesAfetados
    .filter((m) => m.incompleto)
    .map((m) => m.competencia);

  const ultimoAntes = antes.meses[antes.meses.length - 1]?.caixaAcumuladoCentavos ?? 0;
  const ultimoDepois = depois.meses[depois.meses.length - 1]?.caixaAcumuladoCentavos ?? 0;
  const impactoNaReservaCentavos = ultimoDepois - ultimoAntes;

  const geraNovoNegativoPosterior = projecaoCompletaMeses.some((m) => {
    if (compararCompetencias(m.competencia, params.primeiroMesVencimento) < 0) return false;
    return m.acumuladoDepoisCentavos < 0 && m.acumuladoAntesCentavos >= 0;
  });

  const cabeMensalSemNegativar =
    mesesAfetados.every(
      (m) => m.resultadoDepoisCentavos >= 0 && m.acumuladoDepoisCentavos >= 0,
    ) && !geraNovoNegativoPosterior;

  const compHoje = extrairCompetencia(estado.dataReferenciaHoje);
  const ehGastoAVistaHoje =
    !ehCartaoValido &&
    compararCompetencias(params.primeiroMesVencimento, compHoje) <= 0 &&
    params.gastarAntesDoProximoSalario !== false;

  const avaliacaoCaixaHoje = avaliarCaixaImediatoAntesSalario(
    estado,
    ehGastoAVistaHoje ? params.valorTotalCentavos : 0,
    cabeMensalSemNegativar,
  );

  return {
    parcelasValores,
    mesesAfetados,
    projecaoCompletaMeses,
    avaliacaoCaixaHoje,
    primeiroMesNegativo,
    impactoNaReservaCentavos,
    avisoMediaCartao,
    mesesComConferenciaNecessaria,
    cabeSemNegativar:
      cabeMensalSemNegativar &&
      (!avaliacaoCaixaHoje.aplicavel || avaliacaoCaixaHoje.cabeHojeAntesSalario),
  };
}

// ============================================================================
// Multi-Expense Future Spending Planner (Prospecção de Gastos Futuros)
// ============================================================================

export interface ItemGastoFuturoSimulado {
  id: string;
  descricao: string;
  valorTotalCentavos: Centavos;
  meioPagamento: 'pix' | 'debito' | 'dinheiro' | 'credito';
  cartaoId?: string | null;
  categoriaId?: string | null;
  quantidadeParcelas: number;
  primeiroMesVencimento: Competencia;
  gastarAntesDoProximoSalario?: boolean;
}

export interface ResultadoPlanoGastosFuturos {
  totalPlanejadoCentavos: Centavos;
  meses: ImpactoMesCompra[];
  avaliacaoCaixaHoje: AvaliacaoCaixaAntesSalario;
  primeiroMesNegativo: Competencia | null;
  impactoNaReservaCentavos: Centavos;
  avisoMediaCartao: string | null;
  menorAcumuladoDepoisCentavos: Centavos;
  margemLivreMinimaHorizonteCentavos: Centavos;
  mesesComConferenciaNecessaria: Competencia[];
  cabeSemNegativar: boolean;
}

/**
 * Projects a combined basket of planned future expenses (cash/Pix/debit and/or card installments)
 * against the user's current balance, upcoming salary dates, recurring expenses and invoices.
 */
export function simularPlanoGastosFuturos(
  estado: EstadoApp,
  itens: ItemGastoFuturoSimulado[],
  opcoesCenario: OpcoesCenario = {},
  horizonteMeses = 6,
): ResultadoPlanoGastosFuturos {
  const validos = itens.filter((i) => i.valorTotalCentavos > 0);
  const virada = calcularVirada(estado);
  const inicioProjecao = virada.primeiroMesFinanciado;
  const compHoje = extrairCompetencia(estado.dataReferenciaHoje);
  const hipotese = opcoesCenario.hipoteseFatura ?? estado.planejamento.hipoteseFaturaNoCalendario;

  let ultimoMesNecessario = adicionarMeses(inicioProjecao, Math.max(1, horizonteMeses) - 1);
  const acrescimoFaturaSimulado: Record<string, Centavos> = {
    ...(opcoesCenario.acrescimoFaturaSimulado ?? {}),
  };
  const saidaAVistaPorMes = new Map<Competencia, Centavos>();
  const impactoBrutoPorMes = new Map<Competencia, Centavos>();
  const preInicioCartaoPorChave = new Map<string, { cartaoId: string; comp: Competencia; valor: Centavos }>();
  const cartoesComMediaUsados = new Set<string>();
  let totalImediatoAntesSalario = 0;

  for (const item of validos) {
    if (item.meioPagamento === 'credito' && item.cartaoId) {
      const cartao = estado.cartoes.find((c) => c.id === item.cartaoId);
      if (cartao && cartao.mediaMensalCentavos !== null && !cartao.mediaCobreApenasDemaisGastos) {
        cartoesComMediaUsados.add(cartao.nome);
      }
      const parcelas = distribuirParcelas(
        item.valorTotalCentavos,
        Math.max(1, item.quantidadeParcelas),
      );
      parcelas.forEach((val, idx) => {
        const comp = adicionarMeses(item.primeiroMesVencimento, idx);
        impactoBrutoPorMes.set(comp, (impactoBrutoPorMes.get(comp) ?? 0) + val);
        if (compararCompetencias(comp, inicioProjecao) < 0) {
          const chave = `${item.cartaoId}:${comp}`;
          const prev = preInicioCartaoPorChave.get(chave);
          preInicioCartaoPorChave.set(chave, {
            cartaoId: item.cartaoId!,
            comp,
            valor: (prev?.valor ?? 0) + val,
          });
        } else {
          const key = `${item.cartaoId}:${comp}`;
          acrescimoFaturaSimulado[key] = (acrescimoFaturaSimulado[key] ?? 0) + val;
          if (compararCompetencias(comp, ultimoMesNecessario) > 0) {
            ultimoMesNecessario = comp;
          }
        }
      });
    } else {
      const comp = item.primeiroMesVencimento;
      saidaAVistaPorMes.set(comp, (saidaAVistaPorMes.get(comp) ?? 0) + item.valorTotalCentavos);
      impactoBrutoPorMes.set(comp, (impactoBrutoPorMes.get(comp) ?? 0) + item.valorTotalCentavos);
      if (compararCompetencias(comp, ultimoMesNecessario) > 0) {
        ultimoMesNecessario = comp;
      }
      if (
        compararCompetencias(comp, compHoje) <= 0 &&
        item.gastarAntesDoProximoSalario !== false
      ) {
        totalImediatoAntesSalario += item.valorTotalCentavos;
      }
    }
  }

  const distanciaFim =
    (Number(ultimoMesNecessario.slice(0, 4)) - Number(inicioProjecao.slice(0, 4))) * 12 +
    (Number(ultimoMesNecessario.slice(5, 7)) - Number(inicioProjecao.slice(5, 7))) +
    1;
  const totalMesesProj = Math.max(horizonteMeses, Math.min(24, distanciaFim));

  const antes = calcularProjecaoMultiMeses(estado, totalMesesProj, opcoesCenario);
  const depoisCartoes = calcularProjecaoMultiMeses(estado, totalMesesProj, {
    ...opcoesCenario,
    acrescimoFaturaSimulado,
  });

  // Compute combined pre-horizon deltas (cash + card installments falling strictly before inicioProjecao)
  const preInicioDeltaPorMes = new Map<Competencia, Centavos>();
  const preInicioMeta = new Map<Competencia, { incompleta: boolean; usaMedia: boolean }>();

  for (const [comp, val] of saidaAVistaPorMes.entries()) {
    if (compararCompetencias(comp, inicioProjecao) < 0) {
      preInicioDeltaPorMes.set(comp, (preInicioDeltaPorMes.get(comp) ?? 0) + val);
    }
  }
  for (const entry of preInicioCartaoPorChave.values()) {
    const calc = calcularDeltaCartaoNaCompetencia(
      estado,
      entry.cartaoId,
      entry.comp,
      entry.valor,
      hipotese,
    );
    preInicioDeltaPorMes.set(
      entry.comp,
      (preInicioDeltaPorMes.get(entry.comp) ?? 0) + calc.deltaCentavos,
    );
    const prevM = preInicioMeta.get(entry.comp);
    preInicioMeta.set(entry.comp, {
      incompleta: Boolean(prevM?.incompleta || calc.incompleta),
      usaMedia: Boolean(prevM?.usaMedia || calc.usaMedia),
    });
  }

  const compsPreInicio = Array.from(
    new Set(
      Array.from(impactoBrutoPorMes.keys()).filter(
        (c) => compararCompetencias(c, inicioProjecao) < 0,
      ),
    ),
  ).sort(compararCompetencias);

  const saldoTrans = antes.virada.caixaTransicaoCentavos;
  let deltaPreInicioAcum = 0;
  const linhasPreInicio: ImpactoMesCompra[] = compsPreInicio.map((comp) => {
    const bruto = impactoBrutoPorMes.get(comp) ?? 0;
    const delta = preInicioDeltaPorMes.get(comp) ?? 0;
    const meta = preInicioMeta.get(comp);
    const resAntes = saldoTrans - deltaPreInicioAcum;
    deltaPreInicioAcum += delta;
    const resDepois = saldoTrans - deltaPreInicioAcum;
    return {
      competencia: comp,
      parcelaCentavos: bruto,
      resultadoAntesCentavos: resAntes,
      resultadoDepoisCentavos: resDepois,
      acumuladoAntesCentavos: saldoTrans,
      acumuladoDepoisCentavos: resDepois,
      incompleto: Boolean(meta?.incompleta),
      usaMediaNoCartao: Boolean(meta?.usaMedia),
    };
  });

  // Apply cash/Pix/debit outflows + pre-horizon deltas cumulatively across projected months
  let acumuladoExtra = deltaPreInicioAcum;
  const meses: ImpactoMesCompra[] = [
    ...linhasPreInicio,
    ...antes.meses.map((mAntes, idx) => {
      const mDepoisC = depoisCartoes.meses[idx] ?? mAntes;
      const gastoAVistaMes = saidaAVistaPorMes.get(mAntes.competencia) ?? 0;
      acumuladoExtra += gastoAVistaMes;
      return {
        competencia: mAntes.competencia,
        parcelaCentavos: impactoBrutoPorMes.get(mAntes.competencia) ?? 0,
        resultadoAntesCentavos: mAntes.resultadoMesCentavos,
        resultadoDepoisCentavos: mDepoisC.resultadoMesCentavos - gastoAVistaMes,
        acumuladoAntesCentavos: mAntes.caixaAcumuladoCentavos,
        acumuladoDepoisCentavos: mDepoisC.caixaAcumuladoCentavos - acumuladoExtra,
        incompleto: mAntes.incompleto,
        usaMediaNoCartao: mAntes.faturasDetalhe.some((f) => f.modoCalculo === 'media'),
      };
    }),
  ];

  const mesesComGasto = meses.filter((m) => m.parcelaCentavos > 0);
  const primeiroMesComGasto = mesesComGasto[0]?.competencia ?? inicioProjecao;

  const geraNovoNegativoPosterior = meses.some((m) => {
    if (compararCompetencias(m.competencia, primeiroMesComGasto) < 0) return false;
    return m.acumuladoDepoisCentavos < 0 && m.acumuladoAntesCentavos >= 0;
  });

  const primeiroMesNegativo =
    meses.find(
      (m) =>
        compararCompetencias(m.competencia, primeiroMesComGasto) >= 0 &&
        ((m.parcelaCentavos > 0 &&
          (m.resultadoDepoisCentavos < 0 || m.acumuladoDepoisCentavos < 0)) ||
          (m.acumuladoDepoisCentavos < 0 && m.acumuladoAntesCentavos >= 0)),
    )?.competencia ?? null;

  const mesesComConferenciaNecessaria = meses
    .filter((m) => m.incompleto && m.parcelaCentavos > 0)
    .map((m) => m.competencia);

  const ultimoAntes = meses[meses.length - 1]?.acumuladoAntesCentavos ?? 0;
  const ultimoDepois = meses[meses.length - 1]?.acumuladoDepoisCentavos ?? 0;
  const impactoNaReservaCentavos = ultimoDepois - ultimoAntes;
  const menorAcumuladoDepoisCentavos =
    meses.length > 0 ? Math.min(...meses.map((m) => m.acumuladoDepoisCentavos)) : 0;

  // Aligned with simularCompraCabeComprar (A14): every affected month must stay >= 0 and no later healthy month may turn negative
  const cabeMensalSemNegativar =
    mesesComGasto.every(
      (m) => m.resultadoDepoisCentavos >= 0 && m.acumuladoDepoisCentavos >= 0,
    ) && !geraNovoNegativoPosterior;

  const avaliacaoCaixaHoje = avaliarCaixaImediatoAntesSalario(
    estado,
    totalImediatoAntesSalario,
    cabeMensalSemNegativar,
  );

  const avisoMediaCartao =
    cartoesComMediaUsados.size > 0
      ? `Cartão(ões) com previsão por média mensal (${Array.from(cartoesComMediaUsados).join(', ')}): as parcelas podem ocupar parte da média estimada sem elevar o total previsto, mas passam a ser compromisso certo na fatura.`
      : null;

  return {
    totalPlanejadoCentavos: validos.reduce((acc, i) => acc + i.valorTotalCentavos, 0),
    meses,
    avaliacaoCaixaHoje,
    primeiroMesNegativo,
    impactoNaReservaCentavos,
    avisoMediaCartao,
    menorAcumuladoDepoisCentavos,
    margemLivreMinimaHorizonteCentavos: Math.max(0, menorAcumuladoDepoisCentavos),
    mesesComConferenciaNecessaria,
    cabeSemNegativar:
      cabeMensalSemNegativar &&
      (!avaliacaoCaixaHoje.aplicavel || avaliacaoCaixaHoje.cabeHojeAntesSalario),
  };
}
