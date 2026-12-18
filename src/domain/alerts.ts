import type {
  Centavos,
  Competencia,
  DataCivil,
  EstadoAlertaPersistido,
  EstadoApp,
  MetaFinanceira,
  ParametrosAlertas,
  PosicaoReserva,
  PropostaEmprestimo,
} from './types';
import {
  calcularDataCreditoSalarioCompetencia,
  calcularEnvelopeSemanal,
  calcularPrevisaoMensal,
  calcularProjecaoMultiMeses,
  calcularQuantoCabeGastarHoje,
  calcularRendaExtra,
  calcularSaldosContas,
  diasRestantesNoMes,
  type ResultadoSimulacaoCompra,
} from './cashflow';
import { calcularFaturaMes } from './cards';
import { compararPropostasConsignado } from './loans';
import {
  adicionarDias,
  adicionarMeses,
  compararCompetencias,
  compararDatas,
  diferencaDias,
  extrairCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
  isoParaDataCivilSaoPaulo,
  resolverDiaNoMes,
} from './date';
import { formatBRL } from './money';
import type { SeveridadeAlerta } from './assistant';

// ============================================================================
// Central Configurable Alert Parameters & Official References (Alertas v1.0)
// ============================================================================

export const PARAMETROS_ALERTAS_PADRAO: ParametrosAlertas = {
  diasFaturaProxima: 3,
  diasJanelaParcial: 7,
  diasParcelaFim: 30,
  diasProvisaoProxima: 90,
  percentualEnvelopeAtencao: 80,
  pisoHoraRendaExtraCentavos: 3000,
};

export interface FonteReferencia {
  titulo: string;
  orgao: string;
  url: string;
}

export const FONTES_OFICIAIS: Record<string, FonteReferencia> = {
  caderno_bcb: {
    titulo: 'Caderno de Educação Financeira',
    orgao: 'Banco Central do Brasil',
    url: 'https://www.bcb.gov.br/content/cidadaniafinanceira/documentos_cidadania/Cuidando_do_seu_dinheiro_Gestao_de_Financas_Pessoais/caderno_cidadania_financeira.pdf',
  },
  cheque_especial: {
    titulo: 'O que é o cheque especial',
    orgao: 'Banco Central do Brasil',
    url: 'https://www.bcb.gov.br/meubc/faqs/p/o-que-e-o-cheque-especial',
  },
  cartao_bcb: {
    titulo: 'Cartão de crédito e rotativo',
    orgao: 'Banco Central do Brasil',
    url: 'https://www.bcb.gov.br/meubc/faqs/s/cartao',
  },
  credito_bcb: {
    titulo: 'Cuidados ao contratar crédito',
    orgao: 'Banco Central do Brasil',
    url: 'https://www.bcb.gov.br/meubc/faqs/p/cuidados-na-hora-de-contratar-uma-operacao-de-credito',
  },
  portabilidade_bcb: {
    titulo: 'Como solicitar portabilidade de crédito',
    orgao: 'Banco Central do Brasil',
    url: 'https://www.bcb.gov.br/meubc/faqs/p/como-solicitar-a-portabilidade-de-credito',
  },
  quitacao_bcb: {
    titulo: 'Liquidação antecipada',
    orgao: 'Banco Central do Brasil',
    url: 'https://www.bcb.gov.br/meubc/faqs/s/liquidacao-antecipada',
  },
  gastos_cvm: {
    titulo: 'Planeje os seus gastos',
    orgao: 'CVM — Portal do Investidor',
    url: 'https://www.gov.br/investidor/pt-br/investir/antes-de-investir/organize-a-sua-vida-financeira/passo-03-planeje-os-seus-gastos',
  },
  reserva_cvm: {
    titulo: 'Emergências e aposentadoria',
    orgao: 'CVM — Portal do Investidor',
    url: 'https://www.gov.br/investidor/pt-br/investir/antes-de-investir/defina-seus-objetivos/emergencias-e-aposentadoria',
  },
  investidor_cvm: {
    titulo: 'Investimento por objetivo e prazo',
    orgao: 'CVM — Portal do Investidor',
    url: 'https://www.gov.br/investidor/pt-br/investir/antes-de-investir/defina-seus-objetivos/qual-o-melhor-investimento',
  },
  sebrae_preco: {
    titulo: 'Como definir o preço de um serviço',
    orgao: 'Sebrae',
    url: 'https://meuatendimento.sebrae.com.br/sites/PortalSebrae/artigos/como-definir-o-preco-de-venda-de-um-produto-ou-servico%2Ccc9836627a963410VgnVCM1000003b74010aRCRD',
  },
  tesouro_resgate: {
    titulo: 'Resgate no Tesouro Direto',
    orgao: 'Tesouro Direto',
    url: 'https://www.tesourodireto.com.br/b/receba-o-resgate-no-mesmo-dia',
  },
  fgc_cobertura: {
    titulo: 'Garantia do FGC',
    orgao: 'Fundo Garantidor de Créditos',
    url: 'https://www.fgc.org.br/pt-br/sobre-garantia-fgc',
  },
};

export type RegraAlertaId =
  | 'essencial_sem_cobertura'
  | 'conta_saldo_negativo'
  | 'fatura_vencida_em_aberto'
  | 'fatura_proxima_sem_cobertura'
  | 'falta_antes_da_entrada'
  | 'dados_caixa_pendentes'
  | 'entrada_extraordinaria_confirmada'
  | 'mes_deficitario'
  | 'envelope_perto_teto'
  | 'assinatura_para_revisar'
  | 'despesa_previsivel_sem_provisao'
  | 'parcela_chegando_ao_fim'
  | 'compra_nova_aperta_caixa'
  | 'documento_credito_incompleto'
  | 'proposta_muda_custo_prazo'
  | 'amortizacao_deixa_conta_descoberta'
  | 'meta_renda_extra'
  | 'servico_rende_pouco_hora'
  | 'pagamento_servico_pendente'
  | 'mes_depende_renda_variavel'
  | 'aporte_compromete_caixa'
  | 'espaco_construir_reserva'
  | 'reserva_acesso_demorado'
  | 'meta_pede_mais_que_cabe'
  | 'investimento_fora_prazo_meta'
  | 'avista_ou_parcelado'
  | 'revisao_semanal'
  | 'meta_reserva_atingida';

export type EventoAvaliacaoAlerta =
  | 'abertura'
  | 'retomada'
  | 'virada_dia'
  | 'importacao'
  | 'movimentacao'
  | 'simulacao';

export type DestinoAlerta =
  | 'calendario'
  | 'cartoes'
  | 'plano'
  | 'dividas'
  | 'simular'
  | 'revisao'
  | 'entrevista'
  | 'configuracoes';

export interface EvidenciaAlerta {
  rotulo: string;
  valor: string;
}

export interface AlertaAvaliado {
  /** Stable occurrence key: `${regra}:${entidadeId}:${ocorrencia}` */
  chave: string;
  regra: RegraAlertaId;
  /** Lower number = higher priority (1 = most urgent, 9 = informational/celebratory) */
  prioridade: number;
  /** Numeric severity weight for material-change detection (4 = critico, 3 = atencao, 2 = info, 1 = positivo) */
  gravidadePeso: number;
  severidade: SeveridadeAlerta;
  entidadeTipo: 'conta' | 'movimento' | 'cartao' | 'categoria' | 'provisao' | 'divida' | 'servico' | 'reserva' | 'meta' | 'global';
  entidadeId: string;
  ocorrencia: string;
  dataCritica: DataCivil | null;
  dataConfirmada: boolean;
  valorImpactoCentavos: Centavos;
  cenario: 'realizado' | 'prudente' | 'parcial' | 'simulado';
  titulo: string;
  mensagem: string;
  acaoRotulo: string;
  acaoDestino: DestinoAlerta;
  /** Group key to collapse duplicate shortage alerts on the same date */
  grupoFaltaDia?: string | null;
  urgenteParaNotificacao?: boolean;
  evidencias: EvidenciaAlerta[];
  fontes: FonteReferencia[];
}

export interface ResultadoAvaliacaoAlertas {
  dataCivil: DataCivil;
  evento: EventoAvaliacaoAlerta;
  /** Active visible alerts after deduplication, snooze/dismiss filtering, and strict priority sorting */
  ativos: AlertaAvaliado[];
  /** Highest-priority single alert for Hoje */
  principal: AlertaAvaliado | null;
  /** Secondary alerts for the Review panel */
  revisao: AlertaAvaliado[];
  /** Snoozed or dismissed alerts still open in underlying conditions (kept visible in Review panel) */
  adiadosOuDispensados: Array<{ alerta: AlertaAvaliado; estado: EstadoAlertaPersistido }>;
  /** Keys from estado.alertasEstado whose conditions resolved and should be auto-closed */
  chavesResolvidas: string[];
  /** Multi-account usable cash summary */
  saldoUtilizavelTotalCentavos: Centavos;
  saldosPorContaOperacional: Array<{
    contaId: string;
    nome: string;
    saldoRealCentavos: Centavos;
    saldoUtilizavelCentavos: Centavos;
  }>;
  /** Safe amount that can be reserved right now considering next 30 days */
  valorQueCabeReservarAgoraCentavos: Centavos | null;
  janelaParcial: boolean;
}

// ============================================================================
// Pure Helper Calculations (Multi-Account, ISO Week, 30-Day Reserve Capacity)
// ============================================================================

export function obterParametrosAlertas(estado: EstadoApp): ParametrosAlertas {
  return {
    ...PARAMETROS_ALERTAS_PADRAO,
    ...(estado.planejamento.parametrosAlertas ?? {}),
  };
}

function parseDataCivilLocal(dataCivil: DataCivil): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = dataCivil.split('-').map(Number);
  return { ano: ano || 2026, mes: mes || 1, dia: dia || 1 };
}

/** Computes ISO week identifier in civil calendar (e.g. "2026-W50"). */
export function obterSemanaISO(dataCivil: DataCivil): string {
  const { ano, mes, dia } = parseDataCivilLocal(dataCivil);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function diaDaSemanaCivil(dataCivil: DataCivil): number {
  const { ano, mes, dia } = parseDataCivilLocal(dataCivil);
  return new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay(); // 0=Dom..6=Sab
}

/**
 * Multi-account usable cash & per-account shortage simulation:
 * - Negative balance on Account A does NOT reduce positive usable balance on Account B.
 * - Future credits into Account A first offset Account A's negative balance before adding free cash.
 * - Debits on the same day as a credit are evaluated BEFORE credits when order is unknown.
 */
export function calcularSaldosUtilizaveisPorConta(estado: EstadoApp): {
  porConta: Array<{
    contaId: string;
    nome: string;
    saldoRealCentavos: Centavos;
    provisoesProtegidasCentavos: Centavos;
    saldoUtilizavelCentavos: Centavos;
  }>;
  saldoUtilizavelTotalCentavos: Centavos;
} {
  const saldos = calcularSaldosContas(estado);
  const porConta = estado.contas
    .filter((c) => c.incluirNoCaixaOperacional)
    .map((c) => {
      const saldoRealCentavos = saldos.porConta[c.id] ?? c.saldoInicialSemLimiteCentavos;
      const provisoesProtegidasCentavos = estado.provisoes
        .filter((p) => p.ativa && !p.liquidada && p.contaId === c.id)
        .reduce((acc, p) => acc + p.reservadoCentavos, 0);
      const saldoUtilizavelCentavos = Math.max(0, saldoRealCentavos - provisoesProtegidasCentavos);
      return {
        contaId: c.id,
        nome: c.nome,
        saldoRealCentavos,
        provisoesProtegidasCentavos,
        saldoUtilizavelCentavos,
      };
    });

  return {
    porConta,
    saldoUtilizavelTotalCentavos: porConta.reduce((acc, c) => acc + c.saldoUtilizavelCentavos, 0),
  };
}

/**
 * Computes exact contribution per firm inflow before a deadline, rounding UP to centavos.
 * When zero firm inflows exist before the deadline, returns `aportePorEntradaCentavos: null`.
 */
export function calcularAportePorPrazo(
  custoAlvoCentavos: Centavos,
  reservadoCentavos: Centavos,
  quantidadeEntradasFirmesAntes: number,
): {
  faltaCentavos: Centavos;
  aportePorEntradaCentavos: Centavos | null;
  ultimoAporteAjustadoCentavos: Centavos | null;
} {
  const faltaCentavos = Math.max(0, custoAlvoCentavos - Math.max(0, reservadoCentavos));
  if (faltaCentavos === 0) {
    return { faltaCentavos: 0, aportePorEntradaCentavos: 0, ultimoAporteAjustadoCentavos: 0 };
  }
  if (quantidadeEntradasFirmesAntes <= 0) {
    return { faltaCentavos, aportePorEntradaCentavos: null, ultimoAporteAjustadoCentavos: null };
  }
  const base = Math.ceil(faltaCentavos / quantidadeEntradasFirmesAntes);
  const acumuladoAntesUltimo = base * (quantidadeEntradasFirmesAntes - 1);
  const ultimo = Math.max(0, faltaCentavos - acumuladoAntesUltimo);
  return {
    faltaCentavos,
    aportePorEntradaCentavos: base,
    ultimoAporteAjustadoCentavos: ultimo,
  };
}

function listarEntradasFirmesAgenda(
  estado: EstadoApp,
  dataCivil: DataCivil,
  dataFim: DataCivil,
  contasOpIds: Set<string>,
  contaPadraoId: string,
): Array<{
  dataVencimento: DataCivil;
  contaId: string;
  valorPrevistoCentavos: Centavos;
  fonte: 'movimento' | 'folha';
}> {
  const resultado: Array<{
    dataVencimento: DataCivil;
    contaId: string;
    valorPrevistoCentavos: Centavos;
    fonte: 'movimento' | 'folha';
  }> = [];
  const chavesSalarioRegistradas = new Set<string>();

  for (const m of estado.movimentos) {
    if (m.estado === 'cancelado') continue;
    if (m.chaveOcorrencia?.startsWith('salario:')) {
      chavesSalarioRegistradas.add(m.chaveOcorrencia);
    }
    if (
      m.estado === 'previsto' &&
      m.tipo === 'entrada' &&
      contasOpIds.has(m.contaId) &&
      m.dataVencimento !== null &&
      compararDatas(m.dataVencimento, dataFim) <= 0
    ) {
      const ehSalarioFolha =
        Boolean(m.chaveOcorrencia?.startsWith('salario:')) && m.meioPagamento === 'folha';
      const dataValida =
        m.origem !== 'estimativa'
          ? compararDatas(m.dataVencimento, dataCivil) >= 0
          : ehSalarioFolha && compararDatas(m.dataVencimento, dataCivil) > 0;
      if (dataValida) {
        resultado.push({
          dataVencimento: m.dataVencimento,
          contaId: m.contaId,
          valorPrevistoCentavos: m.valorPrevistoCentavos,
          fonte: 'movimento',
        });
      }
    }
  }

  // Include scheduled monthly salary from estado.folha when credit date/day is known (e.g., FullSetupInterview)
  if (
    estado.folha &&
    (estado.folha.diaHabitualCredito !== null || estado.folha.dataPrimeiroCreditoPrevisto !== null) &&
    estado.folha.liquidoCreditadoCentavos > 0
  ) {
    let cur = extrairCompetencia(dataCivil);
    // Include +1 competence so end-of-month rollover salaries (e.g., Jan 30 paying Feb) fall inside a Jan 31 window
    const compFim = adicionarMeses(extrairCompetencia(dataFim), 1);
    for (let i = 0; i < 18; i++) {
      const chave = `salario:${cur}`;
      if (
        compararCompetencias(cur, estado.folha.primeiroMesFinanciado) >= 0 &&
        !chavesSalarioRegistradas.has(chave)
      ) {
        const dtSal = calcularDataCreditoSalarioCompetencia(estado.folha, cur);
        if (dtSal && compararDatas(dtSal, dataCivil) > 0 && compararDatas(dtSal, dataFim) <= 0) {
          resultado.push({
            dataVencimento: dtSal,
            contaId: contaPadraoId,
            valorPrevistoCentavos: estado.folha.liquidoCreditadoCentavos,
            fonte: 'folha',
          });
        }
      }
      if (compararCompetencias(cur, compFim) >= 0) break;
      cur = adicionarMeses(cur, 1);
    }
  }

  return resultado.sort((a, b) => compararDatas(a.dataVencimento, b.dataVencimento));
}

/**
 * Computes safe reserve capacity right now:
 * min(usable cash today, lowest projected free cash over the next 30 days), floored at 0.
 * Returns null if critical data is incomplete or any operational account is negative.
 */
export function calcularValorQueCabeReservarAgora(
  estado: EstadoApp,
  dataCivil: DataCivil = estado.dataReferenciaHoje,
): {
  valorCentavos: Centavos | null;
  saldoUtilizavelHojeCentavos: Centavos;
  menorLivre30DiasCentavos: Centavos | null;
  completo: boolean;
  motivosBloqueio: string[];
} {
  const { porConta, saldoUtilizavelTotalCentavos } = calcularSaldosUtilizaveisPorConta(estado);
  const hojeCalc = calcularQuantoCabeGastarHoje(estado, dataCivil);
  const motivosBloqueio: string[] = [];

  for (const c of porConta) {
    if (c.saldoRealCentavos < 0) {
      motivosBloqueio.push(`${c.nome} está com saldo negativo (${formatBRL(c.saldoRealCentavos)}).`);
    }
  }

  for (const card of estado.cartoes) {
    if (card.faturas.some((f) => f.rotativoAtivo)) {
      motivosBloqueio.push(`${card.nome} possui rotativo ativo confirmado.`);
    }
  }

  for (const conta of estado.contas) {
    if (!conta.incluirNoCaixaOperacional) continue;
    if (conta.encargosPendentesCentavos === null) {
      motivosBloqueio.push(`encargos bancários pendentes (${conta.nome})`);
    }
  }

  const contasOpIdsCheck = new Set(porConta.map((c) => c.contaId));
  for (const m of estado.movimentos) {
    if (m.estado === 'previsto' && contasOpIdsCheck.has(m.contaId) && m.tipo === 'saida' && m.essencial) {
      if (!(m.dataVencimento ?? m.dataOcorrencia)) {
        motivosBloqueio.push(`a data de "${m.descricao}"`);
      }
    }
  }

  const compAtualCheck = extrairCompetencia(dataCivil);
  const dataLimiteCheck = adicionarDias(dataCivil, 30);
  const comps30Check: Competencia[] = [];
  {
    let cur = compAtualCheck;
    const fimC = extrairCompetencia(dataLimiteCheck);
    for (let i = 0; i < 4; i++) {
      comps30Check.push(cur);
      if (compararCompetencias(cur, fimC) >= 0) break;
      cur = adicionarMeses(cur, 1);
    }
  }
  for (const card of estado.cartoes) {
    if (card.diaVencimento === null) {
      motivosBloqueio.push(`o vencimento do ${card.nome}`);
    }
    for (const comp of comps30Check) {
      const fat = calcularFaturaMes(card, comp, {
        hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      });
      const antesDoInicioCartao = Boolean(
        card.primeiroMesVencimentoRecorrencias &&
          compararCompetencias(comp, card.primeiroMesVencimentoRecorrencias) < 0,
      );
      // Only block on incomplete invoices due inside the 30-day window
      // (or with unknown due date, or explicitly tracked as open/unpaid in card.faturas,
      // or current-month incomplete invoice when not prior to card start)
      const temFaturaExplicitaAberta = card.faturas.some(
        (f) => f.mesVencimento === comp && f.status !== 'paga',
      );
      const venceDentroJanela =
        !fat.dataVencimento ||
        (compararDatas(fat.dataVencimento, dataCivil) >= 0 &&
          compararDatas(fat.dataVencimento, dataLimiteCheck) <= 0) ||
        (compararDatas(fat.dataVencimento, dataCivil) < 0 &&
          (temFaturaExplicitaAberta || (comp === compAtualCheck && !antesDoInicioCartao)));
      if (fat.incompleta && venceDentroJanela && (!antesDoInicioCartao || temFaturaExplicitaAberta)) {
        motivosBloqueio.push(fat.mensagemIncompleta ?? `o valor da fatura do ${card.nome}`);
      }
    }
  }

  if (estado.folha !== null && !hojeCalc.proximaEntradaSalarialData) {
    motivosBloqueio.push('a data do próximo crédito salarial');
  }

  if (motivosBloqueio.length > 0) {
    return {
      valorCentavos: null,
      saldoUtilizavelHojeCentavos: saldoUtilizavelTotalCentavos,
      menorLivre30DiasCentavos: null,
      completo: false,
      motivosBloqueio,
    };
  }

  // Simulate usable free cash day-by-day over next 30 days
  const dataLimite = adicionarDias(dataCivil, 30);
  const mapaEventos = new Map<DataCivil, Array<{ tipo: 'entrada' | 'saida'; valor: Centavos; contaId: string }>>();
  const contasOpIds = new Set(porConta.map((c) => c.contaId));
  const contaPadraoId = porConta[0]?.contaId ?? 'principal';

  const pushEv = (data: DataCivil, ev: { tipo: 'entrada' | 'saida'; valor: Centavos; contaId: string }) => {
    const dEf = compararDatas(data, dataCivil) < 0 ? dataCivil : data;
    if (compararDatas(dEf, dataLimite) > 0) return;
    const arr = mapaEventos.get(dEf) ?? [];
    arr.push(ev);
    mapaEventos.set(dEf, arr);
  };

  const entradasAgenda30 = listarEntradasFirmesAgenda(
    estado,
    dataCivil,
    dataLimite,
    contasOpIds,
    contaPadraoId,
  );
  for (const m of estado.movimentos) {
    if (m.estado !== 'previsto') continue;
    if (!contasOpIds.has(m.contaId)) continue;
    const d = m.dataVencimento ?? m.dataOcorrencia;
    if (!d) continue;
    if (m.tipo === 'saida') {
      const provVinc = m.provisaoId
        ? estado.provisoes.find((p) => p.id === m.provisaoId && p.ativa && !p.liquidada)
        : null;
      const valorLiq = Math.max(0, m.valorPrevistoCentavos - (provVinc?.reservadoCentavos ?? 0));
      if (valorLiq > 0) {
        pushEv(d, { tipo: 'saida', valor: valorLiq, contaId: m.contaId });
      }
    } else if (m.tipo === 'entrada') {
      const ehSalarioFolhaFuturo =
        Boolean(m.chaveOcorrencia?.startsWith('salario:')) &&
        m.meioPagamento === 'folha' &&
        m.dataVencimento !== null &&
        compararDatas(m.dataVencimento, dataCivil) > 0;
      if (m.origem !== 'estimativa' || ehSalarioFolhaFuturo) {
        pushEv(d, { tipo: 'entrada', valor: m.valorPrevistoCentavos, contaId: m.contaId });
      }
    }
  }
  for (const ent of entradasAgenda30) {
    if (ent.fonte === 'folha') {
      pushEv(ent.dataVencimento, {
        tipo: 'entrada',
        valor: ent.valorPrevistoCentavos,
        contaId: ent.contaId,
      });
    }
  }

  // Reserve unspent essential category budgets falling inside the 30-day window (aligned with calcularQuantoCabeGastarHoje)
  for (const comp of comps30Check) {
    if (estado.folha && compararCompetencias(comp, estado.folha.primeiroMesFinanciado) < 0) continue;
    const prevComp = calcularPrevisaoMensal(estado, comp, 0);
    for (const cat of prevComp.categoriasDetalhe) {
      if (!cat.essencial || cat.restanteCentavos <= 0) continue;
      const catObj = estado.categorias.find((c) => c.id === cat.categoriaId);
      if (comp === compAtualCheck) {
        const dtCat =
          catObj && catObj.diaVencimento !== null
            ? resolverDiaNoMes(comp, catObj.diaVencimento)
            : dataCivil;
        pushEv(compararDatas(dtCat, dataCivil) >= 0 ? dtCat : dataCivil, {
          tipo: 'saida',
          valor: cat.restanteCentavos,
          contaId: contaPadraoId,
        });
      } else if (catObj && catObj.diaVencimento !== null) {
        const dtCat = resolverDiaNoMes(comp, catObj.diaVencimento);
        if (compararDatas(dtCat, dataLimite) <= 0) {
          pushEv(dtCat, {
            tipo: 'saida',
            valor: cat.restanteCentavos,
            contaId: contaPadraoId,
          });
        }
      }
    }
  }

  const comps30: Competencia[] = [adicionarMeses(compAtualCheck, -1), ...comps30Check];
  for (const card of estado.cartoes) {
    for (const comp of comps30) {
      const ehMesAnterior = compararCompetencias(comp, compAtualCheck) < 0;
      const temRegistroFatura = card.faturas.some((f) => f.mesVencimento === comp);
      const fat = calcularFaturaMes(card, comp, {
        hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      });
      if (
        ehMesAnterior &&
        fat.modoCalculo === 'media' &&
        !temRegistroFatura &&
        !fat.itens.some(
          (i) =>
            i.origem === 'compra_nova' ||
            i.origem === 'estorno' ||
            i.origem === 'parcelamento_observado',
        )
      ) {
        continue;
      }
      if (fat.dataVencimento && fat.saldoPendenteCentavos > 0) {
        pushEv(fat.dataVencimento, {
          tipo: 'saida',
          valor: fat.saldoPendenteCentavos,
          contaId: contaPadraoId,
        });
      }
    }
  }

  for (const conta of estado.contas) {
    if (conta.incluirNoCaixaOperacional && (conta.encargosPendentesCentavos ?? 0) > 0) {
      pushEv(conta.encargosPendentesData ?? dataCivil, {
        tipo: 'saida',
        valor: conta.encargosPendentesCentavos!,
        contaId: conta.id,
      });
    }
  }

  // Run per-account simulation with debits before credits on same date
  const saldosSim = new Map<string, Centavos>(
    porConta.map((c) => [c.contaId, c.saldoUtilizavelCentavos]),
  );
  let menorLivre = saldoUtilizavelTotalCentavos;
  const datasOrd = Array.from(mapaEventos.keys()).sort(compararDatas);

  for (const d of datasOrd) {
    const evs = mapaEventos.get(d)!;
    // Debits first
    for (const e of evs.filter((x) => x.tipo === 'saida')) {
      saldosSim.set(e.contaId, (saldosSim.get(e.contaId) ?? 0) - e.valor);
    }
    const livreAposDebitos = Array.from(saldosSim.values()).reduce(
      (acc, v) => acc + Math.max(0, v),
      0,
    );
    const temDeficit = Array.from(saldosSim.values()).some((v) => v < 0);
    if (temDeficit) {
      menorLivre = Math.min(menorLivre, 0);
    } else {
      menorLivre = Math.min(menorLivre, livreAposDebitos);
    }
    // Credits after debits
    for (const e of evs.filter((x) => x.tipo === 'entrada')) {
      saldosSim.set(e.contaId, (saldosSim.get(e.contaId) ?? 0) + e.valor);
    }
  }

  const valorCentavos = Math.max(0, Math.min(saldoUtilizavelTotalCentavos, menorLivre));
  return {
    valorCentavos,
    saldoUtilizavelHojeCentavos: saldoUtilizavelTotalCentavos,
    menorLivre30DiasCentavos: menorLivre,
    completo: true,
    motivosBloqueio: [],
  };
}

// ============================================================================
// Main Pure Alert Rule Evaluator (All 20+ Catalogue Rules)
// ============================================================================

export function avaliarAlertasFinanceiros(
  estado: EstadoApp,
  opcoes: {
    dataCivil?: DataCivil;
    evento?: EventoAvaliacaoAlerta;
    competenciaEmFoco?: Competencia;
  } = {},
): ResultadoAvaliacaoAlertas {
  const dataCivil = opcoes.dataCivil ?? estado.dataReferenciaHoje;
  const evento = opcoes.evento ?? 'abertura';
  const params = obterParametrosAlertas(estado);
  const compAtual = extrairCompetencia(dataCivil);
  const compFoco =
    opcoes.competenciaEmFoco ?? estado.folha?.primeiroMesFinanciado ?? compAtual;

  const { porConta, saldoUtilizavelTotalCentavos } = calcularSaldosUtilizaveisPorConta(estado);
  const hojeCalc = calcularQuantoCabeGastarHoje(estado, dataCivil);
  const projecao = calcularProjecaoMultiMeses(estado, 6);
  const mesFoco =
    projecao.meses.find((m) => m.competencia === compFoco) ?? projecao.meses[0] ?? null;

  const candidatos: AlertaAvaliado[] = [];
  const contasOpIds = new Set(porConta.map((c) => c.contaId));
  const contaPadraoId = porConta[0]?.contaId ?? 'principal';

  // Determine next firm credit date (confirmed-date movements + scheduled folha salary)
  const entradasFirmesFuturas = listarEntradasFirmesAgenda(
    estado,
    dataCivil,
    adicionarDias(dataCivil, 120),
    contasOpIds,
    contaPadraoId,
  );

  const proximaEntradaFirme = entradasFirmesFuturas[0] ?? null;
  const janelaParcial = proximaEntradaFirme === null;
  const dataFimJanela = proximaEntradaFirme
    ? proximaEntradaFirme.dataVencimento!
    : adicionarDias(dataCivil, params.diasJanelaParcial);

  // -------------------------------------------------------------------------
  // 1. Multi-Account Shortage Simulation up to dataFimJanela
  //    (Debits before credits on same date; Account A negative never eats Account B positive!)
  // -------------------------------------------------------------------------
  interface ObrigacaoJanela {
    id: string;
    entidadeTipo: 'movimento' | 'cartao';
    titulo: string;
    contaId: string;
    dataVencimento: DataCivil;
    valorEmAbertoCentavos: Centavos;
    essencial: boolean;
    ehFatura: boolean;
    cartaoId?: string;
    cartaoNome?: string;
    mesVencimento?: Competencia;
    rotativoAtivo?: boolean;
    valorCredorCentavos?: Centavos | null;
    dataConfirmada: boolean;
  }

  const obrigacoes: ObrigacaoJanela[] = [];

  for (const m of estado.movimentos) {
    if (m.estado !== 'previsto' || m.tipo !== 'saida') continue;
    if (!contasOpIds.has(m.contaId)) continue;
    const d = m.dataVencimento ?? m.dataOcorrencia;
    if (!d) continue;
    // Apply linked provision once if present
    const provVinc = m.provisaoId
      ? estado.provisoes.find((p) => p.id === m.provisaoId && p.ativa && !p.liquidada)
      : null;
    const valorLiquido = Math.max(0, m.valorPrevistoCentavos - (provVinc?.reservadoCentavos ?? 0));
    if (valorLiquido <= 0) continue;

    obrigacoes.push({
      id: m.id,
      entidadeTipo: 'movimento',
      titulo: m.descricao,
      contaId: m.contaId,
      dataVencimento: d,
      valorEmAbertoCentavos: valorLiquido,
      essencial: Boolean(m.essencial),
      ehFatura: false,
      dataConfirmada: m.origem !== 'estimativa',
    });
  }

  // Open card invoices in adjacent competences PLUS any older unpaid/revolving invoice
  const compsCartaoSet = new Set<Competencia>([
    adicionarMeses(compAtual, -1),
    compAtual,
    adicionarMeses(compAtual, 1),
  ]);
  for (const card of estado.cartoes) {
    for (const f of card.faturas) {
      if (f.rotativoAtivo || f.status !== 'paga') {
        compsCartaoSet.add(f.mesVencimento);
      }
    }
  }
  const compsCartao = Array.from(compsCartaoSet);
  for (const card of estado.cartoes) {
    for (const comp of compsCartao) {
      const ehMesAnterior = compararCompetencias(comp, compAtual) < 0;
      const fatObj = card.faturas.find((f) => f.mesVencimento === comp);
      const fat = calcularFaturaMes(card, comp, {
        hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      });
      // Never synthesize a phantom overdue invoice purely from monthly average on past months
      if (
        ehMesAnterior &&
        fat.modoCalculo === 'media' &&
        !fatObj &&
        !fat.itens.some(
          (i) =>
            i.origem === 'compra_nova' ||
            i.origem === 'estorno' ||
            i.origem === 'parcelamento_observado',
        )
      ) {
        continue;
      }
      const valorAberto =
        fatObj?.status === 'paga' && fat.saldoPendenteCentavos === 0
          ? 0
          : fatObj?.totalAtualizadoCredorCentavos != null
            ? Math.max(0, fatObj.totalAtualizadoCredorCentavos - fat.totalPagoCentavos)
            : fat.saldoPendenteCentavos;

      if (valorAberto > 0 && (fatObj?.rotativoAtivo || fat.dataVencimento)) {
        const venc = fat.dataVencimento ?? dataCivil;
        obrigacoes.push({
          id: `${card.id}:${comp}`,
          entidadeTipo: 'cartao',
          titulo: `Fatura ${card.nome}`,
          contaId: contaPadraoId,
          dataVencimento: venc,
          valorEmAbertoCentavos: valorAberto,
          essencial: false,
          ehFatura: true,
          cartaoId: card.id,
          cartaoNome: card.nome,
          mesVencimento: comp,
          rotativoAtivo: Boolean(fatObj?.rotativoAtivo),
          valorCredorCentavos: fatObj?.totalAtualizadoCredorCentavos ?? null,
          dataConfirmada: fat.dataVencimento !== null,
        });
      }
    }
  }

  // Run per-account simulation sorted by date (overdue first -> essential -> largest)
  const provisoesPorConta = new Map<string, Centavos>(
    porConta.map((c) => [c.contaId, c.provisoesProtegidasCentavos]),
  );
  const saldoSimConta = new Map<string, Centavos>(
    porConta.map((c) => [c.contaId, c.saldoUtilizavelCentavos]),
  );
  // Track real account balances explicitly so usable balance is always exact: max(0, real - provisoes)
  const saldoRealSimConta = new Map<string, Centavos>(
    porConta.map((c) => [c.contaId, c.saldoRealCentavos]),
  );

  const obrigacoesNaJanela = obrigacoes
    .filter((o) => o.rotativoAtivo || compararDatas(o.dataVencimento, dataFimJanela) <= 0)
    .sort((a, b) => {
      const cmpD = compararDatas(a.dataVencimento, b.dataVencimento);
      if (cmpD !== 0) return cmpD;
      if (a.essencial !== b.essencial) return a.essencial ? -1 : 1;
      return b.valorEmAbertoCentavos - a.valorEmAbertoCentavos;
    });

  const datasEventos = Array.from(
    new Set([
      ...obrigacoesNaJanela.map((o) =>
        compararDatas(o.dataVencimento, dataCivil) < 0 ? dataCivil : o.dataVencimento,
      ),
      ...entradasFirmesFuturas
        .filter((e) => compararDatas(e.dataVencimento!, dataFimJanela) <= 0)
        .map((e) => e.dataVencimento!),
    ]),
  ).sort(compararDatas);

  let primeiraDataFaltaGeral: DataCivil | null = null;
  let faltaGeralPrimeiraDataCentavos = 0;

  for (const dataPasso of datasEventos) {
    // 1) Process debits on dataPasso FIRST (before same-day credits when order unknown)
    const obsDoDia = obrigacoesNaJanela.filter((o) => {
      const dEf = compararDatas(o.dataVencimento, dataCivil) < 0 ? dataCivil : o.dataVencimento;
      return dEf === dataPasso;
    });

    let faltaNoDiaTotal = 0;
    for (const ob of obsDoDia) {
      const jaVencida = compararDatas(ob.dataVencimento, dataCivil) < 0;
      const saldoDisp = saldoSimConta.get(ob.contaId) ?? 0;
      const faltaObr = Math.max(0, ob.valorEmAbertoCentavos - Math.max(0, saldoDisp));
      const realAposDebito = (saldoRealSimConta.get(ob.contaId) ?? 0) - ob.valorEmAbertoCentavos;
      saldoRealSimConta.set(ob.contaId, realAposDebito);
      saldoSimConta.set(
        ob.contaId,
        Math.max(0, realAposDebito - (provisoesPorConta.get(ob.contaId) ?? 0)),
      );

      if (faltaObr > 0) {
        faltaNoDiaTotal += faltaObr;
      }

      // RULE: Essencial sem cobertura (Priority 1)
      if (ob.essencial && (jaVencida || faltaObr > 0)) {
        const vencStr = formatarDataBR(ob.dataVencimento);
        const msg = jaVencida
          ? `${ob.titulo} venceu em ${vencStr}. Restam ${formatBRL(ob.valorEmAbertoCentavos)} em aberto.`
          : `Faltam ${formatBRL(faltaObr)} para ${ob.titulo} até ${vencStr}.`;

        candidatos.push({
          chave: `essencial_sem_cobertura:${ob.id}:${ob.dataVencimento}`,
          regra: 'essencial_sem_cobertura',
          prioridade: 1,
          gravidadePeso: jaVencida ? 5 : 4,
          severidade: 'critico',
          entidadeTipo: 'movimento',
          entidadeId: ob.id,
          ocorrencia: ob.dataVencimento,
          dataCritica: ob.dataVencimento,
          dataConfirmada: ob.dataConfirmada,
          valorImpactoCentavos: jaVencida ? ob.valorEmAbertoCentavos : faltaObr,
          cenario: janelaParcial ? 'parcial' : 'prudente',
          titulo: jaVencida ? `Conta essencial vencida: ${ob.titulo}` : `Conta essencial sem cobertura: ${ob.titulo}`,
          mensagem: msg,
          acaoRotulo: 'Organizar vencimentos',
          acaoDestino: 'calendario',
          grupoFaltaDia: `falta:${ob.dataVencimento}`,
          urgenteParaNotificacao: true,
          evidencias: [
            { rotulo: 'Conta', valor: ob.titulo },
            { rotulo: 'Vencimento', valor: vencStr },
            { rotulo: 'Valor em aberto', valor: formatBRL(ob.valorEmAbertoCentavos) },
            { rotulo: 'Saldo disponível antes dela', valor: formatBRL(Math.max(0, saldoDisp)) },
            ...(faltaObr > 0 ? [{ rotulo: 'Parte descoberta', valor: formatBRL(faltaObr) }] : []),
          ],
          fontes: [FONTES_OFICIAIS.caderno_bcb],
        });
      }

      // RULE: Fatura vencida em aberto ou rotativo ativo (Priority 2)
      if (ob.ehFatura && (jaVencida || ob.rotativoAtivo)) {
        const msg = ob.rotativoAtivo
          ? `Rotativo ativo confirmado: há ${formatBRL(ob.valorEmAbertoCentavos)} em aberto na fatura de ${ob.cartaoNome}. Confira o valor atualizado para quitar.`
          : `Há ${formatBRL(ob.valorEmAbertoCentavos)} em aberto na fatura de ${ob.cartaoNome}. Confira o valor atualizado para quitar.`;

        candidatos.push({
          chave: `fatura_vencida_em_aberto:${ob.cartaoId}:${ob.mesVencimento}`,
          regra: 'fatura_vencida_em_aberto',
          prioridade: 2,
          gravidadePeso: ob.rotativoAtivo ? 5 : 4,
          severidade: 'critico',
          entidadeTipo: 'cartao',
          entidadeId: ob.cartaoId!,
          ocorrencia: ob.mesVencimento!,
          dataCritica: ob.dataVencimento,
          dataConfirmada: ob.dataConfirmada,
          valorImpactoCentavos: ob.valorEmAbertoCentavos,
          cenario: 'realizado',
          titulo: ob.rotativoAtivo
            ? `Rotativo ativo: ${ob.cartaoNome}`
            : `Fatura vencida em aberto: ${ob.cartaoNome}`,
          mensagem: msg,
          acaoRotulo: 'Conferir fatura',
          acaoDestino: 'cartoes',
          grupoFaltaDia: `falta:${ob.dataVencimento}`,
          urgenteParaNotificacao: true,
          evidencias: [
            { rotulo: 'Cartão', valor: ob.cartaoNome! },
            { rotulo: 'Vencimento', valor: formatarDataBR(ob.dataVencimento) },
            { rotulo: 'Valor em aberto', valor: formatBRL(ob.valorEmAbertoCentavos) },
            ...(ob.rotativoAtivo ? [{ rotulo: 'Situação', valor: 'Rotativo ativo confirmado' }] : []),
          ],
          fontes: [FONTES_OFICIAIS.cartao_bcb, FONTES_OFICIAIS.credito_bcb],
        });
      } else if (
        // RULE: Fatura próxima sem cobertura (<= diasFaturaProxima, Priority 3)
        ob.ehFatura &&
        faltaObr > 0 &&
        diferencaDias(dataCivil, ob.dataVencimento) <= params.diasFaturaProxima
      ) {
        candidatos.push({
          chave: `fatura_proxima_sem_cobertura:${ob.cartaoId}:${ob.mesVencimento}`,
          regra: 'fatura_proxima_sem_cobertura',
          prioridade: 3,
          gravidadePeso: 4,
          severidade: 'critico',
          entidadeTipo: 'cartao',
          entidadeId: ob.cartaoId!,
          ocorrencia: ob.mesVencimento!,
          dataCritica: ob.dataVencimento,
          dataConfirmada: ob.dataConfirmada,
          valorImpactoCentavos: faltaObr,
          cenario: janelaParcial ? 'parcial' : 'prudente',
          titulo: `Fatura próxima sem cobertura: ${ob.cartaoNome}`,
          mensagem: `A fatura de ${ob.cartaoNome} vence em ${formatarDataBR(ob.dataVencimento)}. Pelos valores registrados, faltam ${formatBRL(faltaObr)}.`,
          acaoRotulo: 'Planejar pagamento',
          acaoDestino: 'cartoes',
          grupoFaltaDia: `falta:${ob.dataVencimento}`,
          urgenteParaNotificacao: true,
          evidencias: [
            { rotulo: 'Cartão', valor: ob.cartaoNome! },
            { rotulo: 'Vencimento', valor: formatarDataBR(ob.dataVencimento) },
            { rotulo: 'Em aberto', valor: formatBRL(ob.valorEmAbertoCentavos) },
            { rotulo: 'Falta estimada na data', valor: formatBRL(faltaObr) },
          ],
          fontes: [FONTES_OFICIAIS.cartao_bcb],
        });
      }
    }

    if (faltaNoDiaTotal > 0 && primeiraDataFaltaGeral === null) {
      primeiraDataFaltaGeral = dataPasso;
      faltaGeralPrimeiraDataCentavos = faltaNoDiaTotal;
    }

    // 2) Process firm credits on dataPasso AFTER debits (first covering negative account balance!)
    const entradasDoDia = entradasFirmesFuturas.filter((e) => e.dataVencimento === dataPasso);
    for (const ent of entradasDoDia) {
      const realAntes = saldoRealSimConta.get(ent.contaId) ?? 0;
      const realDepois = realAntes + ent.valorPrevistoCentavos;
      saldoRealSimConta.set(ent.contaId, realDepois);
      saldoSimConta.set(
        ent.contaId,
        Math.max(0, realDepois - (provisoesPorConta.get(ent.contaId) ?? 0)),
      );
    }
  }

  // -------------------------------------------------------------------------
  // 2. RULE: Conta com saldo negativo (Priority 2 — per negative operational account)
  // -------------------------------------------------------------------------
  for (const c of porConta) {
    if (c.saldoRealCentavos < 0) {
      const outrasPositivas = porConta.filter(
        (o) => o.contaId !== c.contaId && o.saldoUtilizavelCentavos > 0,
      );
      const totalOutrasPositivas = outrasPositivas.reduce(
        (acc, o) => acc + o.saldoUtilizavelCentavos,
        0,
      );
      const sufixoOutras =
        totalOutrasPositivas > 0
          ? ` Você ainda tem ${formatBRL(totalOutrasPositivas)} livre(s) em outra conta.`
          : '';

      candidatos.push({
        chave: `conta_saldo_negativo:${c.contaId}:${compAtual}`,
        regra: 'conta_saldo_negativo',
        prioridade: 2,
        gravidadePeso: 4,
        severidade: 'critico',
        entidadeTipo: 'conta',
        entidadeId: c.contaId,
        ocorrencia: compAtual,
        dataCritica: dataCivil,
        dataConfirmada: true,
        valorImpactoCentavos: Math.abs(c.saldoRealCentavos),
        cenario: 'realizado',
        titulo: `${c.nome} com saldo negativo`,
        mensagem: `${c.nome} está em ${formatBRL(c.saldoRealCentavos)} sem contar o limite. Confira os encargos e o próximo crédito.${sufixoOutras}`,
        acaoRotulo: 'Conferir saldo',
        acaoDestino: 'calendario',
        urgenteParaNotificacao: true,
        evidencias: [
          { rotulo: 'Conta', valor: c.nome },
          { rotulo: 'Saldo real sem limite', valor: formatBRL(c.saldoRealCentavos) },
          ...(totalOutrasPositivas > 0
            ? [{ rotulo: 'Livre em outras contas', valor: formatBRL(totalOutrasPositivas) }]
            : []),
        ],
        fontes: [FONTES_OFICIAIS.cheque_especial, FONTES_OFICIAIS.caderno_bcb],
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. RULE: Falta antes da entrada (Priority 4)
  // -------------------------------------------------------------------------
  if (primeiraDataFaltaGeral !== null && faltaGeralPrimeiraDataCentavos > 0) {
    const entradaPosterior = entradasFirmesFuturas.find(
      (e) => compararDatas(e.dataVencimento!, primeiraDataFaltaGeral!) > 0,
    );
    const sufixoEntrada = entradaPosterior
      ? ` A próxima entrada firme está prevista para ${formatarDataBR(entradaPosterior.dataVencimento!)}.`
      : janelaParcial
        ? ' (janela parcial de 7 dias com os dados registrados).'
        : '';

    candidatos.push({
      chave: `falta_antes_da_entrada:caixa:${primeiraDataFaltaGeral}`,
      regra: 'falta_antes_da_entrada',
      prioridade: 4,
      gravidadePeso: 4,
      severidade: 'critico',
      entidadeTipo: 'global',
      entidadeId: 'caixa',
      ocorrencia: primeiraDataFaltaGeral,
      dataCritica: primeiraDataFaltaGeral,
      dataConfirmada: !janelaParcial,
      valorImpactoCentavos: faltaGeralPrimeiraDataCentavos,
      cenario: janelaParcial ? 'parcial' : 'prudente',
      titulo: `Falta de caixa prevista em ${formatarDataBR(primeiraDataFaltaGeral)}`,
      mensagem: `Em ${formatarDataBR(primeiraDataFaltaGeral)}, faltam ${formatBRL(faltaGeralPrimeiraDataCentavos)} para os vencimentos registrados.${sufixoEntrada}`,
      acaoRotulo: 'Ver o primeiro dia de falta',
      acaoDestino: 'calendario',
      grupoFaltaDia: `falta:${primeiraDataFaltaGeral}`,
      urgenteParaNotificacao: true,
      evidencias: [
        { rotulo: 'Primeira data descoberta', valor: formatarDataBR(primeiraDataFaltaGeral) },
        { rotulo: 'Quanto falta na data', valor: formatBRL(faltaGeralPrimeiraDataCentavos) },
        { rotulo: 'Saldo utilizável hoje', valor: formatBRL(saldoUtilizavelTotalCentavos) },
        {
          rotulo: 'Janela avaliada',
          valor: janelaParcial
            ? `Parcial (${params.diasJanelaParcial} dias)`
            : `Até ${formatarDataBR(dataFimJanela)}`,
        },
      ],
      fontes: [FONTES_OFICIAIS.caderno_bcb],
    });
  }

  // -------------------------------------------------------------------------
  // 4. RULE: Dados de caixa pendentes (Priority 5)
  // -------------------------------------------------------------------------
  if (hojeCalc.pendenciasBloqueantes.length > 0) {
    const primeiraPend = hojeCalc.pendenciasBloqueantes[0];
    candidatos.push({
      chave: `dados_caixa_pendentes:caixa:${compAtual}`,
      regra: 'dados_caixa_pendentes',
      prioridade: 5,
      gravidadePeso: 3,
      severidade: 'atencao',
      entidadeTipo: 'global',
      entidadeId: 'caixa',
      ocorrencia: compAtual,
      dataCritica: null,
      dataConfirmada: false,
      valorImpactoCentavos: 0,
      cenario: 'parcial',
      titulo: 'Faltam dados para fechar o caixa',
      mensagem: `Falta conferir ${primeiraPend.toLowerCase()} para fechar o caixa dos próximos dias.`,
      acaoRotulo: 'Completar informação',
      acaoDestino: 'entrevista',
      evidencias: hojeCalc.pendenciasBloqueantes.map((p, i) => ({
        rotulo: `Pendência ${i + 1}`,
        valor: p,
      })),
      fontes: [FONTES_OFICIAIS.caderno_bcb],
    });
  }

  // -------------------------------------------------------------------------
  // 5. RULE: Entrada extraordinária confirmada (Priority 5)
  // -------------------------------------------------------------------------
  const entradasExtraRecentes = estado.movimentos.filter((m) => {
    if (m.estado !== 'confirmado' || m.tipo !== 'entrada') return false;
    const ehExtra = Boolean(m.extraordinaria) || m.chaveOcorrencia?.startsWith('decimo-terceiro:');
    if (!ehExtra) return false;
    const dPag = m.dataPagamento ?? m.dataOcorrencia;
    if (!dPag) return false;
    const dias = diferencaDias(dPag, dataCivil);
    return dias >= 0 && dias <= 14;
  });

  for (const ent of entradasExtraRecentes) {
    const valRec = ent.valorRealizadoCentavos ?? ent.valorPrevistoCentavos;
    const saldoContaAtual =
      porConta.find((c) => c.contaId === ent.contaId)?.saldoRealCentavos ?? 0;
    const saldoAntesEntrada = saldoContaAtual - valRec;
    const absorvidoNegativo = saldoAntesEntrada < 0 ? Math.min(valRec, Math.abs(saldoAntesEntrada)) : 0;
    const parteLivre = Math.max(0, valRec - absorvidoNegativo);

    candidatos.push({
      chave: `entrada_extraordinaria_confirmada:${ent.id}:${ent.id}`,
      regra: 'entrada_extraordinaria_confirmada',
      prioridade: 5,
      gravidadePeso: 2,
      severidade: 'positivo',
      entidadeTipo: 'movimento',
      entidadeId: ent.id,
      ocorrencia: ent.id,
      dataCritica: ent.dataPagamento ?? ent.dataOcorrencia,
      dataConfirmada: true,
      valorImpactoCentavos: valRec,
      cenario: 'realizado',
      titulo: `Entrada confirmada: ${ent.descricao}`,
      mensagem: `Entraram ${formatBRL(valRec)}. Veja quanto ficou disponível (${formatBRL(parteLivre)}) e quais contas já têm destino.`,
      acaoRotulo: 'Distribuir entrada',
      acaoDestino: 'calendario',
      evidencias: [
        { rotulo: 'Valor recebido', valor: formatBRL(valRec) },
        { rotulo: 'Absorvido por saldo negativo', valor: formatBRL(absorvidoNegativo) },
        { rotulo: 'Disponível após cobrir negativo', valor: formatBRL(parteLivre) },
        ...(ent.desvioCentavos !== 0
          ? [{ rotulo: 'Diferença sobre previsão', valor: formatBRL(ent.desvioCentavos, { mostrarSinal: true }) }]
          : []),
      ],
      fontes: [FONTES_OFICIAIS.caderno_bcb],
    });
  }

  // -------------------------------------------------------------------------
  // 6. RULE: Mês deficitário (Priority 6)
  // -------------------------------------------------------------------------
  const mesesDeficitarios = projecao.meses.filter(
    (m) => !m.incompleto && m.resultadoMesCentavos < 0,
  );
  if (mesFoco && !mesFoco.incompleto && mesFoco.resultadoMesCentavos < 0) {
    const faltaMes = Math.abs(mesFoco.resultadoMesCentavos);
    const mesRot = formatarCompetenciaBR(mesFoco.competencia);
    const idxFoco = projecao.meses.findIndex((m) => m.competencia === mesFoco.competencia);
    const proxMes = idxFoco >= 0 ? projecao.meses[idxFoco + 1] : null;
    const repeticao =
      proxMes && !proxMes.incompleto && proxMes.resultadoMesCentavos < 0;

    candidatos.push({
      chave: `mes_deficitario:mes:${mesFoco.competencia}`,
      regra: 'mes_deficitario',
      prioridade: 6,
      gravidadePeso: repeticao ? 4 : 3,
      severidade: 'atencao',
      entidadeTipo: 'global',
      entidadeId: 'mes',
      ocorrencia: mesFoco.competencia,
      dataCritica: null,
      dataConfirmada: false,
      valorImpactoCentavos: faltaMes,
      cenario: 'prudente',
      titulo: repeticao
        ? `Déficit repetido a partir de ${formatarCompetenciaBR(mesFoco.competencia, true)}`
        : `Faltam ${formatBRL(faltaMes)} para fechar ${formatarCompetenciaBR(mesFoco.competencia, true)}`,
      mensagem: `Faltam ${formatBRL(faltaMes)} para fechar ${mesRot} na projeção.${repeticao ? ' O mês seguinte também aparece no vermelho.' : ''}`,
      acaoRotulo: 'Montar corte de 30 dias',
      acaoDestino: 'plano',
      evidencias: [
        { rotulo: 'Entradas previstas', valor: formatBRL(mesFoco.receitasPrevistasCentavos) },
        { rotulo: 'Despesas fora dos cartões', valor: formatBRL(mesFoco.despesasForaCartoesPrevistasCentavos) },
        { rotulo: 'Faturas dos cartões', valor: formatBRL(mesFoco.faturasCartoesPrevistasCentavos) },
        { rotulo: 'Resultado projetado', valor: formatBRL(mesFoco.resultadoMesCentavos, { mostrarSinal: true }) },
      ],
      fontes: [FONTES_OFICIAIS.gastos_cvm, FONTES_OFICIAIS.caderno_bcb],
    });
  }

  // -------------------------------------------------------------------------
  // 7. RULE: Envelope perto do teto / ultrapassado (Priority 6)
  // -------------------------------------------------------------------------
  const mesAtualProj =
    projecao.meses.find((m) => m.competencia === compAtual) ??
    calcularPrevisaoMensal(estado, compAtual, 0);
  if (mesAtualProj) {
    const diasRest = diasRestantesNoMes(dataCivil, compAtual);
    for (const cat of mesAtualProj.categoriasDetalhe) {
      if (!cat.flexivelSemanal || cat.planejadoCentavos <= 0 || cat.jaPagoSemDebito) continue;
      if (cat.realizadoCentavos > cat.planejadoCentavos) {
        const excesso = cat.realizadoCentavos - cat.planejadoCentavos;
        candidatos.push({
          chave: `envelope_perto_teto:${cat.categoriaId}:${compAtual}`,
          regra: 'envelope_perto_teto',
          prioridade: 6,
          gravidadePeso: 3,
          severidade: 'atencao',
          entidadeTipo: 'categoria',
          entidadeId: cat.categoriaId,
          ocorrencia: compAtual,
          dataCritica: null,
          dataConfirmada: true,
          valorImpactoCentavos: excesso,
          cenario: 'realizado',
          titulo: `${cat.nome} passou do teto previsto`,
          mensagem: `${cat.nome} passou ${formatBRL(excesso)} do teto previsto.`,
          acaoRotulo: 'Ver limite da semana',
          acaoDestino: 'plano',
          evidencias: [
            { rotulo: 'Teto do mês', valor: formatBRL(cat.planejadoCentavos) },
            { rotulo: 'Consumo líquido', valor: formatBRL(cat.realizadoCentavos) },
            { rotulo: 'Excesso', valor: formatBRL(excesso) },
          ],
          fontes: [FONTES_OFICIAIS.gastos_cvm],
        });
      } else if (
        cat.percentualConsumido >= params.percentualEnvelopeAtencao &&
        diasRest >= 7
      ) {
        const env = calcularEnvelopeSemanal(
          cat.restanteCentavos,
          diasRest,
          saldoUtilizavelTotalCentavos,
        );
        candidatos.push({
          chave: `envelope_perto_teto:${cat.categoriaId}:${compAtual}`,
          regra: 'envelope_perto_teto',
          prioridade: 6,
          gravidadePeso: 3,
          severidade: 'atencao',
          entidadeTipo: 'categoria',
          entidadeId: cat.categoriaId,
          ocorrencia: compAtual,
          dataCritica: null,
          dataConfirmada: true,
          valorImpactoCentavos: cat.restanteCentavos,
          cenario: 'realizado',
          titulo: `${cat.nome} perto do limite`,
          mensagem: `Restam ${formatBRL(cat.restanteCentavos)} para ${cat.nome} e faltam ${diasRest} dias para o fim do ciclo.`,
          acaoRotulo: 'Ver limite da semana',
          acaoDestino: 'plano',
          evidencias: [
            { rotulo: 'Teto previsto', valor: formatBRL(cat.planejadoCentavos) },
            { rotulo: 'Já consumido', valor: `${formatBRL(cat.realizadoCentavos)} (${cat.percentualConsumido}%)` },
            { rotulo: 'Restante no mês', valor: formatBRL(cat.restanteCentavos) },
            { rotulo: 'Sugestão para 7 dias', valor: formatBRL(env.tetoSemanalSugeridoCentavos) },
          ],
          fontes: [FONTES_OFICIAIS.gastos_cvm],
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 8. RULE: Assinatura para revisar (Priority 7)
  // -------------------------------------------------------------------------
  for (const card of estado.cartoes) {
    for (const rec of card.recorrenciasMensais) {
      if (rec.substituidaPorDetalhes || rec.situacao !== 'confirmada') continue;
      if (rec.pausadaAPartirDe && compAtual >= rec.pausadaAPartirDe) continue;

      const ajusteAtual = rec.ajustesPorMes[compAtual]?.valorRealCentavos;
      const reajuste =
        ajusteAtual !== undefined && ajusteAtual > rec.valorPrevistoCentavos
          ? ajusteAtual - rec.valorPrevistoCentavos
          : 0;

      if (rec.poucoUsada || rec.sobreposicaoConfirmada || reajuste > 0) {
        const valorVigente = ajusteAtual ?? rec.valorPrevistoCentavos;
        const msgReajuste =
          reajuste > 0 ? ` Houve reajuste confirmado de ${formatBRL(reajuste)}.` : '';

        candidatos.push({
          chave: `assinatura_para_revisar:${card.id}-${rec.id}:${compAtual}`,
          regra: 'assinatura_para_revisar',
          prioridade: 7,
          gravidadePeso: 2,
          severidade: 'info',
          entidadeTipo: 'cartao',
          entidadeId: `${card.id}-${rec.id}`,
          ocorrencia: compAtual,
          dataCritica: null,
          dataConfirmada: true,
          valorImpactoCentavos: valorVigente,
          cenario: 'realizado',
          titulo: `Assinatura para revisar: ${rec.nome}`,
          mensagem: `Vale revisar ${rec.nome}, que custa ${formatBRL(valorVigente)} por mês.${msgReajuste}`,
          acaoRotulo: 'Revisar assinatura',
          acaoDestino: 'cartoes',
          evidencias: [
            { rotulo: 'Cartão', valor: card.nome },
            { rotulo: 'Valor mensal', valor: formatBRL(valorVigente) },
            ...(rec.poucoUsada ? [{ rotulo: 'Motivo', valor: 'Marcada como pouco usada' }] : []),
            ...(rec.sobreposicaoConfirmada ? [{ rotulo: 'Motivo', valor: 'Sobreposição confirmada' }] : []),
            ...(reajuste > 0 ? [{ rotulo: 'Reajuste confirmado', valor: `+${formatBRL(reajuste)}` }] : []),
          ],
          fontes: [FONTES_OFICIAIS.gastos_cvm],
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // 9. RULE: Despesa previsível sem provisão (<= 90 dias, Priority 7)
  // -------------------------------------------------------------------------
  for (const prov of estado.provisoes) {
    if (!prov.ativa || prov.liquidada || !prov.dataVencimento || prov.custoEsperadoCentavos <= 0) {
      continue;
    }
    const diasAte = diferencaDias(dataCivil, prov.dataVencimento);
    if (diasAte < 0 || diasAte > params.diasProvisaoProxima) continue;
    const falta = Math.max(0, prov.custoEsperadoCentavos - prov.reservadoCentavos);
    if (falta <= 0) continue;

    const entradasAntes = entradasFirmesFuturas.filter(
      (e) => compararDatas(e.dataVencimento!, prov.dataVencimento!) < 0,
    ).length;
    const calcAporte = calcularAportePorPrazo(
      prov.custoEsperadoCentavos,
      prov.reservadoCentavos,
      entradasAntes,
    );

    candidatos.push({
      chave: `despesa_previsivel_sem_provisao:${prov.id}:${prov.dataVencimento}`,
      regra: 'despesa_previsivel_sem_provisao',
      prioridade: 7,
      gravidadePeso: 3,
      severidade: 'atencao',
      entidadeTipo: 'provisao',
      entidadeId: prov.id,
      ocorrencia: prov.dataVencimento,
      dataCritica: prov.dataVencimento,
      dataConfirmada: true,
      valorImpactoCentavos: falta,
      cenario: 'prudente',
      titulo: `Provisão pendente: ${prov.nome}`,
      mensagem: `Faltam ${formatBRL(falta)} para ${prov.nome}, que vence em ${formatarDataBR(prov.dataVencimento)}.`,
      acaoRotulo: 'Planejar provisão',
      acaoDestino: 'plano',
      evidencias: [
        { rotulo: 'Custo esperado', valor: formatBRL(prov.custoEsperadoCentavos) },
        { rotulo: 'Já reservado', valor: formatBRL(prov.reservadoCentavos) },
        { rotulo: 'Ainda falta', valor: formatBRL(falta) },
        {
          rotulo: 'Contribuição sugerida',
          valor:
            calcAporte.aportePorEntradaCentavos !== null
              ? `${formatBRL(calcAporte.aportePorEntradaCentavos)} por entrada (${entradasAntes} entrada(s) firme(s))`
              : `${formatBRL(falta)} necessários agora (sem entradas firmes antes do prazo)`,
        },
      ],
      fontes: [FONTES_OFICIAIS.gastos_cvm],
    });
  }

  // -------------------------------------------------------------------------
  // 10. RULE: Parcela chegando ao fim (<= 30 dias, Priority 8)
  // -------------------------------------------------------------------------
  for (const card of estado.cartoes) {
    for (const comp of compsCartao) {
      const fat = calcularFaturaMes(card, comp, {
        hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      });
      if (!fat.dataVencimento) continue;
      const diasAte = diferencaDias(dataCivil, fat.dataVencimento);
      if (diasAte < 0 || diasAte > params.diasParcelaFim) continue;
      for (const item of fat.itens) {
        if (
          item.tipo === 'parcela' &&
          item.numeroParcela &&
          item.totalParcelas &&
          item.numeroParcela === item.totalParcelas
        ) {
          candidatos.push({
            chave: `parcela_chegando_ao_fim:${card.id}-${item.entidadeId}:${comp}`,
            regra: 'parcela_chegando_ao_fim',
            prioridade: 8,
            gravidadePeso: 1,
            severidade: 'positivo',
            entidadeTipo: 'cartao',
            entidadeId: item.entidadeId,
            ocorrencia: comp,
            dataCritica: fat.dataVencimento,
            dataConfirmada: true,
            valorImpactoCentavos: item.valorCentavos,
            cenario: 'prudente',
            titulo: `Última parcela chegando ao fim: ${item.titulo}`,
            mensagem: `A última parcela de ${item.titulo} vence em ${formatarDataBR(fat.dataVencimento)}. No ciclo seguinte, essa obrigação deixa de pesar ${formatBRL(item.valorCentavos)}.`,
            acaoRotulo: 'Ver próximos ciclos',
            acaoDestino: 'plano',
            evidencias: [
              { rotulo: 'Cartão', valor: card.nome },
              { rotulo: 'Parcela final', valor: `${item.numeroParcela}/${item.totalParcelas}` },
              { rotulo: 'Alívio no ciclo seguinte', valor: formatBRL(item.valorCentavos) },
            ],
            fontes: [FONTES_OFICIAIS.caderno_bcb],
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 11. RULES: Renda Extra (Meta, Rende Pouco/Hora, Pagamento Pendente, Dependência Variável)
  // -------------------------------------------------------------------------
  if (
    mesFoco &&
    !mesFoco.incompleto &&
    mesFoco.resultadoMesCentavos < 0 &&
    (estado.planejamento.metasDeCorteAtivas || mesesDeficitarios.length >= 2)
  ) {
    const falta = Math.abs(mesFoco.resultadoMesCentavos);
    candidatos.push({
      chave: `meta_renda_extra:mes:${mesFoco.competencia}`,
      regra: 'meta_renda_extra',
      prioridade: 7,
      gravidadePeso: 2,
      severidade: 'info',
      entidadeTipo: 'global',
      entidadeId: 'mes',
      ocorrencia: mesFoco.competencia,
      dataCritica: null,
      dataConfirmada: false,
      valorImpactoCentavos: falta,
      cenario: 'prudente',
      titulo: 'Testar meta de renda extra',
      mensagem: `Mesmo com o cenário escolhido, faltariam ${formatBRL(falta)} em ${formatarCompetenciaBR(mesFoco.competencia)}. Você pode testar uma meta líquida desse valor.`,
      acaoRotulo: 'Montar teste de renda extra',
      acaoDestino: 'plano',
      evidencias: [
        { rotulo: 'Meta líquida sugerida', valor: formatBRL(falta) },
        { rotulo: 'Competência', valor: formatarCompetenciaBR(mesFoco.competencia) },
      ],
      fontes: [FONTES_OFICIAIS.sebrae_preco],
    });
  }

  for (const serv of estado.rendasExtras) {
    if (serv.estado === 'cancelado') continue;
    const calc = calcularRendaExtra(serv);

    if (
      serv.estado !== 'recebido' &&
      serv.horasTotais > 0 &&
      (calc.liquidoCentavos <= 0 ||
        (calc.ganhoPorHoraCentavos !== null &&
          calc.ganhoPorHoraCentavos < params.pisoHoraRendaExtraCentavos))
    ) {
      candidatos.push({
        chave: `servico_rende_pouco_hora:${serv.id}:${compAtual}`,
        regra: 'servico_rende_pouco_hora',
        prioridade: 7,
        gravidadePeso: 2,
        severidade: 'atencao',
        entidadeTipo: 'servico',
        entidadeId: serv.id,
        ocorrencia: compAtual,
        dataCritica: null,
        dataConfirmada: true,
        valorImpactoCentavos: Math.max(0, params.pisoHoraRendaExtraCentavos - (calc.ganhoPorHoraCentavos ?? 0)),
        cenario: 'simulado',
        titulo: `Retorno baixo por hora: ${serv.descricao}`,
        mensagem: `Neste cenário, ${serv.descricao} rende ${formatBRL(calc.ganhoPorHoraCentavos ?? 0)} por hora contando preparação e custos.`,
        acaoRotulo: 'Rever preço ou escopo',
        acaoDestino: 'plano',
        evidencias: [
          { rotulo: 'Valor bruto', valor: formatBRL(serv.valorCombinadoCentavos) },
          { rotulo: 'Custos + taxas + tributos', valor: formatBRL(serv.custoDirectoCentavos + serv.taxaPlataformaCentavos + serv.provisaoTributosCentavos) },
          { rotulo: 'Líquido estimado', valor: formatBRL(calc.liquidoCentavos) },
          { rotulo: 'Horas totais', valor: `${serv.horasTotais}h` },
        ],
        fontes: [FONTES_OFICIAIS.sebrae_preco],
      });
    }

    if (
      serv.estado === 'combinado' &&
      serv.dataPrevistaPagamento &&
      compararDatas(serv.dataPrevistaPagamento, dataCivil) < 0
    ) {
      candidatos.push({
        chave: `pagamento_servico_pendente:${serv.id}:${serv.dataPrevistaPagamento}`,
        regra: 'pagamento_servico_pendente',
        prioridade: 6,
        gravidadePeso: 3,
        severidade: 'atencao',
        entidadeTipo: 'servico',
        entidadeId: serv.id,
        ocorrencia: serv.dataPrevistaPagamento,
        dataCritica: serv.dataPrevistaPagamento,
        dataConfirmada: true,
        valorImpactoCentavos: serv.valorCombinadoCentavos,
        cenario: 'realizado',
        titulo: `Recebimento pendente: ${serv.descricao}`,
        mensagem: `Ainda falta confirmar ${formatBRL(serv.valorCombinadoCentavos)} de ${serv.descricao}, combinado para ${formatarDataBR(serv.dataPrevistaPagamento)}.`,
        acaoRotulo: 'Conferir recebimento',
        acaoDestino: 'plano',
        evidencias: [
          { rotulo: 'Serviço', valor: serv.descricao },
          { rotulo: 'Data combinada', valor: formatarDataBR(serv.dataPrevistaPagamento) },
          { rotulo: 'Valor combinado', valor: formatBRL(serv.valorCombinadoCentavos) },
        ],
        fontes: [FONTES_OFICIAIS.sebrae_preco],
      });
    }
  }

  // RULE: Mês depende de renda variável (Priority 7)
  if (mesFoco && !mesFoco.incompleto && mesFoco.resultadoMesCentavos >= 0 && mesFoco.ajudaConsideradaCentavos > 0) {
    const projSemAjuda = calcularProjecaoMultiMeses(estado, 6, { incluirAjudaMensal: false });
    const mesSemAjuda = projSemAjuda.meses.find((m) => m.competencia === mesFoco.competencia);
    if (mesSemAjuda && mesSemAjuda.resultadoMesCentavos < 0) {
      const faltaSem = Math.abs(mesSemAjuda.resultadoMesCentavos);
      candidatos.push({
        chave: `mes_depende_renda_variavel:ajuda:${mesFoco.competencia}`,
        regra: 'mes_depende_renda_variavel',
        prioridade: 7,
        gravidadePeso: 3,
        severidade: 'atencao',
        entidadeTipo: 'global',
        entidadeId: 'ajuda',
        ocorrencia: mesFoco.competencia,
        dataCritica: null,
        dataConfirmada: false,
        valorImpactoCentavos: faltaSem,
        cenario: 'prudente',
        titulo: `${formatarCompetenciaBR(mesFoco.competencia, true)} depende de ajuda mensal`,
        mensagem: `Sem a ajuda mensal, a projeção de ${formatarCompetenciaBR(mesFoco.competencia)} ficaria ${formatBRL(faltaSem)} abaixo do necessário.`,
        acaoRotulo: 'Comparar com e sem a entrada',
        acaoDestino: 'plano',
        evidencias: [
          { rotulo: 'Resultado com ajuda', valor: formatBRL(mesFoco.resultadoMesCentavos, { mostrarSinal: true }) },
          { rotulo: 'Ajuda prevista', valor: formatBRL(mesFoco.ajudaConsideradaCentavos) },
          { rotulo: 'Resultado sem ajuda', valor: formatBRL(mesSemAjuda.resultadoMesCentavos, { mostrarSinal: true }) },
        ],
        fontes: [FONTES_OFICIAIS.caderno_bcb],
      });
    }
  }

  // -------------------------------------------------------------------------
  // 12. RULES: Reserva, Liquidez, Metas e Revisão Semanal
  // -------------------------------------------------------------------------
  const saldos = calcularSaldosContas(estado);
  const capReserva = calcularValorQueCabeReservarAgora(estado, dataCivil);
  const metaInicialRes = estado.planejamento.metaInicialReservaCentavos;

  if (
    metaInicialRes > 0 &&
    saldos.saldoReservaSeparadaCentavos < metaInicialRes &&
    capReserva.completo &&
    capReserva.valorCentavos !== null &&
    capReserva.valorCentavos > 0
  ) {
    const sugerido = Math.min(
      capReserva.valorCentavos,
      metaInicialRes - saldos.saldoReservaSeparadaCentavos,
    );
    candidatos.push({
      chave: `espaco_construir_reserva:reserva:${compAtual}`,
      regra: 'espaco_construir_reserva',
      prioridade: 8,
      gravidadePeso: 1,
      severidade: 'positivo',
      entidadeTipo: 'reserva',
      entidadeId: 'reserva',
      ocorrencia: compAtual,
      dataCritica: null,
      dataConfirmada: true,
      valorImpactoCentavos: sugerido,
      cenario: 'prudente',
      titulo: 'Há espaço para avançar na reserva',
      mensagem: `Você tem até ${formatBRL(sugerido)} livres para avançar na sua reserva, considerando os próximos 30 dias.`,
      acaoRotulo: 'Simular aporte na reserva',
      acaoDestino: 'plano',
      evidencias: [
        { rotulo: 'Saldo utilizável hoje', valor: formatBRL(capReserva.saldoUtilizavelHojeCentavos) },
        { rotulo: 'Mínimo projetado em 30 dias', valor: formatBRL(capReserva.menorLivre30DiasCentavos ?? 0) },
        { rotulo: 'Falta para meta inicial', valor: formatBRL(metaInicialRes - saldos.saldoReservaSeparadaCentavos) },
      ],
      fontes: [FONTES_OFICIAIS.reserva_cvm, FONTES_OFICIAIS.tesouro_resgate, FONTES_OFICIAIS.fgc_cobertura],
    });
  }

  // RULE: Meta de reserva atingida (Priority 8, once per milestone!)
  if (metaInicialRes > 0 && saldos.saldoReservaSeparadaCentavos >= metaInicialRes) {
    const gastoEssencialMensal = estado.categorias
      .filter((c) => c.ativa && c.essencial)
      .reduce((acc, c) => acc + c.baseMensalCentavos, 0);
    const mesesCob =
      gastoEssencialMensal > 0
        ? (saldos.saldoReservaSeparadaCentavos / gastoEssencialMensal).toFixed(1).replace('.', ',')
        : null;

    candidatos.push({
      chave: `meta_reserva_atingida:meta-inicial:${metaInicialRes}`,
      regra: 'meta_reserva_atingida',
      prioridade: 8,
      gravidadePeso: 1,
      severidade: 'positivo',
      entidadeTipo: 'reserva',
      entidadeId: 'meta-inicial',
      ocorrencia: String(metaInicialRes),
      dataCritica: null,
      dataConfirmada: true,
      valorImpactoCentavos: saldos.saldoReservaSeparadaCentavos,
      cenario: 'realizado',
      titulo: 'Meta de reserva atingida!',
      mensagem: `Sua reserva chegou à meta de ${formatBRL(metaInicialRes)}.${mesesCob ? ` Ela já cobre cerca de ${mesesCob} mês(es) de despesas essenciais.` : ' Confira quantos meses de despesas essenciais ela cobre.'}`,
      acaoRotulo: 'Ver sua reserva',
      acaoDestino: 'plano',
      evidencias: [
        { rotulo: 'Reserva atual', valor: formatBRL(saldos.saldoReservaSeparadaCentavos) },
        { rotulo: 'Meta cadastrada', valor: formatBRL(metaInicialRes) },
        ...(mesesCob ? [{ rotulo: 'Cobertura estimada', valor: `${mesesCob} meses essenciais` }] : []),
      ],
      fontes: [FONTES_OFICIAIS.reserva_cvm],
    });
  }

  // RULE: Reserva com acesso demorado (Priority 7)
  for (const pos of estado.posicoesReserva ?? []) {
    const bloqueadaCarencia =
      pos.carenciaAte !== null && compararDatas(pos.carenciaAte, dataCivil) > 0;
    if (bloqueadaCarencia || pos.prazoResgateDias > 1) {
      const condicao = bloqueadaCarencia
        ? `carência até ${formatarDataBR(pos.carenciaAte)}`
        : `prazo de resgate de ${pos.prazoResgateDias} dias`;
      candidatos.push({
        chave: `reserva_acesso_demorado:${pos.id}:${compAtual}`,
        regra: 'reserva_acesso_demorado',
        prioridade: 7,
        gravidadePeso: 3,
        severidade: 'atencao',
        entidadeTipo: 'reserva',
        entidadeId: pos.id,
        ocorrencia: compAtual,
        dataCritica: pos.carenciaAte,
        dataConfirmada: true,
        valorImpactoCentavos: pos.valorCentavos,
        cenario: 'realizado',
        titulo: `Reserva com acesso demorado: ${pos.nome}`,
        mensagem: `Confira quanto da sua reserva pode ser usado quando precisar. ${formatBRL(pos.valorCentavos)} depende de ${condicao}.`,
        acaoRotulo: 'Revisar liquidez da reserva',
        acaoDestino: 'plano',
        evidencias: [
          { rotulo: 'Aplicação', valor: pos.nome },
          { rotulo: 'Valor', valor: formatBRL(pos.valorCentavos) },
          { rotulo: 'Condição de resgate', valor: condicao },
        ],
        fontes: [FONTES_OFICIAIS.reserva_cvm, FONTES_OFICIAIS.tesouro_resgate, FONTES_OFICIAIS.fgc_cobertura],
      });
    }
  }

  // Helper: count expected salary credits between today and a target date (combining firm movements + folha schedule)
  const contarEntradasAte = (dataAlvo: DataCivil): number => {
    const datasSet = new Set<DataCivil>(
      entradasFirmesFuturas
        .filter((e) => compararDatas(e.dataVencimento!, dataAlvo) < 0)
        .map((e) => e.dataVencimento!),
    );
    if (
      estado.folha &&
      (estado.folha.diaHabitualCredito !== null || estado.folha.dataPrimeiroCreditoPrevisto !== null)
    ) {
      let cur = compAtual;
      for (let i = 0; i < 62; i++) {
        if (compararCompetencias(cur, estado.folha.primeiroMesFinanciado) >= 0) {
          const dtSal = calcularDataCreditoSalarioCompetencia(estado.folha, cur);
          if (!dtSal) break;
          if (compararDatas(dtSal, dataAlvo) >= 0) break;
          if (compararDatas(dtSal, dataCivil) > 0) {
            datasSet.add(dtSal);
          }
        }
        cur = adicionarMeses(cur, 1);
      }
    }
    return datasSet.size;
  };

  // RULES: Metas financeiras (prazo impossível / investimento incompatível com data da meta)
  for (const meta of estado.metasFinanceiras ?? []) {
    if (!meta.dataAlvo) continue;
    const faltaMeta = Math.max(0, meta.valorAlvoCentavos - meta.valorAtualCentavos);
    if (faltaMeta > 0) {
      const entradasAntes = contarEntradasAte(meta.dataAlvo);
      const calcMeta = calcularAportePorPrazo(
        meta.valorAlvoCentavos,
        meta.valorAtualCentavos,
        entradasAntes,
      );
      const sobraMensal = Math.max(0, mesFoco?.resultadoMesCentavos ?? 0);
      if (
        (calcMeta.aportePorEntradaCentavos !== null && calcMeta.aportePorEntradaCentavos > sobraMensal) ||
        (entradasAntes === 0 && faltaMeta > saldoUtilizavelTotalCentavos)
      ) {
        const msgAporte =
          calcMeta.aportePorEntradaCentavos !== null
            ? ` O prazo atual pede ${formatBRL(calcMeta.aportePorEntradaCentavos)} por entrada.`
            : '';
        candidatos.push({
          chave: `meta_pede_mais_que_cabe:${meta.id}:${meta.dataAlvo}`,
          regra: 'meta_pede_mais_que_cabe',
          prioridade: 7,
          gravidadePeso: 2,
          severidade: 'atencao',
          entidadeTipo: 'meta',
          entidadeId: meta.id,
          ocorrencia: meta.dataAlvo,
          dataCritica: meta.dataAlvo,
          dataConfirmada: true,
          valorImpactoCentavos: faltaMeta,
          cenario: 'prudente',
          titulo: `Meta apertada no prazo: ${meta.nome}`,
          mensagem: `Para chegar a ${meta.nome} até ${formatarDataBR(meta.dataAlvo)}, faltam ${formatBRL(faltaMeta)}.${msgAporte}`,
          acaoRotulo: 'Ajustar meta',
          acaoDestino: 'plano',
          evidencias: [
            { rotulo: 'Meta', valor: formatBRL(meta.valorAlvoCentavos) },
            { rotulo: 'Acumulado', valor: formatBRL(meta.valorAtualCentavos) },
            { rotulo: 'Data-alvo', valor: formatarDataBR(meta.dataAlvo) },
          ],
          fontes: [FONTES_OFICIAIS.investidor_cvm],
        });
      }
    }

    if (meta.posicaoVinculadaId) {
      const pos = (estado.posicoesReserva ?? []).find((p) => p.id === meta.posicaoVinculadaId);
      if (pos) {
        const dataCarenciaAtiva =
          pos.carenciaAte && compararDatas(pos.carenciaAte, dataCivil) > 0 ? pos.carenciaAte : null;
        const dataPrazoResgate =
          pos.prazoResgateDias > 0 ? adicionarDias(dataCivil, pos.prazoResgateDias) : null;
        const dataLiberacao =
          dataCarenciaAtiva && dataPrazoResgate
            ? compararDatas(dataCarenciaAtiva, dataPrazoResgate) >= 0
              ? dataCarenciaAtiva
              : dataPrazoResgate
            : dataCarenciaAtiva ?? dataPrazoResgate;
        if (dataLiberacao && compararDatas(dataLiberacao, meta.dataAlvo) > 0) {
          candidatos.push({
            chave: `investimento_fora_prazo_meta:${meta.id}-${pos.id}:${meta.dataAlvo}`,
            regra: 'investimento_fora_prazo_meta',
            prioridade: 6,
            gravidadePeso: 3,
            severidade: 'atencao',
            entidadeTipo: 'meta',
            entidadeId: meta.id,
            ocorrencia: meta.dataAlvo,
            dataCritica: meta.dataAlvo,
            dataConfirmada: true,
            valorImpactoCentavos: pos.valorCentavos,
            cenario: 'realizado',
            titulo: `Resgate incompatível com ${meta.nome}`,
            mensagem: `Para usar esse dinheiro em ${formatarDataBR(meta.dataAlvo)}, confira o prazo de resgate (${formatarDataBR(dataLiberacao)}) e o valor de uma saída antecipada.`,
            acaoRotulo: 'Comparar liquidez e risco',
            acaoDestino: 'plano',
            evidencias: [
              { rotulo: 'Meta', valor: `${meta.nome} (${formatarDataBR(meta.dataAlvo)})` },
              { rotulo: 'Posição vinculada', valor: `${pos.nome} (libera em ${formatarDataBR(dataLiberacao)})` },
            ],
            fontes: [FONTES_OFICIAIS.investidor_cvm, FONTES_OFICIAIS.tesouro_resgate],
          });
        }
      }
    }
  }

  // RULE: Revisão semanal pendente (Priority 8)
  const semanaAtual = obterSemanaISO(dataCivil);
  const diaSemanaAtual = diaDaSemanaCivil(dataCivil);
  const jaFezRevisaoSemana = estado.revisoesSemanais.some(
    (r) => r.concluida && obterSemanaISO(r.data) === semanaAtual,
  );
  if (!jaFezRevisaoSemana && diaSemanaAtual === estado.preferencias.lembreteSemanalDia) {
    candidatos.push({
      chave: `revisao_semanal:global:${semanaAtual}`,
      regra: 'revisao_semanal',
      prioridade: 8,
      gravidadePeso: 2,
      severidade: 'info',
      entidadeTipo: 'global',
      entidadeId: 'global',
      ocorrencia: semanaAtual,
      dataCritica: dataCivil,
      dataConfirmada: true,
      valorImpactoCentavos: 0,
      cenario: 'realizado',
      titulo: 'Hora da revisão semanal (5–10 min)',
      mensagem: 'Revise seu saldo, as próximas contas e o limite de gastos da semana.',
      acaoRotulo: 'Começar revisão',
      acaoDestino: 'revisao',
      evidencias: [
        { rotulo: 'Semana', valor: semanaAtual },
        { rotulo: 'Saldo operacional', valor: formatBRL(saldos.saldoOperacionalRealCentavos) },
      ],
      fontes: [FONTES_OFICIAIS.caderno_bcb],
    });
  }

  // -------------------------------------------------------------------------
  // 13. Deduplication, Deterministic Sorting & Lifecycle Reconciliation
  // -------------------------------------------------------------------------
  const ordenar = (a: AlertaAvaliado, b: AlertaAvaliado): number => {
    if (a.prioridade !== b.prioridade) return a.prioridade - b.prioridade;
    if (a.dataConfirmada !== b.dataConfirmada) return a.dataConfirmada ? -1 : 1;
    if (a.dataCritica && b.dataCritica) {
      const cmp = compararDatas(a.dataCritica, b.dataCritica);
      if (cmp !== 0) return cmp;
    } else if (a.dataCritica || b.dataCritica) {
      return a.dataCritica ? -1 : 1;
    }
    return b.valorImpactoCentavos - a.valorImpactoCentavos;
  };

  candidatos.sort(ordenar);

  // Deduplicate by key; collapse generic falta_antes_da_entrada only when a specific same-day shortage exists
  const vistosPorChave = new Set<string>();
  const diasComAlertaEspecifico = new Set<string>();
  const deduplicados: AlertaAvaliado[] = [];

  for (const al of candidatos) {
    if (vistosPorChave.has(al.chave)) continue;
    if (
      al.regra === 'falta_antes_da_entrada' &&
      al.grupoFaltaDia &&
      diasComAlertaEspecifico.has(al.grupoFaltaDia)
    ) {
      continue;
    }
    vistosPorChave.add(al.chave);
    if (al.grupoFaltaDia && al.regra !== 'falta_antes_da_entrada') {
      diasComAlertaEspecifico.add(al.grupoFaltaDia);
    }
    deduplicados.push(al);
  }

  // Reconcile against persisted snooze/dismiss states with material-worsening reactivation
  const persistidos = estado.alertasEstado ?? {};
  const ativos: AlertaAvaliado[] = [];
  const adiadosOuDispensados: Array<{ alerta: AlertaAvaliado; estado: EstadoAlertaPersistido }> = [];
  const chavesAtuaisSet = new Set(deduplicados.map((a) => a.chave));

  for (const al of deduplicados) {
    const salvo = persistidos[al.chave];
    if (!salvo || salvo.status === 'ativo' || salvo.status === 'encerrado') {
      ativos.push(al);
      continue;
    }

    const agravouGravidade = al.gravidadePeso > salvo.ultimaGravidade;
    const adiantouData =
      al.dataCritica !== null &&
      salvo.ultimaDataCritica !== null &&
      compararDatas(al.dataCritica, salvo.ultimaDataCritica) < 0;
    const dataVistoCivil = isoParaDataCivilSaoPaulo(salvo.vistoEm);
    const venceuAgora =
      al.dataCritica !== null &&
      compararDatas(al.dataCritica, dataCivil) < 0 &&
      (dataVistoCivil === null || compararDatas(dataVistoCivil, al.dataCritica) <= 0);

    const reativarPorMudancaRelevante = agravouGravidade || adiantouData || venceuAgora;

    if (salvo.status === 'adiado') {
      const prazoExpirou =
        salvo.adiadoAte === null || compararDatas(dataCivil, salvo.adiadoAte) >= 0;
      if (prazoExpirou || reativarPorMudancaRelevante) {
        ativos.push(al);
      } else {
        adiadosOuDispensados.push({ alerta: al, estado: salvo });
      }
    } else if (salvo.status === 'dispensado') {
      if (reativarPorMudancaRelevante) {
        ativos.push(al);
      } else {
        adiadosOuDispensados.push({ alerta: al, estado: salvo });
      }
    }
  }

  // Identify resolved persisted keys for automatic closure
  const chavesResolvidas = Object.values(persistidos)
    .filter((p) => p.status !== 'encerrado' && !chavesAtuaisSet.has(p.chave))
    .map((p) => p.chave);

  return {
    dataCivil,
    evento,
    ativos,
    principal: ativos[0] ?? null,
    revisao: ativos.slice(1),
    adiadosOuDispensados,
    chavesResolvidas,
    saldoUtilizavelTotalCentavos,
    saldosPorContaOperacional: porConta.map((c) => ({
      contaId: c.contaId,
      nome: c.nome,
      saldoRealCentavos: c.saldoRealCentavos,
      saldoUtilizavelCentavos: c.saldoUtilizavelCentavos,
    })),
    valorQueCabeReservarAgoraCentavos: capReserva.valorCentavos,
    janelaParcial,
  };
}

// ============================================================================
// Screen-Scoped Simulation Alert Evaluators (Never Mutate Real Cash!)
// ============================================================================

export function avaliarAlertasSimulacaoCompra(
  simulacao: ResultadoSimulacaoCompra,
  opcoes: { ofertaAVistaCentavos?: Centavos | null; encargosAParteCentavos?: Centavos } = {},
): AlertaAvaliado[] {
  const alertas: AlertaAvaliado[] = [];

  const mesApertado = simulacao.mesesAfetados.find((m) => m.resultadoDepoisCentavos < 0);
  if (mesApertado) {
    const falta = Math.abs(mesApertado.resultadoDepoisCentavos);
    alertas.push({
      chave: `compra_nova_aperta_caixa:sim:${mesApertado.competencia}`,
      regra: 'compra_nova_aperta_caixa',
      prioridade: 4,
      gravidadePeso: 4,
      severidade: 'critico',
      entidadeTipo: 'global',
      entidadeId: 'sim-compra',
      ocorrencia: mesApertado.competencia,
      dataCritica: null,
      dataConfirmada: false,
      valorImpactoCentavos: falta,
      cenario: 'simulado',
      titulo: 'Esta compra aperta o seu caixa',
      mensagem: `Com essa compra, ${formatarCompetenciaBR(mesApertado.competencia)} ficaria com ${formatBRL(falta)} a descoberto.`,
      acaoRotulo: 'Rever compra',
      acaoDestino: 'simular',
      evidencias: [
        { rotulo: 'Resultado antes', valor: formatBRL(mesApertado.resultadoAntesCentavos, { mostrarSinal: true }) },
        { rotulo: 'Parcela / gasto', valor: formatBRL(mesApertado.parcelaCentavos) },
        { rotulo: 'Resultado depois', valor: formatBRL(mesApertado.resultadoDepoisCentavos, { mostrarSinal: true }) },
      ],
      fontes: [FONTES_OFICIAIS.caderno_bcb],
    });
  }

  if (opcoes.ofertaAVistaCentavos != null && opcoes.ofertaAVistaCentavos > 0) {
    const totalParcelado =
      simulacao.parcelasValores.reduce((acc, p) => acc + p, 0) + (opcoes.encargosAParteCentavos ?? 0);
    const diff = totalParcelado - opcoes.ofertaAVistaCentavos;
    alertas.push({
      chave: `avista_ou_parcelado:sim:${opcoes.ofertaAVistaCentavos}:${totalParcelado}`,
      regra: 'avista_ou_parcelado',
      prioridade: 7,
      gravidadePeso: 2,
      severidade: 'info',
      entidadeTipo: 'global',
      entidadeId: 'sim-avista',
      ocorrencia: `${opcoes.ofertaAVistaCentavos}-${totalParcelado}`,
      dataCritica: null,
      dataConfirmada: true,
      valorImpactoCentavos: Math.abs(diff),
      cenario: 'simulado',
      titulo: 'Comparativo: à vista ou parcelado',
      mensagem: `À vista, o total é ${formatBRL(opcoes.ofertaAVistaCentavos)}. Parcelado, o total é ${formatBRL(totalParcelado)}. Veja a diferença (${formatBRL(Math.abs(diff))}) e quando cada valor sai do caixa.`,
      acaoRotulo: 'Comparar formas de pagamento',
      acaoDestino: 'simular',
      evidencias: [
        { rotulo: 'Total à vista', valor: formatBRL(opcoes.ofertaAVistaCentavos) },
        { rotulo: 'Total parcelado (com encargos)', valor: formatBRL(totalParcelado) },
        { rotulo: 'Diferença', valor: formatBRL(diff, { mostrarSinal: true }) },
      ],
      fontes: [FONTES_OFICIAIS.caderno_bcb],
    });
  }

  return alertas;
}

export function avaliarAlertasSimulacaoDivida(
  estado: EstadoApp,
  opcoes: {
    extraMensalSimuladoCentavos?: Centavos;
    propostaEmFoco?: PropostaEmprestimo | null;
  } = {},
): AlertaAvaliado[] {
  const alertas: AlertaAvaliado[] = [];
  const contrato = estado.consignado;
  const saldos = calcularSaldosContas(estado);
  const capReserva = calcularValorQueCabeReservarAgora(estado);

  if (contrato && (contrato.saldoQuitacaoCentavos === null || contrato.prazoRestanteMeses === null)) {
    const faltam = [
      contrato.saldoQuitacaoCentavos === null ? 'saldo oficial de quitação' : null,
      contrato.prazoRestanteMeses === null ? 'parcelas restantes' : null,
    ]
      .filter(Boolean)
      .join(' e ');

    alertas.push({
      chave: `documento_credito_incompleto:${contrato.id}:ddc`,
      regra: 'documento_credito_incompleto',
      prioridade: 6,
      gravidadePeso: 3,
      severidade: 'atencao',
      entidadeTipo: 'divida',
      entidadeId: contrato.id,
      ocorrencia: 'ddc',
      dataCritica: null,
      dataConfirmada: false,
      valorImpactoCentavos: contrato.parcelaCentavos,
      cenario: 'parcial',
      titulo: 'Documento do crédito incompleto (DDC)',
      mensagem: `Para comparar seu contrato, falta ${faltam}. Use o documento do banco (DDC) com saldo e parcelas restantes.`,
      acaoRotulo: 'Cadastrar dados do contrato',
      acaoDestino: 'dividas',
      evidencias: [
        { rotulo: 'Credor', valor: contrato.credor },
        { rotulo: 'Parcela em folha', valor: formatBRL(contrato.parcelaCentavos) },
      ],
      fontes: [FONTES_OFICIAIS.portabilidade_bcb, FONTES_OFICIAIS.credito_bcb],
    });
  }

  if (contrato && opcoes.propostaEmFoco) {
    const comp = compararPropostasConsignado(contrato, [opcoes.propostaEmFoco])[0];
    if (comp) {
      const varMensal =
        comp.economiaMensalCentavos > 0
          ? `cai ${formatBRL(comp.economiaMensalCentavos)}/mês`
          : comp.economiaMensalCentavos < 0
            ? `sobe ${formatBRL(Math.abs(comp.economiaMensalCentavos))}/mês`
            : 'permanece igual';
      const economiaTotalNominal =
        comp.diferencaTotalNominalCentavos !== null ? -comp.diferencaTotalNominalCentavos : null;
      const varNom =
        economiaTotalNominal === null
          ? 'depende do DDC completo'
          : economiaTotalNominal > 0
            ? `cai ${formatBRL(economiaTotalNominal)}`
            : economiaTotalNominal < 0
              ? `sobe ${formatBRL(Math.abs(economiaTotalNominal))}`
              : 'permanece igual';
      const ultimoDDCAlerta =
        contrato.ddcs.length > 0
          ? [...contrato.ddcs].sort((a, b) => b.dataBase.localeCompare(a.dataBase))[0]
          : null;
      const prazoAtual =
        ultimoDDCAlerta?.prazoRestanteMeses ??
        contrato.prazoRestanteMeses ??
        contrato.prazoOriginalMeses ??
        0;

      alertas.push({
        chave: `proposta_muda_custo_prazo:${opcoes.propostaEmFoco.id}:${opcoes.propostaEmFoco.dataBase}`,
        regra: 'proposta_muda_custo_prazo',
        prioridade: 6,
        gravidadePeso: comp.vantajosa ? 2 : 3,
        severidade: comp.vantajosa ? 'positivo' : 'atencao',
        entidadeTipo: 'divida',
        entidadeId: opcoes.propostaEmFoco.id,
        ocorrencia: opcoes.propostaEmFoco.dataBase,
        dataCritica: opcoes.propostaEmFoco.validade,
        dataConfirmada: true,
        valorImpactoCentavos: Math.abs(economiaTotalNominal ?? comp.economiaMensalCentavos),
        cenario: 'simulado',
        titulo: `Proposta ${opcoes.propostaEmFoco.instituicao}`,
        mensagem: `A prestação ${varMensal}. O total restante ${varNom} e o prazo vai de ${prazoAtual} a ${opcoes.propostaEmFoco.prazoMeses} meses.`,
        acaoRotulo: 'Comparar propostas',
        acaoDestino: 'dividas',
        evidencias: [
          { rotulo: 'Economia mensal', valor: formatBRL(comp.economiaMensalCentavos, { mostrarSinal: true }) },
          {
            rotulo: 'Variação total nominal',
            valor:
              comp.diferencaTotalNominalCentavos !== null
                ? formatBRL(comp.diferencaTotalNominalCentavos, { mostrarSinal: true })
                : 'Falta DDC',
          },
          { rotulo: 'Prazo', valor: `${prazoAtual} → ${opcoes.propostaEmFoco.prazoMeses} meses` },
        ],
        fontes: [FONTES_OFICIAIS.portabilidade_bcb, FONTES_OFICIAIS.quitacao_bcb],
      });
    }
  }

  const extra = opcoes.extraMensalSimuladoCentavos ?? 0;
  if (extra > 0) {
    const abaixoPiso =
      saldos.saldoReservaSeparadaCentavos < estado.planejamento.metaInicialReservaCentavos;
    const acimaFolga = capReserva.valorCentavos !== null && extra > capReserva.valorCentavos;
    if (saldos.saldoOperacionalRealCentavos < 0 || abaixoPiso || acimaFolga) {
      const comprometido =
        capReserva.valorCentavos !== null
          ? Math.max(0, extra - capReserva.valorCentavos)
          : extra;
      alertas.push({
        chave: `amortizacao_deixa_conta_descoberta:extra:${extra}`,
        regra: 'amortizacao_deixa_conta_descoberta',
        prioridade: 5,
        gravidadePeso: 4,
        severidade: 'atencao',
        entidadeTipo: 'divida',
        entidadeId: 'extra',
        ocorrencia: String(extra),
        dataCritica: null,
        dataConfirmada: capReserva.completo,
        valorImpactoCentavos: comprometido,
        cenario: 'simulado',
        titulo: 'Amortização extra compromete segurança',
        mensagem: `Esse pagamento extra deixaria ${formatBRL(comprometido)} comprometidos para ${
          saldos.saldoOperacionalRealCentavos < 0
            ? 'o saldo negativo da conta'
            : abaixoPiso
              ? 'o piso inicial de reserva'
              : 'os vencimentos dos próximos 30 dias'
        }.`,
        acaoRotulo: 'Ajustar pagamento extra',
        acaoDestino: 'dividas',
        evidencias: [
          { rotulo: 'Extra simulado', valor: formatBRL(extra) },
          {
            rotulo: 'Folga segura hoje',
            valor:
              capReserva.valorCentavos !== null
                ? formatBRL(capReserva.valorCentavos)
                : 'Inconclusiva (há pendências)',
          },
        ],
        fontes: [FONTES_OFICIAIS.quitacao_bcb, FONTES_OFICIAIS.reserva_cvm],
      });
    }
  }

  return alertas;
}

export function avaliarAlertasSimulacaoAporte(
  estado: EstadoApp,
  valorAporteCentavos: Centavos,
  meta?: MetaFinanceira | null,
  posicao?: PosicaoReserva | null,
): AlertaAvaliado[] {
  const alertas: AlertaAvaliado[] = [];
  const cap = calcularValorQueCabeReservarAgora(estado);

  if (valorAporteCentavos > 0) {
    if (!cap.completo || cap.valorCentavos === null) {
      alertas.push({
        chave: `aporte_compromete_caixa:pendencia:${valorAporteCentavos}`,
        regra: 'aporte_compromete_caixa',
        prioridade: 4,
        gravidadePeso: 4,
        severidade: 'critico',
        entidadeTipo: 'reserva',
        entidadeId: 'aporte',
        ocorrencia: String(valorAporteCentavos),
        dataCritica: null,
        dataConfirmada: false,
        valorImpactoCentavos: valorAporteCentavos,
        cenario: 'parcial',
        titulo: 'Confira o caixa antes de separar esse dinheiro',
        mensagem: `Confira ${cap.motivosBloqueio[0] ?? 'pendências de caixa'} antes de separar esse dinheiro.`,
        acaoRotulo: 'Ver caixa e encargos',
        acaoDestino: 'calendario',
        evidencias: cap.motivosBloqueio.map((m, i) => ({ rotulo: `Motivo ${i + 1}`, valor: m })),
        fontes: [FONTES_OFICIAIS.reserva_cvm],
      });
    } else if (valorAporteCentavos > cap.valorCentavos) {
      const falta = valorAporteCentavos - cap.valorCentavos;
      alertas.push({
        chave: `aporte_compromete_caixa:excesso:${valorAporteCentavos}`,
        regra: 'aporte_compromete_caixa',
        prioridade: 4,
        gravidadePeso: 4,
        severidade: 'critico',
        entidadeTipo: 'reserva',
        entidadeId: 'aporte',
        ocorrencia: String(valorAporteCentavos),
        dataCritica: null,
        dataConfirmada: true,
        valorImpactoCentavos: falta,
        cenario: 'simulado',
        titulo: 'Aporte acima da folga segura de 30 dias',
        mensagem: `Esse aporte de ${formatBRL(valorAporteCentavos)} deixaria ${formatBRL(falta)} de falta no ponto mais apertado dos próximos 30 dias. Hoje cabem até ${formatBRL(cap.valorCentavos)}.`,
        acaoRotulo: 'Ver caixa e encargos',
        acaoDestino: 'calendario',
        evidencias: [
          { rotulo: 'Aporte simulado', valor: formatBRL(valorAporteCentavos) },
          { rotulo: 'Saldo utilizável hoje', valor: formatBRL(cap.saldoUtilizavelHojeCentavos) },
          { rotulo: 'Menor caixa livre em 30 dias', valor: formatBRL(cap.menorLivre30DiasCentavos ?? 0) },
          { rotulo: 'Falta gerada pelo aporte', valor: formatBRL(falta) },
        ],
        fontes: [FONTES_OFICIAIS.reserva_cvm],
      });
    }
  }

  if (meta?.dataAlvo && posicao) {
    const dataCarenciaAtiva =
      posicao.carenciaAte && compararDatas(posicao.carenciaAte, estado.dataReferenciaHoje) > 0
        ? posicao.carenciaAte
        : null;
    const dataPrazoResgate =
      posicao.prazoResgateDias > 0
        ? adicionarDias(estado.dataReferenciaHoje, posicao.prazoResgateDias)
        : null;
    const dataLib =
      dataCarenciaAtiva && dataPrazoResgate
        ? compararDatas(dataCarenciaAtiva, dataPrazoResgate) >= 0
          ? dataCarenciaAtiva
          : dataPrazoResgate
        : dataCarenciaAtiva ?? dataPrazoResgate;
    if (dataLib && compararDatas(dataLib, meta.dataAlvo) > 0) {
      alertas.push({
        chave: `investimento_fora_prazo_meta:${meta.id}:${posicao.id}`,
        regra: 'investimento_fora_prazo_meta',
        prioridade: 5,
        gravidadePeso: 3,
        severidade: 'atencao',
        entidadeTipo: 'meta',
        entidadeId: meta.id,
        ocorrencia: posicao.id,
        dataCritica: meta.dataAlvo,
        dataConfirmada: true,
        valorImpactoCentavos: posicao.valorCentavos,
        cenario: 'simulado',
        titulo: 'Prazo de resgate passa da data da meta',
        mensagem: `Para usar esse dinheiro em ${formatarDataBR(meta.dataAlvo)}, confira o prazo de resgate (${formatarDataBR(dataLib)}) e o valor de uma saída antecipada.`,
        acaoRotulo: 'Comparar liquidez e risco',
        acaoDestino: 'plano',
        evidencias: [
          { rotulo: 'Data da meta', valor: formatarDataBR(meta.dataAlvo) },
          { rotulo: 'Liberação do resgate', valor: formatarDataBR(dataLib) },
        ],
        fontes: [FONTES_OFICIAIS.investidor_cvm, FONTES_OFICIAIS.tesouro_resgate],
      });
    }
  }

  return alertas;
}
