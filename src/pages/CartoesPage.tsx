import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  Edit3,
  PauseCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Split,
  Tag,
  Trash2,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { calcularFaturaMes } from '../domain/cards';
import {
  adicionarNovoCartao,
  adicionarRecorrenciaCartao,
  alternarSinalizacaoRecorrencia,
  atualizarConfiguracaoCartao,
  atualizarReferenciaFatura,
  confirmarAncoraParcelamentoObservado,
  definirCoberturaRecorrenciaMes,
  detalharGrupoAssinaturas,
  editarCompraCartao,
  editarParcelamentoObservado,
  editarRecorrenciaOuTrocarCartao,
  excluirCartaoCredito,
  excluirCompraCartao,
  excluirParcelamentoObservado,
  excluirRecorrenciaCartao,
  fecharFaturaCartao,
  marcarFaturaJaPagaSemDebitarSaldo,
  pagarFaturaCartao,
  pausarRecorrenciaAPartirDe,
  reabrirFaturaCartao,
  registrarCompraCartao,
  vincularValorRealRecorrenciaMes,
} from '../domain/actions';
import {
  adicionarMeses,
  formatarCompetenciaBR,
  formatarDataBR,
  listarCompetencias,
} from '../domain/date';
import { centavosParaInput, formatBRL, parseBRLParaCentavos } from '../domain/money';
import type {
  Centavos,
  EstadoCobertura,
  ParcelamentoObservado,
  RecorrenciaCartao,
  SituacaoRecorrencia,
  TipoRecorrencia,
} from '../domain/types';
import {
  AlertBanner,
  Badge,
  Card,
  EmptyState,
  IntegerInput,
  Modal,
  MoneyInput,
  MoneyText,
  ProgressBar,
} from '../components/ui/Primitives';
import { CardCompositionStackedBar } from '../components/charts/FinancialCharts';
import { AdvancedDisclosure, AssistantPageGuide } from '../components/ui/AssistantPageGuide';

export const CartoesPage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    setCompetenciaSelecionada,
    atualizarEstado,
    abrirEntrevistaGuiada,
    privacidade,
  } = useApp();

  const [cartaoAtivoId, setCartaoAtivoId] = useState<string>(estado.cartoes[0]?.id ?? '');
  const cartaoAtivo =
    estado.cartoes.find((c) => c.id === cartaoAtivoId) ?? estado.cartoes[0] ?? null;

  // On-demand "what if this installment falls on this invoice?" non-destructive hypotheses
  const [hipotesesParc, setHipotesesParc] = useState<Record<string, Centavos>>({});

  // Modals
  const [modalDatas, setModalDatas] = useState(false);
  const [diaFechInput, setDiaFechInput] = useState('');
  const [diaVencInput, setDiaVencInput] = useState('');
  const [limiteInputStr, setLimiteInputStr] = useState('');
  const [mediaInputStr, setMediaInputStr] = useState('');
  const [mediaApenasDemais, setMediaApenasDemais] = useState(false);

  const [modalNovoCartao, setModalNovoCartao] = useState(false);
  const [novoCardNome, setNovoCardNome] = useState('');
  const [novoCardFech, setNovoCardFech] = useState('');
  const [novoCardVenc, setNovoCardVenc] = useState('');
  const [novoCardLimiteStr, setNovoCardLimiteStr] = useState('');
  const [novoCardMediaStr, setNovoCardMediaStr] = useState('');

  const [modalNovaRec, setModalNovaRec] = useState(false);
  const [recNome, setRecNome] = useState('');
  const [recValStr, setRecValStr] = useState('');
  const [recTipo, setRecTipo] = useState<TipoRecorrencia>('assinatura');
  const [recSit, setRecSit] = useState<SituacaoRecorrencia>('confirmada');

  const [recEditar, setRecEditar] = useState<RecorrenciaCartao | null>(null);
  const [recEdNome, setRecEdNome] = useState('');
  const [recEdValStr, setRecEdValStr] = useState('');
  const [recEdValRealMesStr, setRecEdValRealMesStr] = useState('');
  const [recEdTipo, setRecEdTipo] = useState<TipoRecorrencia>('assinatura');
  const [recEdSit, setRecEdSit] = useState<SituacaoRecorrencia>('confirmada');
  const [recEdCartaoId, setRecEdCartaoId] = useState('');

  const [modalConferirBanco, setModalConferirBanco] = useState(false);
  const [novoTotalBancoStr, setNovoTotalBancoStr] = useState('');
  const [novoTotalBancoCentavos, setNovoTotalBancoCentavos] = useState<Centavos | null>(null);
  const [idsRecIncluidas, setIdsRecIncluidas] = useState<string[]>([]);
  const [chavesParcIncluidas, setChavesParcIncluidas] = useState<string[]>([]);
  const [idsComprasIncluidas, setIdsComprasIncluidas] = useState<string[]>([]);
  const [buscaConciliar, setBuscaConciliar] = useState('');
  const [itemEditInlineChave, setItemEditInlineChave] = useState<string | null>(null);
  const [inlineNome, setInlineNome] = useState('');
  const [inlineValStr, setInlineValStr] = useState('');
  const [novaAssinInlineAberto, setNovaAssinInlineAberto] = useState(false);
  const [novaAssinInlineNome, setNovaAssinInlineNome] = useState('');
  const [novaAssinInlineValStr, setNovaAssinInlineValStr] = useState('');

  // Inline installment purchase form inside "Conferir e organizar fatura"
  const [novaParcInlineAberto, setNovaParcInlineAberto] = useState(false);
  const [novaParcInlineDesc, setNovaParcInlineDesc] = useState('');
  const [novaParcInlineModoValor, setNovaParcInlineModoValor] = useState<'parcela' | 'total'>('parcela');
  const [novaParcInlineValStr, setNovaParcInlineValStr] = useState('');
  const [novaParcInlineQtd, setNovaParcInlineQtd] = useState<number>(2);
  const [novaParcInlineJaNoBanco, setNovaParcInlineJaNoBanco] = useState(false);

  // Dedicated modal to add an installment / card purchase directly from CartõesPage
  const [modalNovaParcela, setModalNovaParcela] = useState(false);
  const [novaParcDesc, setNovaParcDesc] = useState('');
  const [novaParcModoValor, setNovaParcModoValor] = useState<'parcela' | 'total'>('parcela');
  const [novaParcValStr, setNovaParcValStr] = useState('');
  const [novaParcQtd, setNovaParcQtd] = useState<number>(2);
  const [novaParcMes, setNovaParcMes] = useState(competenciaSelecionada);
  const [novaParcJaNoBanco, setNovaParcJaNoBanco] = useState(false);

  // Confirm delete card / item states
  const [confirmarExcluirCartao, setConfirmarExcluirCartao] = useState(false);
  const [itemParcelaEditar, setItemParcelaEditar] = useState<{
    origem: 'parcelamento_observado' | 'compra_nova';
    entidadeId: string;
    titulo: string;
    valorCentavos: Centavos;
  } | null>(null);
  const [itemParcEdNome, setItemParcEdNome] = useState('');
  const [itemParcEdValStr, setItemParcEdValStr] = useState('');

  const [modalFechar, setModalFechar] = useState(false);
  const [totalFechadoStr, setTotalFechadoStr] = useState('');
  const [totalFechadoCentavos, setTotalFechadoCentavos] = useState<Centavos | null>(null);
  const [modalJaPaga, setModalJaPaga] = useState(false);

  const [modalPagar, setModalPagar] = useState(false);
  const [valorPagarStr, setValorPagarStr] = useState('');
  const [valorPagarCentavos, setValorPagarCentavos] = useState<Centavos | null>(null);
  const [contaPagId, setContaPagId] = useState(
    estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ?? estado.contas[0]?.id ?? 'principal',
  );
  const [dataPag, setDataPag] = useState(estado.dataReferenciaHoje);
  const [pagKey, setPagKey] = useState('');

  const [modalEstorno, setModalEstorno] = useState(false);
  const [estornoDesc, setEstornoDesc] = useState('');
  const [estornoStr, setEstornoStr] = useState('');
  const [estornoCentavos, setEstornoCentavos] = useState<Centavos | null>(null);
  const [estornoMes, setEstornoMes] = useState(competenciaSelecionada);

  const [parcAncorar, setParcAncorar] = useState<ParcelamentoObservado | null>(null);
  const [ancQtd, setAncQtd] = useState('');
  const [ancProxNum, setAncProxNum] = useState('1');
  const [ancProxMes, setAncProxMes] = useState(competenciaSelecionada);
  const [ancValorStr, setAncValorStr] = useState('');
  const [ancDiaLanc, setAncDiaLanc] = useState('');

  const [grupoDetalharId, setGrupoDetalharId] = useState<string | null>(null);
  const [detLinhas, setDetLinhas] = useState([
    { nome: '', valor: '' },
    { nome: '', valor: '' },
  ]);

  const resumoFatura = useMemo(() => {
    if (!cartaoAtivo) return null;
    return calcularFaturaMes(cartaoAtivo, competenciaSelecionada, {
      hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      hipotesesParcelasRevisao: hipotesesParc,
    });
  }, [
    cartaoAtivo,
    competenciaSelecionada,
    estado.planejamento.hipoteseFaturaNoCalendario,
    hipotesesParc,
  ]);

  const proximosMeses = useMemo(() => {
    if (!cartaoAtivo) return [];
    return listarCompetencias(competenciaSelecionada, 5).map((comp) =>
      calcularFaturaMes(cartaoAtivo, comp, {
        hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
      }),
    );
  }, [cartaoAtivo, competenciaSelecionada, estado.planejamento.hipoteseFaturaNoCalendario]);

  const parseDiaOpcional = (raw: string): number | null => {
    const n = Number(raw);
    if (!raw.trim() || !Number.isInteger(n) || n < 1) return null;
    return Math.min(31, n);
  };

  if (!cartaoAtivo || !resumoFatura) {
    return (
      <div className="space-y-4">
        <EmptyState
          icon={<CreditCard className="w-7 h-7" />}
          title="Nenhum cartão cadastrado"
          description="Adicione um cartão de crédito para acompanhar faturas, parcelamentos, assinaturas e projeções."
          action={
            <button
              type="button"
              onClick={() => setModalNovoCartao(true)}
              className="btn-base btn-primary"
            >
              <Plus className="w-4 h-4" /> Adicionar cartão
            </button>
          }
        />
        <Modal
          open={modalNovoCartao}
          onClose={() => setModalNovoCartao(false)}
          title="Adicionar cartão de crédito"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!novoCardNome.trim()) return;
              const lim = novoCardLimiteStr.trim() ? parseBRLParaCentavos(novoCardLimiteStr) : null;
              const med = novoCardMediaStr.trim() ? parseBRLParaCentavos(novoCardMediaStr) : null;
              if (
                (novoCardLimiteStr.trim() && (lim === null || lim < 0)) ||
                (novoCardMediaStr.trim() && (med === null || med < 0))
              ) {
                return;
              }
              await atualizarEstado(
                (atual) =>
                  adicionarNovoCartao(atual, {
                    nome: novoCardNome,
                    diaFechamento: parseDiaOpcional(novoCardFech),
                    diaVencimento: parseDiaOpcional(novoCardVenc),
                    limiteTotalCentavos: lim,
                    mediaMensalCentavos: med,
                    primeiroMesRecorrencias: competenciaSelecionada,
                  }),
                { toast: { tipo: 'sucesso', titulo: 'Cartão adicionado' } },
              );
              setModalNovoCartao(false);
              setNovoCardNome('');
              setNovoCardFech('');
              setNovoCardVenc('');
              setNovoCardLimiteStr('');
              setNovoCardMediaStr('');
            }}
            className="space-y-3.5"
          >
            <div>
              <label htmlFor="nc0-nome" className="block text-sm font-medium mb-1">
                Nome / apelido do cartão
              </label>
              <input
                id="nc0-nome"
                type="text"
                placeholder="Ex.: Cartão Principal"
                value={novoCardNome}
                onChange={(e) => setNovoCardNome(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="nc0-fech" className="block text-xs font-semibold mb-1">
                  Dia fechamento (opc.)
                </label>
                <input
                  id="nc0-fech"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="done"
                  value={novoCardFech}
                  onChange={(e) => setNovoCardFech(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  placeholder="Depois"
                  className="input-field tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="nc0-venc" className="block text-xs font-semibold mb-1">
                  Dia vencimento (opc.)
                </label>
                <input
                  id="nc0-venc"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="done"
                  value={novoCardVenc}
                  onChange={(e) => setNovoCardVenc(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  placeholder="Depois"
                  className="input-field tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <MoneyInput
                label="Limite total (opcional)"
                value={novoCardLimiteStr}
                onChange={(raw) => setNovoCardLimiteStr(raw)}
              />
              <MoneyInput
                label="Média mensal (opcional)"
                value={novoCardMediaStr}
                onChange={(raw) => setNovoCardMediaStr(raw)}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setModalNovoCartao(false)} className="btn-base btn-secondary">
                Cancelar
              </button>
              <button type="submit" className="btn-base btn-primary">
                Salvar cartão
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  const abrirModalDatas = () => {
    setDiaFechInput(cartaoAtivo.diaFechamento?.toString() ?? '');
    setDiaVencInput(cartaoAtivo.diaVencimento?.toString() ?? '');
    setLimiteInputStr(centavosParaInput(cartaoAtivo.limiteTotalCentavos));
    setMediaInputStr(centavosParaInput(cartaoAtivo.mediaMensalCentavos));
    setMediaApenasDemais(cartaoAtivo.mediaCobreApenasDemaisGastos);
    setModalDatas(true);
  };

  const abrirModalConferirBanco = () => {
    setNovoTotalBancoStr(
      centavosParaInput(resumoFatura.totalReferenciaCentavos ?? resumoFatura.totalSelecionadoCentavos),
    );
    setNovoTotalBancoCentavos(
      resumoFatura.totalReferenciaCentavos ?? resumoFatura.totalSelecionadoCentavos,
    );
    setIdsRecIncluidas(
      mensalidadesESeguro.filter((i) => i.cobertura === 'incluida').map((i) => i.entidadeId),
    );
    setChavesParcIncluidas(
      parcelasALancar
        .filter((i) => i.origem === 'parcelamento_observado' && i.cobertura === 'incluida')
        .map((i) => i.chave),
    );
    setIdsComprasIncluidas(
      [...parcelasALancar, ...comprasAVistaEEstornos]
        .filter((i) => i.origem !== 'parcelamento_observado' && i.cobertura === 'incluida')
        .map((i) => i.entidadeId),
    );
    setBuscaConciliar('');
    setItemEditInlineChave(null);
    setNovaAssinInlineAberto(false);
    setNovaParcInlineAberto(false);
    setModalConferirBanco(true);
  };

  const abrirModalNovaParcela = () => {
    setNovaParcDesc('');
    setNovaParcModoValor('parcela');
    setNovaParcValStr('');
    setNovaParcQtd(2);
    setNovaParcMes(competenciaSelecionada);
    setNovaParcJaNoBanco(false);
    setModalNovaParcela(true);
  };

  const abrirEditarRecorrencia = (rec: RecorrenciaCartao) => {
    setRecEditar(rec);
    setRecEdNome(rec.nome);
    setRecEdValStr(centavosParaInput(rec.valorPrevistoCentavos));
    const valMes = rec.ajustesPorMes[competenciaSelecionada]?.valorRealCentavos;
    setRecEdValRealMesStr(valMes !== undefined ? centavosParaInput(valMes) : '');
    setRecEdTipo(rec.tipo);
    setRecEdSit(rec.situacao);
    setRecEdCartaoId(cartaoAtivo.id);
  };

  const abrirModalPagar = () => {
    setValorPagarStr(centavosParaInput(resumoFatura.saldoPendenteCentavos));
    setValorPagarCentavos(resumoFatura.saldoPendenteCentavos);
    setContaPagId(
      estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ?? estado.contas[0]?.id ?? 'principal',
    );
    setDataPag(estado.dataReferenciaHoje);
    setPagKey(`pag-${cartaoAtivo.id}-${competenciaSelecionada}-${Date.now()}`);
    setModalPagar(true);
  };

  const abrirAncora = (p: ParcelamentoObservado) => {
    setParcAncorar(p);
    setAncQtd(p.quantidadeOriginal?.toString() ?? '');
    setAncProxNum((p.proximaParcelaNumero ?? 1).toString());
    setAncProxMes(p.proximoMesVencimento ?? competenciaSelecionada);
    setAncValorStr(centavosParaInput(p.valorParcelaCentavos ?? p.valorAproximadoCentavos));
    setAncDiaLanc(p.diaPrevistoLancamento?.toString() ?? '');
  };

  const parcelasALancar = resumoFatura.itens.filter((i) => i.tipo === 'parcela');
  const mensalidadesESeguro = resumoFatura.itens.filter(
    (i) => i.tipo === 'assinatura' || i.tipo === 'seguro',
  );
  const comprasAVistaEEstornos = resumoFatura.itens.filter(
    (i) => i.tipo === 'compra_avista' || i.tipo === 'estorno',
  );

  return (
    <div className="space-y-5">
      <AssistantPageGuide
        selo={`Assistente • ${cartaoAtivo.nome}`}
        tom={
          resumoFatura.incompleta || cartaoAtivo.diaVencimento === null
            ? 'atencao'
            : resumoFatura.status === 'paga'
              ? 'positivo'
              : 'padrao'
        }
        titulo={
          resumoFatura.incompleta
            ? `Falta informar o valor da fatura de ${formatarCompetenciaBR(competenciaSelecionada, true)} do ${cartaoAtivo.nome}.`
            : cartaoAtivo.diaVencimento === null
              ? `${cartaoAtivo.nome}: fatura prevista em ${formatBRL(resumoFatura.totalSelecionadoCentavos)} — falta o dia de vencimento.`
              : resumoFatura.status === 'paga'
                ? `Fatura de ${formatarCompetenciaBR(competenciaSelecionada, true)} do ${cartaoAtivo.nome} já está paga!`
                : `${cartaoAtivo.nome}: fatura de ${formatarCompetenciaBR(competenciaSelecionada, true)} está em ${formatBRL(resumoFatura.totalSelecionadoCentavos)}.`
        }
        resumo={
          resumoFatura.status === 'paga'
            ? 'Tudo certo nesta fatura. Você pode selecionar outro cartão acima ou mudar o mês no topo.'
            : 'Aqui você acompanha o valor da fatura, suas assinaturas mensais e parcelas. Quando olhar o app do banco, use "Atualizar total bancário" ou "Fechar fatura".'
        }
        dicaEvitar="Não pague apenas o mínimo da fatura nem faça novas compras parceladas enquanto o mês estiver apertado."
        acaoPrincipal={
          cartaoAtivo.diaVencimento === null
            ? {
                rotulo: 'Informar vencimento na entrevista',
                onClick: () => void abrirEntrevistaGuiada(),
              }
            : resumoFatura.modoCalculo !== 'fechada'
              ? {
                  rotulo: 'Atualizar valor pelo app do banco',
                  onClick: abrirModalConferirBanco,
                }
              : resumoFatura.saldoPendenteCentavos > 0
                ? {
                    rotulo: 'Registrar pagamento da fatura',
                    onClick: abrirModalPagar,
                  }
                : undefined
        }
      />

      {/* Card Selector Strip (horizontal swipe strip on compact Android, wrap on desktop) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="flex overflow-x-auto snap-x gap-2 pb-1 sm:pb-0 sm:flex-wrap sm:overflow-visible"
          role="tablist"
          aria-label="Cartões cadastrados"
        >
          {estado.cartoes.map((c) => {
            const ativo = c.id === cartaoAtivo.id;
            const resC = calcularFaturaMes(c, competenciaSelecionada, {
              hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
            });
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={ativo}
                onClick={() => {
                  setCartaoAtivoId(c.id);
                  setHipotesesParc({});
                }}
                className="snap-start shrink-0 min-h-[48px] px-4 py-2 rounded-2xl border text-left transition-colors active:scale-[0.98]"
                style={{
                  backgroundColor: ativo ? 'var(--color-brand-navy)' : 'var(--color-surface)',
                  color: ativo ? '#FFFFFF' : 'var(--color-text)',
                  borderColor: ativo ? 'var(--color-brand-navy)' : 'var(--color-border-strong)',
                }}
              >
                <p className="text-xs font-semibold leading-tight">{c.nome}</p>
                <p className="font-display font-bold text-sm tabular-nums mt-0.5">
                  {resC.incompleta ? 'A informar' : formatBRL(resC.totalSelecionadoCentavos, { privacidade })}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setNovoCardNome('');
              setNovoCardFech('');
              setNovoCardVenc('');
              setNovoCardLimiteStr('');
              setNovoCardMediaStr('');
              setModalNovoCartao(true);
            }}
            className="btn-base btn-sm btn-secondary"
          >
            <Plus className="w-4 h-4" />
            Novo cartão
          </button>
          <button type="button" onClick={abrirModalDatas} className="btn-base btn-sm btn-secondary">
            <Edit3 className="w-4 h-4" />
            Configurar cartão
          </button>
          <button
            type="button"
            onClick={() => {
              setEstornoMes(adicionarMeses(competenciaSelecionada, 1));
              setEstornoDesc('');
              setEstornoStr('');
              setEstornoCentavos(null);
              setModalEstorno(true);
            }}
            className="btn-base btn-sm btn-secondary"
          >
            <RotateCcw className="w-4 h-4" />
            Estorno
          </button>
        </div>
      </div>

      {/* Missing dates or incomplete invoice alert */}
      {(cartaoAtivo.diaVencimento === null || resumoFatura.incompleta) && (
        <AlertBanner
          severity="atencao"
          title={
            resumoFatura.incompleta
              ? resumoFatura.mensagemIncompleta ?? 'Fatura incompleta neste mês'
              : `Falta informar o vencimento do ${cartaoAtivo.nome}`
          }
          description={
            resumoFatura.incompleta
              ? `Piso conhecido por assinaturas/parcelas ativas: ${formatBRL(resumoFatura.pisoConhecidoCentavos)}. Informe o total da fatura ao abrir o app do cartão.`
              : 'Informe fechamento e vencimento para que o calendário diário mostre exatamente o dia da saída de caixa.'
          }
          action={
            <button
              type="button"
              onClick={resumoFatura.incompleta ? abrirModalConferirBanco : abrirModalDatas}
              className="btn-base btn-sm btn-secondary"
            >
              {resumoFatura.incompleta ? 'Informar total da fatura' : 'Informar datas'}
            </button>
          }
        />
      )}

      {/* Main Invoice Hero Card */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-bold text-xl">
                {cartaoAtivo.nome} — {formatarCompetenciaBR(competenciaSelecionada)}
              </h2>
              <Badge
                variant={
                  resumoFatura.status === 'paga'
                    ? 'positivo'
                    : resumoFatura.status === 'parcial'
                      ? 'atencao'
                      : resumoFatura.status === 'fechada'
                        ? 'info'
                        : 'projetado'
                }
              >
                {resumoFatura.status === 'paga'
                  ? 'Paga'
                  : resumoFatura.status === 'parcial'
                    ? 'Pagamento parcial'
                    : resumoFatura.status === 'fechada'
                      ? 'Fechada'
                      : resumoFatura.modoCalculo === 'media'
                        ? 'Aberta (média provisória)'
                        : 'Aberta'}
              </Badge>
            </div>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Fechamento: <strong>{cartaoAtivo.diaFechamento ? `dia ${cartaoAtivo.diaFechamento}` : 'a informar'}</strong> •
              Vencimento: <strong>{formatarDataBR(resumoFatura.dataVencimento)}</strong> •
              Última conferência: <strong>{formatarDataBR(resumoFatura.dataConferenciaReferencia)}</strong>
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {resumoFatura.modoCalculo === 'fechada'
                ? 'Total fechado da fatura'
                : `Fatura projetada (${estado.planejamento.hipoteseFaturaNoCalendario})`}
            </p>
            <p className="font-display font-extrabold text-3xl mt-0.5">
              <MoneyText value={resumoFatura.totalSelecionadoCentavos} />
            </p>
            {resumoFatura.totalMinimoCentavos !== resumoFatura.totalPrudenteCentavos && (
              <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--color-warning)' }}>
                Faixa por cobertura a conferir: {formatBRL(resumoFatura.totalMinimoCentavos, { privacidade })} a{' '}
                {formatBRL(resumoFatura.totalPrudenteCentavos, { privacidade })}
              </p>
            )}
            {resumoFatura.espacoRestanteMediaCentavos !== null && (
              <p className="text-xs mt-0.5 tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
                Dentro da média de {formatBRL(resumoFatura.mediaMensalCentavos, { privacidade })} (restam{' '}
                {formatBRL(resumoFatura.espacoRestanteMediaCentavos, { privacidade })} para demais gastos).
              </p>
            )}
          </div>
        </div>

        {/* Visual Composition Stacked Bar (Progressive disclosure in Assistant Mode) */}
        <AdvancedDisclosure
          titulo="Ver gráfico de composição da fatura"
          subtitulo="Opcional — mostra visualmente o peso de cada parte da fatura."
          rotuloOcultar="Ocultar gráfico da fatura"
        >
          <CardCompositionStackedBar
            totalCentavos={resumoFatura.totalSelecionadoCentavos}
            segmentos={[
              {
                label: 'Lançado no banco',
                valorCentavos: resumoFatura.subtotais.lancadoBancoCentavos,
                color: '#14283F',
              },
              {
                label: 'Assinaturas',
                valorCentavos: resumoFatura.subtotais.assinaturasCentavos,
                color: '#0F766E',
              },
              {
                label: 'Seguro',
                valorCentavos: resumoFatura.subtotais.seguroCentavos,
                color: '#2563EB',
              },
              {
                label: 'Parcelas a lançar',
                valorCentavos: resumoFatura.subtotais.aLancarConfirmadoCentavos,
                color: '#B45309',
              },
              {
                label: 'A conferir',
                valorCentavos: resumoFatura.subtotais.aConferirCentavos,
                color: '#94A3B8',
              },
            ]}
          />
        </AdvancedDisclosure>

        {/* Visual Credit Limit Usage (strictly labeled NOT income or balance — Section 12) */}
        {cartaoAtivo.limiteTotalCentavos !== null && cartaoAtivo.limiteTotalCentavos > 0 && (
          <div className="surface-subtle p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span style={{ color: 'var(--color-text-secondary)' }}>
                Limite total (crédito — não é saldo nem renda):{' '}
                <strong className="tabular-nums">
                  <MoneyText value={cartaoAtivo.limiteTotalCentavos} />
                </strong>
              </span>
              <span className="tabular-nums">
                Disponível estimado:{' '}
                <strong>
                  <MoneyText
                    value={Math.max(
                      0,
                      cartaoAtivo.limiteTotalCentavos - resumoFatura.totalSelecionadoCentavos,
                    )}
                  />
                </strong>
              </span>
            </div>
            <ProgressBar
              percent={(resumoFatura.totalSelecionadoCentavos / cartaoAtivo.limiteTotalCentavos) * 100}
              label={`Uso do limite do ${cartaoAtivo.nome}`}
              tone={
                resumoFatura.totalSelecionadoCentavos > cartaoAtivo.limiteTotalCentavos * 0.85
                  ? 'critico'
                  : resumoFatura.totalSelecionadoCentavos > cartaoAtivo.limiteTotalCentavos * 0.6
                    ? 'atencao'
                    : 'primary'
              }
            />
          </div>
        )}

        {/* Payment & Reconciliation Status Bar */}
        <div
          className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap gap-4 text-xs sm:text-sm tabular-nums">
            <span>
              Pago: <strong style={{ color: 'var(--color-success)' }}><MoneyText value={resumoFatura.totalPagoCentavos} /></strong>
            </span>
            <span>
              Pendente: <strong><MoneyText value={resumoFatura.saldoPendenteCentavos} /></strong>
            </span>
            {resumoFatura.creditoAFavorCentavos > 0 && (
              <span style={{ color: 'var(--color-success)' }}>
                Crédito a favor: <strong><MoneyText value={resumoFatura.creditoAFavorCentavos} /></strong>
              </span>
            )}
            {resumoFatura.divergenciaFechamentoCentavos !== 0 && (
              <span style={{ color: 'var(--color-warning)' }}>
                Diferença de conciliação:{' '}
                <strong>{formatBRL(resumoFatura.divergenciaFechamentoCentavos, { privacidade, mostrarSinal: true })}</strong>
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {resumoFatura.modoCalculo !== 'fechada' && (
              <button
                type="button"
                onClick={abrirModalConferirBanco}
                className="btn-base btn-sm btn-secondary"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Atualizar total bancário
              </button>
            )}
            {resumoFatura.modoCalculo !== 'fechada' && (
              <button
                type="button"
                onClick={() => {
                  setTotalFechadoStr(centavosParaInput(resumoFatura.totalSelecionadoCentavos));
                  setTotalFechadoCentavos(resumoFatura.totalSelecionadoCentavos);
                  setModalFechar(true);
                }}
                className="btn-base btn-sm btn-secondary"
              >
                Fechar fatura
              </button>
            )}
            {resumoFatura.modoCalculo === 'fechada' && (
              <button
                type="button"
                onClick={() =>
                  void atualizarEstado(
                    (atual) => reabrirFaturaCartao(atual, cartaoAtivo.id, competenciaSelecionada),
                    {
                      permitirDesfazer: true,
                      toast: {
                        tipo: 'info',
                        titulo: 'Fatura reaberta para edição',
                        descricao: `Você já pode atualizar o valor ou conferir itens em ${formatarCompetenciaBR(competenciaSelecionada, true)}.`,
                      },
                    },
                  )
                }
                className="btn-base btn-sm btn-secondary"
              >
                Reabrir fatura
              </button>
            )}
            {resumoFatura.status !== 'paga' && resumoFatura.totalPagoCentavos === 0 && (
              <button
                type="button"
                onClick={() => setModalJaPaga(true)}
                className="btn-base btn-sm btn-ghost"
              >
                Já estava paga
              </button>
            )}
            {resumoFatura.saldoPendenteCentavos > 0 && (
              <button
                type="button"
                onClick={abrirModalPagar}
                className="btn-base btn-sm btn-primary"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Pagar fatura
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* 4 Explicit Buckets Required by Briefing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Bucket A: Mensalidades, Assinaturas e Seguro */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-base">Mensalidades e seguro</h3>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Assinaturas: <MoneyText value={resumoFatura.subtotais.assinaturasCentavos} /> •
                Seguro: <MoneyText value={resumoFatura.subtotais.seguroCentavos} />
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRecNome('');
                setRecValStr('');
                setRecTipo('assinatura');
                setRecSit('confirmada');
                setModalNovaRec(true);
              }}
              className="btn-base btn-sm btn-secondary"
            >
              <Plus className="w-3.5 h-3.5" />
              Adicionar
            </button>
          </div>

          {mensalidadesESeguro.length === 0 && resumoFatura.candidatasAConfirmar.length === 0 ? (
            <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              Nenhuma assinatura ou seguro ativo neste cartão para este mês.
            </p>
          ) : (
            <div className="space-y-2.5">
              {mensalidadesESeguro.map((item) => {
                const rec = cartaoAtivo.recorrenciasMensais.find((r) => r.id === item.entidadeId);
                return (
                  <div
                    key={item.chave}
                    className="surface-subtle p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-sm">{item.titulo}</span>
                          <Badge variant={item.tipo === 'seguro' ? 'info' : 'neutro'}>
                            {item.tipo === 'seguro' ? 'Seguro' : 'Assinatura'}
                          </Badge>
                          {item.estimativa && <Badge variant="estimativa">Estimativa</Badge>}
                        </div>
                        {item.observacao && (
                          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                            {item.observacao}
                          </p>
                        )}
                      </div>
                      <span className="font-display font-bold text-sm shrink-0">
                        <MoneyText value={item.valorCentavos} />
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--color-border)' }}>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                          Cobertura:
                        </span>
                        <select
                          aria-label={`Cobertura de ${item.titulo}`}
                          value={item.cobertura}
                          onChange={(e) =>
                            void atualizarEstado((atual) =>
                              definirCoberturaRecorrenciaMes(
                                atual,
                                cartaoAtivo.id,
                                competenciaSelecionada,
                                item.entidadeId,
                                e.target.value as EstadoCobertura,
                              ),
                            )
                          }
                          className="input-field min-h-[32px] py-1 px-2 text-xs w-auto"
                        >
                          <option value="incluida">Já caiu no banco</option>
                          <option value="nao_incluida">Ainda vai cair (somar)</option>
                          <option value="a_conferir">Falta conferir (segurança)</option>
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {rec && (
                          <button
                            type="button"
                            onClick={() => abrirEditarRecorrencia(rec)}
                            className="btn-base btn-sm btn-ghost text-xs"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>
                        )}
                        {rec && (
                          <button
                            type="button"
                            onClick={() =>
                              void atualizarEstado(
                                (atual) =>
                                  alternarSinalizacaoRecorrencia(
                                    atual,
                                    cartaoAtivo.id,
                                    rec.id,
                                    'poucoUsada',
                                  ),
                                {
                                  toast: {
                                    tipo: 'info',
                                    titulo: rec.poucoUsada
                                      ? 'Marcação removida'
                                      : `${rec.nome} marcada para revisão`,
                                  },
                                },
                              )
                            }
                            className="btn-base btn-sm btn-ghost text-xs"
                            style={{
                              color: rec.poucoUsada ? 'var(--color-warning)' : undefined,
                            }}
                          >
                            <Tag className="w-3.5 h-3.5" />
                            {rec.poucoUsada ? 'Pouco usada ✓' : 'Pouco usada?'}
                          </button>
                        )}
                        {rec?.tipo === 'assinaturas_agrupadas' && (
                          <button
                            type="button"
                            onClick={() => setGrupoDetalharId(rec.id)}
                            className="btn-base btn-sm btn-ghost text-xs"
                          >
                            <Split className="w-3.5 h-3.5" />
                            Detalhar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void atualizarEstado(
                              (atual) =>
                                pausarRecorrenciaAPartirDe(
                                  atual,
                                  cartaoAtivo.id,
                                  item.entidadeId,
                                  adicionarMeses(competenciaSelecionada, 1),
                                ),
                              {
                                permitirDesfazer: true,
                                toast: {
                                  tipo: 'info',
                                  titulo: 'Cobrança pausada a partir do próximo mês',
                                  descricao: `A economia em ${item.titulo} vigora a partir de ${formatarCompetenciaBR(adicionarMeses(competenciaSelecionada, 1), true)}.`,
                                },
                              },
                            )
                          }
                          className="btn-base btn-sm btn-ghost text-xs"
                        >
                          <PauseCircle className="w-3.5 h-3.5" />
                          Pausar próx. mês
                        </button>
                        {rec && (
                          <button
                            type="button"
                            aria-label={`Excluir assinatura ${rec.nome}`}
                            onClick={() =>
                              void atualizarEstado(
                                (atual) =>
                                  excluirRecorrenciaCartao(atual, cartaoAtivo.id, rec.id),
                                {
                                  permitirDesfazer: true,
                                  toast: {
                                    tipo: 'info',
                                    titulo: `Assinatura "${rec.nome}" excluída`,
                                  },
                                },
                              )
                            }
                            className="btn-base btn-sm btn-ghost text-xs"
                            style={{ color: 'var(--color-danger)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Excluir
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Candidates awaiting confirmation */}
              {resumoFatura.candidatasAConfirmar.map((cand) => (
                <div
                  key={cand.id}
                  className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--color-warning-bg)',
                    border: '1px solid var(--color-warning-border)',
                  }}
                >
                  <div>
                    <p className="font-semibold text-sm">
                      {cand.nome} <Badge variant="atencao">A confirmar</Badge>
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                      {cand.observacao ?? 'Não entra na projeção até você confirmar.'} (
                      {formatBRL(cand.valorPrevistoCentavos, { privacidade })})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void atualizarEstado(
                        (atual) =>
                          vincularValorRealRecorrenciaMes(
                            atual,
                            cartaoAtivo.id,
                            cand.id,
                            competenciaSelecionada,
                            cand.valorPrevistoCentavos,
                            'nao_incluida',
                            true,
                          ),
                        {
                          permitirDesfazer: true,
                          toast: {
                            tipo: 'sucesso',
                            titulo: `${cand.nome} confirmada neste mês`,
                          },
                        },
                      )
                    }
                    className="btn-base btn-sm btn-secondary"
                  >
                    Confirmar neste mês
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Bucket B: Parcelas a lançar & Fila de revisão */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-base">
                Parcelas e fila de conferência
              </h3>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Compras parceladas confirmadas, compras à vista/estornos e parcelamentos antigos aguardando âncora.
              </p>
            </div>
            <button
              type="button"
              onClick={abrirModalNovaParcela}
              className="btn-base btn-sm btn-secondary shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Nova parcela / compra
            </button>
          </div>

          {/* Anchored installments & new purchases (with Edit & Delete!) */}
          {[...parcelasALancar, ...comprasAVistaEEstornos].length > 0 && (
            <div className="space-y-2">
              {[...parcelasALancar, ...comprasAVistaEEstornos].map((item) => (
                <div
                  key={item.chave}
                  className="surface-subtle p-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{item.titulo}</p>
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      {item.cobertura === 'incluida'
                        ? 'Já caiu no banco'
                        : item.cobertura === 'nao_incluida'
                          ? 'Ainda vai cair (somada à fatura)'
                          : 'Falta conferir'}
                      {item.dataLancamento ? ` • Lançado em ${formatarDataBR(item.dataLancamento)}` : ' • Data a confirmar'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-display font-bold mr-1">
                      <MoneyText value={item.valorCentavos} showSign={item.tipo === 'estorno'} colorize={item.tipo === 'estorno'} />
                    </span>
                    {(item.origem === 'parcelamento_observado' || item.origem === 'compra_nova') && (
                      <>
                        <button
                          type="button"
                          aria-label={`Editar ${item.titulo}`}
                          onClick={() => {
                            const origem =
                              item.origem === 'parcelamento_observado'
                                ? 'parcelamento_observado'
                                : 'compra_nova';
                            const compraPai =
                              origem === 'compra_nova'
                                ? cartaoAtivo.compras.find((c) => c.id === item.entidadeId)
                                : null;
                            const valorEdicao = compraPai
                              ? Math.abs(compraPai.valorTotalCentavos)
                              : Math.abs(item.valorCentavos);
                            const tituloLimpo = compraPai
                              ? compraPai.descricao
                              : item.titulo.replace(/\s*\(\d+\/\d+\)$/, '');
                            setItemParcelaEditar({
                              origem,
                              entidadeId: item.entidadeId,
                              titulo: tituloLimpo,
                              valorCentavos: valorEdicao,
                            });
                            setItemParcEdNome(tituloLimpo);
                            setItemParcEdValStr(centavosParaInput(valorEdicao));
                          }}
                          className="btn-base btn-sm btn-ghost"
                          title="Editar nome ou valor"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir ${item.titulo}`}
                          onClick={() =>
                            void atualizarEstado(
                              (atual) =>
                                item.origem === 'parcelamento_observado'
                                  ? excluirParcelamentoObservado(atual, cartaoAtivo.id, item.entidadeId)
                                  : excluirCompraCartao(atual, cartaoAtivo.id, item.entidadeId),
                              {
                                permitirDesfazer: true,
                                toast: { tipo: 'info', titulo: `"${item.titulo}" removido da fatura` },
                              },
                            )
                          }
                          className="btn-base btn-sm btn-ghost"
                          style={{ color: 'var(--color-danger)' }}
                          title="Excluir parcela ou compra"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Review queue for unanchored observed installments (Test 27) */}
          {resumoFatura.filaRevisaoParcelas.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-warning)' }}>
                Fila de revisão ({resumoFatura.filaRevisaoParcelas.length}) — não somada automaticamente
              </p>
              {resumoFatura.filaRevisaoParcelas.map((p) => {
                const valorRef = p.valorParcelaCentavos ?? p.valorAproximadoCentavos ?? 0;
                const testando = p.id in hipotesesParc;
                return (
                  <div
                    key={p.id}
                    className="rounded-xl p-3 space-y-2"
                    style={{
                      backgroundColor: 'var(--color-warning-bg)',
                      border: '1px solid var(--color-warning-border)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm">{p.estabelecimento}</p>
                        <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                          {p.quantidadeOriginal ? `${p.quantidadeOriginal}x` : 'Qtd. a conferir'} de{' '}
                          {valorRef > 0 ? formatBRL(valorRef, { privacidade }) : 'valor a conferir'}
                          {p.dataCompra ? ` • Compra ${formatarDataBR(p.dataCompra)}` : p.mesCompra ? ` • Mês ${p.mesCompra}` : ''}
                        </p>
                        {p.observacao && (
                          <p className="text-xs italic mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                            {p.observacao}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => abrirAncora(p)}
                        className="btn-base btn-sm btn-primary"
                      >
                        Confirmar parcela e mês
                      </button>
                      {valorRef > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setHipotesesParc((prev) => {
                              const next = { ...prev };
                              if (testando) delete next[p.id];
                              else next[p.id] = valorRef;
                              return next;
                            })
                          }
                          className="btn-base btn-sm btn-secondary"
                        >
                          {testando ? 'Remover hipótese' : 'E se cair nesta fatura?'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void atualizarEstado(
                            (atual) => excluirParcelamentoObservado(atual, cartaoAtivo.id, p.id),
                            {
                              permitirDesfazer: true,
                              toast: { tipo: 'info', titulo: `"${p.estabelecimento}" removido` },
                            },
                          )
                        }
                        className="btn-base btn-sm btn-ghost"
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

          {[...parcelasALancar, ...comprasAVistaEEstornos].length === 0 &&
            resumoFatura.filaRevisaoParcelas.length === 0 && (
              <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                Sem parcelas individuais lançadas ou pendentes neste mês.
              </p>
            )}
        </Card>
      </div>

      {/* Upcoming Invoices Horizon (Section 12: see how much future invoices are committed) */}
      <Card padding="lg" className="space-y-3">
        <h3 className="font-display font-bold text-base">
          Projeção das próximas faturas — {cartaoAtivo.nome}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {proximosMeses.map((f) => {
            const ativo = f.mesVencimento === competenciaSelecionada;
            return (
              <button
                key={f.mesVencimento}
                type="button"
                onClick={() => setCompetenciaSelecionada(f.mesVencimento)}
                className="p-3 rounded-xl border text-left transition-colors"
                style={{
                  backgroundColor: ativo ? 'var(--color-primary-soft)' : 'var(--color-surface-subtle)',
                  borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                <p className="text-xs font-semibold" style={{ color: 'var(--color-text-muted)' }}>
                  {formatarCompetenciaBR(f.mesVencimento, true)}
                </p>
                <p className="font-display font-bold text-base mt-1">
                  <MoneyText value={f.totalSelecionadoCentavos} />
                </p>
                <p className="text-[11px] mt-0.5" style={{ color: f.incompleta ? 'var(--color-warning)' : 'var(--color-text-muted)' }}>
                  {f.incompleta ? 'Fatura a informar' : f.modoCalculo === 'media' ? 'Média' : f.status}
                </p>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Modal: Card Configuration (Dates, Credit Limit, Monthly Average) */}
      <Modal
        open={modalDatas}
        onClose={() => setModalDatas(false)}
        title={`Configurar cartão — ${cartaoAtivo.nome}`}
        subtitle="Limite de crédito serve apenas para acompanhamento e nunca soma como saldo ou renda."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const fech = parseDiaOpcional(diaFechInput);
            const venc = parseDiaOpcional(diaVencInput);
            const lim = limiteInputStr.trim() ? parseBRLParaCentavos(limiteInputStr) : null;
            const med = mediaInputStr.trim() ? parseBRLParaCentavos(mediaInputStr) : null;
            await atualizarEstado(
              (atual) =>
                atualizarConfiguracaoCartao(atual, cartaoAtivo.id, {
                  diaFechamento: fech,
                  diaVencimento: venc,
                  limiteTotalCentavos: lim !== null && lim >= 0 ? lim : null,
                  mediaMensalCentavos: med !== null && med >= 0 ? med : null,
                  mediaCobreApenasDemaisGastos: mediaApenasDemais,
                }),
              {
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Configuração do cartão atualizada',
                },
              },
            );
            setModalDatas(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-fech" className="block text-sm font-medium mb-1">
                Dia de fechamento
              </label>
              <input
                id="c-fech"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={diaFechInput}
                onChange={(e) => setDiaFechInput(e.target.value.replace(/\D/g, '').slice(0, 2))}
                placeholder="Ex.: 20"
                className="input-field tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="c-venc" className="block text-sm font-medium mb-1">
                Dia de vencimento
              </label>
              <input
                id="c-venc"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={diaVencInput}
                onChange={(e) => setDiaVencInput(e.target.value.replace(/\D/g, '').slice(0, 2))}
                placeholder="Ex.: 5"
                className="input-field tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Limite total do cartão (opcional)"
              value={limiteInputStr}
              onChange={(raw) => setLimiteInputStr(raw)}
              placeholder="Deixe vazio se preferir"
            />
            <MoneyInput
              label="Média mensal provisória (opcional)"
              value={mediaInputStr}
              onChange={(raw) => setMediaInputStr(raw)}
              placeholder="Deixe vazio se usar referência"
            />
          </div>
          {mediaInputStr.trim() !== '' && (
            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={mediaApenasDemais}
                onChange={(e) => setMediaApenasDemais(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
              />
              <span style={{ color: 'var(--color-text-secondary)' }}>
                A média informada cobre exclusivamente demais gastos (somar assinaturas por fora da média).
              </span>
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
            <button
              type="button"
              onClick={() => {
                setModalDatas(false);
                setConfirmarExcluirCartao(true);
              }}
              className="btn-base btn-sm btn-danger"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir cartão
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setModalDatas(false)} className="btn-base btn-secondary">
                Cancelar
              </button>
              <button type="submit" className="btn-base btn-primary">
                Salvar configuração
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal: New Credit Card */}
      <Modal
        open={modalNovoCartao}
        onClose={() => setModalNovoCartao(false)}
        title="Adicionar cartão de crédito"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!novoCardNome.trim()) return;
            const lim = novoCardLimiteStr.trim() ? parseBRLParaCentavos(novoCardLimiteStr) : null;
            const med = novoCardMediaStr.trim() ? parseBRLParaCentavos(novoCardMediaStr) : null;
            if (
              (novoCardLimiteStr.trim() && (lim === null || lim < 0)) ||
              (novoCardMediaStr.trim() && (med === null || med < 0))
            ) {
              return;
            }
            await atualizarEstado(
              (atual) =>
                adicionarNovoCartao(atual, {
                  nome: novoCardNome,
                  diaFechamento: parseDiaOpcional(novoCardFech),
                  diaVencimento: parseDiaOpcional(novoCardVenc),
                  limiteTotalCentavos: lim,
                  mediaMensalCentavos: med,
                  primeiroMesRecorrencias: competenciaSelecionada,
                }),
              { toast: { tipo: 'sucesso', titulo: `Cartão "${novoCardNome}" adicionado` } },
            );
            setModalNovoCartao(false);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="nc-nome" className="block text-sm font-medium mb-1">
              Nome / apelido do cartão
            </label>
            <input
              id="nc-nome"
              type="text"
              value={novoCardNome}
              onChange={(e) => setNovoCardNome(e.target.value)}
              placeholder="Ex.: Cartão Secundário"
              className="input-field"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="nc-f" className="block text-xs font-semibold mb-1">
                Dia fechamento
              </label>
              <input
                id="nc-f"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={novoCardFech}
                onChange={(e) => setNovoCardFech(e.target.value.replace(/\D/g, '').slice(0, 2))}
                className="input-field tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="nc-v" className="block text-xs font-semibold mb-1">
                Dia vencimento
              </label>
              <input
                id="nc-v"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={novoCardVenc}
                onChange={(e) => setNovoCardVenc(e.target.value.replace(/\D/g, '').slice(0, 2))}
                className="input-field tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Limite total (opcional)"
              value={novoCardLimiteStr}
              onChange={(raw) => setNovoCardLimiteStr(raw)}
            />
            <MoneyInput
              label="Média mensal (opcional)"
              value={novoCardMediaStr}
              onChange={(raw) => setNovoCardMediaStr(raw)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalNovoCartao(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Adicionar cartão
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Recurring Charge / Insurance */}
      <Modal
        open={modalNovaRec}
        onClose={() => setModalNovaRec(false)}
        title={`Nova cobrança mensal — ${cartaoAtivo.nome}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const val = parseBRLParaCentavos(recValStr);
            if (!recNome.trim() || !val || val <= 0) return;
            await atualizarEstado(
              (atual) =>
                adicionarRecorrenciaCartao(atual, cartaoAtivo.id, {
                  nome: recNome,
                  valorPrevistoCentavos: val,
                  tipo: recTipo,
                  situacao: recSit,
                }),
              {
                permitirDesfazer: true,
                toast: { tipo: 'sucesso', titulo: `Cobrança "${recNome}" cadastrada` },
              },
            );
            setModalNovaRec(false);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="nr-nome" className="block text-sm font-medium mb-1">
              Serviço ou seguro
            </label>
            <input
              id="nr-nome"
              type="text"
              value={recNome}
              onChange={(e) => setRecNome(e.target.value)}
              placeholder="Ex.: Streaming, nuvem, seguro"
              className="input-field"
              required
            />
          </div>
          <MoneyInput
            label="Valor mensal de referência"
            value={recValStr}
            onChange={(raw) => setRecValStr(raw)}
          />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="nr-tipo" className="block text-xs font-semibold mb-1">
                Tipo
              </label>
              <select
                id="nr-tipo"
                value={recTipo}
                onChange={(e) => setRecTipo(e.target.value as TipoRecorrencia)}
                className="input-field"
              >
                <option value="assinatura">Assinatura</option>
                <option value="seguro">Seguro</option>
                <option value="assinaturas_agrupadas">Assinaturas agrupadas</option>
                <option value="outro">Outro</option>
              </select>
            </div>
            <div>
              <label htmlFor="nr-sit" className="block text-xs font-semibold mb-1">
                Situação
              </label>
              <select
                id="nr-sit"
                value={recSit}
                onChange={(e) => setRecSit(e.target.value as SituacaoRecorrencia)}
                className="input-field"
              >
                <option value="confirmada">Confirmada</option>
                <option value="provavel">Provável (estimativa)</option>
                <option value="a_confirmar">A confirmar (fora até validar)</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setModalNovaRec(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar cobrança
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Recurring Charge, Record Variable Month Value, or Switch Card */}
      <Modal
        open={recEditar !== null}
        onClose={() => setRecEditar(null)}
        title={`Editar cobrança — ${recEditar?.nome ?? ''}`}
        subtitle="Atualize o valor de referência, informe o valor real variável deste mês ou troque o cartão de cobrança."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!recEditar) return;
            const valRef = parseBRLParaCentavos(recEdValStr);
            if (valRef === null || valRef < 0) return;
            const valReal = recEdValRealMesStr.trim()
              ? parseBRLParaCentavos(recEdValRealMesStr)
              : null;
            await atualizarEstado(
              (atual) =>
                editarRecorrenciaOuTrocarCartao(atual, cartaoAtivo.id, recEditar.id, {
                  nome: recEdNome,
                  valorPrevistoCentavos: valRef,
                  tipo: recEdTipo,
                  situacao: recEdSit,
                  novoCartaoId: recEdCartaoId || cartaoAtivo.id,
                  mesValorReal: competenciaSelecionada,
                  valorRealNoMesCentavos: valReal,
                }),
              {
                permitirDesfazer: true,
                toast: { tipo: 'sucesso', titulo: 'Cobrança atualizada' },
              },
            );
            setRecEditar(null);
          }}
          className="space-y-3.5"
        >
          <div>
            <label htmlFor="er-nome" className="block text-sm font-medium mb-1">
              Nome
            </label>
            <input
              id="er-nome"
              type="text"
              value={recEdNome}
              onChange={(e) => setRecEdNome(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Valor de referência mensal"
              value={recEdValStr}
              onChange={(raw) => setRecEdValStr(raw)}
            />
            <MoneyInput
              label={`Valor real em ${formatarCompetenciaBR(competenciaSelecionada, true)} (opcional)`}
              value={recEdValRealMesStr}
              onChange={(raw) => setRecEdValRealMesStr(raw)}
              placeholder="Para cobranças variáveis"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="er-tipo" className="block text-xs font-semibold mb-1">
                Tipo
              </label>
              <select
                id="er-tipo"
                value={recEdTipo}
                onChange={(e) => setRecEdTipo(e.target.value as TipoRecorrencia)}
                className="input-field text-sm"
              >
                <option value="assinatura">Assinatura</option>
                <option value="seguro">Seguro</option>
                <option value="assinaturas_agrupadas">Agrupadas</option>
                <option value="outro">Outro</option>
              </select>
            </div>
            <div>
              <label htmlFor="er-sit" className="block text-xs font-semibold mb-1">
                Situação
              </label>
              <select
                id="er-sit"
                value={recEdSit}
                onChange={(e) => setRecEdSit(e.target.value as SituacaoRecorrencia)}
                className="input-field text-sm"
              >
                <option value="confirmada">Confirmada</option>
                <option value="provavel">Provável</option>
                <option value="a_confirmar">A confirmar</option>
                <option value="inativa">Inativa</option>
              </select>
            </div>
            <div>
              <label htmlFor="er-card" className="block text-xs font-semibold mb-1">
                Cartão de cobrança
              </label>
              <select
                id="er-card"
                value={recEdCartaoId}
                onChange={(e) => setRecEdCartaoId(e.target.value)}
                className="input-field text-sm"
              >
                {estado.cartoes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setRecEditar(null)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar alterações
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: REDESIGNED Invoice Reconciliation & Organization Workspace (Print 3!) */}
      <Modal
        open={modalConferirBanco}
        onClose={() => setModalConferirBanco(false)}
        title={`Conferir e organizar fatura — ${cartaoAtivo.nome}`}
        subtitle="Informe o valor que aparece hoje no app do banco e toque nos itens que JÁ caíram lá. Você também pode editar, adicionar ou apagar qualquer item aqui."
        maxWidth="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalConferirBanco(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="form-conferir-fatura"
              className="btn-base btn-primary"
            >
              Salvar fatura organizada
            </button>
          </div>
        }
      >
        {(() => {
          const totalBanco = Math.max(0, novoTotalBancoCentavos ?? 0);
          const q = buscaConciliar.trim().toLowerCase();
          const assinFiltradas = mensalidadesESeguro.filter(
            (i) => !q || i.titulo.toLowerCase().includes(q),
          );
          const parcItens = [...parcelasALancar, ...comprasAVistaEEstornos];
          const parcFiltradas = parcItens.filter(
            (i) => !q || i.titulo.toLowerCase().includes(q),
          );

          // Live preview of remaining items NOT marked as already inside the bank total
          const faltaCairAssin = mensalidadesESeguro
            .filter((i) => !idsRecIncluidas.includes(i.entidadeId))
            .reduce((acc, i) => acc + Math.max(0, i.valorCentavos), 0);
          const faltaCairParc = parcItens
            .filter((i) =>
              i.origem === 'parcelamento_observado'
                ? !chavesParcIncluidas.includes(i.chave)
                : !idsComprasIncluidas.includes(i.entidadeId),
            )
            .reduce((acc, i) => acc + i.valorCentavos, 0);
          const totalAindaVaiCair = Math.max(0, faltaCairAssin + faltaCairParc);
          const totalPrevistoLive = Math.max(0, totalBanco + totalAindaVaiCair);

          return (
            <form
              id="form-conferir-fatura"
              onSubmit={async (e) => {
                e.preventDefault();
                if (novoTotalBancoCentavos === null || novoTotalBancoCentavos < 0) return;

                // Explicitly update coverage for EVERY recurrence, observed installment & purchase (checked -> incluida, unchecked -> nao_incluida)
                const parcelamentosIncluidos = chavesParcIncluidas
                  .map((ch) => {
                    const it = parcelasALancar.find(
                      (p) => p.chave === ch && p.origem === 'parcelamento_observado',
                    );
                    return it && it.numeroParcela
                      ? { parcelamentoId: it.entidadeId, numeroParcela: it.numeroParcela }
                      : null;
                  })
                  .filter((x): x is { parcelamentoId: string; numeroParcela: number } => x !== null);

                const parcelamentosDesmarcados = parcelasALancar
                  .filter(
                    (p) =>
                      p.origem === 'parcelamento_observado' &&
                      p.numeroParcela &&
                      !chavesParcIncluidas.includes(p.chave) &&
                      p.cobertura === 'incluida',
                  )
                  .map((p) => ({ parcelamentoId: p.entidadeId, numeroParcela: p.numeroParcela! }));

                const comprasDesmarcadasIds = [...parcelasALancar, ...comprasAVistaEEstornos]
                  .filter(
                    (p) =>
                      (p.origem === 'compra_nova' || p.origem === 'estorno') &&
                      !idsComprasIncluidas.includes(p.entidadeId) &&
                      p.cobertura === 'incluida',
                  )
                  .map((p) => p.entidadeId);

                await atualizarEstado(
                  (atual) => {
                    let prox = atualizarReferenciaFatura(atual, {
                      cartaoId: cartaoAtivo.id,
                      mesVencimento: competenciaSelecionada,
                      novoTotalReferenciaCentavos: novoTotalBancoCentavos,
                      dataConferencia: atual.dataReferenciaHoje,
                      recorrenciasIncluidasIds: idsRecIncluidas,
                      parcelamentosIncluidos,
                      parcelamentosDesmarcados,
                      comprasIncluidasIds: idsComprasIncluidas,
                      comprasDesmarcadasIds,
                    });
                    // Ensure unchecked recurrences are explicitly marked 'nao_incluida' so user can also UNCHECK an item cleanly!
                    for (const item of mensalidadesESeguro) {
                      if (!idsRecIncluidas.includes(item.entidadeId) && item.cobertura === 'incluida') {
                        prox = definirCoberturaRecorrenciaMes(
                          prox,
                          cartaoAtivo.id,
                          competenciaSelecionada,
                          item.entidadeId,
                          'nao_incluida',
                        );
                      }
                    }
                    return prox;
                  },
                  {
                    permitirDesfazer: true,
                    toast: {
                      tipo: 'sucesso',
                      titulo: 'Fatura organizada e atualizada',
                      descricao: `App do banco: ${formatBRL(novoTotalBancoCentavos)} • Previsto final: ${formatBRL(totalPrevistoLive)}.`,
                    },
                  },
                );
                setModalConferirBanco(false);
              }}
              className="space-y-5"
            >
              {/* STEP 1: Bank Total + Live 3-Box Preview */}
              <div className="space-y-3">
                <MoneyInput
                  label="1. Quanto aparece hoje no app do banco?"
                  size="hero"
                  value={novoTotalBancoStr}
                  onChange={(raw, c) => {
                    setNovoTotalBancoStr(raw);
                    setNovoTotalBancoCentavos(c);
                  }}
                  autoFocus
                />

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="surface-subtle p-3 rounded-xl">
                    <p className="text-[11px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
                      Já no app do banco
                    </p>
                    <p className="font-display font-bold text-base tabular-nums mt-0.5">
                      <MoneyText value={totalBanco} />
                    </p>
                  </div>
                  <div className="surface-subtle p-3 rounded-xl">
                    <p className="text-[11px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
                      Ainda vai cair (+)
                    </p>
                    <p className="font-display font-bold text-base tabular-nums mt-0.5" style={{ color: totalAindaVaiCair > 0 ? 'var(--color-warning)' : 'var(--color-success)' }}>
                      <MoneyText value={totalAindaVaiCair} showSign={totalAindaVaiCair > 0} />
                    </p>
                  </div>
                  <div
                    className="p-3 rounded-xl border"
                    style={{
                      backgroundColor: 'var(--color-primary-soft)',
                      borderColor: 'var(--color-primary-subtle)',
                    }}
                  >
                    <p className="text-[11px] font-semibold" style={{ color: 'var(--color-primary)' }}>
                      Total final previsto
                    </p>
                    <p className="font-display font-extrabold text-lg tabular-nums mt-0.5">
                      <MoneyText value={totalPrevistoLive} />
                    </p>
                  </div>
                </div>
              </div>

              {/* Quick Filter when there are many items */}
              {mensalidadesESeguro.length + parcItens.length >= 5 && (
                <input
                  type="search"
                  value={buscaConciliar}
                  onChange={(e) => setBuscaConciliar(e.target.value)}
                  placeholder="Filtrar assinatura ou parcela pelo nome..."
                  aria-label="Filtrar itens da fatura"
                  className="input-field min-h-[42px] text-sm"
                />
              )}

              {/* STEP 2A: Assinaturas e Mensalidades */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">
                      2. Assinaturas e mensalidades ({mensalidadesESeguro.length})
                    </p>
                    <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                      Toque no item se ele <strong>já apareceu</strong> no extrato do banco.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {mensalidadesESeguro.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const todas = idsRecIncluidas.length === mensalidadesESeguro.length;
                          setIdsRecIncluidas(
                            todas ? [] : mensalidadesESeguro.map((i) => i.entidadeId),
                          );
                        }}
                        className="btn-base btn-sm btn-ghost text-xs"
                      >
                        {idsRecIncluidas.length === mensalidadesESeguro.length
                          ? 'Desmarcar todas'
                          : 'Marcar todas'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setNovaAssinInlineNome('');
                        setNovaAssinInlineValStr('');
                        setNovaAssinInlineAberto((v) => !v);
                      }}
                      className="btn-base btn-sm btn-secondary text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nova assinatura
                    </button>
                  </div>
                </div>

                {novaAssinInlineAberto && (
                  <div
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
                    }}
                    className="p-3 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                    style={{
                      backgroundColor: 'var(--color-surface-subtle)',
                      borderColor: 'var(--color-primary-subtle)',
                    }}
                  >
                    <div className="sm:col-span-5">
                      <label htmlFor="in-rec-nome" className="block text-[11px] font-semibold mb-1">
                        Nome da assinatura
                      </label>
                      <input
                        id="in-rec-nome"
                        type="text"
                        value={novaAssinInlineNome}
                        onChange={(e) => setNovaAssinInlineNome(e.target.value)}
                        placeholder="Ex.: Streaming"
                        className="input-field min-h-[40px] text-sm"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <MoneyInput
                        label="Valor (R$)"
                        value={novaAssinInlineValStr}
                        onChange={(raw) => setNovaAssinInlineValStr(raw)}
                      />
                    </div>
                    <div className="sm:col-span-3 flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const val = parseBRLParaCentavos(novaAssinInlineValStr);
                          if (!novaAssinInlineNome.trim() || !val || val <= 0) return;
                          await atualizarEstado(
                            (atual) =>
                              adicionarRecorrenciaCartao(atual, cartaoAtivo.id, {
                                nome: novaAssinInlineNome,
                                valorPrevistoCentavos: val,
                                tipo: 'assinatura',
                                situacao: 'confirmada',
                              }),
                            {
                              permitirDesfazer: true,
                              toast: {
                                tipo: 'sucesso',
                                titulo: `Assinatura "${novaAssinInlineNome.trim()}" adicionada`,
                              },
                            },
                          );
                          setNovaAssinInlineAberto(false);
                        }}
                        className="btn-base btn-sm btn-primary flex-1"
                      >
                        Salvar
                      </button>
                    </div>
                  </div>
                )}

                {assinFiltradas.length === 0 ? (
                  <p className="text-xs py-2" style={{ color: 'var(--color-text-muted)' }}>
                    Nenhuma assinatura listada neste filtro.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {assinFiltradas.map((i) => {
                      const marcada = idsRecIncluidas.includes(i.entidadeId);
                      const recObj = cartaoAtivo.recorrenciasMensais.find((r) => r.id === i.entidadeId);
                      const editandoEste = itemEditInlineChave === i.chave;

                      return (
                        <div
                          key={i.chave}
                          className="rounded-xl p-3 border transition-colors space-y-2"
                          style={{
                            backgroundColor: marcada
                              ? 'var(--color-success-bg)'
                              : 'var(--color-surface-subtle)',
                            borderColor: marcada
                              ? 'var(--color-success-border)'
                              : 'var(--color-border)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={marcada}
                              onClick={() =>
                                setIdsRecIncluidas((prev) =>
                                  marcada
                                    ? prev.filter((id) => id !== i.entidadeId)
                                    : [...prev, i.entidadeId],
                                )
                              }
                              className="flex items-center gap-3 text-left flex-1 min-w-0 min-h-[40px]"
                            >
                              <span
                                className="w-5 h-5 rounded-md shrink-0 flex items-center justify-center border-2"
                                style={{
                                  backgroundColor: marcada ? 'var(--color-success)' : 'var(--color-surface)',
                                  borderColor: marcada ? 'var(--color-success)' : 'var(--color-border-strong)',
                                  color: 'var(--color-on-success)',
                                }}
                                aria-hidden="true"
                              >
                                {marcada && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block font-semibold text-sm truncate">
                                  {i.titulo}
                                </span>
                                <span
                                  className="block text-[11px] font-medium"
                                  style={{
                                    color: marcada ? 'var(--color-success)' : 'var(--color-warning)',
                                  }}
                                >
                                  {marcada
                                    ? 'Já caiu no banco (não soma de novo)'
                                    : 'Ainda vai cair (+ soma na fatura)'}
                                </span>
                              </span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <strong className="font-display text-sm tabular-nums mr-1">
                                <MoneyText value={i.valorCentavos} />
                              </strong>
                              {recObj && (
                                <>
                                  <button
                                    type="button"
                                    aria-label={`Editar ${i.titulo}`}
                                    onClick={() => {
                                      setItemEditInlineChave(editandoEste ? null : i.chave);
                                      setInlineNome(recObj.nome);
                                      setInlineValStr(centavosParaInput(i.valorCentavos));
                                    }}
                                    className="btn-base btn-sm btn-ghost"
                                    title="Editar nome ou valor"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Excluir ${i.titulo}`}
                                    onClick={() => {
                                      setIdsRecIncluidas((prev) =>
                                        prev.filter((id) => id !== recObj.id),
                                      );
                                      void atualizarEstado(
                                        (atual) =>
                                          excluirRecorrenciaCartao(atual, cartaoAtivo.id, recObj.id),
                                        {
                                          permitirDesfazer: true,
                                          toast: {
                                            tipo: 'info',
                                            titulo: `"${recObj.nome}" removida`,
                                          },
                                        },
                                      );
                                    }}
                                    className="btn-base btn-sm btn-ghost"
                                    style={{ color: 'var(--color-danger)' }}
                                    title="Excluir assinatura"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {editandoEste && recObj && (
                            <div
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
                              }}
                              className="pt-2 border-t grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                              style={{ borderColor: 'var(--color-border)' }}
                            >
                              <div className="sm:col-span-5">
                                <input
                                  type="text"
                                  aria-label="Novo nome"
                                  value={inlineNome}
                                  onChange={(e) => setInlineNome(e.target.value)}
                                  className="input-field min-h-[38px] text-sm"
                                />
                              </div>
                              <div className="sm:col-span-4">
                                <MoneyInput
                                  label="Valor"
                                  value={inlineValStr}
                                  onChange={(raw) => setInlineValStr(raw)}
                                />
                              </div>
                              <div className="sm:col-span-3 flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const val = parseBRLParaCentavos(inlineValStr);
                                    if (!inlineNome.trim() || val === null || val < 0) return;
                                    await atualizarEstado(
                                      (atual) =>
                                        editarRecorrenciaOuTrocarCartao(
                                          atual,
                                          cartaoAtivo.id,
                                          recObj.id,
                                          {
                                            nome: inlineNome,
                                            valorPrevistoCentavos: val,
                                            tipo: recObj.tipo,
                                            situacao: recObj.situacao,
                                            novoCartaoId: cartaoAtivo.id,
                                            mesValorReal: competenciaSelecionada,
                                            valorRealNoMesCentavos: val,
                                          },
                                        ),
                                      {
                                        permitirDesfazer: true,
                                        toast: { tipo: 'sucesso', titulo: 'Item atualizado' },
                                      },
                                    );
                                    setItemEditInlineChave(null);
                                  }}
                                  className="btn-base btn-sm btn-primary flex-1"
                                >
                                  Salvar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* STEP 2B: Parcelas e Compras do Mês (always shown so user can add installments right here!) */}
              <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">
                      3. Parcelas e compras deste mês ({parcItens.length})
                    </p>
                    <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                      Adicione compras parceladas neste cartão ou marque as que já caíram no banco.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {parcItens.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const obsChaves = parcItens
                            .filter((i) => i.origem === 'parcelamento_observado')
                            .map((i) => i.chave);
                          const compIds = parcItens
                            .filter((i) => i.origem !== 'parcelamento_observado')
                            .map((i) => i.entidadeId);
                          const todas =
                            chavesParcIncluidas.length === obsChaves.length &&
                            idsComprasIncluidas.length === compIds.length;
                          setChavesParcIncluidas(todas ? [] : obsChaves);
                          setIdsComprasIncluidas(todas ? [] : compIds);
                        }}
                        className="btn-base btn-sm btn-ghost text-xs"
                      >
                        Alternar todas
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setNovaParcInlineDesc('');
                        setNovaParcInlineModoValor('parcela');
                        setNovaParcInlineValStr('');
                        setNovaParcInlineQtd(2);
                        setNovaParcInlineJaNoBanco(false);
                        setNovaParcInlineAberto((v) => !v);
                      }}
                      className="btn-base btn-sm btn-secondary text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Nova parcela / compra
                    </button>
                  </div>
                </div>

                {novaParcInlineAberto && (
                  <div
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
                    }}
                    className="p-3 rounded-xl border space-y-3"
                    style={{
                      backgroundColor: 'var(--color-surface-subtle)',
                      borderColor: 'var(--color-primary-subtle)',
                    }}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-5">
                        <label htmlFor="in-parc-desc" className="block text-[11px] font-semibold mb-1">
                          Descrição da compra
                        </label>
                        <input
                          id="in-parc-desc"
                          type="text"
                          value={novaParcInlineDesc}
                          onChange={(e) => setNovaParcInlineDesc(e.target.value)}
                          placeholder="Ex.: Celular, Mercado Livre, Tênis"
                          className="input-field min-h-[42px] text-sm"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <MoneyInput
                          label={
                            novaParcInlineModoValor === 'parcela'
                              ? 'Valor de cada parcela'
                              : 'Valor total da compra'
                          }
                          value={novaParcInlineValStr}
                          onChange={(raw) => setNovaParcInlineValStr(raw)}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label htmlFor="in-parc-qtd" className="block text-[11px] font-semibold mb-1">
                          Parcelas (1–36)
                        </label>
                        <IntegerInput
                          id="in-parc-qtd"
                          ariaLabel="Quantidade de parcelas"
                          min={1}
                          max={36}
                          value={novaParcInlineQtd}
                          onChange={(v) => setNovaParcInlineQtd(Math.max(1, Math.min(36, v ?? 1)))}
                          inputClassName="min-h-[42px] text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setNovaParcInlineModoValor('parcela')}
                          className={`btn-base btn-sm text-xs ${
                            novaParcInlineModoValor === 'parcela' ? 'btn-primary' : 'btn-ghost'
                          }`}
                        >
                          Valor da parcela
                        </button>
                        <button
                          type="button"
                          onClick={() => setNovaParcInlineModoValor('total')}
                          className={`btn-base btn-sm text-xs ${
                            novaParcInlineModoValor === 'total' ? 'btn-primary' : 'btn-ghost'
                          }`}
                        >
                          Valor total
                        </button>
                        <label className="inline-flex items-center gap-2 text-xs cursor-pointer pl-1">
                          <input
                            type="checkbox"
                            checked={novaParcInlineJaNoBanco}
                            onChange={(e) => setNovaParcInlineJaNoBanco(e.target.checked)}
                            className="w-4 h-4 accent-[var(--color-primary)]"
                          />
                          <span>A parcela de {formatarCompetenciaBR(competenciaSelecionada, true)} já caiu no banco</span>
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          const valDigitado = parseBRLParaCentavos(novaParcInlineValStr);
                          const qtd = Math.max(1, Math.min(36, novaParcInlineQtd || 1));
                          if (!novaParcInlineDesc.trim() || !valDigitado || valDigitado <= 0) return;
                          const totalCentavos =
                            novaParcInlineModoValor === 'parcela'
                              ? valDigitado * qtd
                              : valDigitado;
                          let compraCriadaId = '';
                          await atualizarEstado(
                            (atual) => {
                              const res = registrarCompraCartao(atual, {
                                cartaoId: cartaoAtivo.id,
                                descricao: novaParcInlineDesc.trim(),
                                categoriaId: null,
                                dataCompra: atual.dataReferenciaHoje,
                                valorTotalCentavos: totalCentavos,
                                quantidadeParcelas: qtd,
                                primeiroMesVencimento: competenciaSelecionada,
                                incluidaNaReferencia: novaParcInlineJaNoBanco,
                              });
                              compraCriadaId = res.compraId;
                              return res.estado;
                            },
                            {
                              permitirDesfazer: true,
                              toast: {
                                tipo: 'sucesso',
                                titulo:
                                  qtd > 1
                                    ? `Compra parcelada (${qtd}x) adicionada`
                                    : 'Compra adicionada à fatura',
                              },
                            },
                          );
                          if (compraCriadaId && novaParcInlineJaNoBanco) {
                            setIdsComprasIncluidas((prev) =>
                              prev.includes(compraCriadaId) ? prev : [...prev, compraCriadaId],
                            );
                          }
                          setNovaParcInlineAberto(false);
                        }}
                        className="btn-base btn-sm btn-primary"
                      >
                        Salvar parcela
                      </button>
                    </div>
                  </div>
                )}

                {parcFiltradas.length === 0 ? (
                  <p className="text-xs py-2" style={{ color: 'var(--color-text-muted)' }}>
                    {parcItens.length === 0
                      ? 'Nenhuma compra parcelada cadastrada nesta fatura ainda. Use "Nova parcela / compra" acima para lançar.'
                      : 'Nenhuma parcela encontrada neste filtro.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {parcFiltradas.map((i) => {
                      const ehObs = i.origem === 'parcelamento_observado';
                      const marcada = ehObs
                        ? chavesParcIncluidas.includes(i.chave)
                        : idsComprasIncluidas.includes(i.entidadeId);
                      const editandoEste = itemEditInlineChave === i.chave;

                      return (
                        <div
                          key={i.chave}
                          className="rounded-xl p-3 border transition-colors space-y-2"
                          style={{
                            backgroundColor: marcada
                              ? 'var(--color-success-bg)'
                              : 'var(--color-surface-subtle)',
                            borderColor: marcada
                              ? 'var(--color-success-border)'
                              : 'var(--color-border)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={marcada}
                              onClick={() => {
                                if (ehObs) {
                                  setChavesParcIncluidas((prev) =>
                                    marcada
                                      ? prev.filter((c) => c !== i.chave)
                                      : [...prev, i.chave],
                                  );
                                } else {
                                  setIdsComprasIncluidas((prev) =>
                                    marcada
                                      ? prev.filter((id) => id !== i.entidadeId)
                                      : [...prev, i.entidadeId],
                                  );
                                }
                              }}
                              className="flex items-center gap-3 text-left flex-1 min-w-0 min-h-[40px]"
                            >
                              <span
                                className="w-5 h-5 rounded-md shrink-0 flex items-center justify-center border-2"
                                style={{
                                  backgroundColor: marcada ? 'var(--color-success)' : 'var(--color-surface)',
                                  borderColor: marcada ? 'var(--color-success)' : 'var(--color-border-strong)',
                                  color: 'var(--color-on-success)',
                                }}
                                aria-hidden="true"
                              >
                                {marcada && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block font-semibold text-sm truncate">
                                  {i.titulo}
                                </span>
                                <span
                                  className="block text-[11px] font-medium"
                                  style={{
                                    color: marcada ? 'var(--color-success)' : 'var(--color-warning)',
                                  }}
                                >
                                  {marcada
                                    ? 'Já caiu no banco'
                                    : 'Ainda vai cair (+ soma na fatura)'}
                                </span>
                              </span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <strong className="font-display text-sm tabular-nums mr-1">
                                <MoneyText value={i.valorCentavos} />
                              </strong>
                              <button
                                type="button"
                                aria-label={`Editar ${i.titulo}`}
                                onClick={() => {
                                  const compraPai = !ehObs
                                    ? cartaoAtivo.compras.find((c) => c.id === i.entidadeId)
                                    : null;
                                  const valorEd = compraPai
                                    ? Math.abs(compraPai.valorTotalCentavos)
                                    : Math.abs(i.valorCentavos);
                                  const nomeEd = compraPai
                                    ? compraPai.descricao
                                    : i.titulo.replace(/\s*\(\d+\/\d+\)$/, '');
                                  setItemEditInlineChave(editandoEste ? null : i.chave);
                                  setInlineNome(nomeEd);
                                  setInlineValStr(centavosParaInput(valorEd));
                                }}
                                className="btn-base btn-sm btn-ghost"
                                title="Editar nome ou valor"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Excluir ${i.titulo}`}
                                onClick={() => {
                                  if (ehObs) {
                                    setChavesParcIncluidas((prev) =>
                                      prev.filter((c) => c !== i.chave),
                                    );
                                  } else {
                                    setIdsComprasIncluidas((prev) =>
                                      prev.filter((id) => id !== i.entidadeId),
                                    );
                                  }
                                  void atualizarEstado(
                                    (atual) =>
                                      ehObs
                                        ? excluirParcelamentoObservado(
                                            atual,
                                            cartaoAtivo.id,
                                            i.entidadeId,
                                          )
                                        : excluirCompraCartao(atual, cartaoAtivo.id, i.entidadeId),
                                    {
                                      permitirDesfazer: true,
                                      toast: { tipo: 'info', titulo: `"${i.titulo}" excluído` },
                                    },
                                  );
                                }}
                                className="btn-base btn-sm btn-ghost"
                                style={{ color: 'var(--color-danger)' }}
                                title="Excluir parcela/compra"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {editandoEste && (
                            <div
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) e.preventDefault();
                              }}
                              className="pt-2 border-t grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                              style={{ borderColor: 'var(--color-border)' }}
                            >
                              <div className="sm:col-span-5">
                                <input
                                  type="text"
                                  aria-label="Novo nome"
                                  value={inlineNome}
                                  onChange={(e) => setInlineNome(e.target.value)}
                                  className="input-field min-h-[38px] text-sm"
                                />
                              </div>
                              <div className="sm:col-span-4">
                                <MoneyInput
                                  label={ehObs ? 'Valor da parcela' : 'Valor total'}
                                  value={inlineValStr}
                                  onChange={(raw) => setInlineValStr(raw)}
                                />
                              </div>
                              <div className="sm:col-span-3 flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const val = parseBRLParaCentavos(inlineValStr);
                                    if (!inlineNome.trim() || !val || val <= 0) return;
                                    await atualizarEstado(
                                      (atual) =>
                                        ehObs
                                          ? editarParcelamentoObservado(
                                              atual,
                                              cartaoAtivo.id,
                                              i.entidadeId,
                                              { estabelecimento: inlineNome, valorParcelaCentavos: val },
                                            )
                                          : editarCompraCartao(atual, cartaoAtivo.id, i.entidadeId, {
                                              descricao: inlineNome,
                                              valorTotalCentavos: val,
                                            }),
                                      {
                                        permitirDesfazer: true,
                                        toast: { tipo: 'sucesso', titulo: 'Parcela atualizada' },
                                      },
                                    );
                                    setItemEditInlineChave(null);
                                  }}
                                  className="btn-base btn-sm btn-primary flex-1"
                                >
                                  Salvar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Modal: Add Installment / Purchase Directly to Credit Card */}
      <Modal
        open={modalNovaParcela}
        onClose={() => setModalNovaParcela(false)}
        title={`Nova compra ou parcelamento — ${cartaoAtivo.nome}`}
        subtitle="Informe o valor da parcela (ou o total) e quantas vezes foi parcelado. As parcelas entram automaticamente nas faturas dos meses seguintes."
        maxWidth="md"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalNovaParcela(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="form-nova-parcela-cartao"
              className="btn-base btn-primary"
            >
              Salvar no cartão
            </button>
          </div>
        }
      >
        {(() => {
          const valNum = parseBRLParaCentavos(novaParcValStr) ?? 0;
          const qtdSegura = Math.max(1, Math.min(36, novaParcQtd || 1));
          const totalCalculado =
            valNum > 0
              ? novaParcModoValor === 'parcela'
                ? valNum * qtdSegura
                : valNum
              : 0;
          const parcelaCalculada =
            totalCalculado > 0 ? Math.round(totalCalculado / qtdSegura) : 0;
          const opcoesMeses = listarCompetencias(
            adicionarMeses(competenciaSelecionada, -1),
            12,
          );

          return (
            <form
              id="form-nova-parcela-cartao"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!novaParcDesc.trim() || totalCalculado <= 0) return;
                await atualizarEstado(
                  (atual) =>
                    registrarCompraCartao(atual, {
                      cartaoId: cartaoAtivo.id,
                      descricao: novaParcDesc.trim(),
                      categoriaId: null,
                      dataCompra: atual.dataReferenciaHoje,
                      valorTotalCentavos: totalCalculado,
                      quantidadeParcelas: qtdSegura,
                      primeiroMesVencimento: novaParcMes,
                      incluidaNaReferencia: novaParcJaNoBanco,
                    }).estado,
                  {
                    permitirDesfazer: true,
                    toast: {
                      tipo: 'sucesso',
                      titulo:
                        qtdSegura > 1
                          ? `"${novaParcDesc.trim()}" cadastrada em ${qtdSegura}x`
                          : `"${novaParcDesc.trim()}" cadastrada no cartão`,
                      descricao: `A partir da fatura de ${formatarCompetenciaBR(novaParcMes, true)}.`,
                    },
                  },
                );
                setModalNovaParcela(false);
              }}
              className="space-y-4"
            >
              <div>
                <label htmlFor="np-desc" className="block text-sm font-medium mb-1">
                  O que foi comprado?
                </label>
                <input
                  id="np-desc"
                  type="text"
                  value={novaParcDesc}
                  onChange={(e) => setNovaParcDesc(e.target.value)}
                  placeholder="Ex.: Geladeira, Tênis, Mercado Livre"
                  className="input-field"
                  required
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                  Como você prefere informar o valor?
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={novaParcModoValor === 'parcela'}
                    onClick={() => setNovaParcModoValor('parcela')}
                    className={`btn-base btn-sm ${
                      novaParcModoValor === 'parcela' ? 'btn-primary' : 'btn-secondary'
                    }`}
                  >
                    Valor de cada parcela
                  </button>
                  <button
                    type="button"
                    aria-pressed={novaParcModoValor === 'total'}
                    onClick={() => setNovaParcModoValor('total')}
                    className={`btn-base btn-sm ${
                      novaParcModoValor === 'total' ? 'btn-primary' : 'btn-secondary'
                    }`}
                  >
                    Valor total da compra
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <MoneyInput
                  label={
                    novaParcModoValor === 'parcela'
                      ? 'Valor da parcela (R$)'
                      : 'Valor total (R$)'
                  }
                  value={novaParcValStr}
                  onChange={(raw) => setNovaParcValStr(raw)}
                  placeholder="Ex.: 150,00"
                />
                <div>
                  <label htmlFor="np-qtd" className="block text-sm font-medium mb-1">
                    Quantas parcelas? (1 a 36)
                  </label>
                  <IntegerInput
                    id="np-qtd"
                    ariaLabel="Quantidade de parcelas"
                    min={1}
                    max={36}
                    value={novaParcQtd}
                    onChange={(v) => setNovaParcQtd(Math.max(1, Math.min(36, v ?? 1)))}
                  />
                  <p className="text-[11px] mt-1" style={{ color: 'var(--color-text-muted)' }}>
                    Se já pagou algumas, informe só quantas parcelas ainda faltam.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="np-mes" className="block text-sm font-medium mb-1">
                  Fatura da primeira parcela desta lista
                </label>
                <select
                  id="np-mes"
                  value={novaParcMes}
                  onChange={(e) => setNovaParcMes(e.target.value)}
                  className="input-field"
                >
                  {opcoesMeses.map((comp) => (
                    <option key={comp} value={comp}>
                      {formatarCompetenciaBR(comp)}
                    </option>
                  ))}
                </select>
              </div>

              {totalCalculado > 0 && (
                <div className="surface-subtle p-3 rounded-xl text-sm">
                  <p className="font-semibold">
                    {qtdSegura > 1 ? (
                      <>
                        {qtdSegura}x de <MoneyText value={parcelaCalculada} />{' '}
                        <span className="font-normal" style={{ color: 'var(--color-text-secondary)' }}>
                          (total <MoneyText value={totalCalculado} />)
                        </span>
                      </>
                    ) : (
                      <>
                        À vista: <MoneyText value={totalCalculado} />
                      </>
                    )}
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    {qtdSegura > 1
                      ? `Entra nas faturas de ${formatarCompetenciaBR(novaParcMes, true)} até ${formatarCompetenciaBR(adicionarMeses(novaParcMes, qtdSegura - 1), true)}.`
                      : `Entra na fatura de ${formatarCompetenciaBR(novaParcMes, true)}.`}
                  </p>
                </div>
              )}

              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={novaParcJaNoBanco}
                  onChange={(e) => setNovaParcJaNoBanco(e.target.checked)}
                  className="mt-1 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">
                    A parcela de {formatarCompetenciaBR(novaParcMes, true)} já aparece no valor da fatura no app do banco
                  </strong>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Marque se ela já está somada no valor atual do banco (evita somar duas vezes neste mês; os próximos meses continuam previstos normalmente).
                  </span>
                </span>
              </label>
            </form>
          );
        })()}
      </Modal>

      {/* Modal: Edit Installment / Purchase from Card Page */}
      <Modal
        open={itemParcelaEditar !== null}
        onClose={() => setItemParcelaEditar(null)}
        title="Editar parcela ou compra"
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!itemParcelaEditar) return;
            const val = parseBRLParaCentavos(itemParcEdValStr);
            if (!itemParcEdNome.trim() || !val || val <= 0) return;
            await atualizarEstado(
              (atual) =>
                itemParcelaEditar.origem === 'parcelamento_observado'
                  ? editarParcelamentoObservado(atual, cartaoAtivo.id, itemParcelaEditar.entidadeId, {
                      estabelecimento: itemParcEdNome,
                      valorParcelaCentavos: val,
                    })
                  : editarCompraCartao(atual, cartaoAtivo.id, itemParcelaEditar.entidadeId, {
                      descricao: itemParcEdNome,
                      valorTotalCentavos: val,
                    }),
              {
                permitirDesfazer: true,
                toast: { tipo: 'sucesso', titulo: 'Item da fatura atualizado' },
              },
            );
            setItemParcelaEditar(null);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="ep-nome" className="block text-sm font-medium mb-1">
              Descrição / loja
            </label>
            <input
              id="ep-nome"
              type="text"
              value={itemParcEdNome}
              onChange={(e) => setItemParcEdNome(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <MoneyInput
            label={
              itemParcelaEditar?.origem === 'parcelamento_observado'
                ? 'Valor da parcela (R$)'
                : 'Valor total da compra (R$)'
            }
            value={itemParcEdValStr}
            onChange={(raw) => setItemParcEdValStr(raw)}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setItemParcelaEditar(null)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Confirm Delete Credit Card */}
      <Modal
        open={confirmarExcluirCartao}
        onClose={() => setConfirmarExcluirCartao(false)}
        title={`Excluir cartão "${cartaoAtivo.nome}"`}
        subtitle="Você pode desfazer logo após excluir."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm">
            Tem certeza que deseja excluir o cartão <strong>{cartaoAtivo.nome}</strong> junto com
            suas assinaturas e faturas previstas?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmarExcluirCartao(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                await atualizarEstado((atual) => excluirCartaoCredito(atual, cartaoAtivo.id), {
                  permitirDesfazer: true,
                  toast: { tipo: 'info', titulo: `Cartão "${cartaoAtivo.nome}" excluído` },
                });
                setConfirmarExcluirCartao(false);
              }}
              className="btn-base btn-danger"
            >
              Excluir cartão
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Close Invoice */}
      <Modal
        open={modalFechar}
        onClose={() => setModalFechar(false)}
        title="Confirmar fechamento da fatura"
        subtitle="O total fechado substitui a referência ou a média. A conta corrente só é debitada no pagamento."
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (totalFechadoCentavos === null) return;
            await atualizarEstado(
              (atual) =>
                fecharFaturaCartao(
                  atual,
                  cartaoAtivo.id,
                  competenciaSelecionada,
                  totalFechadoCentavos,
                  atual.dataReferenciaHoje,
                ),
              {
                permitirDesfazer: true,
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Fatura fechada',
                  descricao: `Total fechado em ${formatBRL(totalFechadoCentavos)} sem débito no caixa até o pagamento.`,
                },
              },
            );
            setModalFechar(false);
          }}
          className="space-y-4"
        >
          <MoneyInput
            label="Total exato da fatura fechada"
            value={totalFechadoStr}
            onChange={(raw, c) => {
              setTotalFechadoStr(raw);
              setTotalFechadoCentavos(c);
            }}
            allowNegative
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalFechar(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Confirmar fechamento
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Mark Invoice Already Paid Outside App (No Bank Debit) */}
      <Modal
        open={modalJaPaga}
        onClose={() => setModalJaPaga(false)}
        title={`Fatura já paga — ${cartaoAtivo.nome}`}
        subtitle={`Use se a fatura de ${formatarCompetenciaBR(competenciaSelecionada, true)} já estava paga antes de você informar seu saldo atual.`}
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            Esta opção marca a fatura de{' '}
            <strong>{formatarCompetenciaBR(competenciaSelecionada, true)}</strong> como quitada{' '}
            <strong>sem descontar nada do saldo das suas contas</strong>. Se precisar, você pode
            desfazer logo em seguida.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalJaPaga(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                await atualizarEstado(
                  (atual) =>
                    marcarFaturaJaPagaSemDebitarSaldo(
                      atual,
                      cartaoAtivo.id,
                      competenciaSelecionada,
                      atual.dataReferenciaHoje,
                    ),
                  {
                    permitirDesfazer: true,
                    toast: {
                      tipo: 'sucesso',
                      titulo: 'Fatura marcada como já paga',
                      descricao: `A fatura de ${formatarCompetenciaBR(competenciaSelecionada, true)} foi encerrada sem alterar o saldo bancário.`,
                    },
                  },
                );
                setModalJaPaga(false);
              }}
              className="btn-base btn-primary"
            >
              Confirmar (sem debitar saldo)
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal: Pay Invoice (Full or Partial, Idempotent!) */}
      <Modal
        open={modalPagar}
        onClose={() => setModalPagar(false)}
        title={`Pagar fatura — ${cartaoAtivo.nome}`}
        subtitle="Um pagamento parcial deixa a diferença pendente com alerta de encargos. Protegido contra clique duplo."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valorPagarCentavos || valorPagarCentavos <= 0) return;
            await atualizarEstado(
              (atual) =>
                pagarFaturaCartao(atual, {
                  cartaoId: cartaoAtivo.id,
                  mesVencimento: competenciaSelecionada,
                  contaId: contaPagId,
                  valorCentavos: valorPagarCentavos,
                  dataPagamento: dataPag,
                  idempotencyKey: pagKey,
                }).estado,
              {
                permitirDesfazer: true,
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Pagamento registrado',
                  descricao: `${formatBRL(valorPagarCentavos)} debitados em ${formatarDataBR(dataPag)}.`,
                },
              },
            );
            setModalPagar(false);
          }}
          className="space-y-4"
        >
          <MoneyInput
            label="Valor do pagamento"
            value={valorPagarStr}
            onChange={(raw, c) => {
              setValorPagarStr(raw);
              setValorPagarCentavos(c);
            }}
            autoFocus
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pf-conta" className="block text-xs font-semibold mb-1">
                Conta de saída
              </label>
              <select
                id="pf-conta"
                value={contaPagId}
                onChange={(e) => setContaPagId(e.target.value)}
                className="input-field"
              >
                {estado.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pf-data" className="block text-xs font-semibold mb-1">
                Data do pagamento
              </label>
              <input
                id="pf-data"
                type="date"
                value={dataPag}
                onChange={(e) => setDataPag(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalPagar(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Confirmar pagamento
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Refund (Estorno) */}
      <Modal
        open={modalEstorno}
        onClose={() => setModalEstorno(false)}
        title="Registrar estorno na fatura"
        subtitle="Compensa o valor na fatura indicada pela operadora preservando a compra original."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!estornoCentavos || estornoCentavos <= 0) return;
            await atualizarEstado(
              (atual) =>
                registrarCompraCartao(atual, {
                  cartaoId: cartaoAtivo.id,
                  descricao: estornoDesc.trim() || 'Estorno de compra',
                  categoriaId: null,
                  dataCompra: atual.dataReferenciaHoje,
                  valorTotalCentavos: estornoCentavos,
                  quantidadeParcelas: 1,
                  primeiroMesVencimento: estornoMes,
                  ehEstorno: true,
                }).estado,
              {
                permitirDesfazer: true,
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Estorno registrado',
                  descricao: `${formatBRL(estornoCentavos)} creditados na fatura de ${formatarCompetenciaBR(estornoMes, true)}.`,
                },
              },
            );
            setModalEstorno(false);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="est-desc" className="block text-sm font-medium mb-1">
              Descrição do estorno
            </label>
            <input
              id="est-desc"
              type="text"
              value={estornoDesc}
              onChange={(e) => setEstornoDesc(e.target.value)}
              placeholder="Ex.: Devolução compra loja"
              className="input-field"
            />
          </div>
          <MoneyInput
            label="Valor estornado"
            value={estornoStr}
            onChange={(raw, c) => {
              setEstornoStr(raw);
              setEstornoCentavos(c);
            }}
          />
          <div>
            <label htmlFor="est-mes" className="block text-sm font-medium mb-1">
              Fatura onde o crédito aparecerá (AAAA-MM)
            </label>
            <input
              id="est-mes"
              type="month"
              value={estornoMes}
              onChange={(e) => setEstornoMes(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalEstorno(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar estorno
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Anchor Observed Installment (Tests 26 & 27) */}
      <Modal
        open={parcAncorar !== null}
        onClose={() => setParcAncorar(null)}
        title={`Confirmar cronograma — ${parcAncorar?.estabelecimento ?? ''}`}
        subtitle="Informe o número da próxima parcela e a fatura em que vencerá. O app gera apenas as parcelas restantes até o total."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!parcAncorar) return;
            const valC = parseBRLParaCentavos(ancValorStr);
            const proxNum = Math.max(1, Math.min(60, Number(ancProxNum) || 1));
            const qtdNum = Math.max(proxNum, Math.min(60, Number(ancQtd) || proxNum));
            await atualizarEstado(
              (atual) =>
                confirmarAncoraParcelamentoObservado(atual, cartaoAtivo.id, parcAncorar.id, {
                  quantidadeOriginal: qtdNum,
                  valorParcelaCentavos: valC ?? undefined,
                  proximaParcelaNumero: proxNum,
                  proximoMesVencimento: ancProxMes,
                  diaPrevistoLancamento: parseDiaOpcional(ancDiaLanc),
                }),
              {
                permitirDesfazer: true,
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Parcelamento ancorado',
                  descricao: 'Somente as parcelas restantes serão projetadas a partir da competência informada.',
                },
              },
            );
            setParcAncorar(null);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="anc-prox" className="block text-xs font-semibold mb-1">
                Número da próxima parcela
              </label>
              <IntegerInput
                id="anc-prox"
                ariaLabel="Número da próxima parcela"
                showStepper
                min={1}
                max={60}
                value={ancProxNum ? Number(ancProxNum) : null}
                fallbackValue={1}
                onChange={(v) => setAncProxNum(v === null ? '' : String(v))}
              />
            </div>
            <div>
              <label htmlFor="anc-qtd" className="block text-xs font-semibold mb-1">
                Total original de parcelas
              </label>
              <IntegerInput
                id="anc-qtd"
                ariaLabel="Total original de parcelas"
                showStepper
                min={1}
                max={60}
                value={ancQtd ? Number(ancQtd) : null}
                fallbackValue={Math.max(1, Number(ancProxNum) || 1)}
                onChange={(v) => setAncQtd(v === null ? '' : String(v))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="anc-mes" className="block text-xs font-semibold mb-1">
                Mês de vencimento desta parcela
              </label>
              <input
                id="anc-mes"
                type="month"
                value={ancProxMes}
                onChange={(e) => setAncProxMes(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <div>
              <label htmlFor="anc-dia" className="block text-xs font-semibold mb-1">
                Dia previsto de lançamento (opcional)
              </label>
              <input
                id="anc-dia"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={ancDiaLanc}
                onChange={(e) => setAncDiaLanc(e.target.value.replace(/\D/g, '').slice(0, 2))}
                className="input-field tabular-nums"
              />
            </div>
          </div>
          <MoneyInput
            label="Valor confirmado da parcela"
            value={ancValorStr}
            onChange={(raw) => setAncValorStr(raw)}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setParcAncorar(null)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Confirmar cronograma
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Detail Grouped Subscriptions (Test 22) */}
      <Modal
        open={grupoDetalharId !== null}
        onClose={() => setGrupoDetalharId(null)}
        title="Detalhar assinaturas agrupadas"
        subtitle="Os serviços individuais substituirão o grupo sem somar duas vezes."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!grupoDetalharId) return;
            const validos = detLinhas
              .map((l) => ({
                nome: l.nome.trim(),
                valorPrevistoCentavos: parseBRLParaCentavos(l.valor) ?? 0,
              }))
              .filter((l) => l.nome && l.valorPrevistoCentavos > 0);
            if (validos.length === 0) return;

            await atualizarEstado(
              (atual) =>
                detalharGrupoAssinaturas(atual, cartaoAtivo.id, grupoDetalharId, validos),
              {
                permitirDesfazer: true,
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Grupo detalhado com sucesso',
                  descricao: 'O total abrangido foi substituído pelos serviços individuais.',
                },
              },
            );
            setGrupoDetalharId(null);
          }}
          className="space-y-3"
        >
          {detLinhas.map((linha, idx) => (
            <div key={idx} className="grid grid-cols-5 gap-2">
              <input
                type="text"
                aria-label={`Nome do serviço ${idx + 1}`}
                placeholder={`Serviço ${idx + 1}`}
                value={linha.nome}
                onChange={(e) =>
                  setDetLinhas((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, nome: e.target.value } : item)),
                  )
                }
                className="input-field col-span-3 min-w-0 text-sm"
              />
              <input
                type="text"
                inputMode="decimal"
                aria-label={`Valor do serviço ${idx + 1}`}
                placeholder="Valor (ex: 19,90)"
                value={linha.valor}
                onChange={(e) =>
                  setDetLinhas((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, valor: e.target.value } : item)),
                  )
                }
                className="input-field col-span-2 min-w-0 text-sm tabular-nums"
              />
            </div>
          ))}
          <button
            type="button"
            onClick={() => setDetLinhas((prev) => [...prev, { nome: '', valor: '' }])}
            className="btn-base btn-sm btn-ghost"
          >
            <Plus className="w-4 h-4" /> Adicionar linha
          </button>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGrupoDetalharId(null)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Substituir grupo
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
