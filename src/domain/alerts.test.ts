import { describe, it, expect } from 'vitest';
import { criarEstadoVazio } from './demoData';
import type { EstadoApp } from './types';
import {
  avaliarAlertasFinanceiros,
  avaliarAlertasSimulacaoAporte,
  avaliarAlertasSimulacaoCompra,
  avaliarAlertasSimulacaoDivida,
  calcularSaldosUtilizaveisPorConta,
  calcularValorQueCabeReservarAgora,
} from './alerts';
import {
  adicionarContaBancaria,
  adicionarMetaFinanceira,
  adicionarPosicaoReserva,
  adicionarPropostaConsignado,
  adicionarProvisaoAnual,
  adicionarRecorrenciaCartao,
  atualizarEstadoAlerta,
  cadastrarEmprestimoConsignado,
  cancelarOuExcluirMovimento,
  confirmarMovimentoPrevisto,
  editarContaBancaria,
  editarMovimentoCaixa,
  excluirCartaoCredito,
  excluirCategoriaOrcamento,
  excluirConsignado,
  excluirContaBancaria,
  excluirProvisaoAnual,
  excluirRecorrenciaCartao,
  excluirServicoRendaExtra,
  pagarDespesaComProvisao,
  pagarFaturaCartao,
  pausarRecorrenciaAPartirDe,
  registrarDDC,
  registrarMovimentoCaixa,
  removerDDC,
} from './actions';
import {
  calcularProjecaoMultiMeses,
  calcularQuantoCabeGastarHoje,
  calcularRendaExtra,
  calcularSaldosContas,
  simularCompraCabeComprar,
} from './cashflow';
import { calcularFaturaMes } from './cards';

function criarEstadoBaseTeste(
  dataHoje = '2026-06-05',
  saldoContaPrincipalCentavos = 32000,
): EstadoApp {
  const base = criarEstadoVazio(false);
  return {
    ...base,
    inicializado: true,
    entrevistaConcluida: true,
    dataReferenciaHoje: dataHoje,
    contas: [
      {
        id: 'conta-a',
        nome: 'Conta A',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: saldoContaPrincipalCentavos,
        dataBaseSaldo: dataHoje,
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
      {
        id: 'reserva',
        nome: 'Reserva',
        tipo: 'reserva',
        saldoInicialSemLimiteCentavos: 0,
        dataBaseSaldo: dataHoje,
        incluirNoCaixaOperacional: false,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ],
    planejamento: {
      ...base.planejamento,
      metaInicialReservaCentavos: 100000,
    },
  };
}

describe('Alertas Financeiros v1.0 — 18 Testes de Aceitação (Alertas_financeiros_Antigravity.md)', () => {
  it('1. Falta antes de receber: R$ 320 livres, R$ 380 no dia 11, entrada firme no dia 15 -> falta de R$ 60 no dia 11', () => {
    const estado = criarEstadoBaseTeste('2026-06-05', 32000);
    estado.movimentos = [
      {
        id: 'conta-dia-11',
        tipo: 'saida',
        descricao: 'Energia e água',
        contaId: 'conta-a',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 38000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-06-11',
        dataVencimento: '2026-06-11',
        dataPagamento: null,
        mesFinanciado: '2026-06',
        essencial: true,
        criadoEm: '2026-06-01T00:00:00Z',
      },
      {
        id: 'entrada-dia-15',
        chaveOcorrencia: 'salario:2026-06',
        tipo: 'entrada',
        descricao: 'Salário firme',
        contaId: 'conta-a',
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 200000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-06-15',
        dataVencimento: '2026-06-15',
        dataPagamento: null,
        mesFinanciado: '2026-06',
        criadoEm: '2026-06-01T00:00:00Z',
      },
    ];

    const res = avaliarAlertasFinanceiros(estado);
    const alertaFalta = res.ativos.find(
      (a) => a.regra === 'essencial_sem_cobertura' || a.regra === 'falta_antes_da_entrada',
    );
    expect(alertaFalta).toBeDefined();
    expect(alertaFalta!.valorImpactoCentavos).toBe(6000);
    expect(alertaFalta!.dataCritica).toBe('2026-06-11');
  });

  it('2. Duas contas bancárias: Conta A em -R$ 1.200, Conta B com R$ 320, cobrança de R$ 380 na Conta B -> falta R$ 60 e aviso de -R$ 1.200', () => {
    const estado = criarEstadoBaseTeste('2026-06-05', -120000);
    estado.contas.push({
      id: 'conta-b',
      nome: 'Conta B',
      tipo: 'corrente',
      saldoInicialSemLimiteCentavos: 32000,
      dataBaseSaldo: '2026-06-05',
      incluirNoCaixaOperacional: true,
      encargosPendentesCentavos: 0,
      encargosPendentesData: null,
    });
    estado.movimentos = [
      {
        id: 'cob-b',
        tipo: 'saida',
        descricao: 'Conta de luz',
        contaId: 'conta-b',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 38000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-06-11',
        dataVencimento: '2026-06-11',
        dataPagamento: null,
        mesFinanciado: '2026-06',
        essencial: true,
        criadoEm: '2026-06-01T00:00:00Z',
      },
    ];

    const multi = calcularSaldosUtilizaveisPorConta(estado);
    expect(multi.saldoUtilizavelTotalCentavos).toBe(32000);
    const res = avaliarAlertasFinanceiros(estado);

    const neg = res.ativos.find((a) => a.regra === 'conta_saldo_negativo');
    expect(neg).toBeDefined();
    expect(neg!.valorImpactoCentavos).toBe(120000);

    const falta = res.ativos.find(
      (a) => a.regra === 'essencial_sem_cobertura' || a.regra === 'falta_antes_da_entrada',
    );
    expect(falta).toBeDefined();
    expect(falta!.valorImpactoCentavos).toBe(6000);
  });

  it('3. Crédito na conta negativa: Conta A (-R$ 1.200) recebe R$ 500 -> Conta A fica -R$ 700 e Conta B mantém R$ 320 livres', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', -120000);
    estado.contas.push({
      id: 'conta-b',
      nome: 'Conta B',
      tipo: 'corrente',
      saldoInicialSemLimiteCentavos: 32000,
      dataBaseSaldo: '2026-06-05',
      incluirNoCaixaOperacional: true,
      encargosPendentesCentavos: 0,
      encargosPendentesData: null,
    });

    estado = registrarMovimentoCaixa(estado, {
      tipo: 'entrada',
      descricao: 'Depósito na Conta A',
      valorCentavos: 50000,
      contaId: 'conta-a',
      categoriaId: null,
      meioPagamento: 'pix',
      data: '2026-06-05',
    }).estado;

    const multi = calcularSaldosUtilizaveisPorConta(estado);
    const contaA = multi.porConta.find((c) => c.contaId === 'conta-a')!;
    const contaB = multi.porConta.find((c) => c.contaId === 'conta-b')!;
    expect(contaA.saldoRealCentavos).toBe(-70000);
    expect(contaA.saldoUtilizavelCentavos).toBe(0);
    expect(contaB.saldoRealCentavos).toBe(32000);
    expect(contaB.saldoUtilizavelCentavos).toBe(32000);
    expect(multi.saldoUtilizavelTotalCentavos).toBe(32000);
  });

  it('4. Data ou total ausente: fatura sem total ou vencimento gera pendência, marca sobra inconclusiva e bloqueia sugestão de aporte', () => {
    const estado = criarEstadoBaseTeste('2026-06-05', 150000);
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão Teste',
        diaFechamento: null,
        diaVencimento: null,
        limiteTotalCentavos: 300000,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-06',
        coberturaPadraoRecorrencias: 'nao_incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];

    const hoje = calcularQuantoCabeGastarHoje(estado);
    expect(hoje.conclusivo).toBe(false);
    expect(hoje.disponivelParaExtrasHojeCentavos).toBeNull();

    const res = avaliarAlertasFinanceiros(estado);
    expect(res.ativos.some((a) => a.regra === 'dados_caixa_pendentes')).toBe(true);
    expect(res.ativos.some((a) => a.regra === 'espaco_construir_reserva')).toBe(false);
    expect(res.valorQueCabeReservarAgoraCentavos).toBeNull();
  });

  it('5. Valor previsto e confirmado: previsão R$ 400 confirmada como R$ 420 -> 1 movimento de R$ 420, desvio +R$ 20 e aviso único', () => {
    let estado = criarEstadoBaseTeste('2026-06-10', 10000);
    estado.movimentos = [
      {
        id: 'ent-extra-1',
        tipo: 'entrada',
        descricao: 'Restituição prevista',
        contaId: 'conta-a',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 40000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-06-10',
        dataVencimento: '2026-06-10',
        dataPagamento: null,
        mesFinanciado: '2026-06',
        extraordinaria: true,
        criadoEm: '2026-06-01T00:00:00Z',
      },
    ];

    estado = confirmarMovimentoPrevisto(estado, 'ent-extra-1', 42000, '2026-06-10');
    expect(estado.movimentos).toHaveLength(1);
    expect(estado.movimentos[0].valorRealizadoCentavos).toBe(42000);
    expect(estado.movimentos[0].desvioCentavos).toBe(2000);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(52000);

    const res = avaliarAlertasFinanceiros(estado);
    const avisosEntrada = res.ativos.filter((a) => a.regra === 'entrada_extraordinaria_confirmada');
    expect(avisosEntrada).toHaveLength(1);
    expect(avisosEntrada[0].valorImpactoCentavos).toBe(42000);
  });

  it('6. Fatura parcialmente paga: R$ 360 com R$ 260 pagos -> R$ 100 em aberto; vencida atualiza alerta; quitar encerra pendência', () => {
    let estado = criarEstadoBaseTeste('2026-06-08', 50000);
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão A',
        diaFechamento: 1,
        diaVencimento: 10,
        limiteTotalCentavos: 200000,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-06',
        coberturaPadraoRecorrencias: 'incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [
          {
            mesVencimento: '2026-06',
            totalReferenciaCentavos: 36000,
            dataConferenciaReferencia: '2026-06-02',
            status: 'fechada',
            totalFechadoCentavos: 36000,
            dataFechamentoEfetiva: '2026-06-01',
            dataVencimentoEfetiva: '2026-06-10',
            encargosParcialPendentes: false,
            divergenciaConciliada: true,
          },
        ],
        compras: [],
        pagamentos: [],
      },
    ];

    // Partial payment of R$ 260 before due date
    estado = pagarFaturaCartao(estado, {
      cartaoId: 'c1',
      mesVencimento: '2026-06',
      valorCentavos: 26000,
      contaId: 'conta-a',
      dataPagamento: '2026-06-08',
      idempotencyKey: 'pag-fatura-1',
    }).estado;

    const fatParcial = calcularFaturaMes(estado.cartoes[0], '2026-06');
    expect(fatParcial.saldoPendenteCentavos).toBe(10000);

    // Reopen after due date (June 12) -> overdue alert shows R$ 100
    const resVencida = avaliarAlertasFinanceiros(estado, { dataCivil: '2026-06-12' });
    const vencida = resVencida.ativos.find((a) => a.regra === 'fatura_vencida_em_aberto');
    expect(vencida).toBeDefined();
    expect(vencida!.valorImpactoCentavos).toBe(10000);

    // Pay remaining R$ 100 -> alert disappears cleanly
    estado = pagarFaturaCartao(estado, {
      cartaoId: 'c1',
      mesVencimento: '2026-06',
      valorCentavos: 10000,
      contaId: 'conta-a',
      dataPagamento: '2026-06-12',
      idempotencyKey: 'pag-fatura-2',
    }).estado;
    const resQuitada = avaliarAlertasFinanceiros(estado, { dataCivil: '2026-06-12' });
    expect(resQuitada.ativos.some((a) => a.regra === 'fatura_vencida_em_aberto')).toBe(false);
  });

  it('7. Provisão que já cobre a conta: R$ 75 vinculados a conta de R$ 75 -> saldo cai R$ 75 uma única vez', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 30000);
    estado = adicionarProvisaoAnual(estado, {
      nome: 'Taxa anual',
      custoEsperadoCentavos: 7500,
      reservadoCentavos: 7500,
      dataVencimento: '2026-06-10',
      mesVencimento: '2026-06',
      contaId: 'conta-a',
      categoriaId: null,
      ativa: true,
    });
    const provId = estado.provisoes[0].id;
    estado = pagarDespesaComProvisao(estado, provId, 7500, '2026-06-10');
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(22500);
    expect(estado.provisoes[0].liquidada).toBe(true);
    expect(estado.provisoes[0].reservadoCentavos).toBe(0);
  });

  it('8. Teto de categoria: teto R$ 800, gasto R$ 650 e 10 dias restantes -> aviso R$ 150 e sugestão semanal até R$ 105', () => {
    // June has 30 days -> on June 21 there are exactly 10 days remaining (21..30 inclusive)!
    // Start with R$ 1.000 so after spending R$ 650, R$ 350 remains available in cash.
    let estado = criarEstadoBaseTeste('2026-06-21', 100000);
    estado.categorias = [
      {
        id: 'cat-mercado',
        nome: 'Mercado',
        baseMensalCentavos: 80000,
        metaTesteCentavos: 80000,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: true,
        icone: 'ShoppingCart',
        ativa: true,
      },
    ];
    estado = registrarMovimentoCaixa(estado, {
      tipo: 'saida',
      descricao: 'Supermercado',
      valorCentavos: 65000,
      contaId: 'conta-a',
      categoriaId: 'cat-mercado',
      meioPagamento: 'debito',
      data: '2026-06-10',
      mesFinanciado: '2026-06',
    }).estado;

    const res = avaliarAlertasFinanceiros(estado);
    const al = res.ativos.find((a) => a.regra === 'envelope_perto_teto');
    expect(al).toBeDefined();
    expect(al!.valorImpactoCentavos).toBe(15000);
    expect(al!.evidencias.some((e) => e.valor.includes('105,00'))).toBe(true);
  });

  it('9. Recorrência cancelada: assinatura de R$ 35 já entrou na fatura atual e termina na próxima', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 100000);
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão A',
        diaFechamento: 1,
        diaVencimento: 10,
        limiteTotalCentavos: 200000,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-06',
        coberturaPadraoRecorrencias: 'nao_incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];
    estado = adicionarRecorrenciaCartao(estado, 'c1', {
      nome: 'Streaming Exemplo',
      valorPrevistoCentavos: 3500,
      tipo: 'assinatura',
      situacao: 'confirmada',
    });
    const recId = estado.cartoes[0].recorrenciasMensais[0].id;
    estado = pausarRecorrenciaAPartirDe(estado, 'c1', recId, '2026-07');

    const fatJun = calcularFaturaMes(estado.cartoes[0], '2026-06');
    const fatJul = calcularFaturaMes(estado.cartoes[0], '2026-07');
    expect(fatJun.totalSelecionadoCentavos).toBe(3500);
    expect(fatJul.totalSelecionadoCentavos).toBe(0);
  });

  it('10. Provisão anual: custo R$ 550, reservado R$ 100, 3 entradas firmes -> R$ 150/entrada; com 0 datas -> faltam R$ 450', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 100000);
    estado = adicionarProvisaoAnual(estado, {
      nome: 'IPVA Exemplo',
      custoEsperadoCentavos: 55000,
      reservadoCentavos: 10000,
      dataVencimento: '2026-08-25',
      mesVencimento: '2026-08',
      contaId: 'conta-a',
      categoriaId: null,
      ativa: true,
    });
    estado.movimentos = ['2026-06-25', '2026-07-25', '2026-08-20'].map((dt, idx) => ({
      id: `sal-${idx}`,
      chaveOcorrencia: `salario:${dt.slice(0, 7)}`,
      tipo: 'entrada',
      descricao: `Salário ${idx + 1}`,
      contaId: 'conta-a',
      categoriaId: null,
      meioPagamento: 'folha',
      estado: 'previsto',
      origem: 'informado',
      valorPrevistoCentavos: 300000,
      valorRealizadoCentavos: null,
      desvioCentavos: 0,
      dataOcorrencia: dt,
      dataVencimento: dt,
      dataPagamento: null,
      mesFinanciado: dt.slice(0, 7),
      criadoEm: '2026-06-01T00:00:00Z',
    }));

    const resCom3 = avaliarAlertasFinanceiros(estado);
    const al3 = resCom3.ativos.find((a) => a.regra === 'despesa_previsivel_sem_provisao');
    expect(al3).toBeDefined();
    expect(al3!.evidencias.some((e) => e.valor.includes('150,00'))).toBe(true);

    // Removing all firm inflow dates -> informs R$ 450 needed now
    estado.movimentos = [];
    const resCom0 = avaliarAlertasFinanceiros(estado);
    const al0 = resCom0.ativos.find((a) => a.regra === 'despesa_previsivel_sem_provisao');
    expect(al0).toBeDefined();
    expect(al0!.evidencias.some((e) => e.valor.includes('450,00'))).toBe(true);
  });

  it('11. Renda extra: R$ 250 bruto, R$ 50 custos, 5h, data pendente -> R$ 200 líquidos, R$ 40/h e extrato intacto', () => {
    const estado = criarEstadoBaseTeste('2026-06-15', 10000);
    estado.rendasExtras = [
      {
        id: 'ext-1',
        descricao: 'Projeto avulso',
        valorCombinadoCentavos: 25000,
        custoDirectoCentavos: 2000,
        provisaoTributosCentavos: 2000,
        taxaPlataformaCentavos: 1000,
        horasTotais: 5,
        dataPrevistaPagamento: '2026-06-10',
        dataRecebimento: null,
        estado: 'combinado',
        custosJaRegistradosNoCaixa: false,
        movimentoRecebimentoId: null,
        observacao: null,
      },
    ];

    const calc = calcularRendaExtra(estado.rendasExtras[0]);
    expect(calc.liquidoCentavos).toBe(20000);
    expect(calc.ganhoPorHoraCentavos).toBe(4000);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(10000);

    const res = avaliarAlertasFinanceiros(estado);
    expect(res.ativos.some((a) => a.regra === 'pagamento_servico_pendente')).toBe(true);
  });

  it('12. Dependência de renda variável: sobra R$ 150 com ajuda de R$ 270 -> sem ajuda fica -R$ 120 e saldo real não muda', () => {
    const estado = criarEstadoBaseTeste('2026-06-05', 50000);
    estado.folha = {
      competenciaReferencia: '2026-06',
      liquidoCreditadoCentavos: 188000,
      liquidoAntesConsignadoCentavos: 188000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-06',
      dataPrimeiroCreditoPrevisto: '2026-06-05',
      diaHabitualCredito: 5,
    };
    estado.ajudaMensal = {
      valorCentavos: 27000,
      aPartirDe: '2026-06',
      diaCredito: 10,
      ativa: true,
    };
    estado.categorias = [
      {
        id: 'fixas',
        nome: 'Despesas do mês',
        baseMensalCentavos: 200000,
        metaTesteCentavos: 200000,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Home',
        ativa: true,
      },
    ];

    const comAjuda = calcularProjecaoMultiMeses(estado, 6, { incluirAjudaMensal: true });
    const semAjuda = calcularProjecaoMultiMeses(estado, 6, { incluirAjudaMensal: false });
    expect(comAjuda.meses[0].resultadoMesCentavos).toBe(15000);
    expect(semAjuda.meses[0].resultadoMesCentavos).toBe(-12000);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(50000);

    const res = avaliarAlertasFinanceiros(estado);
    const al = res.ativos.find((a) => a.regra === 'mes_depende_renda_variavel');
    expect(al).toBeDefined();
    expect(al!.valorImpactoCentavos).toBe(12000);
  });

  it('13. Simulação de compra parcelada: R$ 180 em 3x em mês com sobra de R$ 25 -> passa a -R$ 35 sem alterar o real', () => {
    const estado = criarEstadoBaseTeste('2026-06-05', 50000);
    estado.folha = {
      competenciaReferencia: '2026-06',
      liquidoCreditadoCentavos: 202500,
      liquidoAntesConsignadoCentavos: 202500,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-06',
      dataPrimeiroCreditoPrevisto: '2026-06-05',
      diaHabitualCredito: 5,
    };
    estado.categorias = [
      {
        id: 'fixas',
        nome: 'Despesas do mês',
        baseMensalCentavos: 200000,
        metaTesteCentavos: 200000,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Home',
        ativa: true,
      },
    ];
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão A',
        diaFechamento: 1,
        diaVencimento: 10,
        limiteTotalCentavos: 200000,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-06',
        coberturaPadraoRecorrencias: 'nao_incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];

    const sim = simularCompraCabeComprar(estado, {
      valorTotalCentavos: 18000,
      meioPagamento: 'credito',
      cartaoId: 'c1',
      quantidadeParcelas: 3,
      primeiroMesVencimento: '2026-06',
    });

    expect(sim.mesesAfetados[0].resultadoAntesCentavos).toBe(2500);
    expect(sim.mesesAfetados[0].resultadoDepoisCentavos).toBe(-3500);

    const alertasSim = avaliarAlertasSimulacaoCompra(sim, { ofertaAVistaCentavos: 16500 });
    expect(alertasSim.some((a) => a.regra === 'compra_nova_aperta_caixa' && a.valorImpactoCentavos === 3500)).toBe(true);
    expect(alertasSim.some((a) => a.regra === 'avista_ou_parcelado')).toBe(true);
    // Real card and real cash are untouched
    expect(estado.cartoes[0].compras).toHaveLength(0);
  });

  it('14. Salário líquido e consignado: salário creditado de R$ 2.400 já líquido de R$ 600 -> saldo sobe R$ 2.400', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 0);
    estado.folha = {
      competenciaReferencia: '2026-06',
      liquidoCreditadoCentavos: 240000,
      liquidoAntesConsignadoCentavos: 300000,
      consignadoJaRetido: true,
      primeiroMesFinanciado: '2026-06',
      dataPrimeiroCreditoPrevisto: '2026-06-05',
      diaHabitualCredito: 5,
    };
    estado = cadastrarEmprestimoConsignado(estado, {
      credor: 'Banco Exemplo',
      parcelaCentavos: 60000,
      prazoOriginalMeses: 24,
      jurosMensaisBp: 180,
      cetAnualBp: 2400,
      contratadoEm: '2026-01-01',
    });
    estado = registrarMovimentoCaixa(estado, {
      tipo: 'entrada',
      descricao: 'Salário líquido creditado',
      valorCentavos: 240000,
      contaId: 'conta-a',
      categoriaId: null,
      meioPagamento: 'folha',
      data: '2026-06-05',
    }).estado;

    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(240000);
    expect(estado.consignado?.parcelaCentavos).toBe(60000);
  });

  it('15. Parcela menor, custo maior: 12x R$ 300 vs proposta 18x R$ 230 -> prestação cai R$ 70, total sobe R$ 540, prazo +6m', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 50000);
    estado = cadastrarEmprestimoConsignado(estado, {
      credor: 'Banco Atual',
      parcelaCentavos: 30000,
      prazoOriginalMeses: 12,
      jurosMensaisBp: 180,
      cetAnualBp: 2400,
      contratadoEm: '2026-01-01',
    });
    estado = registrarDDC(estado, {
      dataBase: '2026-06-05',
      saldoQuitacaoCentavos: 300000,
      prazoRestanteMeses: 12,
      sistemaAmortizacao: 'price',
      observacao: null,
    });
    estado = adicionarPropostaConsignado(estado, {
      instituicao: 'Banco Proposta',
      tipo: 'portabilidade',
      mesmaModalidade: true,
      dataBase: '2026-06-05',
      saldoBaseCentavos: 300000,
      prazoMeses: 18,
      parcelaCentavos: 23000,
      jurosMensaisBp: null,
      cetMensalBp: null,
      cetAnualBp: 2500,
      custosFinanciadosCentavos: 0,
      custosPagosAParteCentavos: 0,
      totalRemanescenteCentavos: null,
      incluiTroco: false,
      primeiraPrestacaoDiferida: false,
      cobrancaAdicional: false,
      validade: null,
      observacao: null,
    });

    const alertasDiv = avaliarAlertasSimulacaoDivida(estado, {
      propostaEmFoco: estado.consignado!.propostas[0],
    });
    const propAlerta = alertasDiv.find((a) => a.regra === 'proposta_muda_custo_prazo');
    expect(propAlerta).toBeDefined();
    expect(propAlerta!.mensagem).toContain('70,00');
    expect(propAlerta!.mensagem).toContain('540,00');
    expect(propAlerta!.mensagem).toContain('12 a 18 meses');
  });

  it('16. Aporte acima da folga: R$ 250 livres hoje, mínimo de R$ 90 em 30 dias -> cabe R$ 90; simular R$ 180 aponta falta de R$ 90', () => {
    const estado = criarEstadoBaseTeste('2026-06-05', 25000);
    estado.movimentos = [
      {
        id: 'saida-160',
        tipo: 'saida',
        descricao: 'Conta prevista',
        contaId: 'conta-a',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 16000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-06-15',
        dataVencimento: '2026-06-15',
        dataPagamento: null,
        mesFinanciado: '2026-06',
        essencial: true,
        criadoEm: '2026-06-01T00:00:00Z',
      },
    ];

    const cap = calcularValorQueCabeReservarAgora(estado);
    expect(cap.completo).toBe(true);
    expect(cap.valorCentavos).toBe(9000);

    const alertas = avaliarAlertasSimulacaoAporte(estado, 18000);
    const al = alertas.find((a) => a.regra === 'aporte_compromete_caixa');
    expect(al).toBeDefined();
    expect(al!.valorImpactoCentavos).toBe(9000);
  });

  it('17. Meta incompatível com resgate: meta para dia 8 e posição só libera no dia 20 -> alerta vinculado com as duas datas', () => {
    let estado = criarEstadoBaseTeste('2026-06-01', 100000);
    estado = adicionarPosicaoReserva(estado, {
      nome: 'CDB com carência',
      tipo: 'cdb_liquidez_diaria',
      valorCentavos: 100000,
      prazoResgateDias: 1,
      carenciaAte: '2026-06-20',
      dataVencimento: '2026-06-20',
      elegivelFGC: true,
      observacao: null,
    });
    const posId = estado.posicoesReserva![0].id;
    estado = adicionarMetaFinanceira(estado, {
      nome: 'Pagamento agendado',
      valorAlvoCentavos: 80000,
      valorAtualCentavos: 80000,
      dataAlvo: '2026-06-08',
      posicaoVinculadaId: posId,
      finalidade: 'curto_prazo',
    });

    const res = avaliarAlertasFinanceiros(estado);
    const al = res.ativos.find((a) => a.regra === 'investimento_fora_prazo_meta');
    expect(al).toBeDefined();
    expect(al!.mensagem).toContain('08/06/2026');
    expect(al!.mensagem).toContain('20/06/2026');
  });

  it('18. Reabertura, adiamento, reativação por piora relevante, encerramento automático e deduplicação', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 32000);
    estado.movimentos = [
      {
        id: 'conta-essencial',
        tipo: 'saida',
        descricao: 'Aluguel',
        contaId: 'conta-a',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 38000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-06-11',
        dataVencimento: '2026-06-11',
        dataPagamento: null,
        mesFinanciado: '2026-06',
        essencial: true,
        criadoEm: '2026-06-01T00:00:00Z',
      },
    ];

    // Reopening twice produces identical single primary alert and single occurrence per key
    const r1 = avaliarAlertasFinanceiros(estado);
    const r2 = avaliarAlertasFinanceiros(estado);
    expect(r1.principal?.chave).toBe(r2.principal?.chave);
    const principal = r1.principal!;
    expect(r1.ativos.filter((a) => a.chave === principal.chave)).toHaveLength(1);

    // Snooze until 2026-06-09 -> hidden from active Hoje on 2026-06-06, kept visible in adiadosOuDispensados
    estado = atualizarEstadoAlerta(estado, principal.chave, {
      status: 'adiado',
      adiadoAte: '2026-06-09',
      vistoEm: '2026-06-05T10:00:00Z',
      notificadoEm: null,
      ultimaGravidade: principal.gravidadePeso,
      ultimaDataCritica: principal.dataCritica,
      ultimoValorImpactoCentavos: principal.valorImpactoCentavos,
    });
    const rAdiado = avaliarAlertasFinanceiros(estado, { dataCivil: '2026-06-06' });
    expect(rAdiado.ativos.some((a) => a.chave === principal.chave)).toBe(false);
    expect(rAdiado.adiadosOuDispensados.some((x) => x.alerta.chave === principal.chave)).toBe(true);

    // Material worsening (due date moved earlier to 2026-06-08) reactivates immediately before snooze expiry!
    estado = editarMovimentoCaixa(estado, 'conta-essencial', {
      descricao: 'Aluguel',
      valorCentavos: 38000,
      data: '2026-06-08',
    });
    const rReativado = avaliarAlertasFinanceiros(estado, { dataCivil: '2026-06-06' });
    expect(rReativado.ativos.some((a) => a.regra === principal.regra)).toBe(true);

    // Paying/removing the shortage closes the persisted key automatically!
    estado = registrarMovimentoCaixa(estado, {
      tipo: 'entrada',
      descricao: 'Reforço de caixa',
      valorCentavos: 20000,
      contaId: 'conta-a',
      categoriaId: null,
      meioPagamento: 'pix',
      data: '2026-06-06',
    }).estado;
    const rResolvido = avaliarAlertasFinanceiros(estado, { dataCivil: '2026-06-06' });
    expect(rResolvido.chavesResolvidas).toContain(principal.chave);
  });
});

describe('CRUD Completo — Edição e Exclusão de Contas, Valores, Cartões e Itens', () => {
  it('permite adicionar, editar e excluir contas bancárias e movimentos mantendo integridade', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 10000);
    estado = adicionarContaBancaria(estado, {
      nome: 'Conta Secundária',
      tipo: 'corrente',
      saldoInicialSemLimiteCentavos: 50000,
      incluirNoCaixaOperacional: true,
      encargosPendentesCentavos: 0,
    });
    expect(estado.contas).toHaveLength(3);
    const novaId = estado.contas[2].id;

    estado = editarContaBancaria(estado, novaId, {
      nome: 'Conta Editada',
      saldoInicialSemLimiteCentavos: 75000,
      incluirNoCaixaOperacional: true,
      encargosPendentesCentavos: 0,
    });
    expect(estado.contas[2].nome).toBe('Conta Editada');
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(85000);

    estado = registrarMovimentoCaixa(estado, {
      tipo: 'saida',
      descricao: 'Gasto teste',
      valorCentavos: 5000,
      contaId: novaId,
      categoriaId: null,
      meioPagamento: 'pix',
      data: '2026-06-05',
    }).estado;
    const movId = estado.movimentos[0].id;
    estado = editarMovimentoCaixa(estado, movId, {
      descricao: 'Gasto editado',
      valorCentavos: 8000,
      data: '2026-06-06',
    });
    expect(estado.movimentos[0].descricao).toBe('Gasto editado');
    expect(estado.movimentos[0].valorRealizadoCentavos).toBe(8000);

    estado = cancelarOuExcluirMovimento(estado, movId);
    expect(estado.movimentos).toHaveLength(0);

    estado = excluirContaBancaria(estado, novaId);
    expect(estado.contas).toHaveLength(2);
  });

  it('permite excluir cartões, recorrências, categorias, provisões, serviços, DDC e empréstimo', () => {
    let estado = criarEstadoBaseTeste('2026-06-05', 50000);
    estado.cartoes = [
      {
        id: 'c-del',
        nome: 'Cartão Excluir',
        diaFechamento: 5,
        diaVencimento: 15,
        limiteTotalCentavos: 100000,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-06',
        coberturaPadraoRecorrencias: 'nao_incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];
    estado = adicionarRecorrenciaCartao(estado, 'c-del', {
      nome: 'Assinatura Teste',
      valorPrevistoCentavos: 2990,
      tipo: 'assinatura',
      situacao: 'confirmada',
    });
    const recId = estado.cartoes[0].recorrenciasMensais[0].id;
    estado = excluirRecorrenciaCartao(estado, 'c-del', recId);
    expect(estado.cartoes[0].recorrenciasMensais).toHaveLength(0);

    estado = excluirCartaoCredito(estado, 'c-del');
    expect(estado.cartoes).toHaveLength(0);

    estado.categorias.push({
      id: 'cat-x',
      nome: 'Teste',
      baseMensalCentavos: 10000,
      metaTesteCentavos: 10000,
      diaVencimento: null,
      essencial: false,
      flexivelSemanal: false,
      icone: 'Tag',
      ativa: true,
    });
    estado = excluirCategoriaOrcamento(estado, 'cat-x');
    expect(estado.categorias.some((c) => c.id === 'cat-x')).toBe(false);

    estado = adicionarProvisaoAnual(estado, {
      nome: 'Seguro',
      custoEsperadoCentavos: 100000,
      reservadoCentavos: 0,
      dataVencimento: '2026-12-01',
      mesVencimento: '2026-12',
      contaId: 'conta-a',
      categoriaId: null,
      ativa: true,
    });
    estado = excluirProvisaoAnual(estado, estado.provisoes[0].id);
    expect(estado.provisoes).toHaveLength(0);

    estado.rendasExtras.push({
      id: 'srv-x',
      descricao: 'Serviço',
      valorCombinadoCentavos: 10000,
      custoDirectoCentavos: 0,
      provisaoTributosCentavos: 0,
      taxaPlataformaCentavos: 0,
      horasTotais: 2,
      dataPrevistaPagamento: null,
      dataRecebimento: null,
      estado: 'ideia',
      custosJaRegistradosNoCaixa: false,
      movimentoRecebimentoId: null,
      observacao: null,
    });
    estado = excluirServicoRendaExtra(estado, 'srv-x');
    expect(estado.rendasExtras).toHaveLength(0);

    estado = cadastrarEmprestimoConsignado(estado, {
      credor: 'Banco Teste',
      parcelaCentavos: 50000,
      prazoOriginalMeses: 24,
      jurosMensaisBp: 180,
      cetAnualBp: 2400,
      contratadoEm: '2026-01-01',
    });
    estado = registrarDDC(estado, {
      dataBase: '2026-06-05',
      saldoQuitacaoCentavos: 900000,
      prazoRestanteMeses: 20,
      sistemaAmortizacao: 'price',
      observacao: null,
    });
    estado = removerDDC(estado, estado.consignado!.ddcs[0].id);
    expect(estado.consignado!.ddcs).toHaveLength(0);
    expect(estado.consignado!.saldoQuitacaoCentavos).toBeNull();

    estado = excluirConsignado(estado);
    expect(estado.consignado).toBeNull();
  });
});
