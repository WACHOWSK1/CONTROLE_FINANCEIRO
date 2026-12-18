import { describe, it, expect } from 'vitest';
import {
  construirEstadoDaEntrevistaCompleta,
  criarCartaoRascunho,
  criarRascunhoEntrevistaCompleta,
  resumirRascunhoEntrevista,
} from './fullInterview';
import {
  calcularDataCreditoSalarioCompetencia,
  calcularPrevisaoMensal,
  calcularProspeccaoCompetencia,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
} from './cashflow';
import { calcularFaturaMes } from './cards';
import { avaliarAlertasFinanceiros, calcularValorQueCabeReservarAgora } from './alerts';
import {
  atualizarCicloSalarioEPrimeiroMes,
  marcarCategoriaJaPagaNoMes,
  marcarFaturaJaPagaSemDebitarSaldo,
  marcarTodasCategoriasJaPagasNoMes,
  reabrirFaturaCartao,
  registrarCompraCartao,
  registrarMovimentoCaixa,
} from './actions';
import { calcularFluxo13Semanas } from './calculators';
import {
  aplicarRespostaCoberturaFaturaEmLote,
  contarPendenciasEntrevista,
  gerarPassosEntrevista,
  listarParcelasObservadasAConferirNaFatura,
} from './interview';

describe('Entrevista Completa (Sem JSON) — Dados Flexíveis e Sem Invenção', () => {
  it('monta estado completo com múltiplas contas, renda, cartões, consignado sem dupla contagem, reserva e provisões', () => {
    const r = criarRascunhoEntrevistaCompleta();
    // 2 operational accounts: Conta principal (+R$ 800) + Conta 2 (-R$ 200, encargos "não sei")
    r.contas = [
      {
        id: 'principal',
        nome: 'Conta Principal',
        situacaoSaldo: 'positivo',
        valorSaldoAbsolutoCentavos: 80000,
        encargosModo: 'zero',
        encargosValorCentavos: 0,
      },
      {
        id: 'conta-2',
        nome: 'Conta Secundária',
        situacaoSaldo: 'negativo',
        valorSaldoAbsolutoCentavos: 20000,
        encargosModo: 'nao_sei',
        encargosValorCentavos: null,
      },
    ];
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 400000;
    r.diaCreditoSalario = 5;
    r.temAjudaMensal = true;
    r.valorAjudaMensalCentavos = 50000;
    r.diaAjudaMensal = null; // Informar depois
    r.temEntradaExtraPrevista = true;
    r.descricaoEntradaExtra = '13º salário';
    r.valorEntradaExtraCentavos = 350000;
    r.dataEntradaExtra = '2026-12-18';

    // Detailed monthly expenses
    r.categorias = r.categorias.map((c) =>
      c.id === 'moradia'
        ? { ...c, ativa: true, valorMensalCentavos: 120000, diaVencimento: 10 }
        : c.id === 'alimentacao'
          ? { ...c, ativa: true, valorMensalCentavos: 90000, flexivelSemanal: false }
          : { ...c, ativa: false },
    );

    // 1 card with flexible "não sei" on closing date, credit limit, and installment remaining count
    const card = criarCartaoRascunho(1);
    card.nome = 'Cartão Dia a Dia';
    card.modoValor = 'atual';
    card.faturaAtualCentavos = 65000;
    card.diaVencimento = 15;
    card.diaFechamento = null; // Não sei agora
    card.limiteTotalCentavos = null; // Não sei agora
    card.coberturaAssinaturas = 'incluida';
    card.assinaturas = [{ id: 'a1', nome: 'Streaming', valorCentavos: 3990 }];
    card.parcelamentos = [
      { id: 'p1', estabelecimento: 'Loja Exemplo', valorParcelaCentavos: 15000, parcelasRestantes: null },
    ];
    r.usaCartaoCredito = true;
    r.cartoes = [card];

    // Consignado already deducted from net salary, without knowing interest/CET/DDC yet
    r.tipoEmprestimo = 'consignado';
    r.emprestimoCredor = 'Banco Exemplo';
    r.emprestimoParcelaCentavos = 50000;
    r.consignadoJaDescontadoDoSalario = true;
    r.emprestimoParcelasRestantes = null;
    r.emprestimoSabeDetalhesTecnicos = false;

    // Reserve + annual provision without date yet
    r.temReservaSeparada = true;
    r.valorReservaSeparadaCentavos = 150000;
    r.liquidezReserva = 'alguns_dias';
    r.prazoResgateDiasReserva = 5;
    r.provisoes = [
      {
        id: 'pv1',
        nome: 'IPVA',
        custoEsperadoCentavos: 120000,
        reservadoCentavos: 20000,
        dataVencimento: null,
      },
    ];

    const resumo = resumirRascunhoEntrevista(r);
    expect(resumo.saldoOperacionalTotalCentavos).toBe(60000); // +800 - 200
    expect(resumo.rendaMensalTotalCentavos).toBe(450000); // 4000 + 500
    expect(resumo.gastosForaCartoesMensaisCentavos).toBe(210000); // 1200 + 900 (consignado NOT double-counted!)
    expect(resumo.itensInformarDepois.length).toBeGreaterThanOrEqual(4);

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-09' });

    expect(estado.inicializado).toBe(true);
    expect(estado.entrevistaConcluida).toBe(true);
    expect(estado.contas).toHaveLength(3); // 2 operational + 1 reserve
    expect(estado.contas[1].encargosPendentesCentavos).toBeNull(); // Unknown kept as null!

    const saldos = calcularSaldosContas(estado);
    expect(saldos.saldoOperacionalRealCentavos).toBe(60000);
    expect(saldos.saldoReservaSeparadaCentavos).toBe(150000);

    // Consignado retained in payroll is reflected without subtracting a second category
    expect(estado.folha?.consignadoJaRetido).toBe(true);
    expect(estado.folha?.liquidoCreditadoCentavos).toBe(400000);
    expect(estado.folha?.liquidoAntesConsignadoCentavos).toBe(450000);
    expect(estado.categorias.some((c) => c.id === 'parcela-emprestimo')).toBe(false);

    // Unknown technical loan details stay null (zero invention!)
    expect(estado.consignado?.jurosMensaisBp).toBeNull();
    expect(estado.consignado?.cetAnualBp).toBeNull();
    expect(estado.consignado?.saldoQuitacaoCentavos).toBeNull();
    expect(estado.consignado?.prazoRestanteMeses).toBeNull();

    // Unknown card closing day & limit stay null; unknown installment goes to review queue
    expect(estado.cartoes[0].diaFechamento).toBeNull();
    expect(estado.cartoes[0].limiteTotalCentavos).toBeNull();
    expect(estado.cartoes[0].parcelamentosObservados[0].proximoMesVencimento).toBeNull();

    // Reserve liquidity position created cleanly
    expect(estado.posicoesReserva).toHaveLength(1);
    expect(estado.posicoesReserva![0].prazoResgateDias).toBe(5);

    // Extraordinary inflow flagged properly
    expect(estado.movimentos[0].extraordinaria).toBe(true);

    // Post-interview resumption automatically detects only the items left for later!
    expect(contarPendenciasEntrevista(estado)).toBeGreaterThan(0);
  });

  it('quando empréstimo é pago por boleto/débito em conta, inclui parcela nas despesas essenciais sem duplicar folha', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 300000;
    r.diaCreditoSalario = 5;
    r.modoGastosRapido = true;
    r.totalGastosRapidoCentavos = 150000;
    r.tipoEmprestimo = 'boleto_debito';
    r.emprestimoCredor = 'Financeira Exemplo';
    r.emprestimoParcelaCentavos = 35000;
    r.emprestimoParcelasRestantes = 12;

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-09' });
    expect(estado.folha?.consignadoJaRetido).toBe(false);
    expect(estado.categorias.some((c) => c.id === 'parcela-emprestimo' && c.baseMensalCentavos === 35000)).toBe(true);
    expect(estado.consignado?.prazoRestanteMeses).toBe(12);
  });

  it('permite concluir entrevista mínima deixando quase tudo como "Não sei agora / informar depois"', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'zerado';
    r.tipoRenda = 'nenhuma';
    r.usaCartaoCredito = true;
    const card = criarCartaoRascunho(1);
    card.modoValor = 'nao_sei';
    card.diaVencimento = null;
    card.diaFechamento = null;
    r.cartoes = [card];

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-09' });
    expect(estado.inicializado).toBe(true);
    expect(estado.folha).toBeNull();
    expect(estado.cartoes).toHaveLength(1);
    expect(estado.cartoes[0].faturas).toHaveLength(0);
    expect(estado.cartoes[0].mediaMensalCentavos).toBeNull();
    expect(estado.cartoes[0].diaVencimento).toBeNull();
  });

  it('quando a fatura deste mês já foi paga e a aberta vence no próximo mês, encerra o mês atual sem debitar saldo e lança o valor no mês seguinte', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 200000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 400000;
    r.diaCreditoSalario = 5;

    const card = criarCartaoRascunho(1);
    card.nome = 'Cartão Principal';
    card.modoValor = 'atual';
    card.mesVencimentoFaturaAtual = 'proximo_mes';
    card.faturaAtualCentavos = 85000;
    card.diaVencimento = 10;
    card.coberturaAssinaturas = 'incluida';
    card.assinaturas = [{ id: 'a1', nome: 'Streaming', valorCentavos: 4000 }];
    card.parcelamentos = [
      { id: 'p1', estabelecimento: 'Loja', valorParcelaCentavos: 10000, parcelasRestantes: 3 },
    ];
    r.usaCartaoCredito = true;
    r.cartoes = [card];

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });
    const cartao = estado.cartoes[0];

    // Dec/2026 is marked paid R$ 0 (no bank debit, not incomplete, not overdue)
    const fatDez = calcularFaturaMes(cartao, '2026-12');
    expect(fatDez.status).toBe('paga');
    expect(fatDez.incompleta).toBe(false);
    expect(fatDez.saldoPendenteCentavos).toBe(0);

    // Jan/2027 holds the R$ 850 open invoice without double-counting included installment (A2)
    const fatJan = calcularFaturaMes(cartao, '2027-01');
    expect(fatJan.status).toBe('aberta');
    expect(fatJan.incompleta).toBe(false);
    expect(fatJan.totalReferenciaCentavos).toBe(85000);
    expect(fatJan.totalSelecionadoCentavos).toBe(85000);
    expect(fatJan.dataVencimento).toBe('2027-01-10');
    expect(cartao.primeiroMesVencimentoRecorrencias).toBe('2027-01');
    expect(cartao.parcelamentosObservados[0].proximoMesVencimento).toBe('2027-01');

    // Bank balance untouched and no false overdue/incomplete alerts for December
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(200000);
    const hoje = calcularQuantoCabeGastarHoje(estado, '2026-12-18');
    expect(hoje.pendenciasBloqueantes.some((p) => p.includes('Cartão Principal'))).toBe(false);
    const alertas = avaliarAlertasFinanceiros(estado, { dataCivil: '2026-12-18' });
    expect(alertas.ativos.some((a) => a.regra === 'fatura_vencida_em_aberto')).toBe(false);

    // Marking Jan/2027 as already paid outside the app preserves bank balance, avoids spurious divergence, and can be reopened (A7)
    estado.cartoes[0].faturas = estado.cartoes[0].faturas.map((f) =>
      f.mesVencimento === '2027-01' ? { ...f, totalAtualizadoCredorCentavos: 90000 } : f,
    );
    const aposJaPaga = marcarFaturaJaPagaSemDebitarSaldo(estado, cartao.id, '2027-01', '2026-12-18');
    const fatJanPaga = calcularFaturaMes(aposJaPaga.cartoes[0], '2027-01');
    expect(fatJanPaga.status).toBe('paga');
    expect(fatJanPaga.saldoPendenteCentavos).toBe(0);
    expect(fatJanPaga.divergenciaFechamentoCentavos).toBe(0);
    expect(calcularSaldosContas(aposJaPaga).saldoOperacionalRealCentavos).toBe(200000);
    expect(
      avaliarAlertasFinanceiros(aposJaPaga, { dataCivil: '2027-01-15' }).ativos.some(
        (a) => a.regra === 'fatura_vencida_em_aberto',
      ),
    ).toBe(false);

    const reaberta = reabrirFaturaCartao(aposJaPaga, cartao.id, '2027-01');
    const fatJanReaberta = calcularFaturaMes(reaberta.cartoes[0], '2027-01');
    expect(fatJanReaberta.status).toBe('aberta');
    expect(fatJanReaberta.modoCalculo).toBe('referencia');
    expect(fatJanReaberta.totalReferenciaCentavos).toBe(85000);
    expect(fatJanReaberta.totalSelecionadoCentavos).toBe(85000);
  });

  it('reabrirFaturaCartao restaura corretamente cartões por média (inclusive legado zerado) e modo nao_sei (S1)', () => {
    // 1. Cartão por média mensal (R$ 600) com fatura deste mês marcada como já paga pela entrevista
    const rMedia = criarRascunhoEntrevistaCompleta();
    rMedia.contas[0].situacaoSaldo = 'positivo';
    rMedia.contas[0].valorSaldoAbsolutoCentavos = 200000;
    rMedia.tipoRenda = 'fixa';
    rMedia.salarioLiquidoCentavos = 400000;
    rMedia.diaCreditoSalario = 5;
    const cardMedia = criarCartaoRascunho(1);
    cardMedia.nome = 'Cartão Média';
    cardMedia.modoValor = 'media';
    cardMedia.mediaMensalCentavos = 60000;
    cardMedia.diaVencimento = 10;
    cardMedia.mesVencimentoFaturaAtual = 'proximo_mes';
    rMedia.usaCartaoCredito = true;
    rMedia.cartoes = [cardMedia];

    const estMedia = construirEstadoDaEntrevistaCompleta(rMedia, { dataHoje: '2026-12-18' });
    // Fatura paga sintética de compAtual grava totalReferenciaCentavos: null (nunca 0)
    expect(estMedia.cartoes[0].faturas[0].totalReferenciaCentavos).toBeNull();

    // Marcar Jan/2027 (sem entrada prévia em faturas) como já paga e depois reabrir -> volta para média R$ 600
    const estMediaJanPaga = marcarFaturaJaPagaSemDebitarSaldo(
      estMedia,
      estMedia.cartoes[0].id,
      '2027-01',
      '2026-12-18',
    );
    expect(calcularFaturaMes(estMediaJanPaga.cartoes[0], '2027-01').status).toBe('paga');
    const estMediaReaberta = reabrirFaturaCartao(
      estMediaJanPaga,
      estMediaJanPaga.cartoes[0].id,
      '2027-01',
    );
    const fatMediaReaberta = calcularFaturaMes(estMediaReaberta.cartoes[0], '2027-01');
    expect(fatMediaReaberta.status).toBe('aberta');
    expect(fatMediaReaberta.modoCalculo).toBe('media');
    expect(fatMediaReaberta.totalSelecionadoCentavos).toBe(60000);

    // Retrocompatibilidade: estado legado salvo com status 'paga', totalFechadoCentavos: 0 e totalReferenciaCentavos: 0
    const estLegado = {
      ...estMediaJanPaga,
      cartoes: estMediaJanPaga.cartoes.map((c) => ({
        ...c,
        faturas: c.faturas.map((f) =>
          f.mesVencimento === '2027-01' ? { ...f, totalReferenciaCentavos: 0 } : f,
        ),
      })),
    };
    const estLegadoReaberto = reabrirFaturaCartao(estLegado, estLegado.cartoes[0].id, '2027-01');
    const fatLegadoReaberta = calcularFaturaMes(estLegadoReaberto.cartoes[0], '2027-01');
    expect(fatLegadoReaberta.totalReferenciaCentavos).toBeNull();
    expect(fatLegadoReaberta.modoCalculo).toBe('media');
    expect(fatLegadoReaberta.totalSelecionadoCentavos).toBe(60000);

    // 2. Cartão "nao_sei" sem média: marcar como paga e reabrir -> volta incompleta === true (não preso em R$ 0)
    const rNaoSei = criarRascunhoEntrevistaCompleta();
    rNaoSei.contas[0].situacaoSaldo = 'positivo';
    rNaoSei.contas[0].valorSaldoAbsolutoCentavos = 100000;
    rNaoSei.tipoRenda = 'nenhuma';
    const cardNaoSei = criarCartaoRascunho(1);
    cardNaoSei.nome = 'Cartão Sem Valor';
    cardNaoSei.modoValor = 'nao_sei';
    cardNaoSei.diaVencimento = 15;
    rNaoSei.usaCartaoCredito = true;
    rNaoSei.cartoes = [cardNaoSei];

    const estNaoSei = construirEstadoDaEntrevistaCompleta(rNaoSei, { dataHoje: '2026-12-10' });
    const estNaoSeiPaga = marcarFaturaJaPagaSemDebitarSaldo(
      estNaoSei,
      estNaoSei.cartoes[0].id,
      '2026-12',
      '2026-12-10',
    );
    expect(calcularFaturaMes(estNaoSeiPaga.cartoes[0], '2026-12').incompleta).toBe(false);

    const estNaoSeiReaberta = reabrirFaturaCartao(
      estNaoSeiPaga,
      estNaoSeiPaga.cartoes[0].id,
      '2026-12',
    );
    const fatNaoSeiReaberta = calcularFaturaMes(estNaoSeiReaberta.cartoes[0], '2026-12');
    expect(fatNaoSeiReaberta.status).toBe('aberta');
    expect(fatNaoSeiReaberta.incompleta).toBe(true);
    expect(fatNaoSeiReaberta.totalReferenciaCentavos).toBeNull();
  });

  it('coberturaParcelamentos "a_conferir" só gera pendência quando há parcelamento ancorado e é detectada/resolvida pela entrevista (S7)', () => {
    // 1. Apenas parcelamento com parcelasRestantes: null -> NÃO promete pendência de cobertura em itensInformarDepois
    const rSemAncora = criarRascunhoEntrevistaCompleta();
    rSemAncora.usaCartaoCredito = true;
    const cardSemAncora = criarCartaoRascunho(1);
    cardSemAncora.nome = 'Cartão A';
    cardSemAncora.modoValor = 'atual';
    cardSemAncora.faturaAtualCentavos = 50000;
    cardSemAncora.diaVencimento = 10;
    cardSemAncora.diaFechamento = 3;
    cardSemAncora.coberturaParcelamentos = 'a_conferir';
    cardSemAncora.parcelamentos = [
      { id: 'p-null', estabelecimento: 'Loja Sem Qtd', valorParcelaCentavos: 10000, parcelasRestantes: null },
    ];
    rSemAncora.cartoes = [cardSemAncora];
    const resumoSemAncora = resumirRascunhoEntrevista(rSemAncora);
    expect(
      resumoSemAncora.itensInformarDepois.some((it) => it.includes('já estão na fatura atual')),
    ).toBe(false);

    // 2. Parcelamento ancorado (parcelasRestantes: 3) com coberturaParcelamentos: 'a_conferir' -> aparece em contarPendenciasEntrevista e é resolvido em cobertura_fatura
    const rAncorado = criarRascunhoEntrevistaCompleta();
    rAncorado.contas[0].situacaoSaldo = 'positivo';
    rAncorado.contas[0].valorSaldoAbsolutoCentavos = 100000;
    rAncorado.tipoRenda = 'fixa';
    rAncorado.salarioLiquidoCentavos = 350000;
    rAncorado.diaCreditoSalario = 5;
    rAncorado.usaCartaoCredito = true;
    const cardAnc = criarCartaoRascunho(1);
    cardAnc.nome = 'Cartão B';
    cardAnc.modoValor = 'atual';
    cardAnc.faturaAtualCentavos = 80000;
    cardAnc.diaVencimento = 15;
    cardAnc.diaFechamento = 5;
    cardAnc.coberturaParcelamentos = 'a_conferir';
    cardAnc.parcelamentos = [
      { id: 'p-anc', estabelecimento: 'Ótica', valorParcelaCentavos: 12000, parcelasRestantes: 3 },
    ];
    rAncorado.cartoes = [cardAnc];

    const resumoAnc = resumirRascunhoEntrevista(rAncorado);
    expect(
      resumoAnc.itensInformarDepois.some((it) => it.includes('Se as parcelas do Cartão B já estão')),
    ).toBe(true);

    const estadoAnc = construirEstadoDaEntrevistaCompleta(rAncorado, { dataHoje: '2026-12-10' });
    const passos = gerarPassosEntrevista(estadoAnc);
    expect(passos.some((p) => p.tipo === 'cobertura_fatura' && p.cartaoId === cardAnc.id)).toBe(
      true,
    );
    expect(contarPendenciasEntrevista(estadoAnc)).toBe(1);

    const parcelasAConferir = listarParcelasObservadasAConferirNaFatura(
      estadoAnc.cartoes[0],
      '2026-12',
    );
    expect(parcelasAConferir).toHaveLength(1);
    expect(parcelasAConferir[0].estabelecimento).toBe('Ótica');

    const resolvido = aplicarRespostaCoberturaFaturaEmLote(
      estadoAnc,
      cardAnc.id,
      '2026-12',
      [],
      'incluida',
      parcelasAConferir.map((pa) => ({
        parcelamentoId: pa.parcelamentoId,
        numeroParcela: pa.numeroParcela,
      })),
    );
    expect(contarPendenciasEntrevista(resolvido)).toBe(0);
    expect(calcularFaturaMes(resolvido.cartoes[0], '2026-12').totalSelecionadoCentavos).toBe(80000);
  });

  it('cartão por média mensal não fabrica fatura vencida fantasma em meses anteriores ao início (A1)', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 200000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 400000;
    r.diaCreditoSalario = 30;

    const card = criarCartaoRascunho(1);
    card.nome = 'Cartão Média';
    card.modoValor = 'media';
    card.mediaMensalCentavos = 60000;
    card.diaVencimento = 10;
    card.mesVencimentoFaturaAtual = 'proximo_mes';
    r.usaCartaoCredito = true;
    r.cartoes = [card];

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });

    // Nov/2026 (prior to start) MUST NOT generate ghost overdue debt
    expect(calcularFaturaMes(estado.cartoes[0], '2026-11').saldoPendenteCentavos).toBe(0);
    expect(
      avaliarAlertasFinanceiros(estado, { dataCivil: '2026-12-18' }).ativos.some(
        (a) => a.regra === 'fatura_vencida_em_aberto',
      ),
    ).toBe(false);
    const hoje = calcularQuantoCabeGastarHoje(estado, '2026-12-18');
    expect(hoje.compromissosNoHorizonteCentavos).toBe(0);
    const fluxo13 = calcularFluxo13Semanas(estado, { dataHoje: '2026-12-18' });
    // Week 1 (Dec 18..24) must NOT have phantom Nov R$ 600 outflow!
    expect(fluxo13.semanas[0].saidasCentavos).toBe(0);
  });

  it('gastosMesAtualJaPagos com salário no fim do mês mantém saldo livre em dezembro e projeta salários no mês anterior (dez 30 -> jan, jan 30 -> fev, fev 28 -> mar)', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 80000; // R$ 800,00
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 500000; // R$ 5.000,00
    r.diaCreditoSalario = 30;
    r.gastosMesAtualJaPagos = true;
    r.categorias = r.categorias.map((c) => {
      if (c.id === 'contas') return { ...c, ativa: true, valorMensalCentavos: 50000 };
      if (c.id === 'alimentacao') return { ...c, ativa: true, valorMensalCentavos: 150000 };
      if (c.id === 'transporte') return { ...c, ativa: true, valorMensalCentavos: 50000 };
      return { ...c, ativa: false, valorMensalCentavos: 0 };
    });

    const card = criarCartaoRascunho(1);
    card.nome = 'Cartão Principal';
    card.modoValor = 'atual';
    card.mesVencimentoFaturaAtual = 'proximo_mes';
    card.faturaAtualCentavos = 180000;
    card.diaVencimento = 10;
    r.usaCartaoCredito = true;
    r.cartoes = [card];

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });

    expect(estado.folha?.primeiroMesFinanciado).toBe('2027-01');
    expect(estado.folha?.dataPrimeiroCreditoPrevisto).toBe('2026-12-30');
    expect(calcularDataCreditoSalarioCompetencia(estado.folha!, '2027-01')).toBe('2026-12-30');
    expect(calcularDataCreditoSalarioCompetencia(estado.folha!, '2027-02')).toBe('2027-01-30');
    expect(calcularDataCreditoSalarioCompetencia(estado.folha!, '2027-03')).toBe('2027-02-28');

    // No phantom current-month deduction before Dec 30 salary!
    const hoje = calcularQuantoCabeGastarHoje(estado, '2026-12-18');
    expect(hoje.proximaEntradaSalarialData).toBe('2026-12-30');
    expect(hoje.orcamentoEssencialRestanteCentavos).toBe(0);
    expect(hoje.menorSaldoProjetadoCentavos).toBe(80000);
    expect(hoje.disponivelParaExtrasHojeCentavos).toBe(80000);

    // 13-week forecast: Week 1 (Dec 18..24) must have zero phantom December outflows,
    // and Jan 30 salary must credit Feb cleanly!
    const fluxo13 = calcularFluxo13Semanas(estado, { dataHoje: '2026-12-18' });
    expect(fluxo13.semanas[0].saidasCentavos).toBe(0);
    expect(fluxo13.semanas[0].minimoDiarioCentavos).toBe(80000);
    // Week 2 (Dec 25..31) receives Dec 30 salary (+R$ 5.000)
    expect(fluxo13.semanas[1].entradasCentavos).toBe(500000);
    // Week 7 (Jan 29..Feb 4) receives Jan 30 salary (+R$ 5.000)
    expect(fluxo13.semanas[6].entradasCentavos).toBe(500000);

    // Reserve capacity over next 30 days (Dec 18 -> Jan 17) sees Dec 30 salary and Jan 10 invoice cleanly
    const res30 = calcularValorQueCabeReservarAgora(estado, '2026-12-18');
    expect(res30.completo).toBe(true);
    expect(res30.valorCentavos).toBe(80000);
  });

  it('atualizarCicloSalarioEPrimeiroMes alterna mesAtualJaPago com ida e volta limpa e respeita dia de salário no início do mês', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 80000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 500000;
    r.diaCreditoSalario = 30;
    r.gastosMesAtualJaPagos = false;
    r.categorias = r.categorias.map((c) =>
      c.id === 'alimentacao'
        ? { ...c, ativa: true, valorMensalCentavos: 250000 }
        : { ...c, ativa: false, valorMensalCentavos: 0 },
    );

    const estadoInicial = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });
    expect(calcularQuantoCabeGastarHoje(estadoInicial, '2026-12-18').menorSaldoProjetadoCentavos).toBe(
      -170000,
    );

    // 1-click flip: December already paid -> balance becomes +R$ 800,00
    const estadoJaPago = atualizarCicloSalarioEPrimeiroMes(estadoInicial, {
      mesAtualJaPago: true,
    });
    expect(estadoJaPago.folha?.primeiroMesFinanciado).toBe('2027-01');
    expect(estadoJaPago.folha?.dataPrimeiroCreditoPrevisto).toBe('2026-12-30');
    expect(estadoJaPago.movimentos.some((m) => m.id === 'mov-salario-ciclo:2027-01')).toBe(true);
    expect(calcularQuantoCabeGastarHoje(estadoJaPago, '2026-12-18').menorSaldoProjetadoCentavos).toBe(
      80000,
    );

    // Changing salary day to early-month (day 5) on Dec 18 -> first credit lands Jan 5 (same month as 2027-01, no -1 shift!)
    const estadoDia5 = atualizarCicloSalarioEPrimeiroMes(estadoJaPago, {
      diaHabitualCredito: 5,
      mesAtualJaPago: true,
    });
    expect(estadoDia5.folha?.dataPrimeiroCreditoPrevisto).toBe('2027-01-05');
    expect(calcularDataCreditoSalarioCompetencia(estadoDia5.folha!, '2027-02')).toBe('2027-02-05');

    // Flipping back to current month removes auto-managed salary prediction cleanly
    const estadoVoltou = atualizarCicloSalarioEPrimeiroMes(estadoDia5, {
      mesAtualJaPago: false,
    });
    expect(estadoVoltou.folha?.primeiroMesFinanciado).toBe('2026-12');
    expect(estadoVoltou.folha?.dataPrimeiroCreditoPrevisto).toBeNull();
    expect(estadoVoltou.movimentos.some((m) => m.id.startsWith('mov-salario-ciclo:'))).toBe(false);
  });

  it('registrarCompraCartao marca incluidaNaReferencia apenas na 1ª parcela (nunca nas parcelas futuras)', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].valorSaldoAbsolutoCentavos = 100000;
    const card = criarCartaoRascunho(1);
    card.nome = 'Cartão Teste';
    card.modoValor = 'atual';
    card.faturaAtualCentavos = 50000;
    card.diaVencimento = 10;
    r.usaCartaoCredito = true;
    r.cartoes = [card];

    const base = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });
    const { estado } = registrarCompraCartao(base, {
      cartaoId: base.cartoes[0].id,
      descricao: 'Compra parcelada 4x',
      categoriaId: null,
      dataCompra: '2026-12-18',
      valorTotalCentavos: 40000,
      quantidadeParcelas: 4,
      primeiroMesVencimento: '2026-12',
      incluidaNaReferencia: true,
    });

    const compra = estado.cartoes[0].compras[0];
    expect(compra.parcelas).toHaveLength(4);
    expect(compra.parcelas[0].incluidaNaReferencia).toBe(true);
    expect(compra.parcelas[1].incluidaNaReferencia).toBe(false);
    expect(compra.parcelas[2].incluidaNaReferencia).toBe(false);
    expect(compra.parcelas[3].incluidaNaReferencia).toBe(false);
  });

  it('preserva rollover de fim de mês ao editar dia no mês seguinte, preserva dataPrimeiroCreditoPrevisto importada e remove movimento legado ao limpar dia (Auditoria #1)', () => {
    // 1. Setup rollover on Dec 18 -> Jan 2027 funded by Dec 30 salary
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].valorSaldoAbsolutoCentavos = 100000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 500000;
    r.diaCreditoSalario = 30;
    r.gastosMesAtualJaPagos = true;
    const baseDez = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });

    // Advance calendar to Jan 15 (compHoje === primeiroMesFinanciado === '2027-01') and edit day 30 -> 28
    const emJan = { ...baseDez, dataReferenciaHoje: '2027-01-15' };
    const editadoJan = atualizarCicloSalarioEPrimeiroMes(emJan, {
      diaHabitualCredito: 28,
      mesAtualJaPago: false,
    });
    expect(editadoJan.folha?.primeiroMesFinanciado).toBe('2027-01');
    expect(editadoJan.folha?.dataPrimeiroCreditoPrevisto).toBe('2026-12-28');
    // Rollover MUST stay active: Feb salary falls on Jan 28!
    expect(calcularDataCreditoSalarioCompetencia(editadoJan.folha!, '2027-02')).toBe('2027-01-28');

    // 2. Imported plan with diaHabitualCredito: null & dataPrimeiroCreditoPrevisto: '2030-12-29' + mov-salario-2031-01
    const importado = {
      ...baseDez,
      dataReferenciaHoje: '2030-12-15',
      folha: {
        ...baseDez.folha!,
        primeiroMesFinanciado: '2031-01',
        dataPrimeiroCreditoPrevisto: '2030-12-29',
        diaHabitualCredito: null,
      },
      ajudaMensal: {
        valorCentavos: 50000,
        aPartirDe: '2031-01',
        diaCredito: null,
        ativa: true,
      },
      movimentos: [
        {
          ...baseDez.movimentos[0],
          id: 'mov-salario-2031-01',
          chaveOcorrencia: 'salario:2031-01',
          dataOcorrencia: '2030-12-29',
          dataVencimento: '2030-12-29',
          mesFinanciado: '2031-01',
        },
      ],
    };

    // Editing only diaAjuda without touching null diaHabitualCredito MUST preserve dataPrimeiroCreditoPrevisto!
    const aposAjuda = atualizarCicloSalarioEPrimeiroMes(importado, {
      diaHabitualCredito: null,
      diaAjuda: 10,
    });
    expect(aposAjuda.folha?.dataPrimeiroCreditoPrevisto).toBe('2030-12-29');
    expect(aposAjuda.ajudaMensal?.diaCredito).toBe(10);

    // Setting day 29 and then explicitly clearing it to null MUST remove legacy mov-salario-2031-01!
    const comDia29 = atualizarCicloSalarioEPrimeiroMes(aposAjuda, { diaHabitualCredito: 29 });
    expect(comDia29.folha?.diaHabitualCredito).toBe(29);
    const aposLimparDia = atualizarCicloSalarioEPrimeiroMes(comDia29, { diaHabitualCredito: null });
    expect(aposLimparDia.folha?.dataPrimeiroCreditoPrevisto).toBeNull();
    expect(aposLimparDia.movimentos.some((m) => m.id === 'mov-salario-2031-01')).toBe(false);
  });

  it('calcularQuantoCabeGastarHoje avança para próximo salário quando salário de jan/2027 é confirmado antecipadamente (Auditoria #2)', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].valorSaldoAbsolutoCentavos = 50000;
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 500000;
    r.diaCreditoSalario = 30;
    r.gastosMesAtualJaPagos = true;
    const card = criarCartaoRascunho(1);
    card.nome = 'Cartão Principal';
    card.modoValor = 'atual';
    card.mesVencimentoFaturaAtual = 'proximo_mes';
    card.faturaAtualCentavos = 200000;
    card.diaVencimento = 10;
    r.usaCartaoCredito = true;
    r.cartoes = [card];

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });
    // Confirm Dec 30 salary 2 days early (on Dec 28)
    const confirmadoAntecipado = {
      ...estado,
      dataReferenciaHoje: '2026-12-28',
      movimentos: estado.movimentos.map((m) =>
        m.chaveOcorrencia === 'salario:2027-01'
          ? {
              ...m,
              estado: 'confirmado' as const,
              valorRealizadoCentavos: 500000,
              dataPagamento: '2026-12-28',
            }
          : m,
      ),
    };

    const hoje = calcularQuantoCabeGastarHoje(confirmadoAntecipado, '2026-12-28');
    // Next salary MUST advance to Jan 30 (for Feb), NOT stay stuck on Dec 30!
    expect(hoje.proximaEntradaSalarialData).toBe('2027-01-30');
    // And the Jan 10 R$ 2.000 card invoice MUST be protected inside the horizon!
    expect(hoje.compromissosNoHorizonteCentavos).toBeGreaterThanOrEqual(200000);
  });

  it('sem renda fixa principal (folha null), gastosMesAtualJaPagos não dessincroniza ajudaMensal das despesas do mês atual (Auditoria #3)', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].valorSaldoAbsolutoCentavos = 100000;
    r.tipoRenda = 'nenhuma';
    r.salarioLiquidoCentavos = 0;
    r.temAjudaMensal = true;
    r.valorAjudaMensalCentavos = 80000;
    r.gastosMesAtualJaPagos = true;

    const estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });
    expect(estado.folha).toBeNull();
    // ajudaMensal stays aligned with current month when folha is null
    expect(estado.ajudaMensal?.aPartirDe).toBe('2026-12');
  });

  it('marcarCategoriaJaPagaNoMes e marcarTodasCategoriasJaPagasNoMes liberam saldo de hoje e 13 semanas sem debitar conta nem afetar o mês seguinte nem gerar alerta falso de envelope', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 90000; // R$ 900,00
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 500000; // R$ 5.000,00
    r.diaCreditoSalario = 30;
    r.gastosMesAtualJaPagos = false;
    r.categorias = r.categorias.map((c) => {
      if (c.id === 'contas') return { ...c, ativa: true, valorMensalCentavos: 50000 };
      if (c.id === 'alimentacao') return { ...c, ativa: true, valorMensalCentavos: 150000 };
      if (c.id === 'outros') return { ...c, ativa: true, valorMensalCentavos: 30000, flexivelSemanal: true };
      return { ...c, ativa: false, valorMensalCentavos: 0 };
    });

    const base = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });
    // Before marking paid: 900 - (500 + 1500) = -1100
    expect(calcularQuantoCabeGastarHoje(base, '2026-12-18').menorSaldoProjetadoCentavos).toBe(-110000);

    // Mark 'contas' (R$ 500) as already paid in 2026-12 without debiting bank balance
    const aposContas = marcarCategoriaJaPagaNoMes(base, 'contas', '2026-12', true);
    expect(calcularSaldosContas(aposContas).saldoOperacionalRealCentavos).toBe(90000); // untouched!
    expect(calcularQuantoCabeGastarHoje(aposContas, '2026-12-18').menorSaldoProjetadoCentavos).toBe(-60000);

    // Next month (2027-01) MUST still keep 'contas' planned at R$ 500!
    const janPrev = calcularPrevisaoMensal(aposContas, '2027-01', 0);
    const janContas = janPrev.categoriasDetalhe.find((c) => c.categoriaId === 'contas');
    expect(janContas?.jaPagoSemDebito).toBe(false);
    expect(janContas?.restanteCentavos).toBe(50000);

    // Mark all remaining categories of 2026-12 as already paid
    const aposTodas = marcarTodasCategoriasJaPagasNoMes(aposContas, '2026-12', true);
    expect(calcularSaldosContas(aposTodas).saldoOperacionalRealCentavos).toBe(90000);
    const hojeLivre = calcularQuantoCabeGastarHoje(aposTodas, '2026-12-18');
    expect(hojeLivre.orcamentoEssencialRestanteCentavos).toBe(0);
    expect(hojeLivre.menorSaldoProjetadoCentavos).toBe(90000);
    expect(hojeLivre.disponivelParaExtrasHojeCentavos).toBe(90000);

    // 13-week forecast Week 1 has zero phantom December category outflows
    const fluxo13 = calcularFluxo13Semanas(aposTodas, { dataHoje: '2026-12-18' });
    expect(fluxo13.semanas[0].saidasCentavos).toBe(0);

    // Flexible category marked already paid MUST NOT trigger false "envelope_perto_teto" alert!
    const alertas = avaliarAlertasFinanceiros(aposTodas, { dataCivil: '2026-12-18' });
    expect(alertas.ativos.some((a) => a.regra === 'envelope_perto_teto')).toBe(false);

    // Unmarking restores original state cleanly
    const desmarcado = marcarTodasCategoriasJaPagasNoMes(aposTodas, '2026-12', false);
    expect(calcularQuantoCabeGastarHoje(desmarcado, '2026-12-18').menorSaldoProjetadoCentavos).toBe(-110000);

    // Category already 100% paid via real statement movement MUST NOT be marked as jaPagoSemDebito by batch action
    const comMoradiaPagaNoExtrato = registrarMovimentoCaixa(base, {
      tipo: 'saida',
      descricao: 'Contas da casa',
      contaId: 'principal',
      categoriaId: 'contas',
      meioPagamento: 'pix',
      estadoInicial: 'confirmado',
      valorCentavos: 50000,
      data: '2026-12-18',
      mesFinanciado: '2026-12',
    }).estado;
    const aposBatch = marcarTodasCategoriasJaPagasNoMes(comMoradiaPagaNoExtrato, '2026-12', true);
    const catContasBatch = aposBatch.categorias.find((c) => c.id === 'contas');
    const catAlimBatch = aposBatch.categorias.find((c) => c.id === 'alimentacao');
    expect(catContasBatch?.mesesJaPagosSemDebito ?? []).not.toContain('2026-12');
    expect(catAlimBatch?.mesesJaPagosSemDebito ?? []).toContain('2026-12');
  });

  it('calcularProspeccaoCompetencia encadeia saldo com salário de 30/12 em jan/2027 e evolui faturas, parcelas e saldo mês a mês até meses distantes (fev, mar, ago)', () => {
    const r = criarRascunhoEntrevistaCompleta();
    r.contas[0].situacaoSaldo = 'positivo';
    r.contas[0].valorSaldoAbsolutoCentavos = 80000; // R$ 800,00
    r.tipoRenda = 'fixa';
    r.salarioLiquidoCentavos = 500000; // R$ 5.000,00
    r.diaCreditoSalario = 30;
    r.gastosMesAtualJaPagos = true; // primeiroMesFinanciado = 2027-01, salary lands 2026-12-30
    r.categorias = r.categorias.map((c) => {
      if (c.id === 'alimentacao') return { ...c, ativa: true, valorMensalCentavos: 150000 };
      if (c.id === 'contas') return { ...c, ativa: true, valorMensalCentavos: 50000 };
      return { ...c, ativa: false, valorMensalCentavos: 0 };
    });

    const card = criarCartaoRascunho(1);
    card.nome = 'Cartão Principal';
    card.modoValor = 'atual';
    card.mesVencimentoFaturaAtual = 'proximo_mes';
    card.faturaAtualCentavos = 450000; // R$ 4.500 in Jan/2027
    card.diaVencimento = 10;
    card.coberturaAssinaturas = 'incluida';
    card.assinaturas = [{ id: 'a1', nome: 'Streaming', valorCentavos: 20000 }]; // R$ 200/mo
    r.usaCartaoCredito = true;
    r.cartoes = [card];

    let estado = construirEstadoDaEntrevistaCompleta(r, { dataHoje: '2026-12-18' });
    // Add a 2x installment starting in 2027-01 (already inside Jan bank total -> Feb has R$ 300, Mar has R$ 0!)
    estado = registrarCompraCartao(estado, {
      cartaoId: estado.cartoes[0].id,
      descricao: 'Compra 2x',
      categoriaId: null,
      dataCompra: '2026-12-18',
      valorTotalCentavos: 60000,
      quantidadeParcelas: 2,
      primeiroMesVencimento: '2027-01',
      incluidaNaReferencia: true,
    }).estado;

    // 1. Jan/2027: saldoAbertura = 800, entradas = 5.000 (on Dec 30) -> saldoComEntradas = 5.800!
    //    saidas = 4.500 (card) + 2.000 (categories) = 6.500 -> saldoFinal = -700!
    const jan = calcularProspeccaoCompetencia(estado, '2027-01');
    expect(jan.ehMesFuturo).toBe(true);
    expect(jan.indiceNaProjecao).toBe(0);
    expect(jan.saldoAberturaCentavos).toBe(80000);
    expect(jan.entradasMesCentavos).toBe(500000);
    expect(jan.saldoComEntradasCentavos).toBe(580000);
    expect(jan.dataEntradaSalario).toBe('2026-12-30');
    expect(jan.totalSaidasMesCentavos).toBe(650000);
    expect(jan.saldoFinalProjetadoCentavos).toBe(-70000);
    expect(jan.possuiCartaoParcialSemMedia).toBe(false);

    // 2. Feb/2027: chains from Jan (-700) + Feb salary (5.000 on Jan 30) -> saldoComEntradas = +4.300!
    //    Card has R$ 200 subscription + R$ 300 installment 2/2 = R$ 500; categories = R$ 2.000 -> totalSaidas = 2.500 -> saldoFinal = +1.800!
    const fev = calcularProspeccaoCompetencia(estado, '2027-02');
    expect(fev.indiceNaProjecao).toBe(1);
    expect(fev.saldoAberturaCentavos).toBe(-70000);
    expect(fev.saldoComEntradasCentavos).toBe(430000);
    expect(fev.dataEntradaSalario).toBe('2027-01-30');
    expect(fev.faturasMesCentavos).toBe(50000);
    expect(fev.gastosMensaisCentavos).toBe(200000);
    expect(fev.saldoFinalProjetadoCentavos).toBe(180000);
    expect(fev.possuiCartaoParcialSemMedia).toBe(true);

    // 3. Mar/2027: installment ended! Card drops from R$ 500 -> R$ 200 (subscription only), salary lands Feb 28!
    const mar = calcularProspeccaoCompetencia(estado, '2027-03');
    expect(mar.saldoAberturaCentavos).toBe(180000);
    expect(mar.saldoComEntradasCentavos).toBe(680000);
    expect(mar.dataEntradaSalario).toBe('2027-02-28');
    expect(mar.faturasMesCentavos).toBe(20000);
    expect(mar.saldoFinalProjetadoCentavos).toBe(460000);

    // 4. Distant month > 6 months ahead (2027-08) works without falling back to month 0!
    const ago = calcularProspeccaoCompetencia(estado, '2027-08');
    expect(ago.competencia).toBe('2027-08');
    expect(ago.indiceNaProjecao).toBe(7);
    expect(ago.saldoFinalProjetadoCentavos).toBeGreaterThan(mar.saldoFinalProjetadoCentavos);

    // 5. Beyond 24 months (e.g. month 26 = 2029-02) still chains cleanly without skipping intermediate months!
    const mes26 = calcularProspeccaoCompetencia(estado, '2029-02');
    expect(mes26.competencia).toBe('2029-02');
    expect(mes26.indiceNaProjecao).toBe(25);
    expect(mes26.saldoAberturaCentavos + mes26.entradasMesCentavos - mes26.totalSaidasMesCentavos).toBe(
      mes26.saldoFinalProjetadoCentavos,
    );

    // 6. When rollover salary (salario:2027-01) is confirmed early in 2026-12 and user views 2026-12,
    //    equation saldoAbertura + entradas - totalSaidas === saldoFinal holds with ZERO double counting!
    const comSalConfirmado = {
      ...estado,
      movimentos: estado.movimentos.map((m) =>
        m.chaveOcorrencia === 'salario:2027-01'
          ? { ...m, estado: 'confirmado' as const, valorRealizadoCentavos: 500000, dataPagamento: '2026-12-29' }
          : m,
      ),
    };
    const dezPre = calcularProspeccaoCompetencia(comSalConfirmado, '2026-12');
    expect(dezPre.saldoAberturaCentavos).toBe(80000);
    expect(dezPre.entradasMesCentavos).toBe(0);
    expect(dezPre.saldoComEntradasCentavos).toBe(80000);
    expect(dezPre.saldoFinalProjetadoCentavos).toBe(80000);

    // 7. Strictly past month prior to compHoje (2026-11) does NOT inject today's balance as opening balance
    const novPassado = calcularProspeccaoCompetencia(estado, '2026-11');
    expect(novPassado.saldoAberturaCentavos).toBe(0);
  });
});
