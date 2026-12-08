import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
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
import { calcularEtapaRecuperacao, gerarDiagnosticoFinanceiro } from '../domain/assistant';
import {
  compararDatas,
  diasNoMes,
  formatarCompetenciaBR,
  formatarDataBR,
  parsearCompetencia,
  primeiroDiaDoMes,
} from '../domain/date';
import { formatBRL } from '../domain/money';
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
    setRota,
    setModalRevisaoAberto,
    abrirRegistroRapido,
    alternarModoRecuperacao,
  } = useApp();

  const [verContaAberto, setVerContaAberto] = useState(false);
  const [criteriosSaudeAberto, setCriteriosSaudeAberto] = useState(false);

  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);
  const hojeCalc = useMemo(() => calcularQuantoCabeGastarHoje(estado), [estado]);
  const projecao = useMemo(() => calcularProjecaoMultiMeses(estado, 6), [estado]);
  const diagnostico = useMemo(
    () => gerarDiagnosticoFinanceiro(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const etapa = useMemo(() => calcularEtapaRecuperacao(estado), [estado]);

  const mesRef =
    projecao.meses.find((m) => m.competencia === competenciaSelecionada) ?? projecao.meses[0];

  const modoRecuperacao = estado.planejamento.modoRecuperacaoAtivo;

  // Weekly flexible envelope for Alimentação (explicitly handles future cycle vs active cycle capped by real cash!)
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

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Desktop-only Recovery Mode note (on mobile, the compact top pill already signals it without eating above-the-fold height!) */}
      {modoRecuperacao && (
        <div
          className="hidden md:flex rounded-2xl px-4 py-2.5 flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
          style={{
            backgroundColor: 'var(--color-primary-soft)',
            border: '1px solid var(--color-primary-subtle)',
          }}
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
            <span>
              <strong>Modo Foco: Recuperação Financeira</strong> — priorizando caixa real, contas
              urgentes, essenciais e redução de dívidas.
            </span>
          </div>
          <button
            type="button"
            onClick={alternarModoRecuperacao}
            className="text-xs font-semibold underline"
            style={{ color: 'var(--color-primary)' }}
          >
            Ver painel completo
          </button>
        </div>
      )}

      {/* LAYER 1 FIRST ABOVE THE FOLD (5-second comprehension on 360x800 Android!) */}
      <section aria-label="Diagnóstico imediato">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-3.5">
          {/* Card 1: Real Operational Balance (strictly without credit limit) */}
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

          {/* Card 2: Available for Extras Today + "Ver conta" explanation */}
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
                  ? `Menor saldo até ${formatarDataBR(hojeCalc.dataFimHorizonte)}: ${formatBRL(hojeCalc.menorSaldoProjetadoCentavos)}`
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

          {/* Card 3: Supermarket Quick-Glance Weekly Envelope */}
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
                    ? `Ciclo de ${formatarCompetenciaBR(mesRef.competencia, true)} ainda não iniciado • Base ${formatBRL(catAlim.planejadoCentavos)}/mês.`
                    : envelopeAlim?.limitadoPorCaixa
                      ? `Limitado pelo caixa atual • Restam ${formatBRL(catAlim.restanteCentavos)} no envelope.`
                      : `Restam ${formatBRL(catAlim.restanteCentavos)} de ${formatBRL(catAlim.planejadoCentavos)} no mês.`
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

          {/* Card 4: Selected Month Projected Result & Next Due Obligation */}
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
                  ? `Entradas ${formatBRL(mesRef.receitasPrevistasCentavos)} • Faturas ${formatBRL(mesRef.faturasCartoesPrevistasCentavos)}`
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

      {/* Single Highest-Priority Alert Banner (Briefing: max 1 main warning on Hoje) */}
      <AlertBanner
        severity={diagnostico.avisoPrincipal.severidade}
        title={diagnostico.avisoPrincipal.titulo}
        description={diagnostico.avisoPrincipal.motivo}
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

      {/* LAYER 2 + LAYER 3: Executive Diagnosis & "O que fazer agora" */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Layer 2: Executive Financial Diagnosis */}
        <Card padding="lg" className="lg:col-span-5 flex flex-col justify-between gap-4">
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

          {/* Direct Quick Workflows */}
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

        {/* Layer 3: "O que fazer agora" (Max 3 concrete priority actions) */}
        <Card padding="lg" className="lg:col-span-7 space-y-3.5">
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

      {/* LAYER 4: Financial Visualizations (simplified when Modo Recuperação is active) */}
      {!modoRecuperacao ? (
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
      ) : (
        <Card padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="font-display font-bold text-base">Projeção essencial de recuperação</h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Transição de caixa e fôlego dos próximos 6 meses.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRota('plano')}
              className="btn-base btn-sm btn-secondary"
            >
              Abrir cenários no Plano
            </button>
          </div>
          <CashflowEvolutionChart meses={projecao.meses} titulo="Trajetória do caixa na recuperação" />
        </Card>
      )}

      {/* LAYER 5: Evolution, Recovery Milestones & Reserve Progress */}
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

      {/* "Ver conta" Detailed Safe-to-Spend Explanation Modal */}
      <Modal
        open={verContaAberto}
        onClose={() => setVerContaAberto(false)}
        title="Como calculamos o que cabe gastar hoje"
        subtitle="Modo prudente — considera compromissos obrigatórios antes do próximo salário com data firme."
        maxWidth="lg"
      >
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Saldo operacional inicial (sem limite)
              </p>
              <p className="font-display font-bold text-lg mt-0.5">
                <MoneyText value={hojeCalc.saldoInicialOperacionalCentavos} colorize />
              </p>
            </div>
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Horizonte analisado até véspera do salário
              </p>
              <p className="font-display font-bold text-lg mt-0.5 flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                {formatarDataBR(hojeCalc.dataFimHorizonte)}
              </p>
            </div>
          </div>

          <dl className="divide-y text-sm" style={{ borderColor: 'var(--color-border)' }}>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Entradas firmes no intervalo</dt>
              <dd className="font-semibold">
                <MoneyText value={hojeCalc.entradasFirmesNoHorizonteCentavos} showSign colorize />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Compromissos e faturas com data no intervalo</dt>
              <dd className="font-semibold">
                <MoneyText value={-hojeCalc.compromissosNoHorizonteCentavos} showSign />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Provisões protegidas no caixa</dt>
              <dd className="font-semibold">
                <MoneyText value={-hojeCalc.reservasEProvisoesProtegidasCentavos} />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>Orçamento essencial ainda por consumir</dt>
              <dd className="font-semibold">
                <MoneyText value={-hojeCalc.orcamentoEssencialRestanteCentavos} />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt className="font-semibold">Menor saldo projetado ({formatarDataBR(hojeCalc.primeiraDataCritica)})</dt>
              <dd className="font-display font-bold">
                <MoneyText value={hojeCalc.menorSaldoProjetadoCentavos} colorize />
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-2">
              <dt style={{ color: 'var(--color-text-secondary)' }}>
                Diferença entre o fim do período e o ponto mais apertado
              </dt>
              <dd className="font-semibold">
                <MoneyText value={hojeCalc.diferencaFimVsPontoCriticoCentavos} showSign />
              </dd>
            </div>
          </dl>

          {hojeCalc.pendenciasBloqueantes.length > 0 && (
            <AlertBanner
              severity="atencao"
              title="Por que o cálculo diário está parcial?"
              description={hojeCalc.pendenciasBloqueantes.join(' • ')}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setVerContaAberto(false);
                    setRota('calendario');
                  }}
                  className="btn-base btn-sm btn-secondary"
                >
                  Informar datas
                </button>
              }
            />
          )}
        </div>
      </Modal>
    </div>
  );
};
