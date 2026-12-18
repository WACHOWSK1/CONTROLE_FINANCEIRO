import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  CreditCard,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  Moon,
  Sparkles,
  Sun,
  Wallet,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  aplicarPreferenciasPainel,
  aplicarRespostaAjudaDezembro,
  aplicarRespostaCoberturaFaturaEmLote,
  aplicarRespostaConsignado,
  aplicarRespostaDatasCartao,
  aplicarRespostaDatasRenda,
  aplicarRespostaEncargosConta,
  aplicarRespostaParcelamentos,
  aplicarRespostaPerfilRealidade,
  aplicarRespostaRecorrenciaSituacao,
  contarPendenciasEntrevista,
  gerarPassosEntrevista,
  listarMesesProximosParaSelecao,
  listarParcelamentosPendentes,
  listarParcelasObservadasAConferirNaFatura,
  listarRecorrenciasAConferirNaFatura,
  obterPrimeiraFaturaAbertaComReferencia,
  type DecisaoParcelamentoEntrevista,
  type ParcelaObservadaAConferir,
  type PassoEntrevista,
} from '../domain/interview';
import { calcularSaldosContas } from '../domain/cashflow';
import { gerarDiagnosticoFinanceiro } from '../domain/assistant';
import { extrairCompetencia, formatarCompetenciaBR } from '../domain/date';
import { centavosParaInput, formatBRL, mascararTextoSePrivado } from '../domain/money';
import type {
  Centavos,
  EstadoApp,
  EstadoCobertura,
  SituacaoRecorrencia,
} from '../domain/types';
import { Badge, Card, IntegerInput, MoneyInput, MoneyText } from '../components/ui/Primitives';
import { criarPerfilFinanceiroPadrao } from '../domain/actions';
import {
  RealityProfileStep,
  type RealityProfileDraft,
} from '../components/interview/RealityProfileStep';
import { InterviewDiagnosisSummary } from '../components/interview/InterviewDiagnosisSummary';

interface OptionCardProps {
  selected: boolean;
  onClick: () => void;
  title: string;
  description?: string;
  badge?: string;
}

const OptionCard: React.FC<OptionCardProps> = ({
  selected,
  onClick,
  title,
  description,
  badge,
}) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    onClick={onClick}
    className="w-full text-left rounded-2xl p-4 min-h-[60px] transition-all flex items-start gap-3.5 border-2"
    style={{
      backgroundColor: selected ? 'var(--color-primary-soft)' : 'var(--color-surface)',
      borderColor: selected ? 'var(--color-primary)' : 'var(--color-border-strong)',
    }}
  >
    <span
      className="w-6 h-6 rounded-full shrink-0 mt-0.5 flex items-center justify-center border-2 transition-colors"
      style={{
        backgroundColor: selected ? 'var(--color-primary)' : 'transparent',
        borderColor: selected ? 'var(--color-primary)' : 'var(--color-border-strong)',
        color: 'var(--color-on-primary)',
      }}
      aria-hidden="true"
    >
      {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
    </span>
    <span className="flex-1 min-w-0">
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-[15px] leading-snug">{title}</span>
        {badge && <Badge variant="positivo">{badge}</Badge>}
      </span>
      {description && (
        <span
          className="block text-xs sm:text-[13px] mt-1 leading-relaxed"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          {description}
        </span>
      )}
    </span>
  </button>
);

interface DayPickerProps {
  label: string;
  helper?: string;
  sugestoes: number[];
  valor: number | null;
  onChange: (dia: number | null) => void;
  rotuloNaoSei?: string;
  idPrefix: string;
}

const DayPicker: React.FC<DayPickerProps> = ({
  label,
  helper,
  sugestoes,
  valor,
  onChange,
  rotuloNaoSei = 'Não sei agora',
  idPrefix,
}) => {
  const [modoOutro, setModoOutro] = useState(
    () => valor !== null && !sugestoes.includes(valor),
  );
  const [outroStr, setOutroStr] = useState(() =>
    valor !== null && !sugestoes.includes(valor) ? String(valor) : '',
  );

  useEffect(() => {
    if (valor !== null && !sugestoes.includes(valor)) {
      setModoOutro(true);
      setOutroStr(String(valor));
    }
  }, [valor, sugestoes]);

  const outroInvalido =
    outroStr !== '' && (!Number.isInteger(Number(outroStr)) || Number(outroStr) < 1 || Number(outroStr) > 31);

  return (
    <div className="space-y-2.5">
      <div>
        <p className="text-sm font-bold">{label}</p>
        {helper && (
          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
            {helper}
          </p>
        )}
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {sugestoes.map((dia) => {
          const ativo = !modoOutro && valor === dia;
          return (
            <button
              key={dia}
              type="button"
              aria-pressed={ativo}
              onClick={() => {
                setModoOutro(false);
                onChange(dia);
              }}
              className="min-h-[48px] px-2 rounded-xl text-sm font-semibold border-2 transition-colors tabular-nums"
              style={{
                backgroundColor: ativo ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
              }}
            >
              Dia {dia}
            </button>
          );
        })}

        <button
          type="button"
          aria-pressed={modoOutro}
          onClick={() => {
            setModoOutro(true);
            const parsed = Number(outroStr);
            if (outroStr !== '' && Number.isInteger(parsed) && parsed >= 1 && parsed <= 31) {
              onChange(parsed);
            } else {
              onChange(null);
            }
          }}
          className="min-h-[48px] px-2 rounded-xl text-sm font-semibold border-2 transition-colors"
          style={{
            backgroundColor: modoOutro ? 'var(--color-primary-soft)' : 'var(--color-surface)',
            borderColor: modoOutro ? 'var(--color-primary)' : 'var(--color-border-strong)',
            color: modoOutro ? 'var(--color-primary)' : 'var(--color-text)',
          }}
        >
          Outro dia
        </button>
      </div>

      {modoOutro && (
        <div className="surface-subtle p-3 space-y-1.5">
          <div className="flex items-center gap-3">
            <label htmlFor={`${idPrefix}-outro`} className="text-xs font-semibold shrink-0">
              Digite o dia (1 a 31):
            </label>
            <input
              id={`${idPrefix}-outro`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              enterKeyHint="done"
              autoComplete="off"
              value={outroStr}
              aria-invalid={outroInvalido}
              onChange={(e) => {
                const dig = e.target.value.replace(/\D/g, '').slice(0, 2);
                setOutroStr(dig);
                const n = Number(dig);
                if (dig !== '' && Number.isInteger(n) && n >= 1 && n <= 31) {
                  onChange(n);
                } else {
                  onChange(null);
                }
              }}
              placeholder="Ex.: 7"
              className="input-field max-w-[120px] tabular-nums"
              style={outroInvalido ? { borderColor: 'var(--color-danger)' } : undefined}
            />
          </div>
          {outroInvalido && (
            <p className="text-xs" style={{ color: 'var(--color-danger)' }}>
              Informe um dia entre 1 e 31.
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        aria-pressed={!modoOutro && valor === null}
        onClick={() => {
          setModoOutro(false);
          setOutroStr('');
          onChange(null);
        }}
        className="w-full min-h-[46px] px-4 rounded-xl text-sm font-medium border flex items-center justify-center gap-2 transition-colors"
        style={{
          backgroundColor:
            !modoOutro && valor === null ? 'var(--color-surface-muted)' : 'transparent',
          borderColor:
            !modoOutro && valor === null
              ? 'var(--color-primary)'
              : 'var(--color-border-strong)',
          color:
            !modoOutro && valor === null
              ? 'var(--color-text)'
              : 'var(--color-text-secondary)',
        }}
      >
        <HelpCircle className="w-4 h-4 shrink-0" />
        {rotuloNaoSei}
      </button>
    </div>
  );
};

export const PostImportInterviewPage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    atualizarEstado,
    concluirEntrevistaGuiada,
    temaEfetivo,
    alternarTemaRapido,
    privacidade,
  } = useApp();

  const fmtValor = (centavos: Centavos | null | undefined) =>
    formatBRL(centavos, { privacidade });
  const mask = (texto: string) => mascararTextoSePrivado(texto, privacidade);
  // Freeze resume detection at mount so toggling theme on the welcome screen never mutates the heading live
  const [ehRetomada] = useState(() =>
    estado.importacao
      ? estado.atualizadoEm !== estado.importacao.importadoEm
      : estado.revisaoLocal > 1,
  );
  const [precisavaConfirmarPrimeiraParcela] = useState(
    () => Boolean(estado.consignado && !estado.consignado.pendenciaConciliacaoResolvida),
  );

  // Freeze the step sequence when the interview mounts so answering a question
  // never shifts step numbers or breaks the "Voltar" button.
  const [passos, setPassos] = useState<PassoEntrevista[]>(() => gerarPassosEntrevista(estado));
  const [indice, setIndice] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const stepperRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Snapshot card items per step so user can freely toggle choices back and forth
  const [candidatasPorCartao] = useState<Record<string, string[]>>(() => {
    const mapa: Record<string, string[]> = {};
    for (const c of estado.cartoes) {
      mapa[c.id] = c.recorrenciasMensais
        .filter((r) => !r.substituidaPorDetalhes && r.situacao === 'a_confirmar')
        .map((r) => r.id);
    }
    return mapa;
  });

  const [recorrenciasAConferirPorCartao, setRecorrenciasAConferirPorCartao] = useState<
    Record<string, string[]>
  >(() => {
    const mapa: Record<string, string[]> = {};
    for (const c of estado.cartoes) {
      const fat = obterPrimeiraFaturaAbertaComReferencia(c);
      if (fat) {
        mapa[c.id] = listarRecorrenciasAConferirNaFatura(c, fat.mesVencimento).map((r) => r.id);
      }
    }
    return mapa;
  });

  const [parcelasAConferirPorCartao] = useState<Record<string, ParcelaObservadaAConferir[]>>(() => {
    const mapa: Record<string, ParcelaObservadaAConferir[]> = {};
    for (const c of estado.cartoes) {
      const fat = obterPrimeiraFaturaAbertaComReferencia(c);
      if (fat) {
        mapa[c.id] = listarParcelasObservadasAConferirNaFatura(c, fat.mesVencimento);
      }
    }
    return mapa;
  });

  const [parcelasPendentesPorCartao] = useState<Record<string, string[]>>(() => {
    const mapa: Record<string, string[]> = {};
    for (const c of estado.cartoes) {
      mapa[c.id] = listarParcelamentosPendentes(c).map((p) => p.id);
    }
    return mapa;
  });

  // ---- Per-step local draft states (initialized from current estado) ----

  // Step: encargos_conta (keyed per operational account so multi-account states never collide!)
  const [encargosPorConta, setEncargosPorConta] = useState<
    Record<string, { opcao: 'zero' | 'valor' | 'depois'; str: string; centavos: Centavos | null }>
  >(() => {
    const mapa: Record<
      string,
      { opcao: 'zero' | 'valor' | 'depois'; str: string; centavos: Centavos | null }
    > = {};
    for (const c of estado.contas.filter((x) => x.incluirNoCaixaOperacional)) {
      const opcao: 'zero' | 'valor' | 'depois' =
        c.encargosPendentesCentavos === 0
          ? 'zero'
          : c.encargosPendentesCentavos !== null && c.encargosPendentesCentavos > 0
            ? 'valor'
            : 'depois';
      mapa[c.id] = {
        opcao,
        str: c.encargosPendentesCentavos ? centavosParaInput(c.encargosPendentesCentavos) : '',
        centavos: c.encargosPendentesCentavos ?? null,
      };
    }
    return mapa;
  });

  // Step: ajuda_dezembro
  const [ajudaDezOpcao, setAjudaDezOpcao] = useState<'sim' | 'nao' | 'depois'>(() => {
    if (estado.dezembro?.contribuicaoDezembroRecebida === true) return 'sim';
    if (estado.dezembro?.contribuicaoDezembroRecebida === false) return 'nao';
    return 'depois';
  });

  // Step: datas_renda
  const [diaSalario, setDiaSalario] = useState<number | null>(
    () => estado.folha?.diaHabitualCredito ?? null,
  );
  const [diaAjuda, setDiaAjuda] = useState<number | null>(
    () => estado.ajudaMensal?.diaCredito ?? null,
  );

  // Step: datas_cartao (keyed by cartaoId)
  const [datasCartoes, setDatasCartoes] = useState<
    Record<string, { vencimento: number | null; fechamento: number | null }>
  >(() => {
    const m: Record<string, { vencimento: number | null; fechamento: number | null }> = {};
    for (const c of estado.cartoes) {
      m[c.id] = { vencimento: c.diaVencimento, fechamento: c.diaFechamento };
    }
    return m;
  });
  const [mostrarFechamentoCartao, setMostrarFechamentoCartao] = useState<Record<string, boolean>>({});

  // Step: recorrencias_confirmar (keyed by cartaoId -> recId -> situacao)
  const [decisoesRec, setDecisoesRec] = useState<
    Record<string, Record<string, SituacaoRecorrencia>>
  >(() => {
    const m: Record<string, Record<string, SituacaoRecorrencia>> = {};
    for (const c of estado.cartoes) {
      m[c.id] = {};
      for (const r of c.recorrenciasMensais) {
        if (r.situacao === 'a_confirmar') {
          m[c.id][r.id] = 'a_confirmar';
        }
      }
    }
    return m;
  });

  // Step: cobertura_fatura (keyed by cartaoId)
  const [coberturaCartoes, setCoberturaCartoes] = useState<Record<string, EstadoCobertura>>(() => {
    const m: Record<string, EstadoCobertura> = {};
    for (const c of estado.cartoes) {
      m[c.id] = 'a_conferir';
    }
    return m;
  });

  // Step: parcelas_revisao (keyed by cartaoId -> parcId -> decision)
  const mesBaseParcelas =
    estado.folha?.primeiroMesFinanciado ?? extrairCompetencia(estado.dataReferenciaHoje);
  const mesesOpcoes = useMemo(
    () => listarMesesProximosParaSelecao(mesBaseParcelas, 10),
    [mesBaseParcelas],
  );
  const [decisoesParcelas, setDecisoesParcelas] = useState<
    Record<string, Record<string, DecisaoParcelamentoEntrevista>>
  >(() => {
    const m: Record<string, Record<string, DecisaoParcelamentoEntrevista>> = {};
    for (const c of estado.cartoes) {
      m[c.id] = {};
      for (const p of c.parcelamentosObservados) {
        m[c.id][p.id] = {
          acao: 'depois',
          proximaParcelaNumero: p.proximaParcelaNumero ?? 1,
          quantidadeOriginal: p.quantidadeOriginal ?? 2,
          proximoMesVencimento: p.proximoMesVencimento ?? mesBaseParcelas,
          original: {
            proximaParcelaNumero: p.proximaParcelaNumero,
            quantidadeOriginal: p.quantidadeOriginal,
            proximoMesVencimento: p.proximoMesVencimento,
          },
        };
      }
    }
    return m;
  });

  // Step: consignado
  const [consigPrimeiraParc, setConsigPrimeiraParc] = useState<'sim' | 'depois'>(() =>
    estado.consignado?.pendenciaConciliacaoResolvida ? 'sim' : 'depois',
  );
  const [consigTemDDC, setConsigTemDDC] = useState<'nao' | 'sim'>(() =>
    estado.consignado?.saldoQuitacaoCentavos !== null ? 'sim' : 'nao',
  );
  const [ddcSaldoStr, setDdcSaldoStr] = useState(() =>
    estado.consignado?.saldoQuitacaoCentavos
      ? centavosParaInput(estado.consignado.saldoQuitacaoCentavos)
      : '',
  );
  const [ddcSaldoCentavos, setDdcSaldoCentavos] = useState<Centavos | null>(
    estado.consignado?.saldoQuitacaoCentavos ?? null,
  );
  const [ddcPrazoStr, setDdcPrazoStr] = useState(() =>
    estado.consignado?.prazoRestanteMeses ? String(estado.consignado.prazoRestanteMeses) : '',
  );

  // Step: estilo_painel (defaults to Modo Assistente on first run; preserves user choice when resuming)
  const [modoSimples, setModoSimples] = useState<boolean>(() =>
    estado.revisaoLocal > 1 ? estado.planejamento.modoRecuperacaoAtivo : true,
  );
  const [ativarMetasCorte, setAtivarMetasCorte] = useState<boolean>(
    () => estado.planejamento.metasDeCorteAtivas,
  );

  // Step: perfil_realidade (PDF Guide reality, habits & protection profile)
  const [perfilDraft, setPerfilDraft] = useState<RealityProfileDraft>(() => {
    const baseP = estado.perfilFinanceiro ?? criarPerfilFinanceiroPadrao();
    const temNeg = estado.contas.some(
      (c) => c.incluirNoCaixaOperacional && c.saldoInicialSemLimiteCentavos < 0,
    );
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
      usaChequeEspecialOuRotativo: baseP.usaChequeEspecialOuRotativo || temNeg,
      parcelasNaoCabemNaRenda: baseP.parcelasNaoCabemNaRenda,
      pisoCaixaDesejadoCentavos: baseP.pisoCaixaDesejadoCentavos,
      valorGatilhoImpulsoCentavos: baseP.valorGatilhoImpulsoCentavos,
      possuiInvestimentos: baseP.possuiInvestimentos,
      patrimonioInvestidoCentavos: baseP.patrimonioInvestidoCentavos,
    };
  });

  const passoAtual = passos[indice] ?? passos[0];
  const totalPassos = passos.length;
  const progressoPct = Math.round(((indice + 1) / Math.max(1, totalPassos)) * 100);
  const qtdPerguntasPendentesInicial = useMemo(
    () => passos.filter((p) => p.ehPendencia).length,
    [passos],
  );

  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);
  const diagnostico = useMemo(
    () => gerarDiagnosticoFinanceiro(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const pendenciasRestantesAgora = useMemo(
    () => contarPendenciasEntrevista(estado),
    [estado],
  );

  const economiaMensalMetas = useMemo(
    () =>
      estado.categorias.reduce(
        (acc, cat) =>
          acc + Math.max(0, cat.baseMensalCentavos - cat.metaTesteCentavos),
        0,
      ),
    [estado.categorias],
  );

  // Scroll smoothly to top & keep active desktop stepper pill centered on every step change
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    const el = stepperRefs.current[indice];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }
  }, [indice]);

  const contaEncargosAtualId =
    passoAtual.contaId ??
    estado.contas.find((c) => c.incluirNoCaixaOperacional && c.encargosPendentesCentavos === null)?.id ??
    estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
    'principal';
  const encargosAtual = encargosPorConta[contaEncargosAtualId] ?? {
    opcao: 'depois' as const,
    str: '',
    centavos: null,
  };
  const setEncargosAtual = (
    patch: Partial<{ opcao: 'zero' | 'valor' | 'depois'; str: string; centavos: Centavos | null }>,
  ) => {
    setEncargosPorConta((prev) => ({
      ...prev,
      [contaEncargosAtualId]: {
        ...(prev[contaEncargosAtualId] ?? { opcao: 'depois', str: '', centavos: null }),
        ...patch,
      },
    }));
  };

  const salvarPassoEAvancar = async () => {
    setSalvando(true);
    try {
      const p = passoAtual;
      let ok = true;

      if (p.tipo === 'encargos_conta') {
        const valor =
          encargosAtual.opcao === 'zero'
            ? 0
            : encargosAtual.opcao === 'valor' &&
                encargosAtual.centavos !== null &&
                encargosAtual.centavos >= 0
              ? encargosAtual.centavos
              : null;
        ok = await atualizarEstado((atual) =>
          aplicarRespostaEncargosConta(atual, valor, p.contaId),
        );
      } else if (p.tipo === 'ajuda_dezembro') {
        const resp =
          ajudaDezOpcao === 'sim' ? true : ajudaDezOpcao === 'nao' ? false : null;
        ok = await atualizarEstado((atual) => aplicarRespostaAjudaDezembro(atual, resp));
      } else if (p.tipo === 'datas_renda') {
        ok = await atualizarEstado((atual) =>
          aplicarRespostaDatasRenda(atual, diaSalario, diaAjuda),
        );
      } else if (p.tipo === 'datas_cartao' && p.cartaoId) {
        const d = datasCartoes[p.cartaoId] ?? { vencimento: null, fechamento: null };
        ok = await atualizarEstado((atual) =>
          aplicarRespostaDatasCartao(atual, p.cartaoId!, d.vencimento, d.fechamento),
        );
      } else if (p.tipo === 'recorrencias_confirmar' && p.cartaoId) {
        const decs = decisoesRec[p.cartaoId] ?? {};
        let proximoSnapshot: EstadoApp | null = null;
        ok = await atualizarEstado((atual) => {
          proximoSnapshot = aplicarRespostaRecorrenciaSituacao(atual, p.cartaoId!, decs);
          return proximoSnapshot;
        });
        // If newly confirmed recurrences need open-invoice coverage on this card, make sure cobertura_fatura covers them!
        if (ok && proximoSnapshot) {
          const cardAtualizado = (proximoSnapshot as EstadoApp).cartoes.find(
            (c) => c.id === p.cartaoId,
          );
          const fatAberta = cardAtualizado
            ? obterPrimeiraFaturaAbertaComReferencia(cardAtualizado)
            : null;
          if (cardAtualizado && fatAberta) {
            const novosIds = listarRecorrenciasAConferirNaFatura(
              cardAtualizado,
              fatAberta.mesVencimento,
            ).map((r) => r.id);
            if (novosIds.length > 0) {
              setRecorrenciasAConferirPorCartao((prev) => ({
                ...prev,
                [cardAtualizado.id]: Array.from(
                  new Set([...(prev[cardAtualizado.id] ?? []), ...novosIds]),
                ),
              }));
              setPassos((prevPassos) => {
                if (prevPassos.some((st) => st.id === `cobertura_fatura:${cardAtualizado.id}`)) {
                  return prevPassos;
                }
                const copia = [...prevPassos];
                copia.splice(indice + 1, 0, {
                  id: `cobertura_fatura:${cardAtualizado.id}`,
                  tipo: 'cobertura_fatura',
                  tituloCurto: `Fatura — ${cardAtualizado.nome}`,
                  ehPendencia: true,
                  cartaoId: cardAtualizado.id,
                  mesReferenciaFatura: fatAberta.mesVencimento,
                });
                return copia;
              });
            }
          }
        }
      } else if (p.tipo === 'cobertura_fatura' && p.cartaoId && p.mesReferenciaFatura) {
        const ids = recorrenciasAConferirPorCartao[p.cartaoId] ?? [];
        const parcelasAlvo = (parcelasAConferirPorCartao[p.cartaoId] ?? []).map((pa) => ({
          parcelamentoId: pa.parcelamentoId,
          numeroParcela: pa.numeroParcela,
        }));
        const cob = coberturaCartoes[p.cartaoId] ?? 'a_conferir';
        ok = await atualizarEstado((atual) =>
          aplicarRespostaCoberturaFaturaEmLote(
            atual,
            p.cartaoId!,
            p.mesReferenciaFatura!,
            ids,
            cob,
            parcelasAlvo,
          ),
        );
      } else if (p.tipo === 'parcelas_revisao' && p.cartaoId) {
        const decs = decisoesParcelas[p.cartaoId] ?? {};
        ok = await atualizarEstado((atual) =>
          aplicarRespostaParcelamentos(atual, p.cartaoId!, decs, mesBaseParcelas),
        );
      } else if (p.tipo === 'consignado') {
        const prazoNum = Number(ddcPrazoStr);
        const temDDCValido =
          consigTemDDC === 'sim' &&
          ddcSaldoCentavos !== null &&
          ddcSaldoCentavos > 0 &&
          Number.isInteger(prazoNum) &&
          prazoNum > 0 &&
          prazoNum <= 360;

        ok = await atualizarEstado((atual) =>
          aplicarRespostaConsignado(atual, {
            primeiraParcelaConfirmada: consigPrimeiraParc === 'sim' ? true : null,
            ddc: temDDCValido
              ? {
                  saldoQuitacaoCentavos: ddcSaldoCentavos!,
                  prazoRestanteMeses: prazoNum,
                  dataBase: atual.dataReferenciaHoje,
                }
              : null,
          }),
        );
      } else if (p.tipo === 'estilo_painel') {
        ok = await atualizarEstado((atual) =>
          aplicarPreferenciasPainel(atual, {
            modoSimples,
            metasDeCorteAtivas:
              economiaMensalMetas > 0 ? ativarMetasCorte : atual.planejamento.metasDeCorteAtivas,
          }),
        );
      } else if (p.tipo === 'perfil_realidade') {
        ok = await atualizarEstado((atual) =>
          aplicarRespostaPerfilRealidade(atual, perfilDraft),
        );
      } else if (p.tipo === 'resumo_final') {
        await concluirEntrevistaGuiada();
        return;
      }

      if (!ok) return;
      setIndice((i) => Math.min(totalPassos - 1, i + 1));
    } finally {
      setSalvando(false);
    }
  };

  const podeContinuar = (() => {
    if (salvando) return false;
    if (passoAtual.tipo === 'encargos_conta' && encargosAtual.opcao === 'valor') {
      return encargosAtual.centavos !== null && encargosAtual.centavos >= 0;
    }
    if (passoAtual.tipo === 'consignado' && consigTemDDC === 'sim') {
      const prazo = Number(ddcPrazoStr);
      return (
        ddcSaldoCentavos !== null &&
        ddcSaldoCentavos > 0 &&
        Number.isInteger(prazo) &&
        prazo > 0 &&
        prazo <= 360
      );
    }
    return true;
  })();

  const cartaoDoPasso = passoAtual.cartaoId
    ? estado.cartoes.find((c) => c.id === passoAtual.cartaoId) ?? null
    : null;

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Top Distraction-Free Progress Header */}
      <header
        className="sticky top-0 z-20 border-b backdrop-blur-md pt-safe-top"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--color-surface) 92%, transparent)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="w-full max-w-xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/favicon.svg" alt="" className="w-8 h-8 rounded-lg shrink-0" />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm leading-tight truncate">
                Montando seu painel
              </p>
              <p className="text-[11px] tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                Passo {indice + 1} de {totalPassos} • {passoAtual.tituloCurto}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={alternarTemaRapido}
              aria-label={temaEfetivo === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              className="btn-base btn-ghost btn-icon"
            >
              {temaEfetivo === 'escuro' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            {passoAtual.tipo !== 'resumo_final' && (
              <button
                type="button"
                onClick={() => void concluirEntrevistaGuiada()}
                className="text-xs font-semibold px-2.5 py-2 rounded-lg min-h-[40px]"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Pular
              </button>
            )}
          </div>
        </div>

        {/* Continuous Progress Bar */}
        <div
          className="h-1 w-full"
          style={{ backgroundColor: 'var(--color-surface-muted)' }}
          role="progressbar"
          aria-valuenow={progressoPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progresso da entrevista guiada"
        >
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${progressoPct}%`,
              backgroundColor: 'var(--color-primary)',
            }}
          />
        </div>

        {/* Desktop Visual Stepper Strip (justify-start prevents left-edge clipping when overflowing!) */}
        <nav
          aria-label="Etapas da entrevista guiada"
          className="hidden md:flex items-center justify-start gap-1.5 max-w-4xl mx-auto px-4 py-2 overflow-x-auto no-scrollbar"
        >
          {passos.map((st, idx) => {
            const ativo = idx === indice;
            const concluido = idx < indice;
            return (
              <button
                key={st.id}
                ref={(el) => {
                  stepperRefs.current[idx] = el;
                }}
                type="button"
                aria-current={ativo ? 'step' : undefined}
                disabled={idx > indice}
                onClick={() => idx <= indice && setIndice(idx)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 disabled:opacity-55 transition-colors"
                style={{
                  backgroundColor: ativo
                    ? 'var(--color-primary-subtle)'
                    : concluido
                      ? 'var(--color-success-bg)'
                      : 'transparent',
                  color: ativo
                    ? 'var(--color-primary)'
                    : concluido
                      ? 'var(--color-success)'
                      : 'var(--color-text-muted)',
                }}
              >
                <span
                  className="w-4 h-4 rounded-full text-[10px] inline-flex items-center justify-center font-bold"
                  style={{
                    backgroundColor: ativo
                      ? 'var(--color-primary)'
                      : concluido
                        ? 'var(--color-success)'
                        : 'var(--color-surface-muted)',
                    color: ativo
                      ? 'var(--color-on-primary)'
                      : concluido
                        ? 'var(--color-on-success)'
                        : 'var(--color-text-muted)',
                  }}
                >
                  {concluido ? '✓' : idx + 1}
                </span>
                <span>{st.tituloCurto}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Single-Question Stage */}
      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-6 pb-28 sm:pt-10">
        {/* ================= STEP: BOAS-VINDAS ================= */}
        {passoAtual.tipo === 'boas_vindas' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Sparkles className="w-6 h-6" />
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight">
                {ehRetomada ? 'Vamos continuar de onde paramos!' : 'Pronto! Já li o seu arquivo.'}
              </h1>
              <p
                className="text-[15px] leading-relaxed"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {qtdPerguntasPendentesInicial > 0 ? (
                  <>
                    Antes de abrir a sua tela principal, vou fazer{' '}
                    <strong>{qtdPerguntasPendentesInicial} perguntas rápidas</strong> — quase todas
                    só tocando em um botão. Assim eu já monto tudo pronto e fácil de entender para
                    você.
                  </>
                ) : (
                  <>
                    Seus dados principais já vieram completos! Só quero confirmar rapidinho como
                    você prefere visualizar sua tela inicial.
                  </>
                )}
              </p>
            </div>

            <Card padding="md" className="space-y-3">
              <p
                className="text-xs font-semibold uppercase tracking-wide"
                style={{ color: 'var(--color-text-muted)' }}
              >
                Resumo do que encontrei no arquivo
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="surface-subtle p-3">
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Saldo na conta
                  </p>
                  <p className="font-display font-bold text-lg mt-0.5 tabular-nums">
                    <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
                  </p>
                </div>
                <div className="surface-subtle p-3">
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Salário líquido
                  </p>
                  <p className="font-display font-bold text-lg mt-0.5 tabular-nums">
                    <MoneyText value={estado.folha?.liquidoCreditadoCentavos ?? 0} />
                  </p>
                </div>
                <div className="surface-subtle p-3">
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Cartões e contas
                  </p>
                  <p className="font-display font-bold text-base mt-0.5">
                    {estado.cartoes.length} cartões • {estado.categorias.length} contas
                  </p>
                </div>
              </div>
            </Card>

            <div
              className="rounded-2xl p-4 flex items-start gap-3 text-sm"
              style={{
                backgroundColor: 'var(--color-primary-soft)',
                border: '1px solid var(--color-primary-subtle)',
              }}
            >
              <HelpCircle
                className="w-5 h-5 shrink-0 mt-0.5"
                style={{ color: 'var(--color-primary)' }}
              />
              <p style={{ color: 'var(--color-text-secondary)' }}>
                <strong style={{ color: 'var(--color-text)' }}>Sem pressão:</strong> se você não
                souber alguma resposta agora, basta tocar em{' '}
                <strong>“Não sei agora”</strong>. Você poderá responder depois sem travar nada.
              </p>
            </div>
          </div>
        )}

        {/* ================= STEP: ENCARGOS DA CONTA ================= */}
        {passoAtual.tipo === 'encargos_conta' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Wallet className="w-3.5 h-3.5" />
                Conta corrente
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                O banco ainda tem juros ou IOF do cheque especial para cobrar?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Quando a conta fica negativa, alguns bancos cobram juros/IOF no início do mês
                seguinte.
              </p>
            </div>

            <div className="space-y-3" role="radiogroup" aria-label="Juros ou IOF pendentes">
              <OptionCard
                selected={encargosAtual.opcao === 'zero'}
                onClick={() => setEncargosAtual({ opcao: 'zero' })}
                title="Não tem cobrança pendente (R$ 0,00)"
                description="O banco não vai cobrar juros extras do cheque especial."
              />
              <OptionCard
                selected={encargosAtual.opcao === 'valor'}
                onClick={() => setEncargosAtual({ opcao: 'valor' })}
                title="Sim, já sei o valor aproximado"
                description="Vou informar quanto o banco deve cobrar."
              />
              <OptionCard
                selected={encargosAtual.opcao === 'depois'}
                onClick={() => setEncargosAtual({ opcao: 'depois' })}
                title="Não sei agora — conferir depois"
                description="Deixamos um lembrete simples no painel para você olhar no extrato quando puder."
              />
            </div>

            {encargosAtual.opcao === 'valor' && (
              <Card padding="md" className="space-y-1.5">
                <MoneyInput
                  label="Quanto de juros/IOF ainda vai ser cobrado?"
                  value={encargosAtual.str}
                  onChange={(raw, c) => {
                    setEncargosAtual({ str: raw, centavos: c });
                  }}
                  placeholder="Ex.: 120,00"
                  helperText="Esse valor será considerado para proteger o seu saldo real."
                />
                {encargosAtual.centavos === null && (
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Digite um valor válido (ex.: 120,00) para habilitar o botão Continuar.
                  </p>
                )}
              </Card>
            )}
          </div>
        )}

        {/* ================= STEP: AJUDA DE DEZEMBRO ================= */}
        {passoAtual.tipo === 'ajuda_dezembro' && estado.dezembro && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Wallet className="w-3.5 h-3.5" />
                Entrada de dezembro
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                A ajuda de {fmtValor(estado.dezembro.contribuicaoDezembroValorCentavos)} de
                dezembro já estava dentro do saldo informado?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Confirmamos isso para não somar esse dinheiro duas vezes e nem esquecer dele no seu
                planejamento.
              </p>
            </div>

            <div className="space-y-3" role="radiogroup" aria-label="Situação da ajuda de dezembro">
              <OptionCard
                selected={ajudaDezOpcao === 'sim'}
                onClick={() => setAjudaDezOpcao('sim')}
                title="Sim, já estava dentro do saldo da conta"
                description="Esse valor já faz parte do saldo inicial (não será somado de novo)."
              />
              <OptionCard
                selected={ajudaDezOpcao === 'nao'}
                onClick={() => setAjudaDezOpcao('nao')}
                title="Não, esse dinheiro ainda vai cair"
                description={`Vamos adicionar ${fmtValor(estado.dezembro.contribuicaoDezembroValorCentavos)} como entrada prevista para dezembro.`}
              />
              <OptionCard
                selected={ajudaDezOpcao === 'depois'}
                onClick={() => setAjudaDezOpcao('depois')}
                title="Ainda não tenho certeza"
                description="Por segurança, não contamos com esse valor até você confirmar."
              />
            </div>
          </div>
        )}

        {/* ================= STEP: DATAS DE RENDA ================= */}
        {passoAtual.tipo === 'datas_renda' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Calendar className="w-3.5 h-3.5" />
                Entrada de dinheiro
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Em que dia do mês o seu dinheiro costuma cair na conta?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Saber essa data permite calcular certinho quanto você pode gastar até o próximo
                pagamento.
              </p>
            </div>

            {estado.folha && (
              <Card padding="md">
                <DayPicker
                  key="ent-sal"
                  idPrefix="ent-sal"
                  label={`Dia habitual do salário (${fmtValor(estado.folha.liquidoCreditadoCentavos)})`}
                  helper="Escolha o dia aproximado em que cai na conta nos próximos meses."
                  sugestoes={[1, 5, 10, 15, 20, 25, 28, 29, 30]}
                  valor={diaSalario}
                  onChange={setDiaSalario}
                  rotuloNaoSei="Varia muito / não sei agora"
                />
              </Card>
            )}

            {estado.ajudaMensal &&
              estado.ajudaMensal.ativa &&
              estado.ajudaMensal.valorCentavos > 0 && (
                <Card padding="md">
                  <DayPicker
                    key="ent-ajuda"
                    idPrefix="ent-ajuda"
                    label={`Dia da ajuda mensal (${fmtValor(estado.ajudaMensal.valorCentavos)})`}
                    helper="Opcional — se cair em dia certo, o calendário fica mais exato."
                    sugestoes={[1, 5, 10, 15, 20, 25]}
                    valor={diaAjuda}
                    onChange={setDiaAjuda}
                    rotuloNaoSei="Não tem dia fixo / responder depois"
                  />
                </Card>
              )}
          </div>
        )}

        {/* ================= STEP: DATAS DO CARTÃO ================= */}
        {passoAtual.tipo === 'datas_cartao' && cartaoDoPasso && (
          <div className="space-y-6">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <CreditCard className="w-3.5 h-3.5" />
                {cartaoDoPasso.nome}
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Qual é o dia de vencimento do cartão {cartaoDoPasso.nome}?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Assim o aplicativo avisa antes de vencer e reserva o dinheiro certo no seu
                calendário.
              </p>
            </div>

            <Card padding="md">
              <DayPicker
                key={`venc-${cartaoDoPasso.id}`}
                idPrefix={`venc-${cartaoDoPasso.id}`}
                label="Dia em que a fatura vence"
                sugestoes={[1, 5, 8, 10, 12, 15, 20, 25, 28]}
                valor={datasCartoes[cartaoDoPasso.id]?.vencimento ?? null}
                onChange={(dia) =>
                  setDatasCartoes((prev) => ({
                    ...prev,
                    [cartaoDoPasso.id]: {
                      vencimento: dia,
                      fechamento: prev[cartaoDoPasso.id]?.fechamento ?? null,
                    },
                  }))
                }
                rotuloNaoSei="Não lembro agora — ver depois no app do banco"
              />
            </Card>

            {mostrarFechamentoCartao[cartaoDoPasso.id] ? (
              <Card padding="md">
                <DayPicker
                  key={`fech-${cartaoDoPasso.id}`}
                  idPrefix={`fech-${cartaoDoPasso.id}`}
                  label="Dia em que a fatura fecha (opcional)"
                  helper="Geralmente acontece 7 a 10 dias antes do vencimento. Se não souber, pode deixar em branco."
                  sugestoes={(() => {
                    const v = datasCartoes[cartaoDoPasso.id]?.vencimento;
                    if (v && v >= 1 && v <= 31) {
                      const sug7 = v - 7 > 0 ? v - 7 : v - 7 + 30;
                      const sug10 = v - 10 > 0 ? v - 10 : v - 10 + 30;
                      return Array.from(new Set([sug10, sug7, 1, 5, 10, 15, 20, 25])).slice(0, 6);
                    }
                    return [1, 5, 10, 15, 20, 25];
                  })()}
                  valor={datasCartoes[cartaoDoPasso.id]?.fechamento ?? null}
                  onChange={(dia) =>
                    setDatasCartoes((prev) => ({
                      ...prev,
                      [cartaoDoPasso.id]: {
                        vencimento: prev[cartaoDoPasso.id]?.vencimento ?? null,
                        fechamento: dia,
                      },
                    }))
                  }
                  rotuloNaoSei="Não sei o fechamento agora"
                />
              </Card>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setMostrarFechamentoCartao((prev) => ({ ...prev, [cartaoDoPasso.id]: true }))
                }
                className="w-full min-h-[46px] px-4 rounded-2xl border text-xs sm:text-sm font-semibold transition-colors"
                style={{
                  backgroundColor: 'var(--color-surface-subtle)',
                  borderColor: 'var(--color-border-strong)',
                  color: 'var(--color-primary)',
                }}
              >
                + Também sei o dia em que a fatura fecha (opcional)
              </button>
            )}
          </div>
        )}

        {/* ================= STEP: CONFIRMAR ASSINATURAS ================= */}
        {passoAtual.tipo === 'recorrencias_confirmar' && cartaoDoPasso && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <CreditCard className="w-3.5 h-3.5" />
                {cartaoDoPasso.nome}
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Estas cobranças no {cartaoDoPasso.nome} acontecem todo mês?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Toque na resposta certa para cada item. Isso evita prever gastos que foram só de
                uma vez.
              </p>
            </div>

            <div className="space-y-3">
              {(candidatasPorCartao[cartaoDoPasso.id] ?? []).map((recId) => {
                const rec = cartaoDoPasso.recorrenciasMensais.find((r) => r.id === recId);
                if (!rec) return null;
                const escolha = decisoesRec[cartaoDoPasso.id]?.[rec.id] ?? rec.situacao;

                return (
                  <Card key={rec.id} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-base leading-snug">{rec.nome}</p>
                        {rec.observacao && (
                          <p
                            className="text-xs mt-0.5"
                            style={{ color: 'var(--color-text-secondary)' }}
                          >
                            {rec.observacao}
                          </p>
                        )}
                      </div>
                      <span className="font-display font-bold text-base tabular-nums shrink-0">
                        {fmtValor(rec.valorPrevistoCentavos)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'confirmada', label: 'Sim, todo mês' },
                          { id: 'inativa', label: 'Não, foi avulsa' },
                          { id: 'a_confirmar', label: 'Conferir depois' },
                        ] as Array<{ id: SituacaoRecorrencia; label: string }>
                      ).map((opt) => {
                        const ativo = escolha === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={ativo}
                            onClick={() =>
                              setDecisoesRec((prev) => ({
                                ...prev,
                                [cartaoDoPasso.id]: {
                                  ...(prev[cartaoDoPasso.id] ?? {}),
                                  [rec.id]: opt.id,
                                },
                              }))
                            }
                            className="min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-semibold border-2 transition-colors"
                            style={{
                              backgroundColor: ativo
                                ? 'var(--color-primary-soft)'
                                : 'var(--color-surface)',
                              borderColor: ativo
                                ? 'var(--color-primary)'
                                : 'var(--color-border-strong)',
                              color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= STEP: COBERTURA DA FATURA ================= */}
        {passoAtual.tipo === 'cobertura_fatura' &&
          cartaoDoPasso &&
          passoAtual.mesReferenciaFatura && (() => {
            const fat = cartaoDoPasso.faturas.find(
              (f) => f.mesVencimento === passoAtual.mesReferenciaFatura,
            );
            const refCentavos = fat?.totalReferenciaCentavos ?? 0;
            const ids = recorrenciasAConferirPorCartao[cartaoDoPasso.id] ?? [];
            const itens = cartaoDoPasso.recorrenciasMensais.filter((r) => ids.includes(r.id));
            const itensParc = parcelasAConferirPorCartao[cartaoDoPasso.id] ?? [];
            const somaItens =
              itens.reduce((acc, r) => acc + r.valorPrevistoCentavos, 0) +
              itensParc.reduce((acc, pa) => acc + pa.valorCentavos, 0);
            const temRec = itens.length > 0;
            const temParc = itensParc.length > 0;
            const rotuloGrupo =
              temRec && temParc
                ? 'assinaturas e parcelas'
                : temParc
                  ? 'parcelas'
                  : 'assinaturas';
            const escolha = coberturaCartoes[cartaoDoPasso.id] ?? 'a_conferir';

            return (
              <div className="space-y-5">
                <div className="space-y-2">
                  <div
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                    style={{
                      backgroundColor: 'var(--color-primary-subtle)',
                      color: 'var(--color-primary)',
                    }}
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    {cartaoDoPasso.nome} • {formatarCompetenciaBR(passoAtual.mesReferenciaFatura, true)}
                  </div>
                  <h1 className="font-display font-extrabold text-2xl leading-tight">
                    As {rotuloGrupo} do {cartaoDoPasso.nome} já estão dentro dos{' '}
                    {fmtValor(refCentavos)}?
                  </h1>
                  <p
                    className="text-sm leading-relaxed"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Sua fatura aberta está em <strong>{fmtValor(refCentavos)}</strong>. Queremos
                    saber se estes lançamentos já foram incluídos nela:
                  </p>
                </div>

                <Card padding="md" className="space-y-2">
                  <ul className="divide-y text-sm" style={{ borderColor: 'var(--color-border)' }}>
                    {itens.map((r) => (
                      <li key={r.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="truncate">{r.nome}</span>
                        <strong className="tabular-nums shrink-0">
                          {fmtValor(r.valorPrevistoCentavos)}
                        </strong>
                      </li>
                    ))}
                    {itensParc.map((pa) => (
                      <li
                        key={`parc:${pa.parcelamentoId}:${pa.numeroParcela}`}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">
                          {pa.estabelecimento} ({pa.numeroParcela}/{pa.quantidadeOriginal})
                        </span>
                        <strong className="tabular-nums shrink-0">
                          {fmtValor(pa.valorCentavos)}
                        </strong>
                      </li>
                    ))}
                  </ul>
                  <div
                    className="pt-2 border-t flex items-center justify-between text-xs font-bold"
                    style={{ borderColor: 'var(--color-border)' }}
                  >
                    <span>
                      {temRec && temParc
                        ? 'Soma destes itens'
                        : temParc
                          ? 'Soma destas parcelas'
                          : 'Soma destas assinaturas'}
                    </span>
                    <span className="tabular-nums">{fmtValor(somaItens)}</span>
                  </div>
                </Card>

                <div className="space-y-3" role="radiogroup" aria-label={`Cobertura das ${rotuloGrupo} na fatura`}>
                  <OptionCard
                    selected={escolha === 'incluida'}
                    onClick={() =>
                      setCoberturaCartoes((prev) => ({
                        ...prev,
                        [cartaoDoPasso.id]: 'incluida',
                      }))
                    }
                    title={`Sim, já estão dentro desses ${fmtValor(refCentavos)}`}
                    description="Não vamos somar de novo na previsão desta fatura."
                  />
                  <OptionCard
                    selected={escolha === 'nao_incluida'}
                    onClick={() =>
                      setCoberturaCartoes((prev) => ({
                        ...prev,
                        [cartaoDoPasso.id]: 'nao_incluida',
                      }))
                    }
                    title="Não, ainda vão ser cobradas por fora"
                    description={`Vamos somar ${fmtValor(somaItens)} ao total previsto desta fatura.`}
                  />
                  <OptionCard
                    selected={escolha === 'a_conferir'}
                    onClick={() =>
                      setCoberturaCartoes((prev) => ({
                        ...prev,
                        [cartaoDoPasso.id]: 'a_conferir',
                      }))
                    }
                    title="Não sei agora — separar por segurança"
                    description="Reservamos esse valor na previsão prudente para você não ter surpresa."
                  />
                </div>
              </div>
            );
          })()}

        {/* ================= STEP: PARCELAS EM REVISÃO ================= */}
        {passoAtual.tipo === 'parcelas_revisao' && cartaoDoPasso && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <CreditCard className="w-3.5 h-3.5" />
                {cartaoDoPasso.nome}
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Encontrei compras parceladas sem a data final
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Se não souber de cabeça, deixe em <strong>“Conferir depois”</strong> — o aplicativo
                não chuta datas e guarda para você ver com calma no app do banco.
              </p>
            </div>

            <div className="space-y-3">
              {(parcelasPendentesPorCartao[cartaoDoPasso.id] ?? []).map((parcId) => {
                const parc = cartaoDoPasso.parcelamentosObservados.find((p) => p.id === parcId);
                if (!parc) return null;
                const dec = decisoesParcelas[cartaoDoPasso.id]?.[parc.id] ?? {
                  acao: 'depois' as const,
                  proximaParcelaNumero: parc.proximaParcelaNumero ?? 1,
                  quantidadeOriginal: parc.quantidadeOriginal ?? 2,
                  proximoMesVencimento: mesBaseParcelas,
                };
                const valorExibir = parc.valorParcelaCentavos ?? parc.valorAproximadoCentavos;

                return (
                  <Card key={parc.id} padding="md" className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-base leading-snug">{parc.estabelecimento}</p>
                        <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                          {parc.quantidadeOriginal
                            ? `${parc.quantidadeOriginal}x`
                            : 'Parcelas a confirmar'}
                          {valorExibir !== null ? ` • ~${fmtValor(valorExibir)}/mês` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'depois', label: 'Conferir depois' },
                          { id: 'encerrado', label: 'Já terminou' },
                          { id: 'informar', label: 'Sei qual falta' },
                        ] as const
                      ).map((opt) => {
                        const ativo = dec.acao === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={ativo}
                            onClick={() =>
                              setDecisoesParcelas((prev) => {
                                const atual = prev[cartaoDoPasso.id]?.[parc.id] ?? dec;
                                return {
                                  ...prev,
                                  [cartaoDoPasso.id]: {
                                    ...(prev[cartaoDoPasso.id] ?? {}),
                                    [parc.id]: { ...atual, acao: opt.id },
                                  },
                                };
                              })
                            }
                            className="min-h-[46px] px-3 rounded-xl text-xs sm:text-sm font-semibold border-2 transition-colors"
                            style={{
                              backgroundColor: ativo
                                ? 'var(--color-primary-soft)'
                                : 'var(--color-surface)',
                              borderColor: ativo
                                ? 'var(--color-primary)'
                                : 'var(--color-border-strong)',
                              color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {dec.acao === 'informar' && (
                      <div className="surface-subtle p-3 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label
                              htmlFor={`p-prox-${parc.id}`}
                              className="block text-xs font-semibold mb-1"
                            >
                              Próxima parcela nº
                            </label>
                            <IntegerInput
                              id={`p-prox-${parc.id}`}
                              ariaLabel={`Próxima parcela de ${parc.estabelecimento}`}
                              showStepper
                              min={1}
                              max={60}
                              value={dec.proximaParcelaNumero ?? 1}
                              fallbackValue={1}
                              onChange={(val) => {
                                if (val === null) return;
                                setDecisoesParcelas((prev) => {
                                  const atual = prev[cartaoDoPasso.id]?.[parc.id] ?? dec;
                                  return {
                                    ...prev,
                                    [cartaoDoPasso.id]: {
                                      ...(prev[cartaoDoPasso.id] ?? {}),
                                      [parc.id]: {
                                        ...atual,
                                        proximaParcelaNumero: val,
                                      },
                                    },
                                  };
                                });
                              }}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`p-tot-${parc.id}`}
                              className="block text-xs font-semibold mb-1"
                            >
                              Total de parcelas
                            </label>
                            <IntegerInput
                              id={`p-tot-${parc.id}`}
                              ariaLabel={`Total de parcelas de ${parc.estabelecimento}`}
                              showStepper
                              min={1}
                              max={60}
                              value={dec.quantidadeOriginal ?? 2}
                              fallbackValue={dec.proximaParcelaNumero ?? 1}
                              onChange={(val) => {
                                if (val === null) return;
                                setDecisoesParcelas((prev) => {
                                  const atual = prev[cartaoDoPasso.id]?.[parc.id] ?? dec;
                                  return {
                                    ...prev,
                                    [cartaoDoPasso.id]: {
                                      ...(prev[cartaoDoPasso.id] ?? {}),
                                      [parc.id]: {
                                        ...atual,
                                        quantidadeOriginal: val,
                                      },
                                    },
                                  };
                                });
                              }}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`p-mes-${parc.id}`}
                              className="block text-xs font-semibold mb-1"
                            >
                              Mês dessa fatura
                            </label>
                            <select
                              id={`p-mes-${parc.id}`}
                              value={dec.proximoMesVencimento ?? mesBaseParcelas}
                              onChange={(e) =>
                                setDecisoesParcelas((prev) => {
                                  const atual = prev[cartaoDoPasso.id]?.[parc.id] ?? dec;
                                  return {
                                    ...prev,
                                    [cartaoDoPasso.id]: {
                                      ...(prev[cartaoDoPasso.id] ?? {}),
                                      [parc.id]: { ...atual, proximoMesVencimento: e.target.value },
                                    },
                                  };
                                })
                              }
                              className="input-field"
                            >
                              {mesesOpcoes.map((comp) => (
                                <option key={comp} value={comp}>
                                  {formatarCompetenciaBR(comp, true)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        {(() => {
                          const proxN = dec.proximaParcelaNumero ?? 1;
                          const totN = dec.quantidadeOriginal ?? 1;
                          const faltam = totN >= proxN ? totN - proxN + 1 : 1;
                          return (
                            <p
                              className="text-xs leading-snug"
                              style={{
                                color:
                                  proxN > totN
                                    ? 'var(--color-warning)'
                                    : 'var(--color-text-secondary)',
                              }}
                            >
                              {proxN > totN
                                ? `Atenção: o total de parcelas (${totN}) está menor que a próxima parcela (${proxN}). Ao salvar, ajustaremos o total para ${proxN}x.`
                                : faltam === 1
                                  ? `Última parcela (${proxN}/${totN}) em ${formatarCompetenciaBR(dec.proximoMesVencimento ?? mesBaseParcelas, true)}.`
                                  : `Faltam ${faltam} parcelas (${proxN}/${totN} até ${totN}/${totN}), começando em ${formatarCompetenciaBR(dec.proximoMesVencimento ?? mesBaseParcelas, true)}.`}
                            </p>
                          );
                        })()}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          </div>
        )}

        {/* ================= STEP: EMPRÉSTIMO CONSIGNADO ================= */}
        {passoAtual.tipo === 'consignado' && estado.consignado && (
          <div className="space-y-6">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Landmark className="w-3.5 h-3.5" />
                Empréstimo consignado
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Sobre o empréstimo com {estado.consignado.credor}
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Parcela descontada em folha:{' '}
                <strong>{fmtValor(estado.consignado.parcelaCentavos)}/mês</strong>.
              </p>
            </div>

            {precisavaConfirmarPrimeiraParcela && (
              <div className="space-y-2.5">
                <p className="text-sm font-bold">
                  A 1ª parcela já apareceu descontada certinha no banco?
                </p>
                <div className="space-y-2.5" role="radiogroup" aria-label="Confirmação da primeira parcela">
                  <OptionCard
                    selected={consigPrimeiraParc === 'sim'}
                    onClick={() => setConsigPrimeiraParc('sim')}
                    title="Sim, já conferi e está tudo certo"
                    description="Marca a conferência da 1ª parcela como resolvida."
                  />
                  <OptionCard
                    selected={consigPrimeiraParc === 'depois'}
                    onClick={() => setConsigPrimeiraParc('depois')}
                    title="Ainda vou conferir no extrato"
                    description="Deixamos um aviso gentil na aba de Dívidas para você checar."
                  />
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              <p className="text-sm font-bold">
                Você já tem o documento do banco (DDC) com o valor para quitar hoje?
              </p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                O DDC é um resumo gratuito que o banco fornece para você comparar juros e tentar
                diminuir a parcela.
              </p>
              <div className="space-y-2.5" role="radiogroup" aria-label="Possui documento DDC">
                <OptionCard
                  selected={consigTemDDC === 'nao'}
                  onClick={() => setConsigTemDDC('nao')}
                  title="Ainda não pedi — me lembrar depois"
                  description="Não precisa ter agora. O painel te ensina quando e como pedir."
                />
                <OptionCard
                  selected={consigTemDDC === 'sim'}
                  onClick={() => setConsigTemDDC('sim')}
                  title="Sim, já tenho esses números comigo"
                  description="Vou informar o saldo de quitação e quantas parcelas faltam."
                />
              </div>

              {consigTemDDC === 'sim' && (
                <Card padding="md" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <MoneyInput
                    label="Valor para quitar hoje (R$)"
                    value={ddcSaldoStr}
                    onChange={(raw, c) => {
                      setDdcSaldoStr(raw);
                      setDdcSaldoCentavos(c);
                    }}
                    placeholder="Ex.: 28.500,00"
                  />
                  <div className="space-y-1.5">
                    <label htmlFor="ent-ddc-prazo" className="block text-sm font-medium">
                      Quantas parcelas faltam?
                    </label>
                    <input
                      id="ent-ddc-prazo"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      autoComplete="off"
                      value={ddcPrazoStr}
                      onChange={(e) => setDdcPrazoStr(e.target.value.replace(/\D/g, '').slice(0, 3))}
                      placeholder="Ex.: 48"
                      className="input-field tabular-nums"
                    />
                  </div>
                </Card>
              )}
            </div>
          </div>
        )}

        {/* ================= STEP: ESTILO DO PAINEL ================= */}
        {passoAtual.tipo === 'estilo_painel' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Personalizar seu painel
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Como você prefere ver a sua tela principal?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Com a sua escolha abaixo, eu gero o painel pronto no formato mais confortável para
                você.
              </p>
            </div>

            <div className="space-y-3" role="radiogroup" aria-label="Formato do painel">
              <OptionCard
                selected={modoSimples}
                onClick={() => setModoSimples(true)}
                title="Modo Assistente (Simples e Direto)"
                badge="Recomendado"
                description="Fala com você em português simples: diz se pode gastar hoje, o que fazer, o que evitar e como ficam os próximos meses — sem gráficos complicados."
              />
              <OptionCard
                selected={!modoSimples}
                onClick={() => setModoSimples(false)}
                title="Painel Completo"
                description="Mostra gráficos, indicadores detalhados e diagnóstico numérico logo de início."
              />
            </div>

            {economiaMensalMetas > 0 && (
              <div className="space-y-2.5 pt-1">
                <p className="text-sm font-bold">Qual limite de gastos usar primeiro?</p>
                <div className="space-y-2.5" role="radiogroup" aria-label="Metas de economia">
                  <OptionCard
                    selected={!ativarMetasCorte}
                    onClick={() => setAtivarMetasCorte(false)}
                    title="Começar pelo meu gasto atual"
                    description="Mostra o retrato realista do seu mês antes de ativar cortes."
                  />
                  <OptionCard
                    selected={ativarMetasCorte}
                    onClick={() => setAtivarMetasCorte(true)}
                    title={`Ativar metas de economia (-${fmtValor(economiaMensalMetas)}/mês)`}
                    description="Já aplica os limites reduzidos do plano para ajudar a sobrar dinheiro."
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP: REALIDADE E OBJETIVOS ================= */}
        {passoAtual.tipo === 'perfil_realidade' && (
          <RealityProfileStep
            value={perfilDraft}
            onChange={(patch) => setPerfilDraft((prev) => ({ ...prev, ...patch }))}
            mostrarEstabilidade={true}
          />
        )}

        {/* ================= STEP: RESUMO FINAL E DIAGNÓSTICO ================= */}
        {passoAtual.tipo === 'resumo_final' && (
          <div className="space-y-6">
            <div className="space-y-3">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--color-success-bg)',
                  color: 'var(--color-success)',
                }}
              >
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight">
                Tudo pronto! Montamos o seu painel.
              </h1>
              <p
                className="text-[15px] leading-relaxed"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Suas respostas já foram salvas neste aparelho. Veja abaixo a leitura completa da sua
                realidade financeira e o direcionamento para os próximos passos.
              </p>
            </div>

            <InterviewDiagnosisSummary estado={estado} privacidade={privacidade} />

            <Card padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span style={{ color: 'var(--color-text-muted)' }}>Formato escolhido</span>
                <strong className="font-display text-sm">
                  {estado.planejamento.modoRecuperacaoAtivo
                    ? 'Modo Assistente (Simples)'
                    : 'Painel Completo'}
                </strong>
              </div>
              <div
                className="p-3 rounded-xl border space-y-1"
                style={{
                  backgroundColor: 'var(--color-primary-soft)',
                  borderColor: 'var(--color-primary-subtle)',
                }}
              >
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>
                  Seu primeiro alerta no painel
                </p>
                <p className="font-semibold text-sm">{mask(diagnostico.avisoPrincipal.titulo)}</p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  {mask(diagnostico.avisoPrincipal.motivo)}
                </p>
              </div>
            </Card>

            {pendenciasRestantesAgora > 0 ? (
              <div
                className="rounded-2xl p-4 text-sm leading-relaxed"
                style={{
                  backgroundColor: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border-strong)',
                  color: 'var(--color-text-secondary)',
                }}
              >
                Você deixou{' '}
                <strong style={{ color: 'var(--color-text)' }}>
                  {pendenciasRestantesAgora} pergunta(s)
                </strong>{' '}
                para responder depois. Não precisa procurar telas: colocamos um botão direto no
                topo do seu painel para continuar quando quiser.
              </div>
            ) : (
              <div
                className="rounded-2xl p-4 flex items-center gap-2.5 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--color-success-bg)',
                  border: '1px solid var(--color-success-border)',
                  color: 'var(--color-success)',
                }}
              >
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                Todas as perguntas iniciais foram respondidas!
              </div>
            )}
          </div>
        )}
      </main>

      {/* Sticky Thumb-Zone Footer Navigation */}
      <footer
        className="fixed bottom-0 inset-x-0 z-20 border-t backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--color-surface) 96%, transparent)',
          borderColor: 'var(--color-border)',
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        <div className="w-full max-w-xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          {indice > 0 ? (
            <button
              type="button"
              disabled={salvando}
              onClick={() => setIndice((i) => Math.max(0, i - 1))}
              className="btn-base btn-secondary min-h-[48px] px-4"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            disabled={!podeContinuar}
            onClick={() => void salvarPassoEAvancar()}
            className="btn-base btn-primary min-h-[48px] flex-1 sm:flex-initial sm:min-w-[210px]"
          >
            {salvando
              ? 'Salvando...'
              : passoAtual.tipo === 'boas_vindas'
                ? 'Começar perguntas'
                : passoAtual.tipo === 'resumo_final'
                  ? 'Abrir meu painel'
                  : 'Continuar'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </div>
  );
};
