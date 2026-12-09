import { describe, it, expect } from 'vitest';
import {
  construirEstadoDaEntrevistaCompleta,
  criarCartaoRascunho,
  criarRascunhoEntrevistaCompleta,
  resumirRascunhoEntrevista,
} from './fullInterview';
import { calcularSaldosContas } from './cashflow';
import { contarPendenciasEntrevista } from './interview';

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
});
