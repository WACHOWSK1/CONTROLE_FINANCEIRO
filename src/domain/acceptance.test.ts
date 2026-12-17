import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { PLANO_DEMONSTRACAO_FICTICIO, criarEstadoVazio } from './demoData';
import {
  analisarImportacaoInicial,
  aplicarImportacaoInicial,
  criarBackupCompleto,
  validarArquivoInicial,
  validarBackupCompleto,
} from './importer';
import {
  calcularEnvelopeSemanal,
  calcularProjecaoMultiMeses,
  calcularProvisaoAnual,
  calcularQuantoCabeGastarHoje,
  calcularRendaExtra,
  calcularSaldosContas,
  calcularVirada,
  simularCompraCabeComprar,
} from './cashflow';
import { calcularFaturaMes, gerarCronogramaParcelamentoObservado } from './cards';
import { simularEmprestimoPrice, simularFolhaComNovaParcela, compararPropostasConsignado } from './loans';
import {
  adicionarOuAtualizarRendaExtra,
  adicionarProvisaoAnual,
  atualizarReferenciaFatura,
  cancelarOuExcluirMovimento,
  confirmarAncoraParcelamentoObservado,
  confirmarMovimentoPrevisto,
  confirmarRecebimentoRendaExtra,
  definirCoberturaRecorrenciaMes,
  debitarEncargosPendentesNoExtrato,
  detalharGrupoAssinaturas,
  editarDataMovimento,
  editarRecorrenciaOuTrocarCartao,
  fecharFaturaCartao,
  pagarDespesaComProvisao,
  pagarFaturaCartao,
  pausarRecorrenciaAPartirDe,
  registrarCompraCartao,
  registrarMovimentoCaixa,
  transferirEntreContas,
  vincularValorRealRecorrenciaMes,
} from './actions';
import { distribuirParcelas, mascararTextoSePrivado, parseBRLParaCentavos } from './money';
import {
  aplicarPreferenciasPainel,
  aplicarRespostaAjudaDezembro,
  aplicarRespostaCoberturaFaturaEmLote,
  aplicarRespostaConsignado,
  aplicarRespostaDatasCartao,
  aplicarRespostaDatasRenda,
  aplicarRespostaEncargosConta,
  aplicarRespostaParcelamentos,
  aplicarRespostaPerfilRealidade,
  aplicarRespostaRecorrenciaSituacao,
  contarPendenciasEntrevista,
  gerarPassosEntrevista,
} from './interview';
import { gerarGuiaAssistenteLeigo } from './assistant';
import { apagarBase, carregarEstado, salvarEstado } from '../storage/db';
import type { ArquivoInicialPlano, EstadoApp } from './types';

function importarDemoLimpo(): EstadoApp {
  const validacao = validarArquivoInicial(PLANO_DEMONSTRACAO_FICTICIO);
  expect(validacao.valido).toBe(true);
  if (!validacao.valido) throw new Error('Demo inválido');
  return aplicarImportacaoInicial(criarEstadoVazio(true), validacao.dados, { modoDemo: true })
    .estado;
}

describe('Suíte completa dos 27 testes de aceitação (Briefing)', () => {
  beforeEach(async () => {
    await apagarBase(false);
    await apagarBase(true);
  });

  // =========================================================================
  // Caso 1. Primeira importação e idempotência
  // =========================================================================
  it('Caso 1: Primeira importação cria saldo −600,00, 1 previsão de 13º, folha de referência sem crédito e 3 cartões; repetição é idempotente', () => {
    const estado1 = importarDemoLimpo();
    const saldos = calcularSaldosContas(estado1);

    expect(saldos.saldoOperacionalRealCentavos).toBe(-60000);
    expect(estado1.cartoes).toHaveLength(3);
    expect(estado1.folha?.competenciaReferencia).toBe('2030-11');

    // Reference payroll does NOT create a statement credit
    const creditosRef = estado1.movimentos.filter((m) => m.mesFinanciado === '2030-11');
    expect(creditosRef).toHaveLength(0);

    // Exactly 1 prediction of 13º
    const decimo = estado1.movimentos.filter((m) => m.chaveOcorrencia === 'decimo-terceiro:2030-12');
    expect(decimo).toHaveLength(1);
    expect(decimo[0].estado).toBe('previsto');
    expect(decimo[0].valorPrevistoCentavos).toBe(150000);

    // Repeat identical import -> strictly idempotent
    const { estado: estado2, analise } = aplicarImportacaoInicial(
      estado1,
      PLANO_DEMONSTRACAO_FICTICIO,
    );
    expect(analise.tipo).toBe('identica_idempotente');
    expect(estado2.movimentos).toHaveLength(estado1.movimentos.length);
    expect(estado2.cartoes).toHaveLength(3);
    expect(calcularSaldosContas(estado2).saldoOperacionalRealCentavos).toBe(-60000);
  });

  // =========================================================================
  // Caso 2. Virada
  // =========================================================================
  it('Caso 2: Virada confirma 1.500,00 + 3.000,00 − 200,00 -> saldo 3.700,00 (3.000,00 financia janeiro) e caixa de transição 700,00; ajuda incerta fora', () => {
    let estado = importarDemoLimpo();
    const movDecimo = estado.movimentos.find((m) => m.chaveOcorrencia === 'decimo-terceiro:2030-12')!;
    const movSalario = estado.movimentos.find((m) => m.chaveOcorrencia === 'salario:2031-01')!;
    const movDespDez = estado.movimentos.find((m) => m.chaveOcorrencia === 'despesas-restantes:2030-12')!;

    estado = confirmarMovimentoPrevisto(estado, movDecimo.id, 150000, '2030-12-16');
    estado = confirmarMovimentoPrevisto(estado, movSalario.id, 300000, '2030-12-29');
    estado = confirmarMovimentoPrevisto(estado, movDespDez.id, 20000, '2030-12-20');

    const saldos = calcularSaldosContas(estado);
    const virada = calcularVirada(estado);

    expect(saldos.saldoOperacionalRealCentavos).toBe(370000);
    expect(virada.salarioReservadoProximoMesCentavos).toBe(300000);
    expect(virada.caixaTransicaoCentavos).toBe(70000);
    expect(virada.ajudaDezembroIndefinida).toBe(true);
  });

  // =========================================================================
  // Caso 3. Previsão mensal (Janeiro e Fevereiro)
  // =========================================================================
  it('Caso 3: Previsão mensal sem cortes -> Jan (3.200 rec, 1.850 fora, 1.400 faturas, res −50, acum 650) e Fev (res +450, acum 1.100)', () => {
    const estado = importarDemoLimpo();
    const { virada, meses } = calcularProjecaoMultiMeses(estado, 3);

    expect(virada.caixaTransicaoCentavos).toBe(70000);

    const jan = meses[0];
    expect(jan.competencia).toBe('2031-01');
    expect(jan.receitasPrevistasCentavos).toBe(320000);
    expect(jan.despesasForaCartoesPrevistasCentavos).toBe(185000);
    expect(jan.faturasCartoesPrevistasCentavos).toBe(140000);
    expect(jan.resultadoMesCentavos).toBe(-5000);
    expect(jan.caixaAcumuladoCentavos).toBe(65000);

    const fev = meses[1];
    expect(fev.competencia).toBe('2031-02');
    expect(fev.faturasCartoesPrevistasCentavos).toBe(90000);
    expect(fev.resultadoMesCentavos).toBe(45000);
    expect(fev.caixaAcumuladoCentavos).toBe(110000);
  });

  // =========================================================================
  // Caso 4. Consignado em folha
  // =========================================================================
  it('Caso 4: Consignado exibe 650,00 e líquido 3.000,00; simular 600,00 sobe líquido hipotético a 3.050,00 (economia 50,00) sem alterar extrato', () => {
    const estado = importarDemoLimpo();
    const sim = simularFolhaComNovaParcela(estado.folha!, estado.consignado!.parcelaCentavos, 60000);

    expect(sim.parcelaAtualCentavos).toBe(65000);
    expect(sim.liquidoRealAtualCentavos).toBe(300000);
    expect(sim.liquidoHipoteticoCentavos).toBe(305000);
    expect(sim.economiaMensalCentavos).toBe(5000);
    // Real statement & payroll remain untouched
    expect(estado.folha!.liquidoCreditadoCentavos).toBe(300000);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(-60000);
  });

  // =========================================================================
  // Caso 5. Renda incerta
  // =========================================================================
  it('Caso 5: Desligar ajuda de janeiro no cenário leva resultado de −50,00 a −250,00 mantendo base e saldo real inalterados', () => {
    const estado = importarDemoLimpo();
    const base = calcularProjecaoMultiMeses(estado, 2);
    const semAjuda = calcularProjecaoMultiMeses(estado, 2, { incluirAjudaMensal: false });

    expect(base.meses[0].resultadoMesCentavos).toBe(-5000);
    expect(semAjuda.meses[0].resultadoMesCentavos).toBe(-25000);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(-60000);
  });

  // =========================================================================
  // Caso 6. Datas e períodos incompletos
  // =========================================================================
  it('Caso 6: Sem datas dos cartões lista eventos sem data; Março sem fatura C1 avisa "Falta a fatura do Cartão 1" e não declara folga diária segura', () => {
    const estado = importarDemoLimpo();
    const hoje = calcularQuantoCabeGastarHoje(estado);
    const { meses } = calcularProjecaoMultiMeses(estado, 3);
    const mar = meses[2];

    expect(hoje.conclusivo).toBe(false);
    expect(hoje.eventosSemData.length).toBeGreaterThan(0);
    expect(hoje.pendenciasBloqueantes.some((p) => p.includes('Cartão 1'))).toBe(true);

    expect(mar.competencia).toBe('2031-03');
    expect(mar.incompleto).toBe(true);
    expect(mar.motivosIncompletos).toContain('Falta a fatura do Cartão 1');
  });

  // =========================================================================
  // Caso 7. Parcelas e centavos
  // =========================================================================
  it('Caso 7: Dividir 100,00 em 3x a partir de março -> 33,34 / 33,33 / 33,33 e caixa no dia da compra igual', () => {
    const parcelas = distribuirParcelas(10000, 3);
    expect(parcelas).toEqual([3334, 3333, 3333]);
    expect(parcelas.reduce((a, b) => a + b, 0)).toBe(10000);

    const estadoAntes = importarDemoLimpo();
    const saldoAntes = calcularSaldosContas(estadoAntes).saldoOperacionalRealCentavos;
    const { estado: estadoDepois } = registrarCompraCartao(estadoAntes, {
      cartaoId: 'c1',
      descricao: 'Compra teste',
      categoriaId: 'outros',
      dataCompra: '2030-12-08',
      valorTotalCentavos: 10000,
      quantidadeParcelas: 3,
      primeiroMesVencimento: '2031-03',
    });

    expect(calcularSaldosContas(estadoDepois).saldoOperacionalRealCentavos).toBe(saldoAntes);
    const c1 = estadoDepois.cartoes.find((c) => c.id === 'c1')!;
    expect(c1.compras[0].parcelas.map((p) => [p.mesVencimento, p.valorCentavos])).toEqual([
      ['2031-03', 3334],
      ['2031-04', 3333],
      ['2031-05', 3333],
    ]);
  });

  // =========================================================================
  // Caso 8. Âncora de fatura
  // =========================================================================
  it('Caso 8: Referência 400,00 + detalhada 70,00 (400) + nova 30,00 (430) -> fechamento 425,00 substitui total com diferença −5,00 e sem débito de caixa', () => {
    let estado = criarEstadoVazio();
    estado.contas = [
      {
        id: 'principal',
        nome: 'Conta',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 100000,
        dataBaseSaldo: '2031-01-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão A',
        diaFechamento: 25,
        diaVencimento: 5,
        limiteTotalCentavos: null,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: null,
        coberturaPadraoRecorrencias: 'incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [
          {
            mesVencimento: '2031-02',
            totalReferenciaCentavos: 40000,
            dataConferenciaReferencia: '2031-01-10',
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          },
        ],
        compras: [],
        pagamentos: [],
      },
    ];

    // Detail included purchase of 70,00
    estado = registrarCompraCartao(estado, {
      cartaoId: 'c1',
      descricao: 'Compra incluída',
      categoriaId: null,
      dataCompra: '2031-01-05',
      valorTotalCentavos: 7000,
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2031-02',
      incluidaNaReferencia: true,
    }).estado;
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').totalPrudenteCentavos).toBe(40000);

    // Add new purchase of 30,00 outside reference
    estado = registrarCompraCartao(estado, {
      cartaoId: 'c1',
      descricao: 'Compra nova',
      categoriaId: null,
      dataCompra: '2031-01-12',
      valorTotalCentavos: 3000,
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2031-02',
      incluidaNaReferencia: false,
    }).estado;
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').totalPrudenteCentavos).toBe(43000);

    // Confirm closing of 425,00 -> replaces total, shows -5,00 divergence, no cash debit
    estado = fecharFaturaCartao(estado, 'c1', '2031-02', 42500, '2031-01-25');
    const resumo = calcularFaturaMes(estado.cartoes[0], '2031-02');
    expect(resumo.totalPrudenteCentavos).toBe(42500);
    expect(resumo.divergenciaFechamentoCentavos).toBe(-500);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(100000);
  });

  // =========================================================================
  // Caso 9. Média substituída
  // =========================================================================
  it('Caso 9: Média 200,00 -> itens 120 (prev 200), itens 240 (prev 240) -> fechamento 150,00 substitui com divergência sem somar 200', () => {
    let estado = criarEstadoVazio();
    estado.cartoes = [
      {
        id: 'c2',
        nome: 'Cartão Média',
        diaFechamento: 20,
        diaVencimento: 1,
        limiteTotalCentavos: null,
        mediaMensalCentavos: 20000,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: null,
        coberturaPadraoRecorrencias: 'media_total',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];

    estado = registrarCompraCartao(estado, {
      cartaoId: 'c2',
      descricao: 'Item 1',
      categoriaId: null,
      dataCompra: '2031-01-05',
      valorTotalCentavos: 12000,
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2031-02',
    }).estado;
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').totalPrudenteCentavos).toBe(20000);

    estado = registrarCompraCartao(estado, {
      cartaoId: 'c2',
      descricao: 'Item 2',
      categoriaId: null,
      dataCompra: '2031-01-10',
      valorTotalCentavos: 12000,
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2031-02',
    }).estado;
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').totalPrudenteCentavos).toBe(24000);

    estado = fecharFaturaCartao(estado, 'c2', '2031-02', 15000);
    const resumo = calcularFaturaMes(estado.cartoes[0], '2031-02');
    expect(resumo.totalPrudenteCentavos).toBe(15000);
    expect(resumo.divergenciaFechamentoCentavos).toBe(-9000);
  });

  // =========================================================================
  // Caso 10. Pagamento parcial e estorno
  // =========================================================================
  it('Caso 10: Fatura 500 -> paga 300 (pendente 200) -> paga 200 (0); estorno 40 na seguinte compensa; reprocessar é idempotente', () => {
    let estado = criarEstadoVazio();
    estado.contas = [
      {
        id: 'principal',
        nome: 'Conta',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 100000,
        dataBaseSaldo: '2031-01-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão 1',
        diaFechamento: 25,
        diaVencimento: 5,
        limiteTotalCentavos: null,
        mediaMensalCentavos: 20000,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: null,
        coberturaPadraoRecorrencias: 'media_total',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];

    estado = fecharFaturaCartao(estado, 'c1', '2031-02', 50000);

    // Partial payment 300,00
    estado = pagarFaturaCartao(estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-02',
      contaId: 'principal',
      valorCentavos: 30000,
      dataPagamento: '2031-02-05',
      idempotencyKey: 'pag-1',
    }).estado;

    let resFev = calcularFaturaMes(estado.cartoes[0], '2031-02');
    expect(resFev.saldoPendenteCentavos).toBe(20000);
    expect(resFev.status).toBe('parcial');
    expect(resFev.encargosParcialPendentes).toBe(true);

    // Reprocess same event -> idempotent!
    const dup = pagarFaturaCartao(estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-02',
      contaId: 'principal',
      valorCentavos: 30000,
      dataPagamento: '2031-02-05',
      idempotencyKey: 'pag-1',
    });
    expect(dup.duplicado).toBe(true);
    estado = dup.estado;

    // Remaining 200,00
    estado = pagarFaturaCartao(estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-02',
      contaId: 'principal',
      valorCentavos: 20000,
      dataPagamento: '2031-02-10',
      idempotencyKey: 'pag-2',
    }).estado;

    resFev = calcularFaturaMes(estado.cartoes[0], '2031-02');
    expect(resFev.saldoPendenteCentavos).toBe(0);
    expect(resFev.status).toBe('paga');
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(50000);

    // Refund of 40,00 on next invoice (2031-03 with media 200,00 -> 160,00)
    estado = registrarCompraCartao(estado, {
      cartaoId: 'c1',
      descricao: 'Estorno loja',
      categoriaId: 'outros',
      dataCompra: '2031-02-12',
      valorTotalCentavos: 4000,
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2031-03',
      ehEstorno: true,
      idempotencyKey: 'estorno-1',
    }).estado;
    // Reprocessing refund with same idempotencyKey does not duplicate
    estado = registrarCompraCartao(estado, {
      cartaoId: 'c1',
      descricao: 'Estorno loja',
      categoriaId: 'outros',
      dataCompra: '2031-02-12',
      valorTotalCentavos: 4000,
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2031-03',
      ehEstorno: true,
      idempotencyKey: 'estorno-1',
    }).estado;

    const resMar = calcularFaturaMes(estado.cartoes[0], '2031-03');
    expect(resMar.subtotais.estornosCentavos).toBe(4000);
    expect(resMar.totalPrudenteCentavos).toBe(16000);
  });

  // =========================================================================
  // Caso 11. Calendário antes do salário
  // =========================================================================
  it('Caso 11: Saldo 100, conta 180 no dia 10, salário 1.000 no dia 12 -> dia 10 chega a −80 e disponível para extras hoje é 0', () => {
    const estado = criarEstadoVazio();
    estado.dataReferenciaHoje = '2031-03-05';
    estado.contas = [
      {
        id: 'principal',
        nome: 'Conta',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 10000,
        dataBaseSaldo: '2031-03-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estado.movimentos = [
      {
        id: 'conta-10',
        tipo: 'saida',
        descricao: 'Conta de energia',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 18000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2031-03-10',
        dataVencimento: '2031-03-10',
        dataPagamento: null,
        mesFinanciado: '2031-03',
        essencial: true,
        criadoEm: '2031-03-01T00:00:00Z',
      },
      {
        id: 'sal-12',
        chaveOcorrencia: 'salario:2031-04',
        tipo: 'entrada',
        descricao: 'Salário',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 100000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2031-03-12',
        dataVencimento: '2031-03-12',
        dataPagamento: null,
        mesFinanciado: '2031-04',
        criadoEm: '2031-03-01T00:00:00Z',
      },
    ];

    const res = calcularQuantoCabeGastarHoje(estado, '2031-03-05');
    expect(res.menorSaldoProjetadoCentavos).toBe(-8000);
    expect(res.primeiraDataCritica).toBe('2031-03-10');
    expect(res.disponivelParaExtrasHojeCentavos).toBe(0);
  });

  // =========================================================================
  // Caso 12. Envelope semanal
  // =========================================================================
  it('Caso 12: Envelope 300,00 com 15 dias -> 140,00 para 7 dias; últimos 3 dias não ultrapassa o restante', () => {
    const res15 = calcularEnvelopeSemanal(30000, 15, 100000);
    expect(res15.tetoSemanalSugeridoCentavos).toBe(14000);

    const res3 = calcularEnvelopeSemanal(8000, 3, 100000);
    expect(res3.tetoSemanalSugeridoCentavos).toBe(8000);
  });

  // =========================================================================
  // Caso 13. Reserva e provisão
  // =========================================================================
  it('Caso 13: Transferir 100 entre contas próprias mantém patrimônio; pagar 80 coberto por provisão de 80 consome uma só vez', () => {
    let estado = criarEstadoVazio();
    estado.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 50000,
        dataBaseSaldo: '2031-01-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
      {
        id: 'reserva',
        nome: 'Reserva',
        tipo: 'reserva',
        saldoInicialSemLimiteCentavos: 20000,
        dataBaseSaldo: '2031-01-01',
        incluirNoCaixaOperacional: false,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];

    const patAntes = calcularSaldosContas(estado).patrimonioAgregadoCentavos;
    estado = transferirEntreContas(estado, 'principal', 'reserva', 10000, '2031-01-10');
    const saldosTransf = calcularSaldosContas(estado);
    expect(saldosTransf.patrimonioAgregadoCentavos).toBe(patAntes);
    expect(saldosTransf.saldoOperacionalRealCentavos).toBe(40000);
    expect(saldosTransf.saldoReservaSeparadaCentavos).toBe(30000);

    // Provision-backed payment consumes 80,00 ONCE and releases provision
    estado = adicionarProvisaoAnual(estado, {
      nome: 'Taxa anual',
      custoEsperadoCentavos: 8000,
      reservadoCentavos: 8000,
      dataVencimento: '2031-01-15',
      mesVencimento: '2031-01',
      contaId: 'principal',
      categoriaId: null,
      ativa: true,
    });
    const provId = estado.provisoes[0].id;
    estado = pagarDespesaComProvisao(estado, provId, 8000, '2031-01-15');
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(32000);
    expect(estado.provisoes[0].liquidada).toBe(true);
    expect(estado.provisoes[0].reservadoCentavos).toBe(0);
  });

  // =========================================================================
  // Caso 14. Serviço extra
  // =========================================================================
  it('Caso 14: Serviço 300, custo 30, provisão 30, 4h -> líquido 240,00 e 60,00/h; sem receita realizada antes do pagamento', () => {
    let estado = criarEstadoVazio();
    estado.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 0,
        dataBaseSaldo: '2031-01-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estado = adicionarOuAtualizarRendaExtra(estado, {
      descricao: 'Aula avulsa',
      valorCombinadoCentavos: 30000,
      custoDirectoCentavos: 3000,
      provisaoTributosCentavos: 3000,
      taxaPlataformaCentavos: 0,
      horasTotais: 4,
      dataPrevistaPagamento: '2031-01-20',
      dataRecebimento: null,
      estado: 'combinado',
      custosJaRegistradosNoCaixa: false,
      observacao: null,
    });

    const calc = calcularRendaExtra(estado.rendasExtras[0]);
    expect(calc.liquidoCentavos).toBe(24000);
    expect(calc.ganhoPorHoraCentavos).toBe(6000);
    expect(calc.entraNoExtratoReal).toBe(false);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(0);

    // Upon confirming receipt, net 240,00 enters statement once
    estado = confirmarRecebimentoRendaExtra(estado, estado.rendasExtras[0].id, 'principal', '2031-01-20');
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(24000);
  });

  // =========================================================================
  // Caso 15. Empréstimo didático (Price 0% e 1% a.m.)
  // =========================================================================
  it('Caso 15: 1.200 em 12x a 0% + extra 50 -> 100 obrigatório, quita em 8 meses, total 1.200; a 1% a.m. -> 106,62 (±0,01) com última ajustada', () => {
    const simZero = simularEmprestimoPrice(120000, 0, 12, {
      extraMensalCentavos: 5000,
      mesInicioExtra: 1,
    });
    expect(simZero.prestacaoObrigatoriaCentavos).toBe(10000);
    expect(simZero.mesesAteQuitar).toBe(8);
    expect(simZero.totalNominalPagoCentavos).toBe(120000);
    expect(simZero.cronograma[simZero.cronograma.length - 1].saldoFinalCentavos).toBe(0);

    const simUmPorCento = simularEmprestimoPrice(120000, 100, 12);
    expect(Math.abs(simUmPorCento.prestacaoObrigatoriaCentavos - 10662)).toBeLessThanOrEqual(1);
    expect(simUmPorCento.mesesAteQuitar).toBe(12);
    expect(simUmPorCento.cronograma[11].saldoFinalCentavos).toBe(0);
  });

  // =========================================================================
  // Caso 16. Compromisso de compra ("Cabe comprar?")
  // =========================================================================
  it('Caso 16: Resultado +20 em abril + compra 90 em 3x (abr/mai/jun) -> abril passa a −10, lista mai/jun; cancelar preserva; confirmar registra 1 compra e 3 parcelas', () => {
    let estado = criarEstadoVazio();
    estado.dataReferenciaHoje = '2031-04-01';
    estado.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 0,
        dataBaseSaldo: '2031-04-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estado.folha = {
      competenciaReferencia: '2031-03',
      liquidoCreditadoCentavos: 102000,
      liquidoAntesConsignadoCentavos: 102000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2031-04',
      dataPrimeiroCreditoPrevisto: '2031-04-01',
      diaHabitualCredito: 1,
    };
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão Ref',
        diaFechamento: 25,
        diaVencimento: 5,
        limiteTotalCentavos: null,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: null,
        coberturaPadraoRecorrencias: 'incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [
          {
            mesVencimento: '2031-04',
            totalReferenciaCentavos: 100000,
            dataConferenciaReferencia: '2031-04-01',
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          },
          {
            mesVencimento: '2031-05',
            totalReferenciaCentavos: 50000,
            dataConferenciaReferencia: '2031-04-01',
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          },
          {
            mesVencimento: '2031-06',
            totalReferenciaCentavos: 50000,
            dataConferenciaReferencia: '2031-04-01',
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          },
        ],
        compras: [],
        pagamentos: [],
      },
    ];

    const sim = simularCompraCabeComprar(estado, {
      valorTotalCentavos: 9000,
      meioPagamento: 'credito',
      cartaoId: 'c1',
      quantidadeParcelas: 3,
      primeiroMesVencimento: '2031-04',
    });

    expect(sim.mesesAfetados.map((m) => m.competencia)).toEqual(['2031-04', '2031-05', '2031-06']);
    expect(sim.mesesAfetados[0].resultadoAntesCentavos).toBe(2000);
    expect(sim.mesesAfetados[0].resultadoDepoisCentavos).toBe(-1000);
    // Cancel simulation preserves original invoices untouched
    expect(estado.cartoes[0].compras).toHaveLength(0);

    // Confirming records exactly 1 purchase and 3 installments
    estado = registrarCompraCartao(estado, {
      cartaoId: 'c1',
      descricao: 'Compra simulada',
      categoriaId: null,
      dataCompra: '2031-04-02',
      valorTotalCentavos: 9000,
      quantidadeParcelas: 3,
      primeiroMesVencimento: '2031-04',
    }).estado;
    expect(estado.cartoes[0].compras).toHaveLength(1);
    expect(estado.cartoes[0].compras[0].parcelas).toHaveLength(3);
  });

  // =========================================================================
  // Caso 17. Integridade e recuperação (Validação + Backup/Restore IndexedDB)
  // =========================================================================
  it('Caso 17: Rejeita centavos fracionários, data impossível e versão futura; restaura backup completo em base vazia', async () => {
    const fracionario = structuredClone(PLANO_DEMONSTRACAO_FICTICIO) as unknown as Record<string, unknown>;
    (fracionario.conta as Record<string, unknown>).saldoSemLimiteCentavos = 100.5;
    expect(validarArquivoInicial(fracionario).valido).toBe(false);

    const dataImpossivel = structuredClone(PLANO_DEMONSTRACAO_FICTICIO);
    dataImpossivel.dataBase = '2030-02-30';
    expect(validarArquivoInicial(dataImpossivel).valido).toBe(false);

    const versaoFutura = structuredClone(PLANO_DEMONSTRACAO_FICTICIO);
    versaoFutura.versao = 99;
    expect(validarArquivoInicial(versaoFutura).valido).toBe(false);

    // Full backup & restore roundtrip through IndexedDB
    let estadoOriginal = importarDemoLimpo();
    estadoOriginal = { ...estadoOriginal, modoDemo: false };
    estadoOriginal = registrarMovimentoCaixa(estadoOriginal, {
      tipo: 'saida',
      descricao: 'Supermercado',
      valorCentavos: 12540,
      contaId: 'principal',
      categoriaId: 'alimentacao',
      meioPagamento: 'pix',
      data: '2030-12-09',
    }).estado;

    const backup = criarBackupCompleto(estadoOriginal);
    const valBackup = validarBackupCompleto(backup);
    expect(valBackup.valido).toBe(true);

    // Wipe DB and restore
    await apagarBase(false);
    expect(await carregarEstado(false)).toBeNull();
    const resSave = await salvarEstado(backup.estado, { modoDemo: false, forcarSobrescrita: true });
    expect(resSave.ok).toBe(true);

    const restaurado = await carregarEstado(false);
    expect(restaurado).not.toBeNull();
    expect(calcularSaldosContas(restaurado!).saldoOperacionalRealCentavos).toBe(
      calcularSaldosContas(estadoOriginal).saldoOperacionalRealCentavos,
    );
    expect(restaurado!.movimentos).toHaveLength(estadoOriginal.movimentos.length);
    expect(restaurado!.cartoes).toHaveLength(3);
  });

  // =========================================================================
  // Caso 18. Isolamento do modo demo e proteção de concorrência entre abas
  // =========================================================================
  it('Caso 18: Modo demo fica isolado da base pessoal e gravação concorrente em duas abas evita sobrescrita silenciosa', async () => {
    const pessoal = { ...importarDemoLimpo(), modoDemo: false, revisaoLocal: 2 };
    const demo = { ...importarDemoLimpo(), modoDemo: true, revisaoLocal: 1 };

    await salvarEstado(pessoal, { modoDemo: false, forcarSobrescrita: true });
    await salvarEstado(demo, { modoDemo: true, forcarSobrescrita: true });

    // Clearing demo does NOT affect personal DB
    await apagarBase(true);
    expect(await carregarEstado(true)).toBeNull();
    const pessoalCarregado = await carregarEstado(false);
    expect(pessoalCarregado).not.toBeNull();
    expect(pessoalCarregado!.revisaoLocal).toBe(2);

    // Tab B writes stale revision expecting revision 1 while disk already has revision 2
    const tentativaStale = await salvarEstado(
      { ...pessoal, revisaoLocal: 2 },
      { modoDemo: false, revisaoEsperadaNoDisco: 1 },
    );
    expect(tentativaStale.ok).toBe(false);
    if (!tentativaStale.ok) {
      expect(tentativaStale.motivo).toBe('conflito_concorrencia');
    }
  });

  // =========================================================================
  // Caso 19. Provisão por prazo
  // =========================================================================
  it('Caso 19: Despesa 600, guardados 150, 3 salários -> 150/salário; 0 salários -> 450 necessários agora', () => {
    const com3 = calcularProvisaoAnual(
      { id: 'p1', nome: 'IPVA', custoEsperadoCentavos: 60000, reservadoCentavos: 15000 },
      3,
    );
    expect(com3.contribuicaoPorSalarioCentavos).toBe(15000);
    expect(com3.necessarioAgoraCentavos).toBe(0);

    const semSalarios = calcularProvisaoAnual(
      { id: 'p1', nome: 'IPVA', custoEsperadoCentavos: 60000, reservadoCentavos: 15000 },
      0,
    );
    expect(semSalarios.necessarioAgoraCentavos).toBe(45000);
  });

  // =========================================================================
  // Caso 20. Correção, toque duplo e desfazer
  // =========================================================================
  it('Caso 20: Toque duplo em Pagar debita uma única vez; editar data reflete no extrato/fatura; desfazer estorna mantendo vínculo', () => {
    let estado = criarEstadoVazio();
    estado.contas = [
      {
        id: 'principal',
        nome: 'Conta',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 100000,
        dataBaseSaldo: '2031-01-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão 1',
        diaFechamento: 25,
        diaVencimento: 10,
        limiteTotalCentavos: null,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: null,
        coberturaPadraoRecorrencias: 'incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];
    estado = fecharFaturaCartao(estado, 'c1', '2031-02', 35000);

    // Double tap with same key
    const r1 = pagarFaturaCartao(estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-02',
      contaId: 'principal',
      valorCentavos: 35000,
      dataPagamento: '2031-02-10',
      idempotencyKey: 'tap-dup',
    });
    const r2 = pagarFaturaCartao(r1.estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-02',
      contaId: 'principal',
      valorCentavos: 35000,
      dataPagamento: '2031-02-10',
      idempotencyKey: 'tap-dup',
    });
    expect(r2.duplicado).toBe(true);
    estado = r2.estado;
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(65000);

    // Edit date
    const movId = estado.movimentos[0].id;
    estado = editarDataMovimento(estado, movId, '2031-02-12');
    expect(estado.movimentos[0].dataPagamento).toBe('2031-02-12');
    expect(estado.cartoes[0].pagamentos[0].dataPagamento).toBe('2031-02-12');

    // Undo cleanly
    estado = cancelarOuExcluirMovimento(estado, movId);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(100000);
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').saldoPendenteCentavos).toBe(35000);
  });

  // =========================================================================
  // Caso 21. Cobertura pendente ou parcial
  // =========================================================================
  it('Caso 21: Ref 400 + rec 25 (incluida) + rec 10 (a_conferir) -> faixa 400..410; ausente -> 410..410; incluida -> 400..400; fechamento 398 prevalece', () => {
    let estado = criarEstadoVazio();
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão 1',
        diaFechamento: null,
        diaVencimento: null,
        limiteTotalCentavos: null,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2031-01',
        coberturaPadraoRecorrencias: 'incluida',
        coberturaPorFatura: [
          { mesVencimento: '2031-01', idRecorrencia: 'r1', estado: 'incluida' },
          { mesVencimento: '2031-01', idRecorrencia: 'r2', estado: 'a_conferir' },
        ],
        recorrenciasMensais: [
          {
            id: 'r1',
            nome: 'Assinatura 1',
            valorPrevistoCentavos: 2500,
            tipo: 'assinatura',
            situacao: 'confirmada',
            observacao: null,
            diaIndicativoConferencia: null,
            pausadaAPartirDe: null,
            substituidaPorDetalhes: false,
            agrupamentoPaiId: null,
            ajustesPorMes: {},
          },
          {
            id: 'r2',
            nome: 'Assinatura 2',
            valorPrevistoCentavos: 1000,
            tipo: 'assinatura',
            situacao: 'provavel',
            observacao: null,
            diaIndicativoConferencia: null,
            pausadaAPartirDe: null,
            substituidaPorDetalhes: false,
            agrupamentoPaiId: null,
            ajustesPorMes: {},
          },
        ],
        parcelamentosObservados: [],
        faturas: [
          {
            mesVencimento: '2031-01',
            totalReferenciaCentavos: 40000,
            dataConferenciaReferencia: '2030-12-08',
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          },
        ],
        compras: [],
        pagamentos: [],
      },
    ];

    let r = calcularFaturaMes(estado.cartoes[0], '2031-01');
    expect(r.totalMinimoCentavos).toBe(40000);
    expect(r.totalPrudenteCentavos).toBe(41000);

    estado = definirCoberturaRecorrenciaMes(estado, 'c1', '2031-01', 'r2', 'nao_incluida');
    r = calcularFaturaMes(estado.cartoes[0], '2031-01');
    expect(r.totalMinimoCentavos).toBe(41000);
    expect(r.totalPrudenteCentavos).toBe(41000);

    estado = definirCoberturaRecorrenciaMes(estado, 'c1', '2031-01', 'r2', 'incluida');
    r = calcularFaturaMes(estado.cartoes[0], '2031-01');
    expect(r.totalMinimoCentavos).toBe(40000);
    expect(r.totalPrudenteCentavos).toBe(40000);

    estado = fecharFaturaCartao(estado, 'c1', '2031-01', 39800);
    r = calcularFaturaMes(estado.cartoes[0], '2031-01');
    expect(r.totalMinimoCentavos).toBe(39800);
    expect(r.totalPrudenteCentavos).toBe(39800);
  });

  // =========================================================================
  // Caso 22. Mensalidades dentro da média + detalhamento de grupo
  // =========================================================================
  it('Caso 22: Média 150 com grupo 40 -> prevê 150; +130 em gastos -> prevê 170; detalhar 40 em 15+25 mantém ambos totais', () => {
    let estado = criarEstadoVazio();
    estado.cartoes = [
      {
        id: 'c3',
        nome: 'Cartão 3',
        diaFechamento: null,
        diaVencimento: null,
        limiteTotalCentavos: null,
        mediaMensalCentavos: 15000,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2031-01',
        coberturaPadraoRecorrencias: 'media_total',
        coberturaPorFatura: [],
        recorrenciasMensais: [
          {
            id: 'grupo',
            nome: 'Assinaturas agrupadas',
            valorPrevistoCentavos: 4000,
            tipo: 'assinaturas_agrupadas',
            situacao: 'confirmada',
            observacao: null,
            diaIndicativoConferencia: null,
            pausadaAPartirDe: null,
            substituidaPorDetalhes: false,
            agrupamentoPaiId: null,
            ajustesPorMes: {},
          },
        ],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];

    expect(calcularFaturaMes(estado.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(15000);

    const estadoCom130 = registrarCompraCartao(estado, {
      cartaoId: 'c3',
      descricao: 'Demais gastos',
      categoriaId: null,
      dataCompra: '2031-01-05',
      valorTotalCentavos: 13000,
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2031-01',
    }).estado;
    expect(calcularFaturaMes(estadoCom130.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(17000);

    // Detail group into 15 + 25 on both snapshots
    const detAntes = detalharGrupoAssinaturas(estado, 'c3', 'grupo', [
      { nome: 'Serviço A', valorPrevistoCentavos: 1500 },
      { nome: 'Serviço B', valorPrevistoCentavos: 2500 },
    ]);
    expect(calcularFaturaMes(detAntes.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(15000);

    const detDepois = detalharGrupoAssinaturas(estadoCom130, 'c3', 'grupo', [
      { nome: 'Serviço A', valorPrevistoCentavos: 1500 },
      { nome: 'Serviço B', valorPrevistoCentavos: 2500 },
    ]);
    expect(calcularFaturaMes(detDepois.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(17000);
  });

  // =========================================================================
  // Caso 23. Candidata, cobrança variável e atualização sem duplicar
  // =========================================================================
  it('Caso 23: Ref 400 + ausente 25 + candidata 9 -> 425; chega 27 fora da ref -> 427; atualizar ref para 427 incluindo -> mantém 427; candidata só entra se confirmada', () => {
    let estado = criarEstadoVazio();
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão 1',
        diaFechamento: null,
        diaVencimento: null,
        limiteTotalCentavos: null,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2031-01',
        coberturaPadraoRecorrencias: 'nao_incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [
          {
            id: 'srv',
            nome: 'Serviço variável',
            valorPrevistoCentavos: 2500,
            tipo: 'assinatura',
            situacao: 'provavel',
            observacao: null,
            diaIndicativoConferencia: null,
            pausadaAPartirDe: null,
            substituidaPorDetalhes: false,
            agrupamentoPaiId: null,
            ajustesPorMes: {},
          },
          {
            id: 'cand',
            nome: 'Candidata',
            valorPrevistoCentavos: 900,
            tipo: 'assinatura',
            situacao: 'a_confirmar',
            observacao: null,
            diaIndicativoConferencia: null,
            pausadaAPartirDe: null,
            substituidaPorDetalhes: false,
            agrupamentoPaiId: null,
            ajustesPorMes: {},
          },
        ],
        parcelamentosObservados: [],
        faturas: [
          {
            mesVencimento: '2031-01',
            totalReferenciaCentavos: 40000,
            dataConferenciaReferencia: '2030-12-08',
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          },
        ],
        compras: [],
        pagamentos: [],
      },
    ];

    expect(calcularFaturaMes(estado.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(42500);

    // Service arrives at 27,00 still outside reference
    estado = vincularValorRealRecorrenciaMes(estado, 'c1', 'srv', '2031-01', 2700, 'nao_incluida');
    expect(calcularFaturaMes(estado.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(42700);

    // Update bank reference to 427,00 marking 'srv' as included -> keeps 427,00!
    estado = atualizarReferenciaFatura(estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-01',
      novoTotalReferenciaCentavos: 42700,
      dataConferencia: '2030-12-15',
      recorrenciasIncluidasIds: ['srv'],
    });
    expect(calcularFaturaMes(estado.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(42700);

    // Candidate enters ONLY if confirmed for month
    estado = vincularValorRealRecorrenciaMes(estado, 'c1', 'cand', '2031-01', 900, 'nao_incluida', true);
    expect(calcularFaturaMes(estado.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(43600);
  });

  // =========================================================================
  // Caso 24. Ausência de fatura e pausa
  // =========================================================================
  it('Caso 24: Sem média/referência no próximo mês com assinatura 25,00 -> piso 25,00 e incompleta; pausa no mês seguinte zera piso futuro mantendo anterior', () => {
    let estado = importarDemoLimpo();
    // 2031-03 has no reference and no media on c1, with 'musica' 25,00 (provavel)
    const marAntes = calcularFaturaMes(estado.cartoes[0], '2031-03');
    expect(marAntes.incompleta).toBe(true);
    expect(marAntes.pisoConhecidoCentavos).toBe(2500);

    // Pause 'musica' starting 2031-04
    estado = pausarRecorrenciaAPartirDe(estado, 'c1', 'musica', '2031-04');
    expect(calcularFaturaMes(estado.cartoes[0], '2031-03').pisoConhecidoCentavos).toBe(2500);
    expect(calcularFaturaMes(estado.cartoes[0], '2031-04').pisoConhecidoCentavos).toBe(0);
    // Earlier billed month preserved
    expect(calcularFaturaMes(estado.cartoes[0], '2031-01').totalPrudenteCentavos).toBe(105000);
  });

  // =========================================================================
  // Caso 25. Duas parcelas em datas diferentes
  // =========================================================================
  it('Caso 25: Ref 400 (já inclui 60 dia 4) + parcela 80 dia 21 + assinatura 25 -> 505; banco sobe a 480 incluindo 80 -> mantém 505; assinatura lançada -> 505 sem debitar conta', () => {
    let estado = criarEstadoVazio();
    estado.contas = [
      {
        id: 'principal',
        nome: 'Conta',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 200000,
        dataBaseSaldo: '2031-01-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estado.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão 1',
        diaFechamento: 25,
        diaVencimento: 5,
        limiteTotalCentavos: null,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: 'somente_lancamentos_ja_registrados',
        primeiroMesVencimentoRecorrencias: '2031-02',
        coberturaPadraoRecorrencias: 'nao_incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [
          {
            id: 'sub1',
            nome: 'Assinatura',
            valorPrevistoCentavos: 2500,
            tipo: 'assinatura',
            situacao: 'confirmada',
            observacao: null,
            diaIndicativoConferencia: 22,
            pausadaAPartirDe: null,
            substituidaPorDetalhes: false,
            agrupamentoPaiId: null,
            ajustesPorMes: {},
          },
        ],
        parcelamentosObservados: [
          {
            id: 'p1',
            estabelecimento: 'Loja A',
            dataCompra: '2030-11-04',
            mesCompra: null,
            quantidadeOriginal: 3,
            valorParcelaCentavos: 6000,
            valorAproximadoCentavos: null,
            primeiroMesVencimento: '2031-01',
            proximaParcelaNumero: null,
            proximoMesVencimento: null,
            diaPrevistoLancamento: 4,
            conferencias: [
              {
                numeroParcela: 2,
                mesVencimento: '2031-02',
                estado: 'incluida',
                dataLancamento: '2031-01-04',
              },
            ],
            observacao: null,
          },
          {
            id: 'p2',
            estabelecimento: 'Loja B',
            dataCompra: '2030-11-21',
            mesCompra: null,
            quantidadeOriginal: 3,
            valorParcelaCentavos: 8000,
            valorAproximadoCentavos: null,
            primeiroMesVencimento: '2031-01',
            proximaParcelaNumero: null,
            proximoMesVencimento: null,
            diaPrevistoLancamento: 21,
            conferencias: [
              {
                numeroParcela: 2,
                mesVencimento: '2031-02',
                estado: 'nao_incluida',
                dataLancamento: null,
              },
            ],
            observacao: null,
          },
        ],
        faturas: [
          {
            mesVencimento: '2031-02',
            totalReferenciaCentavos: 40000,
            dataConferenciaReferencia: '2031-01-10',
            status: 'aberta',
            totalFechadoCentavos: null,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: false,
          },
        ],
        compras: [],
        pagamentos: [],
      },
    ];

    // Before day 21: 400 + 80 + 25 = 505
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').totalPrudenteCentavos).toBe(50500);

    // Day 21: bank updates to 480 including p2 (parcel #2) -> still 505!
    estado = atualizarReferenciaFatura(estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-02',
      novoTotalReferenciaCentavos: 48000,
      dataConferencia: '2031-01-21',
      parcelamentosIncluidos: [{ parcelamentoId: 'p2', numeroParcela: 2, dataLancamento: '2031-01-21' }],
    });
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').totalPrudenteCentavos).toBe(50500);

    // Subscription posts: bank 505 including sub1 -> bank and forecast both 505; bank account still untouched!
    estado = atualizarReferenciaFatura(estado, {
      cartaoId: 'c1',
      mesVencimento: '2031-02',
      novoTotalReferenciaCentavos: 50500,
      dataConferencia: '2031-01-22',
      recorrenciasIncluidasIds: ['sub1'],
    });
    expect(calcularFaturaMes(estado.cartoes[0], '2031-02').totalPrudenteCentavos).toBe(50500);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(200000);
  });

  // =========================================================================
  // Caso 26. Compra antiga com índice conhecido
  // =========================================================================
  it('Caso 26: Compra 4x com próxima 3ª em fevereiro por 75,00 -> gera apenas 3/4 em fev e 4/4 em mar; abril fica sem parcela', () => {
    const cron = gerarCronogramaParcelamentoObservado('c1', {
      id: 'antiga',
      estabelecimento: 'Loja antiga',
      dataCompra: '2030-11-10',
      mesCompra: null,
      quantidadeOriginal: 4,
      valorParcelaCentavos: 7500,
      valorAproximadoCentavos: null,
      primeiroMesVencimento: null,
      proximaParcelaNumero: 3,
      proximoMesVencimento: '2031-02',
      diaPrevistoLancamento: 10,
      conferencias: [],
      observacao: null,
    });

    expect(cron.emRevisao).toBe(false);
    expect(cron.parcelas.map((p) => [p.numeroParcela, p.mesVencimento, p.valorCentavos])).toEqual([
      [3, '2031-02', 7500],
      [4, '2031-03', 7500],
    ]);
  });

  // =========================================================================
  // Caso 27. Compra em revisão e corte de ciclo (virada de ano)
  // =========================================================================
  it('Caso 27: Sem primeira fatura fica em revisão com hipótese sob demanda; ao confirmar 2ª de 3 na fatura de dez -> gera dez e jan cruzando o ano', () => {
    let estado = importarDemoLimpo();
    // Initially ex-compra has no anchor -> stays in filaRevisaoParcelas
    const fatAntes = calcularFaturaMes(estado.cartoes[0], '2031-01');
    expect(fatAntes.filaRevisaoParcelas.some((p) => p.id === 'ex-compra')).toBe(true);
    expect(fatAntes.totalPrudenteCentavos).toBe(105000);

    // On-demand what-if simulation without mutating state
    const fatHipotese = calcularFaturaMes(estado.cartoes[0], '2031-01', {
      hipotesesParcelasRevisao: { 'ex-compra': 6000 },
    });
    expect(fatHipotese.totalPrudenteCentavos).toBe(111000);

    // User confirms: next is 2nd of 3 falling on 2030-12 (crossing year to 2031-01!)
    estado = confirmarAncoraParcelamentoObservado(estado, 'c1', 'ex-compra', {
      proximaParcelaNumero: 2,
      proximoMesVencimento: '2030-12',
    });

    const cron = gerarCronogramaParcelamentoObservado(
      'c1',
      estado.cartoes[0].parcelamentosObservados[0],
      estado.cartoes[0].origemReferencia,
    );
    expect(cron.emRevisao).toBe(false);
    expect(cron.parcelas.map((p) => [p.numeroParcela, p.mesVencimento])).toEqual([
      [2, '2030-12'],
      [3, '2031-01'],
    ]);
  });

  // =========================================================================
  // Extra invariants: Brazilian money parser, revision merge, proposals matrix
  // =========================================================================
  it('Invariantes extras: parseBRLParaCentavos, merge de revisaoPlano > atual e comparador de propostas', () => {
    expect(parseBRLParaCentavos('1.234,56')).toBe(123456);
    expect(parseBRLParaCentavos('-4.100,00')).toBe(-410000);
    expect(parseBRLParaCentavos('R$ 59,90')).toBe(5990);
    expect(parseBRLParaCentavos('abc')).toBeNull();

    // Revision merge preserves manual edits and adds new recurrence from rev 3
    let estado = importarDemoLimpo();
    const rev3: ArquivoInicialPlano = structuredClone(PLANO_DEMONSTRACAO_FICTICIO);
    rev3.revisaoPlano = 3;
    rev3.cartoes[0].recorrenciasMensais!.push({
      id: 'nuvem',
      nome: 'Armazenamento exemplo',
      valorPrevistoCentavos: 1200,
      tipo: 'assinatura',
      situacao: 'confirmada',
      observacao: 'Adicionado na revisão 3',
    });

    const analise = analisarImportacaoInicial(estado, rev3);
    expect(analise.tipo).toBe('revisao_posterior');
    expect(analise.diferencas.some((d) => d.id === 'c1:nuvem')).toBe(true);

    estado = aplicarImportacaoInicial(estado, rev3).estado;
    expect(estado.cartoes[0].recorrenciasMensais.some((r) => r.id === 'nuvem')).toBe(true);
    expect(estado.importacao?.revisaoPlano).toBe(3);

    // Proposals comparison flags troco, longer term, and upfront costs once
    estado.consignado!.prazoRestanteMeses = 47;
    estado.consignado!.dataBaseDDC = '2030-12-10';
    estado.consignado!.saldoQuitacaoCentavos = 2500000;
    const comp = compararPropostasConsignado(estado.consignado!, [
      {
        id: 'p-boa',
        instituicao: 'Cooperativa Exemplo',
        tipo: 'portabilidade',
        mesmaModalidade: true,
        dataBase: '2030-12-10',
        saldoBaseCentavos: 2500000,
        prazoMeses: 47,
        parcelaCentavos: 58000,
        jurosMensaisBp: 140,
        cetMensalBp: 145,
        cetAnualBp: 1885,
        custosFinanciadosCentavos: 0,
        custosPagosAParteCentavos: 10000,
        totalRemanescenteCentavos: null,
        incluiTroco: false,
        primeiraPrestacaoDiferida: false,
        cobrancaAdicional: true,
        validade: '2030-12-20',
        observacao: null,
      },
    ]);
    expect(comp[0].economiaMensalCentavos).toBe(7000);
    expect(comp[0].totalNominalPropostaComCustosAParteCentavos).toBe(58000 * 47 + 10000);
    expect(comp[0].alertas.some((a) => a.codigo === 'cobranca_adicional')).toBe(true);
  });

  // =========================================================================
  // Regression tests from deep forensic audit (Bugs #1, #2, #3, #10 & Gaps)
  // =========================================================================
  it('Regressão Auditoria: começar do zero sem dupla contagem, encargos pendentes, entradas estimadas fora do firme, troca de cartão e pausas Price', () => {
    // 1. Start-from-scratch (no December rollover): movements in current month counted ONCE
    let stZero = criarEstadoVazio();
    stZero.dataReferenciaHoje = '2031-03-05';
    stZero.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 50000,
        dataBaseSaldo: '2031-03-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    stZero.folha = {
      competenciaReferencia: '2031-02',
      liquidoCreditadoCentavos: 200000,
      liquidoAntesConsignadoCentavos: 200000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2031-03',
      dataPrimeiroCreditoPrevisto: null,
      diaHabitualCredito: 5,
    };
    stZero.categorias = [
      {
        id: 'alimentacao',
        nome: 'Alimentação',
        baseMensalCentavos: 100000,
        metaTesteCentavos: 90000,
        diaVencimento: null,
        essencial: true,
        flexivelSemanal: true,
        icone: 'ShoppingCart',
        ativa: true,
      },
    ];
    stZero = registrarMovimentoCaixa(stZero, {
      tipo: 'saida',
      descricao: 'Mercado',
      valorCentavos: 20000,
      contaId: 'principal',
      categoriaId: 'alimentacao',
      meioPagamento: 'pix',
      data: '2031-03-05',
      mesFinanciado: '2031-03',
    }).estado;

    const projZero = calcularProjecaoMultiMeses(stZero, 1);
    // Initial transition cash is 500,00 (does NOT subtract 200,00 twice!)
    expect(projZero.virada.caixaTransicaoCentavos).toBe(50000);
    // March: 2.000 - 1.000 = +1.000 -> accumulated 1.500,00
    expect(projZero.meses[0].caixaAcumuladoCentavos).toBe(150000);

    // 2. Confirmed pending bank charges (>0) reduce transition cash and debit cleanly once
    let stEnc = importarDemoLimpo();
    stEnc.contas[0].encargosPendentesCentavos = 15000;
    expect(calcularVirada(stEnc).caixaTransicaoCentavos).toBe(55000); // 700 - 150
    stEnc = debitarEncargosPendentesNoExtrato(stEnc, 'principal', '2030-12-10');
    expect(stEnc.contas[0].encargosPendentesCentavos).toBe(0);
    expect(calcularVirada(stEnc).caixaTransicaoCentavos).toBe(55000); // Still 550 (never double-counted!)
    expect(calcularSaldosContas(stEnc).saldoOperacionalRealCentavos).toBe(-75000); // -600 - 150

    // 3. Same-day debit before credit + unconfirmed estimate inflow NOT counted as firm
    const stDia = criarEstadoVazio();
    stDia.dataReferenciaHoje = '2031-03-05';
    stDia.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 10000,
        dataBaseSaldo: '2031-03-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    stDia.movimentos = [
      {
        id: 'est-in',
        tipo: 'entrada',
        descricao: 'Entrada estimada incerta',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'estimativa',
        valorPrevistoCentavos: 50000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2031-03-06',
        dataVencimento: '2031-03-06',
        dataPagamento: null,
        mesFinanciado: '2031-03',
        criadoEm: '2031-03-01T00:00:00Z',
      },
      {
        id: 'same-day-out',
        tipo: 'saida',
        descricao: 'Boleto dia 10',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 15000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2031-03-10',
        dataVencimento: '2031-03-10',
        dataPagamento: null,
        mesFinanciado: '2031-03',
        essencial: true,
        criadoEm: '2031-03-01T00:00:00Z',
      },
      {
        id: 'same-day-in',
        tipo: 'entrada',
        descricao: 'Crédito firme dia 10',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 30000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2031-03-10',
        dataVencimento: '2031-03-10',
        dataPagamento: null,
        mesFinanciado: '2031-03',
        criadoEm: '2031-03-01T00:00:00Z',
      },
      {
        id: 'sal-20',
        chaveOcorrencia: 'salario:2031-04',
        tipo: 'entrada',
        descricao: 'Salário',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 100000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2031-03-20',
        dataVencimento: '2031-03-20',
        dataPagamento: null,
        mesFinanciado: '2031-04',
        criadoEm: '2031-03-01T00:00:00Z',
      },
    ];
    const calcDia = calcularQuantoCabeGastarHoje(stDia, '2031-03-05');
    // Unconfirmed estimate of 500 on day 6 ignored; day 10 debit (150) before credit (300) dips to -50!
    expect(calcDia.menorSaldoProjetadoCentavos).toBe(-5000);
    expect(calcDia.disponivelParaExtrasHojeCentavos).toBe(0);

    // 4. Switching recurring subscription between cards moves it without duplication
    let stCard = importarDemoLimpo();
    stCard = editarRecorrenciaOuTrocarCartao(stCard, 'c1', 'musica', {
      nome: 'Música de exemplo',
      valorPrevistoCentavos: 2500,
      tipo: 'assinatura',
      situacao: 'confirmada',
      novoCartaoId: 'c2',
    });
    expect(stCard.cartoes.find((c) => c.id === 'c1')!.recorrenciasMensais.some((r) => r.id === 'musica')).toBe(false);
    expect(stCard.cartoes.find((c) => c.id === 'c2')!.recorrenciasMensais.some((r) => r.id === 'musica')).toBe(true);

    // 5. Reject negative card average or negative installment value on import
    const negAvg = structuredClone(PLANO_DEMONSTRACAO_FICTICIO);
    negAvg.cartoes[1].mediaMensalCentavos = -5000;
    expect(validarArquivoInicial(negAvg).valido).toBe(false);

    // 6. Price simulation pause months respected accurately
    const simComPausa = simularEmprestimoPrice(120000, 0, 12, {
      extraMensalCentavos: 5000,
      mesInicioExtra: 1,
      mesesPausaExtra: [2, 3],
    });
    expect(simComPausa.cronograma[1].extraAplicadoCentavos).toBe(0);
    expect(simComPausa.cronograma[2].extraAplicadoCentavos).toBe(0);
    expect(simComPausa.mesesAteQuitar).toBe(9);
  });

  // =========================================================================
  // Entrevista guiada pós-importação (geração dinâmica e reversibilidade)
  // =========================================================================
  it('Entrevista guiada: importação pessoal inicia entrevista dinâmica, aplica respostas reversíveis e reduz pendências', () => {
    // Fresh personal JSON import triggers interview (entrevistaConcluida === false)
    const { estado: importado } = aplicarImportacaoInicial(
      criarEstadoVazio(false),
      PLANO_DEMONSTRACAO_FICTICIO,
      { modoDemo: false },
    );
    expect(importado.entrevistaConcluida).toBe(false);

    const passosIniciais = gerarPassosEntrevista(importado);
    const tipos = passosIniciais.map((p) => p.tipo);
    expect(tipos[0]).toBe('boas_vindas');
    expect(tipos).toContain('encargos_conta');
    expect(tipos).toContain('ajuda_dezembro');
    expect(tipos).toContain('datas_renda');
    expect(tipos).toContain('datas_cartao');
    expect(tipos).toContain('recorrencias_confirmar');
    expect(tipos).toContain('parcelas_revisao');
    expect(tipos).toContain('consignado');
    // Demo c1 has coberturaPadraoRecorrencias = 'incluida', so cobertura_fatura is NOT needlessly asked
    expect(tipos).not.toContain('cobertura_fatura');
    expect(tipos[tipos.length - 3]).toBe('estilo_painel');
    expect(tipos[tipos.length - 2]).toBe('perfil_realidade');
    expect(tipos[tipos.length - 1]).toBe('resumo_final');

    // When a card DOES have 'a_conferir' on an open reference invoice, cobertura_fatura IS asked and resolvable
    const planoAConferir = structuredClone(PLANO_DEMONSTRACAO_FICTICIO);
    planoAConferir.cartoes[0].coberturaPadraoRecorrencias = 'a_conferir';
    const { estado: impAConferir } = aplicarImportacaoInicial(
      criarEstadoVazio(false),
      planoAConferir,
      { modoDemo: false },
    );
    expect(gerarPassosEntrevista(impAConferir).map((p) => p.tipo)).toContain('cobertura_fatura');
    const resolvidoCob = aplicarRespostaCoberturaFaturaEmLote(
      impAConferir,
      'c1',
      '2031-01',
      ['musica'],
      'incluida',
    );
    expect(gerarPassosEntrevista(resolvidoCob).map((p) => p.tipo)).not.toContain('cobertura_fatura');

    const pendenciasAntes = contarPendenciasEntrevista(importado);
    expect(pendenciasAntes).toBeGreaterThanOrEqual(7);

    // Answer bank charges = 0
    let st = aplicarRespostaEncargosConta(importado, 0);
    expect(st.contas.find((c) => c.incluirNoCaixaOperacional)!.encargosPendentesCentavos).toBe(0);

    // Answer December help: first "still incoming" (creates predicted mov), then switch back to "already in balance" (cleanly removes it!)
    st = aplicarRespostaAjudaDezembro(st, false);
    expect(st.movimentos.some((m) => m.chaveOcorrencia === 'ajuda:2030-12')).toBe(true);
    st = aplicarRespostaAjudaDezembro(st, true);
    expect(st.dezembro!.contribuicaoDezembroRecebida).toBe(true);
    expect(st.movimentos.some((m) => m.chaveOcorrencia === 'ajuda:2030-12')).toBe(false);

    // Answer salary/help days & card due dates (leaving optional closing day null still resolves the card!)
    st = aplicarRespostaDatasRenda(st, 29, 5);
    expect(st.folha!.diaHabitualCredito).toBe(29);
    expect(st.ajudaMensal!.diaCredito).toBe(5);

    st = aplicarRespostaDatasCartao(st, 'c1', 10, null);
    st = aplicarRespostaDatasCartao(st, 'c2', 15, null);
    st = aplicarRespostaDatasCartao(st, 'c3', 20, null);

    // Confirm uncertain subscription ('loja') & anchor observed installment ('ex-compra')
    st = aplicarRespostaRecorrenciaSituacao(st, 'c1', { loja: 'confirmada' });
    st = aplicarRespostaParcelamentos(
      st,
      'c1',
      {
        'ex-compra': {
          acao: 'informar',
          proximaParcelaNumero: 2,
          quantidadeOriginal: 3,
          proximoMesVencimento: '2031-01',
        },
      },
      '2031-01',
    );

    // Answer payroll loan reconciliation & DDC (idempotent if called twice with same DDC)
    st = aplicarRespostaConsignado(st, {
      primeiraParcelaConfirmada: true,
      ddc: { saldoQuitacaoCentavos: 1100000, prazoRestanteMeses: 46, dataBase: '2030-12-08' },
    });
    st = aplicarRespostaConsignado(st, {
      primeiraParcelaConfirmada: true,
      ddc: { saldoQuitacaoCentavos: 1100000, prazoRestanteMeses: 46, dataBase: '2030-12-08' },
    });
    expect(st.consignado!.ddcs).toHaveLength(1);

    // Choose Simple Dashboard + Cut Targets active + Reality profile
    st = aplicarPreferenciasPainel(st, { modoSimples: true, metasDeCorteAtivas: true });
    st = aplicarRespostaPerfilRealidade(st, { focoPrincipal: 'quitar_dividas', habitoDesafio: 'sem_destino' });
    expect(st.planejamento.modoRecuperacaoAtivo).toBe(true);
    expect(st.planejamento.metasDeCorteAtivas).toBe(true);
    expect(st.perfilFinanceiro?.focoPrincipal).toBe('quitar_dividas');

    // All answered pendencies disappear cleanly (0 pending left!)
    expect(contarPendenciasEntrevista(st)).toBe(0);
    expect(gerarPassosEntrevista(st).map((p) => p.tipo)).toEqual([
      'boas_vindas',
      'estilo_painel',
      'resumo_final',
    ]);
  });

  // =========================================================================
  // Modo Assistente para leigos (veredicto humano, fazer/evitar e 3 meses sem gráficos)
  // =========================================================================
  it('Modo Assistente: traduz números reais em orientação clara de fazer/evitar e previsão textual de 3 meses', () => {
    const demo = importarDemoLimpo();
    const guiaNeg = gerarGuiaAssistenteLeigo(demo, '2031-01');
    expect(guiaNeg.semaforo).toBe('segurar');
    expect(guiaNeg.manchete).toMatch(/não dá para fazer gastos extras/i);
    expect(guiaNeg.fazerAgora.length).toBeGreaterThanOrEqual(1);
    expect(guiaNeg.evitarAgora.length).toBeGreaterThanOrEqual(2);
    expect(guiaNeg.proximosMeses).toHaveLength(3);
    expect(guiaNeg.proximosMeses[0].status).toBe('falta');
    expect(guiaNeg.proximosMeses[0].frasePrincipal).toMatch(/Faltam R\$\s*50,00/);
    expect(guiaNeg.proximosMeses[1].status).toBe('sobra');
    expect(guiaNeg.proximosMeses[1].frasePrincipal).toMatch(/Sobra R\$\s*450,00/);
    expect(guiaNeg.proximosMeses[2].status).toBe('incompleto');

    // Healthy positive balance scenario with complete dates produces a "tranquilo" verdict
    let saudavel = criarEstadoVazio(false);
    saudavel.inicializado = true;
    saudavel.entrevistaConcluida = true;
    saudavel.dataReferenciaHoje = '2031-03-05';
    saudavel.contas = [
      {
        id: 'principal',
        nome: 'Conta',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 200000,
        dataBaseSaldo: '2031-03-01',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    saudavel.folha = {
      competenciaReferencia: '2031-02',
      liquidoCreditadoCentavos: 400000,
      liquidoAntesConsignadoCentavos: 400000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2031-03',
      dataPrimeiroCreditoPrevisto: '2031-03-25',
      diaHabitualCredito: 25,
    };
    saudavel.movimentos = [
      {
        id: 'sal-prox',
        chaveOcorrencia: 'salario:2031-04',
        tipo: 'entrada',
        descricao: 'Salário abril',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 400000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2031-03-25',
        dataVencimento: '2031-03-25',
        dataPagamento: null,
        mesFinanciado: '2031-04',
        criadoEm: '2031-03-01T00:00:00Z',
      },
    ];

    const guiaOk = gerarGuiaAssistenteLeigo(saudavel, '2031-03');
    expect(guiaOk.semaforo).toBe('tranquilo');
    expect(guiaOk.manchete).toMatch(/Você pode gastar até R\$\s*2\.000,00/);

    // Privacy masking masks currency amounts embedded inside prose strings cleanly
    expect(mascararTextoSePrivado('Faltam R$ 50,00 e saldo −R$ 600,00', true)).toBe(
      'Faltam R$ ••••• e saldo R$ •••••',
    );
    expect(mascararTextoSePrivado('Faltam R$ 50,00', false)).toBe('Faltam R$ 50,00');

    // Sanitization: installment answer with proximaParcelaNumero > quantidadeOriginal never drops installments silently
    const stSanit = aplicarRespostaParcelamentos(
      demo,
      'c1',
      {
        'ex-compra': {
          acao: 'informar',
          proximaParcelaNumero: 5,
          quantidadeOriginal: 3,
          proximoMesVencimento: '2031-01',
        },
      },
      '2031-01',
    );
    const parcSanit = stSanit.cartoes[0].parcelamentosObservados.find((p) => p.id === 'ex-compra')!;
    expect(parcSanit.quantidadeOriginal).toBe(5);
    expect(gerarCronogramaParcelamentoObservado('c1', parcSanit).parcelas).toHaveLength(1);
  });
});
