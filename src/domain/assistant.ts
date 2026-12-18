import type { Centavos, Competencia, EstadoApp } from './types';
import {
  calcularProjecaoMultiMeses,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
} from './cashflow';
import { formatBRL } from './money';
import { formatarCompetenciaBR, formatarDataBR } from './date';
import { contarPendenciasEntrevista, listarParcelamentosPendentes } from './interview';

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

  // 1. Operational cash balance & per-account overdraft check
  const temContaNegativa = estado.contas.some(
    (c) => c.incluirNoCaixaOperacional && (saldos.porConta[c.id] ?? 0) < 0,
  );
  const temRotativo = estado.cartoes.some((c) => c.faturas.some((f) => f.rotativoAtivo));
  if (saldos.saldoOperacionalRealCentavos < 0 || temContaNegativa) {
    pontuacao -= 35;
    fatores.push({
      criterio: 'Saldo real em conta',
      situacao: 'critico',
      detalhe:
        saldos.saldoOperacionalRealCentavos < 0
          ? `Conta principal negativa em ${formatBRL(Math.abs(saldos.saldoOperacionalRealCentavos))} sem limite.`
          : 'Há ao menos uma conta operacional negativa usando cheque especial.',
    });
    orientacoes.push({
      id: 'ori-saldo-negativo',
      categoria: 'caixa',
      severidade: 'critico',
      oQueEstaAcontecendo:
        saldos.saldoOperacionalRealCentavos < 0
          ? `Sua conta operacional está em ${formatBRL(saldos.saldoOperacionalRealCentavos)} (sem considerar cheque especial).`
          : 'Uma de suas contas operacionais está negativa (sem considerar cheque especial).',
      porQueAcontece:
        'As saídas acumuladas antes dos próximos créditos mantiveram o saldo abaixo de zero, com risco de juros e IOF.',
      impactoFinanceiro:
        'Enquanto houver saldo real negativo, priorize cobrir o limite antes de novos gastos extras.',
      acoesSugeridas: [
        'Conferir no banco os juros e IOF pendentes da conta.',
        'Reservar o próximo crédito para zerar o saldo negativo antes de novos gastos.',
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

  if (temRotativo) {
    pontuacao -= 25;
  } else if (hojeCalc.menorSaldoProjetadoCentavos < 0) {
    pontuacao -= 20;
    fatores.push({
      criterio: 'Caixa até o próximo pagamento',
      situacao: 'critico',
      detalhe: `Menor saldo previsto de ${formatBRL(hojeCalc.menorSaldoProjetadoCentavos)} antes da próxima entrada.`,
    });
  }

  // 2. Monthly projected result & cards weight
  if (mesRef && mesRef.resultadoMesCentavos < 0) {
    pontuacao -= 20;
    const deficitAbs = Math.abs(mesRef.resultadoMesCentavos);
    const faturasComValor = [...mesRef.faturasDetalhe]
      .filter((f) => f.totalSelecionadoCentavos > 0)
      .sort((a, b) => b.totalSelecionadoCentavos - a.totalSelecionadoCentavos);
    const topCards = faturasComValor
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
      porQueAcontece:
        mesRef.faturasCartoesPrevistasCentavos > 0
          ? `As faturas somam ${formatBRL(mesRef.faturasCartoesPrevistasCentavos)}, puxadas principalmente por ${topCards || 'cartões cadastrados'}.`
          : 'As despesas mensais previstas fora dos cartões superam a renda projetada do mês.',
      impactoFinanceiro:
        'Sem ajuste ou reserva de transição, o déficit reduz o caixa acumulado dos meses seguintes.',
      acoesSugeridas: [
        'Testar as metas de corte no Plano para medir o alívio no mês.',
        'Evitar novas compras parceladas até o orçamento voltar ao azul.',
      ],
      acaoDiretaRotulo:
        mesRef.faturasCartoesPrevistasCentavos > 0 ? 'Ver faturas que mais pesam' : 'Ajustar metas no Plano',
      acaoDiretaDestino: mesRef.faturasCartoesPrevistasCentavos > 0 ? 'cartoes' : 'plano',
    });

    acoesCandidatas.push({
      id: 'acao-deficit-mes',
      titulo: `Fechar a diferença de ${formatarCompetenciaBR(mesRef.competencia, true)}`,
      explicacao: `Faltam ${formatBRL(deficitAbs)} na previsão do mês. Revise os gastos que mais pesam ou teste ajustes no orçamento.`,
      impactoTexto: `Impacto: ${formatBRL(deficitAbs)} no mês`,
      severidade: 'atencao',
      acaoRotulo: mesRef.faturasCartoesPrevistasCentavos > 0 ? 'Revisar faturas' : 'Ajustar Plano',
      destino: mesRef.faturasCartoesPrevistasCentavos > 0 ? 'cartoes' : 'plano',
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
    (acc, c) => acc + listarParcelamentosPendentes(c).length,
    0,
  );
  const totalCandidatas = estado.cartoes.reduce(
    (acc, c) =>
      acc +
      c.recorrenciasMensais.filter(
        (r) => r.situacao === 'a_confirmar' && !r.substituidaPorDetalhes && !r.pausadaAPartirDe,
      ).length,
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
      destino: /(cart[ãa]o|fatura|vencimento do)/i.test(hojeCalc.pendenciasBloqueantes[0] ?? '')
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
      titulo: `Atenção: falta de caixa prevista em ${hojeCalc.primeiraDataCritica ? formatarDataBR(hojeCalc.primeiraDataCritica) : 'breve'}`,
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
      acaoDestino: /(cart[ãa]o|fatura|vencimento do)/i.test(hojeCalc.pendenciasBloqueantes[0] ?? '')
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
  {
    id: 'cdi-selic',
    termo: 'Selic e CDI',
    resumoCurto: 'Taxa básica de juros da economia (Selic) e referência das aplicações pós-fixadas (CDI).',
    explicacaoPratica:
      'Uma oferta de "100% do CDI" acompanha a taxa interbancária anualizada — não significa 100% de ganho. Sempre desconte Imposto de Renda, taxas e inflação para saber o ganho líquido real.',
    comoAplicarAqui:
      'Use o comparador CDB vs LCI/LCA na aba Plano para medir quanto realmente sobra líquido no seu prazo.',
  },
  {
    id: 'fgc',
    termo: 'FGC (Fundo Garantidor de Créditos)',
    resumoCurto: 'Proteção ordinária de até R$ 250 mil por CPF e por conglomerado financeiro (teto de R$ 1 milhão a cada 4 anos).',
    explicacaoPratica:
      'Cobre CDB, LCI, LCA e poupança de bancos associados (principal + rendimentos elegíveis), mas não garante acesso instantâneo em caso de intervenção. Fundos e debêntures não têm FGC; Tesouro Direto tem garantia da União.',
    comoAplicarAqui:
      'Some posições do mesmo grupo financeiro mesmo quando compradas em corretoras diferentes.',
  },
  {
    id: 'liquidez-d0-d1',
    termo: 'Liquidez, Cotização e D+0 / D+1',
    resumoCurto: 'Velocidade com que um investimento vira dinheiro disponível em conta sem perda relevante.',
    explicacaoPratica:
      'Cotização é o dia em que o valor da cota é definido; liquidação (D+0 ou D+1) é quando o dinheiro cai na conta. Pedidos após o horário de corte (ex.: 13h no Tesouro Selic) ou em feriados empurram o recebimento.',
    comoAplicarAqui:
      'Estruture sua reserva em duas camadas: uma parte imediata para urgências fora do expediente e outra com liquidez diária testada.',
  },
  {
    id: 'ipca-retorno-real',
    termo: 'IPCA e ganho real',
    resumoCurto: 'Medida oficial da inflação no Brasil e o rendimento que sobra acima dela em poder de compra.',
    explicacaoPratica:
      'Se uma aplicação rende 9,90% líquidos e a inflação é 4,50%, o ganho real é (1,099 ÷ 1,045) − 1 = 5,17%, e não a subtração simples. Metas longas devem sempre ser calculadas em reais de hoje.',
    comoAplicarAqui:
      'O simulador de investimentos e aposentadoria no Plano calcula projeções em poder de compra de hoje.',
  },
  {
    id: 'marcacao-a-mercado',
    termo: 'Marcação a mercado',
    resumoCurto: 'Atualização diária do preço de venda de títulos de renda fixa conforme os juros de mercado sobem ou caem.',
    explicacaoPratica:
      'Se os juros sobem, o preço de títulos prefixados ou IPCA+ longos cai antes do vencimento — quanto mais longo o prazo, maior a oscilação. Para gastos com data marcada, alinhe o vencimento do título à data da meta.',
    comoAplicarAqui:
      'Nunca coloque reserva de emergência ou dinheiro de curto prazo em títulos longos sujeitos a marcação a mercado.',
  },
  {
    id: 'ponto-percentual',
    termo: 'Ponto percentual (p.p.)',
    resumoCurto: 'Diferença direta entre duas taxas percentuais.',
    explicacaoPratica:
      'Passar de 8% para 10% é subir 2 pontos percentuais (ou 25% em termos relativos). Em 25 anos, 1 ponto percentual a mais de taxa ou custo faz dezenas de milhares de reais de diferença.',
    comoAplicarAqui:
      'Compare sempre taxas administrativas, custódia e CET anual antes de trocar de produto ou portar uma dívida.',
  },
  {
    id: 'risco-volatilidade',
    termo: 'Risco de crédito e Volatilidade',
    resumoCurto: 'Chance de o emissor não pagar (crédito) e intensidade das oscilações de preço (volatilidade).',
    explicacaoPratica:
      'Taxa maior quase sempre remunera prazo mais longo, dificuldade de revenda ou emissor mais frágil. Separe tolerância emocional de capacidade financeira: prevalece a restrição mais severa.',
    comoAplicarAqui:
      'Antes de escolher um ativo, teste quanto você aceita perder em reais sem comprometer sua meta.',
  },
  {
    id: 'tir-vpl',
    termo: 'VPL e TIR (Valor Presente)',
    resumoCurto: 'Formas de trazer pagamentos futuros para o dinheiro de hoje e descobrir a taxa real de uma operação.',
    explicacaoPratica:
      'Permitem saber se vale mais pagar à vista com desconto ou parcelar, e se taxas retidas no início de um empréstimo estão escondendo juros bem maiores do que o anunciado.',
    comoAplicarAqui:
      'Na aba "Posso Comprar?", o comparador calcula o valor presente das parcelas e a taxa mensal de equilíbrio.',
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

  const temContaNegativa = estado.contas.some(
    (c) => c.incluirNoCaixaOperacional && (saldos.porConta[c.id] ?? 0) < 0,
  );
  let etapaAtual: 1 | 2 | 3 | 4 = 1;
  if (saldos.saldoOperacionalRealCentavos < 0 || temContaNegativa) {
    etapaAtual = 1;
  } else if (
    (metaReserva > 0 && saldos.saldoReservaSeparadaCentavos < metaReserva) ||
    (metaReserva === 0 && saldos.saldoReservaSeparadaCentavos <= 0)
  ) {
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

// ============================================================================
// Layperson Assistant Dashboard Guide (Zero-Jargon Actionable Guidance)
// ============================================================================

export type DestinoGuiaLeigo =
  | 'entrevista'
  | 'calendario'
  | 'cartoes'
  | 'plano'
  | 'dividas'
  | 'simular'
  | 'revisao';

export interface PassoFazerLeigo {
  id: string;
  titulo: string;
  porQue: string;
  botaoRotulo: string;
  destino: DestinoGuiaLeigo;
  urgente?: boolean;
}

export interface RegraEvitarLeigo {
  id: string;
  titulo: string;
  motivo: string;
}

export interface ResumoMesLeigo {
  competencia: Competencia;
  mesRotulo: string;
  status: 'sobra' | 'falta' | 'incompleto';
  frasePrincipal: string;
  detalhe: string;
  destinoAoTocar: 'cartoes' | 'plano' | 'calendario';
}

export interface GuiaAssistenteLeigo {
  semaforo: 'segurar' | 'atencao' | 'tranquilo';
  selo: string;
  manchete: string;
  explicacao: string;
  fazerAgora: PassoFazerLeigo[];
  evitarAgora: RegraEvitarLeigo[];
  proximosMeses: ResumoMesLeigo[];
  pendenciasEntrevista: number;
}

/**
 * Translates exact financial calculations into plain, everyday Brazilian Portuguese
 * for lay users: clear verdict ("can I spend today?"), 1-3 concrete "do now" actions,
 * 2-3 concrete "avoid now" guardrails, and a chart-free 3-month plain-text forecast.
 * Strictly deterministic — never invents data or alters calculation rules.
 */
export function gerarGuiaAssistenteLeigo(
  estado: EstadoApp,
  competenciaSelecionada?: Competencia,
): GuiaAssistenteLeigo {
  const saldos = calcularSaldosContas(estado);
  const hojeCalc = calcularQuantoCabeGastarHoje(estado);
  const viradaBase = calcularProjecaoMultiMeses(estado, 1).virada;
  const compRef = competenciaSelecionada ?? viradaBase.primeiroMesFinanciado;
  const distRef =
    (Number(compRef.slice(0, 4)) - Number(viradaBase.primeiroMesFinanciado.slice(0, 4))) * 12 +
    (Number(compRef.slice(5, 7)) - Number(viradaBase.primeiroMesFinanciado.slice(5, 7))) +
    3;
  const proj = calcularProjecaoMultiMeses(estado, Math.max(6, Math.min(60, distRef)));
  const mesRef = proj.meses.find((m) => m.competencia === compRef) ?? proj.meses[0];
  const pendenciasEntrevista = contarPendenciasEntrevista(estado);

  // 1. Plain-Portuguese verdict ("Semáforo do dia")
  let semaforo: GuiaAssistenteLeigo['semaforo'];
  let selo: string;
  let manchete: string;
  let explicacao: string;

  if (saldos.saldoOperacionalRealCentavos < 0) {
    semaforo = 'segurar';
    selo = 'Momento de segurar gastos';
    manchete = 'Hoje não dá para fazer gastos extras.';
    explicacao = `Sua conta está negativa em ${formatBRL(Math.abs(saldos.saldoOperacionalRealCentavos))} (sem contar cheque especial). O foco agora é esperar a próxima entrada para sair do vermelho.`;
  } else if (hojeCalc.menorSaldoProjetadoCentavos < 0) {
    semaforo = 'segurar';
    selo = 'Atenção antes de gastar';
    manchete = 'Guarde esse dinheiro: tem conta vencendo antes do salário.';
    explicacao = `Mesmo com ${formatBRL(saldos.saldoOperacionalRealCentavos)} na conta agora, vai faltar ${formatBRL(Math.abs(hojeCalc.menorSaldoProjetadoCentavos))} em ${formatarDataBR(hojeCalc.primeiraDataCritica)} antes do próximo pagamento.`;
  } else if (!hojeCalc.conclusivo) {
    semaforo = 'atencao';
    selo = 'Falta confirmar algumas datas';
    manchete = 'Ainda não dá para garantir quanto pode gastar em extras.';
    explicacao =
      pendenciasEntrevista > 0
        ? `Faltam ${pendenciasEntrevista} resposta(s) rápida(s) sobre datas e faturas para eu calcular sua folga com segurança.`
        : 'Complete as datas das contas e dos cartões para eu liberar o valor exato que pode gastar hoje.';
  } else if ((hojeCalc.disponivelParaExtrasHojeCentavos ?? 0) <= 0) {
    semaforo = 'atencao';
    selo = 'Dinheiro contado até o salário';
    manchete = 'Suas contas estão cobertas, mas não sobrou margem para extras hoje.';
    explicacao = `Todo o dinheiro da conta já tem destino certo até ${formatarDataBR(hojeCalc.dataFimHorizonte)}. Gaste apenas com o essencial já planejado.`;
  } else {
    semaforo = 'tranquilo';
    selo = 'Tudo sob controle';
    manchete = `Você pode gastar até ${formatBRL(hojeCalc.disponivelParaExtrasHojeCentavos ?? 0)} em extras sem se apertar.`;
    explicacao = `Mesmo depois de pagar tudo o que vence até ${formatarDataBR(hojeCalc.dataFimHorizonte)}, esse valor continua livre na conta.`;
  }

  // 2. Plain "O que fazer agora" (max 3 clear, human actions)
  const fazerAgora: PassoFazerLeigo[] = [];

  if (pendenciasEntrevista > 0) {
    fazerAgora.push({
      id: 'guia-entrevista',
      titulo: `Responder ${pendenciasEntrevista} pergunta(s) rápida(s) que faltam`,
      porQue: 'Assim eu sei as datas das suas contas e te aviso antes de qualquer aperto.',
      botaoRotulo: 'Responder agora',
      destino: 'entrevista',
      urgente: true,
    });
  }

  if (saldos.saldoOperacionalRealCentavos < 0) {
    const temJurosIndefinidos = estado.contas.some(
      (c) => c.incluirNoCaixaOperacional && c.encargosPendentesCentavos === null,
    );
    fazerAgora.push({
      id: 'guia-virada',
      titulo: temJurosIndefinidos
        ? 'Conferir no banco se há juros do cheque especial'
        : 'Acompanhar quando cai o próximo dinheiro na conta',
      porQue: temJurosIndefinidos
        ? 'Olhe no app do banco se há juros ou IOF previstos para não ter surpresa quando cair o pagamento.'
        : 'Veja a ordem das entradas e contas para garantir que o saldo volte para o azul.',
      botaoRotulo: temJurosIndefinidos && pendenciasEntrevista > 0 ? 'Informar na entrevista' : 'Ver próximas entradas',
      destino: temJurosIndefinidos && pendenciasEntrevista > 0 ? 'entrevista' : 'calendario',
      urgente: true,
    });
  }

  if (mesRef && mesRef.resultadoMesCentavos < 0 && fazerAgora.length < 3) {
    const falta = Math.abs(mesRef.resultadoMesCentavos);
    const faturaMaior = [...mesRef.faturasDetalhe].sort(
      (a, b) => b.totalSelecionadoCentavos - a.totalSelecionadoCentavos,
    )[0];

    fazerAgora.push({
      id: 'guia-fechar-mes',
      titulo: `Reduzir ${formatBRL(falta)} para ${formatarCompetenciaBR(mesRef.competencia, true)} não fechar no vermelho`,
      porQue: faturaMaior
        ? `Os cartões somam ${formatBRL(mesRef.faturasCartoesPrevistasCentavos)} — o que mais pesa é ${faturaMaior.cartaoNome} (${formatBRL(faturaMaior.totalSelecionadoCentavos)}).`
        : `Suas contas previstas para o mês passam da renda em ${formatBRL(falta)}.`,
      botaoRotulo: 'Ver o que pesa nos cartões',
      destino: 'cartoes',
    });
  }

  if (
    estado.consignado &&
    estado.consignado.saldoQuitacaoCentavos === null &&
    fazerAgora.length < 3
  ) {
    fazerAgora.push({
      id: 'guia-ddc',
      titulo: `Pedir no banco o extrato para quitar o empréstimo (${estado.consignado.credor})`,
      porQue: `É gratuito (chamado DDC) e permite descobrir se dá para pagar menos do que ${formatBRL(estado.consignado.parcelaCentavos)}/mês.`,
      botaoRotulo: 'Ver como pedir',
      destino: 'dividas',
    });
  }

  if (fazerAgora.length < 3) {
    fazerAgora.push({
      id: 'guia-checagem',
      titulo: 'Fazer a checagem rápida da semana (5 minutos)',
      porQue: 'Olhar se o saldo do banco bate com o aplicativo evita esquecer gastos pequenos.',
      botaoRotulo: 'Fazer checagem',
      destino: 'revisao',
    });
  }

  // 3. Plain "O que evitar agora" (2-3 concrete, non-judgmental guardrails)
  const evitarAgora: RegraEvitarLeigo[] = [];

  if (saldos.saldoOperacionalRealCentavos < 0 || hojeCalc.menorSaldoProjetadoCentavos < 0) {
    evitarAgora.push({
      id: 'evitar-extras',
      titulo: 'Não fazer compras fora do essencial hoje',
      motivo:
        saldos.saldoOperacionalRealCentavos < 0
          ? 'Com a conta negativa, cada gasto extra vira mais juros no cheque especial.'
          : 'Há contas grandes vencendo antes do próximo salário que precisam desse saldo.',
    });
  }

  if (
    mesRef &&
    (mesRef.resultadoMesCentavos < 0 ||
      mesRef.faturasCartoesPrevistasCentavos > 0)
  ) {
    const pesoCartoes =
      mesRef.receitasPrevistasCentavos > 0
        ? Math.round(
            (mesRef.faturasCartoesPrevistasCentavos / mesRef.receitasPrevistasCentavos) * 100,
          )
        : 0;

    if (mesRef.resultadoMesCentavos < 0 || pesoCartoes >= 25) {
      evitarAgora.push({
        id: 'evitar-parcelar',
        titulo: 'Não parcelar compras novas no cartão agora',
        motivo: `Suas faturas já somam ${formatBRL(mesRef.faturasCartoesPrevistasCentavos)} em ${formatarCompetenciaBR(mesRef.competencia, true)}. Deixar as parcelas antigas terminarem alivia os próximos meses.`,
      });
    }
  }

  const metaReserva = estado.planejamento.metaInicialReservaCentavos;
  if (estado.consignado && metaReserva > 0 && saldos.saldoReservaSeparadaCentavos < metaReserva) {
    evitarAgora.push({
      id: 'evitar-adiantar-divida',
      titulo: 'Não adiantar parcelas do empréstimo antes de ter reserva',
      motivo: `Primeiro junte sua reserva inicial de ${formatBRL(metaReserva)} para emergências; só depois use sobras para abater o empréstimo.`,
    });
  }

  if (
    evitarAgora.length < 2 &&
    estado.ajudaMensal?.ativa &&
    estado.ajudaMensal.valorCentavos > 0
  ) {
    evitarAgora.push({
      id: 'evitar-contar-antes',
      titulo: 'Não gastar contando com dinheiro que ainda não caiu',
      motivo: `Aguarde valores como a ajuda de ${formatBRL(estado.ajudaMensal.valorCentavos)} ou renda extra aparecerem na conta antes de assumir gastos novos.`,
    });
  }

  if (evitarAgora.length < 2) {
    evitarAgora.push({
      id: 'evitar-misturar-reserva',
      titulo: 'Não misturar a reserva de emergência com a conta do dia a dia',
      motivo: 'Manter a reserva separada evita gastar por engano o dinheiro que protege você de imprevistos.',
    });
  }

  // 4. Plain-Portuguese 3-month lookahead (NO charts required!)
  const idxInicio = Math.max(
    0,
    proj.meses.findIndex((m) => m.competencia === compRef),
  );
  const proximosMeses: ResumoMesLeigo[] = proj.meses
    .slice(idxInicio, idxInicio + 3)
    .map((m) => {
      const totalSaidas =
        m.despesasForaCartoesPrevistasCentavos +
        m.faturasCartoesPrevistasCentavos +
        m.provisoesMesCentavos +
        m.extraAmortizacaoCentavos;

      if (m.incompleto) {
        return {
          competencia: m.competencia,
          mesRotulo: formatarCompetenciaBR(m.competencia, true),
          status: 'incompleto',
          frasePrincipal: m.motivosIncompletos[0] ?? 'Faltam informações deste mês',
          detalhe: `Já previstos: entra ${formatBRL(m.receitasPrevistasCentavos)} • sai pelo menos ${formatBRL(totalSaidas)} • saldo est.: ${formatBRL(m.caixaAcumuladoCentavos)}`,
          destinoAoTocar: 'cartoes',
        };
      }

      if (m.resultadoMesCentavos < 0) {
        return {
          competencia: m.competencia,
          mesRotulo: formatarCompetenciaBR(m.competencia, true),
          status: 'falta',
          frasePrincipal: `Faltam ${formatBRL(Math.abs(m.resultadoMesCentavos))}`,
          detalhe: `Entra ${formatBRL(m.receitasPrevistasCentavos)} • Sai ${formatBRL(totalSaidas)} • saldo final: ${formatBRL(m.caixaAcumuladoCentavos)}`,
          destinoAoTocar: 'plano',
        };
      }

      return {
        competencia: m.competencia,
        mesRotulo: formatarCompetenciaBR(m.competencia, true),
        status: 'sobra',
        frasePrincipal:
          m.resultadoMesCentavos === 0
            ? 'Empata certinho (R$ 0,00)'
            : `Sobra ${formatBRL(m.resultadoMesCentavos)}`,
        detalhe: `Entra ${formatBRL(m.receitasPrevistasCentavos)} • Sai ${formatBRL(totalSaidas)} • saldo final: ${formatBRL(m.caixaAcumuladoCentavos)}`,
        destinoAoTocar: 'plano',
      };
    });

  return {
    semaforo,
    selo,
    manchete,
    explicacao,
    fazerAgora: fazerAgora.slice(0, 3),
    evitarAgora: evitarAgora.slice(0, 3),
    proximosMeses,
    pendenciasEntrevista,
  };
}
