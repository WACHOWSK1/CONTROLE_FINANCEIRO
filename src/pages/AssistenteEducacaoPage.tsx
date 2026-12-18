import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  Lightbulb,
  ListChecks,
  Printer,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  GLOSSARIO_FINANCEIRO,
  gerarDiagnosticoFinanceiro,
} from '../domain/assistant';
import {
  ESCUDO_ANTIFRAUDE_GUIA,
  FERRAMENTAS_PUBLICAS_GUIA,
  PERGUNTAS_FECHAMENTO_MENSAL,
  interpretarRealidadeFinanceira,
  type DestinoRecomendacao,
} from '../domain/advisor';
import {
  alternarMarcoPlano90Dias,
  atualizarPerfilFinanceiro,
  criarPerfilFinanceiroPadrao,
} from '../domain/actions';
import { calcularProjecaoMultiMeses, calcularSaldosContas } from '../domain/cashflow';
import { formatarCompetenciaBR } from '../domain/date';
import { formatBRL, mascararTextoSePrivado } from '../domain/money';
import { Badge, Card, Modal, MoneyText, ProgressBar } from '../components/ui/Primitives';
import { AssistantPageGuide } from '../components/ui/AssistantPageGuide';
import {
  RealityProfileStep,
  type RealityProfileDraft,
} from '../components/interview/RealityProfileStep';

export const AssistenteEducacaoPage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    navegarPara,
    subAbaAlvo,
    consumirSubAbaAlvo,
    setModalRevisaoAberto,
    abrirEntrevistaGuiada,
    atualizarEstado,
    privacidade,
  } = useApp();

  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);
  const fmt = (c: number | null | undefined) => formatBRL(c, { privacidade });

  const [aba, setAba] = useState<'assistente' | 'plano90' | 'educacao' | 'relatorio'>('assistente');

  useEffect(() => {
    if (
      subAbaAlvo === 'assistente' ||
      subAbaAlvo === 'plano90' ||
      subAbaAlvo === 'educacao' ||
      subAbaAlvo === 'relatorio'
    ) {
      setAba(subAbaAlvo);
      consumirSubAbaAlvo();
    }
  }, [subAbaAlvo, consumirSubAbaAlvo]);
  const [termoAberto, setTermoAberto] = useState<string | null>(GLOSSARIO_FINANCEIRO[0].id);
  const [buscaGlossario, setBuscaGlossario] = useState('');
  const [modalPerfilAberto, setModalPerfilAberto] = useState(false);

  const [perfilDraft, setPerfilDraft] = useState<RealityProfileDraft>(() => {
    const baseP = estado.perfilFinanceiro ?? criarPerfilFinanceiroPadrao();
    return {
      focoPrincipal: baseP.focoPrincipal,
      focosSelecionados: baseP.focosSelecionados ?? [baseP.focoPrincipal],
      estabilidadeRenda: baseP.estabilidadeRenda,
      rendaMesFracoCentavos: baseP.rendaMesFracoCentavos,
      possuiDependentes: baseP.possuiDependentes,
      possuiSegundaRendaCasa: baseP.possuiSegundaRendaCasa,
      valorSegundaRendaCentavos: baseP.valorSegundaRendaCentavos,
      habitoDesafio: baseP.habitoDesafio,
      habitosSelecionados: baseP.habitosSelecionados ?? [baseP.habitoDesafio],
      temGarantiaEmRisco: baseP.temGarantiaEmRisco,
      usaChequeEspecialOuRotativo: baseP.usaChequeEspecialOuRotativo,
      parcelasNaoCabemNaRenda: baseP.parcelasNaoCabemNaRenda,
      pisoCaixaDesejadoCentavos: baseP.pisoCaixaDesejadoCentavos,
      valorGatilhoImpulsoCentavos: baseP.valorGatilhoImpulsoCentavos,
      possuiInvestimentos: baseP.possuiInvestimentos,
      patrimonioInvestidoCentavos: baseP.patrimonioInvestidoCentavos,
    };
  });

  const diagnostico = useMemo(
    () => gerarDiagnosticoFinanceiro(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const realidade = useMemo(
    () => interpretarRealidadeFinanceira(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const projecao = useMemo(() => calcularProjecaoMultiMeses(estado, 6), [estado]);
  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);

  const glossarioFiltrado = useMemo(() => {
    const q = buscaGlossario.trim().toLowerCase();
    if (!q) return GLOSSARIO_FINANCEIRO;
    return GLOSSARIO_FINANCEIRO.filter(
      (g) =>
        g.termo.toLowerCase().includes(q) ||
        g.resumoCurto.toLowerCase().includes(q) ||
        g.explicacaoPratica.toLowerCase().includes(q),
    );
  }, [buscaGlossario]);

  const navegarDestino = (dest: DestinoRecomendacao, subAba?: string) => {
    if (dest === 'revisao') {
      setModalRevisaoAberto(true);
    } else if (dest === 'entrevista') {
      void abrirEntrevistaGuiada();
    } else {
      navegarPara(dest, subAba);
    }
  };

  const abrirEditorPerfil = () => {
    const baseP = estado.perfilFinanceiro ?? criarPerfilFinanceiroPadrao();
    setPerfilDraft({
      focoPrincipal: baseP.focoPrincipal,
      focosSelecionados: baseP.focosSelecionados ?? [baseP.focoPrincipal],
      estabilidadeRenda: baseP.estabilidadeRenda,
      rendaMesFracoCentavos: baseP.rendaMesFracoCentavos,
      possuiDependentes: baseP.possuiDependentes,
      possuiSegundaRendaCasa: baseP.possuiSegundaRendaCasa,
      valorSegundaRendaCentavos: baseP.valorSegundaRendaCentavos,
      habitoDesafio: baseP.habitoDesafio,
      habitosSelecionados: baseP.habitosSelecionados ?? [baseP.habitoDesafio],
      temGarantiaEmRisco: baseP.temGarantiaEmRisco,
      usaChequeEspecialOuRotativo: baseP.usaChequeEspecialOuRotativo,
      parcelasNaoCabemNaRenda: baseP.parcelasNaoCabemNaRenda,
      pisoCaixaDesejadoCentavos: baseP.pisoCaixaDesejadoCentavos,
      valorGatilhoImpulsoCentavos: baseP.valorGatilhoImpulsoCentavos,
      possuiInvestimentos: baseP.possuiInvestimentos,
      patrimonioInvestidoCentavos: baseP.patrimonioInvestidoCentavos,
    });
    setModalPerfilAberto(true);
  };

  const salvarPerfilModal = async () => {
    await atualizarEstado((atual) => atualizarPerfilFinanceiro(atual, perfilDraft), {
      toast: {
        tipo: 'sucesso',
        titulo: 'Perfil de realidade atualizado',
        descricao: 'Seu diagnóstico, reserva ideal e direcionamento foram recalculados.',
      },
    });
    setModalPerfilAberto(false);
  };

  const triagemCores =
    realidade.severidade === 'critico'
      ? { bg: 'var(--color-danger-bg)', border: 'var(--color-danger-border)', color: 'var(--color-danger)', badge: 'critico' as const }
      : realidade.severidade === 'atencao'
        ? { bg: 'var(--color-warning-bg)', border: 'var(--color-warning-border)', color: 'var(--color-warning)', badge: 'atencao' as const }
        : realidade.severidade === 'positivo'
          ? { bg: 'var(--color-success-bg)', border: 'var(--color-success-border)', color: 'var(--color-success)', badge: 'positivo' as const }
          : { bg: 'var(--color-info-bg)', border: 'var(--color-info-border)', color: 'var(--color-info)', badge: 'info' as const };

  return (
    <div className="space-y-5">
      <AssistantPageGuide
        selo="Assistente • Dúvidas e Dicas"
        tom={
          realidade.severidade === 'critico'
            ? 'critico'
            : realidade.severidade === 'atencao'
              ? 'atencao'
              : realidade.severidade === 'positivo'
                ? 'positivo'
                : 'padrao'
        }
        titulo={realidade.situacaoTitulo}
        resumo="Interpretamos seus saldos, faturas, dívidas e respostas da entrevista para te mostrar exatamente o que priorizar agora, o método de orçamento ideal e seu roteiro prático de 90 dias."
        acaoPrincipal={{
          rotulo: realidade.perfilPreenchido
            ? 'Atualizar perfil da realidade'
            : 'Personalizar diagnóstico agora',
          onClick: abrirEditorPerfil,
        }}
        acaoSecundaria={{
          rotulo: 'Continuar entrevista guiada',
          onClick: () => void abrirEntrevistaGuiada(),
        }}
      />

      {/* Scrollable Pill Tab Bar (ergonomic on mobile 360px & crisp on desktop) */}
      <div
        className="no-print flex overflow-x-auto no-scrollbar p-1 rounded-xl gap-1"
        style={{ backgroundColor: 'var(--color-surface-muted)' }}
        role="tablist"
        aria-label="Seções do assistente e educação"
      >
        {[
          {
            id: 'assistente' as const,
            label: modoAssistente ? 'Seu direcionamento' : 'Diagnóstico e direção',
            icon: Compass,
          },
          {
            id: 'plano90' as const,
            label: `Plano 90 dias (${realidade.progresso90DiasPct}%)`,
            icon: ListChecks,
          },
          {
            id: 'educacao' as const,
            label: modoAssistente ? 'Guia, dicionário e golpes' : 'Glossário, proteção e fontes',
            icon: BookOpen,
          },
          {
            id: 'relatorio' as const,
            label: modoAssistente ? 'Resumo para imprimir' : 'Relatório executivo',
            icon: FileSpreadsheet,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const ativo = aba === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => setAba(tab.id)}
              className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              style={{
                backgroundColor: ativo ? 'var(--color-surface)' : 'transparent',
                color: ativo ? 'var(--color-text)' : 'var(--color-text-secondary)',
                boxShadow: ativo ? 'var(--shadow-xs)' : 'none',
              }}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: REALITY INTERPRETATION & PERSONALIZED DIRECTION              */}
      {/* =================================================================== */}
      {aba === 'assistente' && (
        <div className="space-y-4">
          <div className="surface-subtle p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span style={{ color: 'var(--color-text-secondary)' }}>
              <strong>Transparência:</strong> todas as análises seguem regras financeiras locais
              verificáveis inspiradas no Guia de Gestão Financeira, Dívidas e Investimentos — sem
              envio de dados para fora deste aparelho.
            </span>
            <div className="flex items-center gap-2">
              <Badge variant="info">Regras locais 100% off-line</Badge>
              <button
                type="button"
                onClick={abrirEditorPerfil}
                className="btn-base btn-sm btn-secondary"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Ajustar perfil
              </button>
            </div>
          </div>

          {/* Primary Triage Reading (PDF p. 03) */}
          <div
            className="rounded-2xl p-4 sm:p-6 space-y-3 border-2"
            style={{
              backgroundColor: 'var(--color-surface)',
              borderColor: triagemCores.border,
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant={triagemCores.badge}>{realidade.situacaoSelo}</Badge>
              <span className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                O que resolver primeiro (Guia p. 03)
              </span>
            </div>
            <h2 className="font-display font-extrabold text-xl sm:text-2xl leading-snug">
              {mask(realidade.situacaoTitulo)}
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {mask(realidade.leituraRealidade)}
            </p>
            <div
              className="rounded-xl p-3.5 text-xs sm:text-sm leading-relaxed"
              style={{ backgroundColor: triagemCores.bg, color: 'var(--color-text)' }}
            >
              <strong>Primeira ação recomendada:</strong> {mask(realidade.primeiraAcaoGuia)}
            </div>
          </div>

          {/* 6 Decision-Driving Indicators (PDF p. 26) */}
          <Card padding="lg" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg">
                  Painel que orienta decisões (6 indicadores)
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Um indicador vale o tempo de atualização quando muda uma decisão concreta (Guia p. 26).
                </p>
              </div>
              <Badge variant="neutro">Atualizado ao vivo</Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {realidade.indicadores.map((ind) => (
                <div
                  key={ind.id}
                  className="rounded-xl p-3.5 border space-y-1.5"
                  style={{
                    backgroundColor: 'var(--color-surface-subtle)',
                    borderColor:
                      ind.situacao === 'critico'
                        ? 'var(--color-danger-border)'
                        : ind.situacao === 'atencao'
                          ? 'var(--color-warning-border)'
                          : 'var(--color-border)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold" style={{ color: 'var(--color-text-muted)' }}>
                      {ind.nome}
                    </span>
                    <Badge
                      variant={
                        ind.situacao === 'critico'
                          ? 'critico'
                          : ind.situacao === 'atencao'
                            ? 'atencao'
                            : 'positivo'
                      }
                    >
                      {ind.situacao === 'critico'
                        ? 'Crítico'
                        : ind.situacao === 'atencao'
                          ? 'Atenção'
                          : 'Em dia'}
                    </Badge>
                  </div>
                  <p className="font-display font-extrabold text-xl tabular-nums">
                    {mask(ind.valorTexto)}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    {mask(ind.referencia)}
                  </p>
                  <p className="text-[11px] pt-1 border-t" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>
                    <strong>Se piorar:</strong> {ind.sePiorar}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* Adaptive Budget Method + Behavioral Intervention (PDF pp. 05 & 11) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card padding="lg" className="lg:col-span-7 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                  <div>
                    <h3 className="font-display font-bold text-base">
                      Orçamento sob medida: {realidade.metodoOrcamento.nome}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                      Guia p. 05 — O método certo depende do erro que mais se repete.
                    </p>
                  </div>
                </div>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                {mask(realidade.metodoOrcamento.motivoEscolha)}
              </p>
              <p className="surface-subtle p-3 text-xs leading-relaxed">
                <strong>Como aplicar:</strong> {realidade.metodoOrcamento.comoAplicar}
              </p>

              {/* Base-Zero Income Allocation Bar Breakdown */}
              {realidade.metodoOrcamento.alocacaoBaseZero.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                    Destino atual de cada parcela da sua renda
                  </p>
                  <div className="space-y-2">
                    {realidade.metodoOrcamento.alocacaoBaseZero.map((al) => (
                      <div key={al.rotulo} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium truncate">{al.rotulo}</span>
                          <span className="tabular-nums font-semibold shrink-0">
                            {fmt(al.valorCentavos)} ({al.percentual}%)
                          </span>
                        </div>
                        <div
                          className="h-2 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--color-surface-muted)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(al.valorCentavos > 0 ? 4 : 0, al.percentual)}%`,
                              backgroundColor: al.cor,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>

            <div className="lg:col-span-5 space-y-4">
              <Card padding="lg" className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <Lightbulb className="w-5 h-5" style={{ color: 'var(--color-warning)' }} />
                  <h3 className="font-display font-bold text-base">
                    Rotina comportamental (Guia p. 11)
                  </h3>
                </div>
                <p className="text-xs font-semibold" style={{ color: 'var(--color-primary)' }}>
                  Desafio mapeado: {realidade.intervencaoComportamental.desafio}
                </p>
                <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  {mask(realidade.intervencaoComportamental.mudancaRotina)}
                </p>
                <p className="surface-subtle p-3 text-xs leading-relaxed">
                  <strong>Como medir resultado:</strong> {mask(realidade.intervencaoComportamental.comoTestar)}
                </p>
              </Card>

              {realidade.rendaIrregularGuia.aplicavel && (
                <Card padding="lg" className="space-y-2.5">
                  <h3 className="font-display font-bold text-base">
                    Blindagem para renda irregular / negócio (pp. 10, 27)
                  </h3>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    {mask(realidade.rendaIrregularGuia.dicaPrincipal)}
                  </p>
                  {realidade.rendaIrregularGuia.retiradaPrudenteCentavos && (
                    <div className="surface-subtle p-2.5 text-xs">
                      Retirada mensal prudente sugerida:{' '}
                      <strong className="tabular-nums">
                        {fmt(realidade.rendaIrregularGuia.retiradaPrudenteCentavos)}
                      </strong>
                    </div>
                  )}
                  <ul className="list-disc pl-4 space-y-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    {realidade.rendaIrregularGuia.cuidados.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>

          {/* Prioritized Improvement Roadmap */}
          <Card padding="lg" className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-lg">
                  O que fazer para melhorar — em ordem de prioridade
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Cada recomendação nasce dos seus números atuais e leva direto para a ferramenta certa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAba('plano90')}
                className="btn-base btn-sm btn-secondary"
              >
                <ListChecks className="w-4 h-4" />
                Abrir plano de 90 dias
              </button>
            </div>

            <div className="space-y-3">
              {realidade.planoMelhoria.map((rec, idx) => (
                <div
                  key={rec.id}
                  className="rounded-2xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-3.5"
                  style={{
                    backgroundColor: 'var(--color-surface-subtle)',
                    borderColor:
                      rec.severidade === 'critico'
                        ? 'var(--color-danger-border)'
                        : rec.severidade === 'atencao'
                          ? 'var(--color-warning-border)'
                          : 'var(--color-border)',
                  }}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <span
                      className="w-7 h-7 rounded-full shrink-0 text-xs font-bold flex items-center justify-center mt-0.5"
                      style={{
                        backgroundColor:
                          rec.severidade === 'critico'
                            ? 'var(--color-danger-bg)'
                            : rec.severidade === 'atencao'
                              ? 'var(--color-warning-bg)'
                              : 'var(--color-primary-subtle)',
                        color:
                          rec.severidade === 'critico'
                            ? 'var(--color-danger)'
                            : rec.severidade === 'atencao'
                              ? 'var(--color-warning)'
                              : 'var(--color-primary)',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-sm leading-snug">{mask(rec.titulo)}</p>
                        <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                          {rec.referenciaGuia}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                        <strong>Por quê:</strong> {mask(rec.porQueImporta)}
                      </p>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text)' }}>
                        <strong>Próximo passo:</strong> {mask(rec.oQueFazer)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navegarDestino(rec.destino, rec.subAba)}
                    className="btn-base btn-sm btn-primary shrink-0 w-full md:w-auto"
                  >
                    {rec.acaoRotulo}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          {/* Detailed Rule-Based Orientations (preserved from original assistant engine) */}
          {diagnostico.orientacoes.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wide px-1" style={{ color: 'var(--color-text-muted)' }}>
                Detalhamento técnico por área
              </p>
              {diagnostico.orientacoes.map((ori) => (
                <Card key={ori.id} padding="md" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      variant={
                        ori.severidade === 'critico'
                          ? 'critico'
                          : ori.severidade === 'atencao'
                            ? 'atencao'
                            : ori.severidade === 'positivo'
                              ? 'positivo'
                              : 'info'
                      }
                    >
                      {ori.categoria.toUpperCase()}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs sm:text-sm">
                    <div className="surface-subtle p-3">
                      <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                        1. O que está acontecendo
                      </p>
                      <p className="mt-1 font-medium">{mask(ori.oQueEstaAcontecendo)}</p>
                    </div>
                    <div className="surface-subtle p-3">
                      <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                        2. Por que acontece
                      </p>
                      <p className="mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                        {mask(ori.porQueAcontece)}
                      </p>
                    </div>
                    <div className="surface-subtle p-3">
                      <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                        3. Impacto financeiro
                      </p>
                      <p className="mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                        {mask(ori.impactoFinanceiro)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                    <ul className="list-disc pl-5 text-xs space-y-1" style={{ color: 'var(--color-text-secondary)' }}>
                      {ori.acoesSugeridas.map((a, i) => (
                        <li key={i}>{mask(a)}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => {
                        if (ori.acaoDiretaDestino === 'revisao') setModalRevisaoAberto(true);
                        else navegarPara(ori.acaoDiretaDestino);
                      }}
                      className="btn-base btn-sm btn-secondary shrink-0"
                    >
                      {ori.acaoDiretaRotulo}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: INTERACTIVE 90-DAY APPLICATION PLAN (PDF p. 49)              */}
      {/* =================================================================== */}
      {aba === 'plano90' && (
        <div className="space-y-4">
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg">Plano prático de aplicação em 90 dias</h2>
                <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                  Avance de etapa quando as entradas cobrirem as obrigações e o risco imediato estiver
                  tratado. Marque cada etapa concluída (Guia p. 49).
                </p>
              </div>
              <Badge variant={realidade.progresso90DiasPct >= 80 ? 'positivo' : 'info'}>
                {realidade.progresso90DiasPct}% concluído
              </Badge>
            </div>

            <ProgressBar
              percent={realidade.progresso90DiasPct}
              label="Progresso no plano de 90 dias"
              tone={realidade.progresso90DiasPct >= 80 ? 'positivo' : 'primary'}
            />

            <div className="space-y-3">
              {realidade.plano90Dias.map((et) => (
                <div
                  key={et.id}
                  className="rounded-2xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-3"
                  style={{
                    backgroundColor: et.concluido
                      ? 'var(--color-success-bg)'
                      : 'var(--color-surface-subtle)',
                    borderColor: et.concluido
                      ? 'var(--color-success-border)'
                      : 'var(--color-border)',
                  }}
                >
                  <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                    <input
                      type="checkbox"
                      checked={et.concluido}
                      onChange={() =>
                        void atualizarEstado((atual) =>
                          alternarMarcoPlano90Dias(atual, et.id, !et.concluido),
                        )
                      }
                      className="mt-1 w-5 h-5 accent-[var(--color-primary)] shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={et.concluido ? 'positivo' : 'neutro'}>{et.periodo}</Badge>
                        <strong className="text-sm leading-snug">{et.titulo}</strong>
                        {et.concluido && et.concluidoAuto && (
                          <span
                            className="inline-flex items-center gap-1 text-[11px] font-semibold"
                            style={{ color: 'var(--color-success)' }}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Detectado nos seus dados
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                        {et.trabalhoPrincipal}
                      </p>
                      <p className="text-[11px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
                        <strong>Resultado verificável:</strong> {et.resultadoVerificavel}
                      </p>
                    </div>
                  </label>
                  <button
                    type="button"
                    onClick={() => navegarDestino(et.destino, et.subAba)}
                    className="btn-base btn-sm btn-secondary shrink-0 w-full md:w-auto"
                  >
                    {et.acaoRotulo}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          {/* 5 Monthly Closing Questions (PDF p. 49) */}
          <Card padding="lg" className="space-y-3">
            <h3 className="font-display font-bold text-base">
              5 perguntas para todo fechamento de mês (Guia p. 49)
            </h3>
            <ol className="space-y-2 text-xs sm:text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              {PERGUNTAS_FECHAMENTO_MENSAL.map((q, idx) => (
                <li key={q} className="surface-subtle p-3 flex items-start gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full shrink-0 text-[11px] font-bold flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--color-primary-subtle)',
                      color: 'var(--color-primary)',
                    }}
                  >
                    {idx + 1}
                  </span>
                  <span>{q}</span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: GLOSSARY, FRAUD SHIELD & PUBLIC TOOLS (PDF pp. 22, 48, 50)   */}
      {/* =================================================================== */}
      {aba === 'educacao' && (
        <div className="space-y-5">
          {/* Searchable Glossary */}
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg">
                  Glossário prático ({GLOSSARIO_FINANCEIRO.length} termos)
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Termos que aparecem em contratos, faturas, propostas de crédito e investimentos.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--color-text-muted)' }}
                />
                <input
                  type="search"
                  value={buscaGlossario}
                  onChange={(e) => setBuscaGlossario(e.target.value)}
                  placeholder="Buscar termo (ex.: FGC, CET, IPCA)"
                  aria-label="Buscar no glossário financeiro"
                  className="input-field pl-9 min-h-[40px] text-xs sm:text-sm"
                />
              </div>
            </div>

            {glossarioFiltrado.length === 0 ? (
              <div className="surface-subtle p-6 text-center space-y-2.5">
                <p className="text-sm font-semibold">
                  Nenhum termo encontrado para &ldquo;{buscaGlossario.trim()}&rdquo;.
                </p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Tente buscar por palavras mais curtas como CET, FGC, IPCA, rotativo ou reserva.
                </p>
                <button
                  type="button"
                  onClick={() => setBuscaGlossario('')}
                  className="btn-base btn-sm btn-secondary"
                >
                  Limpar busca
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {glossarioFiltrado.map((item) => {
                const aberto = termoAberto === item.id;
                return (
                  <div key={item.id} className="surface-subtle p-3.5 space-y-2">
                    <button
                      type="button"
                      onClick={() => setTermoAberto(aberto ? null : item.id)}
                      aria-expanded={aberto}
                      className="w-full text-left flex items-start justify-between gap-2"
                    >
                      <div>
                        <h3 className="font-display font-bold text-sm sm:text-base">{item.termo}</h3>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--color-primary)' }}>
                          {item.resumoCurto}
                        </p>
                      </div>
                      <Badge variant="neutro">{aberto ? 'Recolher' : 'Ler'}</Badge>
                    </button>
                    {aberto && (
                      <div className="space-y-2 pt-2 border-t text-xs sm:text-sm" style={{ borderColor: 'var(--color-border)' }}>
                        <p style={{ color: 'var(--color-text-secondary)' }}>{item.explicacaoPratica}</p>
                        <p
                          className="rounded-xl p-2.5 text-xs"
                          style={{ backgroundColor: 'var(--color-surface)' }}
                        >
                          <strong>Como aplicar no Prumo:</strong> {item.comoAplicarAqui}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}
          </Card>

          {/* Fraud Protection & Pix MED (PDF p. 48) */}
          <Card padding="lg" className="space-y-3.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5" style={{ color: 'var(--color-danger)' }} />
              <div>
                <h2 className="font-display font-bold text-lg">
                  Proteção contra fraudes e golpes financeiros (Guia p. 48)
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Antes de enviar documentos ou fazer Pix/transferência, valide a entidade por canal
                  independente.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {ESCUDO_ANTIFRAUDE_GUIA.map((f) => (
                <div
                  key={f.sinal}
                  className="rounded-xl p-3.5 border space-y-1 text-xs"
                  style={{
                    backgroundColor: 'var(--color-surface-subtle)',
                    borderColor: 'var(--color-border)',
                  }}
                >
                  <p className="font-bold flex items-center gap-1.5" style={{ color: 'var(--color-danger)' }}>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {f.sinal}
                  </p>
                  <p style={{ color: 'var(--color-text-secondary)' }}>{f.verificacao}</p>
                </div>
              ))}
            </div>

            <div
              className="rounded-xl p-3.5 text-xs leading-relaxed border"
              style={{
                backgroundColor: 'var(--color-warning-bg)',
                borderColor: 'var(--color-warning-border)',
              }}
            >
              <strong>Se um pagamento fraudulento já aconteceu:</strong> (1) Acione o banco pelo app
              oficial imediatamente e peça o <strong>MED (Mecanismo Especial de Devolução do Pix)</strong>{' '}
              — prazo informado pelo Banco Central de até 80 dias, mas agir nos primeiros minutos é
              crucial; (2) Altere senhas em aparelho confiável e registre boletim de ocorrência; (3)
              Desconfie de qualquer intermediário que prometa devolução garantida mediante pagamento
              adiantado.
            </div>
          </Card>

          {/* Official Public Tools Directory (PDF p. 22) */}
          <Card padding="lg" className="space-y-3.5">
            <div>
              <h2 className="font-display font-bold text-lg">
                Ferramentas públicas e oficiais de consulta (Guia p. 22)
              </h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Confira sempre o domínio oficial (.gov.br / bcb.gov.br / b3.com.br) antes de entrar
                com sua conta.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {FERRAMENTAS_PUBLICAS_GUIA.map((ferr) => (
                <a
                  key={ferr.id}
                  href={ferr.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="surface-subtle p-3.5 hover:border-[var(--color-primary)] transition-colors space-y-1 block"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm">{ferr.nome}</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: 'var(--color-primary)' }}>
                      {ferr.orgao}
                      <ExternalLink className="w-3 h-3" />
                    </span>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    {ferr.usoPratico}
                  </p>
                  <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    <strong>Conferir:</strong> {ferr.conferenciaIndispensavel}
                  </p>
                </a>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: EXECUTIVE REPORT (3 PORTRAITS + 6-MONTH PROJECTION)          */}
      {/* =================================================================== */}
      {aba === 'relatorio' && (
        <Card padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg">
                Relatório executivo — Três retratos do dinheiro (6 meses)
              </h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Balanço patrimonial estimado, resultado mensal e fluxo de caixa projetado (Guia p. 04).
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-base btn-sm btn-secondary no-print"
            >
              <Printer className="w-4 h-4" />
              Imprimir / PDF
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Saldo operacional real
              </p>
              <p className="font-display font-bold text-xl mt-0.5">
                <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
              </p>
            </div>
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Reserva separada
              </p>
              <p className="font-display font-bold text-xl mt-0.5">
                <MoneyText value={saldos.saldoReservaSeparadaCentavos} />
              </p>
            </div>
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Menor saldo (13 semanas)
              </p>
              <p className="font-display font-bold text-xl mt-0.5">
                <MoneyText value={realidade.fluxo13Semanas.menorSaldoProjetadoCentavos} colorize />
              </p>
            </div>
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Caixa de transição (virada)
              </p>
              <p className="font-display font-bold text-xl mt-0.5">
                <MoneyText value={projecao.virada.caixaTransicaoCentavos} colorize />
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr
                  className="border-b text-left text-xs uppercase"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                >
                  <th className="py-2 pr-3">Mês</th>
                  <th className="py-2 px-2 text-right">Receitas</th>
                  <th className="py-2 px-2 text-right">Fora cartões</th>
                  <th className="py-2 px-2 text-right">Faturas</th>
                  <th className="py-2 px-2 text-right">Resultado</th>
                  <th className="py-2 pl-2 text-right">Acumulado</th>
                </tr>
              </thead>
              <tbody>
                {projecao.meses.map((m) => (
                  <tr key={m.competencia} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                    <td className="py-2.5 pr-3 font-medium">
                      {formatarCompetenciaBR(m.competencia)}
                      {m.incompleto && (
                        <span className="ml-1.5 text-xs" style={{ color: 'var(--color-warning)' }}>
                          (parcial)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <MoneyText value={m.receitasPrevistasCentavos} />
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <MoneyText value={m.despesasForaCartoesPrevistasCentavos} />
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <MoneyText value={m.faturasCartoesPrevistasCentavos} />
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                      <MoneyText value={m.resultadoMesCentavos} showSign colorize />
                    </td>
                    <td className="py-2.5 pl-2 text-right tabular-nums font-semibold">
                      <MoneyText value={m.caixaAcumuladoCentavos} colorize />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal: Edit Reality Profile anytime */}
      <Modal
        open={modalPerfilAberto}
        onClose={() => setModalPerfilAberto(false)}
        title="Atualizar perfil da sua realidade"
        subtitle="Ajuste seus objetivos, estabilidade, hábito e piso de caixa sempre que sua fase mudar."
        maxWidth="lg"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalPerfilAberto(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void salvarPerfilModal()}
              className="btn-base btn-primary"
            >
              Salvar e recalcular plano
            </button>
          </div>
        }
      >
        <RealityProfileStep
          value={perfilDraft}
          onChange={(patch) => setPerfilDraft((prev) => ({ ...prev, ...patch }))}
          mostrarEstabilidade={true}
          headingAs="h3"
        />
      </Modal>
    </div>
  );
};
