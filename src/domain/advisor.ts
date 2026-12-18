import type {
  Centavos,
  Competencia,
  EstadoApp,
  FocoFinanceiroPrincipal,
  HabitoDesafioFinanceiro,
  PerfilFinanceiroUsuario,
} from './types';
import {
  calcularProjecaoMultiMeses,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
} from './cashflow';
import {
  calcularFluxo13Semanas,
  montarInventarioUnificadoDividas,
  type ResultadoFluxo13Semanas,
} from './calculators';
import { contarPendenciasEntrevista } from './interview';
import { formatBRL } from './money';
import { extrairCompetencia, formatarDataBR, parsearCompetencia } from './date';
import type { SeveridadeAlerta } from './assistant';

// ============================================================================
// PDF Guide Knowledge Base: Triage, Budget Methods, Habits, 90-Day Plan,
// Negotiation Scripts, Fraud Shield, Public Tools & Extended Glossary
// ============================================================================

export type SituacaoTriagemId =
  | 'falta_essencial'
  | 'credito_caro'
  | 'descasamento_datas'
  | 'sobra_sem_destino'
  | 'base_equilibrada';

export type MetodoOrcamentoId =
  | 'base_zero'
  | 'envelopes'
  | 'previsao_movel'
  | 'poupanca_automatica';

export type DestinoRecomendacao =
  | 'hoje'
  | 'calendario'
  | 'cartoes'
  | 'plano'
  | 'dividas'
  | 'simular'
  | 'assistente'
  | 'revisao'
  | 'entrevista';

export interface IndicadorDecisaoPainel {
  id:
    | 'menor_saldo_13s'
    | 'peso_dividas'
    | 'folga_recorrente'
    | 'cobertura_reserva'
    | 'erro_previsao'
    | 'patrimonio_liquido';
  nome: string;
  valorTexto: string;
  referencia: string;
  situacao: 'ok' | 'atencao' | 'critico';
  sePiorar: string;
}

export interface RecomendacaoDirecionada {
  id: string;
  prioridade: number;
  categoria: 'protecao' | 'caixa' | 'dividas' | 'orcamento' | 'reserva' | 'investimentos' | 'habito';
  severidade: SeveridadeAlerta;
  titulo: string;
  porQueImporta: string;
  oQueFazer: string;
  referenciaGuia: string;
  acaoRotulo: string;
  destino: DestinoRecomendacao;
  subAba?: string;
}

export interface EtapaPlano90Dias {
  id: string;
  periodo: string;
  titulo: string;
  trabalhoPrincipal: string;
  resultadoVerificavel: string;
  concluidoAuto: boolean;
  concluidoManual: boolean;
  concluido: boolean;
  destino: DestinoRecomendacao;
  subAba?: string;
  acaoRotulo: string;
}

export interface AlocacaoBaseZeroSugerida {
  rotulo: string;
  valorCentavos: Centavos;
  percentual: number;
  cor: string;
  nota: string;
}

export interface InterpretacaoRealidadeFinanceira {
  situacaoId: SituacaoTriagemId;
  situacaoTitulo: string;
  situacaoSelo: string;
  severidade: SeveridadeAlerta;
  leituraRealidade: string;
  primeiraAcaoGuia: string;

  /** Adaptive Budgeting Method (PDF p. 05) */
  metodoOrcamento: {
    id: MetodoOrcamentoId;
    nome: string;
    quandoUsar: string;
    comoAplicar: string;
    motivoEscolha: string;
    alocacaoBaseZero: AlocacaoBaseZeroSugerida[];
  };

  /** Behavioral intervention tailored to user's habit challenge (PDF p. 11) */
  intervencaoComportamental: {
    desafio: string;
    mudancaRotina: string;
    comoTestar: string;
  };

  /** CVM-calibrated emergency reserve sizing (PDF p. 09 & p. 32) */
  reservaCalibrada: {
    despesaEssencialMensalCentavos: Centavos;
    mesesRecomendados: number;
    motivoMeses: string;
    metaIdealCentavos: Centavos;
    metaPrimeiroDegrauCentavos: Centavos;
    coberturaAtualMeses: number;
    regraDuasCamadas: string;
  };

  /** Realistic debt negotiation ceiling & pre-filled scripts (PDF p. 18) */
  negociacao: {
    rendaConservadoraCentavos: Centavos;
    essenciaisCentavos: Centavos;
    outrasObrigacoesCentavos: Centavos;
    margemSegurancaCentavos: Centavos;
    limiteMensalRealistaCentavos: Centavos;
    superendividamentoSinal: boolean;
    roteiroInicio: string;
    roteiroContraproposta: string;
  };

  /** Irregular income / small business guidance (PDF pp. 10, 27–28) */
  rendaIrregularGuia: {
    aplicavel: boolean;
    retiradaPrudenteCentavos: Centavos | null;
    dicaPrincipal: string;
    cuidados: string[];
  };

  /** 6 Decision-Driving Indicators (PDF p. 26) */
  indicadores: IndicadorDecisaoPainel[];

  /** 13-week rolling cashflow summary (PDF p. 06 & Ficha p. 51) */
  fluxo13Semanas: ResultadoFluxo13Semanas;

  /** Prioritized actionable improvement steps */
  planoMelhoria: RecomendacaoDirecionada[];

  /** Personalized 90-day roadmap (PDF p. 49) */
  plano90Dias: EtapaPlano90Dias[];
  progresso90DiasPct: number;

  /** Whether user has completed the reality profile interview */
  perfilPreenchido: boolean;
}

// ============================================================================
// Core Deterministic Reality Interpretation Engine
// ============================================================================

export function interpretarRealidadeFinanceira(
  estado: EstadoApp,
  competenciaSelecionada?: Competencia,
): InterpretacaoRealidadeFinanceira {
  const perfil: PerfilFinanceiroUsuario | null = estado.perfilFinanceiro ?? null;
  const saldos = calcularSaldosContas(estado);
  const hojeCalc = calcularQuantoCabeGastarHoje(estado);
  const proj = calcularProjecaoMultiMeses(estado, 6);
  const compRef = competenciaSelecionada ?? proj.virada.primeiroMesFinanciado;
  const mesRef = proj.meses.find((m) => m.competencia === compRef) ?? proj.meses[0] ?? null;
  const fluxo13 = calcularFluxo13Semanas(estado, {
    pisoCaixaDesejadoCentavos: perfil?.pisoCaixaDesejadoCentavos ?? 0,
  });

  const dividas = montarInventarioUnificadoDividas(estado);
  const temContaOperacionalNegativa = estado.contas.some(
    (c) => c.incluirNoCaixaOperacional && (saldos.porConta[c.id] ?? 0) < 0,
  );
  const somaSaldosNegativosOp = estado.contas
    .filter((c) => c.incluirNoCaixaOperacional)
    .reduce((acc, c) => acc + Math.abs(Math.min(0, saldos.porConta[c.id] ?? 0)), 0);
  const temRotativoCartao = estado.cartoes.some((c) => c.faturas.some((f) => f.rotativoAtivo));
  const temDividaCara =
    saldos.saldoOperacionalRealCentavos < 0 ||
    temContaOperacionalNegativa ||
    temRotativoCartao ||
    Boolean(perfil?.usaChequeEspecialOuRotativo) ||
    dividas.some((d) => d.taxaMensalBp >= 300 || d.modalidade === 'cartao_rotativo' || d.modalidade === 'cheque_especial');

  const temGarantiaRisco =
    Boolean(perfil?.temGarantiaEmRisco) || dividas.some((d) => d.possuiGarantiaEssencial && d.emAtraso);

  // Core monthly figures
  const ajudaAtivaCentavos = estado.ajudaMensal?.ativa ? Math.max(0, estado.ajudaMensal.valorCentavos) : 0;
  const rendaRecorrente = (estado.folha?.liquidoCreditadoCentavos ?? 0) + ajudaAtivaCentavos;
  const rendaAntesConsignado =
    (estado.folha?.liquidoAntesConsignadoCentavos ?? 0) + ajudaAtivaCentavos;

  const rendaMesFracoValida =
    perfil?.estabilidadeRenda !== 'estavel' &&
    perfil?.rendaMesFracoCentavos &&
    perfil.rendaMesFracoCentavos > 0
      ? perfil.rendaMesFracoCentavos
      : null;
  const rendaConservadora =
    rendaMesFracoValida ?? (estado.folha?.liquidoCreditadoCentavos ?? rendaRecorrente);

  const despesasEssenciaisMensais = estado.categorias
    .filter((c) => c.ativa && c.essencial)
    .reduce(
      (acc, c) => acc + (estado.planejamento.metasDeCorteAtivas ? c.metaTesteCentavos : c.baseMensalCentavos),
      0,
    );
  const catParcelaEmp = estado.categorias.find((c) => c.ativa && c.id === 'parcela-emprestimo');
  const parcelaEmpEmCategoria = catParcelaEmp
    ? estado.planejamento.metasDeCorteAtivas
      ? catParcelaEmp.metaTesteCentavos
      : catParcelaEmp.baseMensalCentavos
    : 0;
  const despesasEssenciaisSemEmprestimo = Math.max(0, despesasEssenciaisMensais - parcelaEmpEmCategoria);

  const despesasForaCartoesTotal = estado.categorias
    .filter((c) => c.ativa)
    .reduce(
      (acc, c) => acc + (estado.planejamento.metasDeCorteAtivas ? c.metaTesteCentavos : c.baseMensalCentavos),
      0,
    );

  const faturasMes = mesRef?.faturasCartoesPrevistasCentavos ?? 0;
  const compHoje = extrairCompetencia(estado.dataReferenciaHoje);
  const { ano: anoHoje, mes: mesHoje } = parsearCompetencia(compHoje);
  const provisoesAtivasMes = estado.provisoes
    .filter((p) => p.ativa && !p.liquidada)
    .reduce((acc, p) => {
      const restante = Math.max(0, p.custoEsperadoCentavos - p.reservadoCentavos);
      if (restante <= 0) return acc;
      let mesesRest = 12;
      if (p.dataVencimento) {
        const { ano: av, mes: mv } = parsearCompetencia(extrairCompetencia(p.dataVencimento));
        const diff = (av - anoHoje) * 12 + (mv - mesHoje);
        mesesRest = Math.max(1, Math.min(12, diff <= 0 ? 1 : diff));
      }
      return acc + Math.round(restante / mesesRest);
    }, 0);

  const parcelasDividasObrigatorias = dividas.reduce((acc, d) => acc + d.pagamentoMinimoCentavos, 0);
  // Out-of-pocket debt payments not already retained in payroll (`consignadoJaRetido`)
  const parcelasDividasForaFolha = dividas
    .filter((d) => !(d.id === 'consignado-contrato-principal' && estado.folha?.consignadoJaRetido))
    .reduce((acc, d) => acc + d.pagamentoMinimoCentavos, 0);
  // Manual extra debts not already accounted for inside `parcela-emprestimo` category or retained payroll
  const parcelasDividasExtrasForaOrcamento = dividas
    .filter((d) => d.id !== 'consignado-contrato-principal')
    .reduce((acc, d) => acc + d.pagamentoMinimoCentavos, 0);

  const pesoDividasPct =
    rendaAntesConsignado > 0
      ? Math.round((parcelasDividasObrigatorias / rendaAntesConsignado) * 1000) / 10
      : parcelasDividasObrigatorias > 0
        ? 100
        : 0;

  // Recurring slack (excluding extraordinary inflows like 13th salary)
  const folgaRecorrenteCentavos =
    rendaRecorrente -
    despesasForaCartoesTotal -
    faturasMes -
    provisoesAtivasMes -
    parcelasDividasExtrasForaOrcamento;
  const entradasExtraMesRef = mesRef
    ? estado.movimentos
        .filter(
          (m) =>
            m.estado !== 'cancelado' &&
            m.tipo === 'entrada' &&
            m.mesFinanciado === mesRef.competencia &&
            Boolean(m.extraordinaria),
        )
        .reduce((acc, m) => acc + (m.valorRealizadoCentavos ?? m.valorPrevistoCentavos), 0)
    : 0;
  const dependeRendaExtraordinaria =
    entradasExtraMesRef > 0 &&
    (mesRef?.resultadoMesCentavos ?? -1) >= 0 &&
    (mesRef?.resultadoMesCentavos ?? 0) - entradasExtraMesRef < 0;

  // CVM-calibrated Emergency Reserve (PDF p. 09: 6–12 months based on stability, dependents, 2nd income)
  let mesesReservaRec = 6;
  const motivosMeses: string[] = [];
  if (perfil?.estabilidadeRenda === 'variavel' || perfil?.estabilidadeRenda === 'negocio_proprio') {
    mesesReservaRec += 3;
    motivosMeses.push('renda variável ou negócio próprio');
  } else if (perfil?.estabilidadeRenda === 'mista') {
    mesesReservaRec += 2;
    motivosMeses.push('parte variável na renda');
  }
  if (perfil?.possuiDependentes) {
    mesesReservaRec += 2;
    motivosMeses.push('presença de dependentes');
  }
  if (perfil?.possuiSegundaRendaCasa && (perfil.valorSegundaRendaCentavos ?? 0) > 0) {
    mesesReservaRec = Math.max(6, mesesReservaRec - 1);
    motivosMeses.push('existe segunda renda no domicílio');
  }
  mesesReservaRec = Math.max(6, Math.min(12, mesesReservaRec));

  const baseEssencialEstresse = Math.max(
    despesasEssenciaisMensais,
    despesasForaCartoesTotal > 0 ? Math.round(despesasForaCartoesTotal * 0.75) : 0,
  );
  const segundaRenda =
    perfil?.possuiSegundaRendaCasa && perfil.valorSegundaRendaCentavos
      ? Math.max(0, perfil.valorSegundaRendaCentavos)
      : 0;
  const deficitEstresseMensal = Math.max(
    Math.round(baseEssencialEstresse * 0.5),
    baseEssencialEstresse - segundaRenda,
  );
  const metaIdealReservaCentavos = deficitEstresseMensal * mesesReservaRec;
  const metaPrimeiroDegrauCentavos =
    estado.planejamento.metaInicialReservaCentavos > 0
      ? estado.planejamento.metaInicialReservaCentavos
      : Math.max(100000, baseEssencialEstresse);
  const saldoReservaPositivo = Math.max(0, saldos.saldoReservaSeparadaCentavos);
  const coberturaAtualMeses =
    deficitEstresseMensal > 0
      ? Math.round((saldoReservaPositivo / deficitEstresseMensal) * 10) / 10
      : saldoReservaPositivo >= metaPrimeiroDegrauCentavos
        ? mesesReservaRec
        : 0;

  // Forecast error from confirmed movements with predictions (PDF p. 26)
  const movsConfirmadosSaida = estado.movimentos.filter(
    (m) =>
      m.estado === 'confirmado' &&
      m.tipo === 'saida' &&
      m.valorRealizadoCentavos !== null &&
      m.valorPrevistoCentavos > 0,
  );
  const somaErrosAbs = movsConfirmadosSaida.reduce((acc, m) => acc + Math.abs(m.desvioCentavos), 0);
  const somaEfetivaSaidas = movsConfirmadosSaida.reduce(
    (acc, m) => acc + Math.abs(m.valorRealizadoCentavos ?? 0),
    0,
  );
  const erroPrevisaoPct =
    somaEfetivaSaidas > 0
      ? Math.round((somaErrosAbs / somaEfetivaSaidas) * 1000) / 10
      : somaErrosAbs > 0
        ? 100
        : 0;

  // Estimated Net Worth (PDF p. 04 & p. 26: Realizable assets - Debts, deduplicating overdraft!)
  const patrimonioInvestidoValido = perfil?.possuiInvestimentos
    ? Math.max(0, perfil.patrimonioInvestidoCentavos ?? 0)
    : 0;
  const totalAtivosRealizaveis =
    Math.max(0, saldos.saldoOperacionalRealCentavos) +
    saldoReservaPositivo +
    patrimonioInvestidoValido;
  const dividasChequeEspecial = dividas
    .filter((d) => d.modalidade === 'cheque_especial')
    .reduce((acc, d) => acc + d.saldoQuitacaoCentavos, 0);
  const outrasDividasPassivo = dividas
    .filter((d) => d.modalidade !== 'cheque_especial')
    .reduce((acc, d) => acc + d.saldoQuitacaoCentavos, 0);
  const totalPassivosConhecidos =
    Math.max(somaSaldosNegativosOp, dividasChequeEspecial) + outrasDividasPassivo;
  const patrimonioLiquidoCentavos = totalAtivosRealizaveis - totalPassivosConhecidos;

  // Negotiation Ceiling in a Weak Month (PDF p. 18)
  const margemSegurancaNeg = Math.min(30000, Math.round(rendaConservadora * 0.05));
  const outrasObrigacoesNeg = Math.max(0, faturasMes);
  const limiteNegociacao = Math.max(
    0,
    rendaConservadora - despesasEssenciaisSemEmprestimo - outrasObrigacoesNeg - margemSegurancaNeg,
  );
  const superendividamentoSinal =
    Boolean(perfil?.parcelasNaoCabemNaRenda) ||
    (parcelasDividasObrigatorias > 0 &&
      despesasEssenciaisSemEmprestimo + parcelasDividasForaFolha > rendaConservadora);

  // =========================================================================
  // 1. Primary Triage Classification ("O que resolver primeiro", PDF p. 03)
  // =========================================================================
  let situacaoId: SituacaoTriagemId;
  let situacaoTitulo: string;
  let situacaoSelo: string;
  let severidade: SeveridadeAlerta;
  let leituraRealidade: string;
  let primeiraAcaoGuia: string;

  const deficitEstruturalMes =
    (mesRef !== null && mesRef.resultadoMesCentavos < 0) ||
    (folgaRecorrenteCentavos < 0 && !dependeRendaExtraordinaria);
  const faltaEssencialDireta =
    despesasEssenciaisSemEmprestimo > rendaRecorrente &&
    (rendaRecorrente === 0 ||
      saldos.saldoOperacionalRealCentavos <= 0 ||
      fluxo13.menorSaldoProjetadoCentavos < 0);
  const faltaEssencialMes =
    temGarantiaRisco ||
    superendividamentoSinal ||
    faltaEssencialDireta;

  if (faltaEssencialMes) {
    situacaoId = 'falta_essencial';
    situacaoSelo = 'Prioridade 1 • Proteger o essencial';
    situacaoTitulo = 'Proteja alimentação, moradia e contas essenciais antes de qualquer acordo.';
    severidade = 'critico';
    leituraRealidade = temGarantiaRisco
      ? 'Você sinalizou risco envolvendo moradia, veículo ou serviço indispensável. Nesse cenário, a ordem de pagamento prioriza consequência e data antes mesmo da taxa de juros.'
      : `Os compromissos essenciais e dívidas pressionam sua renda conservadora (${formatBRL(rendaConservadora)}). Insistir em parcelas que não cabem apenas adia o aperto — é hora de negociar o conjunto.`;
    primeiraAcaoGuia =
      'Estime a falta em reais e a data exata. Preserve alimentação, saúde, moradia e transporte necessário. Procure os credores antes do vencimento com proposta realista ou orientação do Procon.';
  } else if (temDividaCara) {
    situacaoId = 'credito_caro';
    situacaoSelo = 'Prioridade 2 • Crédito caro em uso';
    situacaoTitulo = 'Sua maior alavanca agora é estancar juros caros e sair do limite.';
    severidade =
      saldos.saldoOperacionalRealCentavos < 0 || temContaOperacionalNegativa || temRotativoCartao
        ? 'critico'
        : 'atencao';
    leituraRealidade =
      saldos.saldoOperacionalRealCentavos < 0 || temContaOperacionalNegativa
        ? `Há conta operacional negativa (${formatBRL(saldos.saldoOperacionalRealCentavos)} no consolidado sem limite). Cada ciclo no cheque especial (teto de 8%/mês) ou rotativo consome dinheiro que deveria ficar com você.`
        : 'Há crédito de custo elevado em uso. Comparar o contrato atual com propostas na mesma data-base e atacar a maior taxa (Avalanche) reduz diretamente o total pago em juros.';
    primeiraAcaoGuia =
      'Calcule o custo de adiar por um ciclo, peça o DDC/memória de encargos e compare propostas pelo mesmo saldo, mesmas datas e CET anual — nunca apenas pelo valor da parcela.';
  } else if (deficitEstruturalMes) {
    situacaoId = 'falta_essencial';
    situacaoSelo = 'Prioridade 1 • Déficit mensal a ajustar';
    situacaoTitulo = 'Suas despesas mensais superam a renda recorrente — ajuste o plano antes do caixa zerar.';
    severidade = fluxo13.menorSaldoProjetadoCentavos < 0 ? 'critico' : 'atencao';
    const deficitVal = Math.abs(
      mesRef && mesRef.resultadoMesCentavos < 0 ? mesRef.resultadoMesCentavos : folgaRecorrenteCentavos,
    );
    leituraRealidade = `Mesmo sem crédito caro ativo, sua estrutura atual fecha com déficit estimado de ${formatBRL(deficitVal)}/mês. Sem cortes comprováveis ou reforço de renda, o saldo atual tende a se esgotar nas próximas semanas.`;
    primeiraAcaoGuia =
      'Congele novos parcelamentos, revise assinaturas e envelopes variáveis na aba Plano e acompanhe a data crítica na previsão de 13 semanas.';
  } else if (
    fluxo13.menorSaldoProjetadoCentavos < fluxo13.pisoCaixaDesejadoCentavos ||
    hojeCalc.menorSaldoProjetadoCentavos < 0
  ) {
    situacaoId = 'descasamento_datas';
    situacaoSelo = 'Prioridade 3 • Descasamento de datas';
    situacaoTitulo = 'O mês fecha positivo, mas a ordem dos vencimentos aperta a conta no caminho.';
    severidade = 'atencao';
    const dataAperto = fluxo13.primeiraDataAbaixoPiso ?? hojeCalc.primeiraDataCritica;
    leituraRealidade = `Mesmo com renda cobrindo as despesas do mês, o saldo diário cai para ${formatBRL(fluxo13.menorSaldoProjetadoCentavos)}${dataAperto ? ` em ${formatarDataBR(dataAperto)}` : ''}. O problema não é só quanto você gasta, mas quando cada conta vence.`;
    primeiraAcaoGuia = `Localize a 1ª data abaixo do piso na previsão de 13 semanas. Teste mudar vencimentos de faturas/contas para depois do salário ou reservar ${formatBRL(fluxo13.reforcoNecessarioCentavos)} no recebimento.`;
  } else if (
    saldoReservaPositivo < metaPrimeiroDegrauCentavos ||
    estado.provisoes.length === 0 ||
    saldoReservaPositivo < metaIdealReservaCentavos ||
    dependeRendaExtraordinaria
  ) {
    situacaoId = 'sobra_sem_destino';
    situacaoSelo = 'Prioridade 4 • Dar destino às sobras';
    situacaoTitulo = 'Caixa estabilizado: agora separe contas anuais e construa sua reserva.';
    severidade = 'info';
    leituraRealidade = `Seu saldo operacional está positivo (${formatBRL(saldos.saldoOperacionalRealCentavos)}), mas sua reserva cobre cerca de ${coberturaAtualMeses.toLocaleString('pt-BR')} mês(es) frente à referência prudente de ${mesesReservaRec} meses (${formatBRL(metaIdealReservaCentavos)}).`;
    primeiraAcaoGuia =
      'Separe primeiro despesas anuais previsíveis (IPVA, IPTU, seguros) e construa a reserva de emergência em duas camadas de liquidez. Só o restante entra na conta "amortizar ou investir".';
  } else {
    situacaoId = 'base_equilibrada';
    situacaoSelo = 'Fase 5 • Base equilibrada e patrimônio';
    situacaoTitulo = 'Finanças no prumo: hora de otimizar metas, custos líquidos e longo prazo.';
    severidade = 'positivo';
    leituraRealidade = `Suas contas estão cobertas e a reserva (${formatBRL(saldos.saldoReservaSeparadaCentavos)}) oferece sólida proteção. O foco agora é formalizar prazos por objetivo, comparar rendimento líquido real e manter revisões regulares.`;
    primeiraAcaoGuia =
      'Defina prazo, liquidez e perda tolerável por objetivo; compare aplicações pelo rendimento líquido acima da inflação e use novos aportes para rebalancear antes de vender ativos.';
  }

  const focosAtivos: FocoFinanceiroPrincipal[] =
    perfil?.focosSelecionados && perfil.focosSelecionados.length > 0
      ? Array.from(new Set([perfil.focoPrincipal, ...perfil.focosSelecionados]))
      : [perfil?.focoPrincipal ?? 'fechar_mes'];
  const habitosBrutos: HabitoDesafioFinanceiro[] =
    perfil?.habitosSelecionados && perfil.habitosSelecionados.length > 0
      ? Array.from(new Set([perfil.habitoDesafio, ...perfil.habitosSelecionados]))
      : [perfil?.habitoDesafio ?? 'sem_destino'];
  // If a backup mixes 'controle_ok' with active challenges, prioritize the real challenges
  const habitosAtivos: HabitoDesafioFinanceiro[] =
    habitosBrutos.length > 1
      ? habitosBrutos.filter((h) => h !== 'controle_ok')
      : habitosBrutos;

  // =========================================================================
  // 2. Adaptive Budgeting Method (PDF p. 05)
  // =========================================================================
  let metodoId: MetodoOrcamentoId = 'base_zero';
  let motivoMetodo = 'Quando o dinheiro entra e se dilui sem destino claro, dar uma finalidade a cada real antes de gastar evita surpresas.';

  if (
    perfil?.estabilidadeRenda === 'variavel' ||
    perfil?.estabilidadeRenda === 'negocio_proprio' ||
    focosAtivos.includes('renda_irregular')
  ) {
    metodoId = 'previsao_movel';
    motivoMetodo =
      'Como sua renda varia (comissões, autônomo ou negócio), o faturamento médio engana nos meses fracos. A previsão móvel de 13 semanas protege seu caixa.';
  } else if (habitosAtivos.includes('estouro_categoria')) {
    metodoId = 'envelopes';
    motivoMetodo =
      'Como 1 ou 2 categorias costumam passar do teto, separar envelopes claros e registrar qualquer transferência entre eles traz controle imediato.';
  } else if (
    (situacaoId === 'base_equilibrada' || situacaoId === 'sobra_sem_destino') &&
    habitosAtivos.length === 1 &&
    habitosAtivos[0] === 'controle_ok' &&
    folgaRecorrenteCentavos > 0
  ) {
    metodoId = 'poupanca_automatica';
    motivoMetodo =
      'Como há excedente estável e as contas estão cobertas, automatizar o aporte logo após o crédito da renda garante constância sem atrito.';
  } else if (situacaoId === 'descasamento_datas' || focosAtivos.includes('organizar_datas')) {
    metodoId = 'previsao_movel';
    motivoMetodo =
      'Quando o objetivo é alinhar datas e não ficar negativo no meio do mês, acompanhar o menor saldo diário nas próximas 13 semanas resolve a raiz.';
  }

  const METODOS_META: Record<
    MetodoOrcamentoId,
    { nome: string; quandoUsar: string; comoAplicar: string }
  > = {
    base_zero: {
      nome: 'Orçamento Base Zero',
      quandoUsar: 'A renda chega e parte se perde em gastos sem destino.',
      comoAplicar:
        'Dê uma finalidade a cada real disponível (essenciais, dívidas, contas anuais, reserva e uso livre). Se faltar, ajuste compromissos em vez de tirar da reserva todo mês.',
    },
    envelopes: {
      nome: 'Método dos Envelopes',
      quandoUsar: 'Uma ou duas categorias ultrapassam o limite com frequência.',
      comoAplicar:
        'Defina um teto realista por categoria baseado nos últimos 3 meses. Se um envelope estourar, registre explicitamente de qual outro envelope o dinheiro saiu.',
    },
    previsao_movel: {
      nome: 'Previsão Móvel de 13 Semanas',
      quandoUsar: 'Datas de recebimento variam ou vencimentos apertam o meio do mês.',
      comoAplicar:
        'Projete 13 semanas à frente, substitua a semana concluída pelo realizado e acompanhe o menor saldo diário em relação ao seu piso de caixa.',
    },
    poupanca_automatica: {
      nome: 'Poupança Automática com Trava de Piso',
      quandoUsar: 'Há excedente estável e todas as contas estão cobertas.',
      comoAplicar:
        'Programe a transferência para provisões e reserva logo após o salário cair. Reduza ou pause o aporte apenas se o menor saldo previsto ameaçar o piso.',
    },
  };

  // Build personalized Base-Zero breakdown (PDF p. 05 visual bar — always sums cleanly to 100%!)
  const naoEssenciaisForaCartoes = Math.max(0, despesasForaCartoesTotal - despesasEssenciaisMensais);
  const compromissosTotaisAloc =
    despesasEssenciaisMensais +
    naoEssenciaisForaCartoes +
    faturasMes +
    provisoesAtivasMes +
    parcelasDividasExtrasForaOrcamento;
  const sobraRealAloc = Math.max(0, rendaRecorrente - compromissosTotaisAloc);
  const reservaAlvoMes = Math.min(sobraRealAloc, Math.round(rendaRecorrente * 0.12));
  const livreAposReserva = Math.max(0, sobraRealAloc - reservaAlvoMes);
  const usoLivreComNaoEssenciais = naoEssenciaisForaCartoes + livreAposReserva;
  const faturasEDividasAloc = faturasMes + parcelasDividasExtrasForaOrcamento;
  const deficitAloc = Math.max(0, compromissosTotaisAloc - rendaRecorrente);

  const alocacaoBruta: Array<Omit<AlocacaoBaseZeroSugerida, 'percentual'>> =
    rendaRecorrente > 0
      ? [
          {
            rotulo: 'Essenciais fora cartões',
            valorCentavos: despesasEssenciaisMensais,
            cor: '#0F766E',
            nota: 'Moradia, alimentação, contas e transporte',
          },
          {
            rotulo: 'Faturas e parcelas',
            valorCentavos: faturasEDividasAloc,
            cor: '#B91C1C',
            nota: 'Compromissos já contratados nos cartões e dívidas',
          },
          {
            rotulo: 'Provisões anuais',
            valorCentavos: provisoesAtivasMes,
            cor: '#2563EB',
            nota: 'Rateio de IPVA, IPTU e seguros',
          },
          ...(deficitAloc > 0
            ? [
                {
                  rotulo: 'Uso livre / variáveis',
                  valorCentavos: naoEssenciaisForaCartoes,
                  cor: '#B45309',
                  nota: `Atenção: compromissos superam a renda em ${formatBRL(deficitAloc)}`,
                },
              ]
            : [
                {
                  rotulo: 'Reserva / amortização',
                  valorCentavos: reservaAlvoMes,
                  cor: '#047857',
                  nota: 'Primeiro degrau e proteção de 6 a 12 meses',
                },
                {
                  rotulo: 'Uso livre planejado',
                  valorCentavos: usoLivreComNaoEssenciais,
                  cor: '#B45309',
                  nota: 'Lazer e variáveis sem culpa nem dívida',
                },
              ]),
        ]
      : [];

  const baseRendaAloc = Math.max(
    alocacaoBruta.reduce((acc, item) => acc + Math.max(0, item.valorCentavos), 0),
    1,
  );
  // Largest-remainder rounding so bar percentages always sum to exactly 100%
  const alocacaoComExato = alocacaoBruta.map((item) => {
    const exato = (Math.max(0, item.valorCentavos) / baseRendaAloc) * 100;
    const floor = Math.floor(exato);
    return { item, floor, resto: exato - floor };
  });
  let faltaPct = alocacaoComExato.length > 0 ? 100 - alocacaoComExato.reduce((a, b) => a + b.floor, 0) : 0;
  const ordemResto = [...alocacaoComExato].sort((a, b) => b.resto - a.resto);
  for (let idx = 0; idx < ordemResto.length && faltaPct > 0; idx++) {
    ordemResto[idx].floor += 1;
    faltaPct -= 1;
  }
  const alocacaoBaseZero: AlocacaoBaseZeroSugerida[] = alocacaoComExato.map((entry) => ({
    ...entry.item,
    percentual: entry.floor,
  }));

  // =========================================================================
  // 3. Behavioral Habit Intervention (PDF p. 11 — Karlan & Kettle studies)
  // =========================================================================
  const habitoKey: HabitoDesafioFinanceiro = habitosAtivos[0] ?? 'sem_destino';
  const gatilhoImpulso = perfil?.valorGatilhoImpulsoCentavos ?? 15000;
  const HABITOS_MAP: Record<
    HabitoDesafioFinanceiro,
    { desafio: string; mudancaRotina: string; comoTestar: string }
  > = {
    esquecimento: {
      desafio: 'Esquecimento de vencimentos ou reservas',
      mudancaRotina:
        'Agende lembretes com valor, motivo e data específica (ex.: "reservar R$ 150 para IPVA na sexta") usando o calendário .ics do Prumo.',
      comoTestar: 'Conte atrasos e juros evitados comparando este mês com os dois ciclos anteriores.',
    },
    impulso: {
      desafio: 'Compras por impulso',
      mudancaRotina: `Remova cartões salvos em lojas/apps e adie qualquer compra não essencial acima de ${formatBRL(gatilhoImpulso)} por 24 horas (ou 7 dias em valores maiores).`,
      comoTestar: 'Anote no simulador "Posso Comprar?" o que ficou na lista e some quanto deixou de gastar em 7 dias.',
    },
    desmotivacao: {
      desafio: 'Perda de motivação durante a quitação',
      mudancaRotina:
        'Acompanhe o saldo devedor antes e depois de cada pagamento separando principal e juros — e avalie se quitar uma dívida pequena primeiro reforça o fôlego.',
      comoTestar: 'Verifique se o pagamento extra ou a disciplina mensal se manteve por 2 meses sem criar dívida nova.',
    },
    estouro_categoria: {
      desafio: 'Estouro recorrente em 1 ou 2 categorias',
      mudancaRotina:
        'Compare seus tetos com a média real dos últimos 3 meses (evitando orçamento impossível) e confira o envelope na revisão semanal antes de comprar.',
      comoTestar: 'Observe se a diferença entre previsto e realizado diminui no fechamento do próximo mês.',
    },
    sem_destino: {
      desafio: 'Renda que some em gastos sem destino',
      mudancaRotina:
        'No dia em que o salário cair, separe imediatamente o valor das faturas futuras, provisões anuais e piso de caixa antes de liberar o uso diário.',
      comoTestar: 'Confira no fim do mês quanto da renda livre foi de fato guardado conforme planejado.',
    },
    controle_ok: {
      desafio: 'Manter a constância e evitar desvios graduais',
      mudancaRotina:
        'Mantenha a revisão semanal de 10 minutos para conciliar o extrato e explicar os 3 maiores desvios mensais por preço, volume ou data.',
      comoTestar: 'Acompanhe o indicador "Erro da previsão" e a evolução patrimonial na mesma data todo mês.',
    },
  };

  const intervencaoHabitual = HABITOS_MAP[habitoKey] ?? HABITOS_MAP.sem_destino;

  // =========================================================================
  // 4. Negotiation Copyable Scripts (PDF p. 18)
  // =========================================================================
  const limiteStr = formatBRL(limiteNegociacao);
  const roteiroInicio =
    'Solicito o saldo atualizado para quitação hoje, a memória de cálculo dos encargos e o prazo de validade da oferta. Peço também alternativas sem contratação de crédito adicional, informando entrada, número de parcelas, CET anual, total pago e datas. Qual é o efeito de eventual atraso sobre os descontos e quando receberei a declaração de quitação?';
  const roteiroContraproposta =
    limiteNegociacao > 0
      ? `Consigo assumir até ${limiteStr} por mês com segurança a partir de [informe a data]. Peço uma opção com a menor duração possível dentro desse limite e outra para pagamento à vista com desconto proporcional de juros. Indique como antecipar parcelas futuras e como será atualizado o registro da dívida.`
      : 'No momento minha renda líquida está integralmente comprometida com despesas essenciais. Solicito demonstrativo detalhado da dívida (DDC/memória de encargos) e proposta de repactuação compatível com o mínimo existencial (CDC, art. 104-A), sem inclusão de novo crédito.';

  // =========================================================================
  // 5. Irregular Income / Business Guidance (PDF pp. 10, 27–28)
  // =========================================================================
  const ehRendaIrregular =
    perfil?.estabilidadeRenda === 'variavel' ||
    perfil?.estabilidadeRenda === 'negocio_proprio' ||
    perfil?.estabilidadeRenda === 'mista' ||
    focosAtivos.includes('renda_irregular');
  const rendaIrregularGuia = {
    aplicavel: ehRendaIrregular,
    retiradaPrudenteCentavos:
      perfil?.rendaMesFracoCentavos ?? (ehRendaIrregular && rendaRecorrente > 0 ? Math.round(rendaRecorrente * 0.75) : null),
    dicaPrincipal:
      perfil?.estabilidadeRenda === 'negocio_proprio'
        ? 'Separe as contas do negócio das despesas pessoais e fixe uma retirada mensal baseada no mês fraco (1º quartil), nunca no faturamento médio.'
        : 'Planeje suas despesas fixas pela renda de um mês fraco (1º quartil dos últimos 12 meses), usando os meses fortes para abastecer um caixa de estabilização.',
    cuidados: [
      'Meça o ganho líquido por hora incluindo execução, captação, cobrança e retrabalho (aba Plano → Renda Extra).',
      'Reserve tributos (Carnê-Leão / DAS) assim que o pagamento entrar, sem misturar com o saldo livre.',
      'Teste o atraso de clientes na aba Contas → Previsão 13 semanas antes de assumir novas parcelas.',
    ],
  };

  // =========================================================================
  // 6. Six Decision-Driving Indicators (PDF p. 26)
  // =========================================================================
  const indicadores: IndicadorDecisaoPainel[] = [
    {
      id: 'menor_saldo_13s',
      nome: 'Menor saldo (13 semanas)',
      valorTexto: formatBRL(fluxo13.menorSaldoProjetadoCentavos),
      referencia:
        fluxo13.reforcoNecessarioCentavos > 0
          ? `Falta ${formatBRL(fluxo13.reforcoNecessarioCentavos)} p/ piso de ${formatBRL(fluxo13.pisoCaixaDesejadoCentavos)} (${formatarDataBR(fluxo13.dataMenorSaldo)})`
          : `Acima do piso de ${formatBRL(fluxo13.pisoCaixaDesejadoCentavos)} nos próximos 91 dias`,
      situacao:
        fluxo13.menorSaldoProjetadoCentavos < 0
          ? 'critico'
          : fluxo13.reforcoNecessarioCentavos > 0
            ? 'atencao'
            : 'ok',
      sePiorar: 'Localize a primeira data de falta, suspenda gastos opcionais e renegocie vencimentos.',
    },
    {
      id: 'peso_dividas',
      nome: 'Peso das dívidas',
      valorTexto: `${pesoDividasPct.toLocaleString('pt-BR')}%`,
      referencia:
        parcelasDividasObrigatorias > 0
          ? `${formatBRL(parcelasDividasObrigatorias)}/mês em parcelas obrigatórias`
          : 'Nenhuma parcela de empréstimo cadastrada',
      situacao: pesoDividasPct >= 30 ? 'critico' : pesoDividasPct >= 15 ? 'atencao' : 'ok',
      sePiorar: 'Abra contrato por contrato, peça DDC e compare portabilidade sem alongar prazo.',
    },
    {
      id: 'folga_recorrente',
      nome: 'Folga recorrente mensal',
      valorTexto: formatBRL(folgaRecorrenteCentavos, { mostrarSinal: true }),
      referencia: dependeRendaExtraordinaria
        ? 'Atenção: só fecha no azul com renda extraordinária'
        : folgaRecorrenteCentavos >= 0
          ? 'Entradas recorrentes cobrem a estrutura atual'
          : 'Estrutura recorrente acima das entradas mensais',
      situacao:
        folgaRecorrenteCentavos < 0
          ? 'critico'
          : folgaRecorrenteCentavos < Math.round(rendaRecorrente * 0.08)
            ? 'atencao'
            : 'ok',
      sePiorar: 'Reveja assinaturas, tetos variáveis e parcelas antes de depender de renda extra.',
    },
    {
      id: 'cobertura_reserva',
      nome: 'Cobertura da reserva',
      valorTexto: `${coberturaAtualMeses.toLocaleString('pt-BR')} ${coberturaAtualMeses === 1 ? 'mês' : 'meses'}`,
      referencia: `Referência p/ seu perfil: ${mesesReservaRec} meses (${formatBRL(metaIdealReservaCentavos)})`,
      situacao:
        saldoReservaPositivo < metaPrimeiroDegrauCentavos
          ? 'critico'
          : saldoReservaPositivo < metaIdealReservaCentavos
            ? 'atencao'
            : 'ok',
      sePiorar: 'Proteja primeiro um degrau mínimo líquido e reponha sempre que precisar usar.',
    },
    {
      id: 'erro_previsao',
      nome: 'Desvio do previsto',
      valorTexto:
        movsConfirmadosSaida.length > 0 ? `${erroPrevisaoPct.toLocaleString('pt-BR')}%` : 'Sem base',
      referencia:
        movsConfirmadosSaida.length > 0
          ? `Desvio acumulado de ${formatBRL(somaErrosAbs)} em ${movsConfirmadosSaida.length} lançamento(s)`
          : 'Confirme lançamentos previstos para medir precisão',
      situacao: erroPrevisaoPct > 15 ? 'atencao' : 'ok',
      sePiorar: 'Investigue se a diferença veio de alta de preço, excesso de volume ou mudança de data.',
    },
    {
      id: 'patrimonio_liquido',
      nome: 'Retrato patrimonial',
      valorTexto: formatBRL(patrimonioLiquidoCentavos, { mostrarSinal: true }),
      referencia: `Ativos líquidos ${formatBRL(totalAtivosRealizaveis)} − Dívidas ${formatBRL(totalPassivosConhecidos)}`,
      situacao:
        patrimonioLiquidoCentavos < 0
          ? 'atencao'
          : patrimonioLiquidoCentavos === 0
            ? 'atencao'
            : 'ok',
      sePiorar: 'Acompanhe na mesma data todo mês separando amortização de principal, juros e novos aportes.',
    },
  ];

  // =========================================================================
  // 7. Prioritized Personalized Improvement Roadmap
  // =========================================================================
  const planoMelhoria: RecomendacaoDirecionada[] = [];

  if (temGarantiaRisco) {
    planoMelhoria.push({
      id: 'rec-garantia-essencial',
      prioridade: 1,
      categoria: 'protecao',
      severidade: 'critico',
      titulo: 'Tratar imediatamente obrigações com risco de moradia ou veículo',
      porQueImporta:
        'Atrasar bens essenciais em garantia tem consequência patrimonial grave e precisa ser priorizado antes de dívidas sem garantia.',
      oQueFazer:
        'Reúna contrato, notificação e saldo de quitação e procure o credor antes do prazo crítico para regularizar ou renegociar formalmente.',
      referenciaGuia: 'Guia p. 12 e p. 19 — Ordem por consequência',
      acaoRotulo: 'Abrir inventário de dívidas',
      destino: 'dividas',
      subAba: 'ferramentas',
    });
  }

  if (superendividamentoSinal) {
    planoMelhoria.push({
      id: 'rec-superendividamento',
      prioridade: 2,
      categoria: 'dividas',
      severidade: 'critico',
      titulo: 'Renegociar o conjunto de dívidas preservando o mínimo existencial',
      porQueImporta:
        'Quando as parcelas somadas não cabem após o essencial, fechar um acordo isolado aperta ainda mais o mês seguinte.',
      oQueFazer:
        'Baixe o relatório do Registrato (Meu BC), monte o inventário completo e leve uma proposta conjunta ao Procon (CDC art. 104-A).',
      referenciaGuia: 'Guia p. 19 — Superendividamento (CDC art. 104-A)',
      acaoRotulo: 'Ver roteiros e canais oficiais',
      destino: 'dividas',
      subAba: 'ferramentas',
    });
  }

  if (saldos.saldoOperacionalRealCentavos < 0 || temContaOperacionalNegativa || temRotativoCartao) {
    planoMelhoria.push({
      id: 'rec-estancar-juros',
      prioridade: 3,
      categoria: 'dividas',
      severidade: 'critico',
      titulo: 'Estancar juros do cheque especial / rotativo no próximo crédito',
      porQueImporta:
        'O cheque especial pode chegar a 8%/mês + IOF e o rotativo do cartão acumula encargos rápidos (limitados a 100% da dívida original para dívidas a partir de 03/01/2024).',
      oQueFazer:
        'Direcione a próxima entrada para zerar o saldo negativo antes de novos gastos e peça a memória de encargos no banco.',
      referenciaGuia: 'Guia p. 13 — Quando o limite vira dívida',
      acaoRotulo: 'Ver fluxo de 13 semanas',
      destino: 'calendario',
      subAba: 'semanas13',
    });
  }

  if (fluxo13.reforcoNecessarioCentavos > 0) {
    planoMelhoria.push({
      id: 'rec-piso-13-semanas',
      prioridade: 4,
      categoria: 'caixa',
      severidade: fluxo13.menorSaldoProjetadoCentavos < 0 ? 'critico' : 'atencao',
      titulo: `Cobrir a queda prevista em ${formatarDataBR(fluxo13.primeiraDataAbaixoPiso ?? fluxo13.dataMenorSaldo)}`,
      porQueImporta: `O menor saldo nas próximas 13 semanas atinge ${formatBRL(fluxo13.menorSaldoProjetadoCentavos)}, abaixo do piso desejado de ${formatBRL(fluxo13.pisoCaixaDesejadoCentavos)}.`,
      oQueFazer: `Teste mudar vencimentos de cartões para logo após o salário ou reservar ${formatBRL(fluxo13.reforcoNecessarioCentavos)} antes dessa data.`,
      referenciaGuia: 'Guia p. 06 e Ficha p. 51 — O dia em que o dinheiro falta',
      acaoRotulo: 'Abrir previsão de 13 semanas',
      destino: 'calendario',
      subAba: 'semanas13',
    });
  }

  const pendencias = contarPendenciasEntrevista(estado);
  if (pendencias > 0) {
    planoMelhoria.push({
      id: 'rec-completar-dados',
      prioridade: 5,
      categoria: 'caixa',
      severidade: 'atencao',
      titulo: `Confirmar ${pendencias} data(s) ou valor(es) ainda em aberto`,
      porQueImporta:
        'Sem as datas exatas de vencimento e parcelas faltantes, o diagnóstico diário pode esconder um aperto no meio do mês.',
      oQueFazer: 'Finalize as perguntas pendentes na entrevista ou atualize as datas diretamente nos cartões.',
      referenciaGuia: 'Guia p. 03 e p. 07 — Diagnóstico em 30 minutos',
      acaoRotulo: 'Continuar entrevista',
      destino: 'entrevista',
    });
  }

  if (estado.consignado && estado.consignado.saldoQuitacaoCentavos === null) {
    planoMelhoria.push({
      id: 'rec-pedir-ddc',
      prioridade: 6,
      categoria: 'dividas',
      severidade: 'info',
      titulo: `Solicitar o DDC gratuito do empréstimo (${estado.consignado.credor})`,
      porQueImporta:
        'O Documento Descritivo do Crédito (Resolução CMN 5.004) revela o saldo real de quitação e permite cotar portabilidade sem pegadinhas.',
      oQueFazer:
        'Peça o DDC no aplicativo/agência do banco e registre na aba Dívidas para comparar propostas pelo CET anual e mesmo prazo.',
      referenciaGuia: 'Guia p. 17 — Portabilidade sem armadilhas',
      acaoRotulo: 'Ir para Dívidas e DDC',
      destino: 'dividas',
    });
  }

  if (mesRef && mesRef.resultadoMesCentavos < 0) {
    planoMelhoria.push({
      id: 'rec-cortes-comprovaveis',
      prioridade: 7,
      categoria: 'orcamento',
      severidade: 'atencao',
      titulo: `Testar cortes comprováveis para fechar o déficit de ${formatBRL(Math.abs(mesRef.resultadoMesCentavos))}`,
      porQueImporta:
        'Economia real é a redução em 12 meses descontando custos de troca — separar preço, quantidade e assinaturas pouco usadas alivia o mês sem cortar o essencial.',
      oQueFazer:
        'Use o simulador de cortes e envelopes na aba Plano e revise assinaturas duplicadas nos cartões.',
      referenciaGuia: 'Guia p. 08 — Cortes com efeito comprovável',
      acaoRotulo: 'Simular ajustes no Plano',
      destino: 'plano',
      subAba: 'envelopes',
    });
  }

  if (estado.provisoes.length === 0) {
    planoMelhoria.push({
      id: 'rec-criar-provisoes',
      prioridade: 8,
      categoria: 'orcamento',
      severidade: 'info',
      titulo: 'Separar despesas anuais (IPVA, IPTU, seguros) da reserva',
      porQueImporta:
        'Misturar contas anuais previsíveis com emergência faz parecer que todo mês há imprevisto e compromete o mesmo dinheiro duas vezes.',
      oQueFazer:
        'Cadastre ao menos 1 ou 2 gastos anuais no Plano para descobrir exatamente quanto separar por salário.',
      referenciaGuia: 'Guia p. 09 — Conta anual, emergência ou meta?',
      acaoRotulo: 'Criar provisões anuais',
      destino: 'plano',
      subAba: 'provisoes',
    });
  }

  if (saldos.saldoOperacionalRealCentavos >= 0 && saldoReservaPositivo < metaIdealReservaCentavos) {
    const metaAlvoTexto =
      saldoReservaPositivo < metaPrimeiroDegrauCentavos
        ? `primeiro degrau de ${formatBRL(metaPrimeiroDegrauCentavos)}`
        : `${mesesReservaRec} meses essenciais (${formatBRL(metaIdealReservaCentavos)})`;
    planoMelhoria.push({
      id: 'rec-reserva-duas-camadas',
      prioridade: 9,
      categoria: 'reserva',
      severidade: 'info',
      titulo: `Avançar sua reserva em duas camadas rumo ao ${metaAlvoTexto}`,
      porQueImporta:
        'Liquidez diária depende de janela de resgate e horário (ex.: Tesouro Selic D+0 até 13h). Ter acesso em duas camadas impede voltar ao limite em emergências fora do expediente.',
      oQueFazer:
        'Deixe uma parte imediata na conta/poupança de apoio e o restante em Tesouro Selic, Tesouro Reserva ou CDB liquidez diária elegível ao FGC.',
      referenciaGuia: 'Guia p. 09 e p. 32 — Onde guardar a reserva',
      acaoRotulo: 'Organizar reserva no Plano',
      destino: 'plano',
      subAba: 'investimentos',
    });
  }

  if (
    situacaoId === 'base_equilibrada' ||
    perfil?.possuiInvestimentos ||
    (focosAtivos.includes('investir_patrimonio') && situacaoId === 'sobra_sem_destino')
  ) {
    planoMelhoria.push({
      id: 'rec-politica-investimento',
      prioridade: 10,
      categoria: 'investimentos',
      severidade: 'positivo',
      titulo: 'Comparar aplicações pelo ganho líquido real e formalizar prazos por meta',
      porQueImporta:
        'Rentabilidade anunciada costuma ser bruta. Comparar CDB vs LCI/LCA descontando IR e inflação (e respeitando o teto de R$ 250 mil do FGC por conglomerado) evita perdas silenciosas.',
      oQueFazer:
        'Use o comparador de rendimento líquido e o simulador de acumulação em reais de hoje na aba Plano → Investimentos.',
      referenciaGuia: 'Guia pp. 31, 33, 35 e 43 — Política de investimento',
      acaoRotulo: 'Abrir simulador de investimentos',
      destino: 'plano',
      subAba: 'investimentos',
    });
  }

  // Always include the tailored behavioral intervention (plus extra habits selected in multi-select)
  planoMelhoria.push({
    id: 'rec-habito-comportamental',
    prioridade: 11,
    categoria: 'habito',
    severidade: 'positivo',
    titulo: `Ajuste de rotina: ${intervencaoHabitual.desafio}`,
    porQueImporta:
      'Uma rotina simples reduz decisões tomadas sob pressão e sustenta o plano no dia a dia.',
    oQueFazer: intervencaoHabitual.mudancaRotina,
    referenciaGuia: 'Guia p. 11 — Comportamento e proteção',
    acaoRotulo: 'Fazer revisão semanal',
    destino: 'revisao',
  });

  const habitosExtras = habitosAtivos.slice(1).filter((h) => h !== 'controle_ok');
  habitosExtras.forEach((hExtra, idx) => {
    const intervExtra = HABITOS_MAP[hExtra];
    if (!intervExtra) return;
    planoMelhoria.push({
      id: `rec-habito-extra-${hExtra}`,
      prioridade: 12 + idx,
      categoria: 'habito',
      severidade: 'info',
      titulo: `Atenção complementar: ${intervExtra.desafio}`,
      porQueImporta:
        'Você também marcou esse ponto na entrevista — combinar hábitos simples acelera o equilíbrio.',
      oQueFazer: intervExtra.mudancaRotina,
      referenciaGuia: 'Guia p. 11 — Comportamento e proteção',
      acaoRotulo: hExtra === 'impulso' ? 'Abrir Posso Comprar?' : 'Fazer revisão semanal',
      destino: hExtra === 'impulso' ? 'simular' : 'revisao',
    });
  });

  planoMelhoria.sort((a, b) => a.prioridade - b.prioridade);

  // =========================================================================
  // 8. Interactive 90-Day Plan (PDF p. 49) with Auto-Verified Progress
  // =========================================================================
  const manualMap = estado.plano90Dias ?? {};
  const todasDatasCartaoOk = estado.cartoes.every((c) => c.diaVencimento !== null);
  const autoD1 =
    estado.contas.length > 0 &&
    todasDatasCartaoOk &&
    hojeCalc.conclusivo &&
    (estado.folha !== null || estado.movimentos.length > 0);
  const dividasManuaisAtivas = (estado.dividasInventario ?? []).filter((d) => d.ativa);
  const autoD2 =
    (dividas.length === 0 && !temDividaCara) ||
    (dividas.length > 0 &&
      (estado.consignado === null || estado.consignado.saldoQuitacaoCentavos !== null) &&
      dividasManuaisAtivas.every((d) => d.saldoQuitacaoCentavos > 0));
  const autoD3 =
    (estado.consignado !== null &&
      estado.consignado.saldoQuitacaoCentavos !== null &&
      estado.consignado.propostas.length >= 2) ||
    (dividas.length === 0 && !temDividaCara && saldos.saldoOperacionalRealCentavos >= 0);
  const autoD4 =
    estado.provisoes.length > 0 && estado.revisoesSemanais.some((r) => r.concluida);
  const autoD5 = saldoReservaPositivo >= metaPrimeiroDegrauCentavos && metaPrimeiroDegrauCentavos > 0;
  const autoD6 =
    (estado.metasFinanceiras?.length ?? 0) > 0 && saldoReservaPositivo >= metaPrimeiroDegrauCentavos;

  const etapasRaw: Array<Omit<EtapaPlano90Dias, 'concluidoManual' | 'concluido'>> = [
    {
      id: 'dias_1_3',
      periodo: 'Dias 1 a 3',
      titulo: 'Reunir saldos, faturas e primeira data de falta',
      trabalhoPrincipal:
        'Confirmar saldo real sem limite, datas de vencimento dos cartões, entradas firmes e visualizar a previsão de 13 semanas.',
      resultadoVerificavel: 'Saldo livre e primeira data abaixo do piso conhecidos (Fichas 51 e 52).',
      concluidoAuto: autoD1,
      destino: 'calendario',
      subAba: 'semanas13',
      acaoRotulo: 'Conferir 13 semanas',
    },
    {
      id: 'dias_4_7',
      periodo: 'Dias 4 a 7',
      titulo: 'Inventário de dívidas e separação de riscos',
      trabalhoPrincipal:
        'Listar cada obrigação com saldo de quitação, taxa mensal/CET, prazo e marcar qualquer garantia essencial (moradia/veículo).',
      resultadoVerificavel: 'Cada dívida com saldo, prazo, custo e próxima ação definidos (Ficha 53).',
      concluidoAuto: autoD2,
      destino: 'dividas',
      subAba: 'ferramentas',
      acaoRotulo: 'Abrir inventário',
    },
    {
      id: 'dias_8_15',
      periodo: 'Dias 8 a 15',
      titulo: 'Pedir DDC e comparar ao menos 2 propostas',
      trabalhoPrincipal:
        'Solicitar o DDC ou memória de encargos e comparar propostas na mesma data-base pelo total futuro e saldo mínimo após o acordo.',
      resultadoVerificavel: 'Termos por escrito e comparação justa sem crédito extra (Ficha 54).',
      concluidoAuto: autoD3,
      destino: 'dividas',
      acaoRotulo: 'Comparar propostas',
    },
    {
      id: 'dias_16_30',
      periodo: 'Dias 16 a 30',
      titulo: 'Testar cortes comprováveis, montar provisões e fechar o 1º mês',
      trabalhoPrincipal:
        'Aplicar uma mudança concreta de gasto (validando economia em 12 meses), separar contas anuais e fazer a conciliação semanal.',
      resultadoVerificavel: 'Extrato conciliado e economia medida pelo que mudou de fato.',
      concluidoAuto: autoD4,
      destino: 'plano',
      subAba: 'provisoes',
      acaoRotulo: 'Ajustar plano e provisões',
    },
    {
      id: 'dias_31_60',
      periodo: 'Dias 31 a 60',
      titulo: 'Corrigir previsões e erguer a 1ª proteção de reserva',
      trabalhoPrincipal:
        'Revisar desvios do mês anterior e formar o primeiro degrau líquido de reserva antes de acelerar amortizações extras.',
      resultadoVerificavel: 'Decisão clara entre amortizar ou ampliar reserva apoiada nos vencimentos.',
      concluidoAuto: autoD5,
      destino: 'plano',
      subAba: 'investimentos',
      acaoRotulo: 'Acompanhar reserva',
    },
    {
      id: 'dias_61_90',
      periodo: 'Dias 61 a 90',
      titulo: 'Formalizar metas e política de investimento (ou repactuar estrutura)',
      trabalhoPrincipal:
        situacaoId === 'falta_essencial'
          ? 'Se ainda faltar dinheiro, renegociar a estrutura de gastos e dívidas com apoio do Procon/conciliação.'
          : 'Com caixa positivo, registrar metas com data, liquidez e tolerância a risco e programar revisões mensais.',
      resultadoVerificavel: 'Plano por objetivo com prazos claros ou novo acordo sustentável (Ficha 55).',
      concluidoAuto: autoD6,
      destino: 'plano',
      subAba: 'investimentos',
      acaoRotulo: 'Definir metas e investimentos',
    },
  ];

  const plano90Dias: EtapaPlano90Dias[] = etapasRaw.map((et) => {
    const concluidoManual = Boolean(manualMap[et.id]);
    const concluido = manualMap[et.id] !== undefined ? concluidoManual : et.concluidoAuto;
    return {
      ...et,
      concluidoManual,
      concluido,
    };
  });

  const concluidasCount = plano90Dias.filter((e) => e.concluido).length;
  const progresso90DiasPct = Math.round((concluidasCount / plano90Dias.length) * 100);

  return {
    situacaoId,
    situacaoTitulo,
    situacaoSelo,
    severidade,
    leituraRealidade,
    primeiraAcaoGuia,
    metodoOrcamento: {
      id: metodoId,
      ...METODOS_META[metodoId],
      motivoEscolha: motivoMetodo,
      alocacaoBaseZero,
    },
    intervencaoComportamental: intervencaoHabitual,
    reservaCalibrada: {
      despesaEssencialMensalCentavos: baseEssencialEstresse,
      mesesRecomendados: mesesReservaRec,
      motivoMeses:
        motivosMeses.length > 0
          ? `Referência CVM (6 a 12 meses) ajustada por: ${motivosMeses.join(', ')}.`
          : 'Referência educacional padrão da CVM (6 meses de despesas essenciais sob estresse).',
      metaIdealCentavos: metaIdealReservaCentavos,
      metaPrimeiroDegrauCentavos,
      coberturaAtualMeses,
      regraDuasCamadas:
        'Camada 1: parte imediata para urgências fora do expediente. Camada 2: Tesouro Selic (D+0 até 13h), Tesouro Reserva ou CDB liquidez diária (conferindo carência, IR, IOF e teto FGC de R$ 250 mil por conglomerado).',
    },
    negociacao: {
      rendaConservadoraCentavos: rendaConservadora,
      essenciaisCentavos: despesasEssenciaisMensais,
      outrasObrigacoesCentavos: outrasObrigacoesNeg,
      margemSegurancaCentavos: margemSegurancaNeg,
      limiteMensalRealistaCentavos: limiteNegociacao,
      superendividamentoSinal,
      roteiroInicio,
      roteiroContraproposta,
    },
    rendaIrregularGuia,
    indicadores,
    fluxo13Semanas: fluxo13,
    planoMelhoria: planoMelhoria.slice(0, 6),
    plano90Dias,
    progresso90DiasPct,
    perfilPreenchido: Boolean(perfil?.preenchidoEm),
  };
}

// ============================================================================
// Reference Catalogs from the PDF Guide (pp. 20, 22, 32, 48, 49)
// ============================================================================

export const PERGUNTAS_FECHAMENTO_MENSAL: string[] = [
  'Qual foi o menor saldo real do mês na conta operacional?',
  'O saldo devedor caiu por amortização de principal ou apenas mudou de banco?',
  'Quais despesas do mês já eram previsíveis e podem virar provisão mensal?',
  'Quanto da renda livre foi de fato guardado e permaneceu intacto?',
  'Qual evento (atraso de renda, conserto, reajuste) teria feito o plano falhar?',
];

export interface FerramentaPublicaGuia {
  id: string;
  nome: string;
  orgao: string;
  usoPratico: string;
  conferenciaIndispensavel: string;
  url: string;
}

export const FERRAMENTAS_PUBLICAS_GUIA: FerramentaPublicaGuia[] = [
  {
    id: 'registrato',
    nome: 'Meu BC / Registrato',
    orgao: 'Banco Central',
    usoPratico: 'Inventariar empréstimos, financiamentos, contas e limites no relatório SCR.',
    conferenciaIndispensavel: 'Verificar o mês de referência e confirmar o saldo atualizado de hoje com o banco.',
    url: 'https://www.bcb.gov.br/meubc/registrato',
  },
  {
    id: 'taxas-bcb',
    nome: 'Taxas de Juros do BCB',
    orgao: 'Banco Central',
    usoPratico: 'Filtrar pela mesma modalidade de crédito e comparar taxas médias das instituições.',
    conferenciaIndispensavel: 'A média serve como referência para negociar; peça sempre o CET individual.',
    url: 'https://www.bcb.gov.br/estatisticas/txjuros',
  },
  {
    id: 'calculadora-cidadao',
    nome: 'Calculadora do Cidadão',
    orgao: 'Banco Central',
    usoPratico: 'Simular financiamento com prestações fixas ou descobrir a taxa implícita de um parcelamento.',
    conferenciaIndispensavel: 'Funciona para períodos regulares; fluxos com datas irregulares exigem cálculo por data (XTIR).',
    url: 'https://www3.bcb.gov.br/CALCIDADAO/',
  },
  {
    id: 'consumidor-gov',
    nome: 'Consumidor.gov.br',
    orgao: 'Ministério da Justiça',
    usoPratico: 'Registrar conflito de consumo ou pedido de revisão com empresa participante, anexando provas.',
    conferenciaIndispensavel: 'Guarde antes os protocolos do SAC/ouvidoria, extratos e propostas por escrito.',
    url: 'https://www.consumidor.gov.br/',
  },
  {
    id: 'regularize',
    nome: 'REGULARIZE (PGFN)',
    orgao: 'Procuradoria-Geral da Fazenda Nacional',
    usoPratico: 'Consultar e negociar débitos inscritos em Dívida Ativa da União.',
    conferenciaIndispensavel: 'Verifique a inscrição, situação da cobrança e condições vigentes; para estados/municípios, consulte o órgão local.',
    url: 'https://www.regularize.pgfn.gov.br/',
  },
  {
    id: 'area-investidor-b3',
    nome: 'Área do Investidor B3',
    orgao: 'B3',
    usoPratico: 'Reunir posições e movimentações registradas em diferentes corretoras e bancos.',
    conferenciaIndispensavel: 'Conferir ativos fora da cobertura da B3 e confrontar anualmente com os informes.',
    url: 'https://www.investidor.b3.com.br/',
  },
  {
    id: 'cadastro-cvm',
    nome: 'Cadastro e Alertas CVM',
    orgao: 'CVM',
    usoPratico: 'Verificar se uma instituição ou fundo é registrado e checar alertas de ofertas irregulares.',
    conferenciaIndispensavel: 'Confirmar o CNPJ exato e lembrar que registro não garante retorno nem aprova promessas.',
    url: 'https://www.gov.br/cvm/pt-br',
  },
  {
    id: 'meu-inss',
    nome: 'Meu INSS',
    orgao: 'INSS',
    usoPratico: 'Simular aposentadoria e conferir vínculos, períodos e remunerações no CNIS.',
    conferenciaIndispensavel: 'A simulação é estimativa e não substitui análise formal do direito.',
    url: 'https://meu.inss.gov.br/',
  },
];

export interface AlertaFraudeGuia {
  sinal: string;
  verificacao: string;
}

export const ESCUDO_ANTIFRAUDE_GUIA: AlertaFraudeGuia[] = [
  {
    sinal: 'Promessa de retorno alto e garantido',
    verificacao: 'Pergunte qual risco real financia o ganho e consulte o cadastro e os alertas da CVM antes de enviar qualquer valor.',
  },
  {
    sinal: 'Pedido de pagamento antecipado para liberar empréstimo',
    verificacao: 'Interrompa imediatamente e procure o canal oficial do credor. Instituições autorizadas não cobram depósito prévio para terceiros.',
  },
  {
    sinal: 'Pedido de senha, token ou acesso remoto ao celular/PC',
    verificacao: 'Encerre o atendimento. Entre no aplicativo oficial por conta própria e revise dispositivos autorizados.',
  },
  {
    sinal: 'Acordo de dívida com urgência de poucos minutos',
    verificacao: 'Nunca pague por link recebido sob pressão. Confira o beneficiário real e valide a oferta no canal oficial do credor.',
  },
  {
    sinal: 'Resgate de investimento condicionado a novo depósito',
    verificacao: 'Pare de enviar dinheiro imediatamente. Preserve comprovantes, conversas e extratos.',
  },
];

export const ALTERNATIVAS_RESERVA_GUIA = [
  {
    nome: 'Conta / Poupança (Camada 1 — imediata)',
    comoFunciona: 'Acesso direto 24h pelo banco para urgências fora do expediente. Na poupança, rendimento depende da data de aniversário.',
    oQueTestar: 'Limites de transferência noturnos, acesso em feriados e ter uma segunda via/aparelho.',
  },
  {
    nome: 'CDB com Liquidez Diária',
    comoFunciona: 'Título bancário com resgate antes do vencimento conforme contrato. Sujeito a IR regressivo (22,5% a 15%) e IOF antes de 30 dias.',
    oQueTestar: 'Confirmar se há carência, horário de crédito em conta, solidez do emissor e cobertura do FGC (até R$ 250 mil por conglomerado).',
  },
  {
    nome: 'Tesouro Selic',
    comoFunciona: 'Título público federal pós-fixado (risco soberano). Custódia B3 de 0,20% a.a. incide apenas sobre o que exceder R$ 10 mil por CPF.',
    oQueTestar: 'Liquidação D+0 costuma exigir pedido até as 13h em dia útil; reprecificações de mercado podem adiar temporariamente o crédito.',
  },
  {
    nome: 'Tesouro Reserva',
    comoFunciona: 'Título público vinculado à Selic com resgate imediato nas janelas oficiais (isento de custódia até R$ 10 mil).',
    oQueTestar: 'Indisponibilidade diária informada entre 0h e 1h; confirmar instituições distribuidoras vigentes antes de depender dele.',
  },
  {
    nome: 'Fundo de Renda Fixa Simples',
    comoFunciona: 'Carteira diversificada conforme regulamento do fundo, com taxa de administração.',
    oQueTestar: 'Conferir prazo de cotização + prazo de pagamento (ex.: D+0 ou D+1), taxa total e lembrar que fundos não possuem FGC.',
  },
];
