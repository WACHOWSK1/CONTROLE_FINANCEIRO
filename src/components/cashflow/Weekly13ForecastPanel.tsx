import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { calcularFluxo13Semanas } from '../../domain/calculators';
import { atualizarPerfilFinanceiro } from '../../domain/actions';
import { formatarDataBR } from '../../domain/date';
import { formatBRL } from '../../domain/money';
import type { Centavos } from '../../domain/types';
import { Badge, Card, MoneyText } from '../ui/Primitives';

const PISOS_RAPIDOS: Array<{ valor: Centavos; label: string }> = [
  { valor: 0, label: 'R$ 0' },
  { valor: 30000, label: 'R$ 300' },
  { valor: 50000, label: 'R$ 500' },
  { valor: 100000, label: 'R$ 1.000' },
];

/**
 * Interactive 13-Week Rolling Cashflow & Treasury Stress Test (PDF pp. 6, 30 & Ficha p. 51).
 */
export const Weekly13ForecastPanel: React.FC = () => {
  const { estado, atualizarEstado, privacidade } = useApp();
  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;
  const fmt = (c: Centavos) => formatBRL(c, { privacidade });

  const [pisoLocal, setPisoLocal] = useState<Centavos>(
    () => estado.perfilFinanceiro?.pisoCaixaDesejadoCentavos ?? 30000,
  );
  useEffect(() => {
    const salvo = estado.perfilFinanceiro?.pisoCaixaDesejadoCentavos;
    if (typeof salvo === 'number' && Number.isFinite(salvo)) {
      setPisoLocal(salvo);
    }
  }, [estado.perfilFinanceiro?.pisoCaixaDesejadoCentavos]);
  const [atrasoDias, setAtrasoDias] = useState<0 | 7>(0);
  const [semRendaIncerta, setSemRendaIncerta] = useState(false);

  const fluxo = useMemo(
    () =>
      calcularFluxo13Semanas(estado, {
        pisoCaixaDesejadoCentavos: pisoLocal,
        atrasoEntradasDias: atrasoDias,
        excluirRendaIncerta: semRendaIncerta,
      }),
    [estado, pisoLocal, atrasoDias, semRendaIncerta],
  );

  // SVG chart bounds
  const valoresGraf = fluxo.semanas.flatMap((s) => [
    s.minimoDiarioCentavos,
    s.saldoFinalCentavos,
    pisoLocal,
    0,
  ]);
  const maxVal = Math.max(50000, ...valoresGraf);
  const minVal = Math.min(0, ...valoresGraf);
  const span = Math.max(10000, maxVal - minVal);
  const W = 680;
  const H = 200;
  const padL = 16;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const yOf = (v: Centavos) => padT + ((maxVal - v) / span) * chartH;
  const xOf = (idx: number) => padL + (idx / Math.max(1, fluxo.semanas.length - 1)) * chartW;

  const pontosMin = fluxo.semanas
    .map((s, i) => `${xOf(i).toFixed(1)},${yOf(s.minimoDiarioCentavos).toFixed(1)}`)
    .join(' ');
  const pontosFim = fluxo.semanas
    .map((s, i) => `${xOf(i).toFixed(1)},${yOf(s.saldoFinalCentavos).toFixed(1)}`)
    .join(' ');

  const salvarPisoPadrao = async (novoPiso: Centavos) => {
    setPisoLocal(novoPiso);
    await atualizarEstado(
      (atual) =>
        atualizarPerfilFinanceiro(
          atual,
          { pisoCaixaDesejadoCentavos: novoPiso },
          { marcarPreenchido: false },
        ),
      { permitirDesfazer: true },
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-bold text-lg">Previsão móvel de 13 semanas</h2>
              <Badge variant={fluxo.reforcoNecessarioCentavos > 0 ? 'atencao' : 'positivo'}>
                {fluxo.reforcoNecessarioCentavos > 0
                  ? modoAssistente
                    ? 'Fica abaixo da folga'
                    : 'Atenção ao piso'
                  : modoAssistente
                    ? 'Folga mantida'
                    : 'Piso protegido'}
              </Badge>
            </div>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              {modoAssistente
                ? 'Veja como seu saldo deve se comportar semana a semana nos próximos 3 meses, contando seu saldo de hoje, salários, faturas e gastos mensais.'
                : 'Enxergue o menor saldo diário em cada semana dos próximos 91 dias para agir antes de a conta ficar negativa ou abaixo do seu piso de segurança.'}
            </p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="surface-subtle p-3.5 space-y-0.5">
            <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
              {modoAssistente ? 'Menor saldo nos próximos 3 meses' : 'Menor saldo nos próximos 91 dias'}
            </p>
            <p className="font-display font-extrabold text-xl tabular-nums">
              <MoneyText value={fluxo.menorSaldoProjetadoCentavos} colorize />
            </p>
            <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
              {modoAssistente ? 'Dia mais apertado:' : 'Data do vale:'}{' '}
              <strong>{formatarDataBR(fluxo.dataMenorSaldo)}</strong>
            </p>
          </div>

          <div className="surface-subtle p-3.5 space-y-0.5">
            <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
              {modoAssistente
                ? `Quando fica abaixo de ${fmt(pisoLocal)}`
                : `1ª data abaixo do piso (${fmt(pisoLocal)})`}
            </p>
            <p
              className="font-display font-extrabold text-xl tabular-nums"
              style={{
                color: fluxo.primeiraDataAbaixoPiso ? 'var(--color-danger)' : 'var(--color-success)',
              }}
            >
              {fluxo.primeiraDataAbaixoPiso
                ? formatarDataBR(fluxo.primeiraDataAbaixoPiso)
                : 'Nenhuma'}
            </p>
            <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
              {fluxo.primeiraDataAbaixoPiso
                ? modoAssistente
                  ? 'Vale ajustar datas, reduzir gastos ou guardar antes'
                  : 'Teste mudar vencimentos ou reservar antes'
                : modoAssistente
                  ? 'Sua conta não fica abaixo dessa folga'
                  : 'Saldo respeita o piso em todas as semanas'}
            </p>
          </div>

          <div className="surface-subtle p-3.5 space-y-0.5">
            <p className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
              {modoAssistente
                ? 'Quanto falta guardar de folga'
                : 'Reforço necessário p/ manter o piso'}
            </p>
            <p className="font-display font-extrabold text-xl tabular-nums">
              <MoneyText value={fluxo.reforcoNecessarioCentavos} />
            </p>
            <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
              {modoAssistente
                ? `Para manter pelo menos ${fmt(pisoLocal)} sempre livres na conta`
                : 'Fórmula: máx(0; piso − menor saldo)'}
            </p>
          </div>
        </div>

        {/* Interactive Floor & Stress Test Bar */}
        <div
          className="rounded-2xl p-3.5 border space-y-3"
          style={{
            backgroundColor: 'var(--color-surface-subtle)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
              {modoAssistente
                ? 'Folga mínima na conta e simulações'
                : 'Piso de caixa desejado & Teste de Estresse'}
            </span>
            {fluxo.estresseAtivo && (
              <Badge variant="atencao">
                {modoAssistente ? 'Simulação ativa' : 'Estresse simulado ativo'}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              {modoAssistente ? 'Deixar sempre livre:' : 'Piso:'}
            </span>
            {PISOS_RAPIDOS.map((p) => {
              const ativo = !privacidade && pisoLocal === p.valor;
              return (
                <button
                  key={p.valor}
                  type="button"
                  onClick={() => void salvarPisoPadrao(p.valor)}
                  aria-pressed={ativo}
                  className="min-h-[36px] px-3 rounded-xl text-xs font-semibold border tabular-nums"
                  style={{
                    backgroundColor: ativo ? 'var(--color-primary-subtle)' : 'var(--color-surface)',
                    borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                    color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAtrasoDias((d) => (d === 0 ? 7 : 0))}
              aria-pressed={atrasoDias === 7}
              className="min-h-[38px] px-3 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5"
              style={{
                backgroundColor:
                  atrasoDias === 7 ? 'var(--color-warning-bg)' : 'var(--color-surface)',
                borderColor:
                  atrasoDias === 7 ? 'var(--color-warning-border)' : 'var(--color-border-strong)',
                color: atrasoDias === 7 ? 'var(--color-warning)' : 'var(--color-text-secondary)',
              }}
            >
              <CalendarClock className="w-3.5 h-3.5" />
              E se entradas atrasarem 7 dias?
            </button>

            <button
              type="button"
              onClick={() => setSemRendaIncerta((v) => !v)}
              aria-pressed={semRendaIncerta}
              className="min-h-[38px] px-3 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5"
              style={{
                backgroundColor: semRendaIncerta
                  ? 'var(--color-warning-bg)'
                  : 'var(--color-surface)',
                borderColor: semRendaIncerta
                  ? 'var(--color-warning-border)'
                  : 'var(--color-border-strong)',
                color: semRendaIncerta ? 'var(--color-warning)' : 'var(--color-text-secondary)',
              }}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Excluir entradas incertas / ajuda
            </button>
          </div>
        </div>

        {/* Crisp SVG Chart: Weekly Min vs End Balance + Floor Reference Line */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-4 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2" style={{ borderColor: 'var(--color-danger)' }} />
              Mínimo diário na semana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2" style={{ borderColor: 'var(--color-primary)' }} />
              Saldo final da semana
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-4 border-t-2 border-dashed"
                style={{ borderColor: 'var(--color-warning)' }}
              />
              Piso desejado ({fmt(pisoLocal)})
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label="Curva de menor saldo diário e saldo final nas próximas 13 semanas"
              className="w-full h-auto min-w-[300px]"
            >
              {/* Zero axis */}
              <line
                x1={padL}
                y1={yOf(0)}
                x2={W - padR}
                y2={yOf(0)}
                stroke="var(--color-border-strong)"
                strokeWidth="1"
              />
              {/* Desired floor line */}
              <line
                x1={padL}
                y1={yOf(pisoLocal)}
                x2={W - padR}
                y2={yOf(pisoLocal)}
                stroke="var(--color-warning)"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
              {/* End-of-week balance */}
              <polyline
                fill="none"
                stroke="var(--color-primary)"
                strokeWidth="2.2"
                points={pontosFim}
              />
              {/* Daily minimum within each week */}
              <polyline
                fill="none"
                stroke="var(--color-danger)"
                strokeWidth="2.4"
                points={pontosMin}
              />
              {fluxo.semanas.map((s, i) => (
                <g key={s.numero}>
                  <circle
                    cx={xOf(i)}
                    cy={yOf(s.minimoDiarioCentavos)}
                    r={s.abaixoDoPiso ? 4.5 : 3}
                    fill={s.abaixoDoPiso ? 'var(--color-danger)' : 'var(--color-primary)'}
                    stroke="var(--color-surface)"
                    strokeWidth="1.5"
                  />
                  <text
                    x={xOf(i)}
                    y={H - 8}
                    textAnchor="middle"
                    fontSize="10"
                    fill="var(--color-text-muted)"
                  >
                    S{s.numero}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        {fluxo.possuiDadosEstimadosSemDia && (
          <p
            className="text-xs flex items-start gap-2 rounded-xl p-3"
            style={{
              backgroundColor: 'var(--color-surface-subtle)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-warning)' }} />
            <span>
              Alguns vencimentos ainda não têm dia informado; usamos datas conservadoras nesta
              projeção. Preencha os dias exatos nos cartões e contas para aumentar a precisão.
            </span>
          </p>
        )}
      </Card>

      {/* Weekly 13-Row Table (Desktop) + Clean Stack Cards (Mobile) */}
      <Card padding="lg" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base">Tabela das 13 semanas (Ficha p. 51)</h3>
          <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Débitos avaliados antes dos créditos no mesmo dia
          </span>
        </div>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden space-y-2.5">
          {fluxo.semanas.map((s) => (
            <div
              key={s.numero}
              className="rounded-xl p-3 border space-y-2"
              style={{
                backgroundColor: s.abaixoDoPiso
                  ? 'var(--color-danger-bg)'
                  : 'var(--color-surface-subtle)',
                borderColor: s.abaixoDoPiso ? 'var(--color-danger-border)' : 'var(--color-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs">
                  Semana {String(s.numero).padStart(2, '0')} • {formatarDataBR(s.dataInicio).slice(0, 5)} a{' '}
                  {formatarDataBR(s.dataFim).slice(0, 5)}
                </span>
                {s.abaixoDoPiso ? (
                  <Badge variant="critico">Abaixo do piso</Badge>
                ) : (
                  <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--color-success)' }} />
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div>
                  <span style={{ color: 'var(--color-text-muted)' }}>Entradas: </span>
                  <strong>{fmt(s.entradasCentavos)}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)' }}>Saídas: </span>
                  <strong>{fmt(s.saidasCentavos)}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)' }}>Mínimo diário: </span>
                  <strong
                    style={{
                      color: s.minimoDiarioCentavos < pisoLocal ? 'var(--color-danger)' : undefined,
                    }}
                  >
                    {fmt(s.minimoDiarioCentavos)}
                  </strong>
                </div>
                <div>
                  <span style={{ color: 'var(--color-text-muted)' }}>Saldo final: </span>
                  <strong>{fmt(s.saldoFinalCentavos)}</strong>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr
                className="border-b text-left text-xs uppercase tracking-wide"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
              >
                <th className="py-2 pr-3">Semana</th>
                <th className="py-2 px-2">Período</th>
                <th className="py-2 px-2 text-right">Entradas</th>
                <th className="py-2 px-2 text-right">Saídas</th>
                <th className="py-2 px-2 text-right">Mínimo diário</th>
                <th className="py-2 px-2">Data do mínimo</th>
                <th className="py-2 pl-2 text-right">Saldo final</th>
              </tr>
            </thead>
            <tbody>
              {fluxo.semanas.map((s) => (
                <tr
                  key={s.numero}
                  className="border-b transition-colors"
                  style={{
                    borderColor: 'var(--color-border)',
                    backgroundColor: s.abaixoDoPiso ? 'var(--color-danger-bg)' : undefined,
                  }}
                >
                  <td className="py-2.5 pr-3 font-semibold tabular-nums">
                    S{String(s.numero).padStart(2, '0')}
                  </td>
                  <td className="py-2.5 px-2 text-xs tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
                    {formatarDataBR(s.dataInicio).slice(0, 5)} – {formatarDataBR(s.dataFim).slice(0, 5)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {s.entradasCentavos > 0 ? fmt(s.entradasCentavos) : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {s.saidasCentavos > 0 ? fmt(s.saidasCentavos) : '—'}
                  </td>
                  <td
                    className="py-2.5 px-2 text-right tabular-nums font-bold"
                    style={{
                      color: s.abaixoDoPiso ? 'var(--color-danger)' : 'var(--color-text)',
                    }}
                  >
                    {fmt(s.minimoDiarioCentavos)}
                  </td>
                  <td className="py-2.5 px-2 text-xs tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
                    {formatarDataBR(s.dataMinimoDiario)}
                  </td>
                  <td className="py-2.5 pl-2 text-right tabular-nums font-semibold">
                    <MoneyText value={s.saldoFinalCentavos} colorize />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
