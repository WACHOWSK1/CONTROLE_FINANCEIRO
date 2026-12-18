import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Compass,
  ExternalLink,
  HelpCircle,
  Info,
  Lightbulb,
  ListChecks,
  MessageSquareText,
  PiggyBank,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularProspeccaoCompetencia,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
} from '../domain/cashflow';
import {
  calcularEtapaRecuperacao,
  gerarDiagnosticoFinanceiro,
  gerarGuiaAssistenteLeigo,
  type DestinoGuiaLeigo,
} from '../domain/assistant';
import { interpretarRealidadeFinanceira } from '../domain/advisor';
import {
  avaliarAlertasFinanceiros,
  type AlertaAvaliado,
  type DestinoAlerta,
} from '../domain/alerts';
import { atualizarEstadoAlerta } from '../domain/actions';
import {
  adicionarDias,
  extrairCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
} from '../domain/date';
import { formatBRL, mascararTextoSePrivado } from '../domain/money';
import {
  AlertBanner,
  Badge,
  Card,
  GlossaryTooltip,
  Modal,
  MoneyText,
  ProgressBar,
} from '../components/ui/Primitives';
import {
  CashflowEvolutionChart,
  ExpenseDistributionDonut,
} from '../components/charts/FinancialCharts';
import { MonthForecastBreakdownModal } from '../components/cashflow/MonthForecastBreakdownModal';

export const HojePage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    setCompetenciaSelecionada,
    setRota,
    navegarPara,
    setModalRevisaoAberto,
    abrirRegistroRapido,
    alternarModoRecuperacao,
    abrirEntrevistaGuiada,
    atualizarEstado,
    privacidade,
  } = useApp();

  const [verContaAberto, setVerContaAberto] = useState(false);
  const [verPrevisaoMesAberto, setVerPrevisaoMesAberto] = useState(false);
  const [criteriosSaudeAberto, setCriteriosSaudeAberto] = useState(false);
  const [detalhesAvancadosAbertos, setDetalhesAvancadosAbertos] = useState(false);
  const [alertaVerCalculo, setAlertaVerCalculo] = useState<AlertaAvaliado | null>(null);
  const [painelRevisaoAlertasAberto, setPainelRevisaoAlertasAberto] = useState(false);

  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);
  const fmtBRL = (c: number | null | undefined) => formatBRL(c, { privacidade });

  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);
  const hojeCalc = useMemo(() => calcularQuantoCabeGastarHoje(estado), [estado]);
  const prospeccao = useMemo(
    () => calcularProspeccaoCompetencia(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const projecao = prospeccao.projecao;
  const diagnostico = useMemo(
    () => gerarDiagnosticoFinanceiro(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const guia = useMemo(
    () => gerarGuiaAssistenteLeigo(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const realidade = useMemo(
    () => interpretarRealidadeFinanceira(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const alertas = useMemo(
    () =>
      avaliarAlertasFinanceiros(estado, {
        competenciaEmFoco: competenciaSelecionada,
      }),
    [estado, competenciaSelecionada],
  );
  const etapa = useMemo(() => calcularEtapaRecuperacao(estado), [estado]);

  const mesRef = prospeccao.mes;
  const compSelecionadaCurta = formatarCompetenciaBR(prospeccao.competencia, true);

  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;

  // Next due commitment
  const proximoCompromisso = useMemo(() => {
    for (const pt of hojeCalc.linhaDoTempo) {
      const saida = pt.eventos.find((e) => e.tipo === 'saida' || e.tipo === 'fatura');
      if (saida) return saida;
    }
    return hojeCalc.eventosSemData.find((e) => e.tipo === 'saida' || e.tipo === 'fatura') ?? null;
  }, [hojeCalc]);

  const metaReserva = estado.planejamento.metaInicialReservaCentavos;
  const pctReserva =
    metaReserva > 0
      ? Math.min(100, Math.round((saldos.saldoReservaSeparadaCentavos / metaReserva) * 100))
      : 0;

  const slicesDonut = useMemo(() => {
    if (!mesRef) return [];
    const cores = [
      'var(--color-chart-1)',
      'var(--color-chart-2)',
      'var(--color-chart-3)',
      'var(--color-chart-4)',
      'var(--color-chart-5)',
      'var(--color-chart-6)',
      'var(--color-chart-7)',
      'var(--color-chart-8)',
      'var(--color-chart-9)',
      'var(--color-chart-10)',
      'var(--color-chart-11)',
    ];
    const categoriasOrdenadas = mesRef.categoriasDetalhe
      .filter((c) => c.efetivoProjetadoCentavos > 0)
      .sort((a, b) => b.efetivoProjetadoCentavos - a.efetivoProjetadoCentavos);
    const items = categoriasOrdenadas.map((c, idx) => ({
      id: c.categoriaId,
      label: c.nome,
      valueCentavos: c.efetivoProjetadoCentavos,
      color: cores[idx % cores.length],
    }));
    if (mesRef.faturasCartoesPrevistasCentavos > 0) {
      items.unshift({
        id: 'faturas-cartoes',
        label: 'Faturas dos cartões',
        valueCentavos: mesRef.faturasCartoesPrevistasCentavos,
        color: 'var(--color-danger)',
      });
    }
    return items;
  }, [mesRef]);

  const navegarDestino = (destino: DestinoGuiaLeigo | DestinoAlerta) => {
    if (destino === 'entrevista') {
      void abrirEntrevistaGuiada();
    } else if (destino === 'revisao') {
      setModalRevisaoAberto(true);
    } else {
      setRota(destino);
    }
  };

  const handleAdiarAlerta = async (al: AlertaAvaliado, dias = 3) => {
    const ate = adicionarDias(estado.dataReferenciaHoje, dias);
    await atualizarEstado(
      (atual) =>
        atualizarEstadoAlerta(atual, al.chave, {
          status: 'adiado',
          adiadoAte: ate,
          vistoEm: new Date().toISOString(),
          notificadoEm: atual.alertasEstado?.[al.chave]?.notificadoEm ?? null,
          ultimaGravidade: al.gravidadePeso,
          ultimaDataCritica: al.dataCritica,
          ultimoValorImpactoCentavos: al.valorImpactoCentavos,
        }),
      {
        permitirDesfazer: true,
        toast: {
          tipo: 'info',
          titulo: `Aviso adiado até ${formatarDataBR(ate)}`,
          descricao: 'Ele volta antes se houver piora relevante ou vencimento.',
        },
      },
    );
  };

  const handleDispensarAlerta = async (al: AlertaAvaliado) => {
    await atualizarEstado(
      (atual) =>
        atualizarEstadoAlerta(atual, al.chave, {
          status: 'dispensado',
          adiadoAte: null,
          vistoEm: new Date().toISOString(),
          notificadoEm: atual.alertasEstado?.[al.chave]?.notificadoEm ?? null,
          ultimaGravidade: al.gravidadePeso,
          ultimaDataCritica: al.dataCritica,
          ultimoValorImpactoCentavos: al.valorImpactoCentavos,
        }),
      {
        permitirDesfazer: true,
        toast: {
          tipo: 'info',
          titulo: 'Aviso dispensado da tela inicial',
          descricao: 'Compromissos em aberto continuam acessíveis no painel de revisão.',
        },
      },
    );
  };

  const handleReativarAlerta = async (al: AlertaAvaliado) => {
    await atualizarEstado((atual) =>
      atualizarEstadoAlerta(atual, al.chave, {
        status: 'ativo',
        adiadoAte: null,
        vistoEm: new Date().toISOString(),
        notificadoEm: atual.alertasEstado?.[al.chave]?.notificadoEm ?? null,
        ultimaGravidade: al.gravidadePeso,
        ultimaDataCritica: al.dataCritica,
        ultimoValorImpactoCentavos: al.valorImpactoCentavos,
      }),
    );
  };

  const heroEstilo =
    guia.semaforo === 'segurar'
      ? {
          bg: 'var(--color-danger-bg)',
          border: 'var(--color-danger-border)',
          badgeVariant: 'critico' as const,
          accent: 'var(--color-danger)',
        }
      : guia.semaforo === 'atencao'
        ? {
            bg: 'var(--color-warning-bg)',
            border: 'var(--color-warning-border)',
            badgeVariant: 'atencao' as const,
            accent: 'var(--color-warning)',
          }
        : {
            bg: 'var(--color-success-bg)',
            border: 'var(--color-success-border)',
            badgeVariant: 'positivo' as const,
            accent: 'var(--color-success)',
          };

  const totalPainelRevisao = alertas.revisao.length + alertas.adiadosOuDispensados.length;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ===================================================================== */}
      {/* MODO ASSISTENTE (PAINEL SIMPLES PARA LEIGOS — SEM CARD SEMANAL DE COMIDA!) */}
      {/* ===================================================================== */}
      {modoAssistente ? (
        <>
          {/* 1. HERO DO ASSISTENTE: Resposta humana em 5 segundos ("Posso gastar hoje?") */}
          <section aria-label="Resumo do seu assistente hoje">
            <div
              className="rounded-2xl p-4 sm:p-6 space-y-4 border"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: heroEstilo.border,
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              {/* Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: heroEstilo.bg, color: heroEstilo.accent }}
                    aria-hidden="true"
                  >
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <Badge variant={heroEstilo.badgeVariant}>{guia.selo}</Badge>
                  {prospeccao.ehMesFuturo && (
                    <>
                      <Badge variant="projetado">
                        Prospecção de {compSelecionadaCurta}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => setCompetenciaSelecionada(prospeccao.competenciaHoje)}
                        className="text-xs font-semibold underline"
                        style={{ color: 'var(--color-primary)' }}
                      >
                        Voltar para {formatarCompetenciaBR(prospeccao.competenciaHoje, true)}
                      </button>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={alternarModoRecuperacao}
                  className="hidden sm:inline-flex text-xs font-semibold underline"
                  style={{ color: 'var(--color-text-secondary)' }}
                >
                  Mudar para painel completo
                </button>
              </div>

              {/* Direct Human Verdict */}
              <div className="space-y-1.5">
                <h2 className="font-display font-extrabold text-xl sm:text-2xl leading-snug">
                  {mask(guia.manchete)}
                </h2>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  {mask(guia.explicacao)}
                </p>
              </div>

              {/* 3 Everyday Plain-Language Numbers — dynamically project future months when advancing < > */}
              {prospeccao.ehMesFuturo ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="surface-subtle p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                        Saldo projetado em {compSelecionadaCurta}
                      </p>
                      <Badge variant="projetado">Com entradas</Badge>
                    </div>
                    <p className="font-display font-extrabold text-xl sm:text-2xl leading-tight">
                      <MoneyText value={prospeccao.saldoComEntradasCentavos} colorize />
                    </p>
                    <p className="text-[11px] leading-snug" style={{ color: 'var(--color-text-secondary)' }}>
                      {prospeccao.indiceNaProjecao === 0 &&
                      prospeccao.saldoAberturaCentavos === saldos.saldoOperacionalRealCentavos ? (
                        <>
                          Saldo real em conta hoje: <strong className="tabular-nums">{fmtBRL(saldos.saldoOperacionalRealCentavos)}</strong> + entradas de <strong className="tabular-nums">{fmtBRL(prospeccao.entradasMesCentavos)}</strong>
                          {prospeccao.dataEntradaSalario ? ` (${formatarDataBR(prospeccao.dataEntradaSalario)})` : ''}
                        </>
                      ) : (
                        <>
                          Vem de {prospeccao.competenciaAnterior ? formatarCompetenciaBR(prospeccao.competenciaAnterior, true) : 'mês anterior'} (<strong className="tabular-nums">{fmtBRL(prospeccao.saldoAberturaCentavos)}</strong>) + entradas de <strong className="tabular-nums">{fmtBRL(prospeccao.entradasMesCentavos)}</strong>
                          {prospeccao.dataEntradaSalario ? ` (${formatarDataBR(prospeccao.dataEntradaSalario)})` : ''} • Saldo real em conta hoje: <strong className="tabular-nums">{fmtBRL(saldos.saldoOperacionalRealCentavos)}</strong>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="surface-subtle p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-medium flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                        Saídas previstas em {compSelecionadaCurta}
                        <GlossaryTooltip termoId="fluxo-de-caixa" />
                      </p>
                      {prospeccao.possuiCartaoParcialSemMedia && (
                        <Badge variant="atencao">Parcial</Badge>
                      )}
                    </div>
                    <p className="font-display font-extrabold text-xl sm:text-2xl leading-tight">
                      <MoneyText value={-prospeccao.totalSaidasMesCentavos} showSign={prospeccao.totalSaidasMesCentavos > 0} colorize />
                    </p>
                    <p className="text-[11px] leading-snug" style={{ color: 'var(--color-text-secondary)' }}>
                      Cartões: <strong className="tabular-nums">{fmtBRL(prospeccao.faturasMesCentavos)}</strong> • Gastos mensais: <strong className="tabular-nums">{fmtBRL(prospeccao.gastosMensaisCentavos)}</strong>
                      {prospeccao.outrasSaidasMesCentavos > 0 && (
                        <> • Provisões/extras: <strong className="tabular-nums">{fmtBRL(prospeccao.outrasSaidasMesCentavos)}</strong></>
                      )}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                      <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        Livre hoje:{' '}
                        <strong className="tabular-nums">
                          {hojeCalc.disponivelParaExtrasHojeCentavos !== null
                            ? fmtBRL(hojeCalc.disponivelParaExtrasHojeCentavos)
                            : 'pendente'}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setVerContaAberto(true)}
                        className="text-[11px] font-semibold underline"
                        style={{ color: 'var(--color-primary)' }}
                      >
                        Entender livre hoje
                      </button>
                    </div>
                  </div>

                  <div className="surface-subtle p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                        Saldo ao fim de {compSelecionadaCurta}
                      </p>
                      {prospeccao.possuiCartaoParcialSemMedia && (
                        <Badge variant="estimativa">Parcial</Badge>
                      )}
                    </div>
                    <p className="font-display font-extrabold text-xl sm:text-2xl leading-tight">
                      <MoneyText value={prospeccao.saldoFinalProjetadoCentavos} showSign colorize />
                    </p>
                    <p className="text-[11px] leading-snug" style={{ color: 'var(--color-text-secondary)' }}>
                      Resultado do mês:{' '}
                      <strong className="tabular-nums">
                        {formatBRL(prospeccao.resultadoIsoladoMesCentavos, { privacidade, mostrarSinal: true })}
                      </strong>{' '}
                      • Reserva: <strong className="tabular-nums">{fmtBRL(saldos.saldoReservaSeparadaCentavos)}</strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => setVerPrevisaoMesAberto(true)}
                      className="text-[11px] font-semibold underline"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      Entender esse valor
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="surface-subtle p-3.5 space-y-1">
                    <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                      Saldo real em conta
                    </p>
                    <p className="font-display font-extrabold text-xl sm:text-2xl leading-tight">
                      <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
                    </p>
                    <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                      Sem usar cheque especial
                    </p>
                  </div>

                  <div className="surface-subtle p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-medium flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                        Livre para extras hoje
                        <GlossaryTooltip termoId="fluxo-de-caixa" />
                      </p>
                    </div>
                    {hojeCalc.disponivelParaExtrasHojeCentavos !== null ? (
                      <p className="font-display font-extrabold text-xl sm:text-2xl leading-tight">
                        <MoneyText value={hojeCalc.disponivelParaExtrasHojeCentavos} />
                      </p>
                    ) : (
                      <p className="font-display font-bold text-base leading-snug pt-0.5" style={{ color: 'var(--color-warning)' }}>
                        Falta confirmar datas
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => setVerContaAberto(true)}
                      className="text-[11px] font-semibold underline"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      Entender esse valor
                    </button>
                  </div>

                  <div className="surface-subtle p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                        Previsão de {compSelecionadaCurta}
                      </p>
                      {mesRef.incompleto && <Badge variant="estimativa">Parcial</Badge>}
                    </div>
                    <p className="font-display font-extrabold text-xl sm:text-2xl leading-tight">
                      <MoneyText value={mesRef.resultadoMesCentavos} showSign colorize />
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => setVerPrevisaoMesAberto(true)}
                        className="text-[11px] font-semibold underline"
                        style={{ color: 'var(--color-primary)' }}
                      >
                        Entender esse valor
                      </button>
                      <span className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                        Reserva: <strong className="tabular-nums">{fmtBRL(saldos.saldoReservaSeparadaCentavos)}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* 2 Clear Daily Assistant Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => abrirRegistroRapido('saida')}
                  className="btn-base btn-primary w-full min-h-[48px]"
                >
                  <Plus className="w-4 h-4" />
                  Anotar um gasto agora
                </button>
                <button
                  type="button"
                  onClick={() => setRota('simular')}
                  className="btn-base btn-secondary w-full min-h-[48px]"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Posso comprar algo?
                </button>
              </div>
            </div>
          </section>

          {/* 1B. AVISO PRINCIPAL DO MOTOR DE ALERTAS (com Ver cálculo, Adiar, Dispensar + Painel de Revisão) */}
          {alertas.principal && (
            <Card padding="md" className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <BellRing
                    className="w-5 h-5 shrink-0 mt-0.5"
                    style={{
                      color:
                        alertas.principal.severidade === 'critico'
                          ? 'var(--color-danger)'
                          : alertas.principal.severidade === 'atencao'
                            ? 'var(--color-warning)'
                            : alertas.principal.severidade === 'positivo'
                              ? 'var(--color-success)'
                              : 'var(--color-info)',
                    }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-sm">{mask(alertas.principal.titulo)}</p>
                      {alertas.principal.dataCritica && (
                        <Badge variant={alertas.principal.severidade === 'critico' ? 'critico' : 'atencao'}>
                          {formatarDataBR(alertas.principal.dataCritica)}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                      {mask(alertas.principal.mensagem)}
                    </p>
                  </div>
                </div>
                {totalPainelRevisao > 0 && (
                  <button
                    type="button"
                    onClick={() => setPainelRevisaoAlertasAberto(true)}
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border shrink-0"
                    style={{
                      borderColor: 'var(--color-border-strong)',
                      color: 'var(--color-primary)',
                    }}
                  >
                    Ver todos os avisos ({alertas.ativos.length})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navegarDestino(alertas.principal!.acaoDestino)}
                  className="btn-base btn-sm btn-primary"
                >
                  {alertas.principal.acaoRotulo}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setAlertaVerCalculo(alertas.principal)}
                  className="btn-base btn-sm btn-secondary"
                >
                  <Info className="w-3.5 h-3.5" />
                  Ver cálculo
                </button>
                <button
                  type="button"
                  onClick={() => void handleAdiarAlerta(alertas.principal!, 3)}
                  className="btn-base btn-sm btn-ghost"
                >
                  <Clock className="w-3.5 h-3.5" />
                  Adiar
                </button>
                <button
                  type="button"
                  onClick={() => void handleDispensarAlerta(alertas.principal!)}
                  className="btn-base btn-sm btn-ghost"
                >
                  <X className="w-3.5 h-3.5" />
                  Dispensar
                </button>
              </div>
            </Card>
          )}

          {/* 2. RESUME INTERVIEW CARD (when user skipped questions during setup) */}
          {guia.pendenciasEntrevista > 0 && (
            <div
              className="rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--color-primary-soft)',
                border: '1px solid var(--color-primary-subtle)',
              }}
            >
              <div className="flex items-start gap-3 min-w-0">
                <MessageSquareText
                  className="w-5 h-5 shrink-0 mt-0.5"
                  style={{ color: 'var(--color-primary)' }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm">
                    Faltam {guia.pendenciasEntrevista} resposta(s) rápida(s) para eu te guiar melhor
                  </p>
                  <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    Responda só clicando em botões simples — sem precisar procurar nada no menu.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void abrirEntrevistaGuiada()}
                className="btn-base btn-sm btn-primary shrink-0 w-full sm:w-auto"
              >
                Continuar entrevista
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 3. O QUE FAZER AGORA vs O QUE EVITAR AGORA (Core Assistant Guidance!) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* DO NOW */}
            <Card padding="lg" className="lg:col-span-7 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--color-success-bg)',
                    color: 'var(--color-success)',
                  }}
                  aria-hidden="true"
                >
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg leading-tight">O que fazer agora</h2>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Siga um passo de cada vez — já deixamos o botão pronto.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                {guia.fazerAgora.map((passo, idx) => (
                  <div
                    key={passo.id}
                    className="surface-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="w-7 h-7 rounded-full shrink-0 text-xs font-bold flex items-center justify-center mt-0.5"
                        style={{
                          backgroundColor: passo.urgente
                            ? 'var(--color-warning-bg)'
                            : 'var(--color-primary-subtle)',
                          color: passo.urgente ? 'var(--color-warning)' : 'var(--color-primary)',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm leading-snug">{mask(passo.titulo)}</p>
                        <p
                          className="text-xs mt-1 leading-relaxed"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          {mask(passo.porQue)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navegarDestino(passo.destino)}
                      className="btn-base btn-sm btn-secondary shrink-0 w-full sm:w-auto"
                    >
                      {passo.botaoRotulo}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>

            {/* AVOID NOW */}
            <Card padding="lg" className="lg:col-span-5 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'var(--color-danger-bg)',
                    color: 'var(--color-danger)',
                  }}
                  aria-hidden="true"
                >
                  <Ban className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display font-bold text-lg leading-tight">O que evitar agora</h2>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Cuidados simples para não se apertar nos próximos dias.
                  </p>
                </div>
              </div>

              <ul className="space-y-2.5">
                {guia.evitarAgora.map((regra) => (
                  <li
                    key={regra.id}
                    className="rounded-xl p-3.5 border space-y-1"
                    style={{
                      backgroundColor: 'var(--color-surface-subtle)',
                      borderColor: 'var(--color-border)',
                    }}
                  >
                    <p className="font-semibold text-sm leading-snug">{mask(regra.titulo)}</p>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: 'var(--color-text-secondary)' }}
                    >
                      {mask(regra.motivo)}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* 3B. DIRECIONAMENTO PELA SUA REALIDADE (Guia Financeiro + Plano 90 Dias) */}
          <Card padding="lg" className="space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <span
                  className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 mt-0.5"
                  style={{
                    backgroundColor: 'var(--color-primary-subtle)',
                    color: 'var(--color-primary)',
                  }}
                  aria-hidden="true"
                >
                  <Compass className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display font-bold text-base sm:text-lg leading-tight">
                      Direcionamento para a sua realidade
                    </h2>
                    <Badge
                      variant={
                        realidade.severidade === 'critico'
                          ? 'critico'
                          : realidade.severidade === 'atencao'
                            ? 'atencao'
                            : realidade.severidade === 'positivo'
                              ? 'positivo'
                              : 'info'
                      }
                    >
                      {realidade.situacaoSelo}
                    </Badge>
                  </div>
                  <p className="text-xs sm:text-sm mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    {mask(realidade.situacaoTitulo)} {mask(realidade.primeiraAcaoGuia)}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <div className="surface-subtle p-3 space-y-1">
                <p className="font-semibold" style={{ color: 'var(--color-text-muted)' }}>
                  Método ideal para você
                </p>
                <p className="font-display font-bold text-sm" style={{ color: 'var(--color-primary)' }}>
                  {realidade.metodoOrcamento.nome}
                </p>
                <p style={{ color: 'var(--color-text-secondary)' }}>
                  {realidade.metodoOrcamento.quandoUsar}
                </p>
              </div>

              <div className="surface-subtle p-3 space-y-1">
                <p className="font-semibold flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                  <Lightbulb className="w-3.5 h-3.5" style={{ color: 'var(--color-warning)' }} />
                  Hábito desta semana
                </p>
                <p className="font-semibold text-sm leading-snug">
                  {realidade.intervencaoComportamental.desafio}
                </p>
                <p className="line-clamp-2" style={{ color: 'var(--color-text-secondary)' }}>
                  {mask(realidade.intervencaoComportamental.mudancaRotina)}
                </p>
              </div>

              <div className="surface-subtle p-3 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                      <ListChecks className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                      Plano de 90 dias
                    </span>
                    <strong className="tabular-nums">{realidade.progresso90DiasPct}%</strong>
                  </div>
                  <div className="mt-1.5">
                    <ProgressBar
                      percent={realidade.progresso90DiasPct}
                      label="Progresso no plano de 90 dias"
                      tone={realidade.progresso90DiasPct >= 80 ? 'positivo' : 'primary'}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => navegarPara('assistente', 'plano90')}
                    className="btn-base btn-sm btn-primary flex-1"
                  >
                    Ver plano completo
                  </button>
                  <button
                    type="button"
                    onClick={() => navegarPara('calendario', 'semanas13')}
                    className="btn-base btn-sm btn-secondary"
                  >
                    13 semanas
                  </button>
                </div>
              </div>
            </div>
          </Card>

          {/* 4. PRÓXIMOS 3 MESES EM PORTUGUÊS SIMPLES (ZERO GRÁFICO!) */}
          <Card padding="lg" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg">
                  Como ficam os próximos meses
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Resumo simples em reais, sem precisar ler gráficos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRota('plano')}
                className="btn-base btn-sm btn-secondary"
              >
                Ver plano completo
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              {guia.proximosMeses.map((m) => {
                const estiloMes =
                  m.status === 'sobra'
                    ? {
                        bg: 'var(--color-success-bg)',
                        border: 'var(--color-success-border)',
                        color: 'var(--color-success)',
                        Icon: CheckCircle2,
                      }
                    : m.status === 'falta'
                      ? {
                          bg: 'var(--color-danger-bg)',
                          border: 'var(--color-danger-border)',
                          color: 'var(--color-danger)',
                          Icon: AlertCircle,
                        }
                      : {
                          bg: 'var(--color-warning-bg)',
                          border: 'var(--color-warning-border)',
                          color: 'var(--color-warning)',
                          Icon: HelpCircle,
                        };
                const Icon = estiloMes.Icon;

                return (
                  <button
                    key={m.competencia}
                    type="button"
                    onClick={() => {
                      setCompetenciaSelecionada(m.competencia);
                      setRota(m.destinoAoTocar);
                    }}
                    className="text-left rounded-2xl p-3.5 border transition-colors hover:opacity-95 flex flex-col justify-between gap-2"
                    style={{
                      backgroundColor: estiloMes.bg,
                      borderColor: estiloMes.border,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide">
                        {m.mesRotulo}
                      </span>
                      <Icon className="w-4 h-4 shrink-0" style={{ color: estiloMes.color }} />
                    </div>
                    <div>
                      <p className="font-display font-bold text-base leading-snug" style={{ color: estiloMes.color }}>
                        {mask(m.frasePrincipal)}
                      </p>
                      <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                        {mask(m.detalhe)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Nearest Upcoming Bill Strip */}
            {proximoCompromisso && (
              <div
                className="pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarClock className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
                  <span className="truncate" style={{ color: 'var(--color-text-secondary)' }}>
                    Próxima conta que vem aí:{' '}
                    <strong style={{ color: 'var(--color-text)' }}>
                      {proximoCompromisso.titulo}
                    </strong>{' '}
                    ({fmtBRL(proximoCompromisso.valorCentavos)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRota('calendario')}
                  className="text-xs font-semibold underline shrink-0"
                  style={{ color: 'var(--color-primary)' }}
                >
                  Ver todas as datas
                </button>
              </div>
            )}
          </Card>

          {/* 5. DIVULGAÇÃO PROGRESSIVA: Gráficos e detalhes técnicos escondidos por padrão! */}
          {!detalhesAvancadosAbertos ? (
            <button
              type="button"
              onClick={() => setDetalhesAvancadosAbertos(true)}
              aria-expanded={false}
              className="w-full min-h-[56px] rounded-2xl px-4 py-3.5 border flex items-center justify-between gap-3 text-left transition-colors"
              style={{
                backgroundColor: 'var(--color-surface)',
                borderColor: 'var(--color-border-strong)',
              }}
            >
              <span className="min-w-0">
                <span className="block font-semibold text-sm">
                  Ver gráficos, nota financeira e detalhes técnicos
                </span>
                <span className="block text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                  Opcional — abra se quiser consultar o gráfico de 6 meses, a etapa de recuperação e a reserva.
                </span>
              </span>
              <ChevronDown className="w-5 h-5 shrink-0" style={{ color: 'var(--color-primary)' }} />
            </button>
          ) : (
            <section aria-label="Gráficos e detalhes avançados" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                  Gráficos e detalhes técnicos
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={alternarModoRecuperacao}
                    className="text-xs font-semibold underline"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Deixar painel completo sempre aberto
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetalhesAvancadosAbertos(false)}
                    aria-expanded={true}
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    <ChevronUp className="w-4 h-4" />
                    Ocultar gráficos
                  </button>
                </div>
              </div>

              <Card padding="lg">
                <CashflowEvolutionChart
                  meses={projecao.meses}
                  titulo="Evolução do caixa nos próximos 6 meses"
                />
              </Card>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <Card padding="lg" className="lg:col-span-7 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-5 h-5" style={{ color: 'var(--color-success)' }} />
                      <h3 className="font-display font-bold text-base">
                        Trilha de organização financeira
                      </h3>
                    </div>
                    <Badge variant="info">Etapa {etapa.etapaAtual} de 4</Badge>
                  </div>
                  <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                    {mask(etapa.descricao)}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {etapa.progressoEtapas.map((et) => (
                      <div
                        key={et.numero}
                        className="p-3 rounded-xl border flex items-start gap-2.5"
                        style={{
                          backgroundColor: et.ativa
                            ? 'var(--color-primary-soft)'
                            : et.concluida
                              ? 'var(--color-success-bg)'
                              : 'var(--color-surface-subtle)',
                          borderColor: et.ativa
                            ? 'var(--color-primary)'
                            : et.concluida
                              ? 'var(--color-success-border)'
                              : 'var(--color-border)',
                        }}
                      >
                        <CheckCircle2
                          className="w-4 h-4 shrink-0 mt-0.5"
                          style={{
                            color: et.concluida
                              ? 'var(--color-success)'
                              : et.ativa
                                ? 'var(--color-primary)'
                                : 'var(--color-text-muted)',
                          }}
                        />
                        <div>
                          <p className="text-xs font-semibold">
                            {et.numero}. {et.titulo}
                          </p>
                          <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            {et.concluida ? 'Concluída' : et.ativa ? 'Momento atual' : 'Próxima'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card padding="lg" className="lg:col-span-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                      <h3 className="font-display font-bold text-base">Reserva e pontuação</h3>
                    </div>
                    <Badge variant="info">{diagnostico.pontuacao}/100 pts</Badge>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between text-sm">
                      <span style={{ color: 'var(--color-text-secondary)' }}>Reserva separada</span>
                      <span className="font-display font-bold tabular-nums">
                        <MoneyText value={saldos.saldoReservaSeparadaCentavos} /> /{' '}
                        <MoneyText value={metaReserva} />
                      </span>
                    </div>
                    <ProgressBar
                      percent={pctReserva}
                      label="Progresso da reserva intermediária"
                      tone={pctReserva >= 100 ? 'positivo' : 'primary'}
                    />
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      {pctReserva}% da meta inicial • Dinheiro guardado fora da conta do dia a dia.
                    </p>
                  </div>
                </Card>
              </div>
            </section>
          )}
        </>
      ) : (
        /* =================================================================== */
        /* PAINEL COMPLETO (VISÃO ANALÍTICA COM GRÁFICOS E TODOS OS BLOCOS)    */
        /* =================================================================== */
        <>
          {/* Quick switch back to Assistant Mode */}
          <div
            className="hidden md:flex rounded-2xl px-4 py-2.5 flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
            style={{
              backgroundColor: 'var(--color-surface-subtle)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
              <span>
                <strong>Painel Completo</strong> — exibindo todos os indicadores, gráficos e
                detalhamentos.
              </span>
            </div>
            <button
              type="button"
              onClick={alternarModoRecuperacao}
              className="text-xs font-semibold underline"
              style={{ color: 'var(--color-primary)' }}
            >
              Voltar para o Modo Assistente (Simples)
            </button>
          </div>

          {/* Guided Interview Resume Card */}
          {guia.pendenciasEntrevista > 0 && (
            <div
              className="rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--color-primary-soft)',
                border: '1px solid var(--color-primary-subtle)',
              }}
            >
              <div className="flex items-start gap-3 min-w-0">
                <MessageSquareText
                  className="w-5 h-5 shrink-0 mt-0.5"
                  style={{ color: 'var(--color-primary)' }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-sm">
                    Faltam {guia.pendenciasEntrevista} pergunta(s) rápida(s) para completar suas
                    previsões
                  </p>
                  <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    Responda clicando em botões simples — sem precisar procurar telas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void abrirEntrevistaGuiada()}
                className="btn-base btn-sm btn-primary shrink-0 w-full sm:w-auto"
              >
                Continuar entrevista
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* LAYER 1: 4 Analytical KPI Cards (Saldo, Livre Hoje, Reserva Separada, Resultado Mês) */}
          <section aria-label="Diagnóstico imediato">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
              <Card padding="md" className="flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                    {prospeccao.ehMesFuturo
                      ? `Saldo projetado ${compSelecionadaCurta}`
                      : 'Saldo real em conta'}
                  </span>
                  <Wallet className="w-4 h-4" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                </div>
                <div>
                  <p className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight">
                    <MoneyText
                      value={
                        prospeccao.ehMesFuturo
                          ? prospeccao.saldoComEntradasCentavos
                          : saldos.saldoOperacionalRealCentavos
                      }
                      colorize
                    />
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    {prospeccao.ehMesFuturo
                      ? `Inclui entradas de ${fmtBRL(prospeccao.entradasMesCentavos)} (${prospeccao.dataEntradaSalario ? formatarDataBR(prospeccao.dataEntradaSalario) : compSelecionadaCurta}).`
                      : 'Sem cheque especial nem limite de cartão.'}
                  </p>
                </div>
                <div className="pt-1 flex items-center justify-between text-xs border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    {prospeccao.ehMesFuturo ? 'Saldo real em conta hoje' : 'Utilizável hoje'}
                  </span>
                  <strong className="tabular-nums">
                    <MoneyText
                      value={
                        prospeccao.ehMesFuturo
                          ? saldos.saldoOperacionalRealCentavos
                          : alertas.saldoUtilizavelTotalCentavos
                      }
                    />
                  </strong>
                </div>
              </Card>

              <Card padding="md" className="flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                    Livre para extras hoje
                    <GlossaryTooltip termoId="fluxo-de-caixa" />
                  </span>
                  <Badge variant={hojeCalc.conclusivo ? 'positivo' : 'atencao'}>
                    {hojeCalc.conclusivo ? 'Prudente' : 'Parcial'}
                  </Badge>
                </div>
                <div>
                  {hojeCalc.disponivelParaExtrasHojeCentavos !== null ? (
                    <p className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight">
                      <MoneyText value={hojeCalc.disponivelParaExtrasHojeCentavos} />
                    </p>
                  ) : (
                    <p className="font-display font-bold text-lg leading-snug" style={{ color: 'var(--color-warning)' }}>
                      Faltam datas para confirmar
                    </p>
                  )}
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    {hojeCalc.conclusivo
                      ? `Menor saldo até ${formatarDataBR(hojeCalc.dataFimHorizonte)}: ${fmtBRL(hojeCalc.menorSaldoProjetadoCentavos)}`
                      : `${hojeCalc.pendenciasBloqueantes.length} pendência(s) impedem declarar folga diária.`}
                  </p>
                </div>
                <div className="pt-1 flex items-center justify-between border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <button
                    type="button"
                    onClick={() => setVerContaAberto(true)}
                    className="text-xs font-semibold underline"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    Ver conta detalhada
                  </button>
                  <button
                    type="button"
                    onClick={() => setRota('simular')}
                    className="text-xs font-semibold"
                    style={{ color: 'var(--color-info)' }}
                  >
                    Cabe comprar?
                  </button>
                </div>
              </Card>

              <Card padding="md" className="flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                    Reserva separada
                  </span>
                  <PiggyBank className="w-4 h-4" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                </div>
                <div>
                  <p className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight">
                    <MoneyText value={saldos.saldoReservaSeparadaCentavos} />
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    Meta inicial: {fmtBRL(metaReserva)} • {pctReserva}% alcançado.
                  </p>
                </div>
                <div className="pt-1">
                  <ProgressBar
                    percent={pctReserva}
                    label="Progresso da reserva"
                    tone={pctReserva >= 100 ? 'positivo' : 'primary'}
                  />
                </div>
              </Card>

              <Card padding="md" className="flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                    {prospeccao.ehMesFuturo
                      ? `Saldo ao fim de ${compSelecionadaCurta}`
                      : `Resultado ${compSelecionadaCurta}`}
                  </span>
                  <Badge variant={mesRef.incompleto ? 'atencao' : 'projetado'}>
                    {mesRef.incompleto ? 'Parcial' : 'Previsto'}
                  </Badge>
                </div>
                <div>
                  <p className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight">
                    <MoneyText
                      value={
                        prospeccao.ehMesFuturo
                          ? prospeccao.saldoFinalProjetadoCentavos
                          : mesRef.resultadoMesCentavos
                      }
                      showSign
                      colorize
                    />
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    Entradas {fmtBRL(prospeccao.entradasMesCentavos)} • Saídas {fmtBRL(prospeccao.totalSaidasMesCentavos)}
                  </p>
                </div>
                <div className="pt-1 flex items-center justify-between text-xs border-t gap-2" style={{ borderColor: 'var(--color-border)' }}>
                  {mesRef ? (
                    <button
                      type="button"
                      onClick={() => setVerPrevisaoMesAberto(true)}
                      className="font-semibold underline"
                      style={{ color: 'var(--color-primary)' }}
                    >
                      Entender esse valor
                    </button>
                  ) : (
                    <span className="truncate" style={{ color: 'var(--color-text-muted)' }}>
                      Sem previsão
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setRota('plano')}
                    className="font-medium shrink-0"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Ver plano →
                  </button>
                </div>
              </Card>
            </div>
          </section>

          {/* Single Highest-Priority Alert Banner with Ver cálculo, Adiar, Dispensar & Review Panel */}
          {alertas.principal ? (
            <AlertBanner
              severity={alertas.principal.severidade}
              title={mask(alertas.principal.titulo)}
              description={mask(alertas.principal.mensagem)}
              action={
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => navegarDestino(alertas.principal!.acaoDestino)}
                    className="btn-base btn-sm btn-primary"
                  >
                    {alertas.principal.acaoRotulo}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlertaVerCalculo(alertas.principal)}
                    className="btn-base btn-sm btn-secondary"
                  >
                    Ver cálculo
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAdiarAlerta(alertas.principal!, 3)}
                    className="btn-base btn-sm btn-ghost"
                  >
                    Adiar
                  </button>
                  {totalPainelRevisao > 0 && (
                    <button
                      type="button"
                      onClick={() => setPainelRevisaoAlertasAberto(true)}
                      className="btn-base btn-sm btn-ghost"
                    >
                      Avisos ({alertas.ativos.length})
                    </button>
                  )}
                </div>
              }
            />
          ) : (
            <AlertBanner
              severity={diagnostico.avisoPrincipal.severidade}
              title={mask(diagnostico.avisoPrincipal.titulo)}
              description={mask(diagnostico.avisoPrincipal.motivo)}
              action={
                <button
                  type="button"
                  onClick={() => navegarDestino(diagnostico.avisoPrincipal.acaoDestino)}
                  className="btn-base btn-sm btn-secondary w-full sm:w-auto"
                >
                  {diagnostico.avisoPrincipal.acaoRotulo}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />
          )}

          {/* Compact Reality Diagnosis & 90-Day Direction Strip (Painel Completo) */}
          <Card padding="md" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <span
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 mt-0.5"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
                aria-hidden="true"
              >
                <Compass className="w-4 h-4" />
              </span>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      realidade.severidade === 'critico'
                        ? 'critico'
                        : realidade.severidade === 'atencao'
                          ? 'atencao'
                          : realidade.severidade === 'positivo'
                            ? 'positivo'
                            : 'info'
                    }
                  >
                    {realidade.situacaoSelo}
                  </Badge>
                  <span className="text-xs font-semibold" style={{ color: 'var(--color-text-muted)' }}>
                    Método: {realidade.metodoOrcamento.nome} • Plano 90d: {realidade.progresso90DiasPct}%
                  </span>
                </div>
                <p className="text-sm font-semibold leading-snug">{mask(realidade.situacaoTitulo)}</p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Menor saldo em 13 semanas:{' '}
                  <strong className="tabular-nums">
                    {fmtBRL(realidade.fluxo13Semanas.menorSaldoProjetadoCentavos)}
                  </strong>{' '}
                  • Reserva recomendada ({realidade.reservaCalibrada.mesesRecomendados}m):{' '}
                  <strong className="tabular-nums">
                    {fmtBRL(realidade.reservaCalibrada.metaIdealCentavos)}
                  </strong>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRota('assistente')}
                className="btn-base btn-sm btn-primary"
              >
                Abrir direcionamento
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navegarPara('calendario', 'semanas13')}
                className="btn-base btn-sm btn-secondary"
              >
                Previsão 13 semanas
              </button>
            </div>
          </Card>

          {/* LAYER 2 + LAYER 3: Diagnosis & Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card padding="lg" className="order-2 lg:order-1 lg:col-span-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                      Diagnóstico local verificável
                    </p>
                    <h2 className="font-display font-bold text-lg mt-0.5">{diagnostico.rotulo}</h2>
                  </div>
                  <div className="text-right">
                    <span className="font-display font-extrabold text-2xl tabular-nums" style={{ color: 'var(--color-primary)' }}>
                      {diagnostico.pontuacao}
                    </span>
                    <span className="text-xs block" style={{ color: 'var(--color-text-muted)' }}>
                      de 100 pts
                    </span>
                  </div>
                </div>

                <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  {mask(diagnostico.resumoExecutivo)}
                </p>

                <button
                  type="button"
                  onClick={() => setCriteriosSaudeAberto((v) => !v)}
                  aria-expanded={criteriosSaudeAberto}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: 'var(--color-primary)' }}
                >
                  {criteriosSaudeAberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  {criteriosSaudeAberto ? 'Ocultar critérios da pontuação' : 'Entender como esta nota é calculada'}
                </button>

                {criteriosSaudeAberto && (
                  <ul className="space-y-2 pt-1">
                    {diagnostico.fatores.map((f) => (
                      <li key={f.criterio} className="surface-subtle p-2.5 flex items-start justify-between gap-2 text-xs">
                        <div>
                          <p className="font-semibold">{f.criterio}</p>
                          <p style={{ color: 'var(--color-text-secondary)' }}>{mask(f.detalhe)}</p>
                        </div>
                        <Badge
                          variant={
                            f.situacao === 'ok'
                              ? 'positivo'
                              : f.situacao === 'atencao'
                                ? 'atencao'
                                : 'critico'
                          }
                        >
                          {f.situacao === 'ok' ? 'OK' : f.situacao === 'atencao' ? 'Atenção' : 'Crítico'}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <button
                  type="button"
                  onClick={() => setModalRevisaoAberto(true)}
                  className="btn-base btn-sm btn-secondary w-full"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  Revisão semanal
                </button>
                <button
                  type="button"
                  onClick={() => setRota('simular')}
                  className="btn-base btn-sm btn-secondary w-full"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Cabe comprar?
                </button>
              </div>
            </Card>

            <Card padding="lg" className="order-1 lg:order-2 lg:col-span-7 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-lg">O que fazer agora</h2>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Até três ações práticas baseadas nos seus números atuais.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => abrirRegistroRapido('saida')}
                  className="btn-base btn-sm btn-primary"
                >
                  Lançar gasto
                </button>
              </div>

              <div className="space-y-2.5">
                {diagnostico.acoesAgora.map((acao, idx) => (
                  <div
                    key={acao.id}
                    className="surface-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="w-7 h-7 rounded-full shrink-0 text-xs font-bold flex items-center justify-center mt-0.5"
                        style={{
                          backgroundColor: 'var(--color-primary-subtle)',
                          color: 'var(--color-primary)',
                        }}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm">{mask(acao.titulo)}</p>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                          {mask(acao.explicacao)}
                        </p>
                        <p className="text-[11px] font-medium mt-1" style={{ color: 'var(--color-primary)' }}>
                          {mask(acao.impactoTexto)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (acao.destino === 'revisao') setModalRevisaoAberto(true);
                        else setRota(acao.destino);
                      }}
                      className="btn-base btn-sm btn-secondary shrink-0"
                    >
                      {acao.acaoRotulo}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* LAYER 4: Full Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <Card padding="lg" className="xl:col-span-7">
              <CashflowEvolutionChart meses={projecao.meses} />
            </Card>
            <Card padding="lg" className="xl:col-span-5">
              <ExpenseDistributionDonut
                titulo={`Composição das despesas — ${mesRef ? formatarCompetenciaBR(mesRef.competencia, true) : ''}`}
                subtitulo="Separação entre faturas de cartões e categorias fora dos cartões"
                slices={slicesDonut}
              />
            </Card>
          </div>

          {/* LAYER 5: Recovery Milestones & Reserve Progress */}
          <section aria-label="Evolução e conquistas" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card padding="lg" className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" style={{ color: 'var(--color-success)' }} />
                  <h2 className="font-display font-bold text-base">Trilha do plano de recuperação</h2>
                </div>
                <Badge variant="info">Etapa {etapa.etapaAtual} de 4</Badge>
              </div>
              <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                {mask(etapa.descricao)}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {etapa.progressoEtapas.map((et) => (
                  <div
                    key={et.numero}
                    className="p-3 rounded-xl border flex items-start gap-2.5"
                    style={{
                      backgroundColor: et.ativa
                        ? 'var(--color-primary-soft)'
                        : et.concluida
                          ? 'var(--color-success-bg)'
                          : 'var(--color-surface-subtle)',
                      borderColor: et.ativa
                        ? 'var(--color-primary)'
                        : et.concluida
                          ? 'var(--color-success-border)'
                          : 'var(--color-border)',
                    }}
                  >
                    <CheckCircle2
                      className="w-4 h-4 shrink-0 mt-0.5"
                      style={{
                        color: et.concluida
                          ? 'var(--color-success)'
                          : et.ativa
                            ? 'var(--color-primary)'
                            : 'var(--color-text-muted)',
                      }}
                    />
                    <div>
                      <p className="text-xs font-semibold">
                        {et.numero}. {et.titulo}
                      </p>
                      <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        {et.concluida ? 'Etapa concluída' : et.ativa ? 'Em andamento' : 'Próxima etapa'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card padding="lg" className="lg:col-span-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                  <h2 className="font-display font-bold text-base">Reserva e hábitos</h2>
                </div>
                <GlossaryTooltip termoId="reserva-emergencia" />
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between text-sm">
                  <span style={{ color: 'var(--color-text-secondary)' }}>Meta intermediária</span>
                  <span className="font-display font-bold tabular-nums">
                    <MoneyText value={saldos.saldoReservaSeparadaCentavos} /> /{' '}
                    <MoneyText value={metaReserva} />
                  </span>
                </div>
                <ProgressBar
                  percent={pctReserva}
                  label="Progresso da reserva intermediária"
                  tone={pctReserva >= 100 ? 'positivo' : 'primary'}
                />
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  {pctReserva}% concluído • A reserva fica separada da conta operacional para proteger contra imprevistos.
                </p>
              </div>

              <div
                className="pt-3 border-t grid grid-cols-2 gap-3 text-xs"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <div className="surface-subtle p-3">
                  <p style={{ color: 'var(--color-text-muted)' }}>Revisões concluídas</p>
                  <p className="font-display font-bold text-lg mt-0.5 tabular-nums">
                    {estado.revisoesSemanais.length}
                  </p>
                </div>
                <div className="surface-subtle p-3">
                  <p style={{ color: 'var(--color-text-muted)' }}>Caixa de transição</p>
                  <p className="font-display font-bold text-lg mt-0.5 tabular-nums">
                    <MoneyText value={projecao.virada.caixaTransicaoCentavos} colorize />
                  </p>
                </div>
              </div>
            </Card>
          </section>
        </>
      )}

      {/* Modal: "Ver cálculo" de qualquer alerta + Fontes oficiais "Saiba mais" */}
      <Modal
        open={alertaVerCalculo !== null}
        onClose={() => setAlertaVerCalculo(null)}
        title={alertaVerCalculo ? mask(alertaVerCalculo.titulo) : ''}
        subtitle={
          alertaVerCalculo
            ? `Origem do aviso: cenário ${alertaVerCalculo.cenario} • calculado localmente em ${formatarDataBR(alertas.dataCivil)}`
            : undefined
        }
        maxWidth="md"
      >
        {alertaVerCalculo && (
          <div className="space-y-4 text-sm">
            <p className="leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {mask(alertaVerCalculo.mensagem)}
            </p>

            <div className="surface-subtle p-3.5 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                Evidências usadas no cálculo
              </p>
              <dl className="divide-y text-xs sm:text-sm" style={{ borderColor: 'var(--color-border)' }}>
                {alertaVerCalculo.evidencias.map((ev, idx) => (
                  <div key={idx} className="py-2 flex justify-between gap-2">
                    <dt style={{ color: 'var(--color-text-secondary)' }}>{ev.rotulo}</dt>
                    <dd className="font-semibold text-right tabular-nums">{mask(ev.valor)}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {alertaVerCalculo.fontes.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                  Saiba mais (fontes oficiais)
                </p>
                <div className="flex flex-wrap gap-2">
                  {alertaVerCalculo.fontes.map((f) => (
                    <a
                      key={f.url}
                      href={f.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border"
                      style={{
                        borderColor: 'var(--color-border-strong)',
                        color: 'var(--color-primary)',
                      }}
                    >
                      {f.titulo} ({f.orgao})
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const al = alertaVerCalculo;
                    setAlertaVerCalculo(null);
                    void handleAdiarAlerta(al, 3);
                  }}
                  className="btn-base btn-sm btn-secondary"
                >
                  Adiar 3 dias
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const al = alertaVerCalculo;
                    setAlertaVerCalculo(null);
                    void handleDispensarAlerta(al);
                  }}
                  className="btn-base btn-sm btn-ghost"
                >
                  Dispensar
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const dest = alertaVerCalculo.acaoDestino;
                  setAlertaVerCalculo(null);
                  navegarDestino(dest);
                }}
                className="btn-base btn-sm btn-primary"
              >
                {alertaVerCalculo.acaoRotulo}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Painel de Revisão com todos os avisos secundários e adiados */}
      <Modal
        open={painelRevisaoAlertasAberto}
        onClose={() => setPainelRevisaoAlertasAberto(false)}
        title="Painel de revisões e avisos"
        subtitle="Ordenados do mais urgente para o planejamento. Compromissos adiados permanecem visíveis aqui enquanto estiverem em aberto."
        maxWidth="lg"
      >
        <div className="space-y-4">
          {alertas.ativos.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                Avisos ativos ({alertas.ativos.length})
              </p>
              {alertas.ativos.map((al) => (
                <div
                  key={al.chave}
                  className="surface-subtle p-3.5 rounded-xl space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm">{mask(al.titulo)}</p>
                      <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                        {mask(al.mensagem)}
                      </p>
                    </div>
                    <Badge
                      variant={
                        al.severidade === 'critico'
                          ? 'critico'
                          : al.severidade === 'atencao'
                            ? 'atencao'
                            : al.severidade === 'positivo'
                              ? 'positivo'
                              : 'info'
                      }
                    >
                      {al.cenario}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPainelRevisaoAlertasAberto(false);
                        navegarDestino(al.acaoDestino);
                      }}
                      className="btn-base btn-sm btn-primary"
                    >
                      {al.acaoRotulo}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPainelRevisaoAlertasAberto(false);
                        setAlertaVerCalculo(al);
                      }}
                      className="btn-base btn-sm btn-secondary"
                    >
                      Ver cálculo
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAdiarAlerta(al, 3)}
                      className="btn-base btn-sm btn-ghost"
                    >
                      Adiar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDispensarAlerta(al)}
                      className="btn-base btn-sm btn-ghost"
                    >
                      Dispensar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {alertas.adiadosOuDispensados.length > 0 && (
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                Adiados ou dispensados ainda em aberto ({alertas.adiadosOuDispensados.length})
              </p>
              {alertas.adiadosOuDispensados.map(({ alerta: al, estado: st }) => (
                <div
                  key={al.chave}
                  className="surface-subtle p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{mask(al.titulo)}</p>
                    <p style={{ color: 'var(--color-text-muted)' }}>
                      {st.status === 'adiado' && st.adiadoAte
                        ? `Adiado até ${formatarDataBR(st.adiadoAte)}`
                        : 'Dispensado da tela inicial'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleReativarAlerta(al)}
                    className="btn-base btn-sm btn-secondary"
                  >
                    Mostrar novamente
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* "Ver conta" Detailed Safe-to-Spend Explanation Modal */}
      <Modal
        open={verContaAberto}
        onClose={() => setVerContaAberto(false)}
        title="Como chegamos ao valor livre para hoje"
        subtitle="Sempre olhamos todas as contas que vencem antes do próximo salário para evitar surpresas."
        maxWidth="lg"
      >
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Dinheiro real na conta hoje (sem limite)
              </p>
              <p className="font-display font-bold text-lg mt-0.5">
                <MoneyText value={hojeCalc.saldoInicialOperacionalCentavos} colorize />
              </p>
            </div>
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Período protegido até antes do salário
              </p>
              <p className="font-display font-bold text-lg mt-0.5 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                {formatarDataBR(hojeCalc.dataFimHorizonte)}
              </p>
            </div>
          </div>

          <dl className="divide-y text-sm" style={{ borderColor: 'var(--color-border)' }}>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Entradas garantidas até lá</dt>
              <dd className="font-semibold">
                <MoneyText value={hojeCalc.entradasFirmesNoHorizonteCentavos} showSign colorize />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Contas e faturas que vencem nesse período</dt>
              <dd className="font-semibold">
                <MoneyText value={-hojeCalc.compromissosNoHorizonteCentavos} showSign />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Dinheiro reservado para contas anuais</dt>
              <dd className="font-semibold">
                <MoneyText value={-hojeCalc.reservasEProvisoesProtegidasCentavos} />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Gastos essenciais ainda previstos no mês</dt>
              <dd className="font-semibold">
                <MoneyText value={-hojeCalc.orcamentoEssencialRestanteCentavos} />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt className="font-semibold">Dia mais apertado ({formatarDataBR(hojeCalc.primeiraDataCritica)})</dt>
              <dd className="font-display font-bold">
                <MoneyText value={hojeCalc.menorSaldoProjetadoCentavos} colorize />
              </dd>
            </div>
          </dl>

          {hojeCalc.orcamentoEssencialRestanteCentavos > 0 && (
            <AlertBanner
              severity="info"
              title="Já pagou algum desses gastos essenciais deste mês?"
              description="Se algum gasto mensal (como contas da casa, mercado ou transporte) já saiu da sua conta antes de hoje, você pode marcá-lo como 'Já foi pago' para liberar esse valor agora."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setVerContaAberto(false);
                    setCompetenciaSelecionada(extrairCompetencia(estado.dataReferenciaHoje));
                    navegarPara('plano', 'envelopes');
                  }}
                  className="btn-base btn-sm btn-primary"
                >
                  Marcar gastos já pagos
                </button>
              }
            />
          )}

          {hojeCalc.pendenciasBloqueantes.length > 0 && (
            <AlertBanner
              severity="atencao"
              title="Por que ainda não dá para cravar o valor exato?"
              description={hojeCalc.pendenciasBloqueantes.join(' • ')}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setVerContaAberto(false);
                    void abrirEntrevistaGuiada();
                  }}
                  className="btn-base btn-sm btn-primary"
                >
                  Responder agora na entrevista
                </button>
              }
            />
          )}
        </div>
      </Modal>

      {/* "Entender esse valor" Monthly Forecast Breakdown Modal */}
      <MonthForecastBreakdownModal
        open={verPrevisaoMesAberto}
        onClose={() => setVerPrevisaoMesAberto(false)}
        mes={mesRef ?? null}
      />
    </div>
  );
};
