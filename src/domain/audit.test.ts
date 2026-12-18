import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  adicionarContaBancaria,
  adicionarMetaFinanceira,
  adicionarOuAtualizarRendaExtra,
  adicionarPosicaoReserva,
  adicionarProvisaoAnual,
  confirmarRecebimentoRendaExtra,
  editarContaBancaria,
  excluirCartaoCredito,
  excluirCategoriaOrcamento,
  excluirContaBancaria,
  excluirPosicaoReserva,
  excluirProvisaoAnual,
  excluirServicoRendaExtra,
  pagarFaturaCartao,
  registrarMovimentoCaixa,
  transferirEntreContas,
} from './actions';
import { PLANO_DEMONSTRACAO_FICTICIO, criarEstadoVazio } from './demoData';
import { aplicarImportacaoInicial } from './importer';
import { mascararTextoSePrivado } from './money';
import { simularEmprestimoPrice } from './loans';
import {
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
  simularCompraCabeComprar,
  simularPlanoGastosFuturos,
} from './cashflow';
import { gerarDiagnosticoFinanceiro, gerarGuiaAssistenteLeigo } from './assistant';
import { detectarPlataforma } from './platform';
import {
  avaliarAlertasFinanceiros,
  calcularValorQueCabeReservarAgora,
} from './alerts';
import { calcularFluxo13Semanas, montarInventarioUnificadoDividas } from './calculators';
import { criarCartaoRascunho, criarRascunhoEntrevistaCompleta, resumirRascunhoEntrevista } from './fullInterview';
import { apagarBase, carregarEstado, migrarEstadoSeNecessario, salvarEstado } from '../storage/db';
import type { EstadoApp } from './types';

function criarEstadoDemo(): EstadoApp {
  return aplicarImportacaoInicial(criarEstadoVazio(true), PLANO_DEMONSTRACAO_FICTICIO, {
    modoDemo: true,
  }).estado;
}

describe('Auditoria Completa — Regressões de Integridade, Cálculos, Armazenamento e Privacidade', () => {
  beforeEach(async () => {
    await apagarBase(false);
    await apagarBase(true);
    localStorage.clear();
  });

  it('impede excluir ou desmarcar a única conta operacional mesmo quando existe conta de reserva', () => {
    const base = criarEstadoDemo();
    const principal = base.contas.find((c) => c.incluirNoCaixaOperacional)!;

    // Attempting to delete the sole operational account must be a no-op
    const aposExcluir = excluirContaBancaria(base, principal.id);
    expect(aposExcluir.contas.length).toBe(base.contas.length);
    expect(aposExcluir.contas.some((c) => c.id === principal.id)).toBe(true);

    // Attempting to demote the sole operational account to non-operational must also be blocked
    const aposDemover = editarContaBancaria(base, principal.id, {
      nome: principal.nome,
      saldoInicialSemLimiteCentavos: principal.saldoInicialSemLimiteCentavos,
      incluirNoCaixaOperacional: false,
      encargosPendentesCentavos: principal.encargosPendentesCentavos,
    });
    expect(
      aposDemover.contas.find((c) => c.id === principal.id)?.incluirNoCaixaOperacional,
    ).toBe(true);
  });

  it('mantém integridade referencial completa ao excluir conta operacional secundária (provisões, faturas e transferências)', () => {
    let estado = criarEstadoDemo();
    const principalId = estado.contas.find((c) => c.incluirNoCaixaOperacional)!.id;

    // Add a 2nd operational account
    estado = adicionarContaBancaria(estado, {
      nome: 'Conta Secundária',
      tipo: 'corrente',
      saldoInicialSemLimiteCentavos: 500000,
      incluirNoCaixaOperacional: true,
      encargosPendentesCentavos: 0,
    });
    const secId = estado.contas.find((c) => c.nome === 'Conta Secundária')!.id;

    // Link a provision, a transfer, and a card invoice payment to secId
    estado = adicionarProvisaoAnual(estado, {
      nome: 'IPVA',
      custoEsperadoCentavos: 120000,
      reservadoCentavos: 30000,
      dataVencimento: '2031-03-10',
      mesVencimento: '2031-03',
      contaId: secId,
      categoriaId: null,
      ativa: true,
    });
    estado = transferirEntreContas(estado, secId, principalId, 50000, '2030-12-10');
    const cartaoId = estado.cartoes[0].id;
    estado = pagarFaturaCartao(estado, {
      cartaoId,
      mesVencimento: '2031-01',
      valorCentavos: 100000,
      contaId: secId,
      dataPagamento: '2030-12-10',
      idempotencyKey: 'pag-audit-sec',
    }).estado;

    expect(estado.cartoes[0].pagamentos.some((p) => !p.cancelado)).toBe(true);

    // Now delete secId
    const limpo = excluirContaBancaria(estado, secId);

    // Secondary account removed; provision re-pointed to principal; transfer pair removed; card payment canceled
    expect(limpo.contas.some((c) => c.id === secId)).toBe(false);
    expect(limpo.provisoes.find((p) => p.nome === 'IPVA')?.contaId).toBe(principalId);
    expect(limpo.movimentos.some((m) => m.contaId === secId)).toBe(false);
    expect(
      limpo.movimentos.some((m) => m.tipo === 'transferencia_entrada' && m.contaId === principalId),
    ).toBe(false);
    expect(limpo.cartoes[0].pagamentos.every((p) => p.cancelado)).toBe(true);
  });

  it('limpa todas as referências órfãs ao excluir cartão, categoria, provisão, renda extra e posição de reserva', () => {
    let estado = criarEstadoDemo();
    const principalId = estado.contas.find((c) => c.incluirNoCaixaOperacional)!.id;
    const catId = estado.categorias[0].id;
    const cartaoId = estado.cartoes[0].id;

    // 1. Pay card invoice & then delete card -> movement stays for balance history, faturaVinculo becomes null
    estado = pagarFaturaCartao(estado, {
      cartaoId,
      mesVencimento: '2031-01',
      valorCentavos: 20000,
      contaId: principalId,
      dataPagamento: '2030-12-10',
      idempotencyKey: 'pag-card-del',
    }).estado;
    const saldoAntesExcluirCartao = calcularSaldosContas(estado).saldoOperacionalRealCentavos;
    estado = excluirCartaoCredito(estado, cartaoId);
    expect(calcularSaldosContas(estado).saldoOperacionalRealCentavos).toBe(saldoAntesExcluirCartao);
    expect(estado.movimentos.some((m) => m.faturaVinculo?.cartaoId === cartaoId)).toBe(false);

    // 2. Register movement with category & delete category -> movimento.categoriaId & ultimaCategoriaId cleared
    estado = registrarMovimentoCaixa(estado, {
      tipo: 'saida',
      descricao: 'Compra teste cat',
      valorCentavos: 5000,
      contaId: principalId,
      categoriaId: catId,
      meioPagamento: 'pix',
      data: '2030-12-10',
      mesFinanciado: '2030-12',
    }).estado;
    expect(estado.preferencias.ultimaCategoriaId).toBe(catId);
    estado = excluirCategoriaOrcamento(estado, catId);
    expect(estado.preferencias.ultimaCategoriaId).not.toBe(catId);
    expect(estado.movimentos.some((m) => m.categoriaId === catId)).toBe(false);

    // 3. Provision & extra income deletion clear links on movements
    estado = adicionarProvisaoAnual(estado, {
      nome: 'Seguro',
      custoEsperadoCentavos: 80000,
      reservadoCentavos: 10000,
      dataVencimento: '2031-05-01',
      mesVencimento: '2031-05',
      contaId: principalId,
      categoriaId: null,
      ativa: true,
    });
    const provId = estado.provisoes[0].id;
    estado = {
      ...estado,
      movimentos: estado.movimentos.map((m, i) => (i === 0 ? { ...m, provisaoId: provId } : m)),
    };
    estado = excluirProvisaoAnual(estado, provId);
    expect(estado.movimentos.some((m) => m.provisaoId === provId)).toBe(false);

    estado = adicionarOuAtualizarRendaExtra(estado, {
      descricao: 'Freela',
      valorCombinadoCentavos: 40000,
      custoDirectoCentavos: 0,
      provisaoTributosCentavos: 0,
      taxaPlataformaCentavos: 0,
      custosJaRegistradosNoCaixa: false,
      horasTotais: 4,
      estado: 'combinado',
      dataPrevistaPagamento: '2030-12-15',
      dataRecebimento: null,
      observacao: null,
    });
    const servId = estado.rendasExtras[0].id;
    estado = confirmarRecebimentoRendaExtra(estado, servId, principalId, '2030-12-15');
    expect(estado.movimentos.some((m) => m.rendaExtraId === servId)).toBe(true);
    estado = excluirServicoRendaExtra(estado, servId);
    expect(estado.movimentos.some((m) => m.rendaExtraId === servId)).toBe(false);

    // 4. Reserve position deletion clears linked goal reference
    estado = adicionarPosicaoReserva(estado, {
      nome: 'CDB Diário',
      tipo: 'cdb_liquidez_diaria',
      valorCentavos: 100000,
      prazoResgateDias: 0,
      carenciaAte: null,
      dataVencimento: null,
      elegivelFGC: true,
      observacao: null,
    });
    const posId = (estado.posicoesReserva ?? [])[0].id;
    estado = adicionarMetaFinanceira(estado, {
      nome: 'Viagem',
      valorAlvoCentavos: 200000,
      valorAtualCentavos: 50000,
      dataAlvo: '2031-12-01',
      posicaoVinculadaId: posId,
      finalidade: 'medio_prazo',
    });
    estado = excluirPosicaoReserva(estado, posId);
    expect((estado.metasFinanceiras ?? [])[0].posicaoVinculadaId).toBeNull();
  });

  it('migra backup legado sem campos novos e recupera espelho localStorage mais recente que IndexedDB', async () => {
    const base = criarEstadoVazio(false);
    base.inicializado = true;
    base.revisaoLocal = 3;

    // Simulate legacy backup JSON missing v1.0 fields
    const legado = {
      ...base,
      planejamento: { ...base.planejamento },
    } as Record<string, unknown>;
    delete legado.posicoesReserva;
    delete legado.metasFinanceiras;
    delete legado.alertasEstado;
    delete (legado.planejamento as Record<string, unknown>).parametrosAlertas;

    const migrado = migrarEstadoSeNecessario(legado as unknown as EstadoApp, false);
    expect(Array.isArray(migrado.posicoesReserva)).toBe(true);
    expect(Array.isArray(migrado.metasFinanceiras)).toBe(true);
    expect(migrado.alertasEstado).toEqual({});
    expect(migrado.planejamento.parametrosAlertas?.diasFaturaProxima).toBeGreaterThan(0);

    // Save rev 3 to IDB + mirror, then put rev 7 ONLY into localStorage mirror
    await salvarEstado(migrado, { modoDemo: false, forcarSobrescrita: true });
    const maisNovo: EstadoApp = { ...migrado, revisaoLocal: 7, dataReferenciaHoje: '2026-12-15' };
    localStorage.setItem('prumo_financas_espelho_pessoal_v1', JSON.stringify(maisNovo));

    const carregado = await carregarEstado(false);
    expect(carregado?.revisaoLocal).toBe(7);
    expect(carregado?.dataReferenciaHoje).toBe('2026-12-15');
  });

  it('mascara valores monetários decimais e inteiros no Modo Privacidade', () => {
    expect(mascararTextoSePrivado('Faltam R$ 1.250,40 no mês', true)).toBe('Faltam R$ ••••• no mês');
    expect(mascararTextoSePrivado('Saldo −R$ 4.100,00 negativo', true)).toBe('Saldo R$ ••••• negativo');
    expect(mascararTextoSePrivado('Ainda não tenho reserva (R$ 0)', true)).toBe(
      'Ainda não tenho reserva (R$ •••••)',
    );
    expect(mascararTextoSePrivado('Meta de R$ 1.200/mês', true)).toBe('Meta de R$ •••••/mês');
    expect(mascararTextoSePrivado('Faltam R$ 50,00', false)).toBe('Faltam R$ 50,00');
  });

  it('protege simulador Price contra entradas inválidas e liquida centavos residuais no modo prestação', () => {
    const vazio = simularEmprestimoPrice(0, 150, 12);
    expect(vazio.mesesAteQuitar).toBe(0);
    expect(vazio.cronograma).toHaveLength(0);

    const prazoZero = simularEmprestimoPrice(100000, 150, 0);
    expect(prazoZero.mesesAteQuitar).toBe(0);

    // Extra payment reducing installment ('prestacao' mode) must finish in <= prazoOriginalMeses without phantom month N+1
    const modoPrestacao = simularEmprestimoPrice(1000000, 165, 24, {
      extraMensalCentavos: 15000,
      modoAmortizacao: 'prestacao',
    });
    expect(modoPrestacao.mesesAteQuitar).toBeLessThanOrEqual(24);
    expect(modoPrestacao.cronograma[modoPrestacao.cronograma.length - 1].saldoFinalCentavos).toBe(0);
  });

  it('cobre meses intermediários de faturas no horizonte diário e simula parcelamento de 12x iniciado meses à frente', () => {
    const base = criarEstadoVazio(false);
    base.inicializado = true;
    base.dataReferenciaHoje = '2026-12-05';
    base.contas = [
      {
        id: 'principal',
        nome: 'Conta principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 500000,
        dataBaseSaldo: '2026-12-05',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    base.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 600000,
      liquidoAntesConsignadoCentavos: 600000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-12',
      dataPrimeiroCreditoPrevisto: '2027-02-10',
      diaHabitualCredito: 10,
    };
    base.movimentos = [
      {
        id: 'sal-fev',
        chaveOcorrencia: 'salario:2027-02',
        tipo: 'entrada',
        descricao: 'Salário Fevereiro',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 600000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2027-02-10',
        dataVencimento: '2027-02-10',
        dataPagamento: null,
        mesFinanciado: '2027-02',
        criadoEm: '2026-12-05T00:00:00Z',
      },
    ];
    base.cartoes = [
      {
        id: 'c1',
        nome: 'Cartão Teste',
        diaFechamento: 5,
        diaVencimento: 15,
        limiteTotalCentavos: 1000000,
        mediaMensalCentavos: 100000,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-12',
        coberturaPadraoRecorrencias: 'media_total',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];

    // Horizon goes from 2026-12-05 to 2027-02-09 -> MUST include 2027-01 intermediate invoice (2027-01-15)!
    const hoje = calcularQuantoCabeGastarHoje(base, '2026-12-05');
    const temJan = hoje.linhaDoTempo.some((p) => p.data === '2027-01-15');
    expect(temJan).toBe(true);

    // 12x purchase starting 4 months ahead (2027-04 .. 2028-03) must evaluate all 12 months accurately with surplus!
    const sim = simularCompraCabeComprar(base, {
      valorTotalCentavos: 120000, // R$ 100/month x 12
      meioPagamento: 'credito',
      cartaoId: 'c1',
      quantidadeParcelas: 12,
      primeiroMesVencimento: '2027-04',
    });
    expect(sim.mesesAfetados).toHaveLength(12);
    expect(sim.cabeSemNegativar).toBe(true);
    expect(sim.mesesAfetados[11].resultadoDepoisCentavos).toBeGreaterThan(0);
  });

  it('formata data crítica no padrão brasileiro, verifica encargos multi-conta e lista pendências na entrevista completa', () => {
    const base = criarEstadoVazio(false);
    base.inicializado = true;
    base.dataReferenciaHoje = '2026-12-05';
    base.contas = [
      {
        id: 'principal',
        nome: 'Conta 1',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 10000, // R$ 100 positive right now
        dataBaseSaldo: '2026-12-05',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
      {
        id: 'sec',
        nome: 'Conta 2',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 0,
        dataBaseSaldo: '2026-12-05',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: null, // unknown charges on 2nd account
        encargosPendentesData: null,
      },
    ];
    base.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 400000,
      liquidoAntesConsignadoCentavos: 400000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-12',
      dataPrimeiroCreditoPrevisto: '2026-12-28',
      diaHabitualCredito: 28,
    };
    base.movimentos = [
      {
        id: 'conta-grande',
        tipo: 'saida',
        descricao: 'Aluguel',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 150000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-12-18',
        dataVencimento: '2026-12-18',
        dataPagamento: null,
        mesFinanciado: '2026-12',
        essencial: true,
        criadoEm: '2026-12-05T00:00:00Z',
      },
    ];

    const diag = gerarDiagnosticoFinanceiro(base);
    expect(diag.avisoPrincipal.titulo).toContain('18/12/2026');
    expect(diag.avisoPrincipal.titulo).not.toContain('2026-12-18');

    // Negative balance across accounts detects unknown charges on 2nd account
    base.contas[0].saldoInicialSemLimiteCentavos = -50000;
    const guia = gerarGuiaAssistenteLeigo(base);
    expect(guia.fazerAgora.some((a) => a.titulo.includes('juros do cheque especial'))).toBe(true);

    // Full interview summary flags blank card invoice & unknown reserve liquidity
    const rascunho = criarRascunhoEntrevistaCompleta();
    rascunho.usaCartaoCredito = true;
    const card = criarCartaoRascunho(1);
    card.modoValor = 'atual';
    card.faturaAtualCentavos = null;
    rascunho.cartoes = [card];
    rascunho.temReservaSeparada = true;
    rascunho.valorReservaSeparadaCentavos = 100000;
    rascunho.liquidezReserva = 'nao_sei';

    const resumo = resumirRascunhoEntrevista(rascunho);
    expect(resumo.itensInformarDepois.some((i) => i.includes('Valor da fatura atual'))).toBe(true);
    expect(resumo.itensInformarDepois.some((i) => i.includes('Prazo de resgate da reserva'))).toBe(
      true,
    );
  });

  it('detecta corretamente Android, iPhone Safari, iPhone Chrome, iPadOS (MacIntel touch) e Desktop', () => {
    const android = detectarPlataforma({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
    });
    expect(android.so).toBe('android');
    expect(android.ehAndroid).toBe(true);
    expect(android.ehIOS).toBe(false);
    expect(android.rotuloEstiloUX).toContain('Material 3');

    const iphoneSafari = detectarPlataforma({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
    });
    expect(iphoneSafari.so).toBe('ios');
    expect(iphoneSafari.ehIOS).toBe(true);
    expect(iphoneSafari.ehSafariIOS).toBe(true);
    expect(iphoneSafari.ehIPad).toBe(false);
    expect(iphoneSafari.rotuloEstiloUX).toContain('Apple HIG');

    const iphoneChrome = detectarPlataforma({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
    });
    expect(iphoneChrome.so).toBe('ios');
    expect(iphoneChrome.ehSafariIOS).toBe(false);

    const ipadOS = detectarPlataforma({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 5,
    });
    expect(ipadOS.so).toBe('ios');
    expect(ipadOS.ehIPad).toBe(true);
    expect(ipadOS.ehSafariIOS).toBe(true);

    const desktop = detectarPlataforma({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      platform: 'Win32',
      maxTouchPoints: 0,
    });
    expect(desktop.so).toBe('desktop');
    expect(desktop.ehDesktop).toBe(true);
    expect(desktop.ehMobile).toBe(false);
  });

  it('avalia gasto à vista antes do salário do dia 30 e prospecta lista combinada de gastos futuros nos próximos 6 meses', () => {
    const base = criarEstadoVazio(false);
    base.inicializado = true;
    base.entrevistaConcluida = true;
    base.dataReferenciaHoje = '2026-12-18';
    base.contas = [
      {
        id: 'principal',
        nome: 'Conta principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 20000, // R$ 200 today before salary
        dataBaseSaldo: '2026-12-18',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    base.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 400000, // R$ 4.000/month
      liquidoAntesConsignadoCentavos: 400000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-12',
      dataPrimeiroCreditoPrevisto: null,
      diaHabitualCredito: 30,
    };
    base.categorias = [
      {
        id: 'fixas',
        nome: 'Gastos do mês',
        baseMensalCentavos: 250000, // R$ 2.500/month -> R$ 1.500 surplus/month
        metaTesteCentavos: 250000,
        diaVencimento: 10,
        essencial: false,
        flexivelSemanal: false,
        icone: 'Home',
        ativa: true,
      },
    ];

    // 1. Pix of R$ 500 TODAY (before Dec 30 salary) -> does NOT fit today (short R$ 300), DOES fit after salary!
    const simHoje = simularCompraCabeComprar(base, {
      valorTotalCentavos: 50000,
      meioPagamento: 'pix',
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2026-12',
      gastarAntesDoProximoSalario: true,
    });
    expect(simHoje.avaliacaoCaixaHoje.aplicavel).toBe(true);
    expect(simHoje.avaliacaoCaixaHoje.proximaEntradaSalarialData).toBe('2026-12-30');
    expect(simHoje.avaliacaoCaixaHoje.cabeHojeAntesSalario).toBe(false);
    expect(simHoje.avaliacaoCaixaHoje.faltaHojeCentavos).toBe(30000);
    expect(simHoje.avaliacaoCaixaHoje.cabeAposProximoSalario).toBe(true);
    expect(simHoje.cabeSemNegativar).toBe(false);
    expect(simHoje.projecaoCompletaMeses).toHaveLength(6);

    // 2. Waiting until AFTER Dec 30 salary -> fits cleanly across all 6 months!
    const simPosSalario = simularCompraCabeComprar(base, {
      valorTotalCentavos: 50000,
      meioPagamento: 'pix',
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2026-12',
      gastarAntesDoProximoSalario: false,
    });
    expect(simPosSalario.avaliacaoCaixaHoje.aplicavel).toBe(false);
    expect(simPosSalario.cabeSemNegativar).toBe(true);

    // 3. Multi-expense future basket: R$ 600 in Jan + R$ 900 in Feb -> both fit; adding R$ 2.000 in Feb breaks Feb!
    const planoOk = simularPlanoGastosFuturos(base, [
      {
        id: 'g1',
        descricao: 'Manutenção',
        valorTotalCentavos: 60000,
        meioPagamento: 'pix',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2027-01',
      },
      {
        id: 'g2',
        descricao: 'Curso',
        valorTotalCentavos: 90000,
        meioPagamento: 'pix',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2027-02',
      },
    ]);
    expect(planoOk.cabeSemNegativar).toBe(true);
    expect(planoOk.totalPlanejadoCentavos).toBe(150000);
    expect(planoOk.meses).toHaveLength(6);
    expect(planoOk.impactoNaReservaCentavos).toBe(-150000);

    const planoEstouro = simularPlanoGastosFuturos(base, [
      {
        id: 'g1',
        descricao: 'Viagem grande',
        valorTotalCentavos: 200000,
        meioPagamento: 'pix',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2027-02',
      },
    ]);
    expect(planoEstouro.cabeSemNegativar).toBe(false);
    expect(planoEstouro.primeiroMesNegativo).toBe('2027-02');
  });

  it('cobre regressões A3, A5, A6 e A9: compra no mês da virada, caixa inconclusivo hoje, essenciais na reserva, folha em alertas e pagamento cancelado no rotativo', () => {
    // A3: Card purchase in rollover month (< primeiroMesFinanciado) MUST hit impact and fail when exceeding transition cash
    const demo = criarEstadoDemo();
    demo.contas[0].saldoInicialSemLimiteCentavos = 100000; // R$ 1.000 positive
    const simVirada = simularCompraCabeComprar(demo, {
      valorTotalCentavos: 300000, // 3x R$ 1.000 starting 2030-12 (rollover month!)
      meioPagamento: 'credito',
      cartaoId: 'c1',
      quantidadeParcelas: 3,
      primeiroMesVencimento: '2030-12',
    });
    expect(simVirada.projecaoCompletaMeses[0].competencia).toBe('2030-12');
    expect(simVirada.impactoNaReservaCentavos).toBe(-300000);

    const cestaVirada = simularPlanoGastosFuturos(demo, [
      {
        id: 'vir-1',
        descricao: 'Compra grande dez',
        valorTotalCentavos: 1000000, // R$ 10.000 in 2030-12
        meioPagamento: 'credito',
        cartaoId: 'c1',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2030-12',
      },
    ]);
    expect(cestaVirada.cabeSemNegativar).toBe(false);
    expect(cestaVirada.impactoNaReservaCentavos).toBe(-1000000);
    expect(cestaVirada.meses[0].competencia).toBe('2030-12');

    // A5: Inconclusive today cash (unknown charges on positive account) MUST NOT approve Pix today
    const incomp = criarEstadoVazio(false);
    incomp.inicializado = true;
    incomp.dataReferenciaHoje = '2026-12-10';
    incomp.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 200000,
        dataBaseSaldo: '2026-12-10',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: null, // unknown!
        encargosPendentesData: null,
      },
    ];
    incomp.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 400000,
      liquidoAntesConsignadoCentavos: 400000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-12',
      dataPrimeiroCreditoPrevisto: null,
      diaHabitualCredito: 30,
    };
    const simIncomp = simularCompraCabeComprar(incomp, {
      valorTotalCentavos: 50000,
      meioPagamento: 'pix',
      quantidadeParcelas: 1,
      primeiroMesVencimento: '2026-12',
      gastarAntesDoProximoSalario: true,
    });
    expect(simIncomp.avaliacaoCaixaHoje.inconclusivoHoje).toBe(true);
    expect(simIncomp.avaliacaoCaixaHoje.cabeHojeAntesSalario).toBe(false);
    expect(simIncomp.cabeSemNegativar).toBe(false);

    // A6: calcularValorQueCabeReservarAgora reserves essential categories & considers folha salary
    incomp.contas[0].encargosPendentesCentavos = 0;
    incomp.categorias = [
      {
        id: 'moradia',
        nome: 'Moradia',
        baseMensalCentavos: 180000,
        metaTesteCentavos: 180000,
        diaVencimento: 15,
        essencial: true,
        flexivelSemanal: false,
        icone: 'Home',
        ativa: true,
      },
    ];
    const capRes = calcularValorQueCabeReservarAgora(incomp, '2026-12-10');
    expect(capRes.completo).toBe(true);
    // R$ 2.000 balance minus R$ 1.800 essential housing on Dec 15 -> at most R$ 200 safe to reserve!
    expect(capRes.valorCentavos).toBe(20000);
    // And avaliarAlertasFinanceiros detects firm salary from folha (not stuck on 7-day partial window!)
    // Add an essential bill on day 22 (12 days ahead, between day 8 and day 29) exceeding current balance -> MUST be caught in full window!
    const comObrigDia22: EstadoApp = {
      ...incomp,
      movimentos: [
        {
          id: 'obrig-dia-22',
          tipo: 'saida',
          descricao: 'Escola',
          contaId: 'principal',
          categoriaId: null,
          meioPagamento: 'pix',
          estado: 'previsto',
          origem: 'informado',
          valorPrevistoCentavos: 250000,
          valorRealizadoCentavos: null,
          desvioCentavos: 0,
          dataOcorrencia: '2026-12-22',
          dataVencimento: '2026-12-22',
          dataPagamento: null,
          mesFinanciado: '2026-12',
          essencial: true,
          criadoEm: '2026-12-10T00:00:00Z',
        },
      ],
    };
    const alFolha = avaliarAlertasFinanceiros(comObrigDia22, { dataCivil: '2026-12-10' });
    expect(alFolha.janelaParcial).toBe(false);
    expect(
      alFolha.ativos.some(
        (a) =>
          (a.regra === 'essencial_sem_cobertura' || a.regra === 'falta_antes_da_entrada') &&
          a.dataCritica === '2026-12-22' &&
          a.cenario === 'prudente',
      ),
    ).toBe(true);

    // A9: Canceled card payments on revolving invoice MUST NOT reduce revolving debt in inventory
    const rot = criarEstadoVazio(false);
    rot.cartoes = [
      {
        id: 'c-rot',
        nome: 'Cartão Rotativo',
        diaFechamento: 1,
        diaVencimento: 10,
        limiteTotalCentavos: 500000,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-12',
        coberturaPadraoRecorrencias: 'incluida',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        compras: [],
        faturas: [
          {
            mesVencimento: '2026-12',
            status: 'fechada',
            totalReferenciaCentavos: 100000,
            totalFechadoCentavos: 100000,
            dataConferenciaReferencia: '2026-12-01',
            dataFechamentoEfetiva: '2026-12-01',
            dataVencimentoEfetiva: '2026-12-10',
            encargosParcialPendentes: true,
            divergenciaConciliada: true,
            rotativoAtivo: true,
          },
        ],
        pagamentos: [
          {
            id: 'pag-cancel',
            cartaoId: 'c-rot',
            mesVencimento: '2026-12',
            contaId: 'principal',
            dataPagamento: '2026-12-10',
            valorCentavos: 60000,
            movimentoId: 'm1',
            idempotencyKey: 'k1',
            cancelado: true,
          },
        ],
      },
    ];
    const inv = montarInventarioUnificadoDividas(rot);
    expect(inv).toHaveLength(1);
    expect(inv[0].saldoQuitacaoCentavos).toBe(100000);
  });

  it('cobre regressões S3, S5 e S6: salário importado/estimativa, salário no próprio dia, A1 com recorrências, fatura incompleta vencida e simuladores alinhados', () => {
    // S3-A: Imported salary movement with origem: 'estimativa' must NOT be discarded in alerts or reserve capacity
    const estImportSal = criarEstadoVazio(false);
    estImportSal.inicializado = true;
    estImportSal.dataReferenciaHoje = '2026-12-10';
    estImportSal.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 100000, // R$ 1.000
        dataBaseSaldo: '2026-12-10',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estImportSal.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 300000,
      liquidoAntesConsignadoCentavos: 300000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-12',
      dataPrimeiroCreditoPrevisto: '2026-12-28',
      diaHabitualCredito: 28,
    };
    estImportSal.movimentos = [
      {
        id: 'sal-imp',
        chaveOcorrencia: 'salario:2026-12',
        tipo: 'entrada',
        descricao: 'Salário importado',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'folha',
        estado: 'previsto',
        origem: 'estimativa',
        valorPrevistoCentavos: 300000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-12-28',
        dataVencimento: '2026-12-28',
        dataPagamento: null,
        mesFinanciado: '2026-12',
        criadoEm: '2026-12-10T00:00:00Z',
      },
      {
        id: 'conta-dia-22',
        tipo: 'saida',
        descricao: 'Condomínio',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 120000, // R$ 1.200 on Dec 22 (> R$ 1.000 balance before Dec 28 salary)
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-12-22',
        dataVencimento: '2026-12-22',
        dataPagamento: null,
        mesFinanciado: '2026-12',
        essencial: true,
        criadoEm: '2026-12-10T00:00:00Z',
      },
      {
        id: 'conta-dia-30',
        tipo: 'saida',
        descricao: 'Internet pós-salário',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 50000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-12-30',
        dataVencimento: '2026-12-30',
        dataPagamento: null,
        mesFinanciado: '2026-12',
        essencial: true,
        criadoEm: '2026-12-10T00:00:00Z',
      },
    ];
    const alSalImp = avaliarAlertasFinanceiros(estImportSal, { dataCivil: '2026-12-10' });
    expect(alSalImp.janelaParcial).toBe(false);
    expect(
      alSalImp.ativos.some(
        (a) => a.regra === 'essencial_sem_cobertura' && a.dataCritica === '2026-12-22',
      ),
    ).toBe(true);

    // Reserve capacity with imported estimativa salary: balance R$ 1.000, bill Dec 22 R$ 400 (balance -> 600), salary Dec 28 +3.000 (-> 3.600), bill Dec 30 R$ 800 (-> 2.800) => min is R$ 600 (if salary were dropped, min would be -200 -> 0!)
    const estResSalImp: EstadoApp = {
      ...estImportSal,
      movimentos: [
        estImportSal.movimentos[0],
        { ...estImportSal.movimentos[1], valorPrevistoCentavos: 40000 },
        { ...estImportSal.movimentos[2], valorPrevistoCentavos: 80000 },
      ],
    };
    const capSalImp = calcularValorQueCabeReservarAgora(estResSalImp, '2026-12-10');
    expect(capSalImp.completo).toBe(true);
    expect(capSalImp.valorCentavos).toBe(60000);

    // S3-B: Salary on the exact same day (dataCivil === dtSal) must NOT double-credit today nor collapse alert window to 0 days
    const estSalHoje = criarEstadoVazio(false);
    estSalHoje.inicializado = true;
    estSalHoje.dataReferenciaHoje = '2026-12-10';
    estSalHoje.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 50000, // R$ 500 today (salary already in balance!)
        dataBaseSaldo: '2026-12-10',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estSalHoje.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 300000,
      liquidoAntesConsignadoCentavos: 300000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-12',
      dataPrimeiroCreditoPrevisto: null,
      diaHabitualCredito: 10, // Same day as dataCivil!
    };
    estSalHoje.movimentos = [
      {
        id: 'conta-dia-15',
        tipo: 'saida',
        descricao: 'Energia',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 40000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-12-15',
        dataVencimento: '2026-12-15',
        dataPagamento: null,
        mesFinanciado: '2026-12',
        essencial: true,
        criadoEm: '2026-12-10T00:00:00Z',
      },
      {
        id: 'conta-dia-20',
        tipo: 'saida',
        descricao: 'Aluguel',
        contaId: 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: 30000,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: '2026-12-20',
        dataVencimento: '2026-12-20',
        dataPagamento: null,
        mesFinanciado: '2026-12',
        essencial: true,
        criadoEm: '2026-12-10T00:00:00Z',
      },
    ];
    // Balance R$ 500 - R$ 400 (day 15) - R$ 300 (day 20) = -R$ 200 -> reserve capacity MUST be 0 (not boosted by phantom R$ 3.000 today!)
    const capSalHoje = calcularValorQueCabeReservarAgora(estSalHoje, '2026-12-10');
    expect(capSalHoje.completo).toBe(true);
    expect(capSalHoje.valorCentavos).toBe(0);
    // And alert window MUST advance to 2027-01-10 (not collapse to 2026-12-10) catching the day-20 shortage!
    const alSalHoje = avaliarAlertasFinanceiros(estSalHoje, { dataCivil: '2026-12-10' });
    expect(alSalHoje.janelaParcial).toBe(false);
    expect(
      alSalHoje.ativos.some(
        (a) => a.regra === 'essencial_sem_cobertura' && a.dataCritica === '2026-12-20',
      ),
    ).toBe(true);

    // S5-A: Average-based card WITH recurring subscription in previous month (no faturas entry, no purchases/installments) must NOT generate phantom overdue invoice
    const estMediaRec = criarEstadoVazio(false);
    estMediaRec.inicializado = true;
    estMediaRec.dataReferenciaHoje = '2026-12-18';
    estMediaRec.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 300000,
        dataBaseSaldo: '2026-12-18',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estMediaRec.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 400000,
      liquidoAntesConsignadoCentavos: 400000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2026-12',
      dataPrimeiroCreditoPrevisto: null,
      diaHabitualCredito: 30,
    };
    estMediaRec.cartoes = [
      {
        id: 'c-media-rec',
        nome: 'Cartão Média Rec',
        diaFechamento: 5,
        diaVencimento: 10,
        limiteTotalCentavos: 500000,
        mediaMensalCentavos: 60000,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-11', // Recurrence already active in previous month!
        coberturaPadraoRecorrencias: 'media_total',
        coberturaPorFatura: [],
        recorrenciasMensais: [
          {
            id: 'rec-1',
            nome: 'Streaming',
            valorPrevistoCentavos: 5000,
            tipo: 'assinatura',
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
        faturas: [
          {
            mesVencimento: '2026-12',
            totalReferenciaCentavos: null,
            dataConferenciaReferencia: '2026-12-18',
            status: 'paga',
            totalFechadoCentavos: 0,
            dataFechamentoEfetiva: null,
            dataVencimentoEfetiva: null,
            encargosParcialPendentes: false,
            divergenciaConciliada: true,
          },
        ],
        compras: [],
        pagamentos: [],
      },
    ];
    expect(
      avaliarAlertasFinanceiros(estMediaRec, { dataCivil: '2026-12-18' }).ativos.some(
        (a) => a.regra === 'fatura_vencida_em_aberto',
      ),
    ).toBe(false);
    expect(calcularQuantoCabeGastarHoje(estMediaRec, '2026-12-18').compromissosNoHorizonteCentavos).toBe(0);
    expect(calcularValorQueCabeReservarAgora(estMediaRec, '2026-12-18').valorCentavos).toBe(300000);
    expect(calcularFluxo13Semanas(estMediaRec, { dataHoje: '2026-12-18' }).semanas[0].saidasCentavos).toBe(0);

    // S5-B: Incomplete invoice in compAtual with due date < dataCivil (and compAtual >= primeiroMesVencimentoRecorrencias) MUST block reserve capacity and today's safe-to-spend
    const estFatIncomp = criarEstadoVazio(false);
    estFatIncomp.inicializado = true;
    estFatIncomp.dataReferenciaHoje = '2026-12-18';
    estFatIncomp.contas = estMediaRec.contas;
    estFatIncomp.folha = estMediaRec.folha;
    estFatIncomp.cartoes = [
      {
        id: 'c-incomp',
        nome: 'Cartão Incompleto',
        diaFechamento: 3,
        diaVencimento: 10, // Dec 10 < Dec 18
        limiteTotalCentavos: null,
        mediaMensalCentavos: null,
        mediaCobreApenasDemaisGastos: false,
        origemReferencia: null,
        primeiroMesVencimentoRecorrencias: '2026-12',
        coberturaPadraoRecorrencias: 'a_conferir',
        coberturaPorFatura: [],
        recorrenciasMensais: [],
        parcelamentosObservados: [],
        faturas: [],
        compras: [],
        pagamentos: [],
      },
    ];
    const capIncomp = calcularValorQueCabeReservarAgora(estFatIncomp, '2026-12-18');
    expect(capIncomp.completo).toBe(false);
    expect(capIncomp.valorCentavos).toBeNull();
    const hojeIncomp = calcularQuantoCabeGastarHoje(estFatIncomp, '2026-12-18');
    expect(hojeIncomp.conclusivo).toBe(false);
    expect(hojeIncomp.disponivelParaExtrasHojeCentavos).toBeNull();

    // S6: simularCompraCabeComprar aligns primeiroMesNegativo, 2+ pre-horizon months, and credit without cartaoId
    const estS6 = criarEstadoVazio(false);
    estS6.inicializado = true;
    estS6.dataReferenciaHoje = '2026-12-05';
    estS6.contas = [
      {
        id: 'principal',
        nome: 'Principal',
        tipo: 'corrente',
        saldoInicialSemLimiteCentavos: 200000,
        dataBaseSaldo: '2026-12-05',
        incluirNoCaixaOperacional: true,
        encargosPendentesCentavos: 0,
        encargosPendentesData: null,
      },
    ];
    estS6.folha = {
      competenciaReferencia: '2026-12',
      liquidoCreditadoCentavos: 300000,
      liquidoAntesConsignadoCentavos: 300000,
      consignadoJaRetido: false,
      primeiroMesFinanciado: '2027-02', // 2 months ahead -> 2026-12 and 2027-01 are both pre-horizon!
      dataPrimeiroCreditoPrevisto: '2027-01-29',
      diaHabitualCredito: 29,
    };
    const simSemCartao = simularCompraCabeComprar(estS6, {
      valorTotalCentavos: 50000,
      meioPagamento: 'credito',
      cartaoId: null,
      quantidadeParcelas: 3,
      primeiroMesVencimento: '2027-02',
    });
    expect(simSemCartao.impactoNaReservaCentavos).toBe(-50000);

    const plano2Pre = simularPlanoGastosFuturos(estS6, [
      {
        id: 'pre-1',
        descricao: 'Gasto Dez',
        valorTotalCentavos: 40000,
        meioPagamento: 'pix',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2026-12',
      },
      {
        id: 'pre-2',
        descricao: 'Gasto Jan',
        valorTotalCentavos: 60000,
        meioPagamento: 'pix',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2027-01',
      },
    ]);
    expect(plano2Pre.meses[0].competencia).toBe('2026-12');
    expect(plano2Pre.meses[0].resultadoAntesCentavos).toBe(200000);
    expect(plano2Pre.meses[0].resultadoDepoisCentavos).toBe(160000);
    expect(plano2Pre.meses[0].acumuladoDepoisCentavos).toBe(160000);
    expect(plano2Pre.meses[1].competencia).toBe('2027-01');
    expect(plano2Pre.meses[1].resultadoAntesCentavos).toBe(160000);
    expect(plano2Pre.meses[1].resultadoDepoisCentavos).toBe(100000);
    expect(plano2Pre.meses[1].acumuladoAntesCentavos).toBe(200000);
    expect(plano2Pre.meses[1].acumuladoDepoisCentavos).toBe(100000);
    expect(plano2Pre.cabeSemNegativar).toBe(true);
    expect(plano2Pre.primeiroMesNegativo).toBeNull();

    // S10: When the 2nd pre-horizon month exceeds the remaining R$ 1.600 transition cash (R$ 1.800 in 2027-01), it MUST flag 2027-01
    const plano2PreEstouro = simularPlanoGastosFuturos(estS6, [
      {
        id: 'pre-1',
        descricao: 'Gasto Dez',
        valorTotalCentavos: 40000,
        meioPagamento: 'pix',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2026-12',
      },
      {
        id: 'pre-2-alto',
        descricao: 'Gasto Jan alto',
        valorTotalCentavos: 180000,
        meioPagamento: 'pix',
        quantidadeParcelas: 1,
        primeiroMesVencimento: '2027-01',
      },
    ]);
    expect(plano2PreEstouro.meses[1].resultadoAntesCentavos).toBe(160000);
    expect(plano2PreEstouro.meses[1].resultadoDepoisCentavos).toBe(-20000);
    expect(plano2PreEstouro.cabeSemNegativar).toBe(false);
    expect(plano2PreEstouro.primeiroMesNegativo).toBe('2027-01');

    // Same 2-month pre-horizon transition-cash behavior in simularCompraCabeComprar (2x card across 2026-12 and 2027-01)
    const estS10Card: EstadoApp = {
      ...estS6,
      cartoes: [
        {
          id: 'c-pre',
          nome: 'Cartão Pré',
          diaFechamento: 5,
          diaVencimento: 10,
          limiteTotalCentavos: 500000,
          mediaMensalCentavos: null,
          mediaCobreApenasDemaisGastos: false,
          origemReferencia: null,
          primeiroMesVencimentoRecorrencias: '2026-12',
          coberturaPadraoRecorrencias: 'incluida',
          coberturaPorFatura: [],
          recorrenciasMensais: [],
          parcelamentosObservados: [],
          faturas: [
            {
              mesVencimento: '2026-12',
              totalReferenciaCentavos: 0,
              dataConferenciaReferencia: '2026-12-05',
              status: 'aberta',
              totalFechadoCentavos: null,
              dataFechamentoEfetiva: null,
              dataVencimentoEfetiva: null,
              encargosParcialPendentes: false,
              divergenciaConciliada: false,
            },
            {
              mesVencimento: '2027-01',
              totalReferenciaCentavos: 0,
              dataConferenciaReferencia: '2026-12-05',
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
      ],
    };
    const sim2PreOk = simularCompraCabeComprar(estS10Card, {
      valorTotalCentavos: 100000, // 2x R$ 500 -> Dez: 2000->1500, Jan: 1500->1000 (both >= 0!)
      meioPagamento: 'credito',
      cartaoId: 'c-pre',
      quantidadeParcelas: 2,
      primeiroMesVencimento: '2026-12',
    });
    expect(sim2PreOk.projecaoCompletaMeses[0].resultadoAntesCentavos).toBe(200000);
    expect(sim2PreOk.projecaoCompletaMeses[0].resultadoDepoisCentavos).toBe(150000);
    expect(sim2PreOk.projecaoCompletaMeses[1].resultadoAntesCentavos).toBe(150000);
    expect(sim2PreOk.projecaoCompletaMeses[1].resultadoDepoisCentavos).toBe(100000);
    expect(sim2PreOk.cabeSemNegativar).toBe(true);
    expect(sim2PreOk.primeiroMesNegativo).toBeNull();
  });
});
