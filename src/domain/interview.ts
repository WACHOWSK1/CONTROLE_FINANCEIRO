import type {
  CartaoCredito,
  Centavos,
  Competencia,
  EstadoApp,
  EstadoCobertura,
  ParcelamentoObservado,
  PerfilFinanceiroUsuario,
  RecorrenciaCartao,
  SituacaoRecorrencia,
} from './types';
import { gerarCronogramaParcelamentoObservado, obterCoberturaRecorrencia } from './cards';
import {
  atualizarPerfilFinanceiro,
  definirCoberturaRecorrenciaMes,
  registrarDDC,
} from './actions';
import { adicionarMeses } from './date';

export type TipoPassoEntrevista =
  | 'boas_vindas'
  | 'encargos_conta'
  | 'ajuda_dezembro'
  | 'datas_renda'
  | 'datas_cartao'
  | 'recorrencias_confirmar'
  | 'cobertura_fatura'
  | 'parcelas_revisao'
  | 'consignado'
  | 'estilo_painel'
  | 'perfil_realidade'
  | 'resumo_final';

export interface PassoEntrevista {
  id: string;
  tipo: TipoPassoEntrevista;
  tituloCurto: string;
  /** True when this step represents an unanswered question from the imported JSON */
  ehPendencia: boolean;
  contaId?: string;
  cartaoId?: string;
  mesReferenciaFatura?: Competencia;
}

/**
 * Finds the first open invoice with a reference total for a card, used to clarify
 * whether monthly subscriptions are already inside that open statement.
 */
export function obterPrimeiraFaturaAbertaComReferencia(cartao: CartaoCredito): {
  mesVencimento: Competencia;
  totalReferenciaCentavos: Centavos;
} | null {
  const candidatas = cartao.faturas
    .filter((f) => f.status === 'aberta' && f.totalReferenciaCentavos !== null)
    .sort((a, b) => a.mesVencimento.localeCompare(b.mesVencimento));

  const primeira = candidatas[0];
  if (!primeira || primeira.totalReferenciaCentavos === null) return null;
  return {
    mesVencimento: primeira.mesVencimento,
    totalReferenciaCentavos: primeira.totalReferenciaCentavos,
  };
}

/**
 * Lists active recurrences on a card that still have 'a_conferir' coverage on its first open invoice.
 */
export function listarRecorrenciasAConferirNaFatura(
  cartao: CartaoCredito,
  mesVencimento: Competencia,
): RecorrenciaCartao[] {
  return cartao.recorrenciasMensais.filter((r) => {
    if (r.substituidaPorDetalhes || r.situacao === 'inativa' || r.situacao === 'a_confirmar') {
      return false;
    }
    if (r.pausadaAPartirDe && mesVencimento >= r.pausadaAPartirDe) return false;
    const cob = obterCoberturaRecorrencia(cartao, mesVencimento, r.id, true);
    return cob === 'a_conferir';
  });
}

export interface ParcelaObservadaAConferir {
  parcelamentoId: string;
  estabelecimento: string;
  numeroParcela: number;
  quantidadeOriginal: number;
  mesVencimento: Competencia;
  valorCentavos: Centavos;
}

/**
 * Lists anchored observed installments on a card whose conference status is explicitly
 * 'a_conferir' on the given open invoice month.
 */
export function listarParcelasObservadasAConferirNaFatura(
  cartao: CartaoCredito,
  mesVencimento: Competencia,
): ParcelaObservadaAConferir[] {
  const resultado: ParcelaObservadaAConferir[] = [];
  for (const p of cartao.parcelamentosObservados) {
    if (p.canceladoAPartirDe && mesVencimento >= p.canceladoAPartirDe) continue;
    const cron = gerarCronogramaParcelamentoObservado(cartao.id, p, cartao.origemReferencia);
    if (cron.emRevisao) continue;
    const parcMes = cron.parcelas.find((x) => x.mesVencimento === mesVencimento);
    if (!parcMes) continue;
    const confAConferir = p.conferencias.some(
      (cf) =>
        cf.mesVencimento === mesVencimento &&
        cf.numeroParcela === parcMes.numeroParcela &&
        cf.estado === 'a_conferir',
    );
    if (confAConferir) {
      resultado.push({
        parcelamentoId: p.id,
        estabelecimento: p.estabelecimento,
        numeroParcela: parcMes.numeroParcela,
        quantidadeOriginal: parcMes.quantidadeOriginal,
        mesVencimento,
        valorCentavos: parcMes.valorCentavos,
      });
    }
  }
  return resultado;
}

/**
 * Lists observed installments on a card that still lack an anchor date/installment index.
 */
export function listarParcelamentosPendentes(cartao: CartaoCredito): ParcelamentoObservado[] {
  return cartao.parcelamentosObservados.filter((p) => {
    if (p.canceladoAPartirDe) return false;
    const cron = gerarCronogramaParcelamentoObservado(cartao.id, p, cartao.origemReferencia);
    return cron.emRevisao;
  });
}

/**
 * Builds the dynamic, personalized sequence of interview questions based ONLY on what
 * is missing or ambiguous in the imported JSON, plus the dashboard personalization step.
 * Pure function — never mutates state.
 */
export function gerarPassosEntrevista(estado: EstadoApp): PassoEntrevista[] {
  const passos: PassoEntrevista[] = [
    {
      id: 'boas_vindas',
      tipo: 'boas_vindas',
      tituloCurto: 'Boas-vindas',
      ehPendencia: false,
    },
  ];

  // 1. Pending bank charges (overdraft interest / IOF) — per operational account with null charges
  const contasComEncargosPendentes = estado.contas.filter(
    (c) => c.incluirNoCaixaOperacional && c.encargosPendentesCentavos === null,
  );
  for (const conta of contasComEncargosPendentes) {
    passos.push({
      id:
        contasComEncargosPendentes.length === 1
          ? 'encargos_conta'
          : `encargos_conta:${conta.id}`,
      tipo: 'encargos_conta',
      tituloCurto:
        contasComEncargosPendentes.length === 1
          ? 'Juros da conta'
          : `Juros — ${conta.nome}`,
      ehPendencia: true,
      contaId: conta.id,
    });
  }

  // 2. December help already in balance vs incoming
  if (
    estado.dezembro &&
    estado.dezembro.contribuicaoDezembroRecebida === null &&
    estado.dezembro.contribuicaoDezembroValorCentavos > 0
  ) {
    passos.push({
      id: 'ajuda_dezembro',
      tipo: 'ajuda_dezembro',
      tituloCurto: 'Ajuda de dezembro',
      ehPendencia: true,
    });
  }

  // 3. Habitual credit day for salary / monthly help
  const faltaDiaSalario = estado.folha !== null && estado.folha.diaHabitualCredito === null;
  const faltaDiaAjuda =
    estado.ajudaMensal !== null &&
    estado.ajudaMensal.ativa &&
    estado.ajudaMensal.valorCentavos > 0 &&
    estado.ajudaMensal.diaCredito === null;

  if (faltaDiaSalario || faltaDiaAjuda) {
    passos.push({
      id: 'datas_renda',
      tipo: 'datas_renda',
      tituloCurto: 'Dia do pagamento',
      ehPendencia: true,
    });
  }

  // 4. Credit cards: due date (optional closing day inside), uncertain recurrences, open-invoice coverage, unanchored installments
  for (const cartao of estado.cartoes) {
    if (cartao.diaVencimento === null) {
      passos.push({
        id: `datas_cartao:${cartao.id}`,
        tipo: 'datas_cartao',
        tituloCurto: `Vencimento — ${cartao.nome}`,
        ehPendencia: true,
        cartaoId: cartao.id,
      });
    }

    const candidatas = cartao.recorrenciasMensais.filter(
      (r) => !r.substituidaPorDetalhes && r.situacao === 'a_confirmar',
    );
    if (candidatas.length > 0) {
      passos.push({
        id: `recorrencias_confirmar:${cartao.id}`,
        tipo: 'recorrencias_confirmar',
        tituloCurto: `Assinaturas — ${cartao.nome}`,
        ehPendencia: true,
        cartaoId: cartao.id,
      });
    }

    const fatAberta = obterPrimeiraFaturaAbertaComReferencia(cartao);
    if (fatAberta) {
      const aConferir = listarRecorrenciasAConferirNaFatura(cartao, fatAberta.mesVencimento);
      const parcelasAConferir = listarParcelasObservadasAConferirNaFatura(
        cartao,
        fatAberta.mesVencimento,
      );
      if (aConferir.length > 0 || parcelasAConferir.length > 0) {
        passos.push({
          id: `cobertura_fatura:${cartao.id}`,
          tipo: 'cobertura_fatura',
          tituloCurto: `Fatura — ${cartao.nome}`,
          ehPendencia: true,
          cartaoId: cartao.id,
          mesReferenciaFatura: fatAberta.mesVencimento,
        });
      }
    }

    const parcsPendentes = listarParcelamentosPendentes(cartao);
    if (parcsPendentes.length > 0) {
      passos.push({
        id: `parcelas_revisao:${cartao.id}`,
        tipo: 'parcelas_revisao',
        tituloCurto: `Parcelas — ${cartao.nome}`,
        ehPendencia: true,
        cartaoId: cartao.id,
      });
    }
  }

  // 5. Payroll loan (Consignado) reconciliation / DDC
  if (
    estado.consignado &&
    (!estado.consignado.pendenciaConciliacaoResolvida ||
      estado.consignado.saldoQuitacaoCentavos === null)
  ) {
    passos.push({
      id: 'consignado',
      tipo: 'consignado',
      tituloCurto: 'Empréstimo',
      ehPendencia: true,
    });
  }

  // 6. Always ask how the user wants their dashboard generated (Simple vs Complete + Cut Targets)
  passos.push({
    id: 'estilo_painel',
    tipo: 'estilo_painel',
    tituloCurto: 'Seu painel',
    ehPendencia: false,
  });

  // 7. Capture reality, habits, protection & safety floor (PDF Guide) for tailored diagnosis
  if (!estado.perfilFinanceiro?.preenchidoEm) {
    passos.push({
      id: 'perfil_realidade',
      tipo: 'perfil_realidade',
      tituloCurto: 'Sua realidade',
      ehPendencia: false,
    });
  }

  // 8. Always close with a personalized diagnosis & roadmap before revealing the dashboard
  passos.push({
    id: 'resumo_final',
    tipo: 'resumo_final',
    tituloCurto: 'Seu diagnóstico',
    ehPendencia: false,
  });

  return passos;
}

/**
 * Counts how many unanswered interview questions remain in the current state.
 */
export function contarPendenciasEntrevista(estado: EstadoApp): number {
  return gerarPassosEntrevista(estado).filter((p) => p.ehPendencia).length;
}

// ============================================================================
// Pure State Mutators for Interview Answers (Reversible & Idempotent!)
// ============================================================================

export function aplicarRespostaEncargosConta(
  estado: EstadoApp,
  encargosCentavos: Centavos | null,
  contaId?: string,
): EstadoApp {
  return {
    ...estado,
    contas: estado.contas.map((c) => {
      if (!c.incluirNoCaixaOperacional) return c;
      if (contaId && c.id !== contaId) return c;
      return { ...c, encargosPendentesCentavos: encargosCentavos };
    }),
  };
}

/**
 * Applies user's answer about whether December help was already inside initial balance.
 * Reversible: switching back to `true` or `null` cleanly removes an unconfirmed predicted `ajuda:YYYY-12` entry.
 */
export function aplicarRespostaAjudaDezembro(
  estado: EstadoApp,
  jaEstavaNoSaldo: boolean | null,
): EstadoApp {
  if (!estado.dezembro) return estado;
  const chave = `ajuda:${estado.dezembro.ano}-12`;
  const jaTemMov = estado.movimentos.some((m) => m.chaveOcorrencia === chave);
  let novosMovs = [...estado.movimentos];

  if (jaEstavaNoSaldo === false) {
    if (!jaTemMov && estado.dezembro.contribuicaoDezembroValorCentavos > 0) {
      novosMovs.unshift({
        id: `mov-ajuda-${estado.dezembro.ano}-12`,
        chaveOcorrencia: chave,
        tipo: 'entrada',
        descricao: `Ajuda mensal (${estado.dezembro.ano}-12)`,
        contaId: estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ?? estado.contas[0]?.id ?? 'principal',
        categoriaId: null,
        meioPagamento: 'pix',
        estado: 'previsto',
        origem: 'informado',
        valorPrevistoCentavos: estado.dezembro.contribuicaoDezembroValorCentavos,
        valorRealizadoCentavos: null,
        desvioCentavos: 0,
        dataOcorrencia: null,
        dataVencimento: null,
        dataPagamento: null,
        mesFinanciado: `${estado.dezembro.ano}-12`,
        criadoEm: new Date().toISOString(),
      });
    }
  } else {
    // If user went back and changed to "already in balance" or "not sure", remove unconfirmed predicted movement
    novosMovs = novosMovs.filter(
      (m) => !(m.chaveOcorrencia === chave && m.estado === 'previsto'),
    );
  }

  return {
    ...estado,
    dezembro: {
      ...estado.dezembro,
      contribuicaoDezembroRecebida: jaEstavaNoSaldo,
    },
    movimentos: novosMovs,
  };
}

export function aplicarRespostaDatasRenda(
  estado: EstadoApp,
  diaHabitualSalario: number | null | undefined,
  diaCreditoAjuda: number | null | undefined,
): EstadoApp {
  return {
    ...estado,
    folha:
      estado.folha && diaHabitualSalario !== undefined
        ? { ...estado.folha, diaHabitualCredito: diaHabitualSalario }
        : estado.folha,
    ajudaMensal:
      estado.ajudaMensal && diaCreditoAjuda !== undefined
        ? { ...estado.ajudaMensal, diaCredito: diaCreditoAjuda }
        : estado.ajudaMensal,
  };
}

export function aplicarRespostaDatasCartao(
  estado: EstadoApp,
  cartaoId: string,
  diaVencimento: number | null,
  diaFechamento: number | null,
): EstadoApp {
  return {
    ...estado,
    cartoes: estado.cartoes.map((c) =>
      c.id === cartaoId
        ? {
            ...c,
            diaVencimento,
            diaFechamento,
            editadoManual: true,
          }
        : c,
    ),
  };
}

export function aplicarRespostaRecorrenciaSituacao(
  estado: EstadoApp,
  cartaoId: string,
  decisoes: Record<string, SituacaoRecorrencia>,
): EstadoApp {
  return {
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      return {
        ...c,
        recorrenciasMensais: c.recorrenciasMensais.map((r) => {
          const novaSit = decisoes[r.id];
          if (!novaSit) return r;
          return {
            ...r,
            situacao: novaSit,
            editadoManual: true,
          };
        }),
      };
    }),
  };
}

export function aplicarRespostaCoberturaFaturaEmLote(
  estado: EstadoApp,
  cartaoId: string,
  mesVencimento: Competencia,
  recorrenciaIds: string[],
  cobertura: EstadoCobertura,
  parcelasAlvo: Array<{ parcelamentoId: string; numeroParcela: number }> = [],
): EstadoApp {
  let prox = estado;
  for (const id of recorrenciaIds) {
    prox = definirCoberturaRecorrenciaMes(prox, cartaoId, mesVencimento, id, cobertura);
  }
  if (parcelasAlvo.length > 0) {
    prox = {
      ...prox,
      cartoes: prox.cartoes.map((c) => {
        if (c.id !== cartaoId) return c;
        return {
          ...c,
          parcelamentosObservados: c.parcelamentosObservados.map((p) => {
            const alvos = parcelasAlvo.filter((a) => a.parcelamentoId === p.id);
            if (alvos.length === 0) return p;
            let conferencias = [...p.conferencias];
            for (const alvo of alvos) {
              const existe = conferencias.some(
                (cf) =>
                  cf.mesVencimento === mesVencimento &&
                  cf.numeroParcela === alvo.numeroParcela,
              );
              if (existe) {
                conferencias = conferencias.map((cf) =>
                  cf.mesVencimento === mesVencimento &&
                  cf.numeroParcela === alvo.numeroParcela
                    ? { ...cf, estado: cobertura }
                    : cf,
                );
              } else {
                conferencias.push({
                  numeroParcela: alvo.numeroParcela,
                  mesVencimento,
                  estado: cobertura,
                  dataLancamento: null,
                });
              }
            }
            return { ...p, conferencias, editadoManual: true };
          }),
        };
      }),
    };
  }
  return prox;
}

export interface DecisaoParcelamentoEntrevista {
  acao: 'depois' | 'encerrado' | 'informar';
  proximaParcelaNumero?: number;
  quantidadeOriginal?: number;
  proximoMesVencimento?: Competencia;
  original?: {
    proximaParcelaNumero: number | null;
    quantidadeOriginal: number | null;
    proximoMesVencimento: Competencia | null;
  };
}

export function aplicarRespostaParcelamentos(
  estado: EstadoApp,
  cartaoId: string,
  decisoes: Record<string, DecisaoParcelamentoEntrevista>,
  mesReferenciaPadrao: Competencia,
): EstadoApp {
  return {
    ...estado,
    cartoes: estado.cartoes.map((c) => {
      if (c.id !== cartaoId) return c;
      return {
        ...c,
        parcelamentosObservados: c.parcelamentosObservados.map((p) => {
          const dec = decisoes[p.id];
          if (!dec) return p;
          if (dec.acao === 'depois') {
            return {
              ...p,
              canceladoAPartirDe: null,
              ...(dec.original
                ? {
                    proximaParcelaNumero: dec.original.proximaParcelaNumero,
                    quantidadeOriginal: dec.original.quantidadeOriginal,
                    proximoMesVencimento: dec.original.proximoMesVencimento,
                  }
                : {}),
            };
          }
          if (dec.acao === 'encerrado') {
            return { ...p, canceladoAPartirDe: mesReferenciaPadrao, editadoManual: true };
          }
          const proxNum = dec.proximaParcelaNumero ?? p.proximaParcelaNumero;
          const qtdRaw = dec.quantidadeOriginal ?? p.quantidadeOriginal;
          const qtdSegura =
            proxNum !== null && qtdRaw !== null ? Math.max(qtdRaw, proxNum) : qtdRaw;
          return {
            ...p,
            canceladoAPartirDe: null,
            proximaParcelaNumero: proxNum,
            quantidadeOriginal: qtdSegura,
            proximoMesVencimento: dec.proximoMesVencimento ?? p.proximoMesVencimento,
            editadoManual: true,
          };
        }),
      };
    }),
  };
}

export function aplicarRespostaConsignado(
  estado: EstadoApp,
  dados: {
    primeiraParcelaConfirmada?: boolean | null;
    ddc?: {
      saldoQuitacaoCentavos: Centavos;
      prazoRestanteMeses: number;
      dataBase: string;
    } | null;
  },
): EstadoApp {
  if (!estado.consignado) return estado;
  let prox = estado;

  if (dados.primeiraParcelaConfirmada !== undefined) {
    prox = {
      ...prox,
      consignado: {
        ...prox.consignado!,
        primeiraParcelaCompensada: dados.primeiraParcelaConfirmada,
        pendenciaConciliacaoResolvida: dados.primeiraParcelaConfirmada === true,
      },
    };
  }

  const OBS_ENTREVISTA = 'Informado durante a entrevista guiada.';
  if (dados.ddc === null && prox.consignado) {
    // Reversible Back-nav: remove DDC added during this interview if user switched back to "Ainda não pedi"
    const ddcsRestantes = prox.consignado.ddcs.filter((d) => d.observacao !== OBS_ENTREVISTA);
    if (ddcsRestantes.length !== prox.consignado.ddcs.length) {
      const ultimoValido = ddcsRestantes[0] ?? null;
      prox = {
        ...prox,
        consignado: {
          ...prox.consignado,
          ddcs: ddcsRestantes,
          saldoQuitacaoCentavos: ultimoValido?.saldoQuitacaoCentavos ?? null,
          prazoRestanteMeses: ultimoValido?.prazoRestanteMeses ?? null,
          dataBaseDDC: ultimoValido?.dataBase ?? null,
        },
      };
    }
  } else if (dados.ddc && dados.ddc.saldoQuitacaoCentavos > 0 && dados.ddc.prazoRestanteMeses > 0) {
    const semAntigoEntrevista: EstadoApp = {
      ...prox,
      consignado: {
        ...prox.consignado!,
        ddcs: prox.consignado!.ddcs.filter((d) => d.observacao !== OBS_ENTREVISTA),
      },
    };
    prox = registrarDDC(semAntigoEntrevista, {
      dataBase: dados.ddc.dataBase,
      saldoQuitacaoCentavos: dados.ddc.saldoQuitacaoCentavos,
      prazoRestanteMeses: dados.ddc.prazoRestanteMeses,
      sistemaAmortizacao: prox.consignado?.sistemaAmortizacao ?? 'price',
      observacao: OBS_ENTREVISTA,
    });
  }

  return prox;
}

export function aplicarPreferenciasPainel(
  estado: EstadoApp,
  opcoes: {
    modoSimples: boolean;
    metasDeCorteAtivas: boolean;
  },
): EstadoApp {
  return {
    ...estado,
    planejamento: {
      ...estado.planejamento,
      modoRecuperacaoAtivo: opcoes.modoSimples,
      metasDeCorteAtivas: opcoes.metasDeCorteAtivas,
    },
  };
}

export function aplicarRespostaPerfilRealidade(
  estado: EstadoApp,
  perfil: Partial<PerfilFinanceiroUsuario>,
): EstadoApp {
  return atualizarPerfilFinanceiro(estado, perfil);
}

/**
 * Generates friendly selectable upcoming month options (e.g. next 8 months from base competence)
 * so lay users pick "Janeiro/2031" from a dropdown instead of typing YYYY-MM.
 */
export function listarMesesProximosParaSelecao(
  competenciaInicial: Competencia,
  quantidade = 8,
): Competencia[] {
  const lista: Competencia[] = [];
  for (let i = 0; i < quantidade; i++) {
    lista.push(adicionarMeses(competenciaInicial, i));
  }
  return lista;
}
