import type { Centavos, Competencia, EstadoApp } from './types';
import {
  calcularProjecaoMultiMeses,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
} from './cashflow';
import { formatBRL } from './money';
import { formatarCompetenciaBR } from './date';

export type SeveridadeAlerta = 'critico' | 'atencao' | 'info' | 'positivo';

export interface AvisoPrincipalHoje {
  prioridade: 1 | 2 | 3 | 4 | 5;
  severidade: SeveridadeAlerta;
  titulo: string;
  motivo: string;
  acaoRotulo: string;
  acaoDestino: 'calendario' | 'cartoes' | 'plano' | 'dividas' | 'revisao' | 'simular';
}

export interface AcaoPrioritaria {
  id: string;
  titulo: string;
  explicacao: string;
  impactoTexto: string;
  severidade: SeveridadeAlerta;
  acaoRotulo: string;
  destino: 'calendario' | 'cartoes' | 'plano' | 'dividas' | 'revisao' | 'configuracoes';
}

export interface OrientacaoAssistente {
  id: string;
  categoria: 'caixa' | 'cartoes' | 'orcamento' | 'dividas' | 'reserva' | 'dados';
  severidade: SeveridadeAlerta;
  oQueEstaAcontecendo: string;
  porQueAcontece: string;
  impactoFinanceiro: string;
  acoesSugeridas: string[];
  acaoDiretaRotulo: string;
  acaoDiretaDestino: 'calendario' | 'cartoes' | 'plano' | 'dividas' | 'revisao' | 'configuracoes';
}

export interface DiagnosticoSaudeFinanceira {
  nivel: 'recuperacao_imediata' | 'atencao' | 'em_estabilizacao' | 'saudavel';
  rotulo: string;
  pontuacao: number; // 0-100, transparent deterministic criteria
  resumoExecutivo: string;
  fatores: Array<{
    criterio: string;
    situacao: 'ok' | 'atencao' | 'critico';
    detalhe: string;
  }>;
  avisoPrincipal: AvisoPrincipalHoje;
  acoesAgora: AcaoPrioritaria[]; // Max 3
  orientacoes: OrientacaoAssistente[];
}

/**
 * Deterministic, verifiable local rule-based diagnostic engine.
 * Explicitly NEVER claims to be AI — all messages derive from inspectable numbers & rules.
 */
export function gerarDiagnosticoFinanceiro(
  estado: EstadoApp,
  competenciaSelecionada?: Competencia,
): DiagnosticoSaudeFinanceira {
  const saldos = calcularSaldosContas(estado);
  const hojeCalc = calcularQuantoCabeGastarHoje(estado);
  const proj = calcularProjecaoMultiMeses(estado, 6);
  const compRef = competenciaSelecionada ?? proj.virada.primeiroMesFinanciado;
  const mesRef = proj.meses.find((m) => m.competencia === compRef) ?? proj.meses[0];

  const fatores: DiagnosticoSaudeFinanceira['fatores'] = [];
  const orientacoes: OrientacaoAssistente[] = [];
  const acoesCandidatas: AcaoPrioritaria[] = [];

  let pontuacao = 100;

  // 1. Operational cash balance check
  if (saldos.saldoOperacionalRealCentavos < 0) {
    pontuacao -= 35;
    fatores.push({
      criterio: 'Saldo real em conta',
      situacao: 'critico',
      detalhe: `Conta principal negativa em ${formatBRL(Math.abs(saldos.saldoOperacionalRealCentavos))} sem limite.`,
    });
    orientacoes.push({
      id: 'ori-saldo-negativo',
      categoria: 'caixa',
      severidade: 'critico',
      oQueEstaAcontecendo: `Sua conta operacional está em ${formatBRL(saldos.saldoOperacionalRealCentavos)} (sem considerar cheque especial).`,
      porQueAcontece:
        'As saídas acumuladas antes dos próximos créditos mantiveram o saldo abaixo de zero, com risco de juros e IOF.',
      impactoFinanceiro:
        'Enquanto o saldo real estiver negativo, a disponibilidade para gastos extras hoje é R$ 0,00.',
      acoesSugeridas: [
        'Conferir no banco os juros e IOF pendentes da conta.',
        'Reservar a entrada do 13º ou próximo crédito para zerar o saldo negativo antes de novos gastos.',
      ],
      acaoDiretaRotulo: 'Conferir calendário da virada',
      acaoDiretaDestino: 'calendario',
    });
  } else {
    fatores.push({
      criterio: 'Saldo real em conta',
      situacao: 'ok',
      detalhe: `Saldo operacional positivo (${formatBRL(saldos.saldoOperacionalRealCentavos)}).`,
    });
  }

  // 2. Monthly projected result & cards weight
  if (mesRef && mesRef.resultadoMesCentavos < 0) {
    pontuacao -= 20;
    const deficitAbs = Math.abs(mesRef.resultadoMesCentavos);
    const faturasOrd = [...mesRef.faturasDetalhe].sort(
      (a, b) => b.totalSelecionadoCentavos - a.totalSelecionadoCentavos,
    );
    const topCards = faturasOrd
      .slice(0, 2)
      .map((f) => `${f.cartaoNome} (${formatBRL(f.totalSelecionadoCentavos)})`)
      .join(' e ');

    fatores.push({
      criterio: `Resultado de ${formatarCompetenciaBR(mesRef.competencia, true)}`,
      situacao: 'atencao',
      detalhe: `Déficit previsto de ${formatBRL(deficitAbs)} no cenário atual.`,
    });

    orientacoes.push({
      id: 'ori-deficit-mes',
      categoria: 'orcamento',
      severidade: 'atencao',
      oQueEstaAcontecendo: `Faltam ${formatBRL(deficitAbs)} para fechar ${formatarCompetenciaBR(mesRef.competencia)} no cenário atual.`,
      porQueAcontece: `As faturas somam ${formatBRL(mesRef.faturasCartoesPrevistasCentavos)}, puxadas principalmente por ${topCards || 'cartões cadastrados'}.`,
      impactoFinanceiro:
        'Sem ajuste ou reserva de transição, o déficit reduz o caixa acumulado dos meses seguintes.',
      acoesSugeridas: [
        'Testar as metas de corte no Plano para medir o alívio no mês.',
        'Evitar novas compras parceladas até as parcelas antigas encerrarem.',
      ],
      acaoDiretaRotulo: 'Ver faturas que mais pesam',
      acaoDiretaDestino: 'cartoes',
    });

    acoesCandidatas.push({
      id: 'acao-deficit-mes',
      titulo: `Fechar a diferença de ${formatarCompetenciaBR(mesRef.competencia, true)}`,
      explicacao: `Faltam ${formatBRL(deficitAbs)} na previsão do mês. Veja as faturas que mais pesam ou teste ajustes no orçamento.`,
      impactoTexto: `Impacto: ${formatBRL(deficitAbs)} no mês`,
      severidade: 'atencao',
      acaoRotulo: 'Revisar faturas',
      destino: 'cartoes',
    });
  } else if (mesRef) {
    fatores.push({
      criterio: `Resultado de ${formatarCompetenciaBR(mesRef.competencia, true)}`,
      situacao: 'ok',
      detalhe: `Sobra prevista de ${formatBRL(mesRef.resultadoMesCentavos)}.`,
    });
  }

  // 3. Pending data / incomplete dates / review queues
  const totalParcelasRevisao = estado.cartoes.reduce(
    (acc, c) =>
      acc +
      c.parcelamentosObservados.filter(
        (p) =>
          p.primeiroMesVencimento === null &&
          (p.proximaParcelaNumero === null || p.proximoMesVencimento === null),
      ).length,
    0,
  );
  const totalCandidatas = estado.cartoes.reduce(
    (acc, c) => acc + c.recorrenciasMensais.filter((r) => r.situacao === 'a_confirmar').length,
    0,
  );

  if (hojeCalc.pendenciasBloqueantes.length > 0 || totalParcelasRevisao > 0) {
    pontuacao -= 15;
    fatores.push({
      criterio: 'Completude de datas e faturas',
      situacao: 'atencao',
      detalhe: `${hojeCalc.pendenciasBloqueantes.length} pendência(s) de data/valor e ${totalParcelasRevisao} parcelamento(s) em revisão.`,
    });

    orientacoes.push({
      id: 'ori-dados-incompletos',
      categoria: 'dados',
      severidade: 'atencao',
      oQueEstaAcontecendo:
        'Existem vencimentos, encargos ou parcelas de cartão ainda sem confirmação.',
      porQueAcontece:
        'Sem o dia de vencimento dos cartões ou o mês das parcelas antigas, o mês pode fechar no azul mas faltar saldo no dia do pagamento.',
      impactoFinanceiro:
        'A disponibilidade segura para extras diários fica inconclusiva até completar os itens pendentes.',
      acoesSugeridas: [
        'Informar o dia de fechamento e vencimento de cada cartão.',
        totalParcelasRevisao > 0
          ? `Conferir os ${totalParcelasRevisao} parcelamento(s) na fila de revisão dos cartões.`
          : 'Confirmar os encargos pendentes da conta.',
      ],
      acaoDiretaRotulo: 'Completar datas no calendário',
      acaoDiretaDestino: 'calendario',
    });

    acoesCandidatas.push({
      id: 'acao-completar-datas',
      titulo: 'Conferir datas e pendências obrigatórias',
      explicacao: hojeCalc.pendenciasBloqueantes[0] ?? 'Complete as datas de vencimento e encargos bancários.',
      impactoTexto: `${hojeCalc.pendenciasBloqueantes.length} item(ns) bloqueando a folga diária`,
      severidade: 'atencao',
      acaoRotulo: 'Informar agora',
      destino: hojeCalc.pendenciasBloqueantes[0]?.toLowerCase().includes('cartão')
        ? 'cartoes'
        : 'calendario',
    });
  } else {
    fatores.push({
      criterio: 'Completude de datas e faturas',
      situacao: 'ok',
      detalhe: 'Vencimentos principais e encargos informados.',
    });
  }

  // 4. Payroll loan / DDC check
  if (estado.consignado) {
    const compPct =
      estado.folha && estado.folha.liquidoAntesConsignadoCentavos > 0
        ? Math.round(
            (estado.consignado.parcelaCentavos / estado.folha.liquidoAntesConsignadoCentavos) *
              1000,
          ) / 10
        : 0;

    if (estado.consignado.saldoQuitacaoCentavos === null) {
      pontuacao -= 10;
      fatores.push({
        criterio: 'Consignado e DDC',
        situacao: 'atencao',
        detalhe: `Parcela absorve ${compPct.toLocaleString('pt-BR')}% do líquido antes do desconto; falta DDC oficial.`,
      });
      orientacoes.push({
        id: 'ori-ddc',
        categoria: 'dividas',
        severidade: 'info',
        oQueEstaAcontecendo: `A prestação do consignado (${formatBRL(estado.consignado.parcelaCentavos)}) representa ${compPct.toLocaleString('pt-BR')}% do seu líquido antes do empréstimo, mas o saldo oficial para quitação (DDC) ainda não foi registrado.`,
        porQueAcontece:
          'Sem o Documento Descritivo do Crédito (DDC), não é possível comparar propostas de portabilidade ou simular amortização exata.',
        impactoFinanceiro:
          'Comparar CET e prazo restante na mesma data-base pode reduzir a prestação mensal e o custo total da dívida.',
        acoesSugeridas: [
          'Solicitar o DDC ao credor (Resolução CMN 5.004).',
          'Registrar saldo de quitação, prazo restante e data-base na aba Dívidas.',
        ],
        acaoDiretaRotulo: 'Abrir painel do consignado',
        acaoDiretaDestino: 'dividas',
      });
      acoesCandidatas.push({
        id: 'acao-ddc',
        titulo: 'Registrar DDC e comparar consignado',
        explicacao: `Prestação de ${formatBRL(estado.consignado.parcelaCentavos)}/mês sem saldo oficial para quitação informado.`,
        impactoTexto: `${compPct.toLocaleString('pt-BR')}% do líquido antes do desconto`,
        severidade: 'info',
        acaoRotulo: 'Ver consignado',
        destino: 'dividas',
      });
    } else {
      fatores.push({
        criterio: 'Consignado e DDC',
        situacao: 'ok',
        detalhe: `DDC registrado (${formatBRL(estado.consignado.saldoQuitacaoCentavos)}).`,
      });
    }
  }

  // 5. Emergency reserve progress
  const metaReserva = estado.planejamento.metaInicialReservaCentavos;
  const reservaAtual = saldos.saldoReservaSeparadaCentavos;
  if (metaReserva > 0 && reservaAtual < metaReserva) {
    pontuacao -= 10;
    const faltaReserva = metaReserva - reservaAtual;
    fatores.push({
      criterio: 'Reserva intermediária',
      situacao: reservaAtual > 0 ? 'atencao' : 'critico',
      detalhe: `${formatBRL(reservaAtual)} de ${formatBRL(metaReserva)} (${Math.round((reservaAtual / metaReserva) * 100)}%).`,
    });
    orientacoes.push({
      id: 'ori-reserva',
      categoria: 'reserva',
      severidade: 'info',
      oQueEstaAcontecendo: `Sua reserva separada está em ${formatBRL(reservaAtual)} frente à meta inicial de ${formatBRL(metaReserva)}.`,
      porQueAcontece:
        'A prioridade inicial é estabilizar o saldo da conta e manter as faturas em dia para depois direcionar sobras à reserva.',
      impactoFinanceiro: `Faltam ${formatBRL(faltaReserva)} para concluir o piso intermediário de proteção.`,
      acoesSugeridas: [
        'Acompanhar os meses em que as parcelas encerram para reservar as sobras.',
        'Evitar amortizações extras voluntárias enquanto o piso de reserva não estiver protegido.',
      ],
      acaoDiretaRotulo: 'Ver metas e provisões',
      acaoDiretaDestino: 'plano',
    });
  } else if (metaReserva > 0) {
    fatores.push({
      criterio: 'Reserva intermediária',
      situacao: 'ok',
      detalhe: `Meta inicial alcançada (${formatBRL(reservaAtual)}).`,
    });
  }

  if (totalCandidatas > 0) {
    acoesCandidatas.push({
      id: 'acao-assinaturas',
      titulo: `Revisar ${totalCandidatas} cobrança(s) em confirmação`,
      explicacao: 'Há lançamentos nos cartões marcados como "a confirmar" (avulso ou assinatura mensal).',
      impactoTexto: 'Evita surpresas nas próximas faturas',
      severidade: 'info',
      acaoRotulo: 'Revisar assinaturas',
      destino: 'cartoes',
    });
  }

  // Always offer Weekly Review as a constructive habit if fewer than 3 priority actions
  if (acoesCandidatas.length < 3) {
    acoesCandidatas.push({
      id: 'acao-revisao-semanal',
      titulo: 'Fazer a revisão semanal de 10 minutos',
      explicacao: 'Conferir saldo real no banco, abrir as faturas e escolher uma ação prática para os próximos 7 dias.',
      impactoTexto: 'Mantém o planejamento fiel à realidade',
      severidade: 'positivo',
      acaoRotulo: 'Iniciar revisão',
      destino: 'revisao',
    });
  }

  // Determine single top priority banner on Hoje (Briefing strict descending order!)
  // 1. Conta essencial a descoberto ou vencida
  // 2. Saldo negativo
  // 3. Fatura a vencer sem cobertura
  // 4. Dado obrigatório a conferir
  // 5. Meta opcional / situação estável
  let avisoPrincipal: AvisoPrincipalHoje;
  if (hojeCalc.menorSaldoProjetadoCentavos < 0 && saldos.saldoOperacionalRealCentavos >= 0) {
    avisoPrincipal = {
      prioridade: 1,
      severidade: 'critico',
      titulo: `Atenção: falta de caixa prevista em ${hojeCalc.primeiraDataCritica ?? 'breve'}`,
      motivo: `O menor saldo projetado chega a ${formatBRL(hojeCalc.menorSaldoProjetadoCentavos)} antes do próximo salário.`,
      acaoRotulo: 'Ver calendário de vencimentos',
      acaoDestino: 'calendario',
    };
  } else if (saldos.saldoOperacionalRealCentavos < 0) {
    avisoPrincipal = {
      prioridade: 2,
      severidade: 'critico',
      titulo: `Saldo real em ${formatBRL(saldos.saldoOperacionalRealCentavos)} — priorize zerar o negativo`,
      motivo:
        'Evite gastos extras hoje e direcione a próxima entrada para cobrir a conta sem usar limite.',
      acaoRotulo: 'Ver plano da virada',
      acaoDestino: 'calendario',
    };
  } else if (mesRef && mesRef.resultadoMesCentavos < 0) {
    avisoPrincipal = {
      prioridade: 3,
      severidade: 'atencao',
      titulo: `Faltam ${formatBRL(Math.abs(mesRef.resultadoMesCentavos))} para fechar ${formatarCompetenciaBR(mesRef.competencia, true)}`,
      motivo: 'Verifique as duas faturas que mais pesam ou teste metas de corte no seu planejamento.',
      acaoRotulo: 'Ver faturas que pesam',
      acaoDestino: 'cartoes',
    };
  } else if (hojeCalc.pendenciasBloqueantes.length > 0) {
    avisoPrincipal = {
      prioridade: 4,
      severidade: 'atencao',
      titulo: hojeCalc.pendenciasBloqueantes[0],
      motivo: `Há ${hojeCalc.pendenciasBloqueantes.length} informação(ões) pendente(s) para liberar a leitura completa do mês.`,
      acaoRotulo: 'Conferir agora',
      acaoDestino: hojeCalc.pendenciasBloqueantes[0].toLowerCase().includes('cartão')
        ? 'cartoes'
        : 'calendario',
    };
  } else {
    avisoPrincipal = {
      prioridade: 5,
      severidade: 'positivo',
      titulo: 'Contas do período cobertas no cenário atual',
      motivo: 'Mantenha o registro rápido das compras e acompanhe o progresso da reserva.',
      acaoRotulo: 'Ver evolução do plano',
      acaoDestino: 'plano',
    };
  }

  pontuacao = Math.max(10, Math.min(100, pontuacao));
  const nivel: DiagnosticoSaudeFinanceira['nivel'] =
    saldos.saldoOperacionalRealCentavos < 0
      ? 'recuperacao_imediata'
      : pontuacao < 60
        ? 'atencao'
        : pontuacao < 85
          ? 'em_estabilizacao'
          : 'saudavel';

  const rotulos: Record<DiagnosticoSaudeFinanceira['nivel'], string> = {
    recuperacao_imediata: 'Foco em recuperação de caixa',
    atencao: 'Situação exige atenção',
    em_estabilizacao: 'Em estabilização',
    saudavel: 'Planejamento equilibrado',
  };

  const resumoExecutivo =
    nivel === 'recuperacao_imediata'
      ? 'Sua prioridade agora é atravessar o ciclo sem aprofundar o saldo negativo e proteger as despesas essenciais.'
      : nivel === 'atencao'
        ? 'Identificamos compromissos que reduzem sua disponibilidade mensal. Ajustes direcionados evitam aperto nos vencimentos.'
        : nivel === 'em_estabilizacao'
          ? 'O caixa está sob controle, com pontos de atenção em datas ou metas de reserva para consolidar a tranquilidade.'
          : 'Receitas, contas essenciais e faturas estão equilibradas dentro do seu planejamento.';

  return {
    nivel,
    rotulo: rotulos[nivel],
    pontuacao,
    resumoExecutivo,
    fatores,
    avisoPrincipal,
    acoesAgora: acoesCandidatas.slice(0, 3),
    orientacoes,
  };
}

// ============================================================================
// Contextual Financial Education Glossary (Section 16)
// ============================================================================

export interface TermoEducativo {
  id: string;
  termo: string;
  resumoCurto: string;
  explicacaoPratica: string;
  comoAplicarAqui: string;
}

export const GLOSSARIO_FINANCEIRO: TermoEducativo[] = [
  {
    id: 'fluxo-de-caixa',
    termo: 'Fluxo de caixa',
    resumoCurto: 'A ordem em que o dinheiro entra e sai da sua conta ao longo do mês.',
    explicacaoPratica:
      'Mesmo quando a renda mensal cobre todas as despesas, você pode ficar sem saldo se uma conta grande vencer antes do salário cair.',
    comoAplicarAqui:
      'Aba Calendário mostra o menor saldo projetado antes do próximo salário para revelar o dia mais apertado.',
  },
  {
    id: 'cet',
    termo: 'Custo Efetivo Total (CET)',
    resumoCurto: 'O custo completo de um empréstimo, somando juros, IOF, tarifas e seguros.',
    explicacaoPratica:
      'Duas ofertas com a mesma taxa de juros podem ter custos diferentes por causa de taxas extras. Sempre compare propostas pelo CET anual e pelo total em reais a pagar.',
    comoAplicarAqui:
      'Na aba Dívidas, o comparador exige CET anual, prazo e custos pagos à parte para destacar a oferta realmente mais barata.',
  },
  {
    id: 'amortizacao',
    termo: 'Amortização extraordinária',
    resumoCurto: 'Pagar um valor extra voluntário para abater diretamente o saldo devedor de um empréstimo.',
    explicacaoPratica:
      'Reduz o principal imediatamente e gera desconto proporcional dos juros futuros. Você pode optar por reduzir o prazo (termina antes) ou a prestação, conforme as regras do credor.',
    comoAplicarAqui:
      'No simulador Price da aba Dívidas, teste valores extras sem alterar sua folha real e só amortize após proteger sua reserva.',
  },
  {
    id: 'juros-compostos',
    termo: 'Juros compostos',
    resumoCurto: 'Juros calculados sobre o valor original somado aos juros dos períodos anteriores.',
    explicacaoPratica:
      'Trabalham contra você no cheque especial e no rotativo do cartão, mas a seu favor quando você mantém uma reserva aplicada com liquidez.',
    comoAplicarAqui:
      'Pagar faturas integralmente sem recorrer ao limite evita que o custo do crédito se acumule mês a mês.',
  },
  {
    id: 'saldo-devedor',
    termo: 'Saldo devedor e DDC',
    resumoCurto: 'Quanto custa quitar hoje um contrato de crédito, informado no Documento Descritivo do Crédito.',
    explicacaoPratica:
      'Não confunda o valor original financiado nem o limite disponível no banco com o saldo real para quitação. Pela Resolução CMN 5.004, o banco deve fornecer o DDC.',
    comoAplicarAqui:
      'Registre o histórico de DDCs na aba Dívidas para desbloquear simulações exatas do seu contrato.',
  },
  {
    id: 'fixas-variaveis',
    termo: 'Despesas fixas, variáveis e provisões',
    resumoCurto: 'Diferença entre contas recorrentes, gastos ajustáveis no dia a dia e contas anuais.',
    explicacaoPratica:
      'Gastos como IPVA, revisões e seguros acontecem poucas vezes no ano, mas desequilibram o mês quando não são divididos pelos salários anteriores.',
    comoAplicarAqui:
      'Use Provisões Anuais no Plano para separar o valor por salário sem confundir provisão com gasto novo.',
  },
  {
    id: 'reserva-emergencia',
    termo: 'Reserva de emergência',
    resumoCurto: 'Dinheiro separado, seguro e com liquidez imediata para atravessar imprevistos sem dívidas.',
    explicacaoPratica:
      'Comece por um piso intermediário atingível e depois avance para múltiplos do seu custo mensal essencial. Transferir para a reserva protege o caixa e não é consumo.',
    comoAplicarAqui:
      'Acompanhe a barra de evolução da reserva no Dashboard e no Plano, separada do saldo operacional.',
  },
  {
    id: 'comprometimento-renda',
    termo: 'Comprometimento de renda',
    resumoCurto: 'Parcela da sua renda mensal que já nasce destinada a dívidas, parcelas e contas fixas.',
    explicacaoPratica:
      'Quanto maior a fatia comprometida com prestações antigas, menor a margem para alimentação e imprevistos. Evitar substituir parcelas que terminam por novas compras acelera a recuperação.',
    comoAplicarAqui:
      'Antes de parcelar, rode "Cabe comprar?" para enxergar o efeito em todos os meses futuros.',
  },
];

export function calcularEtapaRecuperacao(estado: EstadoApp): {
  etapaAtual: 1 | 2 | 3 | 4;
  titulo: string;
  descricao: string;
  progressoEtapas: Array<{ numero: number; titulo: string; concluida: boolean; ativa: boolean }>;
} {
  const saldos = calcularSaldosContas(estado);
  const metaReserva = estado.planejamento.metaInicialReservaCentavos;
  const proj = calcularProjecaoMultiMeses(estado, 3);
  const doisMesesPositivos =
    proj.meses.length >= 2 &&
    proj.meses[0].resultadoMesCentavos >= 0 &&
    proj.meses[1].resultadoMesCentavos >= 0;

  let etapaAtual: 1 | 2 | 3 | 4 = 1;
  if (saldos.saldoOperacionalRealCentavos < 0) {
    etapaAtual = 1;
  } else if (metaReserva > 0 && saldos.saldoReservaSeparadaCentavos < metaReserva) {
    etapaAtual = 2;
  } else if (!doisMesesPositivos) {
    etapaAtual = 3;
  } else {
    etapaAtual = 4;
  }

  const etapas = [
    { numero: 1, titulo: 'Zerar negativo e organizar datas' },
    { numero: 2, titulo: 'Construir piso intermediário de reserva' },
    { numero: 3, titulo: 'Estabilizar sobras e avaliar amortização' },
    { numero: 4, titulo: 'Ampliar reserva de múltiplos meses' },
  ];

  const descricoes: Record<number, string> = {
    1: 'Foco em cobrir o saldo negativo sem usar cheque especial, manter faturas em dia e confirmar vencimentos.',
    2: 'Saldo operacional positivo! Agora direcione sobras primeiro para provisões próximas e para a reserva inicial.',
    3: 'Piso intermediário protegido. Consolide fechamentos positivos antes de testar amortizações extras voluntárias.',
    4: 'Base sólida alcançada. Mantenha a rotina semanal e amplie sua proteção para múltiplos meses de despesas.',
  };

  return {
    etapaAtual,
    titulo: etapas[etapaAtual - 1].titulo,
    descricao: descricoes[etapaAtual],
    progressoEtapas: etapas.map((e) => ({
      ...e,
      concluida: e.numero < etapaAtual,
      ativa: e.numero === etapaAtual,
    })),
  };
}

export function formatarDiferencaCaixa(valor: Centavos): string {
  return formatBRL(valor, { mostrarSinal: true });
}
