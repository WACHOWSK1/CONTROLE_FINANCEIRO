import type {
  CartaoCredito,
  CategoriaOrcamento,
  Centavos,
  Competencia,
  Conta,
  DataCivil,
  DividaInventario,
  EmprestimoConsignado,
  EstadoApp,
  EstadoCobertura,
  EstabilidadeRenda,
  FocoFinanceiroPrincipal,
  HabitoDesafioFinanceiro,
  MovimentoCaixa,
  ParcelamentoObservado,
  PerfilFinanceiroUsuario,
  PosicaoReserva,
  ProvisaoAnual,
  RecorrenciaCartao,
} from './types';
import { criarPerfilFinanceiroPadrao } from './actions';
import { criarEstadoVazio } from './demoData';
import {
  adicionarMeses,
  compararDatas,
  extrairCompetencia,
  formatarCompetenciaBR,
  hojeSaoPaulo,
  resolverDiaNoMes,
} from './date';

// ============================================================================
// Draft Types for Complete Zero-JSON Guided Interview
// Every optional / technical field explicitly supports "Não sei agora" (null)
// ============================================================================

export type SituacaoSaldoConta = 'positivo' | 'zerado' | 'negativo';
export type ModoEncargosEntrevista = 'nao_sei' | 'zero' | 'valor';
export type TipoRendaPrincipal = 'fixa' | 'variavel' | 'nenhuma';
export type ModoValorFaturaCartao = 'atual' | 'media' | 'nao_sei';
export type MesPrimeiraFaturaEntrevista = 'mes_atual' | 'proximo_mes';
export type TipoEmprestimoEntrevista = 'nenhum' | 'consignado' | 'boleto_debito';
export type LiquidezReservaEntrevista = 'imediata' | 'alguns_dias' | 'nao_sei';

export interface ContaRascunho {
  id: string;
  nome: string;
  situacaoSaldo: SituacaoSaldoConta;
  valorSaldoAbsolutoCentavos: Centavos;
  encargosModo: ModoEncargosEntrevista;
  encargosValorCentavos: Centavos | null;
}

export interface CategoriaRascunho {
  id: string;
  nome: string;
  ativa: boolean;
  valorMensalCentavos: Centavos;
  diaVencimento: number | null;
  essencial: boolean;
  /** Default false for single monthly payment (e.g., Alimentação paga de uma vez no mês) */
  flexivelSemanal: boolean;
  icone: string;
}

export interface AssinaturaRascunho {
  id: string;
  nome: string;
  valorCentavos: Centavos;
}

export interface ParcelamentoRascunho {
  id: string;
  estabelecimento: string;
  valorParcelaCentavos: Centavos;
  parcelasRestantes: number | null; // null = "Não sei quantas faltam"
}

export interface CartaoRascunho {
  id: string;
  nome: string;
  modoValor: ModoValorFaturaCartao;
  mesVencimentoFaturaAtual: MesPrimeiraFaturaEntrevista;
  faturaAtualCentavos: Centavos | null;
  mediaMensalCentavos: Centavos | null;
  diaVencimento: number | null;
  diaFechamento: number | null;
  limiteTotalCentavos: Centavos | null;
  /** Whether listed subscriptions are already inside faturaAtualCentavos */
  coberturaAssinaturas: EstadoCobertura;
  /** Whether listed ongoing installments are already inside faturaAtualCentavos */
  coberturaParcelamentos: EstadoCobertura;
  assinaturas: AssinaturaRascunho[];
  parcelamentos: ParcelamentoRascunho[];
}

export interface ProvisaoRascunho {
  id: string;
  nome: string;
  custoEsperadoCentavos: Centavos;
  reservadoCentavos: Centavos;
  dataVencimento: DataCivil | null;
}

export interface RascunhoEntrevistaCompleta {
  // 1. Bank Accounts
  contas: ContaRascunho[];

  // 2. Income
  tipoRenda: TipoRendaPrincipal;
  salarioLiquidoCentavos: Centavos;
  diaCreditoSalario: number | null;
  temAjudaMensal: boolean;
  valorAjudaMensalCentavos: Centavos;
  diaAjudaMensal: number | null;
  temEntradaExtraPrevista: boolean;
  descricaoEntradaExtra: string;
  valorEntradaExtraCentavos: Centavos;
  dataEntradaExtra: DataCivil | null;

  // 3. Monthly Expenses Outside Cards
  gastosMesAtualJaPagos: boolean;
  modoGastosRapido: boolean;
  totalGastosRapidoCentavos: Centavos;
  categorias: CategoriaRascunho[];

  // 4. Credit Cards
  usaCartaoCredito: boolean;
  cartoes: CartaoRascunho[];

  // 5. Loans / Debts
  tipoEmprestimo: TipoEmprestimoEntrevista;
  emprestimoCredor: string;
  emprestimoParcelaCentavos: Centavos;
  consignadoJaDescontadoDoSalario: boolean;
  emprestimoParcelasRestantes: number | null;
  emprestimoSabeDetalhesTecnicos: boolean;
  emprestimoSaldoQuitacaoCentavos: Centavos | null;
  emprestimoJurosMensaisBp: number | null;
  emprestimoCetAnualBp: number | null;

  // 6. Reserve & Annual Provisions
  temReservaSeparada: boolean;
  valorReservaSeparadaCentavos: Centavos;
  liquidezReserva: LiquidezReservaEntrevista;
  prazoResgateDiasReserva: number | null;
  metaInicialReservaCentavos: Centavos | null;
  provisoes: ProvisaoRascunho[];

  // 7. Reality, Habits, Protection & Goals (PDF Guide integration)
  perfil: {
    focoPrincipal: FocoFinanceiroPrincipal;
    focosSelecionados?: FocoFinanceiroPrincipal[];
    estabilidadeRenda: EstabilidadeRenda;
    rendaMesFracoCentavos: Centavos | null;
    possuiDependentes: boolean;
    possuiSegundaRendaCasa: boolean;
    valorSegundaRendaCentavos: Centavos | null;
    habitoDesafio: HabitoDesafioFinanceiro;
    habitosSelecionados?: HabitoDesafioFinanceiro[];
    temGarantiaEmRisco: boolean;
    usaChequeEspecialOuRotativo: boolean;
    parcelasNaoCabemNaRenda: boolean;
    pisoCaixaDesejadoCentavos: Centavos;
    valorGatilhoImpulsoCentavos: Centavos | null;
    possuiInvestimentos: boolean;
    patrimonioInvestidoCentavos: Centavos | null;
  };
  /** Optional extra debts for Avalanche vs Snowball prioritization */
  outrasDividas: DividaInventario[];

  // 8. Dashboard Style
  modoAssistente: boolean;
  criarMetasSuavesEconomia: boolean;
}

export function criarRascunhoEntrevistaCompleta(): RascunhoEntrevistaCompleta {
  return {
    contas: [
      {
        id: 'principal',
        nome: 'Conta principal',
        situacaoSaldo: 'positivo',
        valorSaldoAbsolutoCentavos: 0,
        encargosModo: 'nao_sei',
        encargosValorCentavos: null,
      },
    ],
    tipoRenda: 'fixa',
    salarioLiquidoCentavos: 0,
    diaCreditoSalario: null,
    temAjudaMensal: false,
    valorAjudaMensalCentavos: 0,
    diaAjudaMensal: null,
    temEntradaExtraPrevista: false,
    descricaoEntradaExtra: '13º salário ou entrada extra',
    valorEntradaExtraCentavos: 0,
    dataEntradaExtra: null,
    gastosMesAtualJaPagos: false,
    modoGastosRapido: false,
    totalGastosRapidoCentavos: 0,
    categorias: [
      {
        id: 'moradia',
        nome: 'Moradia (Aluguel / Condomínio)',
        ativa: true,
        valorMensalCentavos: 0,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Home',
      },
      {
        id: 'contas',
        nome: 'Contas da casa (Luz, Água, Internet)',
        ativa: true,
        valorMensalCentavos: 0,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Zap',
      },
      {
        id: 'alimentacao',
        nome: 'Alimentação / Mercado',
        ativa: true,
        valorMensalCentavos: 0,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'ShoppingCart',
      },
      {
        id: 'transporte',
        nome: 'Transporte / Combustível',
        ativa: true,
        valorMensalCentavos: 0,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Car',
      },
      {
        id: 'saude',
        nome: 'Saúde / Farmácia',
        ativa: false,
        valorMensalCentavos: 0,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Heart',
      },
      {
        id: 'outros',
        nome: 'Outros gastos do mês',
        ativa: true,
        valorMensalCentavos: 0,
        diaVencimento: null,
        essencial: false,
        flexivelSemanal: true,
        icone: 'Package',
      },
    ],
    usaCartaoCredito: false,
    cartoes: [],
    tipoEmprestimo: 'nenhum',
    emprestimoCredor: '',
    emprestimoParcelaCentavos: 0,
    consignadoJaDescontadoDoSalario: true,
    emprestimoParcelasRestantes: null,
    emprestimoSabeDetalhesTecnicos: false,
    emprestimoSaldoQuitacaoCentavos: null,
    emprestimoJurosMensaisBp: null,
    emprestimoCetAnualBp: null,
    temReservaSeparada: false,
    valorReservaSeparadaCentavos: 0,
    liquidezReserva: 'imediata',
    prazoResgateDiasReserva: 0,
    metaInicialReservaCentavos: null,
    provisoes: [],
    perfil: {
      focoPrincipal: 'fechar_mes',
      estabilidadeRenda: 'estavel',
      rendaMesFracoCentavos: null,
      possuiDependentes: false,
      possuiSegundaRendaCasa: false,
      valorSegundaRendaCentavos: null,
      habitoDesafio: 'sem_destino',
      temGarantiaEmRisco: false,
      usaChequeEspecialOuRotativo: false,
      parcelasNaoCabemNaRenda: false,
      pisoCaixaDesejadoCentavos: 30000,
      valorGatilhoImpulsoCentavos: 15000,
      possuiInvestimentos: false,
      patrimonioInvestidoCentavos: null,
    },
    outrasDividas: [],
    modoAssistente: true,
    criarMetasSuavesEconomia: false,
  };
}

export function criarCartaoRascunho(indice: number): CartaoRascunho {
  return {
    id: `card-${indice}-${Date.now().toString(36)}`,
    nome: indice === 1 ? 'Cartão Principal' : `Cartão ${indice}`,
    modoValor: 'atual',
    mesVencimentoFaturaAtual: 'mes_atual',
    faturaAtualCentavos: null,
    mediaMensalCentavos: null,
    diaVencimento: null,
    diaFechamento: null,
    limiteTotalCentavos: null,
    coberturaAssinaturas: 'a_conferir',
    coberturaParcelamentos: 'incluida',
    assinaturas: [],
    parcelamentos: [],
  };
}

export interface ResumoEntrevistaCompleta {
  saldoOperacionalTotalCentavos: Centavos;
  reservaSeparadaCentavos: Centavos;
  rendaMensalTotalCentavos: Centavos;
  gastosForaCartoesMensaisCentavos: Centavos;
  gastosEssenciaisMensaisCentavos: Centavos;
  quantidadeCartoes: number;
  temEmprestimo: boolean;
  itensInformarDepois: string[];
}

export function resumirRascunhoEntrevista(
  rascunho: RascunhoEntrevistaCompleta,
): ResumoEntrevistaCompleta {
  const saldoOperacionalTotalCentavos = rascunho.contas.reduce((acc, c) => {
    if (c.situacaoSaldo === 'zerado') return acc;
    const abs = Math.abs(c.valorSaldoAbsolutoCentavos);
    return acc + (c.situacaoSaldo === 'negativo' ? -abs : abs);
  }, 0);

  const reservaSeparadaCentavos = rascunho.temReservaSeparada
    ? Math.max(0, rascunho.valorReservaSeparadaCentavos)
    : 0;

  const salario =
    rascunho.tipoRenda === 'nenhuma' ? 0 : Math.max(0, rascunho.salarioLiquidoCentavos);
  const ajuda = rascunho.temAjudaMensal ? Math.max(0, rascunho.valorAjudaMensalCentavos) : 0;
  const rendaMensalTotalCentavos = salario + ajuda;

  let gastosForaCartoesMensaisCentavos = 0;
  let gastosEssenciaisMensaisCentavos = 0;

  if (rascunho.modoGastosRapido) {
    gastosForaCartoesMensaisCentavos = Math.max(0, rascunho.totalGastosRapidoCentavos);
    gastosEssenciaisMensaisCentavos = Math.round(gastosForaCartoesMensaisCentavos * 0.8);
  } else {
    for (const cat of rascunho.categorias) {
      if (!cat.ativa) continue;
      const v = Math.max(0, cat.valorMensalCentavos);
      gastosForaCartoesMensaisCentavos += v;
      if (cat.essencial) gastosEssenciaisMensaisCentavos += v;
    }
  }

  // If a loan is paid out of checking account (NOT already deducted from payroll), include it in monthly outgoings
  if (
    rascunho.tipoEmprestimo === 'boleto_debito' ||
    (rascunho.tipoEmprestimo === 'consignado' && !rascunho.consignadoJaDescontadoDoSalario)
  ) {
    const parc = Math.max(0, rascunho.emprestimoParcelaCentavos);
    gastosForaCartoesMensaisCentavos += parc;
    gastosEssenciaisMensaisCentavos += parc;
  }

  const itensInformarDepois: string[] = [];

  for (const c of rascunho.contas) {
    if (
      c.situacaoSaldo === 'negativo' &&
      (c.encargosModo === 'nao_sei' ||
        (c.encargosModo === 'valor' && c.encargosValorCentavos === null))
    ) {
      itensInformarDepois.push(`Juros/IOF do cheque especial (${c.nome})`);
    }
  }
  if (rascunho.tipoRenda !== 'nenhuma' && salario > 0 && rascunho.diaCreditoSalario === null) {
    itensInformarDepois.push('Dia habitual em que sua renda cai na conta');
  }
  if (rascunho.usaCartaoCredito) {
    for (const card of rascunho.cartoes) {
      const nome = card.nome.trim() || 'Cartão';
      if (card.diaVencimento === null) {
        itensInformarDepois.push(`Dia de vencimento do ${nome}`);
      }
      if (card.diaFechamento === null) {
        itensInformarDepois.push(`Dia de fechamento do ${nome} (opcional)`);
      }
      if (
        card.modoValor === 'nao_sei' ||
        (card.modoValor === 'atual' && card.faturaAtualCentavos === null) ||
        (card.modoValor === 'media' && card.mediaMensalCentavos === null)
      ) {
        itensInformarDepois.push(`Valor da fatura atual do ${nome}`);
      }
      if (card.parcelamentos.some((p) => p.parcelasRestantes === null)) {
        itensInformarDepois.push(`Quantas parcelas faltam em compras do ${nome}`);
      }
      if (
        card.modoValor === 'atual' &&
        card.faturaAtualCentavos !== null &&
        card.assinaturas.length > 0 &&
        card.coberturaAssinaturas === 'a_conferir'
      ) {
        itensInformarDepois.push(`Se as assinaturas do ${nome} já estão na fatura atual`);
      }
      if (
        card.modoValor === 'atual' &&
        card.faturaAtualCentavos !== null &&
        card.parcelamentos.some((p) => p.parcelasRestantes !== null && p.parcelasRestantes > 0) &&
        card.coberturaParcelamentos === 'a_conferir'
      ) {
        itensInformarDepois.push(`Se as parcelas do ${nome} já estão na fatura atual`);
      }
    }
  }
  if (rascunho.tipoEmprestimo !== 'nenhum' && rascunho.emprestimoParcelaCentavos > 0) {
    if (rascunho.emprestimoParcelasRestantes === null) {
      itensInformarDepois.push('Quantas parcelas faltam no empréstimo');
    }
    if (!rascunho.emprestimoSabeDetalhesTecnicos || rascunho.emprestimoSaldoQuitacaoCentavos === null) {
      itensInformarDepois.push('Taxas de juros, CET ou saldo de quitação (DDC) do empréstimo');
    }
  }
  if (
    rascunho.temReservaSeparada &&
    rascunho.valorReservaSeparadaCentavos > 0 &&
    rascunho.liquidezReserva === 'nao_sei'
  ) {
    itensInformarDepois.push('Prazo de resgate da reserva de emergência');
  }
  for (const prov of rascunho.provisoes) {
    if (!prov.dataVencimento) {
      itensInformarDepois.push(`Data de vencimento de "${prov.nome}"`);
    }
  }

  return {
    saldoOperacionalTotalCentavos,
    reservaSeparadaCentavos,
    rendaMensalTotalCentavos,
    gastosForaCartoesMensaisCentavos,
    gastosEssenciaisMensaisCentavos,
    quantidadeCartoes: rascunho.usaCartaoCredito ? rascunho.cartoes.length : 0,
    temEmprestimo: rascunho.tipoEmprestimo !== 'nenhum' && rascunho.emprestimoParcelaCentavos > 0,
    itensInformarDepois,
  };
}

/**
 * Pure deterministic builder: turns the flexible interview answers into a complete,
 * valid `EstadoApp` ready for immediate dashboard rendering without inventing unknown data.
 */
export function construirEstadoDaEntrevistaCompleta(
  rascunho: RascunhoEntrevistaCompleta,
  opcoes?: {
    dataHoje?: DataCivil;
    preferenciasAtuais?: EstadoApp['preferencias'];
  },
): EstadoApp {
  const hoje = opcoes?.dataHoje ?? hojeSaoPaulo();
  const compAtual: Competencia = extrairCompetencia(hoje);
  const compProximo: Competencia = adicionarMeses(compAtual, 1);
  const agora = new Date().toISOString();
  const base = criarEstadoVazio(false);

  // 1. Operational accounts + separate Reserve account
  const contasOp: Conta[] = (rascunho.contas.length > 0 ? rascunho.contas : criarRascunhoEntrevistaCompleta().contas).map(
    (c, idx) => {
      const saldoReal =
        c.situacaoSaldo === 'zerado'
          ? 0
          : c.situacaoSaldo === 'negativo'
            ? -Math.abs(c.valorSaldoAbsolutoCentavos)
            : Math.abs(c.valorSaldoAbsolutoCentavos);

      let encargos: Centavos | null = 0;
      if (saldoReal < 0) {
        if (c.encargosModo === 'zero') encargos = 0;
        else if (c.encargosModo === 'valor' && c.encargosValorCentavos !== null) {
          encargos = Math.max(0, c.encargosValorCentavos);
        } else {
          encargos = null; // Explicitly unknown -> honest pending reminder
        }
      }

      return {
        id: idx === 0 ? 'principal' : c.id || `conta-${idx + 1}`,
        nome: c.nome.trim() || (idx === 0 ? 'Conta principal' : `Conta ${idx + 1}`),
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: saldoReal,
        dataBaseSaldo: hoje,
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: encargos,
        encargosPendentesData: null,
      };
    },
  );

  const valorReserva = rascunho.temReservaSeparada
    ? Math.max(0, rascunho.valorReservaSeparadaCentavos)
    : 0;

  const contaReserva: Conta = {
    id: 'reserva',
    nome: 'Reserva separada',
    tipo: 'reserva',
    saldoInicialSemLimiteCentavos: valorReserva,
    dataBaseSaldo: hoje,
    incluirNoCaixaOperacional: false,
    encargosPendentesCentavos: 0,
    encargosPendentesData: null,
  };

  const contas: Conta[] = [...contasOp, contaReserva];
  const contaPrincipalId = contasOp[0].id;

  // 2. Payroll / Income & Optional Monthly Help & Extraordinary Inflow
  const salarioLimpo =
    rascunho.tipoRenda === 'nenhuma' ? 0 : Math.max(0, rascunho.salarioLiquidoCentavos);
  const temConsignadoRetido =
    rascunho.tipoEmprestimo === 'consignado' &&
    rascunho.emprestimoParcelaCentavos > 0 &&
    rascunho.consignadoJaDescontadoDoSalario;

  const proximaComp = adicionarMeses(compAtual, 1);
  const adiarParaProximoMes = rascunho.gastosMesAtualJaPagos && salarioLimpo > 0;
  const primeiroMesFinanciado = adiarParaProximoMes ? proximaComp : compAtual;
  let dataPrimeiroCreditoPrevisto: DataCivil | null = null;
  if (adiarParaProximoMes && rascunho.diaCreditoSalario !== null) {
    const candidatoMesAtual = resolverDiaNoMes(compAtual, rascunho.diaCreditoSalario);
    dataPrimeiroCreditoPrevisto =
      compararDatas(candidatoMesAtual, hoje) > 0
        ? candidatoMesAtual
        : resolverDiaNoMes(proximaComp, rascunho.diaCreditoSalario);
  }

  const folha =
    salarioLimpo > 0
      ? {
          competenciaReferencia: compAtual,
          liquidoCreditadoCentavos: salarioLimpo,
          liquidoAntesConsignadoCentavos: temConsignadoRetido
            ? salarioLimpo + Math.max(0, rascunho.emprestimoParcelaCentavos)
            : salarioLimpo,
          consignadoJaRetido: temConsignadoRetido,
          primeiroMesFinanciado,
          dataPrimeiroCreditoPrevisto,
          diaHabitualCredito: rascunho.diaCreditoSalario,
        }
      : null;

  const ajudaMensal =
    rascunho.temAjudaMensal && rascunho.valorAjudaMensalCentavos > 0
      ? {
          valorCentavos: Math.max(0, rascunho.valorAjudaMensalCentavos),
          aPartirDe: primeiroMesFinanciado,
          diaCredito: rascunho.diaAjudaMensal,
          ativa: true,
        }
      : null;

  const movimentos: MovimentoCaixa[] = [];
  if (
    folha &&
    adiarParaProximoMes &&
    dataPrimeiroCreditoPrevisto &&
    salarioLimpo > 0
  ) {
    movimentos.push({
      id: `mov-salario-ciclo:${primeiroMesFinanciado}`,
      chaveOcorrencia: `salario:${primeiroMesFinanciado}`,
      tipo: 'entrada',
      descricao: `Salário líquido (${formatarCompetenciaBR(primeiroMesFinanciado, true)})`,
      contaId: contaPrincipalId,
      categoriaId: null,
      meioPagamento: 'folha',
      estado: 'previsto',
      origem: 'informado',
      valorPrevistoCentavos: salarioLimpo,
      valorRealizadoCentavos: null,
      desvioCentavos: 0,
      dataOcorrencia: dataPrimeiroCreditoPrevisto,
      dataVencimento: dataPrimeiroCreditoPrevisto,
      dataPagamento: null,
      mesFinanciado: primeiroMesFinanciado,
      essencial: true,
      criadoEm: agora,
    });
  }
  if (rascunho.temEntradaExtraPrevista && rascunho.valorEntradaExtraCentavos > 0) {
    movimentos.push({
      id: `mov-extra-inicial-${Date.now().toString(36)}`,
      tipo: 'entrada',
      descricao: rascunho.descricaoEntradaExtra.trim() || 'Entrada extra prevista',
      contaId: contaPrincipalId,
      categoriaId: null,
      meioPagamento: 'pix',
      estado: 'previsto',
      origem: rascunho.dataEntradaExtra ? 'informado' : 'estimativa',
      valorPrevistoCentavos: Math.max(0, rascunho.valorEntradaExtraCentavos),
      valorRealizadoCentavos: null,
      desvioCentavos: 0,
      dataOcorrencia: rascunho.dataEntradaExtra,
      dataVencimento: rascunho.dataEntradaExtra,
      dataPagamento: null,
      mesFinanciado: rascunho.dataEntradaExtra
        ? extrairCompetencia(rascunho.dataEntradaExtra)
        : compAtual,
      extraordinaria: true,
      criadoEm: agora,
    });
  }

  // 3. Monthly Expense Categories (Outside Cards)
  const fatorCorte = rascunho.criarMetasSuavesEconomia ? 0.9 : 1;
  const categorias: CategoriaOrcamento[] = [];

  if (rascunho.modoGastosRapido) {
    const total = Math.max(0, rascunho.totalGastosRapidoCentavos);
    const contasCasa = Math.round(total * 0.35);
    const alim = Math.round(total * 0.35);
    const transp = Math.round(total * 0.15);
    const outros = Math.max(0, total - contasCasa - alim - transp);
    categorias.push(
      {
        id: 'contas',
        nome: 'Moradia e contas da casa',
        baseMensalCentavos: contasCasa,
        metaTesteCentavos: contasCasa,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Home',
        ativa: true,
      },
      {
        id: 'alimentacao',
        nome: 'Alimentação / Mercado',
        baseMensalCentavos: alim,
        metaTesteCentavos: Math.round(alim * fatorCorte),
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'ShoppingCart',
        ativa: true,
      },
      {
        id: 'transporte',
        nome: 'Transporte',
        baseMensalCentavos: transp,
        metaTesteCentavos: Math.round(transp * fatorCorte),
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Car',
        ativa: true,
      },
      {
        id: 'outros',
        nome: 'Outros gastos do mês',
        baseMensalCentavos: outros,
        metaTesteCentavos: Math.round(outros * fatorCorte),
        diaVencimento: null,
        essencial: false,
        flexivelSemanal: true,
        icone: 'Package',
        ativa: true,
      },
    );
  } else {
    for (const cat of rascunho.categorias) {
      if (!cat.ativa) continue;
      const baseC = Math.max(0, cat.valorMensalCentavos);
      categorias.push({
        id: cat.id,
        nome: cat.nome.trim() || 'Despesa mensal',
        baseMensalCentavos: baseC,
        metaTesteCentavos: cat.essencial ? baseC : Math.round(baseC * fatorCorte),
        diaVencimento: cat.diaVencimento,
        essencial: cat.essencial,
        flexivelSemanal: cat.flexivelSemanal,
        icone: cat.icone || 'Tag',
        ativa: true,
      });
    }
  }

  // If user has a loan paid via boleto/debit (or consignado NOT yet deducted from salary), add as essential category
  const emprestimoSaiDaConta =
    (rascunho.tipoEmprestimo === 'boleto_debito' ||
      (rascunho.tipoEmprestimo === 'consignado' && !rascunho.consignadoJaDescontadoDoSalario)) &&
    rascunho.emprestimoParcelaCentavos > 0;

  if (emprestimoSaiDaConta) {
    const credor = rascunho.emprestimoCredor.trim() || 'Empréstimo';
    categorias.push({
      id: 'parcela-emprestimo',
      nome: `Parcela empréstimo (${credor})`,
      baseMensalCentavos: Math.max(0, rascunho.emprestimoParcelaCentavos),
      metaTesteCentavos: Math.max(0, rascunho.emprestimoParcelaCentavos),
      diaVencimento: null,
      essencial: true,
      flexivelSemanal: false,
      icone: 'Landmark',
      ativa: true,
    });
  }

  // 4. Credit Cards (Flexible: supports exact invoice, monthly average, or unknown "Informar depois")
  const cartoes: CartaoCredito[] = rascunho.usaCartaoCredito
    ? rascunho.cartoes.map((card, idx) => {
        const recorrenciasMensais: RecorrenciaCartao[] = card.assinaturas
          .filter((a) => a.nome.trim() && a.valorCentavos > 0)
          .map((a, rIdx) => ({
            id: a.id || `rec-${idx + 1}-${rIdx + 1}`,
            nome: a.nome.trim(),
            valorPrevistoCentavos: Math.max(0, a.valorCentavos),
            tipo: 'assinatura',
            situacao: 'confirmada',
            observacao: null,
            diaIndicativoConferencia: null,
            pausadaAPartirDe: null,
            substituidaPorDetalhes: false,
            agrupamentoPaiId: null,
            ajustesPorMes: {},
            editadoManual: true,
          }));

        const usaMedia = card.modoValor === 'media' && card.mediaMensalCentavos !== null && card.mediaMensalCentavos > 0;
        const temRefAtual = card.modoValor === 'atual' && card.faturaAtualCentavos !== null && card.faturaAtualCentavos >= 0;

        const faturaMesAtualJaPaga = card.mesVencimentoFaturaAtual === 'proximo_mes';
        const compAlvo: Competencia = faturaMesAtualJaPaga ? compProximo : compAtual;

        const parcelamentosObservados: ParcelamentoObservado[] = card.parcelamentos
          .filter((p) => p.estabelecimento.trim() && p.valorParcelaCentavos > 0)
          .map((p, pIdx) => {
            const restantes = p.parcelasRestantes;
            const ancorado = restantes !== null && restantes > 0;
            const conferencias =
              ancorado && temRefAtual
                ? [
                    {
                      numeroParcela: 1,
                      mesVencimento: compAlvo,
                      estado: card.coberturaParcelamentos ?? 'incluida',
                      dataLancamento: null,
                    },
                  ]
                : [];
            return {
              id: p.id || `parc-${idx + 1}-${pIdx + 1}`,
              estabelecimento: p.estabelecimento.trim(),
              dataCompra: null,
              mesCompra: null,
              quantidadeOriginal: ancorado ? restantes : null,
              valorParcelaCentavos: Math.max(0, p.valorParcelaCentavos),
              valorAproximadoCentavos: null,
              proximaParcelaNumero: ancorado ? 1 : null,
              proximoMesVencimento: ancorado ? compAlvo : null,
              primeiroMesVencimento: ancorado ? compAlvo : null,
              diaPrevistoLancamento: null,
              conferencias,
              canceladoAPartirDe: null,
              observacao:
                restantes === null
                  ? 'Quantidade de parcelas restantes deixada para informar depois.'
                  : null,
              editadoManual: true,
            };
          });

        const faturasCard: CartaoCredito['faturas'] = [];
        if (faturaMesAtualJaPaga) {
          // Current month's invoice was already paid before starting the app (already reflected in today's bank balance).
          faturasCard.push({
            mesVencimento: compAtual,
            totalReferenciaCentavos: null,
            dataConferenciaReferencia: hoje,
            status: 'paga',
            totalFechadoCentavos: 0,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: true,
          });
        }
        if (temRefAtual) {
          faturasCard.push({
            mesVencimento: compAlvo,
            totalReferenciaCentavos: card.faturaAtualCentavos,
            dataConferenciaReferencia: hoje,
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          });
        }

        return {
          id: card.id || `c${idx + 1}`,
          nome: card.nome.trim() || `Cartão ${idx + 1}`,
          diaFechamento: card.diaFechamento,
          diaVencimento: card.diaVencimento,
          limiteTotalCentavos: card.limiteTotalCentavos,
          mediaMensalCentavos: usaMedia ? card.mediaMensalCentavos : null,
          mediaCobreApenasDemaisGastos: false,
          origemReferencia: null,
          primeiroMesVencimentoRecorrencias: compAlvo,
          coberturaPadraoRecorrencias: usaMedia
            ? 'media_total'
            : temRefAtual
              ? card.coberturaAssinaturas
              : 'nao_incluida',
          coberturaPorFatura: [],
          recorrenciasMensais,
          parcelamentosObservados,
          faturas: faturasCard,
          compras: [],
          pagamentos: [],
          editadoManual: true,
        };
      })
    : [];

  // 5. Loan / Consignado (Flexible: unknown interest, CET, DDC stay null cleanly!)
  let consignado: EmprestimoConsignado | null = null;
  if (rascunho.tipoEmprestimo !== 'nenhum' && rascunho.emprestimoParcelaCentavos > 0) {
    const saldoDDC =
      rascunho.emprestimoSabeDetalhesTecnicos &&
      rascunho.emprestimoSaldoQuitacaoCentavos !== null &&
      rascunho.emprestimoSaldoQuitacaoCentavos > 0
        ? rascunho.emprestimoSaldoQuitacaoCentavos
        : null;
    const prazoRest =
      rascunho.emprestimoParcelasRestantes !== null && rascunho.emprestimoParcelasRestantes > 0
        ? rascunho.emprestimoParcelasRestantes
        : null;

    consignado = {
      id: 'consignado-principal',
      credor: rascunho.emprestimoCredor.trim() || 'Instituição do empréstimo',
      contratadoEm: null,
      valorSemIofCentavos: null,
      iofCentavos: null,
      valorFinanciadoCentavos: null,
      jurosMensaisBp: rascunho.emprestimoSabeDetalhesTecnicos
        ? rascunho.emprestimoJurosMensaisBp
        : null,
      cetMensalBp: null,
      cetAnualBp: rascunho.emprestimoSabeDetalhesTecnicos
        ? rascunho.emprestimoCetAnualBp
        : null,
      prazoOriginalMeses: prazoRest,
      parcelaCentavos: Math.max(0, rascunho.emprestimoParcelaCentavos),
      parcelaIndicadaEmFolha: null,
      proximoVencimentoExibido: null,
      primeiraParcelaCompensada: true,
      saldoQuitacaoCentavos: saldoDDC,
      prazoRestanteMeses: prazoRest,
      dataBaseDDC: saldoDDC !== null ? hoje : null,
      sistemaAmortizacao: saldoDDC !== null ? 'price' : null,
      pendenciaConciliacaoResolvida: true,
      debitoBancarioAdicionalCentavos: null,
      ddcs:
        saldoDDC !== null && prazoRest !== null
          ? [
              {
                id: `ddc-inicial-${Date.now().toString(36)}`,
                dataBase: hoje,
                saldoQuitacaoCentavos: saldoDDC,
                prazoRestanteMeses: prazoRest,
                sistemaAmortizacao: 'price',
                observacao: 'Informado na entrevista inicial.',
                criadoEm: agora,
              },
            ]
          : [],
      propostas: [],
    };
  }

  // 6. Annual Provisions & Reserve Position
  const provisoes: ProvisaoAnual[] = rascunho.provisoes
    .filter((p) => p.nome.trim() && p.custoEsperadoCentavos > 0)
    .map((p, idx) => ({
      id: p.id || `prov-init-${idx + 1}`,
      nome: p.nome.trim(),
      custoEsperadoCentavos: Math.max(0, p.custoEsperadoCentavos),
      reservadoCentavos: Math.max(0, p.reservadoCentavos),
      dataVencimento: p.dataVencimento,
      mesVencimento: p.dataVencimento ? extrairCompetencia(p.dataVencimento) : null,
      contaId: contaPrincipalId,
      categoriaId: null,
      ativa: true,
      liquidada: false,
      movimentoLiquidacaoId: null,
    }));

  const posicoesReserva: PosicaoReserva[] =
    valorReserva > 0
      ? [
          {
            id: 'pos-reserva-inicial',
            nome:
              rascunho.liquidezReserva === 'imediata'
                ? 'Reserva com resgate imediato / diário'
                : rascunho.liquidezReserva === 'alguns_dias'
                  ? 'Reserva com prazo de resgate'
                  : 'Reserva separada (prazo a conferir)',
            tipo: rascunho.liquidezReserva === 'alguns_dias' ? 'outro' : 'cdb_liquidez_diaria',
            valorCentavos: valorReserva,
            prazoResgateDias:
              rascunho.liquidezReserva === 'imediata'
                ? 0
                : rascunho.liquidezReserva === 'alguns_dias'
                  ? Math.max(2, rascunho.prazoResgateDiasReserva ?? 5)
                  : 0,
            carenciaAte: null,
            dataVencimento: null,
            elegivelFGC: null,
            observacao:
              rascunho.liquidezReserva === 'nao_sei'
                ? 'Prazo real de resgate deixado para conferir depois.'
                : null,
          },
        ]
      : [];

  const resumo = resumirRascunhoEntrevista(rascunho);
  const metaReservaPadrao = Math.max(
    100000,
    resumo.gastosEssenciaisMensaisCentavos || resumo.gastosForaCartoesMensaisCentavos,
  );
  const metaInicialReservaCentavos =
    rascunho.metaInicialReservaCentavos !== null && rascunho.metaInicialReservaCentavos > 0
      ? rascunho.metaInicialReservaCentavos
      : metaReservaPadrao;

  const temContaNegativa = contasOp.some((c) => c.saldoInicialSemLimiteCentavos < 0);
  const focosPerfilFinal: FocoFinanceiroPrincipal[] =
    rascunho.perfil.focosSelecionados && rascunho.perfil.focosSelecionados.length > 0
      ? Array.from(new Set(rascunho.perfil.focosSelecionados))
      : [rascunho.perfil.focoPrincipal];
  const habitosPerfilFinal: HabitoDesafioFinanceiro[] =
    rascunho.perfil.habitosSelecionados && rascunho.perfil.habitosSelecionados.length > 0
      ? Array.from(new Set(rascunho.perfil.habitosSelecionados))
      : [rascunho.perfil.habitoDesafio];
  const perfilFinanceiro: PerfilFinanceiroUsuario = {
    ...criarPerfilFinanceiroPadrao(),
    ...rascunho.perfil,
    focoPrincipal: focosPerfilFinal[0],
    focosSelecionados: focosPerfilFinal,
    habitoDesafio: habitosPerfilFinal[0],
    habitosSelecionados: habitosPerfilFinal,
    rendaMesFracoCentavos:
      rascunho.perfil.estabilidadeRenda === 'estavel'
        ? null
        : rascunho.perfil.rendaMesFracoCentavos,
    valorSegundaRendaCentavos: rascunho.perfil.possuiSegundaRendaCasa
      ? rascunho.perfil.valorSegundaRendaCentavos
      : null,
    patrimonioInvestidoCentavos: rascunho.perfil.possuiInvestimentos
      ? rascunho.perfil.patrimonioInvestidoCentavos
      : null,
    usaChequeEspecialOuRotativo: rascunho.perfil.usaChequeEspecialOuRotativo || temContaNegativa,
    preenchidoEm: agora,
  };

  return {
    ...base,
    inicializado: true,
    entrevistaConcluida: true,
    modoDemo: false,
    revisaoLocal: 1,
    atualizadoEm: agora,
    dataReferenciaHoje: hoje,
    contas,
    folha,
    dezembro: null,
    ajudaMensal,
    categorias,
    movimentos,
    cartoes,
    provisoes,
    posicoesReserva,
    metasFinanceiras: [],
    aportesReserva: [],
    rendasExtras: [],
    consignado,
    dividasInventario: rascunho.outrasDividas,
    perfilFinanceiro,
    plano90Dias: {},
    alertasEstado: {},
    planejamento: {
      ...base.planejamento,
      metaInicialReservaCentavos,
      metasDeCorteAtivas: rascunho.criarMetasSuavesEconomia,
      modoRecuperacaoAtivo: rascunho.modoAssistente,
    },
    preferencias: opcoes?.preferenciasAtuais
      ? { ...opcoes.preferenciasAtuais }
      : { ...base.preferencias },
  };
}
