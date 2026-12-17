import React, { Suspense, lazy, useState } from 'react';
import {
  ArrowRight,
  FlaskConical,
  Lock,
  MessageSquareText,
  Moon,
  ShieldCheck,
  Sun,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Badge, Card, MoneyInput } from '../components/ui/Primitives';
import type { Centavos } from '../domain/types';

const FullSetupInterviewPage = lazy(() =>
  import('./FullSetupInterviewPage').then((m) => ({ default: m.FullSetupInterviewPage })),
);

export const OnboardingPage: React.FC = () => {
  const {
    entrarModoDemo,
    iniciarDoZero,
    setModalImportacaoAberto,
    temaEfetivo,
    alternarTemaRapido,
  } = useApp();

  const [modoEntrevistaCompleta, setModoEntrevistaCompleta] = useState(false);
  const [modoZero, setModoZero] = useState(false);
  const [saldoStr, setSaldoStr] = useState('0,00');
  const [saldoCentavos, setSaldoCentavos] = useState<Centavos | null>(0);
  const [reservaStr, setReservaStr] = useState('0,00');
  const [reservaCentavos, setReservaCentavos] = useState<Centavos | null>(0);
  const [salarioStr, setSalarioStr] = useState('');
  const [salarioCentavos, setSalarioCentavos] = useState<Centavos | null>(0);
  const [diaSalario, setDiaSalario] = useState('');
  const [despesasStr, setDespesasStr] = useState('');
  const [despesasCentavos, setDespesasCentavos] = useState<Centavos | null>(0);
  const [nomeCartao, setNomeCartao] = useState('');
  const [faturaStr, setFaturaStr] = useState('');
  const [faturaCentavos, setFaturaCentavos] = useState<Centavos | null>(null);
  const [diaVencCartao, setDiaVencCartao] = useState('');
  const [salvandoZero, setSalvandoZero] = useState(false);
  const [erroZero, setErroZero] = useState<string | null>(null);

  const parseDiaOpcional = (raw: string): number | null => {
    const n = Number(raw);
    if (!raw.trim() || !Number.isInteger(n) || n < 1) return null;
    return Math.min(31, n);
  };

  const handleCriarZero = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvandoZero) return;
    if (
      (reservaStr.trim() && (reservaCentavos === null || reservaCentavos < 0)) ||
      (salarioStr.trim() && (salarioCentavos === null || salarioCentavos < 0)) ||
      (despesasStr.trim() && (despesasCentavos === null || despesasCentavos < 0)) ||
      (faturaStr.trim() && (faturaCentavos === null || faturaCentavos < 0))
    ) {
      setErroZero('Revise os valores destacados: informe apenas valores numéricos não negativos.');
      return;
    }
    setErroZero(null);
    setSalvandoZero(true);
    try {
      await iniciarDoZero({
        saldoSemLimiteCentavos: saldoCentavos ?? 0,
        reservaSeparadaCentavos: Math.max(0, reservaCentavos ?? 0),
        salarioLiquidoCentavos: Math.max(0, salarioCentavos ?? 0),
        diaCreditoSalario: parseDiaOpcional(diaSalario),
        despesasForaCartoesCentavos: Math.max(0, despesasCentavos ?? 0),
        nomeCartaoPrincipal: nomeCartao.trim() || undefined,
        faturaAtualCartaoCentavos: faturaCentavos,
        diaVencimentoCartao: parseDiaOpcional(diaVencCartao),
      });
    } finally {
      setSalvandoZero(false);
    }
  };

  if (modoEntrevistaCompleta) {
    return (
      <Suspense
        fallback={
          <div className="min-h-dvh flex items-center justify-center p-6">
            <div className="w-full max-w-md space-y-4">
              <div className="skeleton h-24 w-full rounded-2xl" />
              <div className="skeleton h-40 w-full rounded-2xl" />
            </div>
          </div>
        }
      >
        <FullSetupInterviewPage onCancelar={() => setModoEntrevistaCompleta(false)} />
      </Suspense>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Minimal Header */}
      <header className="w-full max-w-5xl mx-auto pt-safe-top">
        <div className="px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="w-9 h-9 rounded-xl" />
            <div>
              <p className="font-display font-bold text-lg leading-none">Prumo</p>
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Gestão e educação financeira pessoal
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={alternarTemaRapido}
            aria-label={temaEfetivo === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro'}
            className="btn-base btn-sm btn-secondary"
          >
            {temaEfetivo === 'escuro' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {temaEfetivo === 'escuro' ? 'Claro' : 'Escuro'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-12 pb-safe">
        {!modoZero ? (
          <div className="space-y-8 animate-enter">
            {/* Editorial Hero Card inspired by the Guide's petroleum-navy clarity */}
            <div
              className="rounded-3xl p-6 sm:p-8 lg:p-10 space-y-4 relative overflow-hidden"
              style={{
                background: 'linear-gradient(135deg, #0E2235 0%, #15364E 65%, #0D5D56 100%)',
                color: '#F8FAFC',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              <p
                className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1 rounded-full"
                style={{
                  backgroundColor: 'rgba(45, 212, 191, 0.16)',
                  color: '#5EEAD4',
                  border: '1px solid rgba(94, 234, 212, 0.28)',
                }}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                100% local no seu aparelho • Diagnóstico e plano personalizado
              </p>
              <h1 className="font-display font-extrabold text-2xl sm:text-4xl leading-tight max-w-3xl text-white">
                Clareza para decidir hoje, direção prática para equilibrar sua vida financeira.
              </h1>
              <p className="text-sm sm:text-base max-w-2xl leading-relaxed" style={{ color: '#CBD5E1' }}>
                Responda uma entrevista simples ou importe seu plano. O Prumo interpreta a sua
                realidade, aponta o método de orçamento ideal, projeta 13 semanas de caixa e monta
                seu plano de ação de 90 dias.
              </p>
            </div>

            {/* 3 Entry Actions (per Briefing) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Card interactive padding="lg" className="flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--color-primary-subtle)',
                      color: 'var(--color-primary)',
                    }}
                  >
                    <Upload className="w-5 h-5" />
                  </div>
                  <h2 className="font-display font-bold text-lg">Importar meu plano</h2>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    Envie seu arquivo JSON inicial ou backup salvo. Depois disso, o próprio
                    aplicativo faz perguntas simples de múltipla escolha e monta seu painel pronto.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalImportacaoAberto(true)}
                  className="btn-base btn-primary w-full"
                >
                  Importar arquivo JSON
                  <ArrowRight className="w-4 h-4" />
                </button>
              </Card>

              <Card
                interactive
                padding="lg"
                className="flex flex-col justify-between gap-5 border-2 border-[var(--color-primary)]"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center"
                      style={{
                        backgroundColor: 'var(--color-primary-subtle)',
                        color: 'var(--color-primary)',
                      }}
                    >
                      <MessageSquareText className="w-5 h-5" />
                    </div>
                    <Badge variant="positivo">Sem JSON • Recomendado</Badge>
                  </div>
                  <h2 className="font-display font-bold text-lg">Começar do zero</h2>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    Faça a <strong>entrevista guiada completa</strong> com perguntas simples sobre
                    saldos, renda, hábitos e objetivos. Ao final, você recebe o{' '}
                    <strong>diagnóstico da sua realidade</strong> e o que fazer para melhorar.
                  </p>
                </div>
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setModoEntrevistaCompleta(true)}
                    className="btn-base btn-primary w-full"
                  >
                    Fazer entrevista completa
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setModoZero(true)}
                    className="w-full text-xs font-medium py-1.5 underline"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    Prefere preencher formulário rápido de 1 página?
                  </button>
                </div>
              </Card>

              <Card interactive padding="lg" className="flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center"
                    style={{
                      backgroundColor: 'var(--color-info-bg)',
                      color: 'var(--color-info)',
                    }}
                  >
                    <FlaskConical className="w-5 h-5" />
                  </div>
                  <h2 className="font-display font-bold text-lg">Experimentar com dados fictícios</h2>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                    Explore todas as telas, simulações e gráficos em uma área de demonstração isolada.
                    Você pode sair a qualquer momento sem afetar sua base pessoal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void entrarModoDemo()}
                  className="btn-base btn-secondary w-full"
                >
                  Abrir demonstração
                </button>
              </Card>
            </div>

            {/* Trust & Privacy Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="surface-subtle p-4 flex items-start gap-3">
                <Lock className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
                <div>
                  <p className="font-semibold text-sm">Privacidade real</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    Não coletamos CPF, senha bancária nem número de cartão. Tudo fica no IndexedDB deste navegador.
                  </p>
                </div>
              </div>
              <div className="surface-subtle p-4 flex items-start gap-3">
                <WifiOff className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
                <div>
                  <p className="font-semibold text-sm">Funciona em modo avião</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    Após abrir uma vez, consultar, lançar gastos, simular dívidas e exportar funcionam sem internet.
                  </p>
                </div>
              </div>
              <div className="surface-subtle p-4 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
                <div>
                  <p className="font-semibold text-sm">Backup sob seu controle</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    Instalar como PWA não gera backup automático em nuvem. Exporte seu JSON periodicamente em Configurações.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <Card padding="lg" className="max-w-2xl mx-auto">
            <form onSubmit={handleCriarZero} className="space-y-5">
              <div>
                <h1 className="font-display font-bold text-2xl">Começar do zero</h1>
                <p className="text-sm mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                  Preencha o que você souber hoje. O que estiver em branco poderá ser informado depois sem travar sua previsão mensal.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <MoneyInput
                  label="Saldo bancário atual (sem cheque especial)"
                  value={saldoStr}
                  onChange={(raw, c) => {
                    setSaldoStr(raw);
                    setSaldoCentavos(c);
                  }}
                  allowNegative
                  helperText="Aceita valor negativo se estiver no cheque especial."
                />
                <MoneyInput
                  label="Reserva já separada (opcional)"
                  value={reservaStr}
                  onChange={(raw, c) => {
                    setReservaStr(raw);
                    setReservaCentavos(c);
                  }}
                  helperText="Dinheiro guardado fora da conta do dia a dia."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <MoneyInput
                  label="Salário líquido que cai em conta"
                  value={salarioStr}
                  onChange={(raw, c) => {
                    setSalarioStr(raw);
                    setSalarioCentavos(c);
                  }}
                  placeholder="Ex.: 3.500,00"
                />
                <div className="space-y-1.5">
                  <label htmlFor="z-dia-sal" className="block text-sm font-medium">
                    Dia habitual do crédito (opcional)
                  </label>
                  <input
                    id="z-dia-sal"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    enterKeyHint="done"
                    value={diaSalario}
                    onChange={(e) => setDiaSalario(e.target.value.replace(/\D/g, '').slice(0, 2))}
                    placeholder="Preencher depois"
                    className="input-field tabular-nums"
                  />
                </div>
              </div>

              <MoneyInput
                label="Estimativa mensal de despesas fora dos cartões"
                value={despesasStr}
                onChange={(raw, c) => {
                  setDespesasStr(raw);
                  setDespesasCentavos(c);
                }}
                placeholder="Ex.: 1.800,00"
                helperText="Contas da casa, mercado, transporte e outros gastos em Pix/débito."
              />

              <div className="surface-subtle p-4 space-y-3">
                <p className="text-sm font-semibold">Cartão de crédito principal (opcional — preencher depois)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="z-cartao" className="block text-xs font-medium">
                      Apelido do cartão
                    </label>
                    <input
                      id="z-cartao"
                      type="text"
                      value={nomeCartao}
                      onChange={(e) => setNomeCartao(e.target.value)}
                      placeholder="Ex.: Cartão Principal"
                      className="input-field text-sm"
                    />
                  </div>
                  <MoneyInput
                    label="Fatura atual (opcional)"
                    value={faturaStr}
                    onChange={(raw, c) => {
                      setFaturaStr(raw);
                      setFaturaCentavos(c);
                    }}
                    placeholder="0,00"
                  />
                  <div className="space-y-1">
                    <label htmlFor="z-venc-c" className="block text-xs font-medium">
                      Dia do vencimento
                    </label>
                    <input
                      id="z-venc-c"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      value={diaVencCartao}
                      onChange={(e) =>
                        setDiaVencCartao(e.target.value.replace(/\D/g, '').slice(0, 2))
                      }
                      placeholder="Depois"
                      className="input-field text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {erroZero && (
                <p className="text-xs font-medium" role="alert" style={{ color: 'var(--color-danger)' }}>
                  {erroZero}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={salvandoZero}
                  onClick={() => setModoZero(false)}
                  className="btn-base btn-secondary"
                >
                  Voltar
                </button>
                <button type="submit" disabled={salvandoZero} className="btn-base btn-primary">
                  {salvandoZero ? 'Criando painel...' : 'Criar meu painel'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </Card>
        )}
      </main>
    </div>
  );
};
