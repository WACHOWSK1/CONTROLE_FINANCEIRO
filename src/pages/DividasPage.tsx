import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  ExternalLink,
  FileText,
  Landmark,
  Plus,
  Scale,
  Trash2,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  compararPropostasConsignado,
  simularEmprestimoPrice,
  simularFolhaComNovaParcela,
} from '../domain/loans';
import { calcularSaldosContas } from '../domain/cashflow';
import { avaliarAlertasSimulacaoDivida } from '../domain/alerts';
import {
  adicionarPropostaConsignado,
  cadastrarEmprestimoConsignado,
  excluirConsignado,
  registrarDDC,
  removerDDC,
  removerPropostaConsignado,
} from '../domain/actions';
import { formatarDataBR } from '../domain/date';
import { centavosParaInput, formatBP, formatBRL, mascararTextoSePrivado, parsePercentualBR } from '../domain/money';
import type { Centavos } from '../domain/types';
import {
  AlertBanner,
  Badge,
  Card,
  EmptyState,
  GlossaryTooltip,
  Modal,
  MoneyInput,
  MoneyText,
} from '../components/ui/Primitives';
import { DebtPayoffChart } from '../components/charts/FinancialCharts';
import { AdvancedDisclosure, AssistantPageGuide } from '../components/ui/AssistantPageGuide';
import { DebtGuidanceToolkit } from '../components/debt/DebtGuidanceToolkit';

export const DividasPage: React.FC = () => {
  const { estado, atualizarEstado, privacidade, subAbaAlvo, consumirSubAbaAlvo } = useApp();
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);

  useEffect(() => {
    if (subAbaAlvo === 'ferramentas') {
      consumirSubAbaAlvo();
      const el = document.getElementById('ferramentas-dividas');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [subAbaAlvo, consumirSubAbaAlvo]);
  const [confirmarExcluirEmp, setConfirmarExcluirEmp] = useState(false);
  const contrato = estado.consignado;
  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);

  // Payroll installment simulation (Test 4 — never changes real statement!)
  const [parcelaSimStr, setParcelaSimStr] = useState(() =>
    contrato ? centavosParaInput(Math.max(0, contrato.parcelaCentavos - 5000)) : '600,00',
  );
  const [parcelaSimC, setParcelaSimC] = useState<Centavos | null>(() =>
    contrato ? Math.max(0, contrato.parcelaCentavos - 5000) : 60000,
  );

  // Price Simulator (strictly separates real DDC vs didactic hypothetical mode — Test 15!)
  const temDDC = Boolean(
    contrato && contrato.saldoQuitacaoCentavos !== null && contrato.prazoRestanteMeses !== null,
  );
  const [simSaldoStr, setSimSaldoStr] = useState(() =>
    temDDC && contrato?.saldoQuitacaoCentavos
      ? centavosParaInput(contrato.saldoQuitacaoCentavos)
      : '1.200,00',
  );
  const [simSaldoC, setSimSaldoC] = useState<Centavos | null>(() =>
    temDDC && contrato?.saldoQuitacaoCentavos ? contrato.saldoQuitacaoCentavos : 120000,
  );
  const [simTaxaPct, setSimTaxaPct] = useState(() =>
    contrato && contrato.jurosMensaisBp !== null && contrato.jurosMensaisBp > 0
      ? (contrato.jurosMensaisBp / 100).toFixed(2).replace('.', ',')
      : '1,00',
  );
  const [simPrazo, setSimPrazo] = useState(() =>
    temDDC && contrato?.prazoRestanteMeses ? String(contrato.prazoRestanteMeses) : '12',
  );

  // Sync Price simulator inputs automatically whenever a real DDC is registered/updated
  useEffect(() => {
    if (contrato && contrato.saldoQuitacaoCentavos !== null && contrato.prazoRestanteMeses !== null) {
      setSimSaldoStr(centavosParaInput(contrato.saldoQuitacaoCentavos));
      setSimSaldoC(contrato.saldoQuitacaoCentavos);
      setSimPrazo(String(contrato.prazoRestanteMeses));
      if (contrato.jurosMensaisBp !== null && contrato.jurosMensaisBp > 0) {
        setSimTaxaPct((contrato.jurosMensaisBp / 100).toFixed(2).replace('.', ','));
      }
    }
  }, [contrato?.saldoQuitacaoCentavos, contrato?.prazoRestanteMeses, contrato?.jurosMensaisBp]);
  const [simExtraStr, setSimExtraStr] = useState('50,00');
  const [simExtraC, setSimExtraC] = useState<Centavos | null>(5000);
  const [simMesInicioExtra, setSimMesInicioExtra] = useState('1');
  const [simMesesPausaStr, setSimMesesPausaStr] = useState('');
  const [simModoAmort, setSimModoAmort] = useState<'prazo' | 'prestacao'>('prazo');

  // Modal: Register Manual Loan when none exists
  const [modalNovoEmp, setModalNovoEmp] = useState(false);
  const [empCredor, setEmpCredor] = useState('');
  const [empParcelaStr, setEmpParcelaStr] = useState('');
  const [empParcelaC, setEmpParcelaC] = useState<Centavos | null>(null);
  const [empPrazo, setEmpPrazo] = useState('48');
  const [empJurosPct, setEmpJurosPct] = useState('1,80');
  const [empCetAnualPct, setEmpCetAnualPct] = useState('24,00');

  // Modals: Register DDC & Register Proposal
  const [modalDDC, setModalDDC] = useState(false);
  const [ddcData, setDdcData] = useState(estado.dataReferenciaHoje);
  const [ddcSaldoStr, setDdcSaldoStr] = useState('');
  const [ddcSaldoC, setDdcSaldoC] = useState<Centavos | null>(null);
  const [ddcPrazo, setDdcPrazo] = useState('');
  const [ddcSistema, setDdcSistema] = useState<'price' | 'sac' | 'outro'>('price');

  const [modalProp, setModalProp] = useState(false);
  const [propInst, setPropInst] = useState('');
  const [propTipo, setPropTipo] = useState<'portabilidade' | 'contraproposta'>('portabilidade');
  const [propParcelaStr, setPropParcelaStr] = useState('');
  const [propParcelaC, setPropParcelaC] = useState<Centavos | null>(null);
  const [propPrazo, setPropPrazo] = useState('');
  const [propCetAnual, setPropCetAnual] = useState('');
  const [propCustosParteStr, setPropCustosParteStr] = useState('0,00');
  const [propCustosParteC, setPropCustosParteC] = useState<Centavos | null>(0);
  const [propTroco, setPropTroco] = useState(false);
  const [propMesmaMod, setPropMesmaMod] = useState(true);
  const [propDiferida, setPropDiferida] = useState(false);

  const simFolha = useMemo(() => {
    if (!estado.folha || !contrato || parcelaSimC === null) return null;
    return simularFolhaComNovaParcela(estado.folha, contrato.parcelaCentavos, parcelaSimC);
  }, [estado.folha, contrato, parcelaSimC]);

  const taxaBp = useMemo(() => {
    const num = Number(simTaxaPct.replace(',', '.'));
    return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
  }, [simTaxaPct]);

  const simBasePrice = useMemo(
    () =>
      simularEmprestimoPrice(
        Math.max(100, simSaldoC ?? 120000),
        taxaBp,
        Math.max(1, Math.min(360, Number(simPrazo) || 12)),
      ),
    [simSaldoC, taxaBp, simPrazo],
  );

  const mesesPausaExtra = useMemo(
    () =>
      simMesesPausaStr
        .split(/[,;\s]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1),
    [simMesesPausaStr],
  );

  const simComExtraPrice = useMemo(
    () =>
      simularEmprestimoPrice(
        Math.max(100, simSaldoC ?? 120000),
        taxaBp,
        Math.max(1, Math.min(360, Number(simPrazo) || 12)),
        {
          extraMensalCentavos: Math.max(0, simExtraC ?? 0),
          mesInicioExtra: Math.max(1, Math.min(360, Number(simMesInicioExtra) || 1)),
          mesesPausaExtra,
          modoAmortizacao: simModoAmort,
        },
      ),
    [simSaldoC, taxaBp, simPrazo, simExtraC, simMesInicioExtra, mesesPausaExtra, simModoAmort],
  );

  const comparacoes = useMemo(() => {
    if (!contrato) return [];
    return compararPropostasConsignado(contrato, contrato.propostas);
  }, [contrato]);

  const alertasDivida = useMemo(
    () =>
      avaliarAlertasSimulacaoDivida(estado, {
        extraMensalSimuladoCentavos: Math.max(0, simExtraC ?? 0),
        propostaEmFoco: contrato?.propostas[0] ?? null,
      }),
    [estado, simExtraC, contrato],
  );

  // Safety warning if voluntary extra amortization threatens reserve floor or negative cash
  const alertaCaixaAmortizacao =
    (simExtraC ?? 0) > 0 &&
    (saldos.saldoOperacionalRealCentavos < 0 ||
      saldos.saldoReservaSeparadaCentavos < estado.planejamento.metaInicialReservaCentavos);

  return (
    <div className="space-y-5">
      <AssistantPageGuide
        selo="Assistente • Empréstimo"
        tom={!contrato ? 'padrao' : !temDDC ? 'atencao' : 'positivo'}
        titulo={
          !contrato
            ? 'Nenhum empréstimo cadastrado por enquanto.'
            : !temDDC
              ? `Seu empréstimo (${contrato.credor}) desconta ${formatBRL(contrato.parcelaCentavos)}/mês — próximo passo: pedir o DDC gratuito.`
              : `Empréstimo com ${contrato.credor}: saldo oficial de ${formatBRL(contrato.saldoQuitacaoCentavos)} registrado.`
        }
        resumo={
          !contrato
            ? 'Se você tiver um empréstimo consignado ou parcelamento bancário, cadastre aqui para acompanhar e testar se vale a pena trocar por juros menores.'
            : !temDDC
              ? 'O DDC é um resumo gratuito que o banco é obrigado a entregar. Com ele em mãos, você consegue comparar ofertas de outros bancos para tentar reduzir sua parcela mensal.'
              : 'Agora você pode cadastrar contrapropostas ou ofertas de portabilidade abaixo para ver, sem pegadinhas, qual realmente faz você pagar menos.'
        }
        dicaEvitar={
          saldos.saldoOperacionalRealCentavos < 0 ||
          saldos.saldoReservaSeparadaCentavos < estado.planejamento.metaInicialReservaCentavos
            ? 'Não use sobras para adiantar parcelas do empréstimo antes de zerar a conta negativa e montar sua reserva inicial.'
            : 'Não aceite uma parcela menor que alonga muito o prazo sem comparar o total final em reais.'
        }
        acaoPrincipal={
          !contrato
            ? { rotulo: 'Cadastrar empréstimo', onClick: () => setModalNovoEmp(true) }
            : !temDDC
              ? { rotulo: 'Informar DDC do banco', onClick: () => setModalDDC(true) }
              : { rotulo: 'Comparar proposta de banco', onClick: () => setModalProp(true) }
        }
      />

      {!contrato ? (
        <EmptyState
          icon={<Landmark className="w-7 h-7" />}
          title="Nenhum empréstimo ou consignado cadastrado"
          description="Cadastre seu contrato para acompanhar prestações, histórico de DDC e comparar propostas, ou use o simulador didático Price abaixo."
          action={
            <button
              type="button"
              onClick={() => setModalNovoEmp(true)}
              className="btn-base btn-primary"
            >
              <Plus className="w-4 h-4" /> Cadastrar empréstimo
            </button>
          }
        />
      ) : (
        <>
          {/* Payroll vs Bank Reconciliation Alert when first installment compensation is pending */}
          {!contrato.pendenciaConciliacaoResolvida && contrato.proximoVencimentoExibido && (
            <AlertBanner
              severity="atencao"
              title={`Conferir parcela ${contrato.parcelaIndicadaEmFolha ?? 1}/${contrato.prazoOriginalMeses ?? '?'} do consignado (${contrato.credor})`}
              description={`A folha já retém ${formatBRL(contrato.parcelaCentavos)}, mas o banco exibe vencimento em ${formatarDataBR(contrato.proximoVencimentoExibido)}. Confirme se houve repasse para evitar débito duplicado em conta.`}
              action={
                <button
                  type="button"
                  onClick={() =>
                    void atualizarEstado(
                      (atual) =>
                        atual.consignado
                          ? {
                              ...atual,
                              consignado: {
                                ...atual.consignado,
                                primeiraParcelaCompensada: true,
                                pendenciaConciliacaoResolvida: true,
                              },
                            }
                          : atual,
                      {
                        toast: {
                          tipo: 'sucesso',
                          titulo: 'Parcela conciliada com o banco',
                        },
                      },
                    )
                  }
                  className="btn-base btn-sm btn-secondary"
                >
                  Marcar como compensada
                </button>
              }
            />
          )}

          {/* Contract Overview & DDC Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card padding="lg" className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display font-bold text-xl">{contrato.credor}</h2>
                    <Badge variant="info">Consignado em folha</Badge>
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    Contratado em {formatarDataBR(contrato.contratadoEm)} • Prazo original:{' '}
                    {contrato.prazoOriginalMeses ?? '—'} meses
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalDDC(true)}
                    className="btn-base btn-sm btn-primary"
                  >
                    <FileText className="w-4 h-4" />
                    Registrar DDC
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmarExcluirEmp(true)}
                    className="btn-base btn-sm btn-ghost"
                    style={{ color: 'var(--color-danger)' }}
                    aria-label={`Excluir empréstimo ${contrato.credor}`}
                  >
                    <Trash2 className="w-4 h-4" />
                    Excluir
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="surface-subtle p-3">
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Prestação obrigatória
                  </p>
                  <p className="font-display font-bold text-lg mt-0.5">
                    <MoneyText value={contrato.parcelaCentavos} />
                  </p>
                </div>
                <div className="surface-subtle p-3">
                  <p className="text-xs flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                    Saldo oficial (DDC)
                    <GlossaryTooltip termoId="saldo-devedor" />
                  </p>
                  <p className="font-display font-bold text-lg mt-0.5">
                    {contrato.saldoQuitacaoCentavos !== null ? (
                      <MoneyText value={contrato.saldoQuitacaoCentavos} />
                    ) : (
                      <span className="text-sm" style={{ color: 'var(--color-warning)' }}>
                        A informar
                      </span>
                    )}
                  </p>
                </div>
                <div className="surface-subtle p-3">
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Juros mensais
                  </p>
                  <p className="font-display font-bold text-lg mt-0.5 tabular-nums">
                    {formatBP(contrato.jurosMensaisBp, 'a.m.')}
                  </p>
                </div>
                <div className="surface-subtle p-3">
                  <p className="text-xs flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                    CET anual
                    <GlossaryTooltip termoId="cet" />
                  </p>
                  <p className="font-display font-bold text-lg mt-0.5 tabular-nums">
                    {formatBP(contrato.cetAnualBp, 'a.a.')}
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                <strong>Regra da folha:</strong> no modo salário líquido creditado, a parcela já está descontada antes do crédito em conta e não é subtraída uma segunda vez do seu caixa. O <strong>CET (Custo Efetivo Total)</strong> inclui juros, IOF e encargos, servindo para comparar propostas — não substitui a taxa contratual no cronograma.
              </p>

              {contrato.ddcs.length > 0 && (
                <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--color-border)' }}>
                  <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                    Histórico de DDCs registrados
                  </p>
                  {contrato.ddcs.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 text-xs py-1">
                      <span>
                        Data-base {formatarDataBR(d.dataBase)} • {d.prazoRestanteMeses} meses ({d.sistemaAmortizacao.toUpperCase()})
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <strong className="tabular-nums">
                          <MoneyText value={d.saldoQuitacaoCentavos} />
                        </strong>
                        <button
                          type="button"
                          aria-label={`Remover DDC de ${formatarDataBR(d.dataBase)}`}
                          onClick={() =>
                            void atualizarEstado((atual) => removerDDC(atual, d.id), {
                              permitirDesfazer: true,
                              toast: { tipo: 'info', titulo: 'Registro de DDC removido' },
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
            </Card>

            {/* Payroll Impact Simulator (Test 4) */}
            <Card padding="lg" className="lg:col-span-5 space-y-4">
              <div>
                <h3 className="font-display font-bold text-base">
                  Impacto de uma parcela menor na folha
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                  Simulação isolada — sua folha real e extrato permanecem intactos até a troca se concretizar.
                </p>
              </div>

              <MoneyInput
                label="Nova prestação simulada (R$/mês)"
                value={parcelaSimStr}
                onChange={(raw, c) => {
                  setParcelaSimStr(raw);
                  setParcelaSimC(c);
                }}
              />

              {simFolha && (
                <div className="surface-subtle p-3.5 space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--color-text-secondary)' }}>Folha real atual</span>
                    <strong className="tabular-nums">
                      <MoneyText value={simFolha.liquidoRealAtualCentavos} />
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--color-text-secondary)' }}>Líquido hipotético</span>
                    <strong className="tabular-nums" style={{ color: 'var(--color-info)' }}>
                      <MoneyText value={simFolha.liquidoHipoteticoCentavos} />
                    </strong>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t" style={{ borderColor: 'var(--color-border)' }}>
                    <span className="font-semibold">Economia mensal</span>
                    <strong className="font-display text-base">
                      <MoneyText value={simFolha.economiaMensalCentavos} showSign colorize />
                    </strong>
                  </div>
                </div>
              )}
            </Card>
          </div>

          {/* Screen-scoped Credit Alerts (DDC incomplete / proposal comparison / extra payment warning) */}
          {alertasDivida.length > 0 && (
            <div className="space-y-2.5">
              {alertasDivida.map((al) => (
                <Card key={al.chave} padding="md" className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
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
                      Análise do crédito
                    </Badge>
                    <strong className="text-sm">{mask(al.titulo)}</strong>
                  </div>
                  <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    {mask(al.mensagem)}
                  </p>
                  {al.fontes.length > 0 && (
                    <div className="flex flex-wrap gap-3 pt-0.5">
                      {al.fontes.map((f) => (
                        <a
                          key={f.url}
                          href={f.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs underline"
                          style={{ color: 'var(--color-info)' }}
                        >
                          Saiba mais: {f.titulo} ({f.orgao})
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}

          {/* Proposals Comparison Table */}
          <Card padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                <div>
                  <h2 className="font-display font-bold text-lg">Comparador de propostas (portabilidade e contraproposta)</h2>
                  <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Compara economia mensal, total nominal restante, mudança de prazo, CET anual e custos pagos à parte (somados uma única vez).
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalProp(true)}
                className="btn-base btn-sm btn-primary"
              >
                <Plus className="w-4 h-4" /> Cadastrar proposta
              </button>
            </div>

            {comparacoes.length === 0 ? (
              <div className="surface-subtle p-5 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                Nenhuma proposta cadastrada ainda. Peça contraproposta e cotações de portabilidade com a mesma data-base e prazo restante do DDC para comparar lado a lado.
              </div>
            ) : (
              <>
                {/* Mobile-native proposal cards (< md: zero horizontal scroll!) */}
                <div className="md:hidden space-y-3">
                  {comparacoes.map((c) => (
                    <div key={c.propostaId} className="surface-subtle p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <strong className="text-sm">{c.instituicao}</strong>
                          <Badge variant={c.vantajosa ? 'positivo' : 'atencao'}>
                            {c.vantajosa ? 'Vantajosa' : 'Revisar'}
                          </Badge>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remover proposta ${c.instituicao}`}
                          onClick={() =>
                            void atualizarEstado(
                              (atual) => removerPropostaConsignado(atual, c.propostaId),
                              {
                                permitirDesfazer: true,
                                toast: { tipo: 'info', titulo: 'Proposta removida' },
                              },
                            )
                          }
                          className="btn-base btn-sm btn-ghost"
                          style={{ color: 'var(--color-danger)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span style={{ color: 'var(--color-text-muted)' }}>Parcela: </span>
                          <strong><MoneyText value={c.parcelaPropostaCentavos} /></strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--color-text-muted)' }}>Economia/mês: </span>
                          <strong><MoneyText value={c.economiaMensalCentavos} showSign colorize /></strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--color-text-muted)' }}>Prazo / CET: </span>
                          <strong className="tabular-nums">{c.prazoPropostaMeses}m • {formatBP(c.cetAnualBp)}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--color-text-muted)' }}>Total nominal: </span>
                          <strong><MoneyText value={c.totalNominalPropostaComCustosAParteCentavos} /></strong>
                        </div>
                      </div>
                      {c.alertas.length > 0 && (
                        <p className="text-xs leading-snug" style={{ color: 'var(--color-warning)' }}>
                          {c.alertas.map((a) => a.mensagem).join(' • ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop comparison table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr
                      className="border-b text-left text-xs uppercase"
                      style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                    >
                      <th className="py-2 pr-3">Instituição</th>
                      <th className="py-2 px-2 text-right">Parcela</th>
                      <th className="py-2 px-2 text-right">Economia/mês</th>
                      <th className="py-2 px-2 text-right">Prazo</th>
                      <th className="py-2 px-2 text-right">CET anual</th>
                      <th className="py-2 px-2 text-right">Custos à parte</th>
                      <th className="py-2 px-2 text-right">Total nominal</th>
                      <th className="py-2 pl-2 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparacoes.map((c) => (
                      <tr key={c.propostaId} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <strong>{c.instituicao}</strong>
                            <Badge variant={c.vantajosa ? 'positivo' : 'atencao'}>
                              {c.vantajosa ? 'Vantajosa' : 'Revisar'}
                            </Badge>
                          </div>
                          {c.alertas.length > 0 && (
                            <p className="text-xs mt-1" style={{ color: 'var(--color-warning)' }}>
                              {c.alertas.map((a) => a.mensagem).join(' • ')}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums">
                          <MoneyText value={c.parcelaPropostaCentavos} />
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums font-semibold">
                          <MoneyText value={c.economiaMensalCentavos} showSign colorize />
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums">{c.prazoPropostaMeses}m</td>
                        <td className="py-3 px-2 text-right tabular-nums">{formatBP(c.cetAnualBp)}</td>
                        <td className="py-3 px-2 text-right tabular-nums">
                          <MoneyText value={c.custosPagosAParteCentavos} />
                        </td>
                        <td className="py-3 px-2 text-right tabular-nums font-semibold">
                          <MoneyText value={c.totalNominalPropostaComCustosAParteCentavos} />
                        </td>
                        <td className="py-3 pl-2 text-right">
                          <button
                            type="button"
                            aria-label={`Remover proposta ${c.instituicao}`}
                            onClick={() =>
                              void atualizarEstado(
                                (atual) => removerPropostaConsignado(atual, c.propostaId),
                                {
                                  permitirDesfazer: true,
                                  toast: { tipo: 'info', titulo: 'Proposta removida' },
                                },
                              )
                            }
                            className="btn-base btn-sm btn-ghost"
                            style={{ color: 'var(--color-danger)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </Card>
        </>
      )}

      {/* Mathematical Price Simulator (Progressive disclosure in Assistant Mode) */}
      <AdvancedDisclosure
        titulo="Abrir simulador de amortização e gráfico (avançado)"
        subtitulo="Opcional — simule pagar valores extras todo mês para ver quantos meses e juros você economiza."
        rotuloOcultar="Ocultar simulador avançado"
      >
        <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display font-bold text-lg">
                  Simulador de amortização (Sistema Price)
                </h2>
                <Badge variant={temDDC ? 'positivo' : 'estimativa'}>
                  {temDDC ? 'Baseado no DDC registrado' : 'Simulador didático (saldo hipotético)'}
                </Badge>
                <GlossaryTooltip termoId="amortizacao" />
              </div>
              <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                Nenhuma simulação realiza operação bancária. Tolerância de arredondamento de ±R$ 0,01 com ajuste na última parcela.
              </p>
            </div>
          </div>
        </div>

        {contrato?.sistemaAmortizacao && contrato.sistemaAmortizacao !== 'price' && (
          <AlertBanner
            severity="info"
            title={`Contrato registrado como ${contrato.sistemaAmortizacao.toUpperCase()} — limitação do simulador Price`}
            description="Para SAC, datas irregulares ou carência sem cronograma regular, consulte a planilha oficial emitida pelo banco. O simulador abaixo usa o sistema Price com períodos mensais regulares apenas como referência aproximada."
          />
        )}

        {alertaCaixaAmortizacao && (
          <AlertBanner
            severity="atencao"
            title="Cuidado: amortização extra antes de proteger o piso de reserva"
            description="Seu saldo operacional está negativo ou sua reserva ainda está abaixo da meta intermediária. Em geral, garanta primeiro os vencimentos e a reserva antes de enviar extras voluntários."
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <MoneyInput
            label={temDDC ? 'Saldo do DDC' : 'Saldo hipotético'}
            value={simSaldoStr}
            onChange={(raw, c) => {
              setSimSaldoStr(raw);
              setSimSaldoC(c);
            }}
          />
          <div className="space-y-1.5">
            <label htmlFor="sp-taxa" className="block text-sm font-medium">
              Juros mensais (% a.m.)
            </label>
            <input
              id="sp-taxa"
              type="text"
              inputMode="decimal"
              value={simTaxaPct}
              onChange={(e) => setSimTaxaPct(e.target.value)}
              className="input-field tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="sp-prazo" className="block text-sm font-medium">
              Prazo (meses)
            </label>
            <input
              id="sp-prazo"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              enterKeyHint="done"
              value={simPrazo}
              onChange={(e) => setSimPrazo(e.target.value.replace(/\D/g, '').slice(0, 3))}
              className="input-field tabular-nums"
            />
          </div>
          <MoneyInput
            label="Extra voluntário/mês"
            value={simExtraStr}
            onChange={(raw, c) => {
              setSimExtraStr(raw);
              setSimExtraC(c);
            }}
          />
          <div className="space-y-1.5">
            <label htmlFor="sp-modo" className="block text-sm font-medium">
              Efeito do extra / Mês inicial
            </label>
            <div className="flex gap-1.5">
              <select
                id="sp-modo"
                value={simModoAmort}
                onChange={(e) => setSimModoAmort(e.target.value as 'prazo' | 'prestacao')}
                className="input-field text-xs px-2"
              >
                <option value="prazo">Reduzir prazo</option>
                <option value="prestacao">Reduzir prestação</option>
              </select>
              <input
                aria-label="Mês de início do extra"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={simMesInicioExtra}
                onChange={(e) => setSimMesInicioExtra(e.target.value.replace(/\D/g, '').slice(0, 3))}
                className="input-field w-16 text-center text-xs tabular-nums"
                title="Mês inicial do extra"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label htmlFor="sp-pausas" className="font-medium" style={{ color: 'var(--color-text-secondary)' }}>
            Pausar extra voluntário em meses específicos (ex.: 3, 4):
          </label>
          <input
            id="sp-pausas"
            type="text"
            value={simMesesPausaStr}
            onChange={(e) => setSimMesesPausaStr(e.target.value)}
            placeholder="Opcional — ex.: 2, 6"
            className="input-field min-h-[36px] text-xs w-44"
          />
        </div>

        {/* Simulation Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="surface-subtle p-3.5">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Prestação obrigatória
            </p>
            <p className="font-display font-bold text-xl mt-0.5">
              <MoneyText value={simComExtraPrice.prestacaoObrigatoriaCentavos} />
            </p>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              {simModoAmort === 'prazo'
                ? 'Mantida fixa na amortização de prazo'
                : 'Recalculada ao amortizar principal'}
            </p>
          </div>
          <div className="surface-subtle p-3.5">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Desembolso no mês com extra
            </p>
            <p className="font-display font-bold text-xl mt-0.5">
              <MoneyText value={simComExtraPrice.desembolsoMensalComExtraCentavos} />
            </p>
          </div>
          <div className="surface-subtle p-3.5">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Quitação estimada
            </p>
            <p className="font-display font-bold text-xl mt-0.5 tabular-nums">
              {simComExtraPrice.mesesAteQuitar} meses
            </p>
            {simComExtraPrice.mesesEconomizados > 0 && (
              <p className="text-xs font-semibold" style={{ color: 'var(--color-success)' }}>
                {simComExtraPrice.mesesEconomizados} mês(es) a menos
              </p>
            )}
          </div>
          <div className="surface-subtle p-3.5">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Economia nominal em juros
            </p>
            <p className="font-display font-bold text-xl mt-0.5" style={{ color: 'var(--color-success)' }}>
              <MoneyText value={simComExtraPrice.economiaNominalCentavos} />
            </p>
            <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
              Total nominal: {formatBRL(simComExtraPrice.totalNominalPagoCentavos, { privacidade })}
            </p>
          </div>
        </div>

        <DebtPayoffChart
          base={simBasePrice}
          comparado={(simExtraC ?? 0) > 0 ? simComExtraPrice : null}
        />
        </Card>
      </AdvancedDisclosure>

      {/* PDF Ch. 2 Toolkit: Multi-Debt Avalanche vs Snowball, Amortize vs Invest, Price vs SAC, Negotiation Scripts */}
      <div id="ferramentas-dividas" className="scroll-mt-20">
        <DebtGuidanceToolkit />
      </div>

      {/* Modal: Register Manual Loan */}
      <Modal
        open={modalNovoEmp}
        onClose={() => setModalNovoEmp(false)}
        title="Cadastrar empréstimo ou consignado"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!empCredor.trim() || !empParcelaC || empParcelaC <= 0) return;
            const jNum = parsePercentualBR(empJurosPct);
            const cNum = parsePercentualBR(empCetAnualPct);
            await atualizarEstado(
              (atual) =>
                cadastrarEmprestimoConsignado(atual, {
                  credor: empCredor,
                  parcelaCentavos: empParcelaC,
                  prazoOriginalMeses: Math.max(1, Math.min(360, Number(empPrazo) || 12)),
                  jurosMensaisBp: jNum !== null && jNum >= 0 ? Math.round(jNum * 100) : null,
                  cetAnualBp: cNum !== null && cNum >= 0 ? Math.round(cNum * 100) : null,
                  contratadoEm: atual.dataReferenciaHoje,
                }),
              { toast: { tipo: 'sucesso', titulo: 'Empréstimo cadastrado' } },
            );
            setModalNovoEmp(false);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="ne-credor" className="block text-sm font-medium mb-1">
              Instituição credora
            </label>
            <input
              id="ne-credor"
              type="text"
              value={empCredor}
              onChange={(e) => setEmpCredor(e.target.value)}
              placeholder="Ex.: Banco ou Cooperativa"
              className="input-field"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Prestação mensal obrigatória"
              value={empParcelaStr}
              onChange={(raw, c) => {
                setEmpParcelaStr(raw);
                setEmpParcelaC(c);
              }}
            />
            <div>
              <label htmlFor="ne-prazo" className="block text-sm font-medium mb-1">
                Prazo original (meses)
              </label>
              <input
                id="ne-prazo"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={empPrazo}
                onChange={(e) => setEmpPrazo(e.target.value.replace(/\D/g, '').slice(0, 3))}
                className="input-field tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ne-juros" className="block text-xs font-semibold mb-1">
                Juros mensais (% a.m.)
              </label>
              <input
                id="ne-juros"
                type="text"
                inputMode="decimal"
                value={empJurosPct}
                onChange={(e) => setEmpJurosPct(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="ne-cet" className="block text-xs font-semibold mb-1">
                CET anual (% a.a.)
              </label>
              <input
                id="ne-cet"
                type="text"
                inputMode="decimal"
                value={empCetAnualPct}
                onChange={(e) => setEmpCetAnualPct(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalNovoEmp(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar contrato
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Register DDC */}
      <Modal
        open={modalDDC}
        onClose={() => setModalDDC(false)}
        title="Registrar Documento Descritivo do Crédito (DDC)"
        subtitle="Pela Resolução CMN 5.004, o banco deve fornecer o DDC com saldo de quitação na data-base e prazo restante."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const prazoNum = Number(ddcPrazo);
            if (!ddcSaldoC || ddcSaldoC <= 0 || !Number.isInteger(prazoNum) || prazoNum < 1) return;
            const prazoLimpo = Math.min(360, prazoNum);
            await atualizarEstado(
              (atual) =>
                registrarDDC(atual, {
                  dataBase: ddcData,
                  saldoQuitacaoCentavos: ddcSaldoC,
                  prazoRestanteMeses: prazoLimpo,
                  sistemaAmortizacao: ddcSistema,
                  observacao: null,
                }),
              {
                toast: { tipo: 'sucesso', titulo: 'DDC registrado no histórico' },
              },
            );
            setSimSaldoStr(centavosParaInput(ddcSaldoC));
            setSimSaldoC(ddcSaldoC);
            setSimPrazo(String(prazoLimpo));
            setModalDDC(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ddc-dt" className="block text-sm font-medium mb-1">
                Data-base do DDC
              </label>
              <input
                id="ddc-dt"
                type="date"
                value={ddcData}
                onChange={(e) => setDdcData(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <div>
              <label htmlFor="ddc-pr" className="block text-sm font-medium mb-1">
                Parcelas restantes
              </label>
              <input
                id="ddc-pr"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={ddcPrazo}
                onChange={(e) => setDdcPrazo(e.target.value.replace(/\D/g, '').slice(0, 3))}
                className="input-field tabular-nums"
                required
              />
            </div>
          </div>
          <MoneyInput
            label="Saldo oficial para quitação (R$)"
            value={ddcSaldoStr}
            onChange={(raw, c) => {
              setDdcSaldoStr(raw);
              setDdcSaldoC(c);
            }}
          />
          <div>
            <label htmlFor="ddc-sis" className="block text-sm font-medium mb-1">
              Sistema de amortização
            </label>
            <select
              id="ddc-sis"
              value={ddcSistema}
              onChange={(e) => setDdcSistema(e.target.value as 'price' | 'sac' | 'outro')}
              className="input-field"
            >
              <option value="price">Price (prestações fixas)</option>
              <option value="sac">SAC (amortização constante)</option>
              <option value="outro">Outro / cronograma irregular</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalDDC(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar DDC
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Loan Proposal */}
      <Modal
        open={modalProp}
        onClose={() => setModalProp(false)}
        title="Cadastrar proposta para comparação"
        subtitle="Uma proposta salva nunca altera sua folha real."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const prazoNum = Number(propPrazo);
            if (
              !propInst.trim() ||
              !propParcelaC ||
              propParcelaC <= 0 ||
              !Number.isInteger(prazoNum) ||
              prazoNum < 1
            ) {
              return;
            }
            const cetNum = propCetAnual.trim() ? Number(propCetAnual.replace(',', '.')) : NaN;
            await atualizarEstado(
              (atual) =>
                adicionarPropostaConsignado(atual, {
                  instituicao: propInst.trim(),
                  tipo: propTipo,
                  mesmaModalidade: propMesmaMod,
                  dataBase: atual.consignado?.dataBaseDDC ?? atual.dataReferenciaHoje,
                  saldoBaseCentavos: atual.consignado?.saldoQuitacaoCentavos ?? 0,
                  prazoMeses: Math.min(360, prazoNum),
                  parcelaCentavos: propParcelaC,
                  jurosMensaisBp: null,
                  cetMensalBp: null,
                  cetAnualBp: Number.isFinite(cetNum) && cetNum >= 0 ? Math.round(cetNum * 100) : 0,
                  custosFinanciadosCentavos: 0,
                  custosPagosAParteCentavos: Math.max(0, propCustosParteC ?? 0),
                  totalRemanescenteCentavos: null,
                  incluiTroco: propTroco,
                  primeiraPrestacaoDiferida: propDiferida,
                  cobrancaAdicional: (propCustosParteC ?? 0) > 0,
                  validade: null,
                  observacao: null,
                }),
              {
                toast: { tipo: 'sucesso', titulo: 'Proposta adicionada ao comparador' },
              },
            );
            setModalProp(false);
            setPropInst('');
          }}
          className="space-y-3.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pp-inst" className="block text-sm font-medium mb-1">
                Instituição financeira
              </label>
              <input
                id="pp-inst"
                type="text"
                value={propInst}
                onChange={(e) => setPropInst(e.target.value)}
                placeholder="Ex.: Cooperativa ou Banco"
                className="input-field"
                required
              />
            </div>
            <div>
              <label htmlFor="pp-tipo" className="block text-sm font-medium mb-1">
                Tipo
              </label>
              <select
                id="pp-tipo"
                value={propTipo}
                onChange={(e) => setPropTipo(e.target.value as 'portabilidade' | 'contraproposta')}
                className="input-field"
              >
                <option value="portabilidade">Portabilidade</option>
                <option value="contraproposta">Contraproposta do credor atual</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Prestação ofertada"
              value={propParcelaStr}
              onChange={(raw, c) => {
                setPropParcelaStr(raw);
                setPropParcelaC(c);
              }}
            />
            <MoneyInput
              label="Custos pagos à parte (ex.: cota/tarifa)"
              value={propCustosParteStr}
              onChange={(raw, c) => {
                setPropCustosParteStr(raw);
                setPropCustosParteC(c);
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pp-pr" className="block text-xs font-semibold mb-1">
                Prazo (meses)
              </label>
              <input
                id="pp-pr"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={propPrazo}
                onChange={(e) => setPropPrazo(e.target.value.replace(/\D/g, '').slice(0, 3))}
                className="input-field tabular-nums"
                required
              />
            </div>
            <div>
              <label htmlFor="pp-cet" className="block text-xs font-semibold mb-1">
                CET anual (% a.a.)
              </label>
              <input
                id="pp-cet"
                type="text"
                inputMode="decimal"
                value={propCetAnual}
                onChange={(e) => setPropCetAnual(e.target.value)}
                placeholder="Ex.: 19,80"
                className="input-field"
                required
              />
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={propMesmaMod}
                onChange={(e) => setPropMesmaMod(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)]"
              />
              Mesma modalidade (consignado sem alteração de garantia)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={propTroco}
                onChange={(e) => setPropTroco(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)]"
              />
              <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--color-warning)' }} />
              Inclui troco / dinheiro adicional
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={propDiferida}
                onChange={(e) => setPropDiferida(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)]"
              />
              Primeira prestação diferida (carência)
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalProp(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar proposta
            </button>
          </div>
        </form>
      </Modal>
      {/* Modal: Confirm Delete Loan (replaces native window.confirm for clean PWA UX) */}
      <Modal
        open={confirmarExcluirEmp && contrato !== null}
        onClose={() => setConfirmarExcluirEmp(false)}
        title="Excluir empréstimo"
        subtitle="Você pode desfazer logo após excluir."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm">
            Deseja remover o contrato com <strong>{contrato?.credor}</strong> (incluindo histórico de
            DDCs e propostas comparadas)?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmarExcluirEmp(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                const nome = contrato?.credor ?? 'Empréstimo';
                await atualizarEstado((atual) => excluirConsignado(atual), {
                  permitirDesfazer: true,
                  toast: {
                    tipo: 'info',
                    titulo: `Empréstimo ${nome} removido`,
                    descricao: 'Você pode desfazer ou cadastrar outro contrato quando quiser.',
                  },
                });
                setConfirmarExcluirEmp(false);
              }}
              className="btn-base btn-danger"
            >
              Excluir empréstimo
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
