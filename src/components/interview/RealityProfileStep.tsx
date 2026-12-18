import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Compass,
  Shield,
  Sparkles,
  Target,
} from 'lucide-react';
import type {
  Centavos,
  EstabilidadeRenda,
  FocoFinanceiroPrincipal,
  HabitoDesafioFinanceiro,
} from '../../domain/types';
import { centavosParaInput, parseBRLParaCentavos } from '../../domain/money';
import { Badge, Card, MoneyInput } from '../ui/Primitives';

export interface RealityProfileDraft {
  focoPrincipal: FocoFinanceiroPrincipal;
  focosSelecionados?: FocoFinanceiroPrincipal[];
  estabilidadeRenda: EstabilidadeRenda;
  rendaMesFracoCentavos: Centavos | null;
  possuiDependentes: boolean;
  possuiSegundaRendaCasa: boolean;
  valorSegundaRendaCentavos: Centavos | null;
  habitoDesafio: HabitoDesafioFinanceiro;
  habitosSelecionados?: HabitoDesafioFinanceiro[];
  temGarantiaEmRisco: boolean;
  usaChequeEspecialOuRotativo: boolean;
  parcelasNaoCabemNaRenda: boolean;
  pisoCaixaDesejadoCentavos: Centavos;
  valorGatilhoImpulsoCentavos: Centavos | null;
  possuiInvestimentos: boolean;
  patrimonioInvestidoCentavos: Centavos | null;
}

interface RealityProfileStepProps {
  value: RealityProfileDraft;
  onChange: (patch: Partial<RealityProfileDraft>) => void;
  /** Optional: hide income stability selector if already clearly captured earlier */
  mostrarEstabilidade?: boolean;
  /** Render title as h3 when mounted inside a modal to preserve a single h1 per page */
  headingAs?: 'h1' | 'h3';
}

const FOCOS: Array<{
  id: FocoFinanceiroPrincipal;
  titulo: string;
  desc: string;
}> = [
  {
    id: 'fechar_mes',
    titulo: 'Fechar o mês no azul',
    desc: 'Sobrar dinheiro depois das contas e parar de viver no limite.',
  },
  {
    id: 'quitar_dividas',
    titulo: 'Sair de dívidas e juros caros',
    desc: 'Estancar cheque especial, rotativo ou reduzir parcelas de empréstimos.',
  },
  {
    id: 'organizar_datas',
    titulo: 'Parar de ficar negativo no meio do mês',
    desc: 'Alinhar datas de vencimento das contas e cartões com os dias de entrada.',
  },
  {
    id: 'renda_irregular',
    titulo: 'Organizar renda variável ou negócio',
    desc: 'Planejar retiradas que resistam aos meses mais fracos.',
  },
  {
    id: 'construir_reserva',
    titulo: 'Montar reserva e contas anuais',
    desc: 'Separar IPVA/IPTU e formar uma reserva segura para imprevistos.',
  },
  {
    id: 'investir_patrimonio',
    titulo: 'Investir com método e longo prazo',
    desc: 'Comparar ganho líquido real, definir metas e proteger o patrimônio.',
  },
];

const HABITOS: Array<{
  id: HabitoDesafioFinanceiro;
  titulo: string;
  desc: string;
  metodoDica: string;
}> = [
  {
    id: 'sem_destino',
    titulo: 'O dinheiro cai e some sem destino claro',
    desc: 'Pequenos gastos ao longo do mês consomem a sobra antes de guardar.',
    metodoDica: 'Orçamento Base Zero',
  },
  {
    id: 'estouro_categoria',
    titulo: '1 ou 2 categorias sempre estouram o limite',
    desc: 'Mercado, delivery ou lazer passam do combinado quase todo mês.',
    metodoDica: 'Envelopes',
  },
  {
    id: 'esquecimento',
    titulo: 'Esqueço datas de vencimento ou de separar dinheiro',
    desc: 'Acabo pagando juros/multa ou esquecendo contas anuais.',
    metodoDica: 'Lembretes com valor e motivo',
  },
  {
    id: 'impulso',
    titulo: 'Compras por impulso no cartão ou Pix',
    desc: 'Decisões rápidas em apps/lojas que pesam nas faturas seguintes.',
    metodoDica: 'Regra de espera 24h / 7 dias',
  },
  {
    id: 'desmotivacao',
    titulo: 'Perco motivação ao pagar dívidas longas',
    desc: 'Parece que o saldo devedor nunca diminui.',
    metodoDica: 'Mapa principal vs juros',
  },
  {
    id: 'controle_ok',
    titulo: 'Tenho boa disciplina e quero otimizar',
    desc: 'Contas em dia; quero automatizar aportes e reduzir custos.',
    metodoDica: 'Poupança automática',
  },
];

const PISOS_SUGERIDOS: Array<{ valor: Centavos; rotulo: string }> = [
  { valor: 0, rotulo: 'R$ 0' },
  { valor: 30000, rotulo: 'R$ 300' },
  { valor: 50000, rotulo: 'R$ 500' },
  { valor: 100000, rotulo: 'R$ 1.000' },
];

export const RealityProfileStep: React.FC<RealityProfileStepProps> = ({
  value,
  onChange,
  mostrarEstabilidade = true,
  headingAs = 'h1',
}) => {
  const [mesFracoStr, setMesFracoStr] = useState(() =>
    value.rendaMesFracoCentavos ? centavosParaInput(value.rendaMesFracoCentavos) : '',
  );
  const [segundaRendaStr, setSegundaRendaStr] = useState(() =>
    value.valorSegundaRendaCentavos ? centavosParaInput(value.valorSegundaRendaCentavos) : '',
  );
  const [pisoOutroAtivo, setPisoOutroAtivo] = useState(
    () => !PISOS_SUGERIDOS.some((p) => p.valor === value.pisoCaixaDesejadoCentavos),
  );
  const [pisoOutroStr, setPisoOutroStr] = useState(() =>
    value.pisoCaixaDesejadoCentavos > 0 ? centavosParaInput(value.pisoCaixaDesejadoCentavos) : '',
  );
  const [gatilhoImpulsoStr, setGatilhoImpulsoStr] = useState(() =>
    centavosParaInput(value.valorGatilhoImpulsoCentavos ?? 15000),
  );
  const [investStr, setInvestStr] = useState(() =>
    value.patrimonioInvestidoCentavos ? centavosParaInput(value.patrimonioInvestidoCentavos) : '',
  );
  const [avisoMinFoco, setAvisoMinFoco] = useState(false);
  const [avisoMinHabito, setAvisoMinHabito] = useState(false);

  const HeadingTag = headingAs;

  const focosAtivos: FocoFinanceiroPrincipal[] =
    value.focosSelecionados && value.focosSelecionados.length > 0
      ? Array.from(new Set(value.focosSelecionados))
      : [value.focoPrincipal];

  const habitosAtivos: HabitoDesafioFinanceiro[] =
    value.habitosSelecionados && value.habitosSelecionados.length > 0
      ? Array.from(new Set(value.habitosSelecionados))
      : [value.habitoDesafio];

  const alternarFoco = (id: FocoFinanceiroPrincipal) => {
    const jaMarcado = focosAtivos.includes(id);
    if (jaMarcado) {
      if (focosAtivos.length <= 1) {
        setAvisoMinFoco(true);
        return;
      }
      setAvisoMinFoco(false);
      const prox = focosAtivos.filter((f) => f !== id);
      onChange({ focosSelecionados: prox, focoPrincipal: prox[0] });
    } else {
      setAvisoMinFoco(false);
      const prox = [...focosAtivos, id];
      onChange({ focosSelecionados: prox, focoPrincipal: prox[0] });
    }
  };

  const alternarHabito = (id: HabitoDesafioFinanceiro) => {
    // 'controle_ok' is mutually exclusive with active behavioral challenges
    if (id === 'controle_ok') {
      if (habitosAtivos.length === 1 && habitosAtivos[0] === 'controle_ok') {
        setAvisoMinHabito(true);
        return;
      }
      setAvisoMinHabito(false);
      onChange({ habitosSelecionados: ['controle_ok'], habitoDesafio: 'controle_ok' });
      return;
    }

    const semControleOk = habitosAtivos.filter((h) => h !== 'controle_ok');
    const jaMarcado = semControleOk.includes(id);
    if (jaMarcado) {
      if (semControleOk.length <= 1) {
        setAvisoMinHabito(true);
        return;
      }
      setAvisoMinHabito(false);
      const prox = semControleOk.filter((h) => h !== id);
      onChange({ habitosSelecionados: prox, habitoDesafio: prox[0] });
    } else {
      setAvisoMinHabito(false);
      const prox = [...semControleOk, id];
      onChange({ habitosSelecionados: prox, habitoDesafio: prox[0] });
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
          style={{
            backgroundColor: 'var(--color-primary-subtle)',
            color: 'var(--color-primary)',
          }}
        >
          <Compass className="w-3.5 h-3.5" />
          Diagnóstico da sua realidade
        </div>
        <HeadingTag className="font-display font-extrabold text-2xl leading-tight">
          Para te orientar melhor: qual é o seu momento hoje?
        </HeadingTag>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
          Com estas respostas rápidas, o sistema cruza seus números com o método de organização,
          reserva ideal e plano de ação de 90 dias sob medida para você.
        </p>
      </div>

      {/* 1. Primary & Secondary Goals (Multi-Select) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold flex items-center gap-1.5">
            <Target className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
            1. Quais são os seus objetivos agora?
          </p>
          <div className="flex items-center gap-1.5">
            <span
              className="text-[11px]"
              style={{ color: avisoMinFoco ? 'var(--color-warning)' : 'var(--color-text-muted)' }}
            >
              {avisoMinFoco
                ? 'Marque outra opção antes de desmarcar esta'
                : 'Pode marcar mais de um (mín. 1)'}
            </span>
            {focosAtivos.length >= 2 && (
              <Badge variant="info">{focosAtivos.length} selecionados</Badge>
            )}
          </div>
        </div>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          role="group"
          aria-label="Objetivos financeiros"
        >
          {FOCOS.map((item) => {
            const ativo = focosAtivos.includes(item.id);
            const ehPrincipal = focosAtivos.length >= 2 && focosAtivos[0] === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={ativo}
                onClick={() => alternarFoco(item.id)}
                className="text-left rounded-2xl p-3.5 border-2 transition-colors flex items-start gap-2.5 min-h-[72px]"
                style={{
                  backgroundColor: ativo ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                  borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                }}
              >
                <span
                  className="w-5 h-5 rounded-md shrink-0 mt-0.5 flex items-center justify-center border-2"
                  style={{
                    backgroundColor: ativo ? 'var(--color-primary)' : 'transparent',
                    borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                    color: 'var(--color-on-primary)',
                  }}
                  aria-hidden="true"
                >
                  {ativo && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-1.5">
                    <strong className="text-sm leading-snug">{item.titulo}</strong>
                    {ehPrincipal && <Badge variant="info">Principal</Badge>}
                  </span>
                  <span
                    className="block text-xs mt-0.5 leading-snug"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {item.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Behavioral Habit Challenges (Multi-Select — PDF p. 05 & p. 11) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
            2. O que mais costuma atrapalhar seu controle no dia a dia?
          </p>
          <div className="flex items-center gap-1.5">
            <span
              className="text-[11px]"
              style={{ color: avisoMinHabito ? 'var(--color-warning)' : 'var(--color-text-muted)' }}
            >
              {avisoMinHabito
                ? 'Marque outra opção antes de desmarcar esta'
                : 'Pode marcar mais de um (mín. 1)'}
            </span>
            {habitosAtivos.length >= 2 && (
              <Badge variant="info">{habitosAtivos.length} selecionados</Badge>
            )}
          </div>
        </div>
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          role="group"
          aria-label="Hábitos desafiadores"
        >
          {HABITOS.map((h) => {
            const ativo = habitosAtivos.includes(h.id);
            const ehPrincipal = habitosAtivos.length >= 2 && habitosAtivos[0] === h.id;
            return (
              <button
                key={h.id}
                type="button"
                role="checkbox"
                aria-checked={ativo}
                onClick={() => alternarHabito(h.id)}
                className="text-left rounded-2xl p-3.5 border-2 transition-colors flex items-start gap-2.5"
                style={{
                  backgroundColor: ativo ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                  borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                }}
              >
                <span
                  className="w-5 h-5 rounded-md shrink-0 mt-0.5 flex items-center justify-center border-2"
                  style={{
                    backgroundColor: ativo ? 'var(--color-primary)' : 'transparent',
                    borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                    color: 'var(--color-on-primary)',
                  }}
                  aria-hidden="true"
                >
                  {ativo && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span className="min-w-0 flex-1 block space-y-1.5">
                  <span className="flex flex-wrap items-start justify-between gap-1.5">
                    <strong className="text-sm leading-snug">{h.titulo}</strong>
                    <span className="inline-flex flex-wrap items-center gap-1">
                      {ehPrincipal && <Badge variant="info">Principal</Badge>}
                      {ativo && <Badge variant="positivo">{h.metodoDica}</Badge>}
                    </span>
                  </span>
                  <span
                    className="block text-xs leading-snug"
                    style={{ color: 'var(--color-text-secondary)' }}
                  >
                    {h.desc}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {habitosAtivos.includes('impulso') && (
          <div className="surface-subtle p-3">
            <MoneyInput
              label="A partir de qual valor você quer ativar o lembrete de pausa (24h)? (opcional)"
              value={gatilhoImpulsoStr}
              onChange={(raw, c) => {
                setGatilhoImpulsoStr(raw);
                onChange({
                  valorGatilhoImpulsoCentavos: c !== null && c > 0 ? c : 15000,
                });
              }}
              placeholder="Ex.: 150,00"
              helperText="Usamos esse valor como referência na tela Posso Comprar? para sugerir pausa antes de compras por impulso."
            />
          </div>
        )}
      </div>

      {/* 3. Stability, Protection & Cash Floor (PDF pp. 06, 09, 10) */}
      <Card padding="md" className="space-y-4">
        <p className="text-sm font-bold flex items-center gap-1.5">
          <Shield className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
          3. Estabilidade, proteção da casa e margem de segurança
        </p>

        {mostrarEstabilidade && (
          <div className="space-y-2">
            <p className="text-xs font-semibold">Como é a estabilidade da sua renda?</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'estavel' as const, label: 'Fixa / estável' },
                { id: 'mista' as const, label: 'Fixa + variável' },
                { id: 'variavel' as const, label: 'Variável / autônomo' },
                { id: 'negocio_proprio' as const, label: 'Pequeno negócio' },
              ].map((op) => {
                const ativo = value.estabilidadeRenda === op.id;
                return (
                  <button
                    key={op.id}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => {
                      if (op.id === 'estavel') {
                        setMesFracoStr('');
                        onChange({ estabilidadeRenda: op.id, rendaMesFracoCentavos: null });
                      } else {
                        const parsed = parseBRLParaCentavos(mesFracoStr);
                        onChange({
                          estabilidadeRenda: op.id,
                          rendaMesFracoCentavos: parsed !== null && parsed > 0 ? parsed : value.rendaMesFracoCentavos,
                        });
                      }
                    }}
                    className="min-h-[42px] px-2.5 rounded-xl text-xs font-semibold border-2 transition-colors"
                    style={{
                      backgroundColor: ativo
                        ? 'var(--color-primary-subtle)'
                        : 'var(--color-surface)',
                      borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                      color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                    }}
                  >
                    {op.label}
                  </button>
                );
              })}
            </div>

            {(value.estabilidadeRenda === 'variavel' ||
              value.estabilidadeRenda === 'negocio_proprio' ||
              value.estabilidadeRenda === 'mista') && (
              <div className="surface-subtle p-3">
                <MoneyInput
                  label="Em um mês fraco, quanto costuma entrar líquido? (opcional)"
                  value={mesFracoStr}
                  onChange={(raw, c) => {
                    setMesFracoStr(raw);
                    onChange({ rendaMesFracoCentavos: c !== null && c > 0 ? c : null });
                  }}
                  placeholder="Ex.: 2.700,00"
                  helperText="Usamos esse valor como referência conservadora (1º quartil) para que suas contas fixas caibam mesmo nos meses mais baixos."
                />
              </div>
            )}
          </div>
        )}

        {/* Dependents & Second Household Income */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="surface-subtle p-3 space-y-2" role="group" aria-label="Possui dependentes financeiros">
            <p className="text-xs font-semibold">Você tem dependentes financeiros?</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { v: false, label: 'Não' },
                { v: true, label: 'Sim' },
              ].map((op) => (
                <button
                  key={String(op.v)}
                  type="button"
                  aria-pressed={value.possuiDependentes === op.v}
                  onClick={() => onChange({ possuiDependentes: op.v })}
                  className="min-h-[40px] rounded-xl text-xs font-semibold border transition-colors"
                  style={{
                    backgroundColor:
                      value.possuiDependentes === op.v
                        ? 'var(--color-primary-subtle)'
                        : 'var(--color-surface)',
                    borderColor:
                      value.possuiDependentes === op.v
                        ? 'var(--color-primary)'
                        : 'var(--color-border-strong)',
                    color:
                      value.possuiDependentes === op.v
                        ? 'var(--color-primary)'
                        : 'var(--color-text)',
                  }}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>

          <div className="surface-subtle p-3 space-y-2" role="group" aria-label="Existe outra renda na casa">
            <p className="text-xs font-semibold">Existe outra renda na casa?</p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { v: false, label: 'Não' },
                { v: true, label: 'Sim' },
              ].map((op) => (
                <button
                  key={String(op.v)}
                  type="button"
                  aria-pressed={value.possuiSegundaRendaCasa === op.v}
                  onClick={() => {
                    if (!op.v) {
                      setSegundaRendaStr('');
                      onChange({
                        possuiSegundaRendaCasa: false,
                        valorSegundaRendaCentavos: null,
                      });
                    } else {
                      const parsed = parseBRLParaCentavos(segundaRendaStr);
                      onChange({
                        possuiSegundaRendaCasa: true,
                        valorSegundaRendaCentavos:
                          parsed !== null && parsed > 0 ? parsed : value.valorSegundaRendaCentavos,
                      });
                    }
                  }}
                  className="min-h-[40px] rounded-xl text-xs font-semibold border transition-colors"
                  style={{
                    backgroundColor:
                      value.possuiSegundaRendaCasa === op.v
                        ? 'var(--color-primary-subtle)'
                        : 'var(--color-surface)',
                    borderColor:
                      value.possuiSegundaRendaCasa === op.v
                        ? 'var(--color-primary)'
                        : 'var(--color-border-strong)',
                    color:
                      value.possuiSegundaRendaCasa === op.v
                        ? 'var(--color-primary)'
                        : 'var(--color-text)',
                  }}
                >
                  {op.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {value.possuiSegundaRendaCasa && (
          <MoneyInput
            label="Valor aproximado dessa segunda renda que continuaria disponível (opcional)"
            value={segundaRendaStr}
            onChange={(raw, c) => {
              setSegundaRendaStr(raw);
              onChange({ valorSegundaRendaCentavos: c !== null && c > 0 ? c : null });
            }}
            placeholder="Ex.: 1.200,00"
            helperText="Ajuda a calibrar o tamanho exato da sua reserva de emergência."
          />
        )}

        {/* Minimum Cash Floor for 13-week forecast (PDF p. 06 & p. 51) */}
        <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
          <p className="text-xs font-semibold">
            Qual piso mínimo de tranquilidade você quer manter na conta corrente?
          </p>
          <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
            Na previsão de 13 semanas, o aplicativo te avisa o dia exato em que o saldo cairia abaixo
            desse piso.
          </p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {PISOS_SUGERIDOS.map((p) => {
              const ativo = !pisoOutroAtivo && value.pisoCaixaDesejadoCentavos === p.valor;
              return (
                <button
                  key={p.valor}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => {
                    setPisoOutroAtivo(false);
                    onChange({ pisoCaixaDesejadoCentavos: p.valor });
                  }}
                  className="min-h-[40px] px-2 rounded-xl text-xs font-semibold border tabular-nums"
                  style={{
                    backgroundColor: ativo ? 'var(--color-primary-subtle)' : 'var(--color-surface)',
                    borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                    color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                  }}
                >
                  {p.rotulo}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={pisoOutroAtivo}
              onClick={() => {
                setPisoOutroAtivo(true);
                const parsed = parseBRLParaCentavos(pisoOutroStr);
                if (parsed !== null && parsed >= 0) {
                  onChange({ pisoCaixaDesejadoCentavos: parsed });
                } else {
                  setPisoOutroStr(
                    value.pisoCaixaDesejadoCentavos > 0
                      ? centavosParaInput(value.pisoCaixaDesejadoCentavos)
                      : '',
                  );
                }
              }}
              className="min-h-[40px] px-2 rounded-xl text-xs font-semibold border"
              style={{
                backgroundColor: pisoOutroAtivo
                  ? 'var(--color-primary-subtle)'
                  : 'var(--color-surface)',
                borderColor: pisoOutroAtivo
                  ? 'var(--color-primary)'
                  : 'var(--color-border-strong)',
                color: pisoOutroAtivo ? 'var(--color-primary)' : 'var(--color-text)',
              }}
            >
              Outro
            </button>
          </div>
          {pisoOutroAtivo && (
            <MoneyInput
              label="Piso desejado em conta corrente (R$)"
              value={pisoOutroStr}
              onChange={(raw, c) => {
                setPisoOutroStr(raw);
                onChange({ pisoCaixaDesejadoCentavos: Math.max(0, c ?? 0) });
              }}
              placeholder="Ex.: 800,00"
            />
          )}
        </div>

        {/* Immediate Critical Risk Signals (PDF pp. 12, 13, 19) */}
        <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
          <p className="text-xs font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--color-warning)' }} />
            Alguma dessas situações acontece hoje? (marque só se aplicar)
          </p>
          <div className="space-y-2">
            {[
              {
                key: 'usaChequeEspecialOuRotativo' as const,
                label: 'Uso rotativo do cartão de crédito ou cheque especial com frequência',
              },
              {
                key: 'parcelasNaoCabemNaRenda' as const,
                label: 'A soma das parcelas de dívidas já não cabe na minha renda mensal',
              },
              {
                key: 'temGarantiaEmRisco' as const,
                label: 'Há risco de atraso em moradia, veículo em garantia ou serviço essencial',
              },
              {
                key: 'possuiInvestimentos' as const,
                label: 'Já possuo outros investimentos além da reserva de emergência',
              },
            ].map((chk) => (
              <label
                key={chk.key}
                className="flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs sm:text-sm"
                style={{
                  backgroundColor: value[chk.key]
                    ? 'var(--color-primary-soft)'
                    : 'var(--color-surface-subtle)',
                  borderColor: value[chk.key] ? 'var(--color-primary)' : 'var(--color-border)',
                }}
              >
                <input
                  type="checkbox"
                  checked={value[chk.key]}
                  onChange={(e) => {
                    const marcado = e.target.checked;
                    if (chk.key === 'possuiInvestimentos') {
                      if (!marcado) {
                        setInvestStr('');
                        onChange({ possuiInvestimentos: false, patrimonioInvestidoCentavos: null });
                      } else {
                        const parsed = parseBRLParaCentavos(investStr);
                        onChange({
                          possuiInvestimentos: true,
                          patrimonioInvestidoCentavos:
                            parsed !== null && parsed > 0 ? parsed : value.patrimonioInvestidoCentavos,
                        });
                      }
                    } else {
                      onChange({ [chk.key]: marcado });
                    }
                  }}
                  className="mt-0.5 w-4 h-4 accent-[var(--color-primary)] shrink-0"
                />
                <span className="leading-snug">{chk.label}</span>
              </label>
            ))}
          </div>

          {value.possuiInvestimentos && (
            <MoneyInput
              label="Valor aproximado já investido fora da reserva (opcional)"
              value={investStr}
              onChange={(raw, c) => {
                setInvestStr(raw);
                onChange({ patrimonioInvestidoCentavos: c !== null && c > 0 ? c : null });
              }}
              placeholder="Ex.: 15.000,00"
              helperText="Usado apenas para compor seu retrato patrimonial e orientações de diversificação."
            />
          )}
        </div>
      </Card>
    </div>
  );
};
