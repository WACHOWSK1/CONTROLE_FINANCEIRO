import { describe, it, expect } from 'vitest';
import {
  construirEstadoDaEntrevistaCompleta,
  criarCartaoRascunho,
  criarRascunhoEntrevistaCompleta,
  resumirRascunhoEntrevista,
} from './fullInterview';
import { calcularQuantoCabeGastarHoje, calcularSaldosContas } from './cashflow';
import { calcularFaturaMes } from './cards';
import { avaliarAlertasFinanceiros } from './alerts';
import {
  marcarFaturaJaPagaSemDebitarSaldo,
  reabrirFaturaCartao,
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
});
