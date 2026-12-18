import { describe, it, expect } from 'vitest';
import {
  calcularAVistaVsParcelado,
  calcularAcumulacaoReal,
  calcularAmortizarOuInvestir,
  calcularEconomiaCorte12Meses,
  calcularFluxo13Semanas,
  compararRendaFixaTributadaVsIsenta,
  simularAvalancheVsBolaDeNeve,
  simularPriceVsSac,
} from './calculators';
import { interpretarRealidadeFinanceira } from './advisor';
import { criarEstadoVazio, PLANO_DEMONSTRACAO_FICTICIO } from './demoData';
import { aplicarImportacaoInicial } from './importer';
import {
  alternarMarcoPlano90Dias,
  atualizarPerfilFinanceiro,
  atualizarReferenciaFatura,
} from './actions';
import { gerarCronogramaParcelamentoObservado } from './cards';
import { avaliarAlertasFinanceiros, calcularValorQueCabeReservarAgora } from './alerts';
import {
  mascararTextoSePrivado,
  parseBRLParaCentavos,
  parsePercentualBR,
} from './money';
import { migrarEstadoSeNecessario } from '../storage/db';
import {
  construirEstadoDaEntrevistaCompleta,
  criarRascunhoEntrevistaCompleta,
} from './fullInterview';

describe('Motores Matemáticos do Guia Financeiro (Validação contra exemplos exatos do PDF)', () => {
  it('Avalanche vs Bola de Neve reproduz exatamente o exemplo da página 12 do PDF', () => {
    // PDF p. 12: A=900 (2%, min 75), B=3000 (7.8%, min 255), C=4800 (2.9%, min 160), verba=1000/mês
    const res = simularAvalancheVsBolaDeNeve(
      [
        { id: 'A', nome: 'Dívida A', saldoCentavos: 90000, taxaMensalBp: 200, pagamentoMinimoCentavos: 7500 },
        { id: 'B', nome: 'Dívida B', saldoCentavos: 300000, taxaMensalBp: 780, pagamentoMinimoCentavos: 25500 },
        { id: 'C', nome: 'Dívida C', saldoCentavos: 480000, taxaMensalBp: 290, pagamentoMinimoCentavos: 16000 },
      ],
      100000,
    );

    expect(res.verbaInsuficienteParaMinimos).toBe(false);
    expect(res.avalanche.primeiraQuitacaoMes).toBe(5);
    expect(res.avalanche.prazoTotalMeses).toBe(11);
    expect(res.avalanche.totalJurosCentavos).toBe(198343); // R$ 1.983,43

    expect(res.bolaDeNeve.primeiraQuitacaoMes).toBe(2);
    expect(res.bolaDeNeve.prazoTotalMeses).toBe(11);
    expect(res.bolaDeNeve.totalJurosCentavos).toBe(225396); // R$ 2.253,96

    expect(res.economiaJurosAvalancheCentavos).toBe(27053); // R$ 270,53
    expect(res.mesesMaisRapidoPrimeiraQuitacaoBolaDeNeve).toBe(3);
  });

  it('Price vs SAC reproduz exatamente o exemplo da página 15 do PDF (R$ 24k, 2% a.m., 36m)', () => {
    const res = simularPriceVsSac(2400000, 200, 36);
    expect(res.price.primeiraPrestacaoCentavos).toBe(94159); // R$ 941,59
    expect(res.price.totalJurosCentavos).toBe(989718); // R$ 9.897,18
    expect(res.sac.primeiraPrestacaoCentavos).toBe(114667); // R$ 1.146,67
    expect(res.sac.ultimaPrestacaoCentavos).toBe(68000); // R$ 680,00
    expect(res.sac.totalJurosCentavos).toBe(888000); // R$ 8.880,00
    expect(res.economiaJurosSacCentavos).toBe(101718); // R$ 1.017,18
  });

  it('Amortizar ou Investir reproduz o retorno bruto de equilíbrio da página 21 (2% a.m. vs IR 17,5%)', () => {
    const res = calcularAmortizarOuInvestir(200, 365, 1200);
    expect(res.taxaAnualEfetivaDividaPct).toBeCloseTo(26.82, 2);
    expect(res.aliquotaIRPct).toBe(17.5);
    expect(res.retornoBrutoEquilibrioAnualPct).toBeCloseTo(32.51, 2);
    expect(res.vantagem).toBe('amortizar');
  });

  it('CDB vs LCI/LCA e ganho real reproduzem exatamente a página 33 do PDF', () => {
    const res = compararRendaFixaTributadaVsIsenta(1000000, 365, 1200, 1000, 450);
    expect(res.aliquotaIRPct).toBe(17.5);
    expect(res.cdbGanhoBrutoCentavos).toBe(120000);
    expect(res.cdbIRCentavos).toBe(21000);
    expect(res.cdbGanhoLiquidoCentavos).toBe(99000); // R$ 990
    expect(res.cdbTaxaLiquidaPeriodoPct).toBe(9.9);
    expect(res.lciGanhoLiquidoCentavos).toBe(100000); // R$ 1.000
    expect(res.taxaTributavelEquivalenteLciPct).toBeCloseTo(12.12, 2);
    expect(res.ganhoRealCdbPct).toBeCloseTo(5.17, 2);
    expect(res.melhorOpcao).toBe('lci');
    expect(res.diferencaLiquidaCentavos).toBe(1000); // R$ 10
  });

  it('Desconto à vista ou parcelamento reproduz exatamente a página 57 do PDF (R$ 2.730 vs 12x R$ 250)', () => {
    const res30d = calcularAVistaVsParcelado(273000, 25000, 12, 100, false);
    expect(res30d.valorPresenteParcelasCentavos).toBe(281377); // R$ 2.813,77
    expect(res30d.melhorEscolha).toBe('a_vista');
    expect(res30d.taxaEquilibrioMensalPct).toBeCloseTo(1.482, 2);

    const resAto = calcularAVistaVsParcelado(273000, 25000, 12, 150, true);
    expect(resAto.valorPresenteParcelasCentavos).toBe(276778); // R$ 2.767,78
    expect(resAto.melhorEscolha).toBe('a_vista');
    expect(resAto.taxaEquilibrioMensalPct).toBeCloseTo(1.763, 2);
  });

  it('Cortes com efeito comprovável reproduz exatamente a página 08 do PDF', () => {
    // Conjunto da p. 08: R$ 995 -> R$ 755 (-R$ 240/mês), custo inicial R$ 470 -> R$ 2.410 em 12 meses, payback 1,96 mês
    const res = calcularEconomiaCorte12Meses(99500, 75500, 47000);
    expect(res.reducaoMensalCentavos).toBe(24000);
    expect(res.economia12MesesCentavos).toBe(241000);
    expect(res.mesesPayback).toBeCloseTo(1.96, 2);
    expect(res.valeAPenaEm12Meses).toBe(true);
  });

  it('Acumulação real e aposentadoria reproduzem exatamente as páginas 43 e 44 do PDF', () => {
    // p. 43: R$ 600/mês a 4% real anual -> 20 anos = R$ 218.305
    const acum = calcularAcumulacaoReal({
      aporteMensalCentavos: 60000,
      horizonteAnos: 20,
      taxaRealAnualBp: 400,
      retiradaMensalDesejadaCentavos: 200000,
      anosRetirada: 30,
    });
    expect(Math.abs(acum.saldoFinalRealCentavos - 21830500)).toBeLessThan(200);
    // p. 44: complemento R$ 2.000/mês por 30 anos a 4% real -> R$ 422.563
    expect(Math.abs((acum.capitalAposentadoriaNecessarioCentavos ?? 0) - 42256300)).toBeLessThan(200);
  });

  it('Fluxo de caixa de 13 semanas detecta queda abaixo do piso e reforço necessário (PDF p. 06 e p. 51)', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 80000; // R$ 800 abertura
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 220000;
    r.diaCreditoSalario = 10;
    r.categorias = r.categorias.map((c) =>
      c.id === 'moradia'
        ? { ...c, ativa: true, valorMensalCentavos: 70000, diaVencimento: 2 }
        : c.id === 'contas'
          ? { ...c, ativa: true, valorMensalCentavos: 45000, diaVencimento: 5 }
          : { ...c, ativa: false },
    );
    r.perfil.pisoCaixaDesejadoCentavos = 20000;

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-01' });
    const fluxo = calcularFluxo13Semanas(estado, { dataHoje: '2026-12-01', pisoCaixaDesejadoCentavos: 20000 });

    expect(fluxo.semanas).toHaveLength(13);
    expect(fluxo.menorSaldoProjetadoCentavos).toBe(-35000); // Dia 5: 800 - 700 - 450 = -350!
    expect(fluxo.primeiraDataAbaixoPiso).toBe('2026-12-02'); // Dia 2 saldo cai para 100 < piso 200!
    expect(fluxo.reforcoNecessarioCentavos).toBe(55000); // 200 - (-350) = 550!
  });
});

describe('Interpretador da Realidade Financeira & Plano de 90 Dias (Guia PDF)', () => {
  it('classifica crédito caro no cenário demo negativo e gera roteiros + 6 indicadores', () => {
    const demo = aplicarImportacaoInicial(
      criarEstadoVazio(true),
      PLANO_DEMONSTRACAO_FICTICIO,
      { modoDemo: true },
    ).estado;

    const analise = interpretarRealidadeFinanceira(demo);
    expect(analise.situacaoId).toBe('credito_caro');
    expect(analise.indicadores).toHaveLength(6);
    expect(analise.plano90Dias).toHaveLength(6);
    expect(analise.negociacao.roteiroInicio).toContain('CET');
    expect(analise.planoMelhoria.length).toBeGreaterThanOrEqual(3);
  });

  it('classifica falta_essencial quando há risco de garantia ou superendividamento e personaliza método de orçamento', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 20000;
    r.tipoRenda = 'variavel';
    r.salarioLiquidoCentavos = 350000;
    r.perfil.estabilidadeRenda = 'negocio_proprio';
    r.perfil.rendaMesFracoCentavos = 240000;
    r.perfil.possuiDependentes = true;
    r.perfil.temGarantiaEmRisco = true;
    r.perfil.habitoDesafio = 'impulso';

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-10' });
    const analise = interpretarRealidadeFinanceira(estado);

    expect(analise.situacaoId).toBe('falta_essencial');
    expect(analise.metodoOrcamento.id).toBe('previsao_movel');
    // Variable business + dependents -> 6 + 3 + 2 = 11 months CVM calibrated reserve!
    expect(analise.reservaCalibrada.mesesRecomendados).toBe(11);
    expect(analise.rendaIrregularGuia.aplicavel).toBe(true);
    expect(analise.intervencaoComportamental.desafio).toContain('impulso');
  });

  it('classifica base_equilibrada quando saldo, piso e reserva CVM estão completos e permite marcar marcos de 90 dias', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 500000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 800000;
    r.diaCreditoSalario = 5;
    r.categorias = r.categorias.map((c) =>
      c.id === 'moradia'
        ? { ...c, ativa: true, valorMensalCentavos: 200000, diaVencimento: 10 }
        : { ...c, ativa: false },
    );
    r.temReservaSeparada = true;
    r.valorReservaSeparadaCentavos = 1500000; // 7.5 months of 2000 essential > 6m CVM target!
    r.provisoes = [
      { id: 'p1', nome: 'IPVA', custoEsperadoCentavos: 120000, reservadoCentavos: 60000, dataVencimento: '2027-02-15' },
    ];
    r.perfil.habitoDesafio = 'controle_ok';
    r.perfil.possuiInvestimentos = true;
    r.perfil.patrimonioInvestidoCentavos = 3000000;

    let estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-01' });
    estado = atualizarPerfilFinanceiro(estado, { pisoCaixaDesejadoCentavos: 100000 });
    estado = alternarMarcoPlano90Dias(estado, 'dias_61_90', true);

    const analise = interpretarRealidadeFinanceira(estado);
    expect(analise.situacaoId).toBe('base_equilibrada');
    expect(analise.metodoOrcamento.id).toBe('poupanca_automatica');
    expect(analise.plano90Dias.find((e) => e.id === 'dias_61_90')?.concluido).toBe(true);
  });
});

describe('Regressões da Auditoria Profunda (Cálculo, Migração, Alertas e Privacidade)', () => {
  it('nunca classifica déficit mensal estrutural como sobra_sem_destino ou base_equilibrada', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 1000000; // R$ 10.000 em caixa hoje
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 300000; // R$ 3.000/mês
    r.diaCreditoSalario = 5;
    r.categorias = r.categorias.map((c) =>
      c.id === 'moradia'
        ? { ...c, ativa: true, valorMensalCentavos: 450000, diaVencimento: 10 } // R$ 4.500/mês -> déficit R$ 1.500/mês
        : { ...c, ativa: false },
    );
    r.temReservaSeparada = true;
    r.valorReservaSeparadaCentavos = 3000000;
    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-01' });

    const analise = interpretarRealidadeFinanceira(estado);
    expect(analise.situacaoId).toBe('falta_essencial');
    // No savings recommended during structural deficit, and Base-Zero percentages sum cleanly to 100%
    const somaPct = analise.metodoOrcamento.alocacaoBaseZero.reduce(
      (acc, b) => acc + b.percentual,
      0,
    );
    expect(somaPct).toBe(100);
    const metaPoupanca = analise.metodoOrcamento.alocacaoBaseZero.find((b) =>
      b.rotulo.toLowerCase().includes('reserva'),
    );
    expect(metaPoupanca?.valorCentavos ?? 0).toBe(0);
  });

  it('não duplica parcelas de empréstimo (boleto/débito ou consignado) no comprometimento de dívidas', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 200000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 500000; // R$ 5.000
    r.diaCreditoSalario = 5;
    r.tipoEmprestimo = 'boleto_debito';
    r.emprestimoParcelaCentavos = 100000; // R$ 1.000 -> exatamente 20% da renda
    r.categorias = r.categorias.map((c) =>
      c.id === 'moradia'
        ? { ...c, ativa: true, valorMensalCentavos: 150000, diaVencimento: 10 }
        : { ...c, ativa: false },
    );
    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-01' });

    const analise = interpretarRealidadeFinanceira(estado);
    // Must be ~20% (not double-counted as 40%!)
    const indDiv = analise.indicadores.find((i) => i.id === 'peso_dividas');
    expect(indDiv?.valorTexto).toContain('20');
    expect(analise.negociacao.superendividamentoSinal).toBe(false);
  });

  it('previsão de 13 semanas evita orçamento fantasma no mês de virada, preserva salário em excluirRendaIncerta e cobre dias 21-31', () => {
    const { estado: demo } = aplicarImportacaoInicial(
      criarEstadoVazio(true),
      PLANO_DEMONSTRACAO_FICTICIO,
      { modoDemo: true },
    );

    const semIncerta = calcularFluxo13Semanas(demo, {
      excluirRendaIncerta: true,
    });
    // Regular monthly salary must still be counted in 13-week inflows!
    const totalEntradasSemIncerta = semIncerta.semanas.reduce(
      (acc, s) => acc + s.entradasCentavos,
      0,
    );
    expect(totalEntradasSemIncerta).toBeGreaterThan(0);

    // Week 1 (2030-12-16..22, prior to primeiroMesFinanciado 2031-01) must NOT inject 2031-01 monthly category budgets
    const semana1 = semIncerta.semanas[0];
    expect(semana1.saidasCentavos).toBeLessThan(100000);

    // Undated category on day 25 of the month is still projected in the current month (not silently dropped)
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 300000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 400000;
    r.diaCreditoSalario = 5;
    r.categorias = r.categorias.map((c) =>
      c.id === 'alimentacao'
        ? { ...c, ativa: true, valorMensalCentavos: 80000, diaVencimento: null }
        : { ...c, ativa: false },
    );
    const estadoDia25 = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-25' });
    const f13 = calcularFluxo13Semanas(estadoDia25);
    const totalSaidas13 = f13.semanas.reduce((acc, s) => acc + s.saidasCentavos, 0);
    // Undated monthly category must be projected across the 13-week window (never silently dropped)
    expect(totalSaidas13).toBeGreaterThanOrEqual(80000);
  });

  it('Avalanche vs Bola de Neve detecta amortização negativa sem overflow para R$ 0 ou NaN', () => {
    const res = simularAvalancheVsBolaDeNeve(
      [
        {
          id: 'rot',
          nome: 'Rotativo',
          saldoCentavos: 1000000, // R$ 10.000
          taxaMensalBp: 1500, // 15% a.m. -> R$ 1.500/mês só de juros
          pagamentoMinimoCentavos: 50000, // R$ 500/mês < juros!
        },
      ],
      50000,
    );
    expect(res.avalanche.quitouTudo).toBe(false);
    expect(res.avalanche.amortizacaoNegativa).toBe(true);
    expect(res.avalanche.totalJurosCentavos).toBeGreaterThan(0);
    expect(Number.isFinite(res.avalanche.totalJurosCentavos)).toBe(true);
    expect(res.economiaJurosAvalancheCentavos).toBe(0);
  });

  it('À vista vs Parcelado retorna taxaEquilibrioMensalPct = null quando não há taxa finita e resolve taxas altas', () => {
    // 1st installment paid at checkout (R$ 500) >= cash price (R$ 450): no finite rate makes installment cheaper
    const impossivel = calcularAVistaVsParcelado(45000, 150000, 3, 1.0, true);
    expect(impossivel.taxaEquilibrioMensalPct).toBeNull();
    expect(impossivel.melhorEscolha).toBe('a_vista');

    // High discount where equilibrium rate > 20%/m finds finite solution dynamically
    const alta = calcularAVistaVsParcelado(50000, 100000, 2, 1.0, false);
    expect(alta.taxaEquilibrioMensalPct).not.toBeNull();
    expect(alta.taxaEquilibrioMensalPct!).toBeGreaterThan(20);
  });

  it('parseBRLParaCentavos, parsePercentualBR e mascararTextoSePrivado tratam casos extremos corretamente', () => {
    expect(parseBRLParaCentavos('0.500')).toBeNull();
    expect(parseBRLParaCentavos('1.23,45')).toBeNull();
    expect(Object.is(parseBRLParaCentavos('-0'), 0)).toBe(true);

    expect(parsePercentualBR('1,25%')).toBe(1.25);
    expect(parsePercentualBR('1.250,5%')).toBe(1250.5);

    expect(mascararTextoSePrivado('R$ - 1.000,00', true)).toBe('R$ •••••');
    expect(mascararTextoSePrivado('- R$ 1.000,00', true)).toBe('R$ •••••');
    expect(mascararTextoSePrivado('R$ 1.000,5', true)).toBe('R$ •••••');
    expect(mascararTextoSePrivado('Saldo de R$ 500.', true)).toBe('Saldo de R$ •••••.');
  });

  it('migrarEstadoSeNecessario sanitiza backups parciais/corrompidos sem quebrar motor de diagnóstico ou alertas', () => {
    const corrompido = {
      ...criarEstadoVazio(false),
      dataReferenciaHoje: '2026-99-99',
      revisaoLocal: -5,
      dividasInventario: { invalido: true },
      plano90Dias: ['invalido'],
      perfilFinanceiro: {
        focoPrincipal: 'desconhecido',
        habitoDesafio: 'nao_existe',
        pisoCaixaDesejadoCentavos: Number.NaN,
      },
    } as unknown as ReturnType<typeof criarEstadoVazio>;

    const migrado = migrarEstadoSeNecessario(corrompido, false);
    expect(Array.isArray(migrado.dividasInventario)).toBe(true);
    expect(migrado.dataReferenciaHoje).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(migrado.revisaoLocal).toBeGreaterThanOrEqual(1);
    expect(migrado.perfilFinanceiro?.habitoDesafio).toBe('sem_destino'); // safe default from allowlist
    expect(Number.isFinite(migrado.perfilFinanceiro?.pisoCaixaDesejadoCentavos)).toBe(true);

    // Engines run cleanly on sanitized state
    expect(() => interpretarRealidadeFinanceira(migrado)).not.toThrow();
    expect(() => avaliarAlertasFinanceiros(migrado)).not.toThrow();
  });

  it('capacidade de reserva em 30/01 desconta a fatura de fevereiro e não bloqueia por fatura fora da janela de 30 dias', () => {
    const base = criarEstadoVazio(false);
    base.inicializado = true;
    base.entrevistaConcluida = true;
    base.dataReferenciaHoje = '2026-01-30';
    base.contas = [
      {
        id: 'conta-a',
        nome: 'Conta A',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 10000, // R$ 100
        dataBaseSaldo: '2026-01-30',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    base.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão Teste',
        diaFechamento: 5,
        diaVencimento: 10,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        limiteTotalCentavos: null,
        origemReferencia: null,
        coberturaPadraoRecorrencias: 'a_conferir',
        primeiroMesVencimentoRecorrencias: '2026-02',
        faturas: [
          {
            mesVencimento: '2026-02',
            status: 'fechada',
            totalReferenciaCentavos: 80000,
            totalFechadoCentavos: 80000,
            dataConferenciaReferencia: '2026-01-30',
            dataFechamentoEfetiva: '2026-01-30',
            dataVencimentoEfetiva: '2026-02-10',
            encargosParcialPendentes: false,
            divergenciaConciliada: true,
            rotativoAtivo: false,
          },
        ],
        recorrenciasMensais: [],
        coberturaPorFatura: [],
        parcelamentosObservados: [],
        compras: [],
        pagamentos: [],
      },
    ];

    const res = calcularValorQueCabeReservarAgora(base);
    // March invoice (due 2026-03-10, outside 30-day window) must NOT block the calculation
    expect(res.completo).toBe(true);
    // Feb invoice (R$ 800 due 2026-02-10) consumes the whole R$ 100 balance -> nothing safe to reserve
    expect(res.menorLivre30DiasCentavos).toBe(0);
    expect(res.valorCentavos).toBe(0);
    expect(() => avaliarAlertasFinanceiros(base)).not.toThrow();
  });

  it('atualizarReferenciaFatura persiste itens desmarcados e parcelamento sem âncora cancelado sai da fila de revisão', () => {
    const base = criarEstadoVazio(false);
    base.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão Teste',
        diaFechamento: 5,
        diaVencimento: 10,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        limiteTotalCentavos: null,
        origemReferencia: null,
        coberturaPadraoRecorrencias: 'a_conferir',
        primeiroMesVencimentoRecorrencias: '2026-02',
        faturas: [],
        recorrenciasMensais: [],
        coberturaPorFatura: [],
        parcelamentosObservados: [
          {
            id: 'p-anc',
            estabelecimento: 'Loja X',
            dataCompra: null,
            mesCompra: null,
            quantidadeOriginal: 3,
            valorParcelaCentavos: 10000,
            valorAproximadoCentavos: null,
            primeiroMesVencimento: '2026-02',
            proximaParcelaNumero: null,
            proximoMesVencimento: null,
            diaPrevistoLancamento: null,
            conferencias: [],
            observacao: null,
          },
          {
            id: 'p-cancel',
            estabelecimento: 'Parcelamento Encerrado',
            dataCompra: null,
            mesCompra: null,
            quantidadeOriginal: 6,
            valorParcelaCentavos: 5000,
            valorAproximadoCentavos: null,
            primeiroMesVencimento: null,
            proximaParcelaNumero: null,
            proximoMesVencimento: null,
            diaPrevistoLancamento: null,
            conferencias: [],
            canceladoAPartirDe: '2026-02',
            observacao: null,
          },
        ],
        compras: [
          {
            id: 'comp-1',
            cartaoId: 'c1',
            descricao: 'Compra Nova',
            dataCompra: '2026-01-15',
            categoriaId: null,
            valorTotalCentavos: 20000,
            quantidadeParcelas: 1,
            primeiroMesVencimento: '2026-02',
            incluidaNaReferencia: true,
            ehEstorno: false,
            compraOriginalId: null,
            nota: null,
            parcelas: [
              {
                numeroParcela: 1,
                totalParcelas: 1,
                mesVencimento: '2026-02',
                valorCentavos: 20000,
                incluidaNaReferencia: true,
                dataLancamento: '2026-01-15',
              },
            ],
          },
        ],
        pagamentos: [],
      },
    ];

    const cronoCancel = gerarCronogramaParcelamentoObservado(
      'c1',
      base.cartoes[0].parcelamentosObservados[1],
    );
    expect(cronoCancel.emRevisao).toBe(false);

    const atualizado = atualizarReferenciaFatura(base, {
      cartaoId: 'c1',
      mesVencimento: '2026-02',
      novoTotalReferenciaCentavos: 50000,
      dataConferencia: '2026-01-25',
      parcelamentosDesmarcados: [{ parcelamentoId: 'p-anc', numeroParcela: 1 }],
      comprasDesmarcadasIds: ['comp-1'],
    });
    const parc = atualizado.cartoes[0].parcelamentosObservados[0];
    expect(
      parc.conferencias.find((c) => c.numeroParcela === 1 && c.mesVencimento === '2026-02')?.estado,
    ).toBe('nao_incluida');
    expect(atualizado.cartoes[0].compras[0].parcelas[0].incluidaNaReferencia).toBe(false);
  });

  it('suporta múltipla seleção de objetivos e hábitos com sanitização de backup e recomendações combinadas', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.salarioLiquidoCentavos = 500000;
    r.diaCreditoSalario = 5;
    r.contas[0].valorSaldoAbsolutoCentavos = 200000;
    r.perfil.focoPrincipal = 'fechar_mes';
    r.perfil.focosSelecionados = ['fechar_mes', 'renda_irregular', 'construir_reserva'];
    r.perfil.habitoDesafio = 'sem_destino';
    r.perfil.habitosSelecionados = ['sem_destino', 'estouro_categoria', 'esquecimento', 'impulso'];

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-06-10' });
    expect(estado.perfilFinanceiro?.focosSelecionados).toEqual([
      'fechar_mes',
      'renda_irregular',
      'construir_reserva',
    ]);
    expect(estado.perfilFinanceiro?.habitosSelecionados).toEqual([
      'sem_destino',
      'estouro_categoria',
      'esquecimento',
      'impulso',
    ]);

    const analise = interpretarRealidadeFinanceira(estado);
    // Secondary goal 'renda_irregular' activates rolling 13-week forecast method AND irregular income guide
    expect(analise.metodoOrcamento.id).toBe('previsao_movel');
    expect(analise.rendaIrregularGuia.aplicavel).toBe(true);
    // All secondary habits (including 4th selection 'impulso') produce extra behavioral recommendations
    expect(analise.planoMelhoria.some((rec) => rec.id === 'rec-habito-extra-estouro_categoria')).toBe(true);
    expect(analise.planoMelhoria.some((rec) => rec.id === 'rec-habito-extra-esquecimento')).toBe(true);
    expect(analise.planoMelhoria.some((rec) => rec.id === 'rec-habito-extra-impulso')).toBe(true);

    // Backup mixing 'controle_ok' with a real challenge prioritizes the real challenge
    const estadoConflito = {
      ...estado,
      perfilFinanceiro: {
        ...estado.perfilFinanceiro!,
        habitoDesafio: 'controle_ok' as const,
        habitosSelecionados: ['controle_ok', 'impulso'] as ('controle_ok' | 'impulso')[],
      },
    };
    const analiseConflito = interpretarRealidadeFinanceira(estadoConflito);
    expect(analiseConflito.intervencaoComportamental.desafio).toMatch(/impulso/i);

    // Backup sanitization removes unknown/duplicate entries and hydrates missing arrays safely
    const corrompido = {
      ...estado,
      perfilFinanceiro: {
        ...estado.perfilFinanceiro,
        focoPrincipal: 'desconhecido',
        focosSelecionados: ['invalido', 'quitar_dividas', 'quitar_dividas', 'construir_reserva'],
        habitoDesafio: 'impulso',
        habitosSelecionados: ['estouro_categoria', 'invalido', 'impulso'],
      },
    } as unknown as ReturnType<typeof criarEstadoVazio>;

    const migrado = migrarEstadoSeNecessario(corrompido, false);
    expect(migrado.perfilFinanceiro?.focoPrincipal).toBe('quitar_dividas');
    expect(migrado.perfilFinanceiro?.focosSelecionados).toEqual([
      'quitar_dividas',
      'construir_reserva',
    ]);
    expect(migrado.perfilFinanceiro?.habitoDesafio).toBe('impulso');
    expect(migrado.perfilFinanceiro?.habitosSelecionados).toEqual([
      'impulso',
      'estouro_categoria',
    ]);
  });
});
