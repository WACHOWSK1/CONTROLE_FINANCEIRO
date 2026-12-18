import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Edit3,
  ExternalLink,
  PiggyBank,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularPrevisaoMensal,
  calcularProjecaoMultiMeses,
  calcularProspeccaoCompetencia,
  calcularProvisaoAnual,
  calcularRendaExtra,
  calcularSaldosContas,
} from '../domain/cashflow';
import {
  FONTES_OFICIAIS,
  avaliarAlertasSimulacaoAporte,
  calcularValorQueCabeReservarAgora,
} from '../domain/alerts';
import {
  adicionarMetaFinanceira,
  adicionarOuAtualizarRendaExtra,
  adicionarOuEditarCategoria,
  adicionarPosicaoReserva,
  adicionarProvisaoAnual,
  aportarNaProvisao,
  confirmarRecebimentoRendaExtra,
  excluirCategoriaOrcamento,
  excluirMetaFinanceira,
  excluirPosicaoReserva,
  excluirProvisaoAnual,
  excluirServicoRendaExtra,
  marcarCategoriaJaPagaNoMes,
  marcarTodasCategoriasJaPagasNoMes,
  pagarDespesaComProvisao,
  registrarMovimentoCaixa,
} from '../domain/actions';
import { formatarCompetenciaBR, formatarDataBR } from '../domain/date';
import { centavosParaInput, formatBRL, mascararTextoSePrivado, parseBRLParaCentavos } from '../domain/money';
import type { CategoriaOrcamento, Centavos, EstadoRendaExtra } from '../domain/types';
import {
  Badge,
  Card,
  GlossaryTooltip,
  IntegerInput,
  Modal,
  MoneyInput,
  MoneyText,
  ProgressBar,
} from '../components/ui/Primitives';
import {
  CashWaterfallChart,
  CashflowEvolutionChart,
} from '../components/charts/FinancialCharts';
import { AdvancedDisclosure, AssistantPageGuide } from '../components/ui/AssistantPageGuide';
import {
  InvestmentsToolkit,
  ProvableCutCalculator,
} from '../components/plan/InvestmentsToolkit';
import { MonthForecastBreakdownModal } from '../components/cashflow/MonthForecastBreakdownModal';

export const PlanoPage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    atualizarEstado,
    privacidade,
    subAbaAlvo,
    consumirSubAbaAlvo,
  } = useApp();
  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);

  const [subAba, setSubAba] = useState<
    'cenarios' | 'envelopes' | 'provisoes' | 'investimentos' | 'renda_extra'
  >('cenarios');

  useEffect(() => {
    if (
      subAbaAlvo === 'cenarios' ||
      subAbaAlvo === 'envelopes' ||
      subAbaAlvo === 'provisoes' ||
      subAbaAlvo === 'investimentos' ||
      subAbaAlvo === 'renda_extra'
    ) {
      setSubAba(subAbaAlvo);
      consumirSubAbaAlvo();
    }
  }, [subAbaAlvo, consumirSubAbaAlvo]);
  const [horizonteMeses, setHorizonteMeses] = useState<6 | 12>(6);

  // Interactive non-destructive scenario sandbox (Tests 3 & 5)
  const [simCortes, setSimCortes] = useState(estado.planejamento.metasDeCorteAtivas);
  const [simAjuda, setSimAjuda] = useState(true);
  const [simProvisao, setSimProvisao] = useState(estado.planejamento.provisaoTesteAtiva);
  const [simHipotese, setSimHipotese] = useState<'prudente' | 'minima'>(
    estado.planejamento.hipoteseFaturaNoCalendario,
  );
  const [simRendaExtra, setSimRendaExtra] = useState(false);

  // Keep sandbox toggles synchronized whenever base planning changes (e.g. after interview)
  useEffect(() => {
    setSimCortes(estado.planejamento.metasDeCorteAtivas);
    setSimProvisao(estado.planejamento.provisaoTesteAtiva);
    setSimHipotese(estado.planejamento.hipoteseFaturaNoCalendario);
  }, [
    estado.planejamento.metasDeCorteAtivas,
    estado.planejamento.provisaoTesteAtiva,
    estado.planejamento.hipoteseFaturaNoCalendario,
  ]);

  // Modal: New Annual Provision
  const [modalProv, setModalProv] = useState(false);
  const [provNome, setProvNome] = useState('');
  const [provCustoStr, setProvCustoStr] = useState('');
  const [provCustoC, setProvCustoC] = useState<Centavos | null>(null);
  const [provGuardStr, setProvGuardStr] = useState('0,00');
  const [provGuardC, setProvGuardC] = useState<Centavos | null>(0);
  const [provVenc, setProvVenc] = useState('');
  const [provSalariosMap, setProvSalariosMap] = useState<Record<string, number>>({});

  // Modal: Category Add/Edit & Provision Deposit & Reserve Goal
  const [modalCat, setModalCat] = useState(false);
  const [catEditId, setCatEditId] = useState<string | undefined>(undefined);
  const [catNome, setCatNome] = useState('');
  const [catBaseStr, setCatBaseStr] = useState('');
  const [catMetaStr, setCatMetaStr] = useState('');
  const [catDiaVenc, setCatDiaVenc] = useState('');
  const [catEssencial, setCatEssencial] = useState(true);
  const [catFlex, setCatFlex] = useState(true);

  // Modal: "Entender esse valor" (monthly forecast breakdown) & "Já foi pago" per monthly expense
  const [modalExplicarMesAberto, setModalExplicarMesAberto] = useState(false);
  const [catMarcarPaga, setCatMarcarPaga] = useState<{
    categoriaId: string;
    nome: string;
    restanteCentavos: Centavos;
    competencia: string;
  } | null>(null);
  const [pagCatValStr, setPagCatValStr] = useState('');
  const [pagCatContaId, setPagCatContaId] = useState(
    estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ?? estado.contas[0]?.id ?? 'principal',
  );

  const [provAporteId, setProvAporteId] = useState<string | null>(null);
  const [provAporteStr, setProvAporteStr] = useState('');

  const [modalMetaReserva, setModalMetaReserva] = useState(false);
  const [metaResStr, setMetaResStr] = useState('');

  // Reserve simulator, liquidity positions & timed financial goals (Alertas v1.0)
  const [simAporteStr, setSimAporteStr] = useState('');
  const [simAporteC, setSimAporteC] = useState<Centavos | null>(null);

  const [modalPosicao, setModalPosicao] = useState(false);
  const [posNome, setPosNome] = useState('');
  const [posValorStr, setPosValorStr] = useState('');
  const [posValorC, setPosValorC] = useState<Centavos | null>(null);
  const [posResgateDias, setPosResgateDias] = useState('0');
  const [posCarencia, setPosCarencia] = useState('');

  const [modalMetaFin, setModalMetaFin] = useState(false);
  const [mfNome, setMfNome] = useState('');
  const [mfAlvoStr, setMfAlvoStr] = useState('');
  const [mfAlvoC, setMfAlvoC] = useState<Centavos | null>(null);
  const [mfAtualStr, setMfAtualStr] = useState('0,00');
  const [mfAtualC, setMfAtualC] = useState<Centavos | null>(0);
  const [mfDataAlvo, setMfDataAlvo] = useState('');
  const [mfPosicaoId, setMfPosicaoId] = useState('');

  // Modal: New Extra Income Service
  const [modalExtra, setModalExtra] = useState(false);
  const [exDesc, setExDesc] = useState('');
  const [exBrutoStr, setExBrutoStr] = useState('');
  const [exBrutoC, setExBrutoC] = useState<Centavos | null>(null);
  const [exCustoStr, setExCustoStr] = useState('0,00');
  const [exCustoC, setExCustoC] = useState<Centavos | null>(0);
  const [exTribStr, setExTribStr] = useState('0,00');
  const [exTribC, setExTribC] = useState<Centavos | null>(0);
  const [exTaxaStr, setExTaxaStr] = useState('0,00');
  const [exTaxaC, setExTaxaC] = useState<Centavos | null>(0);
  const [exHoras, setExHoras] = useState('4');
  const [exEstado, setExEstado] = useState<EstadoRendaExtra>('combinado');
  const [exDataPrev, setExDataPrev] = useState(estado.dataReferenciaHoje);

  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);
  const capReserva = useMemo(() => calcularValorQueCabeReservarAgora(estado), [estado]);
  const alertasAporte = useMemo(
    () => (simAporteC && simAporteC > 0 ? avaliarAlertasSimulacaoAporte(estado, simAporteC) : []),
    [estado, simAporteC],
  );

  const prospeccaoBase = useMemo(
    () => calcularProspeccaoCompetencia(estado, competenciaSelecionada, {}, horizonteMeses),
    [estado, competenciaSelecionada, horizonteMeses],
  );
  const projBase = prospeccaoBase.projecao;

  const projAlternativa = useMemo(
    () =>
      calcularProjecaoMultiMeses(estado, projBase.meses.length, {
        usarMetasCorte: simCortes,
        incluirAjudaMensal: simAjuda,
        provisaoTesteAtiva: simProvisao,
        hipoteseFatura: simHipotese,
        incluirRendaExtraCombinada: simRendaExtra,
      }),
    [estado, projBase.meses.length, simCortes, simAjuda, simProvisao, simHipotese, simRendaExtra],
  );

  const mesFocoBase = prospeccaoBase.mes;
  const mesFocoAlt = useMemo(() => {
    const found = projAlternativa.meses.find((m) => m.competencia === competenciaSelecionada);
    if (found) return found;
    return calcularPrevisaoMensal(estado, competenciaSelecionada, prospeccaoBase.saldoAberturaCentavos, {
      usarMetasCorte: simCortes,
      incluirAjudaMensal: simAjuda,
      provisaoTesteAtiva: simProvisao,
      hipoteseFatura: simHipotese,
      incluirRendaExtraCombinada: simRendaExtra,
    });
  }, [
    projAlternativa.meses,
    competenciaSelecionada,
    estado,
    prospeccaoBase.saldoAberturaCentavos,
    simCortes,
    simAjuda,
    simProvisao,
    simHipotese,
    simRendaExtra,
  ]);
  const horizonteEfetivo = projBase.meses.length;
  const mesFocoEnvelopes = useMemo(
    () => calcularPrevisaoMensal(estado, competenciaSelecionada, 0),
    [estado, competenciaSelecionada],
  );
  const contasOperacionais = useMemo(
    () => estado.contas.filter((c) => c.incluirNoCaixaOperacional),
    [estado.contas],
  );

  const diferencaFimHorizonte =
    (projAlternativa.meses[projAlternativa.meses.length - 1]?.caixaAcumuladoCentavos ?? 0) -
    (projBase.meses[projBase.meses.length - 1]?.caixaAcumuladoCentavos ?? 0);

  const ativarMetasNoPlano = async () => {
    await atualizarEstado(
      (atual) => ({
        ...atual,
        planejamento: {
          ...atual.planejamento,
          metasDeCorteAtivas: simCortes,
          provisaoTesteAtiva: simProvisao,
          hipoteseFaturaNoCalendario: simHipotese,
        },
      }),
      {
        permitirDesfazer: true,
        toast: {
          tipo: 'sucesso',
          titulo: 'Preferências aplicadas ao plano base',
          descricao: `Cortes: ${simCortes ? 'ativos' : 'desligados'} • Hipótese de faturas: ${simHipotese}.`,
        },
      },
    );
  };

  return (
    <div className="space-y-5">
      <AssistantPageGuide
        selo="Assistente • Próximos Meses"
        tom={
          mesFocoBase && mesFocoBase.resultadoMesCentavos < 0
            ? 'atencao'
            : mesFocoBase?.incompleto
              ? 'atencao'
              : 'positivo'
        }
        titulo={
          mesFocoBase
            ? mesFocoBase.resultadoMesCentavos < 0
              ? `Em ${formatarCompetenciaBR(mesFocoBase.competencia, true)}, faltam ${formatBRL(Math.abs(mesFocoBase.resultadoMesCentavos))} no mês${mesFocoBase.incompleto ? ' (parcial)' : ''} — saldo final previsto: ${formatBRL(mesFocoBase.caixaAcumuladoCentavos)}.`
              : `Em ${formatarCompetenciaBR(mesFocoBase.competencia, true)}, sobram ${formatBRL(mesFocoBase.resultadoMesCentavos)} no mês${mesFocoBase.incompleto ? ' (parcial)' : ''} — saldo final previsto: ${formatBRL(mesFocoBase.caixaAcumuladoCentavos)}.`
            : 'Veja como ficam seus próximos meses'
        }
        resumo="Aqui você testa ideias (como cortar gastos ou ver o que acontece sem uma ajuda mensal) sem mexer no seu saldo real. Nada muda de verdade até você clicar em 'Ativar metas'."
        dicaEvitar="Não conte com dinheiro incerto para pagar contas essenciais — experimente desmarcar 'Incluir ajuda mensal' para testar sua segurança."
        acaoPrincipal={
          mesFocoBase
            ? {
                rotulo: 'Entender esse valor',
                onClick: () => setModalExplicarMesAberto(true),
              }
            : undefined
        }
      />

      {/* Sub-navigation tabs (clean horizontal scroll pill strip on narrow mobile, inline on sm+) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="flex overflow-x-auto no-scrollbar p-1 rounded-xl gap-1"
          style={{ backgroundColor: 'var(--color-surface-muted)' }}
          role="tablist"
          aria-label="Seções do planejamento"
        >
          {[
            {
              id: 'cenarios' as const,
              label: modoAssistente ? 'Próximos meses' : 'Cenários e 12 meses',
              icon: SlidersHorizontal,
            },
            {
              id: 'envelopes' as const,
              label: modoAssistente ? 'Limites de gasto' : 'Orçamento e envelopes',
              icon: TrendingUp,
            },
            {
              id: 'provisoes' as const,
              label: modoAssistente ? 'Guardar dinheiro' : 'Provisões e reserva',
              icon: PiggyBank,
            },
            {
              id: 'investimentos' as const,
              label: modoAssistente ? 'Investir melhor' : 'Investimentos e metas',
              icon: Target,
            },
            { id: 'renda_extra' as const, label: 'Renda extra', icon: Briefcase },
          ].map((tab) => {
            const Icon = tab.icon;
            const ativo = subAba === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => setSubAba(tab.id)}
                className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                style={{
                  backgroundColor: ativo ? 'var(--color-surface)' : 'transparent',
                  color: ativo ? 'var(--color-text)' : 'var(--color-text-secondary)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: SCENARIOS & 6-12 MONTH PROJECTION                            */}
      {/* =================================================================== */}
      {subAba === 'cenarios' && (
        <div className="space-y-4">
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-lg">Comparador de cenários</h2>
                <p className="text-xs sm:text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                  Teste cortes, ausência de renda incerta ou provisões sem alterar o seu plano base nem o saldo real.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHorizonteMeses(6)}
                  className="btn-base btn-sm"
                  style={{
                    backgroundColor:
                      horizonteMeses === 6 ? 'var(--color-brand-navy)' : 'var(--color-surface-muted)',
                    color: horizonteMeses === 6 ? '#FFFFFF' : 'var(--color-text)',
                  }}
                >
                  6 meses
                </button>
                <button
                  type="button"
                  onClick={() => setHorizonteMeses(12)}
                  className="btn-base btn-sm"
                  style={{
                    backgroundColor:
                      horizonteMeses === 12 ? 'var(--color-brand-navy)' : 'var(--color-surface-muted)',
                    color: horizonteMeses === 12 ? '#FFFFFF' : 'var(--color-text)',
                  }}
                >
                  12 meses
                </button>
              </div>
            </div>

            {/* Interactive Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <label className="surface-subtle p-3 flex items-start gap-2.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={simCortes}
                  onChange={(e) => setSimCortes(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">Metas de corte</strong>
                  Usa os tetos de teste nas despesas fora dos cartões.
                </span>
              </label>

              <label className="surface-subtle p-3 flex items-start gap-2.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={simAjuda}
                  onChange={(e) => setSimAjuda(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">Incluir ajuda mensal</strong>
                  Desligue para testar cenário sem renda incerta.
                </span>
              </label>

              <label className="surface-subtle p-3 flex items-start gap-2.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={simProvisao}
                  onChange={(e) => setSimProvisao(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">Provisão de teste</strong>
                  Separa {formatBRL(estado.planejamento.provisaoTesteMensalCentavos, { privacidade })}/mês p/ anuais.
                </span>
              </label>

              <label className="surface-subtle p-3 flex items-start gap-2.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={simRendaExtra}
                  onChange={(e) => setSimRendaExtra(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">Renda extra combinada</strong>
                  Soma serviços "combinados" (sem entrar no extrato real).
                </span>
              </label>

              <div className="surface-subtle p-3 text-xs space-y-1">
                <strong className="block text-sm">Hipótese das faturas</strong>
                <select
                  aria-label="Hipótese das faturas no calendário"
                  value={simHipotese}
                  onChange={(e) => setSimHipotese(e.target.value as 'prudente' | 'minima')}
                  className="input-field min-h-[34px] text-xs py-1"
                >
                  <option value="prudente">Prudente (reserva a conferir)</option>
                  <option value="minima">Mínima (só ausências confirmadas)</option>
                </select>
              </div>
            </div>

            {/* Side-by-side Delta KPIs */}
            {mesFocoBase && mesFocoAlt && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="surface-subtle p-3.5">
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    {formatarCompetenciaBR(mesFocoBase.competencia, true)} — Cenário Base
                  </p>
                  <p className="font-display font-bold text-xl mt-0.5">
                    <MoneyText value={mesFocoBase.resultadoMesCentavos} showSign colorize />
                  </p>
                  <button
                    type="button"
                    onClick={() => setModalExplicarMesAberto(true)}
                    className="text-[11px] font-semibold underline mt-1"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    Entender esse valor
                  </button>
                </div>
                <div className="surface-subtle p-3.5">
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    {formatarCompetenciaBR(mesFocoAlt.competencia, true)} — Cenário Simulado
                  </p>
                  <p className="font-display font-bold text-xl mt-0.5">
                    <MoneyText value={mesFocoAlt.resultadoMesCentavos} showSign colorize />
                  </p>
                </div>
                <div className="surface-subtle p-3.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      Diferença acumulada em {horizonteEfetivo} meses
                    </p>
                    <p className="font-display font-bold text-xl mt-0.5">
                      <MoneyText value={diferencaFimHorizonte} showSign colorize />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void ativarMetasNoPlano()}
                    className="btn-base btn-sm btn-primary shrink-0"
                  >
                    Ativar metas
                  </button>
                </div>
              </div>
            )}
          </Card>

          <AdvancedDisclosure
            titulo="Ver gráficos comparativos dos próximos meses (opcional)"
            subtitulo="Abra se quiser visualizar a evolução mês a mês e o gráfico cascata."
            rotuloOcultar="Ocultar gráficos"
          >
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <Card padding="lg" className="xl:col-span-7">
                <CashflowEvolutionChart
                  meses={projAlternativa.meses}
                  titulo={`Projeção de ${horizonteEfetivo} meses (Cenário simulado)`}
                />
              </Card>
              {mesFocoAlt && (
                <Card padding="lg" className="xl:col-span-5">
                  <CashWaterfallChart mes={mesFocoAlt} />
                </Card>
              )}
            </div>
          </AdvancedDisclosure>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: CATEGORY ENVELOPES (REALIZED VS PLANNED + "JÁ FOI PAGO")     */}
      {/* =================================================================== */}
      {subAba === 'envelopes' && (() => {
        const qtdRestantes = mesFocoEnvelopes.categoriasDetalhe.filter(
          (c) => c.restanteCentavos > 0,
        ).length;
        const qtdJaPagas = mesFocoEnvelopes.categoriasDetalhe.filter(
          (c) => c.jaPagoSemDebito,
        ).length;
        const totalRestanteCategorias = mesFocoEnvelopes.categoriasDetalhe.reduce(
          (acc, c) => acc + c.restanteCentavos,
          0,
        );

        return (
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-lg">
                  Orçamento fora dos cartões — {formatarCompetenciaBR(mesFocoEnvelopes.competencia)}
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Compras reais consomem o envelope sem somar duas vezes. Se já pagou alguma conta deste mês antes de hoje, toque em <strong>Já foi pago</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="text-right text-sm tabular-nums">
                  <span style={{ color: 'var(--color-text-muted)' }}>Falta pagar no mês: </span>
                  <strong><MoneyText value={totalRestanteCategorias} /></strong>
                </div>
                {qtdRestantes > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void atualizarEstado(
                        (atual) =>
                          marcarTodasCategoriasJaPagasNoMes(
                            atual,
                            mesFocoEnvelopes.competencia,
                            true,
                          ),
                        {
                          permitirDesfazer: true,
                          toast: {
                            tipo: 'sucesso',
                            titulo: `Todos os gastos de ${formatarCompetenciaBR(mesFocoEnvelopes.competencia, true)} marcados como já pagos`,
                            descricao: 'Seu saldo bancário atual não foi alterado.',
                          },
                        },
                      )
                    }
                    className="btn-base btn-sm btn-secondary"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Marcar todos pagos
                  </button>
                )}
                {qtdRestantes === 0 && qtdJaPagas > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      void atualizarEstado(
                        (atual) =>
                          marcarTodasCategoriasJaPagasNoMes(
                            atual,
                            mesFocoEnvelopes.competencia,
                            false,
                          ),
                        {
                          permitirDesfazer: true,
                          toast: {
                            tipo: 'info',
                            titulo: `Marcação de pagos removida em ${formatarCompetenciaBR(mesFocoEnvelopes.competencia, true)}`,
                          },
                        },
                      )
                    }
                    className="btn-base btn-sm btn-secondary"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Desmarcar todos
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCatEditId(undefined);
                    setCatNome('');
                    setCatBaseStr('');
                    setCatMetaStr('');
                    setCatDiaVenc('');
                    setCatEssencial(false);
                    setCatFlex(true);
                    setModalCat(true);
                  }}
                  className="btn-base btn-sm btn-primary"
                >
                  <Plus className="w-4 h-4" /> Nova categoria
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {mesFocoEnvelopes.categoriasDetalhe.map((cat) => {
                const original: CategoriaOrcamento | undefined = estado.categorias.find(
                  (c) => c.id === cat.categoriaId,
                );
                return (
                  <div key={cat.categoriaId} className="surface-subtle p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-sm">{cat.nome}</p>
                        <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                          {cat.jaPagoSemDebito ? (
                            <>
                              {cat.realizadoCentavos > 0 && (
                                <>Realizado: <MoneyText value={cat.realizadoCentavos} /> • </>
                              )}
                              Marcado como já pago fora do saldo • Planejado:{' '}
                              <MoneyText value={cat.planejadoCentavos} />
                            </>
                          ) : (
                            <>
                              Realizado: <MoneyText value={cat.realizadoCentavos} /> • Planejado:{' '}
                              <MoneyText value={cat.planejadoCentavos} />
                              {original && original.metaTesteCentavos < original.baseMensalCentavos && (
                                <> • Meta de corte: <MoneyText value={original.metaTesteCentavos} /></>
                              )}
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {cat.jaPagoSemDebito ? (
                          <Badge variant="positivo">Já pago</Badge>
                        ) : (
                          <Badge
                            variant={
                              cat.percentualConsumido > 100
                                ? 'critico'
                                : cat.percentualConsumido > 80
                                  ? 'atencao'
                                  : 'positivo'
                            }
                          >
                            Restam <MoneyText value={cat.restanteCentavos} />
                          </Badge>
                        )}
                        {original && (
                          <>
                            <button
                              type="button"
                              aria-label={`Editar categoria ${cat.nome}`}
                              onClick={() => {
                                setCatEditId(original.id);
                                setCatNome(original.nome);
                                setCatBaseStr(centavosParaInput(original.baseMensalCentavos));
                                setCatMetaStr(centavosParaInput(original.metaTesteCentavos));
                                setCatDiaVenc(original.diaVencimento?.toString() ?? '');
                                setCatEssencial(original.essencial);
                                setCatFlex(original.flexivelSemanal);
                                setModalCat(true);
                              }}
                              className="btn-base btn-sm btn-ghost"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Excluir categoria ${cat.nome}`}
                              onClick={() =>
                                void atualizarEstado(
                                  (atual) => excluirCategoriaOrcamento(atual, original.id),
                                  {
                                    permitirDesfazer: true,
                                    toast: { tipo: 'info', titulo: `Categoria "${cat.nome}" removida` },
                                  },
                                )
                              }
                              className="btn-base btn-sm btn-ghost"
                              style={{ color: 'var(--color-danger)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <ProgressBar
                      percent={cat.percentualConsumido}
                      label={`Consumo de ${cat.nome}`}
                      tone={
                        cat.jaPagoSemDebito
                          ? 'positivo'
                          : cat.percentualConsumido > 100
                            ? 'critico'
                            : cat.percentualConsumido > 80
                              ? 'atencao'
                              : 'primary'
                      }
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                      {cat.jaPagoSemDebito ? (
                        <button
                          type="button"
                          onClick={() =>
                            void atualizarEstado(
                              (atual) =>
                                marcarCategoriaJaPagaNoMes(
                                  atual,
                                  cat.categoriaId,
                                  mesFocoEnvelopes.competencia,
                                  false,
                                ),
                              {
                                permitirDesfazer: true,
                                toast: {
                                  tipo: 'info',
                                  titulo: `"${cat.nome}" voltou para pendente em ${formatarCompetenciaBR(mesFocoEnvelopes.competencia, true)}`,
                                },
                              },
                            )
                          }
                          className="btn-base btn-sm btn-ghost text-xs"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Desmarcar pago
                        </button>
                      ) : cat.restanteCentavos > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setCatMarcarPaga({
                              categoriaId: cat.categoriaId,
                              nome: cat.nome,
                              restanteCentavos: cat.restanteCentavos,
                              competencia: mesFocoEnvelopes.competencia,
                            });
                            setPagCatValStr(centavosParaInput(cat.restanteCentavos));
                            setPagCatContaId(
                              contasOperacionais[0]?.id ?? estado.contas[0]?.id ?? 'principal',
                            );
                          }}
                          className="btn-base btn-sm btn-secondary text-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Já foi pago
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })()}

      {subAba === 'envelopes' && <ProvableCutCalculator />}

      {/* =================================================================== */}
      {/* TAB 3: ANNUAL PROVISIONS & EMERGENCY RESERVE                        */}
      {/* =================================================================== */}
      {subAba === 'provisoes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card padding="lg" className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-display font-bold text-lg">Despesas anuais e provisões</h2>
                <GlossaryTooltip termoId="fixas-variaveis" />
              </div>
              <button
                type="button"
                onClick={() => setModalProv(true)}
                className="btn-base btn-sm btn-primary"
              >
                <Plus className="w-4 h-4" /> Nova provisão
              </button>
            </div>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Provisões separam dinheiro para um gasto futuro previsto (ex.: IPVA, revisão, seguro) e não se confundem com a reserva de imprevistos.
            </p>

            {estado.provisoes.length === 0 ? (
              <div className="surface-subtle p-6 text-center text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                Nenhuma despesa anual cadastrada ainda. Clique em "Nova provisão" para calcular quanto separar por salário.
              </div>
            ) : (
              <div className="space-y-3">
                {estado.provisoes.map((prov) => {
                  const salDisp = provSalariosMap[prov.id] ?? 3;
                  const calc = calcularProvisaoAnual(prov, salDisp);
                  return (
                    <div key={prov.id} className="surface-subtle p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-sm">{prov.nome}</p>
                            <Badge variant={prov.liquidada ? 'positivo' : 'projetado'}>
                              {prov.liquidada ? 'Liquidada' : `Vence ${formatarDataBR(prov.dataVencimento)}`}
                            </Badge>
                          </div>
                          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                            Guardado <MoneyText value={prov.reservadoCentavos} /> de{' '}
                            <MoneyText value={prov.custoEsperadoCentavos} />
                          </p>
                        </div>
                        {!prov.liquidada && (
                          <div className="text-right">
                            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                              {calc.necessarioAgoraCentavos > 0
                                ? 'Necessário agora'
                                : `Por salário (${salDisp} restante(s))`}
                            </p>
                            <p className="font-display font-bold text-base" style={{ color: 'var(--color-primary)' }}>
                              <MoneyText
                                value={
                                  calc.necessarioAgoraCentavos > 0
                                    ? calc.necessarioAgoraCentavos
                                    : calc.contribuicaoPorSalarioCentavos
                                }
                              />
                            </p>
                          </div>
                        )}
                      </div>

                      <ProgressBar
                        percent={calc.percentualConcluido}
                        label={`Provisão ${prov.nome}`}
                        tone={calc.percentualConcluido >= 100 ? 'positivo' : 'primary'}
                      />

                      {!prov.liquidada && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="text-xs flex flex-wrap items-center gap-2">
                            <label htmlFor={`prov-sal-${prov.id}`}>Salários até o vencimento:</label>
                            <IntegerInput
                              id={`prov-sal-${prov.id}`}
                              ariaLabel={`Salários até vencer ${prov.nome}`}
                              showStepper
                              min={0}
                              max={24}
                              value={salDisp}
                              fallbackValue={0}
                              onChange={(val) => {
                                if (val === null) return;
                                setProvSalariosMap((prev) => ({
                                  ...prev,
                                  [prov.id]: val,
                                }));
                              }}
                              className="w-[144px]"
                              inputClassName="min-h-[40px] py-1 text-sm"
                            />
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setProvAporteId(prov.id);
                                setProvAporteStr(centavosParaInput(calc.contribuicaoPorSalarioCentavos));
                              }}
                              className="btn-base btn-sm btn-secondary"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Aportar
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void atualizarEstado(
                                  (atual) =>
                                    pagarDespesaComProvisao(
                                      atual,
                                      prov.id,
                                      prov.custoEsperadoCentavos,
                                      atual.dataReferenciaHoje,
                                    ),
                                  {
                                    permitirDesfazer: true,
                                    toast: {
                                      tipo: 'sucesso',
                                      titulo: `${prov.nome} liquidada com provisão`,
                                      descricao: 'O pagamento consumiu o valor uma única vez e liberou a vinculação.',
                                    },
                                  },
                                )
                              }
                              className="btn-base btn-sm btn-primary"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Pagar usando provisão
                            </button>
                            <button
                              type="button"
                              aria-label={`Excluir provisão ${prov.nome}`}
                              onClick={() =>
                                void atualizarEstado(
                                  (atual) => excluirProvisaoAnual(atual, prov.id),
                                  {
                                    permitirDesfazer: true,
                                    toast: { tipo: 'info', titulo: `Provisão "${prov.nome}" excluída` },
                                  },
                                )
                              }
                              className="btn-base btn-sm btn-ghost"
                              style={{ color: 'var(--color-danger)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card padding="lg" className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg">Reserva para imprevistos</h2>
              <GlossaryTooltip termoId="reserva-emergencia" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="surface-subtle p-3">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Saldo na reserva
                </p>
                <p className="font-display font-bold text-lg mt-0.5">
                  <MoneyText value={saldos.saldoReservaSeparadaCentavos} />
                </p>
              </div>
              <div className="surface-subtle p-3 flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Meta inicial
                  </p>
                  <p className="font-display font-bold text-lg mt-0.5">
                    <MoneyText value={estado.planejamento.metaInicialReservaCentavos} />
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Editar meta inicial de reserva"
                  onClick={() => {
                    setMetaResStr(centavosParaInput(estado.planejamento.metaInicialReservaCentavos));
                    setModalMetaReserva(true);
                  }}
                  className="btn-base btn-sm btn-ghost"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Para movimentar dinheiro entre sua conta operacional e a reserva sem contar como gasto, use "Transferir entre contas" na aba {modoAssistente ? 'Minhas Contas' : 'Calendário'}.
            </p>

            {/* Safe 30-day reserve capacity & live deposit simulator (Alertas v1.0) */}
            <div className="surface-subtle p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold">Quanto cabe guardar agora (próximos 30 dias)</p>
                <strong
                  className="font-display text-sm tabular-nums"
                  style={{
                    color:
                      capReserva.valorCentavos && capReserva.valorCentavos > 0
                        ? 'var(--color-success)'
                        : 'var(--color-warning)',
                  }}
                >
                  {capReserva.valorCentavos !== null ? (
                    <MoneyText value={capReserva.valorCentavos} />
                  ) : (
                    'Conferir pendências'
                  )}
                </strong>
              </div>
              <MoneyInput
                label="Simular aporte na reserva (sem alterar saldo)"
                value={simAporteStr}
                onChange={(raw, c) => {
                  setSimAporteStr(raw);
                  setSimAporteC(c);
                }}
              />
              {alertasAporte.length > 0 ? (
                <div className="space-y-1.5">
                  {alertasAporte.map((al) => (
                    <p
                      key={al.chave}
                      className="text-xs leading-snug font-medium"
                      style={{
                        color: al.severidade === 'critico' ? 'var(--color-danger)' : 'var(--color-warning)',
                      }}
                    >
                      {mask(al.mensagem)}
                    </p>
                  ))}
                </div>
              ) : (
                simAporteC !== null &&
                simAporteC > 0 && (
                  <p className="text-xs font-medium" style={{ color: 'var(--color-success)' }}>
                    Este aporte cabe dentro da sua folga projetada para os próximos 30 dias.
                  </p>
                )
              )}
            </div>

            {/* Reserve Liquidity Positions */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                  Onde está sua reserva (liquidez)
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPosNome('');
                    setPosValorStr('');
                    setPosValorC(null);
                    setPosResgateDias('0');
                    setPosCarencia('');
                    setModalPosicao(true);
                  }}
                  className="btn-base btn-sm btn-secondary"
                >
                  <Plus className="w-3.5 h-3.5" /> Registrar posição
                </button>
              </div>
              {(estado.posicoesReserva ?? []).length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Opcional: cadastre onde sua reserva está aplicada (ex.: CDB liquidez diária, Tesouro Selic) para o assistente avisar se houver carência ou resgate demorado.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {(estado.posicoesReserva ?? []).map((pos) => (
                    <div
                      key={pos.id}
                      className="surface-subtle px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <strong className="block truncate">{pos.nome}</strong>
                        <span style={{ color: 'var(--color-text-muted)' }}>
                          Resgate: {pos.prazoResgateDias === 0 ? 'Imediato (D+0)' : `D+${pos.prazoResgateDias}`}
                          {pos.carenciaAte ? ` • Carência até ${formatarDataBR(pos.carenciaAte)}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <strong className="tabular-nums">
                          <MoneyText value={pos.valorCentavos} />
                        </strong>
                        <button
                          type="button"
                          aria-label={`Excluir posição ${pos.nome}`}
                          onClick={() =>
                            void atualizarEstado((atual) => excluirPosicaoReserva(atual, pos.id), {
                              permitirDesfazer: true,
                              toast: { tipo: 'info', titulo: 'Posição removida' },
                            })
                          }
                          className="btn-base btn-sm btn-ghost"
                          style={{ color: 'var(--color-danger)', minHeight: '30px', padding: '0 6px' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href={FONTES_OFICIAIS.tesouro_resgate.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] underline"
                  style={{ color: 'var(--color-info)' }}
                >
                  Tesouro Direto (resgate) <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={FONTES_OFICIAIS.fgc_cobertura.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] underline"
                  style={{ color: 'var(--color-info)' }}
                >
                  Garantia do FGC <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Timed Financial Goals */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                  <Target className="w-3.5 h-3.5" /> Metas com prazo
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setMfNome('');
                    setMfAlvoStr('');
                    setMfAlvoC(null);
                    setMfAtualStr('0,00');
                    setMfAtualC(0);
                    setMfDataAlvo('');
                    setMfPosicaoId('');
                    setModalMetaFin(true);
                  }}
                  className="btn-base btn-sm btn-secondary"
                >
                  <Plus className="w-3.5 h-3.5" /> Nova meta
                </button>
              </div>
              {(estado.metasFinanceiras ?? []).length > 0 && (
                <div className="space-y-2">
                  {(estado.metasFinanceiras ?? []).map((meta) => {
                    const pct =
                      meta.valorAlvoCentavos > 0
                        ? Math.min(100, Math.round((meta.valorAtualCentavos / meta.valorAlvoCentavos) * 100))
                        : 100;
                    return (
                      <div key={meta.id} className="surface-subtle p-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block truncate">{meta.nome}</strong>
                            <span style={{ color: 'var(--color-text-muted)' }}>
                              <MoneyText value={meta.valorAtualCentavos} /> de <MoneyText value={meta.valorAlvoCentavos} />
                              {meta.dataAlvo ? ` • Até ${formatarDataBR(meta.dataAlvo)}` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Excluir meta ${meta.nome}`}
                            onClick={() =>
                              void atualizarEstado((atual) => excluirMetaFinanceira(atual, meta.id), {
                                permitirDesfazer: true,
                                toast: { tipo: 'info', titulo: `Meta "${meta.nome}" excluída` },
                              })
                            }
                            className="btn-base btn-sm btn-ghost"
                            style={{ color: 'var(--color-danger)', minHeight: '30px', padding: '0 6px' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <ProgressBar percent={pct} label={meta.nome} tone={pct >= 100 ? 'positivo' : 'primary'} />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {estado.aportesReserva.length > 0 && (
              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                  Histórico de aportes e retiradas
                </p>
                {estado.aportesReserva.slice(0, 6).map((ap) => (
                  <div key={ap.id} className="flex justify-between text-xs py-1">
                    <span>
                      {formatarDataBR(ap.data)} — {ap.descricao}
                    </span>
                    <strong className="tabular-nums">
                      <MoneyText
                        value={ap.tipo === 'retirada' ? -ap.valorCentavos : ap.valorCentavos}
                        showSign
                        colorize
                      />
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4: EXTRA INCOME (TEST 14)                                       */}
      {/* =================================================================== */}
      {subAba === 'renda_extra' && (
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg">Renda extra e serviços</h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Acompanhe líquido estimado, ganho real por hora (incluindo preparo) e confirme apenas quando cair em conta.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalExtra(true)}
              className="btn-base btn-sm btn-primary"
            >
              <Plus className="w-4 h-4" /> Registrar serviço
            </button>
          </div>

          {estado.rendasExtras.length === 0 ? (
            <div className="surface-subtle p-6 text-center text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              Nenhum serviço extra registrado. Serviços em estado "ideia" ou "combinado" nunca alteram seu saldo real antes do pagamento.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {estado.rendasExtras.map((serv) => {
                const calc = calcularRendaExtra(serv);
                return (
                  <div key={serv.id} className="surface-subtle p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{serv.descricao}</p>
                        <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                          Bruto {formatBRL(calc.brutoCentavos, { privacidade })} • Custos/tributos {formatBRL(calc.custosTotaisCentavos, { privacidade })} • {serv.horasTotais}h totais
                        </p>
                      </div>
                      <Badge
                        variant={
                          serv.estado === 'recebido'
                            ? 'positivo'
                            : serv.estado === 'combinado'
                              ? 'info'
                              : 'neutro'
                        }
                      >
                        {serv.estado === 'recebido'
                          ? 'Recebido'
                          : serv.estado === 'combinado'
                            ? 'Combinado'
                            : 'Ideia'}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between text-sm pt-1 border-t" style={{ borderColor: 'var(--color-border)' }}>
                      <div>
                        <span className="text-xs block" style={{ color: 'var(--color-text-muted)' }}>
                          Líquido estimado
                        </span>
                        <strong className="font-display text-base">
                          <MoneyText value={calc.liquidoCentavos} />
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-xs block" style={{ color: 'var(--color-text-muted)' }}>
                          Ganho real por hora
                        </span>
                        <strong className="font-display text-base" style={{ color: 'var(--color-primary)' }}>
                          {calc.ganhoPorHoraCentavos !== null
                            ? `${formatBRL(calc.ganhoPorHoraCentavos, { privacidade })}/h`
                            : '—'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {serv.estado !== 'recebido' && (
                        <button
                          type="button"
                          onClick={() =>
                            void atualizarEstado(
                              (atual) =>
                                confirmarRecebimentoRendaExtra(
                                  atual,
                                  serv.id,
                                  atual.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
                                    atual.contas[0]?.id ??
                                    'principal',
                                  atual.dataReferenciaHoje,
                                ),
                              {
                                permitirDesfazer: true,
                                toast: {
                                  tipo: 'sucesso',
                                  titulo: 'Recebimento confirmado no extrato',
                                  descricao: `${formatBRL(calc.liquidoCentavos)} líquidos creditados na conta principal.`,
                                },
                              },
                            )
                          }
                          className="btn-base btn-sm btn-primary flex-1"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Confirmar recebimento no extrato
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Excluir serviço ${serv.descricao}`}
                        onClick={() =>
                          void atualizarEstado(
                            (atual) => excluirServicoRendaExtra(atual, serv.id),
                            {
                              permitirDesfazer: true,
                              toast: { tipo: 'info', titulo: `Serviço "${serv.descricao}" excluído` },
                            },
                          )
                        }
                        className="btn-base btn-sm btn-ghost shrink-0"
                        style={{ color: 'var(--color-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* =================================================================== */}
      {/* TAB 5: INVESTMENTS, 2-LAYER RESERVE & REAL ACCUMULATION (PDF CH.5-6)*/}
      {/* =================================================================== */}
      {subAba === 'investimentos' && <InvestmentsToolkit />}

      {/* Modal: Add/Edit Budget Category */}
      <Modal
        open={modalCat}
        onClose={() => setModalCat(false)}
        title={catEditId ? 'Editar categoria do orçamento' : 'Nova categoria pessoal'}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const baseC = parseBRLParaCentavos(catBaseStr);
            const metaC = parseBRLParaCentavos(catMetaStr);
            if (!catNome.trim() || baseC === null || baseC < 0) return;
            await atualizarEstado(
              (atual) =>
                adicionarOuEditarCategoria(atual, {
                  id: catEditId,
                  nome: catNome,
                  baseMensalCentavos: baseC,
                  metaTesteCentavos: metaC !== null && metaC >= 0 ? metaC : baseC,
                  diaVencimento: (() => {
                    const n = Number(catDiaVenc);
                    return catDiaVenc.trim() && Number.isInteger(n) && n >= 1
                      ? Math.min(31, n)
                      : null;
                  })(),
                  essencial: catEssencial,
                  flexivelSemanal: catFlex,
                }),
              { toast: { tipo: 'sucesso', titulo: 'Categoria salva no orçamento' } },
            );
            setModalCat(false);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="cat-nome" className="block text-sm font-medium mb-1">
              Nome da categoria
            </label>
            <input
              id="cat-nome"
              type="text"
              value={catNome}
              onChange={(e) => setCatNome(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Orçamento base mensal"
              value={catBaseStr}
              onChange={(raw) => setCatBaseStr(raw)}
            />
            <MoneyInput
              label="Meta de corte (cenário teste)"
              value={catMetaStr}
              onChange={(raw) => setCatMetaStr(raw)}
            />
          </div>
          <div>
            <label htmlFor="cat-dia" className="block text-xs font-semibold mb-1">
              Dia habitual de vencimento (opcional)
            </label>
            <input
              id="cat-dia"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              enterKeyHint="done"
              value={catDiaVenc}
              onChange={(e) => setCatDiaVenc(e.target.value.replace(/\D/g, '').slice(0, 2))}
              className="input-field tabular-nums"
            />
          </div>
          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={catEssencial}
                onChange={(e) => setCatEssencial(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)]"
              />
              Despesa essencial (protegida no cálculo diário)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={catFlex}
                onChange={(e) => setCatFlex(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)]"
              />
              Dividir em meta semanal (desmarque se você paga tudo de uma vez no mês)
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setModalCat(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar categoria
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Deposit into Annual Provision */}
      <Modal
        open={provAporteId !== null}
        onClose={() => setProvAporteId(null)}
        title="Registrar aporte na provisão"
        subtitle="Reserva parte do saldo para este vencimento futuro sem contabilizar como novo consumo."
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const val = parseBRLParaCentavos(provAporteStr);
            if (!provAporteId || !val || val <= 0) return;
            await atualizarEstado(
              (atual) => aportarNaProvisao(atual, provAporteId, val),
              {
                permitirDesfazer: true,
                toast: { tipo: 'sucesso', titulo: `Aporte de ${formatBRL(val)} reservado` },
              },
            );
            setProvAporteId(null);
          }}
          className="space-y-4"
        >
          <MoneyInput
            label="Valor a reservar nesta provisão"
            value={provAporteStr}
            onChange={(raw) => setProvAporteStr(raw)}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setProvAporteId(null)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Confirmar reserva
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Reserve Goal */}
      <Modal
        open={modalMetaReserva}
        onClose={() => setModalMetaReserva(false)}
        title="Meta intermediária de reserva"
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const val = parseBRLParaCentavos(metaResStr);
            if (val === null || val < 0) return;
            await atualizarEstado(
              (atual) => ({
                ...atual,
                planejamento: { ...atual.planejamento, metaInicialReservaCentavos: val },
              }),
              { toast: { tipo: 'sucesso', titulo: 'Meta de reserva atualizada' } },
            );
            setModalMetaReserva(false);
          }}
          className="space-y-4"
        >
          <MoneyInput
            label="Nova meta inicial de reserva"
            value={metaResStr}
            onChange={(raw) => setMetaResStr(raw)}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalMetaReserva(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar meta
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: New Annual Provision */}
      <Modal
        open={modalProv}
        onClose={() => setModalProv(false)}
        title="Nova provisão anual"
        subtitle="Divida despesas sazonais pelos salários anteriores ao vencimento."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!provNome.trim() || !provCustoC || provCustoC <= 0) return;
            await atualizarEstado(
              (atual) =>
                adicionarProvisaoAnual(atual, {
                  nome: provNome.trim(),
                  custoEsperadoCentavos: provCustoC,
                  reservadoCentavos: Math.max(0, provGuardC ?? 0),
                  dataVencimento: provVenc || null,
                  mesVencimento: provVenc ? provVenc.slice(0, 7) : null,
                  contaId:
                    atual.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
                    atual.contas[0]?.id ??
                    'principal',
                  categoriaId: null,
                  ativa: true,
                }),
              {
                toast: { tipo: 'sucesso', titulo: 'Provisão adicionada' },
              },
            );
            setModalProv(false);
            setProvNome('');
            setProvCustoStr('');
            setProvCustoC(null);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="pr-nome" className="block text-sm font-medium mb-1">
              Despesa anual ou sazonal
            </label>
            <input
              id="pr-nome"
              type="text"
              value={provNome}
              onChange={(e) => setProvNome(e.target.value)}
              placeholder="Ex.: IPVA, revisão do carro, seguro anual"
              className="input-field"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Custo esperado"
              value={provCustoStr}
              onChange={(raw, c) => {
                setProvCustoStr(raw);
                setProvCustoC(c);
              }}
            />
            <MoneyInput
              label="Valor já guardado"
              value={provGuardStr}
              onChange={(raw, c) => {
                setProvGuardStr(raw);
                setProvGuardC(c);
              }}
            />
          </div>
          <div>
            <label htmlFor="pr-venc" className="block text-sm font-medium mb-1">
              Data de vencimento (opcional)
            </label>
            <input
              id="pr-venc"
              type="date"
              value={provVenc}
              onChange={(e) => setProvVenc(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalProv(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar provisão
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: New Extra Income Service */}
      <Modal
        open={modalExtra}
        onClose={() => setModalExtra(false)}
        title="Registrar serviço de renda extra"
        subtitle="Inclua preparo e deslocamento nas horas totais para calcular seu ganho real por hora."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!exDesc.trim() || !exBrutoC || exBrutoC <= 0) return;
            await atualizarEstado(
              (atual) =>
                adicionarOuAtualizarRendaExtra(atual, {
                  descricao: exDesc.trim(),
                  valorCombinadoCentavos: exBrutoC,
                  custoDirectoCentavos: Math.max(0, exCustoC ?? 0),
                  provisaoTributosCentavos: Math.max(0, exTribC ?? 0),
                  taxaPlataformaCentavos: Math.max(0, exTaxaC ?? 0),
                  horasTotais: Math.max(0.5, Number(exHoras.replace(',', '.')) || 1),
                  dataPrevistaPagamento: exDataPrev || null,
                  dataRecebimento: null,
                  estado: exEstado,
                  custosJaRegistradosNoCaixa: false,
                  observacao: null,
                }),
              {
                toast: { tipo: 'sucesso', titulo: 'Serviço salvo em Renda Extra' },
              },
            );
            setModalExtra(false);
            setExDesc('');
            setExBrutoStr('');
            setExBrutoC(null);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="ex-desc" className="block text-sm font-medium mb-1">
              Serviço
            </label>
            <input
              id="ex-desc"
              type="text"
              value={exDesc}
              onChange={(e) => setExDesc(e.target.value)}
              placeholder="Ex.: Aulas particulares ou consultoria"
              className="input-field"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Valor combinado (bruto)"
              value={exBrutoStr}
              onChange={(raw, c) => {
                setExBrutoStr(raw);
                setExBrutoC(c);
              }}
            />
            <MoneyInput
              label="Custo direto"
              value={exCustoStr}
              onChange={(raw, c) => {
                setExCustoStr(raw);
                setExCustoC(c);
              }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Provisão de tributos"
              value={exTribStr}
              onChange={(raw, c) => {
                setExTribStr(raw);
                setExTribC(c);
              }}
            />
            <MoneyInput
              label="Taxa da plataforma"
              value={exTaxaStr}
              onChange={(raw, c) => {
                setExTaxaStr(raw);
                setExTaxaC(c);
              }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ex-h" className="block text-xs font-semibold mb-1">
                Horas totais
              </label>
              <input
                id="ex-h"
                type="number"
                inputMode="decimal"
                step="0.5"
                min={0.5}
                value={exHoras}
                onChange={(e) => setExHoras(e.target.value)}
                className="input-field tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ex-st" className="block text-xs font-semibold mb-1">
                Situação
              </label>
              <select
                id="ex-st"
                value={exEstado}
                onChange={(e) => setExEstado(e.target.value as EstadoRendaExtra)}
                className="input-field"
              >
                <option value="ideia">Ideia</option>
                <option value="combinado">Combinado</option>
              </select>
            </div>
            <div>
              <label htmlFor="ex-dt" className="block text-xs font-semibold mb-1">
                Previsão pagto.
              </label>
              <input
                id="ex-dt"
                type="date"
                value={exDataPrev}
                onChange={(e) => setExDataPrev(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalExtra(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar serviço
            </button>
          </div>
        </form>
      </Modal>
      {/* Modal: Register Reserve Liquidity Position */}
      <Modal
        open={modalPosicao}
        onClose={() => setModalPosicao(false)}
        title="Registrar onde está sua reserva"
        subtitle="Informe o prazo de resgate e eventual carência para o assistente avisar se a liquidez está adequada."
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!posNome.trim() || !posValorC || posValorC <= 0) return;
            await atualizarEstado(
              (atual) =>
                adicionarPosicaoReserva(atual, {
                  nome: posNome.trim(),
                  tipo: posNome.toLowerCase().includes('tesouro')
                    ? 'tesouro_selic'
                    : posNome.toLowerCase().includes('poup')
                      ? 'poupanca'
                      : 'cdb_liquidez_diaria',
                  valorCentavos: posValorC,
                  prazoResgateDias: Math.max(0, Number(posResgateDias) || 0),
                  carenciaAte: posCarencia || null,
                  dataVencimento: null,
                  elegivelFGC: !posNome.toLowerCase().includes('tesouro'),
                  observacao: null,
                }),
              { toast: { tipo: 'sucesso', titulo: 'Posição da reserva registrada' } },
            );
            setModalPosicao(false);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="pos-nome" className="block text-sm font-medium mb-1">
              Nome da aplicação
            </label>
            <input
              id="pos-nome"
              type="text"
              value={posNome}
              onChange={(e) => setPosNome(e.target.value)}
              placeholder="Ex.: CDB liquidez diária ou Tesouro Selic"
              className="input-field"
              required
            />
          </div>
          <MoneyInput
            label="Valor aplicado"
            value={posValorStr}
            onChange={(raw, c) => {
              setPosValorStr(raw);
              setPosValorC(c);
            }}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pos-dias" className="block text-xs font-semibold mb-1">
                Prazo de resgate (dias úteis)
              </label>
              <input
                id="pos-dias"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={posResgateDias}
                onChange={(e) => setPosResgateDias(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="input-field tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="pos-car" className="block text-xs font-semibold mb-1">
                Carência até (opcional)
              </label>
              <input
                id="pos-car"
                type="date"
                value={posCarencia}
                onChange={(e) => setPosCarencia(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setModalPosicao(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar posição
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Register Timed Financial Goal */}
      <Modal
        open={modalMetaFin}
        onClose={() => setModalMetaFin(false)}
        title="Nova meta financeira com prazo"
        subtitle="O assistente avisa se o prazo pedir mais do que cabe por mês ou se a aplicação escolhida vencer depois da meta."
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!mfNome.trim() || !mfAlvoC || mfAlvoC <= 0) return;
            await atualizarEstado(
              (atual) =>
                adicionarMetaFinanceira(atual, {
                  nome: mfNome.trim(),
                  valorAlvoCentavos: mfAlvoC,
                  valorAtualCentavos: Math.max(0, mfAtualC ?? 0),
                  dataAlvo: mfDataAlvo || null,
                  posicaoVinculadaId: mfPosicaoId || null,
                  finalidade: 'curto_prazo',
                }),
              { toast: { tipo: 'sucesso', titulo: 'Meta financeira adicionada' } },
            );
            setModalMetaFin(false);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="mf-nome" className="block text-sm font-medium mb-1">
              Objetivo
            </label>
            <input
              id="mf-nome"
              type="text"
              value={mfNome}
              onChange={(e) => setMfNome(e.target.value)}
              placeholder="Ex.: Viagem, revisão do carro, curso"
              className="input-field"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Valor da meta"
              value={mfAlvoStr}
              onChange={(raw, c) => {
                setMfAlvoStr(raw);
                setMfAlvoC(c);
              }}
            />
            <MoneyInput
              label="Já acumulado"
              value={mfAtualStr}
              onChange={(raw, c) => {
                setMfAtualStr(raw);
                setMfAtualC(c);
              }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="mf-data" className="block text-xs font-semibold mb-1">
                Data-alvo (opcional)
              </label>
              <input
                id="mf-data"
                type="date"
                value={mfDataAlvo}
                onChange={(e) => setMfDataAlvo(e.target.value)}
                className="input-field"
              />
            </div>
            {(estado.posicoesReserva ?? []).length > 0 && (
              <div>
                <label htmlFor="mf-pos" className="block text-xs font-semibold mb-1">
                  Aplicação vinculada
                </label>
                <select
                  id="mf-pos"
                  value={mfPosicaoId}
                  onChange={(e) => setMfPosicaoId(e.target.value)}
                  className="input-field text-sm"
                >
                  <option value="">Nenhuma</option>
                  {(estado.posicoesReserva ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setModalMetaFin(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar meta
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Mark Monthly Category as Already Paid (Without Double-Debiting OR Deducting Today) */}
      <Modal
        open={catMarcarPaga !== null}
        onClose={() => setCatMarcarPaga(null)}
        title={
          catMarcarPaga
            ? `Marcar "${catMarcarPaga.nome}" como pago`
            : 'Marcar gasto como pago'
        }
        subtitle={
          catMarcarPaga
            ? `Escolha se esse gasto de ${formatarCompetenciaBR(catMarcarPaga.competencia, true)} já tinha saído do saldo que você informou no banco ou se você pagou agora.`
            : undefined
        }
        maxWidth="sm"
      >
        {catMarcarPaga && (
          <div className="space-y-4">
            <div className="surface-subtle p-3.5 rounded-xl space-y-2.5">
              <p className="text-sm font-semibold">
                Opção 1 (mais comum): já saiu da sua conta antes de hoje
              </p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Zera o que falta pagar em {formatarCompetenciaBR(catMarcarPaga.competencia, true)} <strong>sem mexer no seu saldo atual em conta</strong> (não desconta duas vezes). Os próximos meses continuam normais.
              </p>
              <button
                type="button"
                onClick={async () => {
                  const alvo = catMarcarPaga;
                  await atualizarEstado(
                    (atual) =>
                      marcarCategoriaJaPagaNoMes(atual, alvo.categoriaId, alvo.competencia, true),
                    {
                      permitirDesfazer: true,
                      toast: {
                        tipo: 'sucesso',
                        titulo: `"${alvo.nome}" marcado como já pago`,
                        descricao: `Zerado em ${formatarCompetenciaBR(alvo.competencia, true)} sem descontar do saldo atual.`,
                      },
                    },
                  );
                  setCatMarcarPaga(null);
                }}
                className="btn-base btn-primary w-full"
              >
                <CheckCircle2 className="w-4 h-4" />
                Já estava pago (não descontar do saldo de hoje)
              </button>
            </div>

            <div className="surface-subtle p-3.5 rounded-xl space-y-3">
              <p className="text-sm font-semibold">
                Opção 2: acabei de pagar agora (descontar do meu saldo atual)
              </p>
              <MoneyInput
                label="Valor pago agora (R$)"
                value={pagCatValStr}
                onChange={(raw) => setPagCatValStr(raw)}
              />
              {contasOperacionais.length > 1 && (
                <div>
                  <label htmlFor="pag-cat-conta" className="block text-xs font-semibold mb-1">
                    Conta usada no pagamento
                  </label>
                  <select
                    id="pag-cat-conta"
                    value={pagCatContaId}
                    onChange={(e) => setPagCatContaId(e.target.value)}
                    className="input-field text-sm"
                  >
                    {contasOperacionais.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={async () => {
                  const alvo = catMarcarPaga;
                  const val = parseBRLParaCentavos(pagCatValStr);
                  if (!val || val <= 0) return;
                  await atualizarEstado(
                    (atual) =>
                      registrarMovimentoCaixa(atual, {
                        tipo: 'saida',
                        descricao: alvo.nome,
                        contaId: pagCatContaId,
                        categoriaId: alvo.categoriaId,
                        meioPagamento: 'pix',
                        estadoInicial: 'confirmado',
                        valorCentavos: val,
                        data: atual.dataReferenciaHoje,
                        mesFinanciado: alvo.competencia,
                        essencial:
                          atual.categorias.find((c) => c.id === alvo.categoriaId)?.essencial ??
                          false,
                      }).estado,
                    {
                      permitirDesfazer: true,
                      toast: {
                        tipo: 'sucesso',
                        titulo: `Pagamento de "${alvo.nome}" registrado`,
                        descricao: `Descontado ${formatBRL(val)} do saldo da conta.`,
                      },
                    },
                  );
                  setCatMarcarPaga(null);
                }}
                className="btn-base btn-secondary w-full"
              >
                Paguei agora (descontar do saldo atual)
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: "Entender esse valor" — Monthly Forecast Breakdown */}
      <MonthForecastBreakdownModal
        open={modalExplicarMesAberto}
        onClose={() => setModalExplicarMesAberto(false)}
        mes={mesFocoBase ?? mesFocoEnvelopes}
      />
    </div>
  );
};
