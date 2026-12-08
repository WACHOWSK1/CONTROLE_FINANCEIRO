import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Edit3,
  PiggyBank,
  Plus,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularProjecaoMultiMeses,
  calcularProvisaoAnual,
  calcularRendaExtra,
  calcularSaldosContas,
} from '../domain/cashflow';
import {
  adicionarOuAtualizarRendaExtra,
  adicionarOuEditarCategoria,
  adicionarProvisaoAnual,
  aportarNaProvisao,
  confirmarRecebimentoRendaExtra,
  pagarDespesaComProvisao,
} from '../domain/actions';
import { formatarCompetenciaBR, formatarDataBR } from '../domain/date';
import { centavosParaInput, formatBRL, parseBRLParaCentavos } from '../domain/money';
import type { CategoriaOrcamento, Centavos, EstadoRendaExtra } from '../domain/types';
import {
  Badge,
  Card,
  GlossaryTooltip,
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

export const PlanoPage: React.FC = () => {
  const { estado, competenciaSelecionada, atualizarEstado } = useApp();
  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;

  const [subAba, setSubAba] = useState<'cenarios' | 'envelopes' | 'provisoes' | 'renda_extra'>(
    'cenarios',
  );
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

  const [provAporteId, setProvAporteId] = useState<string | null>(null);
  const [provAporteStr, setProvAporteStr] = useState('');

  const [modalMetaReserva, setModalMetaReserva] = useState(false);
  const [metaResStr, setMetaResStr] = useState('');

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

  const projBase = useMemo(
    () => calcularProjecaoMultiMeses(estado, horizonteMeses),
    [estado, horizonteMeses],
  );

  const projAlternativa = useMemo(
    () =>
      calcularProjecaoMultiMeses(estado, horizonteMeses, {
        usarMetasCorte: simCortes,
        incluirAjudaMensal: simAjuda,
        provisaoTesteAtiva: simProvisao,
        hipoteseFatura: simHipotese,
        incluirRendaExtraCombinada: simRendaExtra,
      }),
    [estado, horizonteMeses, simCortes, simAjuda, simProvisao, simHipotese, simRendaExtra],
  );

  const mesFocoBase =
    projBase.meses.find((m) => m.competencia === competenciaSelecionada) ?? projBase.meses[0];
  const mesFocoAlt =
    projAlternativa.meses.find((m) => m.competencia === competenciaSelecionada) ??
    projAlternativa.meses[0];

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
            ? mesFocoBase.incompleto
              ? `Ainda faltam dados para fechar a conta de ${formatarCompetenciaBR(mesFocoBase.competencia, true)}.`
              : mesFocoBase.resultadoMesCentavos < 0
                ? `Em ${formatarCompetenciaBR(mesFocoBase.competencia, true)}, estão faltando ${formatBRL(Math.abs(mesFocoBase.resultadoMesCentavos))}.`
                : `Em ${formatarCompetenciaBR(mesFocoBase.competencia, true)}, deve sobrar ${formatBRL(mesFocoBase.resultadoMesCentavos)}.`
            : 'Veja como ficam seus próximos meses'
        }
        resumo="Aqui você testa ideias (como cortar gastos ou ver o que acontece sem uma ajuda mensal) sem mexer no seu saldo real. Nada muda de verdade até você clicar em 'Ativar metas'."
        dicaEvitar="Não conte com dinheiro incerto para pagar contas essenciais — experimente desmarcar 'Incluir ajuda mensal' para testar sua segurança."
      />

      {/* Sub-navigation tabs (clean 2x2 grid on Android 360px, inline on sm+) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl gap-1"
          style={{ backgroundColor: 'var(--color-surface-muted)' }}
          role="tablist"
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
                className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
                style={{
                  backgroundColor: ativo ? 'var(--color-surface)' : 'transparent',
                  color: ativo ? 'var(--color-text)' : 'var(--color-text-secondary)',
                }}
              >
                <Icon className="w-4 h-4" />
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
                  Separa {formatBRL(estado.planejamento.provisaoTesteMensalCentavos)}/mês p/ anuais.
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
                      Diferença acumulada em {horizonteMeses} meses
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
                  titulo={`Projeção de ${horizonteMeses} meses (Cenário simulado)`}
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
      {/* TAB 2: CATEGORY ENVELOPES (REALIZED VS PLANNED)                     */}
      {/* =================================================================== */}
      {subAba === 'envelopes' && mesFocoBase && (
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg">
                Orçamento fora dos cartões — {formatarCompetenciaBR(mesFocoBase.competencia)}
              </h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Compras reais consomem o envelope da categoria sem somar duas vezes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-right text-sm tabular-nums">
                <span style={{ color: 'var(--color-text-muted)' }}>Total planejado: </span>
                <strong><MoneyText value={mesFocoBase.despesasForaCartoesPrevistasCentavos} /></strong>
              </div>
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
            {mesFocoBase.categoriasDetalhe.map((cat) => {
              const original: CategoriaOrcamento | undefined = estado.categorias.find(
                (c) => c.id === cat.categoriaId,
              );
              return (
                <div key={cat.categoriaId} className="surface-subtle p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm">{cat.nome}</p>
                      <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        Realizado: <MoneyText value={cat.realizadoCentavos} /> • Planejado:{' '}
                        <MoneyText value={cat.planejadoCentavos} />
                        {original && original.metaTesteCentavos < original.baseMensalCentavos && (
                          <> • Meta de corte: <MoneyText value={original.metaTesteCentavos} /></>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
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
                      {original && (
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
                      )}
                    </div>
                  </div>
                  <ProgressBar
                    percent={cat.percentualConsumido}
                    label={`Consumo de ${cat.nome}`}
                    tone={
                      cat.percentualConsumido > 100
                        ? 'critico'
                        : cat.percentualConsumido > 80
                          ? 'atencao'
                          : 'primary'
                    }
                  />
                </div>
              );
            })}
          </div>
        </Card>
      )}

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
                          <label className="text-xs flex items-center gap-2">
                            Salários até o vencimento:
                            <input
                              type="number"
                              min={0}
                              max={24}
                              value={salDisp}
                              onChange={(e) =>
                                setProvSalariosMap((prev) => ({
                                  ...prev,
                                  [prov.id]: Math.max(0, Number(e.target.value)),
                                }))
                              }
                              className="input-field min-h-[32px] w-16 text-xs py-1 text-center"
                            />
                          </label>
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
              Para movimentar dinheiro entre sua conta operacional e a reserva sem contar como gasto, use "Transferir entre contas" na aba Calendário.
            </p>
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
                          Bruto {formatBRL(calc.brutoCentavos)} • Custos/tributos {formatBRL(calc.custosTotaisCentavos)} • {serv.horasTotais}h totais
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
                            ? `${formatBRL(calc.ganhoPorHoraCentavos)}/h`
                            : '—'}
                        </strong>
                      </div>
                    </div>

                    {serv.estado !== 'recebido' && (
                      <button
                        type="button"
                        onClick={() =>
                          void atualizarEstado(
                            (atual) =>
                              confirmarRecebimentoRendaExtra(
                                atual,
                                serv.id,
                                atual.contas[0]?.id ?? 'principal',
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
                        className="btn-base btn-sm btn-primary w-full"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Confirmar recebimento no extrato
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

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
                  diaVencimento: catDiaVenc ? Math.max(1, Math.min(31, Number(catDiaVenc))) : null,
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
              type="number"
              min={1}
              max={31}
              value={catDiaVenc}
              onChange={(e) => setCatDiaVenc(e.target.value)}
              className="input-field"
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
              Categoria flexível com sugestão semanal (7 dias)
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
                  contaId: atual.contas[0]?.id ?? 'principal',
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
                  horasTotais: Math.max(0.5, Number(exHoras) || 1),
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
                step="0.5"
                min={0.5}
                value={exHoras}
                onChange={(e) => setExHoras(e.target.value)}
                className="input-field"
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
    </div>
  );
};
