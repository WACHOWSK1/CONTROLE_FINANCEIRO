import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, CheckCircle2, CreditCard, Scale, Utensils } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { Modal, MoneyInput, MoneyText, Badge } from '../ui/Primitives';
import {
  calcularEnvelopeSemanal,
  calcularPrevisaoMensal,
  calcularSaldosContas,
  diasRestantesNoMes,
} from '../../domain/cashflow';
import { calcularFaturaMes } from '../../domain/cards';
import {
  concluirRevisaoSemanal,
  gerarICSRevisaoSemanal,
  registrarAjusteConciliacaoBancaria,
} from '../../domain/actions';
import { centavosParaInput, formatBRL } from '../../domain/money';
import {
  compararDatas,
  diasNoMes,
  parsearCompetencia,
  primeiroDiaDoMes,
} from '../../domain/date';
import type { Centavos } from '../../domain/types';

export const WeeklyReviewModal: React.FC = () => {
  const {
    estado,
    modalRevisaoAberto,
    setModalRevisaoAberto,
    competenciaSelecionada,
    atualizarEstado,
    notificar,
    privacidade,
  } = useApp();

  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);
  const [passo, setPasso] = useState<1 | 2 | 3>(1);
  const [saldoBancoStr, setSaldoBancoStr] = useState(() =>
    centavosParaInput(saldos.saldoOperacionalRealCentavos),
  );
  const [saldoBancoCentavos, setSaldoBancoCentavos] = useState<Centavos | null>(
    saldos.saldoOperacionalRealCentavos,
  );
  const [motivoAjuste, setMotivoAjuste] = useState('');
  const [faturasConferidas, setFaturasConferidas] = useState(false);
  const [acaoSemana, setAcaoSemana] = useState(
    'Conferir vencimentos dos próximos 7 dias e manter gastos dentro do planejado',
  );
  const [salvando, setSalvando] = useState(false);

  // Reset wizard ONLY when transitioning closed -> open (never wipe step/checklist on balance updates!)
  const abertoAntesRef = useRef(false);
  useEffect(() => {
    if (!modalRevisaoAberto) {
      abertoAntesRef.current = false;
      return;
    }
    if (!abertoAntesRef.current) {
      abertoAntesRef.current = true;
      setPasso(1);
      setSaldoBancoStr(centavosParaInput(saldos.saldoOperacionalRealCentavos));
      setSaldoBancoCentavos(saldos.saldoOperacionalRealCentavos);
      setMotivoAjuste('');
      setFaturasConferidas(false);
      setAcaoSemana('Conferir vencimentos dos próximos 7 dias e manter gastos dentro do planejado');
      setSalvando(false);
    }
  }, [modalRevisaoAberto, saldos.saldoOperacionalRealCentavos]);

  const diferenca =
    saldoBancoCentavos !== null ? saldoBancoCentavos - saldos.saldoOperacionalRealCentavos : 0;

  const faturasMes = useMemo(
    () =>
      estado.cartoes.map((c) =>
        calcularFaturaMes(c, competenciaSelecionada, {
          hipotese: estado.planejamento.hipoteseFaturaNoCalendario,
        }),
      ),
    [estado.cartoes, competenciaSelecionada, estado.planejamento.hipoteseFaturaNoCalendario],
  );

  const previsaoMes = useMemo(
    () => calcularPrevisaoMensal(estado, competenciaSelecionada, 0),
    [estado, competenciaSelecionada],
  );

  const catFlexivel = previsaoMes.categoriasDetalhe.find((c) => c.flexivelSemanal) ?? null;

  const envelopeAlim = useMemo(() => {
    if (!catFlexivel) return null;
    const cicloFuturo =
      compararDatas(estado.dataReferenciaHoje, primeiroDiaDoMes(competenciaSelecionada)) < 0;
    if (cicloFuturo) {
      const { ano, mes } = parsearCompetencia(competenciaSelecionada);
      return calcularEnvelopeSemanal(
        catFlexivel.restanteCentavos,
        diasNoMes(ano, mes),
        catFlexivel.restanteCentavos,
      );
    }
    const dias = diasRestantesNoMes(estado.dataReferenciaHoje, competenciaSelecionada);
    return calcularEnvelopeSemanal(
      catFlexivel.restanteCentavos,
      dias,
      Math.max(0, saldos.saldoOperacionalRealCentavos),
    );
  }, [catFlexivel, estado.dataReferenciaHoje, competenciaSelecionada, saldos.saldoOperacionalRealCentavos]);

  const baixarICS = () => {
    const ics = gerarICSRevisaoSemanal(
      estado.preferencias.lembreteSemanalDia,
      estado.preferencias.lembreteSemanalHora,
    );
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prumo-rotina-semanal.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notificar({
      tipo: 'sucesso',
      titulo: 'Lembrete .ics baixado',
      descricao: 'Importe o arquivo no calendário do aparelho. O título é neutro e não expõe valores.',
    });
  };

  const handleConciliarAjuste = async () => {
    if (diferenca === 0 || salvando) return;
    const contaPrincipal =
      estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
      estado.contas[0]?.id ??
      'principal';
    setSalvando(true);
    try {
      const ok = await atualizarEstado(
        (atual) =>
          registrarAjusteConciliacaoBancaria(
            atual,
            contaPrincipal,
            diferenca,
            atual.dataReferenciaHoje,
            motivoAjuste || 'Conferência na revisão semanal',
          ),
        {
          permitirDesfazer: true,
          toast: {
            tipo: 'sucesso',
            titulo: 'Ajuste de conciliação registrado',
            descricao: `Diferença de ${formatBRL(diferenca, { mostrarSinal: true })} registrada preservando o histórico anterior.`,
          },
        },
      );
      if (ok) setMotivoAjuste('');
    } finally {
      setSalvando(false);
    }
  };

  const handleFinalizar = async () => {
    if (salvando) return;
    setSalvando(true);
    try {
      const ok = await atualizarEstado(
        (atual) =>
          concluirRevisaoSemanal(atual, {
            data: atual.dataReferenciaHoje,
            saldoBancoConferidoCentavos: saldoBancoCentavos ?? saldos.saldoOperacionalRealCentavos,
            divergenciaCentavos: diferenca,
            faturasConferidas,
            acaoEscolhida: acaoSemana,
            concluida: true,
          }),
        {
          toast: {
            tipo: 'sucesso',
            titulo: 'Revisão semanal concluída',
            descricao: `Foco escolhido para a semana: "${acaoSemana}".`,
          },
        },
      );
      if (ok) {
        setPasso(1);
        setModalRevisaoAberto(false);
      }
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      open={modalRevisaoAberto}
      onClose={() => setModalRevisaoAberto(false)}
      title="Revisão semanal (10 minutos)"
      subtitle={`Passo ${passo} de 3 — Três verificações objetivas para manter o plano fiel à realidade.`}
      maxWidth="lg"
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={passo === 1}
            onClick={() => setPasso((p) => (p > 1 ? ((p - 1) as 1 | 2 | 3) : p))}
            className="btn-base btn-secondary"
          >
            Voltar
          </button>

          {passo < 3 ? (
            <button
              type="button"
              onClick={() => setPasso((p) => ((p + 1) as 1 | 2 | 3))}
              className="btn-base btn-primary"
            >
              Continuar
            </button>
          ) : (
            <button
              type="button"
              disabled={salvando}
              onClick={() => void handleFinalizar()}
              className="btn-base btn-primary"
            >
              <CheckCircle2 className="w-4 h-4" />
              {salvando ? 'Salvando...' : 'Concluir revisão'}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {/* Progress Pills */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { n: 1 as const, label: '1. Saldo real', icon: Scale },
            { n: 2 as const, label: '2. Faturas e 7 dias', icon: CreditCard },
            { n: 3 as const, label: '3. Ação da semana', icon: Utensils },
          ].map((item) => {
            const Icon = item.icon;
            const ativo = passo === item.n;
            const concluido = passo > item.n;
            return (
              <button
                key={item.n}
                type="button"
                onClick={() => setPasso(item.n)}
                className="min-h-[42px] px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 border"
                style={{
                  backgroundColor: ativo
                    ? 'var(--color-primary-subtle)'
                    : concluido
                      ? 'var(--color-success-bg)'
                      : 'var(--color-surface-subtle)',
                  borderColor: ativo
                    ? 'var(--color-primary)'
                    : concluido
                      ? 'var(--color-success-border)'
                      : 'var(--color-border)',
                  color: ativo
                    ? 'var(--color-primary)'
                    : concluido
                      ? 'var(--color-success)'
                      : 'var(--color-text-secondary)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Step 1: Compare Bank Balance vs App */}
        {passo === 1 && (
          <div className="space-y-4">
            <div className="surface-subtle p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Saldo operacional no Prumo (sem limite)
                </p>
                <p className="font-display font-bold text-xl mt-0.5">
                  <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
                </p>
              </div>
              <Badge variant={diferenca === 0 ? 'positivo' : 'atencao'}>
                {diferenca === 0
                  ? 'Conferido — sem divergência'
                  : `Diferença: ${formatBRL(diferenca, { privacidade, mostrarSinal: true })}`}
              </Badge>
            </div>

            <MoneyInput
              label="Saldo real exibido hoje no seu banco (sem cheque especial)"
              value={saldoBancoStr}
              onChange={(raw, c) => {
                setSaldoBancoStr(raw);
                setSaldoBancoCentavos(c);
              }}
              allowNegative
              helperText="Use o saldo da conta corrente descontando qualquer limite do cheque especial."
            />

            {diferenca !== 0 && (
              <div
                className="rounded-xl p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--color-warning-bg)',
                  border: '1px solid var(--color-warning-border)',
                }}
              >
                <p className="text-sm font-semibold">
                  Encontramos uma diferença de {formatBRL(diferenca, { privacidade, mostrarSinal: true })}.
                </p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  O Prumo não apaga seu histórico. Você pode registrar um ajuste identificado agora ou lançar os movimentos que faltaram depois.
                </p>
                <input
                  type="text"
                  aria-label="Motivo do ajuste de conciliação bancária"
                  value={motivoAjuste}
                  onChange={(e) => setMotivoAjuste(e.target.value)}
                  placeholder="Motivo (ex.: tarifas bancárias ou compras pequenas não lançadas)"
                  className="input-field text-sm"
                />
                <button
                  type="button"
                  disabled={salvando}
                  onClick={() => void handleConciliarAjuste()}
                  className="btn-base btn-sm btn-secondary"
                >
                  {salvando
                    ? 'Registrando...'
                    : `Registrar ajuste identificado (${formatBRL(diferenca, { privacidade, mostrarSinal: true })})`}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Check Cards & Next 7 Days */}
        {passo === 2 && (
          <div className="space-y-4">
            <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              Abra os aplicativos dos seus cartões e confirme se os totais lançados conferem com o previsto:
            </p>
            <div className="space-y-2.5">
              {faturasMes.map((f) => (
                <div
                  key={f.cartaoId}
                  className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-sm">{f.cartaoNome}</p>
                    <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      {f.incompleta
                        ? f.mensagemIncompleta
                        : f.modoCalculo === 'media'
                          ? 'Estimativa pela média mensal'
                          : `Referência: ${formatBRL(f.totalReferenciaCentavos, { privacidade })}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-display font-bold text-base">
                      <MoneyText value={f.totalSelecionadoCentavos} />
                    </p>
                    <Badge variant={f.incompleta ? 'atencao' : 'neutro'}>
                      {f.dataVencimento ? `Vence ${f.dataVencimento.slice(8, 10)}/${f.dataVencimento.slice(5, 7)}` : 'Vencimento a informar'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={faturasConferidas}
                onChange={(e) => setFaturasConferidas(e.target.checked)}
                className="w-5 h-5 accent-[var(--color-primary)]"
              />
              Conferi as faturas e os vencimentos dos próximos 7 dias.
            </label>
          </div>
        )}

        {/* Step 3: Weekly Flexible Envelope & Single Action */}
        {passo === 3 && (
          <div className="space-y-4">
            {catFlexivel && envelopeAlim && (
              <div className="surface-subtle p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    Envelope semanal sugerido — {catFlexivel.nome}
                  </p>
                  <p className="font-display font-bold text-2xl mt-0.5" style={{ color: 'var(--color-primary)' }}>
                    <MoneyText value={envelopeAlim.tetoSemanalSugeridoCentavos} />
                  </p>
                  <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                    Restam <MoneyText value={catFlexivel.restanteCentavos} /> no mês • {envelopeAlim.mensagem}
                  </p>
                </div>
                <Badge variant="positivo">Para 7 dias</Badge>
              </div>
            )}

            <div className="space-y-2">
              <label htmlFor="rev-acao" className="block text-sm font-semibold">
                Escolha uma única ação prática para esta semana:
              </label>
              <div className="flex flex-wrap gap-2">
                {[
                  'Conferir vencimentos dos próximos 7 dias e manter gastos dentro do planejado',
                  'Conferir e preencher os dias de vencimento dos cartões',
                  'Revisar assinaturas recorrentes e pausar o que não uso',
                  'Solicitar DDC do empréstimo ao banco',
                ].map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setAcaoSemana(sug)}
                    className="text-xs px-3 py-2 rounded-xl border text-left"
                    style={{
                      backgroundColor:
                        acaoSemana === sug ? 'var(--color-primary-subtle)' : 'var(--color-surface)',
                      borderColor:
                        acaoSemana === sug ? 'var(--color-primary)' : 'var(--color-border-strong)',
                    }}
                  >
                    {sug}
                  </button>
                ))}
              </div>
              <input
                id="rev-acao"
                type="text"
                value={acaoSemana}
                onChange={(e) => setAcaoSemana(e.target.value)}
                className="input-field text-sm mt-2"
              />
            </div>

            <div className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Quer um lembrete semanal no calendário do aparelho? Arquivo .ics local com título neutro.
              </p>
              <button type="button" onClick={baixarICS} className="btn-base btn-sm btn-secondary">
                <CalendarPlus className="w-4 h-4" />
                Agendar .ics
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
