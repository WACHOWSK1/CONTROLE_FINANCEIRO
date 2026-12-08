import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  HelpCircle,
  MessageSquareText,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularEnvelopeSemanal,
  calcularProjecaoMultiMeses,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
  diasRestantesNoMes,
} from '../domain/cashflow';
import {
  calcularEtapaRecuperacao,
  gerarDiagnosticoFinanceiro,
  gerarGuiaAssistenteLeigo,
  type DestinoGuiaLeigo,
} from '../domain/assistant';
import {
  compararDatas,
  diasNoMes,
  formatarCompetenciaBR,
  formatarDataBR,
  parsearCompetencia,
  primeiroDiaDoMes,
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

export const HojePage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    setCompetenciaSelecionada,
    setRota,
    setModalRevisaoAberto,
    abrirRegistroRapido,
    alternarModoRecuperacao,
    abrirEntrevistaGuiada,
    privacidade,
  } = useApp();

  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);
  const fmtBRL = (c: number | null | undefined) => formatBRL(c, { privacidade });

  const [verContaAberto, setVerContaAberto] = useState(false);
  const [criteriosSaudeAberto, setCriteriosSaudeAberto] = useState(false);
  const [detalhesAvancadosAbertos, setDetalhesAvancadosAbertos] = useState(false);

  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);
  const hojeCalc = useMemo(() => calcularQuantoCabeGastarHoje(estado), [estado]);
  const projecao = useMemo(() => calcularProjecaoMultiMeses(estado, 6), [estado]);
  const diagnostico = useMemo(
    () => gerarDiagnosticoFinanceiro(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const guia = useMemo(
    () => gerarGuiaAssistenteLeigo(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const etapa = useMemo(() => calcularEtapaRecuperacao(estado), [estado]);

  const mesRef =
    projecao.meses.find((m) => m.competencia === competenciaSelecionada) ?? projecao.meses[0];

  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;

  // Weekly flexible envelope for Alimentação (explicitly handles future cycle vs active cycle capped by real cash)
  const catAlim = mesRef?.categoriasDetalhe.find(
    (c) => c.categoriaId === 'alimentacao' || c.flexivelSemanal,
  );
  const cicloAlimFuturo = Boolean(
    mesRef && compararDatas(estado.dataReferenciaHoje, primeiroDiaDoMes(mesRef.competencia)) < 0,
  );
  const envelopeAlim = useMemo(() => {
    if (!catAlim || !mesRef) return null;
    if (cicloAlimFuturo) {
      const { ano, mes } = parsearCompetencia(mesRef.competencia);
      const diasMes = diasNoMes(ano, mes);
      return calcularEnvelopeSemanal(catAlim.restanteCentavos, diasMes, catAlim.restanteCentavos);
    }
    const dias = diasRestantesNoMes(estado.dataReferenciaHoje, mesRef.competencia);
    const caixaUtilizavel = Math.max(
      0,
      saldos.saldoOperacionalRealCentavos - hojeCalc.reservasEProvisoesProtegidasCentavos,
    );
    return calcularEnvelopeSemanal(catAlim.restanteCentavos, dias, caixaUtilizavel);
  }, [
    catAlim,
    mesRef,
    cicloAlimFuturo,
    estado.dataReferenciaHoje,
    saldos.saldoOperacionalRealCentavos,
    hojeCalc.reservasEProvisoesProtegidasCentavos,
  ]);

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
    const cores = ['#0F766E', '#14283F', '#2563EB', '#B45309', '#047857', '#64748B'];
    const items = mesRef.categoriasDetalhe
      .filter((c) => c.efetivoProjetadoCentavos > 0)
      .map((c, idx) => ({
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
        color: '#B91C1C',
      });
    }
    return items;
  }, [mesRef]);

  const navegarDestino = (destino: DestinoGuiaLeigo) => {
    if (destino === 'entrevista') {
      void abrirEntrevistaGuiada();
    } else if (destino === 'revisao') {
      setModalRevisaoAberto(true);
    } else {
      setRota(destino);
    }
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

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* ===================================================================== */}
      {/* MODO ASSISTENTE (PAINEL SIMPLES PARA LEIGOS — ZERO GRÁFICOS DE CARA!) */}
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
                <div className="flex items-center gap-2">
                  <span
                    className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
                    style={{ backgroundColor: heroEstilo.bg, color: heroEstilo.accent }}
                    aria-hidden="true"
                  >
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <Badge variant={heroEstilo.badgeVariant}>{guia.selo}</Badge>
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

              {/* 3 Everyday Plain-Language Numbers */}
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
                  <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                    {catAlim ? `${catAlim.nome} na semana` : 'Gasto semanal sugerido'}
                  </p>
                  <p className="font-display font-extrabold text-xl sm:text-2xl leading-tight">
                    <MoneyText value={envelopeAlim?.tetoSemanalSugeridoCentavos ?? 0} />
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                    {cicloAlimFuturo && mesRef
                      ? `Referência para ${formatarCompetenciaBR(mesRef.competencia, true)}`
                      : envelopeAlim?.limitadoPorCaixa
                        ? 'Ajustado ao saldo de hoje'
                        : 'Limite tranquilo para 7 dias'}
                  </p>
                </div>
              </div>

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
                    {etapa.descricao}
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

          {/* LAYER 1: 4 Analytical KPI Cards */}
          <section aria-label="Diagnóstico imediato">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
              <Card padding="md" className="flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                    Saldo real em conta
                  </span>
                  <Wallet className="w-4 h-4" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                </div>
                <div>
                  <p className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight">
                    <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    Sem cheque especial nem limite de cartão.
                  </p>
                </div>
                <div className="pt-1 flex items-center justify-between text-xs border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Reserva separada</span>
                  <strong className="tabular-nums">
                    <MoneyText value={saldos.saldoReservaSeparadaCentavos} />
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
                    {catAlim ? `${catAlim.nome} (7 dias)` : 'Envelope semanal'}
                  </span>
                  {cicloAlimFuturo && mesRef ? (
                    <Badge variant="projetado">Prev. {formatarCompetenciaBR(mesRef.competencia, true)}</Badge>
                  ) : envelopeAlim?.limitadoPorCaixa ? (
                    <Badge variant="atencao">Limitado caixa</Badge>
                  ) : (
                    <Utensils className="w-4 h-4" style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
                  )}
                </div>
                <div>
                  <p className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight">
                    <MoneyText value={envelopeAlim?.tetoSemanalSugeridoCentavos ?? 0} />
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    {catAlim
                      ? cicloAlimFuturo && mesRef
                        ? `Ciclo de ${formatarCompetenciaBR(mesRef.competencia, true)} ainda não iniciado • Base ${fmtBRL(catAlim.planejadoCentavos)}/mês.`
                        : envelopeAlim?.limitadoPorCaixa
                          ? `Limitado pelo caixa atual • Restam ${fmtBRL(catAlim.restanteCentavos)} no envelope.`
                          : `Restam ${fmtBRL(catAlim.restanteCentavos)} de ${fmtBRL(catAlim.planejadoCentavos)} no mês.`
                      : 'Configure categorias no Plano.'}
                  </p>
                </div>
                {catAlim && (
                  <div className="pt-1 space-y-1">
                    <ProgressBar
                      percent={catAlim.percentualConsumido}
                      label={`Consumo de ${catAlim.nome}`}
                      tone={catAlim.percentualConsumido > 95 ? 'critico' : catAlim.percentualConsumido > 75 ? 'atencao' : 'primary'}
                    />
                  </div>
                )}
              </Card>

              <Card padding="md" className="flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                    Resultado {mesRef ? formatarCompetenciaBR(mesRef.competencia, true) : ''}
                  </span>
                  <Badge variant={mesRef?.incompleto ? 'atencao' : 'projetado'}>
                    {mesRef?.incompleto ? 'Incompleto' : 'Previsto'}
                  </Badge>
                </div>
                <div>
                  <p className="font-display font-extrabold text-2xl sm:text-[26px] leading-tight">
                    <MoneyText value={mesRef?.resultadoMesCentavos ?? 0} showSign colorize />
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    {mesRef
                      ? `Entradas ${fmtBRL(mesRef.receitasPrevistasCentavos)} • Faturas ${fmtBRL(mesRef.faturasCartoesPrevistasCentavos)}`
                      : 'Sem previsão cadastrada.'}
                  </p>
                </div>
                <div className="pt-1 flex items-center justify-between text-xs border-t gap-2" style={{ borderColor: 'var(--color-border)' }}>
                  <span className="truncate" style={{ color: 'var(--color-text-muted)' }}>
                    {proximoCompromisso ? `Próxima: ${proximoCompromisso.titulo}` : 'Sem vencimento próximo'}
                  </span>
                  {proximoCompromisso && (
                    <strong className="tabular-nums shrink-0">
                      <MoneyText value={proximoCompromisso.valorCentavos} />
                    </strong>
                  )}
                </div>
              </Card>
            </div>
          </section>

          {/* Single Highest-Priority Alert Banner */}
          <AlertBanner
            severity={diagnostico.avisoPrincipal.severidade}
            title={mask(diagnostico.avisoPrincipal.titulo)}
            description={mask(diagnostico.avisoPrincipal.motivo)}
            action={
              <button
                type="button"
                onClick={() => {
                  const d = diagnostico.avisoPrincipal.acaoDestino;
                  if (d === 'revisao') setModalRevisaoAberto(true);
                  else setRota(d);
                }}
                className="btn-base btn-sm btn-secondary w-full sm:w-auto"
              >
                {diagnostico.avisoPrincipal.acaoRotulo}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            }
          />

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
                  {diagnostico.resumoExecutivo}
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
                          <p style={{ color: 'var(--color-text-secondary)' }}>{f.detalhe}</p>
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
                        <p className="font-semibold text-sm">{acao.titulo}</p>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                          {acao.explicacao}
                        </p>
                        <p className="text-[11px] font-medium mt-1" style={{ color: 'var(--color-primary)' }}>
                          {acao.impactoTexto}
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
                {etapa.descricao}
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
    </div>
  );
};
