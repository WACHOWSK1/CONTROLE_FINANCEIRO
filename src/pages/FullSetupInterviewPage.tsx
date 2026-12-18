import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  HelpCircle,
  Landmark,
  LayoutDashboard,
  Moon,
  PiggyBank,
  Plus,
  Receipt,
  Sparkles,
  Sun,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  construirEstadoDaEntrevistaCompleta,
  criarCartaoRascunho,
  criarRascunhoEntrevistaCompleta,
  resumirRascunhoEntrevista,
  type CartaoRascunho,
  type CategoriaRascunho,
  type ContaRascunho,
  type RascunhoEntrevistaCompleta,
} from '../domain/fullInterview';
import { criarBackupCompleto } from '../domain/importer';
import {
  adicionarMeses,
  extrairCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
  hojeSaoPaulo,
} from '../domain/date';
import { centavosParaInput, formatBRL, parseBRLParaCentavos, parsePercentualBR } from '../domain/money';
import type { EstadoCobertura } from '../domain/types';
import { Badge, Card, IntegerInput, Modal, MoneyInput, MoneyText } from '../components/ui/Primitives';
import {
  RealityProfileStep,
  type RealityProfileDraft,
} from '../components/interview/RealityProfileStep';
import { InterviewDiagnosisSummary } from '../components/interview/InterviewDiagnosisSummary';

interface FullSetupInterviewPageProps {
  onCancelar: () => void;
}

type PassoId =
  | 'boas_vindas'
  | 'contas'
  | 'renda'
  | 'gastos'
  | 'cartoes'
  | 'emprestimo'
  | 'reserva'
  | 'perfil_realidade'
  | 'estilo_painel'
  | 'resumo_final';

const PASSOS: Array<{ id: PassoId; tituloCurto: string }> = [
  { id: 'boas_vindas', tituloCurto: 'Início' },
  { id: 'contas', tituloCurto: 'Contas e saldo' },
  { id: 'renda', tituloCurto: 'Sua renda' },
  { id: 'gastos', tituloCurto: 'Gastos do mês' },
  { id: 'cartoes', tituloCurto: 'Cartões' },
  { id: 'emprestimo', tituloCurto: 'Empréstimos' },
  { id: 'reserva', tituloCurto: 'Reserva e anuais' },
  { id: 'perfil_realidade', tituloCurto: 'Sua realidade' },
  { id: 'estilo_painel', tituloCurto: 'Seu painel' },
  { id: 'resumo_final', tituloCurto: 'Seu diagnóstico' },
];

const GASTOS_ANUAIS_SUGERIDOS = [
  'IPVA',
  'Seguro do carro',
  'IPTU',
  'Revisão / manutenção',
  'Material escolar',
];

const ChoiceCard: React.FC<{
  selected: boolean;
  onClick: () => void;
  title: string;
  description?: string;
  badge?: string;
}> = ({ selected, onClick, title, description, badge }) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    onClick={onClick}
    className="w-full text-left rounded-2xl p-4 min-h-[58px] transition-all flex items-start gap-3.5 border-2"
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

const FlexibleDayPicker: React.FC<{
  label: string;
  helper?: string;
  sugestoes: number[];
  valor: number | null;
  onChange: (dia: number | null) => void;
  rotuloNaoSei?: string;
  idPrefix: string;
}> = ({
  label,
  helper,
  sugestoes,
  valor,
  onChange,
  rotuloNaoSei = 'Não sei agora — informar depois',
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
    <div className="space-y-2">
      <div>
        <p className="text-sm font-semibold">{label}</p>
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
              className="min-h-[44px] px-2 rounded-xl text-sm font-semibold border-2 transition-colors tabular-nums"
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
          className="min-h-[44px] px-2 rounded-xl text-sm font-semibold border-2 transition-colors"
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
              className="input-field max-w-[110px] tabular-nums"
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
        className="w-full min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-medium border flex items-center justify-center gap-2 transition-colors"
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

export const FullSetupInterviewPage: React.FC<FullSetupInterviewPageProps> = ({
  onCancelar,
}) => {
  const {
    estado,
    concluirEntrevistaCompleta,
    temaEfetivo,
    alternarTemaRapido,
    notificar,
    privacidade,
  } = useApp();

  const [rascunho, setRascunho] = useState<RascunhoEntrevistaCompleta>(() =>
    criarRascunhoEntrevistaCompleta(),
  );
  const [indice, setIndice] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [modalConfirmarSair, setModalConfirmarSair] = useState(false);
  const stepperRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    const el = stepperRefs.current[indice];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    }
  }, [indice]);

  // String maps for smooth BRL typing without cursor jumps
  const [contasSaldoStr, setContasSaldoStr] = useState<Record<string, string>>({
    principal: '',
  });
  const [contasEncStr, setContasEncStr] = useState<Record<string, string>>({});
  const [salarioStr, setSalarioStr] = useState('');
  const [ajudaStr, setAjudaStr] = useState('');
  const [extraValStr, setExtraValStr] = useState('');
  const [gastosRapidoStr, setGastosRapidoStr] = useState('');
  const [catValStr, setCatValStr] = useState<Record<string, string>>({});
  const [novaCatNome, setNovaCatNome] = useState('');
  const [novaCatValStr, setNovaCatValStr] = useState('');
  const [mostrarNovaCat, setMostrarNovaCat] = useState(false);

  // Card UI local drafts
  const [cardFaturaStr, setCardFaturaStr] = useState<Record<string, string>>({});
  const [cardMediaStr, setCardMediaStr] = useState<Record<string, string>>({});
  const [cardLimiteStr, setCardLimiteStr] = useState<Record<string, string>>({});
  const [cardOpcAberto, setCardOpcAberto] = useState<Record<string, boolean>>({});
  const [cardItensAberto, setCardItensAberto] = useState<Record<string, boolean>>({});
  const [assinDraft, setAssinDraft] = useState<Record<string, { nome: string; valorStr: string }>>(
    {},
  );
  const [parcDraft, setParcDraft] = useState<
    Record<string, { nome: string; valorStr: string; qtdStr: string; naoSeiQtd: boolean }>
  >({});

  // Loan UI local drafts
  const [empParcStr, setEmpParcStr] = useState('');
  const [empQtdStr, setEmpQtdStr] = useState('');
  const [empSaldoStr, setEmpSaldoStr] = useState('');
  const [empJurosStr, setEmpJurosStr] = useState('');
  const [empCetStr, setEmpCetStr] = useState('');

  // Reserve & provisions UI local drafts
  const [reservaStr, setReservaStr] = useState('');
  const [metaReservaStr, setMetaReservaStr] = useState('');
  const [metaReservaModo, setMetaReservaModo] = useState<'auto' | '1000' | '3000' | 'outro'>(
    'auto',
  );
  const [provNome, setProvNome] = useState('');
  const [provCustoStr, setProvCustoStr] = useState('');
  const [provGuardStr, setProvGuardStr] = useState('');
  const [provData, setProvData] = useState('');
  const [mostrarFormProv, setMostrarFormProv] = useState(false);

  const dataHojeAtual = useMemo(() => hojeSaoPaulo(), []);
  const compHojeAtual = useMemo(() => extrairCompetencia(dataHojeAtual), [dataHojeAtual]);
  const compProximoMes = useMemo(() => adicionarMeses(compHojeAtual, 1), [compHojeAtual]);
  const diaHojeAtual = Number(dataHojeAtual.slice(8, 10));
  const [cardMesManual, setCardMesManual] = useState<Record<string, boolean>>({});

  const passoAtual = PASSOS[indice] ?? PASSOS[0];
  const progressoPct = Math.round(((indice + 1) / PASSOS.length) * 100);
  const resumo = useMemo(() => resumirRascunhoEntrevista(rascunho), [rascunho]);
  const estadoPreview = useMemo(
    () =>
      passoAtual.id === 'resumo_final'
        ? construirEstadoDaEntrevistaCompleta(rascunho, {
            dataHoje: dataHojeAtual,
            preferenciasAtuais: estado.preferencias,
          })
        : null,
    [passoAtual.id, rascunho, dataHojeAtual, estado.preferencias],
  );

  const atualizarPerfil = (patch: Partial<RealityProfileDraft>) => {
    setRascunho((prev) => ({
      ...prev,
      perfil: {
        ...prev.perfil,
        ...patch,
      },
    }));
  };

  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [indice]);

  // Helpers to mutate accounts cleanly
  const atualizarConta = (id: string, patch: Partial<ContaRascunho>) => {
    setRascunho((prev) => ({
      ...prev,
      contas: prev.contas.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const adicionarConta = () => {
    const num = rascunho.contas.length + 1;
    const novoId = `conta-${num}-${Date.now().toString(36)}`;
    setRascunho((prev) => ({
      ...prev,
      contas: [
        ...prev.contas,
        {
          id: novoId,
          nome: `Conta ${num}`,
          situacaoSaldo: 'positivo',
          valorSaldoAbsolutoCentavos: 0,
          encargosModo: 'nao_sei',
          encargosValorCentavos: null,
        },
      ],
    }));
  };

  const removerConta = (id: string) => {
    setRascunho((prev) => ({
      ...prev,
      contas: prev.contas.length > 1 ? prev.contas.filter((c) => c.id !== id) : prev.contas,
    }));
  };

  // Helpers to mutate categories cleanly
  const atualizarCategoria = (id: string, patch: Partial<CategoriaRascunho>) => {
    setRascunho((prev) => ({
      ...prev,
      categorias: prev.categorias.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  // Helpers to mutate cards cleanly
  const atualizarCartao = (id: string, patch: Partial<CartaoRascunho>) => {
    setRascunho((prev) => ({
      ...prev,
      cartoes: prev.cartoes.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const garantirPrimeiroCartao = () => {
    setRascunho((prev) => ({
      ...prev,
      usaCartaoCredito: true,
      cartoes: prev.cartoes.length > 0 ? prev.cartoes : [criarCartaoRascunho(1)],
    }));
  };

  const handleFinalizar = async () => {
    setSalvando(true);
    try {
      const novoEstado = construirEstadoDaEntrevistaCompleta(rascunho, {
        dataHoje: dataHojeAtual,
        preferenciasAtuais: estado.preferencias,
      });
      await concluirEntrevistaCompleta(novoEstado);
    } finally {
      setSalvando(false);
    }
  };

  const handleBaixarCopiaJSON = () => {
    const novoEstado = construirEstadoDaEntrevistaCompleta(rascunho, {
      dataHoje: dataHojeAtual,
      preferenciasAtuais: estado.preferencias,
    });
    const backup = criarBackupCompleto(novoEstado);
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prumo-entrevista-${dataHojeAtual}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notificar({
      tipo: 'sucesso',
      titulo: 'Cópia JSON salva',
      descricao:
        'Guarde este arquivo na sua pasta do OneDrive/Drive para restaurar quando quiser.',
    });
  };

  const avancar = () => {
    if (passoAtual.id === 'resumo_final') {
      void handleFinalizar();
      return;
    }
    setIndice((i) => Math.min(PASSOS.length - 1, i + 1));
  };

  const voltar = () => {
    if (indice === 0) {
      onCancelar();
      return;
    }
    setIndice((i) => Math.max(0, i - 1));
  };

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Sticky Minimal Progress Header */}
      <header
        className="sticky top-0 z-20 border-b backdrop-blur-md pt-safe-top"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--color-surface) 92%, transparent)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="w-full max-w-2xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/favicon.svg" alt="" className="w-8 h-8 rounded-lg shrink-0" />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm leading-tight truncate">
                Entrevista completa
              </p>
              <p className="text-[11px] tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                Passo {indice + 1} de {PASSOS.length} • {passoAtual.tituloCurto}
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
            <button
              type="button"
              onClick={() => (indice > 0 ? setModalConfirmarSair(true) : onCancelar())}
              className="text-xs font-semibold px-2.5 py-2 rounded-lg min-h-[40px]"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Sair
            </button>
          </div>
        </div>

        <div
          className="h-1 w-full"
          style={{ backgroundColor: 'var(--color-surface-muted)' }}
          role="progressbar"
          aria-valuenow={progressoPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progresso da entrevista completa"
        >
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${progressoPct}%`,
              backgroundColor: 'var(--color-primary)',
            }}
          />
        </div>

        {/* Desktop Visual Stepper Trail (justify-start prevents left-edge clipping when overflowing!) */}
        <nav
          aria-label="Etapas da entrevista completa"
          className="hidden md:flex items-center justify-start gap-1.5 max-w-4xl mx-auto px-4 py-2 overflow-x-auto no-scrollbar"
        >
          {PASSOS.map((st, idx) => {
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
                onClick={() => idx <= indice && setIndice(idx)}
                disabled={idx > indice}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors shrink-0 disabled:opacity-55"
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

      {/* Main Content */}
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 pt-6 pb-28 sm:pt-9">
        {/* ================= STEP 1: BOAS-VINDAS ================= */}
        {passoAtual.id === 'boas_vindas' && (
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
                Vamos montar seu painel passo a passo — sem precisar de arquivo JSON.
              </h1>
              <p
                className="text-[15px] leading-relaxed"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                Vou te fazer perguntas simples sobre suas contas, renda, gastos do mês, cartões,
                empréstimos e reserva. Com as suas respostas, eu já monto tudo pronto e fácil de
                entender.
              </p>
            </div>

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
              <div className="space-y-1">
                <p className="font-bold">Não sabe alguma data, taxa de juros ou limite?</p>
                <p style={{ color: 'var(--color-text-secondary)' }}>
                  Fique tranquilo! Em toda pergunta que pode ser difícil de lembrar agora existe a
                  opção <strong>“Não sei agora — informar depois”</strong>. O aplicativo nunca
                  inventa números e deixa fácil completar quando você tiver os dados em mãos.
                </p>
              </div>
            </div>

            <Card padding="md" className="space-y-3">
              <p
                className="text-xs font-semibold uppercase tracking-wide"
                style={{ color: 'var(--color-text-muted)' }}
              >
                O que vamos organizar juntos (leva cerca de 3 a 5 minutos)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                {[
                  { icon: Wallet, texto: 'Saldo atual nas suas contas bancárias' },
                  { icon: Calendar, texto: 'Salário, renda variável ou ajudas' },
                  { icon: Receipt, texto: 'Gastos mensais fora dos cartões' },
                  { icon: CreditCard, texto: 'Cartões, faturas e assinaturas (opcional)' },
                  { icon: Landmark, texto: 'Empréstimos ou consignado (opcional)' },
                  { icon: PiggyBank, texto: 'Reserva e despesas anuais como IPVA/IPTU' },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.texto} className="surface-subtle p-3 flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
                      <span className="text-xs sm:text-sm font-medium">{item.texto}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        )}

        {/* ================= STEP 2: CONTAS BANCÁRIAS ================= */}
        {passoAtual.id === 'contas' && (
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
                Contas bancárias
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Como está o saldo real da sua conta hoje?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Olhe apenas o dinheiro seu em conta corrente (sem somar limite do cheque especial
                nem limite do cartão). Se tiver mais de um banco, você pode adicionar outras contas
                abaixo.
              </p>
            </div>

            <div className="space-y-4">
              {rascunho.contas.map((conta, idx) => (
                <Card key={conta.id} padding="md" className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <label htmlFor={`conta-nome-${conta.id}`} className="block text-xs font-semibold mb-1">
                        {idx === 0 ? 'Apelido da conta principal' : `Apelido da conta ${idx + 1}`}
                      </label>
                      <input
                        id={`conta-nome-${conta.id}`}
                        type="text"
                        value={conta.nome}
                        onChange={(e) => atualizarConta(conta.id, { nome: e.target.value })}
                        placeholder="Ex.: Conta do salário"
                        className="input-field min-h-[42px] text-sm"
                      />
                    </div>
                    {rascunho.contas.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removerConta(conta.id)}
                        aria-label={`Remover ${conta.nome}`}
                        className="btn-base btn-sm btn-ghost mt-5"
                        style={{ color: 'var(--color-danger)' }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                    role="radiogroup"
                    aria-label={`Situação do saldo de ${conta.nome}`}
                  >
                    {[
                      {
                        id: 'positivo' as const,
                        label: 'Positivo (no azul)',
                        desc: 'Tenho saldo livre',
                      },
                      {
                        id: 'zerado' as const,
                        label: 'Zerado (R$ 0)',
                        desc: 'Nem sobra nem falta',
                      },
                      {
                        id: 'negativo' as const,
                        label: 'Negativo',
                        desc: 'Usando cheque especial',
                      },
                    ].map((opt) => {
                      const ativo = conta.situacaoSaldo === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={ativo}
                          onClick={() => {
                            if (opt.id === 'zerado') {
                              setContasSaldoStr((prev) => ({ ...prev, [conta.id]: '' }));
                              atualizarConta(conta.id, {
                                situacaoSaldo: opt.id,
                                valorSaldoAbsolutoCentavos: 0,
                              });
                            } else {
                              const parsed = parseBRLParaCentavos(contasSaldoStr[conta.id] ?? '');
                              atualizarConta(conta.id, {
                                situacaoSaldo: opt.id,
                                valorSaldoAbsolutoCentavos:
                                  parsed !== null ? Math.abs(parsed) : conta.valorSaldoAbsolutoCentavos,
                              });
                            }
                          }}
                          className="p-3 rounded-xl text-left border-2 transition-colors min-h-[60px]"
                          style={{
                            backgroundColor: ativo
                              ? 'var(--color-primary-soft)'
                              : 'var(--color-surface-subtle)',
                            borderColor: ativo
                              ? 'var(--color-primary)'
                              : 'var(--color-border-strong)',
                          }}
                        >
                          <strong className="block text-sm leading-tight">{opt.label}</strong>
                          <span className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                            {opt.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {conta.situacaoSaldo !== 'zerado' && (
                    <MoneyInput
                      label={
                        conta.situacaoSaldo === 'negativo'
                          ? 'Quanto está negativo hoje? (digite o valor, nós colocamos o sinal de menos)'
                          : 'Qual o saldo disponível hoje nesta conta?'
                      }
                      size="hero"
                      value={contasSaldoStr[conta.id] ?? ''}
                      onChange={(raw, c) => {
                        setContasSaldoStr((prev) => ({ ...prev, [conta.id]: raw }));
                        atualizarConta(conta.id, {
                          valorSaldoAbsolutoCentavos: Math.abs(c ?? 0),
                        });
                      }}
                      placeholder="0,00"
                    />
                  )}

                  {conta.situacaoSaldo === 'negativo' && (
                    <div className="surface-subtle p-3.5 space-y-2.5">
                      <p className="text-xs font-bold">
                        O banco tem juros ou IOF do cheque especial pendentes para cobrar?
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {[
                          { id: 'nao_sei' as const, label: 'Não sei agora' },
                          { id: 'zero' as const, label: 'Não tem (R$ 0)' },
                          { id: 'valor' as const, label: 'Sei o valor' },
                        ].map((op) => {
                          const ativo = conta.encargosModo === op.id;
                          return (
                            <button
                              key={op.id}
                              type="button"
                              aria-pressed={ativo}
                              onClick={() => atualizarConta(conta.id, { encargosModo: op.id })}
                              className="min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors"
                              style={{
                                backgroundColor: ativo
                                  ? 'var(--color-primary-subtle)'
                                  : 'var(--color-surface)',
                                borderColor: ativo
                                  ? 'var(--color-primary)'
                                  : 'var(--color-border-strong)',
                                color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                              }}
                            >
                              {op.label}
                            </button>
                          );
                        })}
                      </div>
                      {conta.encargosModo === 'valor' && (
                        <MoneyInput
                          label="Valor aproximado de juros/IOF pendentes"
                          value={contasEncStr[conta.id] ?? ''}
                          onChange={(raw, c) => {
                            setContasEncStr((prev) => ({ ...prev, [conta.id]: raw }));
                            atualizarConta(conta.id, {
                              encargosValorCentavos: raw.trim() === '' ? null : c,
                            });
                          }}
                          placeholder="Ex.: 95,00"
                        />
                      )}
                    </div>
                  )}
                </Card>
              ))}

              <button
                type="button"
                onClick={adicionarConta}
                className="btn-base btn-secondary w-full"
              >
                <Plus className="w-4 h-4" />
                Adicionar outra conta bancária (opcional)
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 3: RENDA MENSAL ================= */}
        {passoAtual.id === 'renda' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Calendar className="w-3.5 h-3.5" />
                Entradas de dinheiro
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Como funciona a sua renda principal por mês?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Use sempre o valor <strong>líquido</strong> — aquele que realmente cai na sua conta
                depois dos descontos em folha.
              </p>
            </div>

            <div className="space-y-2.5" role="radiogroup" aria-label="Tipo de renda principal">
              <ChoiceCard
                selected={rascunho.tipoRenda === 'fixa'}
                onClick={() => {
                  const parsed = parseBRLParaCentavos(salarioStr);
                  setRascunho((p) => ({
                    ...p,
                    tipoRenda: 'fixa',
                    salarioLiquidoCentavos:
                      parsed !== null && parsed > 0 ? parsed : p.salarioLiquidoCentavos,
                    perfil: {
                      ...p.perfil,
                      estabilidadeRenda:
                        p.perfil.estabilidadeRenda === 'mista' ||
                        p.perfil.estabilidadeRenda === 'negocio_proprio'
                          ? p.perfil.estabilidadeRenda
                          : 'estavel',
                    },
                  }));
                }}
                title="Recebo salário ou renda fixa todo mês"
                description="CLT, servidor público, aposentadoria, pró-labore ou valor previsível."
              />
              <ChoiceCard
                selected={rascunho.tipoRenda === 'variavel'}
                onClick={() => {
                  const parsed = parseBRLParaCentavos(salarioStr);
                  setRascunho((p) => ({
                    ...p,
                    tipoRenda: 'variavel',
                    salarioLiquidoCentavos:
                      parsed !== null && parsed > 0 ? parsed : p.salarioLiquidoCentavos,
                    perfil: {
                      ...p.perfil,
                      estabilidadeRenda:
                        p.perfil.estabilidadeRenda === 'negocio_proprio' ||
                        p.perfil.estabilidadeRenda === 'mista'
                          ? p.perfil.estabilidadeRenda
                          : 'variavel',
                    },
                  }));
                }}
                title="Renda variável / autônomo"
                description="O valor muda de um mês para o outro — vou usar uma média conservadora."
              />
              <ChoiceCard
                selected={rascunho.tipoRenda === 'nenhuma'}
                onClick={() => {
                  setSalarioStr('');
                  setRascunho((p) => ({
                    ...p,
                    tipoRenda: 'nenhuma',
                    salarioLiquidoCentavos: 0,
                    diaCreditoSalario: null,
                  }));
                }}
                title="Sem renda fixa no momento"
                description="Quero organizar meu saldo atual, contas e gastos primeiro."
              />
            </div>

            {rascunho.tipoRenda !== 'nenhuma' && (
              <Card padding="md" className="space-y-4">
                <MoneyInput
                  label={
                    rascunho.tipoRenda === 'fixa'
                      ? 'Quanto cai líquido na conta por mês?'
                      : 'Qual a média conservadora que entra por mês?'
                  }
                  size="hero"
                  value={salarioStr}
                  onChange={(raw, c) => {
                    setSalarioStr(raw);
                    setRascunho((p) => ({ ...p, salarioLiquidoCentavos: Math.max(0, c ?? 0) }));
                  }}
                  placeholder="Ex.: 3.500,00"
                />

                <FlexibleDayPicker
                  idPrefix="ent-sal"
                  label="Em que dia do mês esse dinheiro costuma cair?"
                  helper="Se você recebe em datas variadas, toque em 'Não tem dia fixo'."
                  sugestoes={[1, 5, 10, 15, 25, 30]}
                  valor={rascunho.diaCreditoSalario}
                  onChange={(dia) => setRascunho((p) => ({ ...p, diaCreditoSalario: dia }))}
                  rotuloNaoSei="Não tem dia fixo / Informar depois"
                />
              </Card>
            )}

            {/* Optional: Monthly help / secondary recurring income */}
            <Card padding="md" className="space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rascunho.temAjudaMensal}
                  onChange={(e) =>
                    setRascunho((p) => ({ ...p, temAjudaMensal: e.target.checked }))
                  }
                  className="mt-1 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">
                    Recebo alguma ajuda mensal ou renda secundária? (opcional)
                  </strong>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Ex.: divisão de contas em casa, pensão ou renda complementar. Depois você pode
                    testar o orçamento com e sem esse valor.
                  </span>
                </span>
              </label>

              {rascunho.temAjudaMensal && (
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <MoneyInput
                    label="Valor mensal aproximado dessa entrada"
                    value={ajudaStr}
                    onChange={(raw, c) => {
                      setAjudaStr(raw);
                      setRascunho((p) => ({
                        ...p,
                        valorAjudaMensalCentavos: Math.max(0, c ?? 0),
                      }));
                    }}
                    placeholder="Ex.: 600,00"
                  />
                  <FlexibleDayPicker
                    idPrefix="ent-ajuda"
                    label="Dia habitual dessa entrada (opcional)"
                    sugestoes={[5, 10, 15, 20]}
                    valor={rascunho.diaAjudaMensal}
                    onChange={(dia) => setRascunho((p) => ({ ...p, diaAjudaMensal: dia }))}
                    rotuloNaoSei="Não tem dia fixo"
                  />
                </div>
              )}
            </Card>

            {/* Optional: Upcoming extraordinary inflow */}
            <Card padding="md" className="space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rascunho.temEntradaExtraPrevista}
                  onChange={(e) =>
                    setRascunho((p) => ({ ...p, temEntradaExtraPrevista: e.target.checked }))
                  }
                  className="mt-1 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">
                    Tem alguma entrada extra prevista (13º, férias, bônus, venda)? (opcional)
                  </strong>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    O aplicativo ajuda a planejar o destino dela quando cair.
                  </span>
                </span>
              </label>

              {rascunho.temEntradaExtraPrevista && (
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="ent-extra-desc" className="block text-xs font-semibold mb-1">
                        Descrição
                      </label>
                      <input
                        id="ent-extra-desc"
                        type="text"
                        value={rascunho.descricaoEntradaExtra}
                        onChange={(e) =>
                          setRascunho((p) => ({ ...p, descricaoEntradaExtra: e.target.value }))
                        }
                        className="input-field text-sm"
                      />
                    </div>
                    <MoneyInput
                      label="Valor previsto"
                      value={extraValStr}
                      onChange={(raw, c) => {
                        setExtraValStr(raw);
                        setRascunho((p) => ({
                          ...p,
                          valorEntradaExtraCentavos: Math.max(0, c ?? 0),
                        }));
                      }}
                      placeholder="Ex.: 1.500,00"
                    />
                  </div>
                  <div>
                    <label htmlFor="ent-extra-dt" className="block text-xs font-semibold mb-1">
                      Data prevista (opcional — pode deixar em branco)
                    </label>
                    <input
                      id="ent-extra-dt"
                      type="date"
                      value={rascunho.dataEntradaExtra ?? ''}
                      onChange={(e) =>
                        setRascunho((p) => ({
                          ...p,
                          dataEntradaExtra: e.target.value || null,
                        }))
                      }
                      className="input-field text-sm"
                    />
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ================= STEP 4: GASTOS DO MÊS FORA DOS CARTÕES ================= */}
        {passoAtual.id === 'gastos' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Receipt className="w-3.5 h-3.5" />
                Despesas mensais
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Quanto você costuma gastar por mês fora dos cartões de crédito?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Inclua contas pagas no Pix, débito, boleto ou dinheiro (moradia, luz, água, mercado,
                transporte). Os gastos do cartão vêm no próximo passo.
              </p>
            </div>

            {/* Question: Are current-month bills already paid? (Shown when user has primary monthly income) */}
            {rascunho.tipoRenda !== 'nenhuma' && rascunho.salarioLiquidoCentavos > 0 && (
              <Card padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold">
                    As contas mensais deste mês ({formatarCompetenciaBR(compHojeAtual)}) já estão pagas?
                  </p>
                  {rascunho.diaCreditoSalario !== null &&
                    rascunho.diaCreditoSalario >= 25 &&
                    diaHojeAtual >= 15 &&
                    !rascunho.gastosMesAtualJaPagos && (
                      <Badge variant="info">Salário no fim do mês</Badge>
                    )}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  Isso evita que o aplicativo cobre de novo contas que você já pagou neste mês antes do próximo salário cair.
                </p>
                <div
                  role="radiogroup"
                  aria-label="Situação das contas mensais deste mês"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                >
                  <ChoiceCard
                    selected={!rascunho.gastosMesAtualJaPagos}
                    onClick={() => setRascunho((p) => ({ ...p, gastosMesAtualJaPagos: false }))}
                    title={`Ainda tenho contas de ${formatarCompetenciaBR(compHojeAtual, true)}`}
                    description="O saldo atual ainda precisa cobrir estes gastos neste mês."
                  />
                  <ChoiceCard
                    selected={rascunho.gastosMesAtualJaPagos}
                    onClick={() => setRascunho((p) => ({ ...p, gastosMesAtualJaPagos: true }))}
                    title={`Sim, ${formatarCompetenciaBR(compHojeAtual, true)} já está pago`}
                    description={`Meu saldo atual fica livre e o próximo salário vai pagar ${formatarCompetenciaBR(compProximoMes, true)}.`}
                  />
                </div>
              </Card>
            )}

            {/* Live running total + Mode Switch */}
            <div className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Total mensal fora dos cartões
                </p>
                <p className="font-display font-bold text-xl tabular-nums">
                  <MoneyText
                    value={
                      rascunho.modoGastosRapido
                        ? Math.max(0, rascunho.totalGastosRapidoCentavos)
                        : rascunho.categorias
                            .filter((c) => c.ativa)
                            .reduce((acc, c) => acc + Math.max(0, c.valorMensalCentavos), 0)
                    }
                  />
                </p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  aria-pressed={!rascunho.modoGastosRapido}
                  onClick={() => setRascunho((p) => ({ ...p, modoGastosRapido: false }))}
                  className="btn-base btn-sm"
                  style={{
                    backgroundColor: !rascunho.modoGastosRapido
                      ? 'var(--color-brand-navy)'
                      : 'var(--color-surface)',
                    color: !rascunho.modoGastosRapido ? '#FFFFFF' : 'var(--color-text)',
                  }}
                >
                  Por categoria
                </button>
                <button
                  type="button"
                  aria-pressed={rascunho.modoGastosRapido}
                  onClick={() => setRascunho((p) => ({ ...p, modoGastosRapido: true }))}
                  className="btn-base btn-sm"
                  style={{
                    backgroundColor: rascunho.modoGastosRapido
                      ? 'var(--color-brand-navy)'
                      : 'var(--color-surface)',
                    color: rascunho.modoGastosRapido ? '#FFFFFF' : 'var(--color-text)',
                  }}
                >
                  Só valor total
                </button>
              </div>
            </div>

            {rascunho.modoGastosRapido ? (
              <Card padding="md" className="space-y-3">
                <MoneyInput
                  label="Estimativa total mensal fora dos cartões"
                  size="hero"
                  value={gastosRapidoStr}
                  onChange={(raw, c) => {
                    setGastosRapidoStr(raw);
                    setRascunho((p) => ({ ...p, totalGastosRapidoCentavos: Math.max(0, c ?? 0) }));
                  }}
                  placeholder="Ex.: 2.200,00"
                  helperText="Você poderá ajustar ou detalhar cada categoria depois na aba Próximos Meses."
                />
              </Card>
            ) : (
              <div className="space-y-3">
                {rascunho.categorias.map((cat) => (
                  <Card
                    key={cat.id}
                    padding="md"
                    className={`space-y-3 transition-opacity ${cat.ativa ? '' : 'opacity-65'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={cat.ativa}
                          onChange={(e) =>
                            atualizarCategoria(cat.id, { ativa: e.target.checked })
                          }
                          className="w-4 h-4 accent-[var(--color-primary)] shrink-0"
                        />
                        <span className="font-semibold text-sm truncate">{cat.nome}</span>
                      </label>
                      <Badge variant={cat.essencial ? 'info' : 'neutro'}>
                        {cat.essencial ? 'Essencial' : 'Flexível'}
                      </Badge>
                    </div>

                    {cat.ativa && (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                        <div className="sm:col-span-6">
                          <MoneyInput
                            label="Valor mensal aproximado"
                            value={catValStr[cat.id] ?? (cat.valorMensalCentavos > 0 ? centavosParaInput(cat.valorMensalCentavos) : '')}
                            onChange={(raw, c) => {
                              setCatValStr((prev) => ({ ...prev, [cat.id]: raw }));
                              atualizarCategoria(cat.id, {
                                valorMensalCentavos: Math.max(0, c ?? 0),
                              });
                            }}
                            placeholder="0,00 (pode deixar zerado)"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label htmlFor={`cat-dia-${cat.id}`} className="block text-xs font-medium mb-1">
                            Dia venc. (opc.)
                          </label>
                          <IntegerInput
                            id={`cat-dia-${cat.id}`}
                            ariaLabel={`Dia de vencimento de ${cat.nome}`}
                            allowEmpty
                            min={1}
                            max={31}
                            value={cat.diaVencimento}
                            onChange={(val) =>
                              atualizarCategoria(cat.id, { diaVencimento: val })
                            }
                            placeholder="Depois"
                            inputClassName="min-h-[44px] text-sm"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <button
                            type="button"
                            onClick={() =>
                              atualizarCategoria(cat.id, {
                                flexivelSemanal: !cat.flexivelSemanal,
                              })
                            }
                            className="btn-base btn-sm btn-secondary w-full text-[11px]"
                            title="Alternar entre gasto mensal único e controle por semana"
                          >
                            {cat.flexivelSemanal ? 'Por semana' : 'Pago no mês'}
                          </button>
                        </div>
                      </div>
                    )}
                  </Card>
                ))}

                {!mostrarNovaCat ? (
                  <button
                    type="button"
                    onClick={() => setMostrarNovaCat(true)}
                    className="btn-base btn-secondary w-full"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar outra despesa mensal
                  </button>
                ) : (
                  <Card padding="md" className="space-y-3">
                    <p className="text-xs font-bold">Nova categoria de despesa</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="nova-cat-nome" className="block text-xs font-semibold mb-1">
                          Nome
                        </label>
                        <input
                          id="nova-cat-nome"
                          type="text"
                          value={novaCatNome}
                          onChange={(e) => setNovaCatNome(e.target.value)}
                          placeholder="Ex.: Escola, Pet, Academia"
                          className="input-field text-sm"
                        />
                      </div>
                      <MoneyInput
                        label="Valor mensal"
                        value={novaCatValStr}
                        onChange={(raw) => setNovaCatValStr(raw)}
                        placeholder="0,00"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setMostrarNovaCat(false)}
                        className="btn-base btn-sm btn-ghost"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!novaCatNome.trim()) return;
                          const val = Math.max(0, parseBRLParaCentavos(novaCatValStr) ?? 0);
                          const id = `cat-${Date.now().toString(36)}`;
                          setRascunho((p) => ({
                            ...p,
                            categorias: [
                              ...p.categorias,
                              {
                                id,
                                nome: novaCatNome.trim(),
                                ativa: true,
                                valorMensalCentavos: val,
                                diaVencimento: null,
                                essencial: false,
                                flexivelSemanal: false,
                                icone: 'Tag',
                              },
                            ],
                          }));
                          if (val > 0) {
                            setCatValStr((prev) => ({ ...prev, [id]: centavosParaInput(val) }));
                          }
                          setNovaCatNome('');
                          setNovaCatValStr('');
                          setMostrarNovaCat(false);
                        }}
                        className="btn-base btn-sm btn-primary"
                      >
                        Adicionar
                      </button>
                    </div>
                  </Card>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 5: CARTÕES DE CRÉDITO ================= */}
        {passoAtual.id === 'cartoes' && (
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
                Cartões de crédito
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Você usa cartão de crédito?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Cadastre só o que você souber hoje. Dia de fechamento, limite e detalhamento de
                assinaturas podem ficar para depois.
              </p>
            </div>

            <div className="space-y-2.5" role="radiogroup" aria-label="Uso de cartão de crédito">
              <ChoiceCard
                selected={!rascunho.usaCartaoCredito}
                onClick={() => setRascunho((p) => ({ ...p, usaCartaoCredito: false }))}
                title="Não uso cartão de crédito"
                description="Ou prefiro cadastrar cartões depois dentro do aplicativo."
              />
              <ChoiceCard
                selected={rascunho.usaCartaoCredito}
                onClick={garantirPrimeiroCartao}
                title="Sim, uso cartão de crédito"
                description="Posso cadastrar um ou mais cartões, mesmo que ainda não saiba todas as datas."
              />
            </div>

            {rascunho.usaCartaoCredito && (
              <div className="space-y-4">
                {rascunho.cartoes.map((card, idx) => {
                  const opcAberto = Boolean(cardOpcAberto[card.id]);
                  const itensAberto = Boolean(cardItensAberto[card.id]);
                  const aDraft = assinDraft[card.id] ?? { nome: '', valorStr: '' };
                  const pDraft = parcDraft[card.id] ?? {
                    nome: '',
                    valorStr: '',
                    qtdStr: '',
                    naoSeiQtd: false,
                  };

                  return (
                    <Card key={card.id} padding="md" className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1">
                          <label htmlFor={`card-nome-${card.id}`} className="block text-xs font-semibold mb-1">
                            Apelido do cartão {idx + 1}
                          </label>
                          <input
                            id={`card-nome-${card.id}`}
                            type="text"
                            value={card.nome}
                            onChange={(e) => atualizarCartao(card.id, { nome: e.target.value })}
                            placeholder="Ex.: Cartão Principal"
                            className="input-field min-h-[42px] text-sm"
                          />
                        </div>
                        {rascunho.cartoes.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setRascunho((p) => ({
                                ...p,
                                cartoes: p.cartoes.filter((c) => c.id !== card.id),
                              }))
                            }
                            aria-label={`Remover ${card.nome}`}
                            className="btn-base btn-sm btn-ghost mt-5"
                            style={{ color: 'var(--color-danger)' }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Flexible invoice value mode */}
                      <div className="space-y-2">
                        <p className="text-xs font-semibold">
                          Quanto está a fatura deste cartão?
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {[
                            { id: 'atual' as const, label: 'Sei a fatura atual' },
                            { id: 'media' as const, label: 'Média mensal aprox.' },
                            { id: 'nao_sei' as const, label: 'Não sei agora' },
                          ].map((m) => {
                            const ativo = card.modoValor === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                aria-pressed={ativo}
                                onClick={() => atualizarCartao(card.id, { modoValor: m.id })}
                                className="min-h-[42px] px-2.5 rounded-xl text-xs font-semibold border transition-colors"
                                style={{
                                  backgroundColor: ativo
                                    ? 'var(--color-primary-subtle)'
                                    : 'var(--color-surface)',
                                  borderColor: ativo
                                    ? 'var(--color-primary)'
                                    : 'var(--color-border-strong)',
                                  color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                                }}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                        </div>

                        {card.modoValor === 'atual' && (
                          <MoneyInput
                            label="Valor atual que aparece no app do cartão"
                            value={cardFaturaStr[card.id] ?? ''}
                            onChange={(raw, c) => {
                              setCardFaturaStr((prev) => ({ ...prev, [card.id]: raw }));
                              atualizarCartao(card.id, { faturaAtualCentavos: c });
                            }}
                            placeholder="Ex.: 850,00"
                          />
                        )}

                        {card.modoValor === 'media' && (
                          <MoneyInput
                            label="Quanto costuma dar por mês (média aproximada)"
                            value={cardMediaStr[card.id] ?? ''}
                            onChange={(raw, c) => {
                              setCardMediaStr((prev) => ({ ...prev, [card.id]: raw }));
                              atualizarCartao(card.id, { mediaMensalCentavos: c });
                            }}
                            placeholder="Ex.: 600,00"
                          />
                        )}
                      </div>

                      <FlexibleDayPicker
                        idPrefix={`card-venc-${card.id}`}
                        label="Dia de vencimento da fatura"
                        sugestoes={[5, 10, 15, 20, 25]}
                        valor={card.diaVencimento}
                        onChange={(dia) => {
                          const patch: Partial<CartaoRascunho> = { diaVencimento: dia };
                          if (!cardMesManual[card.id]) {
                            patch.mesVencimentoFaturaAtual =
                              dia !== null && dia < diaHojeAtual ? 'proximo_mes' : 'mes_atual';
                          }
                          atualizarCartao(card.id, patch);
                        }}
                        rotuloNaoSei="Não lembro o vencimento — informar depois"
                      />

                      {/* Which invoice month is currently open (current month vs next month if this month is already paid) */}
                      <div className="space-y-2">
                        <p className="text-xs font-semibold">
                          Para qual mês vence esta fatura em aberto?
                        </p>
                        <div
                          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                          role="radiogroup"
                          aria-label={`Mês de vencimento da fatura em aberto do ${card.nome || `Cartão ${idx + 1}`}`}
                        >
                          {[
                            {
                              id: 'mes_atual' as const,
                              titulo: `Este mês (${formatarCompetenciaBR(compHojeAtual, true)})`,
                              desc: 'Ainda vou pagar neste mês',
                            },
                            {
                              id: 'proximo_mes' as const,
                              titulo: `Próximo mês (${formatarCompetenciaBR(compProximoMes, true)})`,
                              desc: 'A deste mês já foi paga',
                            },
                          ].map((opt) => {
                            const ativo = card.mesVencimentoFaturaAtual === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                role="radio"
                                aria-checked={ativo}
                                onClick={() => {
                                  setCardMesManual((prev) => ({ ...prev, [card.id]: true }));
                                  atualizarCartao(card.id, { mesVencimentoFaturaAtual: opt.id });
                                }}
                                className="p-2.5 rounded-xl text-left border transition-colors min-h-[54px]"
                                style={{
                                  backgroundColor: ativo
                                    ? 'var(--color-primary-subtle)'
                                    : 'var(--color-surface)',
                                  borderColor: ativo
                                    ? 'var(--color-primary)'
                                    : 'var(--color-border-strong)',
                                }}
                              >
                                <strong
                                  className="block text-xs leading-tight"
                                  style={{ color: ativo ? 'var(--color-primary)' : 'var(--color-text)' }}
                                >
                                  {opt.titulo}
                                </strong>
                                <span
                                  className="block text-[11px] mt-0.5"
                                  style={{ color: 'var(--color-text-secondary)' }}
                                >
                                  {opt.desc}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        {card.mesVencimentoFaturaAtual === 'proximo_mes' && (
                          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                            A fatura de {formatarCompetenciaBR(compHojeAtual, true)} ficará marcada
                            como já paga (sem descontar do seu saldo atual){' '}
                            {card.modoValor === 'atual'
                              ? `e o valor aberto acima entrará em ${formatarCompetenciaBR(compProximoMes, true)}.`
                              : card.modoValor === 'media'
                                ? `e a média mensal informada acima começará a valer em ${formatarCompetenciaBR(compProximoMes, true)}.`
                                : `e você poderá informar o valor da fatura de ${formatarCompetenciaBR(compProximoMes, true)} quando quiser.`}
                          </p>
                        )}
                      </div>

                      {/* Collapsible optional technical fields (Closing day & Credit limit) */}
                      <div className="pt-1 border-t" style={{ borderColor: 'var(--color-border)' }}>
                        <button
                          type="button"
                          onClick={() =>
                            setCardOpcAberto((prev) => ({ ...prev, [card.id]: !opcAberto }))
                          }
                          className="w-full py-2 flex items-center justify-between text-xs font-semibold"
                          style={{ color: 'var(--color-text-secondary)' }}
                        >
                          <span>
                            Dia de fechamento e limite (opcional — pode informar depois)
                          </span>
                          {opcAberto ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>

                        {opcAberto && (
                          <div className="space-y-3 pt-2">
                            <FlexibleDayPicker
                              idPrefix={`card-fech-${card.id}`}
                              label="Dia de fechamento da fatura (opcional)"
                              sugestoes={[1, 3, 8, 13, 20]}
                              valor={card.diaFechamento}
                              onChange={(dia) => atualizarCartao(card.id, { diaFechamento: dia })}
                              rotuloNaoSei="Não sei o fechamento — informar depois"
                            />
                            <MoneyInput
                              label="Limite total do cartão (opcional — nunca conta como saldo)"
                              value={cardLimiteStr[card.id] ?? ''}
                              onChange={(raw, c) => {
                                setCardLimiteStr((prev) => ({ ...prev, [card.id]: raw }));
                                atualizarCartao(card.id, {
                                  limiteTotalCentavos: c !== null && c > 0 ? c : null,
                                });
                              }}
                              placeholder="Deixe vazio se não souber"
                            />
                          </div>
                        )}
                      </div>

                      {/* Collapsible optional subscriptions & installments */}
                      <div className="pt-1 border-t" style={{ borderColor: 'var(--color-border)' }}>
                        <button
                          type="button"
                          onClick={() =>
                            setCardItensAberto((prev) => ({ ...prev, [card.id]: !itensAberto }))
                          }
                          className="w-full py-2 flex items-center justify-between text-xs font-semibold"
                          style={{ color: 'var(--color-primary)' }}
                        >
                          <span>
                            Assinaturas e compras parceladas neste cartão (opcional •{' '}
                            {card.assinaturas.length + card.parcelamentos.length} item(ns))
                          </span>
                          {itensAberto ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>

                        {itensAberto && (
                          <div className="space-y-4 pt-2">
                            {/* Subscriptions */}
                            <div className="surface-subtle p-3 space-y-2.5">
                              <p className="text-xs font-bold">Assinaturas mensais (streaming, apps, seguro)</p>
                              {card.assinaturas.map((a) => (
                                <div
                                  key={a.id}
                                  className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg"
                                  style={{ backgroundColor: 'var(--color-surface)' }}
                                >
                                  <span className="truncate font-medium">{a.nome}</span>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <strong className="tabular-nums">
                                      {formatBRL(a.valorCentavos, { privacidade })}
                                    </strong>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        atualizarCartao(card.id, {
                                          assinaturas: card.assinaturas.filter((x) => x.id !== a.id),
                                        })
                                      }
                                      aria-label={`Remover assinatura ${a.nome}`}
                                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg"
                                      style={{ color: 'var(--color-danger)' }}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                                <div className="sm:col-span-5">
                                  <input
                                    type="text"
                                    value={aDraft.nome}
                                    onChange={(e) =>
                                      setAssinDraft((prev) => ({
                                        ...prev,
                                        [card.id]: { ...aDraft, nome: e.target.value },
                                      }))
                                    }
                                    placeholder="Ex.: Streaming"
                                    aria-label="Nome da assinatura"
                                    className="input-field min-h-[40px] text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-4">
                                  <MoneyInput
                                    label="Valor/mês"
                                    value={aDraft.valorStr}
                                    onChange={(raw) =>
                                      setAssinDraft((prev) => ({
                                        ...prev,
                                        [card.id]: { ...aDraft, valorStr: raw },
                                      }))
                                    }
                                    placeholder="39,90"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const val = parseBRLParaCentavos(aDraft.valorStr);
                                      if (!aDraft.nome.trim() || !val || val <= 0) return;
                                      atualizarCartao(card.id, {
                                        assinaturas: [
                                          ...card.assinaturas,
                                          {
                                            id: `as-${Date.now().toString(36)}`,
                                            nome: aDraft.nome.trim(),
                                            valorCentavos: val,
                                          },
                                        ],
                                      });
                                      setAssinDraft((prev) => ({
                                        ...prev,
                                        [card.id]: { nome: '', valorStr: '' },
                                      }));
                                    }}
                                    className="btn-base btn-sm btn-secondary w-full"
                                  >
                                    + Incluir
                                  </button>
                                </div>
                              </div>

                              {card.modoValor === 'atual' &&
                                card.faturaAtualCentavos !== null &&
                                card.assinaturas.length > 0 && (
                                  <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--color-border)' }}>
                                    <p className="text-[11px] font-semibold">
                                      Essas assinaturas já estão dentro do valor da fatura atual informado acima?
                                    </p>
                                    <div className="grid grid-cols-3 gap-1.5">
                                      {(
                                        [
                                          { id: 'incluida', label: 'Já estão' },
                                          { id: 'nao_incluida', label: 'Vão cair' },
                                          { id: 'a_conferir', label: 'Não sei' },
                                        ] as Array<{ id: EstadoCobertura; label: string }>
                                      ).map((op) => (
                                        <button
                                          key={op.id}
                                          type="button"
                                          aria-pressed={card.coberturaAssinaturas === op.id}
                                          onClick={() =>
                                            atualizarCartao(card.id, {
                                              coberturaAssinaturas: op.id,
                                            })
                                          }
                                          className="min-h-[34px] rounded-lg text-[11px] font-semibold border"
                                          style={{
                                            backgroundColor:
                                              card.coberturaAssinaturas === op.id
                                                ? 'var(--color-primary-subtle)'
                                                : 'var(--color-surface)',
                                            borderColor:
                                              card.coberturaAssinaturas === op.id
                                                ? 'var(--color-primary)'
                                                : 'var(--color-border-strong)',
                                          }}
                                        >
                                          {op.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                            </div>

                            {/* Installments */}
                            <div className="surface-subtle p-3 space-y-2.5">
                              <p className="text-xs font-bold">Compras parceladas em andamento</p>
                              {card.parcelamentos.map((p) => (
                                <div
                                  key={p.id}
                                  className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg"
                                  style={{ backgroundColor: 'var(--color-surface)' }}
                                >
                                  <span className="truncate font-medium">
                                    {p.estabelecimento} (
                                    {p.parcelasRestantes !== null
                                      ? `faltam ${p.parcelasRestantes}x`
                                      : 'qtd. a conferir'}
                                    )
                                  </span>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <strong className="tabular-nums">
                                      {formatBRL(p.valorParcelaCentavos, { privacidade })}/mês
                                    </strong>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        atualizarCartao(card.id, {
                                          parcelamentos: card.parcelamentos.filter(
                                            (x) => x.id !== p.id,
                                          ),
                                        })
                                      }
                                      aria-label={`Remover parcelamento ${p.estabelecimento}`}
                                      className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg"
                                      style={{ color: 'var(--color-danger)' }}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                                <div className="sm:col-span-5">
                                  <input
                                    type="text"
                                    value={pDraft.nome}
                                    onChange={(e) =>
                                      setParcDraft((prev) => ({
                                        ...prev,
                                        [card.id]: { ...pDraft, nome: e.target.value },
                                      }))
                                    }
                                    placeholder="Ex.: Geladeira, ótica"
                                    aria-label="Descrição da compra parcelada"
                                    className="input-field min-h-[40px] text-xs"
                                  />
                                </div>
                                <div className="sm:col-span-4">
                                  <MoneyInput
                                    label="Valor da parcela"
                                    value={pDraft.valorStr}
                                    onChange={(raw) =>
                                      setParcDraft((prev) => ({
                                        ...prev,
                                        [card.id]: { ...pDraft, valorStr: raw },
                                      }))
                                    }
                                    placeholder="120,00"
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    enterKeyHint="done"
                                    autoComplete="off"
                                    disabled={pDraft.naoSeiQtd}
                                    value={pDraft.naoSeiQtd ? '' : pDraft.qtdStr}
                                    onChange={(e) =>
                                      setParcDraft((prev) => ({
                                        ...prev,
                                        [card.id]: {
                                          ...pDraft,
                                          qtdStr: e.target.value.replace(/\D/g, '').slice(0, 2),
                                        },
                                      }))
                                    }
                                    placeholder="Faltam Xx"
                                    aria-label="Quantas parcelas faltam"
                                    className="input-field min-h-[40px] text-xs tabular-nums"
                                  />
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="flex items-center gap-2 text-xs cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={pDraft.naoSeiQtd}
                                    onChange={(e) =>
                                      setParcDraft((prev) => ({
                                        ...prev,
                                        [card.id]: { ...pDraft, naoSeiQtd: e.target.checked },
                                      }))
                                    }
                                    className="w-4 h-4 accent-[var(--color-primary)]"
                                  />
                                  Não sei quantas parcelas faltam (conferir depois)
                                </label>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const val = parseBRLParaCentavos(pDraft.valorStr);
                                    if (!pDraft.nome.trim() || !val || val <= 0) return;
                                    const q = Number(pDraft.qtdStr);
                                    const restantes =
                                      pDraft.naoSeiQtd || !Number.isInteger(q) || q <= 0
                                        ? null
                                        : Math.min(60, q);
                                    atualizarCartao(card.id, {
                                      parcelamentos: [
                                        ...card.parcelamentos,
                                        {
                                          id: `pr-${Date.now().toString(36)}`,
                                          estabelecimento: pDraft.nome.trim(),
                                          valorParcelaCentavos: val,
                                          parcelasRestantes: restantes,
                                        },
                                      ],
                                    });
                                    setParcDraft((prev) => ({
                                      ...prev,
                                      [card.id]: {
                                        nome: '',
                                        valorStr: '',
                                        qtdStr: '',
                                        naoSeiQtd: false,
                                      },
                                    }));
                                  }}
                                  className="btn-base btn-sm btn-secondary"
                                >
                                  + Incluir parcela
                                </button>
                              </div>

                              {card.modoValor === 'atual' &&
                                card.faturaAtualCentavos !== null &&
                                card.parcelamentos.some(
                                  (p) => p.parcelasRestantes !== null && p.parcelasRestantes > 0,
                                ) && (
                                  <div
                                    className="pt-2 border-t space-y-1.5"
                                    style={{ borderColor: 'var(--color-border)' }}
                                  >
                                    <p className="text-[11px] font-semibold">
                                      Essas parcelas já estão dentro do valor da fatura atual informado acima?
                                    </p>
                                    <div className="grid grid-cols-3 gap-1.5">
                                      {(
                                        [
                                          { id: 'incluida', label: 'Já estão' },
                                          { id: 'nao_incluida', label: 'Vão cair' },
                                          { id: 'a_conferir', label: 'Não sei' },
                                        ] as Array<{ id: EstadoCobertura; label: string }>
                                      ).map((op) => (
                                        <button
                                          key={op.id}
                                          type="button"
                                          aria-pressed={card.coberturaParcelamentos === op.id}
                                          onClick={() =>
                                            atualizarCartao(card.id, {
                                              coberturaParcelamentos: op.id,
                                            })
                                          }
                                          className="min-h-[34px] rounded-lg text-[11px] font-semibold border"
                                          style={{
                                            backgroundColor:
                                              card.coberturaParcelamentos === op.id
                                                ? 'var(--color-primary-subtle)'
                                                : 'var(--color-surface)',
                                            borderColor:
                                              card.coberturaParcelamentos === op.id
                                                ? 'var(--color-primary)'
                                                : 'var(--color-border-strong)',
                                          }}
                                        >
                                          {op.label}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                            </div>
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })}

                <button
                  type="button"
                  onClick={() =>
                    setRascunho((p) => ({
                      ...p,
                      cartoes: [...p.cartoes, criarCartaoRascunho(p.cartoes.length + 1)],
                    }))
                  }
                  className="btn-base btn-secondary w-full"
                >
                  <Plus className="w-4 h-4" />
                  Adicionar outro cartão de crédito
                </button>
              </div>
            )}
          </div>
        )}

        {/* ================= STEP 6: EMPRÉSTIMOS E CONSIGNADO ================= */}
        {passoAtual.id === 'emprestimo' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <Landmark className="w-3.5 h-3.5" />
                Empréstimos e dívidas
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Você tem algum empréstimo ou consignado ativo?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Se não tiver taxa de juros, CET ou saldo de quitação em mãos, sem problema — basta
                informar a parcela mensal e deixar o resto para depois.
              </p>
            </div>

            <div className="space-y-2.5" role="radiogroup" aria-label="Tipo de empréstimo">
              <ChoiceCard
                selected={rascunho.tipoEmprestimo === 'nenhum'}
                onClick={() => setRascunho((p) => ({ ...p, tipoEmprestimo: 'nenhum' }))}
                title="Não tenho empréstimo ativo"
                description="Ou prefiro cadastrar depois na aba Empréstimo."
              />
              <ChoiceCard
                selected={rascunho.tipoEmprestimo === 'consignado'}
                onClick={() => setRascunho((p) => ({ ...p, tipoEmprestimo: 'consignado' }))}
                title="Sim, empréstimo consignado (descontado no salário)"
                description="A parcela é retida antes ou no pagamento do salário."
              />
              <ChoiceCard
                selected={rascunho.tipoEmprestimo === 'boleto_debito'}
                onClick={() => setRascunho((p) => ({ ...p, tipoEmprestimo: 'boleto_debito' }))}
                title="Sim, empréstimo pago por boleto ou débito em conta"
                description="O valor sai da sua conta bancária todo mês."
              />
            </div>

            {rascunho.tipoEmprestimo !== 'nenhum' && (
              <Card padding="md" className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="emp-credor" className="block text-sm font-medium mb-1">
                      Banco ou instituição (opcional)
                    </label>
                    <input
                      id="emp-credor"
                      type="text"
                      value={rascunho.emprestimoCredor}
                      onChange={(e) =>
                        setRascunho((p) => ({ ...p, emprestimoCredor: e.target.value }))
                      }
                      placeholder="Ex.: Banco ou Cooperativa"
                      className="input-field"
                    />
                  </div>
                  <MoneyInput
                    label="Valor da parcela mensal"
                    value={empParcStr}
                    onChange={(raw, c) => {
                      setEmpParcStr(raw);
                      setRascunho((p) => ({
                        ...p,
                        emprestimoParcelaCentavos: Math.max(0, c ?? 0),
                      }));
                    }}
                    placeholder="Ex.: 450,00"
                  />
                </div>

                {rascunho.tipoEmprestimo === 'consignado' && (
                  <div className="surface-subtle p-3.5 space-y-2">
                    <p className="text-xs font-bold">
                      O salário líquido que você informou antes JÁ vem com essa parcela descontada?
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={rascunho.consignadoJaDescontadoDoSalario}
                        onClick={() =>
                          setRascunho((p) => ({ ...p, consignadoJaDescontadoDoSalario: true }))
                        }
                        className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border text-left"
                        style={{
                          backgroundColor: rascunho.consignadoJaDescontadoDoSalario
                            ? 'var(--color-primary-subtle)'
                            : 'var(--color-surface)',
                          borderColor: rascunho.consignadoJaDescontadoDoSalario
                            ? 'var(--color-primary)'
                            : 'var(--color-border-strong)',
                        }}
                      >
                        Sim, já vem descontada (não descontar 2x)
                      </button>
                      <button
                        type="button"
                        aria-pressed={!rascunho.consignadoJaDescontadoDoSalario}
                        onClick={() =>
                          setRascunho((p) => ({ ...p, consignadoJaDescontadoDoSalario: false }))
                        }
                        className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border text-left"
                        style={{
                          backgroundColor: !rascunho.consignadoJaDescontadoDoSalario
                            ? 'var(--color-primary-subtle)'
                            : 'var(--color-surface)',
                          borderColor: !rascunho.consignadoJaDescontadoDoSalario
                            ? 'var(--color-primary)'
                            : 'var(--color-border-strong)',
                        }}
                      >
                        Não, ainda preciso pagar com o saldo da conta
                      </button>
                    </div>
                  </div>
                )}

                {/* Flexible remaining installments */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold">Quantas parcelas ainda faltam?</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      autoComplete="off"
                      value={empQtdStr}
                      onChange={(e) => {
                        const dig = e.target.value.replace(/\D/g, '').slice(0, 3);
                        setEmpQtdStr(dig);
                        const n = Number(dig);
                        setRascunho((p) => ({
                          ...p,
                          emprestimoParcelasRestantes:
                            dig !== '' && Number.isInteger(n) && n > 0 ? Math.min(360, n) : null,
                        }));
                      }}
                      placeholder="Ex.: 24"
                      aria-label="Quantas parcelas faltam no empréstimo"
                      className="input-field max-w-[130px] text-sm tabular-nums"
                    />
                    <button
                      type="button"
                      aria-pressed={rascunho.emprestimoParcelasRestantes === null}
                      onClick={() => {
                        setEmpQtdStr('');
                        setRascunho((p) => ({ ...p, emprestimoParcelasRestantes: null }));
                      }}
                      className="btn-base btn-sm btn-secondary"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      Não sei agora — informar depois
                    </button>
                  </div>
                </div>

                {/* Flexible interest / CET / DDC disclosure */}
                <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <p className="text-xs font-semibold">
                    Você tem os juros, CET ou o saldo oficial de quitação (DDC) em mãos?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={!rascunho.emprestimoSabeDetalhesTecnicos}
                      onClick={() =>
                        setRascunho((p) => ({ ...p, emprestimoSabeDetalhesTecnicos: false }))
                      }
                      className="min-h-[46px] px-3 py-2 rounded-xl text-xs font-semibold border text-left"
                      style={{
                        backgroundColor: !rascunho.emprestimoSabeDetalhesTecnicos
                          ? 'var(--color-primary-subtle)'
                          : 'var(--color-surface)',
                        borderColor: !rascunho.emprestimoSabeDetalhesTecnicos
                          ? 'var(--color-primary)'
                          : 'var(--color-border-strong)',
                      }}
                    >
                      Não tenho agora — informar depois
                    </button>
                    <button
                      type="button"
                      aria-pressed={rascunho.emprestimoSabeDetalhesTecnicos}
                      onClick={() =>
                        setRascunho((p) => ({ ...p, emprestimoSabeDetalhesTecnicos: true }))
                      }
                      className="min-h-[46px] px-3 py-2 rounded-xl text-xs font-semibold border text-left"
                      style={{
                        backgroundColor: rascunho.emprestimoSabeDetalhesTecnicos
                          ? 'var(--color-primary-subtle)'
                          : 'var(--color-surface)',
                        borderColor: rascunho.emprestimoSabeDetalhesTecnicos
                          ? 'var(--color-primary)'
                          : 'var(--color-border-strong)',
                      }}
                    >
                      Sim, quero preencher o que eu souber
                    </button>
                  </div>

                  {rascunho.emprestimoSabeDetalhesTecnicos && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <MoneyInput
                        label="Saldo de quitação (DDC)"
                        value={empSaldoStr}
                        onChange={(raw, c) => {
                          setEmpSaldoStr(raw);
                          setRascunho((p) => ({
                            ...p,
                            emprestimoSaldoQuitacaoCentavos: c !== null && c > 0 ? c : null,
                          }));
                        }}
                        placeholder="Opcional"
                      />
                      <div>
                        <label htmlFor="emp-juros" className="block text-xs font-semibold mb-1">
                          Juros (% ao mês)
                        </label>
                        <input
                          id="emp-juros"
                          type="text"
                          inputMode="decimal"
                          value={empJurosStr}
                          onChange={(e) => {
                            setEmpJurosStr(e.target.value);
                            const n = parsePercentualBR(e.target.value);
                            setRascunho((p) => ({
                              ...p,
                              emprestimoJurosMensaisBp:
                                n !== null && n >= 0 ? Math.min(10000, Math.round(n * 100)) : null,
                            }));
                          }}
                          placeholder="Ex.: 1,80"
                          className="input-field text-sm"
                        />
                      </div>
                      <div>
                        <label htmlFor="emp-cet" className="block text-xs font-semibold mb-1">
                          CET (% ao ano)
                        </label>
                        <input
                          id="emp-cet"
                          type="text"
                          inputMode="decimal"
                          value={empCetStr}
                          onChange={(e) => {
                            setEmpCetStr(e.target.value);
                            const n = parsePercentualBR(e.target.value);
                            setRascunho((p) => ({
                              ...p,
                              emprestimoCetAnualBp:
                                n !== null && n >= 0 ? Math.min(1000000, Math.round(n * 100)) : null,
                            }));
                          }}
                          placeholder="Ex.: 24,00"
                          className="input-field text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ================= STEP 7: RESERVA E GASTOS ANUAIS ================= */}
        {passoAtual.id === 'reserva' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <PiggyBank className="w-3.5 h-3.5" />
                Reserva e gastos anuais (opcional)
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Você já tem algum dinheiro guardado ou gastos anuais grandes (como IPVA)?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Separamos sua reserva de emergência do dinheiro do dia a dia para você ver sua real
                segurança. Tudo aqui é opcional.
              </p>
            </div>

            {/* Reserve */}
            <Card padding="md" className="space-y-3.5">
              <p className="text-sm font-bold">Dinheiro guardado (reserva separada)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="radiogroup" aria-label="Reserva separada">
                <ChoiceCard
                  selected={!rascunho.temReservaSeparada}
                  onClick={() => {
                    setReservaStr('');
                    setRascunho((p) => ({
                      ...p,
                      temReservaSeparada: false,
                      valorReservaSeparadaCentavos: 0,
                    }));
                  }}
                  title="Ainda não tenho reserva (R$ 0)"
                  description="Quero começar a montar minha reserva aos poucos."
                />
                <ChoiceCard
                  selected={rascunho.temReservaSeparada}
                  onClick={() => {
                    const parsed = parseBRLParaCentavos(reservaStr);
                    setRascunho((p) => ({
                      ...p,
                      temReservaSeparada: true,
                      valorReservaSeparadaCentavos:
                        parsed !== null && parsed > 0 ? parsed : p.valorReservaSeparadaCentavos,
                    }));
                  }}
                  title="Sim, já tenho valor guardado"
                  description="Poupança, CDB, caixinha ou Tesouro Selic."
                />
              </div>

              {rascunho.temReservaSeparada && (
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <MoneyInput
                    label="Quanto você tem guardado hoje?"
                    value={reservaStr}
                    onChange={(raw, c) => {
                      setReservaStr(raw);
                      setRascunho((p) => ({
                        ...p,
                        valorReservaSeparadaCentavos: Math.max(0, c ?? 0),
                      }));
                    }}
                    placeholder="Ex.: 1.500,00"
                  />
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold">
                      Se precisar hoje, em quanto tempo consegue resgatar?
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {[
                        { id: 'imediata' as const, label: 'Na hora / mesmo dia' },
                        { id: 'alguns_dias' as const, label: 'Demora alguns dias' },
                        { id: 'nao_sei' as const, label: 'Não sei o prazo' },
                      ].map((liq) => (
                        <button
                          key={liq.id}
                          type="button"
                          aria-pressed={rascunho.liquidezReserva === liq.id}
                          onClick={() =>
                            setRascunho((p) => ({
                              ...p,
                              liquidezReserva: liq.id,
                              prazoResgateDiasReserva:
                                liq.id === 'imediata' ? 0 : liq.id === 'alguns_dias' ? 5 : null,
                            }))
                          }
                          className="min-h-[40px] px-2.5 rounded-xl text-xs font-semibold border"
                          style={{
                            backgroundColor:
                              rascunho.liquidezReserva === liq.id
                                ? 'var(--color-primary-subtle)'
                                : 'var(--color-surface)',
                            borderColor:
                              rascunho.liquidezReserva === liq.id
                                ? 'var(--color-primary)'
                                : 'var(--color-border-strong)',
                          }}
                        >
                          {liq.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* First Reserve Target */}
              <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <p className="text-xs font-semibold">Meta inicial de reserva (primeiro degrau)</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'auto' as const, label: 'Sugestão automática' },
                    { id: '1000' as const, label: 'R$ 1.000' },
                    { id: '3000' as const, label: 'R$ 3.000' },
                    { id: 'outro' as const, label: 'Outro valor' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={metaReservaModo === opt.id}
                      onClick={() => {
                        setMetaReservaModo(opt.id);
                        const parsedOutro = parseBRLParaCentavos(metaReservaStr);
                        setRascunho((p) => ({
                          ...p,
                          metaInicialReservaCentavos:
                            opt.id === '1000'
                              ? 100000
                              : opt.id === '3000'
                                ? 300000
                                : opt.id === 'auto'
                                  ? null
                                  : parsedOutro !== null && parsedOutro > 0
                                    ? parsedOutro
                                    : p.metaInicialReservaCentavos,
                        }));
                      }}
                      className="min-h-[40px] px-2 rounded-xl text-xs font-semibold border"
                      style={{
                        backgroundColor:
                          metaReservaModo === opt.id
                            ? 'var(--color-primary-subtle)'
                            : 'var(--color-surface)',
                        borderColor:
                          metaReservaModo === opt.id
                            ? 'var(--color-primary)'
                            : 'var(--color-border-strong)',
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {metaReservaModo === 'outro' && (
                  <MoneyInput
                    label="Valor desejado para o primeiro degrau da reserva"
                    value={metaReservaStr}
                    onChange={(raw, c) => {
                      setMetaReservaStr(raw);
                      setRascunho((p) => ({
                        ...p,
                        metaInicialReservaCentavos: c !== null && c > 0 ? c : null,
                      }));
                    }}
                    placeholder="Ex.: 2.500,00"
                  />
                )}
              </div>
            </Card>

            {/* Annual Provisions */}
            <Card padding="md" className="space-y-3">
              <div>
                <p className="text-sm font-bold">Despesas anuais previstas (opcional)</p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                  Toque em alguma abaixo se quiser ir guardando aos poucos todo mês, ou avance sem
                  preencher.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {GASTOS_ANUAIS_SUGERIDOS.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => {
                      setProvNome(sug);
                      setProvCustoStr('');
                      setProvGuardStr('');
                      setProvData('');
                      setMostrarFormProv(true);
                    }}
                    className="min-h-[36px] px-3 rounded-full text-xs font-semibold border"
                    style={{
                      backgroundColor: 'var(--color-surface-subtle)',
                      borderColor: 'var(--color-border-strong)',
                    }}
                  >
                    + {sug}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setProvNome('');
                    setProvCustoStr('');
                    setProvGuardStr('');
                    setProvData('');
                    setMostrarFormProv(true);
                  }}
                  className="min-h-[36px] px-3 rounded-full text-xs font-semibold border"
                  style={{
                    backgroundColor: 'var(--color-primary-soft)',
                    borderColor: 'var(--color-primary-subtle)',
                    color: 'var(--color-primary)',
                  }}
                >
                  + Outro gasto anual
                </button>
              </div>

              {mostrarFormProv && (
                <div className="surface-subtle p-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="ent-prov-nome" className="block text-xs font-semibold mb-1">
                        Nome do gasto anual
                      </label>
                      <input
                        id="ent-prov-nome"
                        type="text"
                        value={provNome}
                        onChange={(e) => setProvNome(e.target.value)}
                        placeholder="Ex.: IPVA"
                        className="input-field text-sm"
                      />
                    </div>
                    <MoneyInput
                      label="Custo aproximado"
                      value={provCustoStr}
                      onChange={(raw) => setProvCustoStr(raw)}
                      placeholder="Ex.: 1.200,00"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <MoneyInput
                      label="Quanto já tem separado (opcional)"
                      value={provGuardStr}
                      onChange={(raw) => setProvGuardStr(raw)}
                      placeholder="0,00"
                    />
                    <div>
                      <label htmlFor="ent-prov-dt" className="block text-xs font-semibold mb-1">
                        Data de vencimento (pode deixar vazio)
                      </label>
                      <input
                        id="ent-prov-dt"
                        type="date"
                        value={provData}
                        onChange={(e) => setProvData(e.target.value)}
                        className="input-field text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMostrarFormProv(false)}
                      className="btn-base btn-sm btn-ghost"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const custo = parseBRLParaCentavos(provCustoStr);
                        if (!provNome.trim() || !custo || custo <= 0) return;
                        const guard = Math.max(0, parseBRLParaCentavos(provGuardStr) ?? 0);
                        setRascunho((p) => ({
                          ...p,
                          provisoes: [
                            ...p.provisoes,
                            {
                              id: `prov-${Date.now().toString(36)}`,
                              nome: provNome.trim(),
                              custoEsperadoCentavos: custo,
                              reservadoCentavos: guard,
                              dataVencimento: provData || null,
                            },
                          ],
                        }));
                        setMostrarFormProv(false);
                      }}
                      className="btn-base btn-sm btn-primary"
                    >
                      Incluir gasto anual
                    </button>
                  </div>
                </div>
              )}

              {rascunho.provisoes.length > 0 && (
                <div className="space-y-1.5">
                  {rascunho.provisoes.map((pr) => (
                    <div
                      key={pr.id}
                      className="surface-subtle px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span>
                        <strong>{pr.nome}</strong> • {formatBRL(pr.custoEsperadoCentavos, { privacidade })}
                        {pr.dataVencimento
                          ? ` • Vence ${formatarDataBR(pr.dataVencimento)}`
                          : ' • Data a informar'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRascunho((p) => ({
                            ...p,
                            provisoes: p.provisoes.filter((x) => x.id !== pr.id),
                          }))
                        }
                        aria-label={`Remover ${pr.nome}`}
                        className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg shrink-0"
                        style={{ color: 'var(--color-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* ================= STEP 8: REALIDADE, HÁBITOS E OBJETIVOS ================= */}
        {passoAtual.id === 'perfil_realidade' && (
          <RealityProfileStep
            value={rascunho.perfil}
            onChange={atualizarPerfil}
            mostrarEstabilidade={true}
          />
        )}

        {/* ================= STEP 9: ESTILO DO PAINEL ================= */}
        {passoAtual.id === 'estilo_painel' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{
                  backgroundColor: 'var(--color-primary-subtle)',
                  color: 'var(--color-primary)',
                }}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                Personalizar painel
              </div>
              <h1 className="font-display font-extrabold text-2xl leading-tight">
                Como você prefere ver o aplicativo no dia a dia?
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Você pode trocar de modo a qualquer momento em 1 toque.
              </p>
            </div>

            <div className="space-y-3" role="radiogroup" aria-label="Estilo do painel">
              <ChoiceCard
                selected={rascunho.modoAssistente}
                onClick={() => setRascunho((p) => ({ ...p, modoAssistente: true }))}
                title="Modo Assistente (Simples e Direto)"
                badge="Recomendado"
                description="Mostra em linguagem simples o que fazer agora, o que evitar e esconde gráficos técnicos até você querer abrir."
              />
              <ChoiceCard
                selected={!rascunho.modoAssistente}
                onClick={() => setRascunho((p) => ({ ...p, modoAssistente: false }))}
                title="Painel Completo"
                description="Abre diretamente todos os gráficos, tabelas comparativas e indicadores técnicos em todas as telas."
              />
            </div>

            <Card padding="md">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rascunho.criarMetasSuavesEconomia}
                  onChange={(e) =>
                    setRascunho((p) => ({ ...p, criarMetasSuavesEconomia: e.target.checked }))
                  }
                  className="mt-1 w-4 h-4 accent-[var(--color-primary)]"
                />
                <span>
                  <strong className="block text-sm">
                    Ativar metas suaves de economia (-10% em gastos flexíveis)
                  </strong>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Opcional: ajuda a visualizar quanto sobra no mês com pequenos ajustes nos gastos
                    não essenciais.
                  </span>
                </span>
              </label>
            </Card>
          </div>
        )}

        {/* ================= STEP 10: DIAGNÓSTICO E RESUMO FINAL ================= */}
        {passoAtual.id === 'resumo_final' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--color-success-bg)',
                  color: 'var(--color-success)',
                }}
              >
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight">
                Tudo pronto! Montamos o seu painel.
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Interpretamos a sua realidade financeira com base nas suas respostas. Veja abaixo
                seu diagnóstico imediato, o método recomendado e os primeiros passos para melhorar.
              </p>
            </div>

            {estadoPreview && (
              <InterviewDiagnosisSummary estado={estadoPreview} privacidade={privacidade} />
            )}

            <Card padding="md" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="surface-subtle p-3">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Renda mensal informada
                </p>
                <p className="font-display font-bold text-base mt-0.5 tabular-nums">
                  <MoneyText value={resumo.rendaMensalTotalCentavos} />
                </p>
              </div>
              <div className="surface-subtle p-3">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Gastos fora dos cartões
                </p>
                <p className="font-display font-bold text-base mt-0.5 tabular-nums">
                  <MoneyText value={resumo.gastosForaCartoesMensaisCentavos} />
                </p>
              </div>
              <div className="surface-subtle p-3 col-span-2 sm:col-span-1">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Cartões e empréstimo
                </p>
                <p className="font-display font-bold text-sm mt-0.5">
                  {resumo.quantidadeCartoes} cartão(ões) •{' '}
                  {resumo.temEmprestimo ? '1 empréstimo' : 'Sem empréstimo'}
                </p>
              </div>
            </Card>

            {resumo.itensInformarDepois.length > 0 && (
              <Card padding="md" className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                  Deixados para informar depois ({resumo.itensInformarDepois.length})
                </p>
                <ul className="space-y-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  {resumo.itensInformarDepois.map((it) => (
                    <li key={it}>• {it}</li>
                  ))}
                </ul>
                <p className="text-xs pt-1" style={{ color: 'var(--color-text-muted)' }}>
                  Nada trava seu uso: o aplicativo só vai avisar onde completar quando você tiver
                  esses dados em mãos.
                </p>
              </Card>
            )}

            <button
              type="button"
              onClick={handleBaixarCopiaJSON}
              className="btn-base btn-secondary w-full"
            >
              <Download className="w-4 h-4" />
              Salvar uma cópia em arquivo (.json) agora (opcional)
            </button>
          </div>
        )}
      </main>

      {/* Sticky Thumb-Zone Footer */}
      <footer
        className="fixed bottom-0 inset-x-0 z-20 border-t pb-safe"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="w-full max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <button type="button" onClick={voltar} className="btn-base btn-secondary min-w-[100px]">
            <ArrowLeft className="w-4 h-4" />
            {indice === 0 ? 'Voltar' : 'Anterior'}
          </button>
          <button
            type="button"
            disabled={salvando}
            onClick={avancar}
            className="btn-base btn-primary flex-1 sm:flex-initial sm:min-w-[220px]"
          >
            {passoAtual.id === 'boas_vindas'
              ? 'Começar entrevista'
              : passoAtual.id === 'resumo_final'
                ? 'Abrir meu painel agora'
                : 'Continuar'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </footer>

      <Modal
        open={modalConfirmarSair}
        onClose={() => setModalConfirmarSair(false)}
        title="Sair da entrevista agora?"
        subtitle="As respostas desta entrevista ainda não foram salvas no painel."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            Se você sair agora, os dados preenchidos até o passo {indice + 1} serão descartados.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalConfirmarSair(false)}
              className="btn-base btn-secondary"
            >
              Continuar entrevista
            </button>
            <button
              type="button"
              onClick={() => {
                setModalConfirmarSair(false);
                onCancelar();
              }}
              className="btn-base btn-danger"
            >
              Sair e descartar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
