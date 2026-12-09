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
} from './cashflow';
import { gerarDiagnosticoFinanceiro, gerarGuiaAssistenteLeigo } from './assistant';
import { detectarPlataforma } from './platform';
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
});
