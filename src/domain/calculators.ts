import type {
  BasisPoints,
  Centavos,
  DataCivil,
  DividaInventario,
  EstadoApp,
} from './types';
import { calcularFaturaMes } from './cards';
import { calcularDataCreditoSalarioCompetencia, calcularSaldosContas } from './cashflow';
import {
  adicionarDias,
  adicionarMeses,
  compararCompetencias,
  compararDatas,
  extrairCompetencia,
  listarCompetencias,
  resolverDiaNoMes,
} from './date';
import { arredondarCentavos, bpParaFator } from './money';

// ============================================================================
// 1. 13-Week Daily-to-Weekly Cashflow Forecast & Stress Test (PDF pp. 6, 24, 30, 51)
// ============================================================================

export interface SemanaFluxo13 {
  numero: number; // 1..13
  dataInicio: DataCivil;
  dataFim: DataCivil;
  saldoAberturaCentavos: Centavos;
  entradasCentavos: Centavos;
  saidasCentavos: Centavos;
  saldoFinalCentavos: Centavos;
  minimoDiarioCentavos: Centavos;
  dataMinimoDiario: DataCivil;
  abaixoDoPiso: boolean;
}

export interface ResultadoFluxo13Semanas {
  dataInicial: DataCivil;
  saldoInicialCentavos: Centavos;
  pisoCaixaDesejadoCentavos: Centavos;
  semanas: SemanaFluxo13[];
  menorSaldoProjetadoCentavos: Centavos;
  dataMenorSaldo: DataCivil;
  primeiraDataAbaixoPiso: DataCivil | null;
  reforcoNecessarioCentavos: Centavos;
  possuiDadosEstimadosSemDia: boolean;
  /** Stress test: inflows delayed by N days & optional uncertain income excluded */
  estresseAtivo: boolean;
}

export interface OpcoesFluxo13Semanas {
  dataHoje?: DataCivil;
  pisoCaixaDesejadoCentavos?: Centavos;
  /** Shifts future inflows forward by N days (PDF p. 3 & p. 30 stress test) */
  atrasoEntradasDias?: number;
  /** Excludes uncertain monthly help / estimated inflows */
  excluirRendaIncerta?: boolean;
  /** Uses weak-month conservative income when available */
  usarRendaConservadora?: boolean;
}

export function calcularFluxo13Semanas(
  estado: EstadoApp,
  opcoes: OpcoesFluxo13Semanas = {},
): ResultadoFluxo13Semanas {
  const dataHoje = opcoes.dataHoje ?? estado.dataReferenciaHoje;
  const pisoBruto =
    opcoes.pisoCaixaDesejadoCentavos ?? estado.perfilFinanceiro?.pisoCaixaDesejadoCentavos ?? 0;
  const pisoCaixa = Number.isFinite(pisoBruto) ? Math.max(0, Math.round(pisoBruto)) : 0;
  const atrasoEntradasDias = Math.max(0, opcoes.atrasoEntradasDias ?? 0);
  const excluirRendaIncerta = Boolean(opcoes.excluirRendaIncerta);
  const usarRendaConservadora = Boolean(opcoes.usarRendaConservadora);

  const totalDias = 91; // 13 weeks * 7 days
  const dataFim = adicionarDias(dataHoje, totalDias - 1);
  const saldos = calcularSaldosContas(estado);

  const contasOpIds = new Set(
    estado.contas.filter((c) => c.incluirNoCaixaOperacional).map((c) => c.id),
  );
  const provisoesMap = new Map(estado.provisoes.map((p) => [p.id, p]));
  const provisoesProtegidas = estado.provisoes
    .filter((p) => p.ativa && p.reservadoCentavos > 0 && (!p.contaId || contasOpIds.has(p.contaId)))
    .reduce((acc, p) => acc + p.reservadoCentavos, 0);
  const saldoInicial = saldos.saldoOperacionalRealCentavos - provisoesProtegidas;

  // Map date -> { entradas, saidas }
  const eventosPorDia = new Map<DataCivil, { entradas: Centavos; saidas: Centavos }>();
  let possuiDadosEstimadosSemDia = false;

  const registrarEvento = (data: DataCivil, tipo: 'entrada' | 'saida', valor: Centavos) => {
    if (valor <= 0) return;
    let dEf = tipo === 'entrada' && atrasoEntradasDias > 0 ? adicionarDias(data, atrasoEntradasDias) : data;
    if (compararDatas(dEf, dataHoje) < 0) dEf = dataHoje;
    if (compararDatas(dEf, dataFim) > 0) return;
    const atual = eventosPorDia.get(dEf) ?? { entradas: 0, saidas: 0 };
    if (tipo === 'entrada') atual.entradas += valor;
    else atual.saidas += valor;
    eventosPorDia.set(dEf, atual);
  };

  // 1) Pending bank charges on day 0
  for (const c of estado.contas) {
    if (c.incluirNoCaixaOperacional && (c.encargosPendentesCentavos ?? 0) > 0) {
      registrarEvento(c.encargosPendentesData ?? dataHoje, 'saida', c.encargosPendentesCentavos!);
    }
  }

  // 2) Explicit predicted movements in window (keep track of salary/help keys so we don't duplicate)
  const chavesJaPrevistas = new Set<string>();
  const catsComMovPorMes = new Map<string, Centavos>();
  const rendaMesFracoValida =
    estado.perfilFinanceiro?.estabilidadeRenda !== 'estavel' &&
    estado.perfilFinanceiro?.rendaMesFracoCentavos &&
    estado.perfilFinanceiro.rendaMesFracoCentavos > 0
      ? estado.perfilFinanceiro.rendaMesFracoCentavos
      : null;

  // Identify intra-operational transfer pairs (both legs on operational accounts -> net zero)
  const transfLegsPorVinculo = new Map<string, Set<string>>();
  for (const m of estado.movimentos) {
    if (
      m.estado !== 'cancelado' &&
      m.transferenciaVinculoId &&
      (m.tipo === 'transferencia_saida' || m.tipo === 'transferencia_entrada')
    ) {
      const set = transfLegsPorVinculo.get(m.transferenciaVinculoId) ?? new Set<string>();
      set.add(m.contaId);
      transfLegsPorVinculo.set(m.transferenciaVinculoId, set);
    }
  }
  const transferenciasIntraOp = new Set<string>();
  for (const [vinculoId, contasEnvolvidas] of transfLegsPorVinculo.entries()) {
    if (contasEnvolvidas.size >= 2 && Array.from(contasEnvolvidas).every((id) => contasOpIds.has(id))) {
      transferenciasIntraOp.add(vinculoId);
    }
  }

  for (const m of estado.movimentos) {
    if (m.estado === 'cancelado') continue;
    if (!contasOpIds.has(m.contaId)) continue;
    // Skip internal transfers between operational accounts (net zero on operational cash)
    if (
      (m.tipo === 'transferencia_saida' || m.tipo === 'transferencia_entrada') &&
      m.transferenciaVinculoId &&
      transferenciasIntraOp.has(m.transferenciaVinculoId)
    ) {
      continue;
    }

    if (m.estado === 'confirmado' && m.tipo === 'saida' && m.categoriaId) {
      const k = `${m.categoriaId}:${m.mesFinanciado}`;
      catsComMovPorMes.set(
        k,
        (catsComMovPorMes.get(k) ?? 0) + (m.valorRealizadoCentavos ?? m.valorPrevistoCentavos),
      );
      continue;
    }

    if (m.estado !== 'previsto') continue;
    if (m.chaveOcorrencia) chavesJaPrevistas.add(m.chaveOcorrencia);

    const ehSalarioRegular =
      m.tipo === 'entrada' &&
      (m.meioPagamento === 'folha' || Boolean(m.chaveOcorrencia?.startsWith('salario:')));
    if (m.tipo === 'entrada' && excluirRendaIncerta && m.origem === 'estimativa' && !ehSalarioRegular) {
      continue;
    }

    let valorMov = m.valorPrevistoCentavos;
    if (ehSalarioRegular && usarRendaConservadora && rendaMesFracoValida !== null) {
      valorMov = Math.min(valorMov, rendaMesFracoValida);
    }
    if (m.tipo === 'saida' && m.provisaoId) {
      const prov = provisoesMap.get(m.provisaoId);
      if (prov && prov.ativa && prov.reservadoCentavos > 0) {
        valorMov = Math.max(0, valorMov - prov.reservadoCentavos);
      }
    }
    if (m.tipo === 'saida' && m.categoriaId) {
      const k = `${m.categoriaId}:${m.mesFinanciado}`;
      catsComMovPorMes.set(k, (catsComMovPorMes.get(k) ?? 0) + valorMov);
    }

    const direcao: 'entrada' | 'saida' =
      m.tipo === 'entrada' || m.tipo === 'transferencia_entrada' ? 'entrada' : 'saida';
    const dataRef = m.dataVencimento ?? m.dataOcorrencia;
    if (dataRef) {
      registrarEvento(dataRef, direcao, valorMov);
    } else {
      possuiDadosEstimadosSemDia = true;
      registrarEvento(dataHoje, direcao, valorMov);
    }
  }

  // 3) Recurring monthly flows across competences touching the 13-week window (+1 extra month for end-of-month rollover salaries)
  const compInicio = extrairCompetencia(dataHoje);
  const competencias = listarCompetencias(compInicio, 6);
  const usarMetasCorte = estado.planejamento.metasDeCorteAtivas;

  for (const comp of competencias) {
    // 3a) Monthly salary
    if (
      estado.folha &&
      compararCompetencias(comp, estado.folha.primeiroMesFinanciado) >= 0 &&
      !chavesJaPrevistas.has(`salario:${comp}`)
    ) {
      const jaConfirmado = estado.movimentos.some(
        (m) => m.chaveOcorrencia === `salario:${comp}` && m.estado === 'confirmado',
      );
      if (!jaConfirmado) {
        const valorBase =
          usarRendaConservadora && rendaMesFracoValida !== null
            ? Math.min(estado.folha.liquidoCreditadoCentavos, rendaMesFracoValida)
            : estado.folha.liquidoCreditadoCentavos;

        const dtSal = calcularDataCreditoSalarioCompetencia(estado.folha, comp);
        if (dtSal !== null) {
          if (compararDatas(dtSal, dataHoje) >= 0) {
            registrarEvento(dtSal, 'entrada', valorBase);
          }
        } else {
          possuiDadosEstimadosSemDia = true;
          const dtEst = resolverDiaNoMes(comp, 5);
          if (compararDatas(dtEst, dataHoje) >= 0) {
            registrarEvento(dtEst, 'entrada', valorBase);
          }
        }
      }
    }

    // 3b) Monthly help (excluded during uncertain-income stress test)
    if (
      !excluirRendaIncerta &&
      estado.ajudaMensal &&
      estado.ajudaMensal.ativa &&
      estado.ajudaMensal.valorCentavos > 0 &&
      compararCompetencias(comp, estado.ajudaMensal.aPartirDe) >= 0 &&
      !chavesJaPrevistas.has(`ajuda:${comp}`)
    ) {
      const jaConfirmado = estado.movimentos.some(
        (m) => m.chaveOcorrencia === `ajuda:${comp}` && m.estado === 'confirmado',
      );
      if (!jaConfirmado) {
        const dia = estado.ajudaMensal.diaCredito ?? 10;
        if (estado.ajudaMensal.diaCredito === null) possuiDadosEstimadosSemDia = true;
        const dtAjuda = resolverDiaNoMes(comp, dia);
        if (compararDatas(dtAjuda, dataHoje) >= 0) {
          registrarEvento(dtAjuda, 'entrada', estado.ajudaMensal.valorCentavos);
        }
      }
    }

    // 3c) Monthly categories outside credit cards (ONLY from primeiroMesFinanciado onward to avoid phantom rollover-month budgets!)
    const ehMesOrcamentoBase =
      !estado.folha || compararCompetencias(comp, estado.folha.primeiroMesFinanciado) >= 0;
    if (ehMesOrcamentoBase) {
      for (const cat of estado.categorias) {
        if (!cat.ativa) continue;
        if (cat.mesesJaPagosSemDebito?.includes(comp)) continue;
        const planejado = usarMetasCorte ? cat.metaTesteCentavos : cat.baseMensalCentavos;
        const jaPrevOuPago = catsComMovPorMes.get(`${cat.id}:${comp}`) ?? 0;
        const restante = Math.max(0, planejado - jaPrevOuPago);
        if (restante <= 0) continue;

        if (cat.diaVencimento !== null) {
          const dtCat = resolverDiaNoMes(comp, cat.diaVencimento);
          if (compararDatas(dtCat, dataHoje) >= 0) {
            registrarEvento(dtCat, 'saida', restante);
          }
        } else {
          // Spread flexible/undated expenses conservatively across days 10 and 20 (or today if past day 20!)
          possuiDadosEstimadosSemDia = true;
          const metade1 = Math.floor(restante / 2);
          const metade2 = restante - metade1;
          const d1 = resolverDiaNoMes(comp, 10);
          const d2 = resolverDiaNoMes(comp, 20);
          if (compararDatas(d1, dataHoje) >= 0) {
            registrarEvento(d1, 'saida', metade1);
            registrarEvento(d2, 'saida', metade2);
          } else if (compararDatas(d2, dataHoje) >= 0) {
            registrarEvento(d2, 'saida', restante);
          } else {
            registrarEvento(dataHoje, 'saida', restante);
          }
        }
      }
    }
  }

  // 3d) Credit card invoices in window (including overdue unpaid invoices from previous month clamped to today!)
  const competenciasCartao = [adicionarMeses(compInicio, -1), ...competencias];
  for (const comp of competenciasCartao) {
    const ehMesAnterior = compararCompetencias(comp, compInicio) < 0;
    for (const card of estado.cartoes) {
      const temRegistroFatura = card.faturas.some((f) => f.mesVencimento === comp);
      const fat = calcularFaturaMes(card, comp, {
        hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      });
      // Never synthesize a phantom overdue invoice purely from monthly average on past months
      if (
        ehMesAnterior &&
        fat.modoCalculo === 'media' &&
        !temRegistroFatura &&
        !fat.itens.some(
          (i) =>
            i.origem === 'compra_nova' ||
            i.origem === 'estorno' ||
            i.origem === 'parcelamento_observado',
        )
      ) {
        continue;
      }
      if (fat.saldoPendenteCentavos <= 0) continue;
      if (fat.dataVencimento) {
        // Unpaid invoices due <= dataHoje are overdue obligations hitting immediately (clamped by registrarEvento)
        registrarEvento(fat.dataVencimento, 'saida', fat.saldoPendenteCentavos);
      } else {
        possuiDadosEstimadosSemDia = true;
        const dtFallback = resolverDiaNoMes(comp, 15);
        registrarEvento(dtFallback, 'saida', fat.saldoPendenteCentavos);
      }
    }
  }

  // 4) Run daily simulation and roll up into 13 weeks (debits before credits on same day!)
  let saldoAtual = saldoInicial;
  let menorSaldoGlobal = saldoInicial;
  let dataMenorSaldoGlobal: DataCivil = dataHoje;
  let primeiraDataAbaixoPiso: DataCivil | null = saldoInicial < pisoCaixa ? dataHoje : null;

  const semanas: SemanaFluxo13[] = [];

  for (let w = 0; w < 13; w++) {
    const inicioSem = adicionarDias(dataHoje, w * 7);
    const fimSem = adicionarDias(dataHoje, w * 7 + 6);
    const aberturaSem = saldoAtual;
    let entradasSem = 0;
    let saidasSem = 0;
    let minSem = saldoAtual;
    let dataMinSem = inicioSem;

    for (let d = 0; d < 7; d++) {
      const dataDia = adicionarDias(dataHoje, w * 7 + d);
      const ev = eventosPorDia.get(dataDia);
      if (ev) {
        // Conservative rule: debits hit BEFORE credits when intra-day order is unknown
        if (ev.saidas > 0) {
          saldoAtual -= ev.saidas;
          saidasSem += ev.saidas;
          if (saldoAtual < minSem) {
            minSem = saldoAtual;
            dataMinSem = dataDia;
          }
          if (saldoAtual < menorSaldoGlobal) {
            menorSaldoGlobal = saldoAtual;
            dataMenorSaldoGlobal = dataDia;
          }
          if (primeiraDataAbaixoPiso === null && saldoAtual < pisoCaixa) {
            primeiraDataAbaixoPiso = dataDia;
          }
        }
        if (ev.entradas > 0) {
          saldoAtual += ev.entradas;
          entradasSem += ev.entradas;
        }
      }
    }

    semanas.push({
      numero: w + 1,
      dataInicio: inicioSem,
      dataFim: fimSem,
      saldoAberturaCentavos: aberturaSem,
      entradasCentavos: entradasSem,
      saidasCentavos: saidasSem,
      saldoFinalCentavos: saldoAtual,
      minimoDiarioCentavos: minSem,
      dataMinimoDiario: dataMinSem,
      abaixoDoPiso: minSem < pisoCaixa,
    });
  }

  return {
    dataInicial: dataHoje,
    saldoInicialCentavos: saldoInicial,
    pisoCaixaDesejadoCentavos: pisoCaixa,
    semanas,
    menorSaldoProjetadoCentavos: menorSaldoGlobal,
    dataMenorSaldo: dataMenorSaldoGlobal,
    primeiraDataAbaixoPiso,
    reforcoNecessarioCentavos: Math.max(0, pisoCaixa - menorSaldoGlobal),
    possuiDadosEstimadosSemDia,
    estresseAtivo: atrasoEntradasDias > 0 || excluirRendaIncerta || usarRendaConservadora,
  };
}

// ============================================================================
// 2. Debt Prioritization: Avalanche (Highest Rate) vs Snowball (Smallest Balance) (PDF p. 12)
// ============================================================================

export interface ItemDividaSimulacao {
  id: string;
  nome: string;
  saldoCentavos: Centavos;
  taxaMensalBp: BasisPoints;
  pagamentoMinimoCentavos: Centavos;
  possuiGarantiaEssencial?: boolean;
}

export interface ResultadoEstrategiaDivida {
  estrategia: 'avalanche' | 'bola_de_neve';
  ordemQuitacao: Array<{
    id: string;
    nome: string;
    mesQuitacao: number;
  }>;
  primeiraQuitacaoMes: number | null;
  prazoTotalMeses: number;
  totalJurosCentavos: Centavos;
  totalPagoCentavos: Centavos;
  saldoMensalEvolucao: Array<{ mes: number; saldoTotalCentavos: Centavos }>;
  quitouTudo: boolean;
  /** True when monthly interest exceeds budget and debt grows uncontrollably */
  amortizacaoNegativa: boolean;
}

export interface ComparacaoAvalancheBolaDeNeve {
  verbaMensalCentavos: Centavos;
  somaMinimosCentavos: Centavos;
  verbaInsuficienteParaMinimos: boolean;
  alertaGarantiaEssencial: string[];
  avalanche: ResultadoEstrategiaDivida;
  bolaDeNeve: ResultadoEstrategiaDivida;
  /** Positive means Avalanche saves this much in interest vs Snowball */
  economiaJurosAvalancheCentavos: Centavos;
  mesesMaisRapidoPrimeiraQuitacaoBolaDeNeve: number;
}

function rodarSimulacaoDividas(
  dividas: ItemDividaSimulacao[],
  verbaMensalCentavos: Centavos,
  estrategia: 'avalanche' | 'bola_de_neve',
): ResultadoEstrategiaDivida {
  const ativas = dividas
    .filter((d) => d.saldoCentavos > 0)
    .map((d) => ({
      id: d.id,
      nome: d.nome,
      saldo: d.saldoCentavos / 100, // Keep double precision until end (PDF p. 2 rule!)
      taxa: bpParaFator(Math.max(0, d.taxaMensalBp)),
      minimo: Math.max(0, d.pagamentoMinimoCentavos) / 100,
      quitadaEm: null as number | null,
    }));

  const verba = Math.max(0, verbaMensalCentavos) / 100;
  const saldoInicialTotal = ativas.reduce((acc, d) => acc + d.saldo, 0);
  let totalJuros = 0;
  let totalPago = 0;
  let amortizacaoNegativa = false;
  const ordemQuitacao: Array<{ id: string; nome: string; mesQuitacao: number }> = [];
  const evolucao: Array<{ mes: number; saldoTotalCentavos: Centavos }> = [
    {
      mes: 0,
      saldoTotalCentavos: arredondarCentavos(saldoInicialTotal * 100),
    },
  ];

  const MAX_MESES = 360;
  const MAX_SALDO_SEGURO = 1e11; // R$ 100 bilhões guard against exponential overflow

  for (let mes = 1; mes <= MAX_MESES; mes++) {
    const pendentes = ativas.filter((d) => d.saldo > 0.0001);
    if (pendentes.length === 0) break;

    // 1. Accrue interest on opening balance
    const devido = new Map<string, number>();
    let jurosMes = 0;
    for (const d of pendentes) {
      const juros = d.saldo * d.taxa;
      jurosMes += juros;
      totalJuros += juros;
      devido.set(d.id, d.saldo + juros);
    }

    // 2. Pay mandatory minimums (capped at amount owed)
    let restanteVerba = verba;
    for (const d of pendentes) {
      const owed = devido.get(d.id) ?? 0;
      const pagMin = Math.min(d.minimo, owed, restanteVerba);
      devido.set(d.id, owed - pagMin);
      restanteVerba -= pagMin;
      totalPago += pagMin;
    }

    // 3. Apply remaining budget according to priority; carry surplus to next debt in same month
    if (restanteVerba > 0.00001) {
      const ordenadas = [...pendentes].sort((a, b) => {
        if (estrategia === 'avalanche') {
          if (Math.abs(b.taxa - a.taxa) > 1e-9) return b.taxa - a.taxa;
          return a.saldo - b.saldo;
        }
        if (Math.abs(a.saldo - b.saldo) > 1e-6) return a.saldo - b.saldo;
        return b.taxa - a.taxa;
      });

      for (const d of ordenadas) {
        if (restanteVerba <= 0.00001) break;
        const owed = devido.get(d.id) ?? 0;
        if (owed <= 0.00001) continue;
        const pagExtra = Math.min(restanteVerba, owed);
        devido.set(d.id, owed - pagExtra);
        restanteVerba -= pagExtra;
        totalPago += pagExtra;
      }
    }

    // 4. Update closing balances & detect payoffs
    let somaFinal = 0;
    for (const d of pendentes) {
      const novoSaldo = Math.max(0, devido.get(d.id) ?? 0);
      d.saldo = novoSaldo < 0.005 ? 0 : novoSaldo;
      somaFinal += d.saldo;
      if (d.saldo === 0 && d.quitadaEm === null) {
        d.quitadaEm = mes;
        ordemQuitacao.push({ id: d.id, nome: d.nome, mesQuitacao: mes });
      }
    }

    if (!Number.isFinite(somaFinal) || somaFinal > MAX_SALDO_SEGURO) {
      amortizacaoNegativa = true;
      break;
    }

    if (mes === 1 && jurosMes >= verba && verba > 0) {
      amortizacaoNegativa = true;
    }

    evolucao.push({ mes, saldoTotalCentavos: arredondarCentavos(somaFinal * 100) });

    if (somaFinal === 0) break;
  }

  const quitouTudo = ativas.every((d) => d.saldo === 0);
  if (!quitouTudo) {
    const saldoFinal = ativas.reduce((acc, d) => acc + d.saldo, 0);
    if (saldoFinal >= saldoInicialTotal) amortizacaoNegativa = true;
  }

  return {
    estrategia,
    ordemQuitacao,
    primeiraQuitacaoMes: ordemQuitacao[0]?.mesQuitacao ?? null,
    prazoTotalMeses: evolucao.length - 1,
    totalJurosCentavos: Number.isFinite(totalJuros) ? arredondarCentavos(Math.min(totalJuros, MAX_SALDO_SEGURO) * 100) : arredondarCentavos(MAX_SALDO_SEGURO * 100),
    totalPagoCentavos: Number.isFinite(totalPago) ? arredondarCentavos(Math.min(totalPago, MAX_SALDO_SEGURO) * 100) : arredondarCentavos(MAX_SALDO_SEGURO * 100),
    saldoMensalEvolucao: evolucao,
    quitouTudo,
    amortizacaoNegativa,
  };
}

export function simularAvalancheVsBolaDeNeve(
  dividas: ItemDividaSimulacao[],
  verbaMensalCentavos: Centavos,
): ComparacaoAvalancheBolaDeNeve {
  const validas = dividas.filter((d) => d.saldoCentavos > 0);
  const somaMinimosCentavos = validas.reduce((acc, d) => acc + Math.max(0, d.pagamentoMinimoCentavos), 0);
  const alertaGarantiaEssencial = validas
    .filter((d) => d.possuiGarantiaEssencial)
    .map((d) => d.nome);

  const avalanche = rodarSimulacaoDividas(validas, verbaMensalCentavos, 'avalanche');
  const bolaDeNeve = rodarSimulacaoDividas(validas, verbaMensalCentavos, 'bola_de_neve');

  const economiaJurosAvalancheCentavos =
    avalanche.quitouTudo && bolaDeNeve.quitouTudo
      ? bolaDeNeve.totalJurosCentavos - avalanche.totalJurosCentavos
      : 0;
  const mesesMaisRapidoPrimeiraQuitacaoBolaDeNeve =
    avalanche.primeiraQuitacaoMes !== null && bolaDeNeve.primeiraQuitacaoMes !== null
      ? Math.max(0, avalanche.primeiraQuitacaoMes - bolaDeNeve.primeiraQuitacaoMes)
      : 0;

  return {
    verbaMensalCentavos,
    somaMinimosCentavos,
    verbaInsuficienteParaMinimos: verbaMensalCentavos < somaMinimosCentavos,
    alertaGarantiaEssencial,
    avalanche,
    bolaDeNeve,
    economiaJurosAvalancheCentavos,
    mesesMaisRapidoPrimeiraQuitacaoBolaDeNeve,
  };
}

// ============================================================================
// 3. Price vs SAC Comparison (PDF p. 15)
// ============================================================================

export interface ComparacaoPriceSac {
  price: {
    primeiraPrestacaoCentavos: Centavos;
    ultimaPrestacaoCentavos: Centavos;
    totalJurosCentavos: Centavos;
    totalPagoCentavos: Centavos;
  };
  sac: {
    primeiraPrestacaoCentavos: Centavos;
    ultimaPrestacaoCentavos: Centavos;
    amortizacaoMensalCentavos: Centavos;
    totalJurosCentavos: Centavos;
    totalPagoCentavos: Centavos;
  };
  economiaJurosSacCentavos: Centavos;
  diferencaPrimeiraPrestacaoSacCentavos: Centavos;
}

export function simularPriceVsSac(
  saldoCentavos: Centavos,
  taxaMensalBp: BasisPoints,
  prazoMeses: number,
): ComparacaoPriceSac {
  const n = Math.max(1, Math.round(prazoMeses));
  const P = Math.max(0, saldoCentavos) / 100;
  const i = bpParaFator(Math.max(0, taxaMensalBp));

  const prestPrice = i > 0 ? (P * i) / (1 - Math.pow(1 + i, -n)) : P / n;
  const totalPagoPrice = prestPrice * n;
  const totalJurosPrice = totalPagoPrice - P;

  const amortSac = P / n;
  const primSac = amortSac + P * i;
  const ultSac = amortSac + amortSac * i;
  const totalJurosSac = P * i * ((n + 1) / 2);
  const totalPagoSac = P + totalJurosSac;

  return {
    price: {
      primeiraPrestacaoCentavos: arredondarCentavos(prestPrice * 100),
      ultimaPrestacaoCentavos: arredondarCentavos(prestPrice * 100),
      totalJurosCentavos: arredondarCentavos(totalJurosPrice * 100),
      totalPagoCentavos: arredondarCentavos(totalPagoPrice * 100),
    },
    sac: {
      primeiraPrestacaoCentavos: arredondarCentavos(primSac * 100),
      ultimaPrestacaoCentavos: arredondarCentavos(ultSac * 100),
      amortizacaoMensalCentavos: arredondarCentavos(amortSac * 100),
      totalJurosCentavos: arredondarCentavos(totalJurosSac * 100),
      totalPagoCentavos: arredondarCentavos(totalPagoSac * 100),
    },
    economiaJurosSacCentavos: arredondarCentavos((totalJurosPrice - totalJurosSac) * 100),
    diferencaPrimeiraPrestacaoSacCentavos: arredondarCentavos((primSac - prestPrice) * 100),
  };
}

// ============================================================================
// 4. Amortize vs Invest & Tax-Adjusted Break-Even (PDF pp. 21, 33)
// ============================================================================

export function obterAliquotaIRRegressiva(prazoDias: number): number {
  if (prazoDias <= 180) return 0.225;
  if (prazoDias <= 360) return 0.2;
  if (prazoDias <= 720) return 0.175;
  return 0.15;
}

export interface ResultadoAmortizarOuInvestir {
  taxaMensalDividaPct: number;
  taxaAnualEfetivaDividaPct: number;
  aliquotaIRPct: number;
  retornoBrutoEquilibrioAnualPct: number;
  retornoLiquidoAplicacaoAnualPct: number;
  vantagem: 'amortizar' | 'investir' | 'empate';
  diferencaPontosPercentuais: number;
  explicacao: string;
}

export function calcularAmortizarOuInvestir(
  taxaMensalDividaBp: BasisPoints,
  prazoDiasAplicacao: number,
  taxaBrutaAplicacaoAnualBp: BasisPoints,
  aplicacaoIsentaIR = false,
): ResultadoAmortizarOuInvestir {
  const iMes = bpParaFator(Math.max(0, taxaMensalDividaBp));
  const taxaAnualDivida = Math.pow(1 + iMes, 12) - 1;
  const ir = aplicacaoIsentaIR ? 0 : obterAliquotaIRRegressiva(Math.max(1, prazoDiasAplicacao));
  const retornoBrutoEquilibrio = ir < 1 ? taxaAnualDivida / (1 - ir) : taxaAnualDivida;

  const taxaBrutaApp = bpParaFator(Math.max(0, taxaBrutaAplicacaoAnualBp));
  const retornoLiquidoApp = taxaBrutaApp * (1 - ir);
  const diff = (taxaAnualDivida - retornoLiquidoApp) * 100;

  let vantagem: 'amortizar' | 'investir' | 'empate' = 'empate';
  if (diff > 0.25) vantagem = 'amortizar';
  else if (diff < -0.25) vantagem = 'investir';

  const taxaAnualDivPct = Math.round(taxaAnualDivida * 10000) / 100;
  const eqPct = Math.round(retornoBrutoEquilibrio * 10000) / 100;
  const liqPct = Math.round(retornoLiquidoApp * 10000) / 100;

  const explicacao =
    vantagem === 'amortizar'
      ? aplicacaoIsentaIR
        ? `Com o caixa e a reserva protegidos, abater uma dívida de ${taxaAnualDivPct.toLocaleString('pt-BR')}% a.a. exige uma aplicação isenta de IR rendendo ${eqPct.toLocaleString('pt-BR')}% ao ano só para empatar.`
        : `Com o caixa e a reserva protegidos, abater uma dívida de ${taxaAnualDivPct.toLocaleString('pt-BR')}% a.a. exige uma aplicação tributada rendendo ${eqPct.toLocaleString('pt-BR')}% brutos ao ano só para empatar.`
      : vantagem === 'investir'
        ? `A aplicação líquida (${liqPct.toLocaleString('pt-BR')}% a.a.) supera o custo efetivo da dívida (${taxaAnualDivPct.toLocaleString('pt-BR')}% a.a.). Verifique risco do emissor e liquidez.`
        : `O custo da dívida e o retorno líquido da aplicação estão muito próximos — priorize liquidez e segurança do caixa.`;

  return {
    taxaMensalDividaPct: Math.round(iMes * 10000) / 100,
    taxaAnualEfetivaDividaPct: taxaAnualDivPct,
    aliquotaIRPct: Math.round(ir * 1000) / 10,
    retornoBrutoEquilibrioAnualPct: eqPct,
    retornoLiquidoAplicacaoAnualPct: liqPct,
    vantagem,
    diferencaPontosPercentuais: Math.round(Math.abs(diff) * 100) / 100,
    explicacao,
  };
}

// ============================================================================
// 5. Taxable (CDB/Tesouro) vs Tax-Exempt (LCI/LCA) + Real Return (PDF p. 33)
// ============================================================================

export interface ComparacaoRendaFixaLiquida {
  prazoDias: number;
  aliquotaIRPct: number;
  cdbGanhoBrutoCentavos: Centavos;
  cdbIRCentavos: Centavos;
  cdbGanhoLiquidoCentavos: Centavos;
  cdbTaxaLiquidaPeriodoPct: number;
  lciGanhoLiquidoCentavos: Centavos;
  taxaTributavelEquivalenteLciPct: number;
  ganhoRealCdbPct: number;
  ganhoRealLciPct: number;
  melhorOpcao: 'cdb' | 'lci' | 'empate';
  diferencaLiquidaCentavos: Centavos;
}

export function compararRendaFixaTributadaVsIsenta(
  valorCentavos: Centavos,
  prazoDias: number,
  taxaBrutaCdbPeriodoBp: BasisPoints,
  taxaIsentaLciPeriodoBp: BasisPoints,
  inflacaoPeriodoBp = 450,
): ComparacaoRendaFixaLiquida {
  const ir = obterAliquotaIRRegressiva(Math.max(1, prazoDias));
  const principal = Math.max(0, valorCentavos) / 100;
  const rCdbBruto = bpParaFator(Math.max(0, taxaBrutaCdbPeriodoBp));
  const rLci = bpParaFator(Math.max(0, taxaIsentaLciPeriodoBp));
  const inf = bpParaFator(Math.max(0, inflacaoPeriodoBp));

  const ganhoBrutoCdb = principal * rCdbBruto;
  const irValor = ganhoBrutoCdb * ir;
  const ganhoLiqCdb = ganhoBrutoCdb - irValor;
  const rCdbLiq = rCdbBruto * (1 - ir);

  const ganhoLiqLci = principal * rLci;
  const equivTributavel = ir < 1 ? rLci / (1 - ir) : rLci;

  // Exact Fisher real return: (1 + r_liq) / (1 + inflacao) - 1 (PDF p. 33)
  const realCdb = (1 + rCdbLiq) / (1 + inf) - 1;
  const realLci = (1 + rLci) / (1 + inf) - 1;

  const diffCentavos = arredondarCentavos((ganhoLiqLci - ganhoLiqCdb) * 100);
  const limiarEmpateRf = Math.max(5, Math.min(50, Math.round(Math.max(0, valorCentavos) * 0.0005)));
  const melhorOpcao: 'cdb' | 'lci' | 'empate' =
    Math.abs(diffCentavos) <= limiarEmpateRf ? 'empate' : diffCentavos > 0 ? 'lci' : 'cdb';

  return {
    prazoDias,
    aliquotaIRPct: Math.round(ir * 1000) / 10,
    cdbGanhoBrutoCentavos: arredondarCentavos(ganhoBrutoCdb * 100),
    cdbIRCentavos: arredondarCentavos(irValor * 100),
    cdbGanhoLiquidoCentavos: arredondarCentavos(ganhoLiqCdb * 100),
    cdbTaxaLiquidaPeriodoPct: Math.round(rCdbLiq * 10000) / 100,
    lciGanhoLiquidoCentavos: arredondarCentavos(ganhoLiqLci * 100),
    taxaTributavelEquivalenteLciPct: Math.round(equivTributavel * 10000) / 100,
    ganhoRealCdbPct: Math.round(realCdb * 10000) / 100,
    ganhoRealLciPct: Math.round(realLci * 10000) / 100,
    melhorOpcao,
    diferencaLiquidaCentavos: Math.abs(diffCentavos),
  };
}

// ============================================================================
// 6. Cash Discount vs Installments — Exact Present Value & Break-Even (PDF p. 57)
// ============================================================================

export interface ResultadoAVistaVsParcelado {
  precoAVistaCentavos: Centavos;
  totalParceladoNominalCentavos: Centavos;
  descontoNominalCentavos: Centavos;
  valorPresenteParcelasCentavos: Centavos;
  economiaValorPresenteCentavos: Centavos;
  melhorEscolha: 'a_vista' | 'parcelado' | 'empate';
  /** Monthly net yield where installments and cash price have identical present value (null when impossible with any finite rate) */
  taxaEquilibrioMensalPct: number | null;
  primeiraParcelaNoAto: boolean;
}

function valorPresenteFluxos(
  parcelasReais: number[],
  taxaMensal: number,
  primeiraNoAto: boolean,
  encargosNoAtoReais: number,
): number {
  let soma = encargosNoAtoReais;
  for (let idx = 0; idx < parcelasReais.length; idx++) {
    const t = primeiraNoAto ? idx : idx + 1;
    const fator = t === 0 || taxaMensal <= 1e-10 ? 1 : Math.pow(1 + taxaMensal, -t);
    soma += parcelasReais[idx] * fator;
  }
  return soma;
}

export function calcularAVistaVsParcelado(
  precoAVistaCentavos: Centavos,
  valorParcelaCentavos: Centavos,
  quantidadeParcelas: number,
  taxaLiquidaMensalBp: BasisPoints,
  primeiraParcelaNoAto = false,
  opcoes?: {
    encargosNoAtoCentavos?: Centavos;
    parcelasExatasCentavos?: Centavos[];
  },
): ResultadoAVistaVsParcelado {
  const n = Math.max(1, Math.round(quantidadeParcelas));
  const precoAVistaSeguro = Math.max(0, precoAVistaCentavos);
  const aVista = precoAVistaSeguro / 100;
  const encargosNoAto = Math.max(0, opcoes?.encargosNoAtoCentavos ?? 0) / 100;
  const parcelasReais =
    opcoes?.parcelasExatasCentavos && opcoes.parcelasExatasCentavos.length > 0
      ? opcoes.parcelasExatasCentavos.map((p) => Math.max(0, p) / 100)
      : Array.from({ length: n }, () => Math.max(0, valorParcelaCentavos) / 100);
  const totalNominal = parcelasReais.reduce((acc, p) => acc + p, encargosNoAto);
  const i = bpParaFator(Math.max(0, taxaLiquidaMensalBp));

  const vp = valorPresenteFluxos(parcelasReais, i, primeiraParcelaNoAto, encargosNoAto);
  const diffCentavos = arredondarCentavos((vp - aVista) * 100);

  // Solve equilibrium monthly rate via bisection (monotonically decreasing VP(r))
  // Minimum possible VP as r -> +Infinity is payment due at t=0 (encargosNoAto + first installment if primeiraNoAto)
  const pisoAssintoticoVP = encargosNoAto + (primeiraParcelaNoAto ? (parcelasReais[0] ?? 0) : 0);
  let eqRatePct: number | null = 0;

  if (totalNominal > aVista && aVista > 0) {
    if (aVista <= pisoAssintoticoVP + 1e-9) {
      // Even infinite return on invested cash can't beat the upfront discount!
      eqRatePct = null;
    } else if (parcelasReais.length > (primeiraParcelaNoAto ? 1 : 0)) {
      let lo = 0;
      let hi = 2.0;
      while (
        valorPresenteFluxos(parcelasReais, hi, primeiraParcelaNoAto, encargosNoAto) > aVista &&
        hi < 100
      ) {
        hi *= 2;
      }
      if (valorPresenteFluxos(parcelasReais, hi, primeiraParcelaNoAto, encargosNoAto) > aVista) {
        eqRatePct = null;
      } else {
        for (let iter = 0; iter < 64; iter++) {
          const mid = (lo + hi) / 2;
          const vMid = valorPresenteFluxos(parcelasReais, mid, primeiraParcelaNoAto, encargosNoAto);
          if (vMid > aVista) lo = mid;
          else hi = mid;
        }
        eqRatePct = Math.round(((lo + hi) / 2) * 100000) / 1000;
      }
    }
  }

  const limiarEmpate = Math.max(10, Math.min(100, Math.round(totalNominal * 100 * 0.002)));
  const melhorEscolha: 'a_vista' | 'parcelado' | 'empate' =
    Math.abs(diffCentavos) <= limiarEmpate ? 'empate' : diffCentavos > 0 ? 'a_vista' : 'parcelado';

  return {
    precoAVistaCentavos: precoAVistaSeguro,
    totalParceladoNominalCentavos: arredondarCentavos(totalNominal * 100),
    descontoNominalCentavos: arredondarCentavos((totalNominal - aVista) * 100),
    valorPresenteParcelasCentavos: arredondarCentavos(vp * 100),
    economiaValorPresenteCentavos: Math.abs(diffCentavos),
    melhorEscolha,
    taxaEquilibrioMensalPct: eqRatePct,
    primeiraParcelaNoAto,
  };
}

// ============================================================================
// 7. Provable 12-Month Expense Cut Savings & Payback (PDF p. 08)
// ============================================================================

export interface ResultadoCorteComprovavel {
  reducaoMensalCentavos: Centavos;
  custoTrocaCentavos: Centavos;
  economia12MesesCentavos: Centavos;
  mesesPayback: number | null;
  valeAPenaEm12Meses: boolean;
}

export function calcularEconomiaCorte12Meses(
  gastoAtualMensalCentavos: Centavos,
  gastoNovoMensalCentavos: Centavos,
  custoTrocaCentavos = 0,
): ResultadoCorteComprovavel {
  const reducao = gastoAtualMensalCentavos - gastoNovoMensalCentavos;
  const custo = Math.max(0, custoTrocaCentavos);
  const eco12 = 12 * reducao - custo;
  const payback = reducao > 0 ? Math.round((custo / reducao) * 100) / 100 : null;
  return {
    reducaoMensalCentavos: reducao,
    custoTrocaCentavos: custo,
    economia12MesesCentavos: eco12,
    mesesPayback: payback,
    valeAPenaEm12Meses: eco12 > 0,
  };
}

// ============================================================================
// 8. Real Purchasing-Power Accumulation & Retirement Planner (PDF pp. 43–44)
// ============================================================================

export interface ResultadoAcumulacaoReal {
  horizonteAnos: number;
  taxaRealAnualPct: number;
  totalAportadoCentavos: Centavos;
  rendimentoRealCentavos: Centavos;
  saldoFinalRealCentavos: Centavos;
  /** Optional: monthly contribution required to reach a specific target in today's BRL */
  aporteNecessarioParaMetaCentavos: Centavos | null;
  /** Optional: capital needed at retirement to fund a monthly income gap for N withdrawal years */
  capitalAposentadoriaNecessarioCentavos: Centavos | null;
}

export function calcularAcumulacaoReal(params: {
  aporteMensalCentavos: Centavos;
  capitalInicialCentavos?: Centavos;
  horizonteAnos: number;
  taxaRealAnualBp: BasisPoints;
  metaAlvoCentavos?: Centavos | null;
  retiradaMensalDesejadaCentavos?: Centavos | null;
  anosRetirada?: number;
}): ResultadoAcumulacaoReal {
  const anos = Math.max(1, Math.min(60, Math.round(params.horizonteAnos)));
  const n = anos * 12;
  const rAnual = bpParaFator(Math.max(0, params.taxaRealAnualBp));
  const iMes = rAnual > 0 ? Math.pow(1 + rAnual, 1 / 12) - 1 : 0;

  const aporte = Math.max(0, params.aporteMensalCentavos) / 100;
  const inicial = Math.max(0, params.capitalInicialCentavos ?? 0) / 100;

  const fatorAcum = iMes > 0 ? (Math.pow(1 + iMes, n) - 1) / iMes : n;
  const saldoInicialFuturo = inicial * Math.pow(1 + iMes, n);
  const saldoAportes = aporte * fatorAcum;
  const saldoFinal = saldoInicialFuturo + saldoAportes;
  const totalAportado = inicial + aporte * n;

  let aporteNecessario: Centavos | null = null;
  if (params.metaAlvoCentavos && params.metaAlvoCentavos > 0) {
    const meta = params.metaAlvoCentavos / 100;
    const falta = Math.max(0, meta - saldoInicialFuturo);
    aporteNecessario = arredondarCentavos((falta / fatorAcum) * 100);
  }

  let capitalAposentadoria: Centavos | null = null;
  if (params.retiradaMensalDesejadaCentavos && params.retiradaMensalDesejadaCentavos > 0) {
    const nRet = Math.max(1, Math.round(params.anosRetirada ?? 30)) * 12;
    const retirada = params.retiradaMensalDesejadaCentavos / 100;
    const cap =
      iMes > 0 ? (retirada * (1 - Math.pow(1 + iMes, -nRet))) / iMes : retirada * nRet;
    capitalAposentadoria = arredondarCentavos(cap * 100);
  }

  return {
    horizonteAnos: anos,
    taxaRealAnualPct: Math.round(rAnual * 10000) / 100,
    totalAportadoCentavos: arredondarCentavos(totalAportado * 100),
    rendimentoRealCentavos: arredondarCentavos(Math.max(0, saldoFinal - totalAportado) * 100),
    saldoFinalRealCentavos: arredondarCentavos(saldoFinal * 100),
    aporteNecessarioParaMetaCentavos: aporteNecessario,
    capitalAposentadoriaNecessarioCentavos: capitalAposentadoria,
  };
}

/**
 * Helper to unify the user's consignado (if present) and any extra debts in `dividasInventario`
 * into a single deduplicated list for Avalanche vs Snowball simulations (PDF p. 12 & Ficha p. 53).
 */
export function montarInventarioUnificadoDividas(estado: EstadoApp): DividaInventario[] {
  const lista: DividaInventario[] = [];
  const dividasManuais = Array.isArray(estado.dividasInventario) ? estado.dividasInventario : [];

  if (
    estado.consignado &&
    estado.consignado.parcelaCentavos > 0 &&
    estado.consignado.saldoQuitacaoCentavos !== 0
  ) {
    const taxaBp = Math.max(0, estado.consignado.jurosMensaisBp ?? 180);
    const iMes = bpParaFator(taxaBp);
    let saldoEstimado: Centavos;
    if (estado.consignado.saldoQuitacaoCentavos !== null && estado.consignado.saldoQuitacaoCentavos > 0) {
      saldoEstimado = estado.consignado.saldoQuitacaoCentavos;
    } else if (estado.consignado.prazoRestanteMeses && estado.consignado.prazoRestanteMeses > 0) {
      // Present value estimate instead of nominal sum (avoids compounding interest on future interest!)
      const n = estado.consignado.prazoRestanteMeses;
      const pvReais =
        iMes > 0
          ? ((estado.consignado.parcelaCentavos / 100) * (1 - Math.pow(1 + iMes, -n))) / iMes
          : (estado.consignado.parcelaCentavos / 100) * n;
      saldoEstimado = arredondarCentavos(pvReais * 100);
    } else {
      saldoEstimado =
        estado.consignado.valorFinanciadoCentavos ?? estado.consignado.parcelaCentavos * 12;
    }

    const ehDescontoFolha = estado.folha?.consignadoJaRetido !== false;
    lista.push({
      id: 'consignado-contrato-principal',
      credor: `${estado.consignado.credor} (${ehDescontoFolha ? 'Consignado' : 'Empréstimo'})`,
      modalidade: ehDescontoFolha ? 'consignado' : 'emprestimo_pessoal',
      saldoQuitacaoCentavos: Math.max(1, saldoEstimado),
      taxaMensalBp: taxaBp,
      cetAnualBp: estado.consignado.cetAnualBp,
      pagamentoMinimoCentavos: estado.consignado.parcelaCentavos,
      mesesRestantes: estado.consignado.prazoRestanteMeses,
      diaVencimento: null,
      possuiGarantiaEssencial: false,
      emAtraso: false,
      proximaAcao:
        estado.consignado.saldoQuitacaoCentavos === null
          ? 'Solicitar DDC gratuito ao credor'
          : 'Comparar portabilidade sem troco',
      ativa: true,
    });
  }

  // Auto-surface confirmed revolving credit card invoices if not already entered manually
  const temRotativoManual = dividasManuais.some(
    (d) => d.ativa && d.saldoQuitacaoCentavos > 0 && d.modalidade === 'cartao_rotativo',
  );
  if (!temRotativoManual) {
    for (const card of estado.cartoes ?? []) {
      for (const fat of card.faturas ?? []) {
        if (!fat.rotativoAtivo) continue;
        const pago = (card.pagamentos ?? [])
          .filter((p) => p.mesVencimento === fat.mesVencimento && !p.cancelado)
          .reduce((acc, p) => acc + p.valorCentavos, 0);
        const totalBase =
          fat.totalAtualizadoCredorCentavos ??
          fat.totalFechadoCentavos ??
          fat.totalReferenciaCentavos ??
          0;
        const aberto = Math.max(0, totalBase - pago);
        if (aberto <= 0) continue;
        lista.push({
          id: `rotativo-${card.id}-${fat.mesVencimento}`,
          credor: `${card.nome} (Rotativo ${fat.mesVencimento})`,
          modalidade: 'cartao_rotativo',
          saldoQuitacaoCentavos: aberto,
          taxaMensalBp: 1200, // 12% a.m. conservative reference when card rate is unknown
          cetAnualBp: null,
          pagamentoMinimoCentavos: Math.max(arredondarCentavos(aberto * 0.15), Math.min(aberto, 5000)),
          mesesRestantes: null,
          diaVencimento: card.diaVencimento,
          possuiGarantiaEssencial: false,
          emAtraso: true,
          proximaAcao: 'Quitar ou migrar do rotativo para parcela fixa com CET menor',
          ativa: true,
        });
      }
    }
  }

  for (const d of dividasManuais) {
    if (d.ativa && d.saldoQuitacaoCentavos > 0) {
      lista.push(d);
    }
  }

  return lista;
}
