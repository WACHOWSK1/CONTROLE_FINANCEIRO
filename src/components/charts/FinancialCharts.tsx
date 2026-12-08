import React, { useState } from 'react';
import { BarChart3, Table as TableIcon } from 'lucide-react';
import type { Centavos } from '../../domain/types';
import { formatBRL } from '../../domain/money';
import { formatarCompetenciaBR } from '../../domain/date';
import { useApp } from '../../state/AppContext';
import type { ResumoPrevisaoMensal } from '../../domain/cashflow';
import type { ResultadoSimulacaoPrice } from '../../domain/loans';

const ChartHeader: React.FC<{
  title: string;
  subtitle: string;
  showTable: boolean;
  onToggleTable: () => void;
}> = ({ title, subtitle, showTable, onToggleTable }) => (
  <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
    <div>
      <h3 className="font-display font-bold text-base" style={{ color: 'var(--color-text)' }}>
        {title}
      </h3>
      <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
        {subtitle}
      </p>
    </div>
    <button
      type="button"
      onClick={onToggleTable}
      className="btn-base btn-sm btn-secondary"
      aria-pressed={showTable}
    >
      {showTable ? <BarChart3 className="w-4 h-4" /> : <TableIcon className="w-4 h-4" />}
      {showTable ? 'Ver gráfico' : 'Ver tabela'}
    </button>
  </div>
);

// ============================================================================
// 1. Cashflow Evolution Chart (Bars: Receitas vs Despesas + Line: Acumulado)
// ============================================================================

export const CashflowEvolutionChart: React.FC<{
  meses: ResumoPrevisaoMensal[];
  titulo?: string;
}> = ({ meses, titulo = 'Evolução mensal e projeção de caixa' }) => {
  const { privacidade } = useApp();
  const [showTable, setShowTable] = useState(false);
  const [ativoIdx, setAtivoIdx] = useState<number | null>(null);

  if (meses.length === 0) return null;

  const fmt = (v: Centavos) => formatBRL(v, { privacidade });
  const periodo = `${formatarCompetenciaBR(meses[0].competencia, true)} a ${formatarCompetenciaBR(meses[meses.length - 1].competencia, true)}`;

  const maxBar = Math.max(
    10000,
    ...meses.map((m) =>
      Math.max(
        m.receitasPrevistasCentavos,
        m.despesasForaCartoesPrevistasCentavos + m.faturasCartoesPrevistasCentavos + m.provisoesMesCentavos,
        Math.abs(m.caixaAcumuladoCentavos),
      ),
    ),
  );
  const minVal = Math.min(0, ...meses.map((m) => m.caixaAcumuladoCentavos));
  const range = Math.max(10000, maxBar - minVal);

  const W = 680;
  const H = 250;
  const padL = 16;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const yOf = (val: Centavos) => padT + ((maxBar - val) / range) * chartH;
  const yZero = yOf(0);
  const colW = chartW / meses.length;

  const linePoints = meses
    .map((m, i) => `${padL + i * colW + colW / 2},${yOf(m.caixaAcumuladoCentavos)}`)
    .join(' ');

  const ativo = ativoIdx !== null ? meses[ativoIdx] : null;

  return (
    <div>
      <ChartHeader
        title={titulo}
        subtitle={`Período: ${periodo} • Valores em BRL • Linha tracejada indica projeção acumulada`}
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-4 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: 'var(--color-success)' }} />
              Receitas previstas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: 'var(--color-brand-navy)' }} />
              Saídas totais (fora + cartões)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-5 border-t-2 border-dashed"
                style={{ borderColor: 'var(--color-info)' }}
              />
              Caixa acumulado (projetado)
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`${titulo} de ${periodo}`}
              className="w-full h-auto min-w-[280px]"
            >
              {/* Zero baseline */}
              <line
                x1={padL}
                y1={yZero}
                x2={W - padR}
                y2={yZero}
                stroke="var(--color-border-strong)"
                strokeWidth="1.2"
              />
              {/* Bars per month */}
              {meses.map((m, i) => {
                const cx = padL + i * colW + colW / 2;
                const barW = Math.min(24, colW * 0.28);
                const despesasTotais =
                  m.despesasForaCartoesPrevistasCentavos +
                  m.faturasCartoesPrevistasCentavos +
                  m.provisoesMesCentavos;
                const yRec = yOf(m.receitasPrevistasCentavos);
                const yDesp = yOf(despesasTotais);
                const isSelected = ativoIdx === i;

                return (
                  <g
                    key={m.competencia}
                    tabIndex={0}
                    role="button"
                    aria-label={`${formatarCompetenciaBR(m.competencia)}: Receitas ${fmt(m.receitasPrevistasCentavos)}, Saídas ${fmt(despesasTotais)}, Acumulado ${fmt(m.caixaAcumuladoCentavos)}`}
                    onMouseEnter={() => setAtivoIdx(i)}
                    onMouseLeave={() => setAtivoIdx(null)}
                    onFocus={() => setAtivoIdx(i)}
                    onBlur={() => setAtivoIdx(null)}
                    style={{ cursor: 'pointer' }}
                  >
                    {isSelected && (
                      <rect
                        x={padL + i * colW + 4}
                        y={padT - 6}
                        width={colW - 8}
                        height={chartH + 12}
                        rx="8"
                        fill="var(--color-surface-subtle)"
                      />
                    )}
                    <rect
                      x={cx - barW - 2}
                      y={yRec}
                      width={barW}
                      height={Math.max(2, yZero - yRec)}
                      rx="4"
                      fill="var(--color-success)"
                      opacity={m.incompleto ? 0.55 : 0.88}
                    />
                    <rect
                      x={cx + 2}
                      y={yDesp}
                      width={barW}
                      height={Math.max(2, yZero - yDesp)}
                      rx="4"
                      fill="var(--color-brand-navy)"
                      opacity={m.incompleto ? 0.55 : 0.88}
                    />
                    <text
                      x={cx}
                      y={H - 10}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isSelected ? '700' : '500'}
                      fill="var(--color-text-secondary)"
                    >
                      {formatarCompetenciaBR(m.competencia, true)}
                      {m.incompleto ? '*' : ''}
                    </text>
                  </g>
                );
              })}

              {/* Projected Accumulated Line */}
              <polyline
                fill="none"
                stroke="var(--color-info)"
                strokeWidth="2.5"
                strokeDasharray="6 4"
                points={linePoints}
              />
              {meses.map((m, i) => {
                const cx = padL + i * colW + colW / 2;
                const cy = yOf(m.caixaAcumuladoCentavos);
                return (
                  <circle
                    key={`pt-${m.competencia}`}
                    cx={cx}
                    cy={cy}
                    r={ativoIdx === i ? 6 : 4}
                    fill={
                      m.caixaAcumuladoCentavos < 0 ? 'var(--color-danger)' : 'var(--color-info)'
                    }
                    stroke="var(--color-surface)"
                    strokeWidth="2"
                  />
                );
              })}
            </svg>
          </div>

          {ativo ? (
            <div className="surface-subtle px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <strong style={{ color: 'var(--color-text)' }}>
                {formatarCompetenciaBR(ativo.competencia)}
                {ativo.incompleto ? ' (parcial — fatura a informar)' : ''}
              </strong>
              <div className="flex flex-wrap gap-3 tabular-nums">
                <span>Receitas: {fmt(ativo.receitasPrevistasCentavos)}</span>
                <span>
                  Saídas:{' '}
                  {fmt(
                    ativo.despesasForaCartoesPrevistasCentavos +
                      ativo.faturasCartoesPrevistasCentavos,
                  )}
                </span>
                <span
                  style={{
                    color:
                      ativo.resultadoMesCentavos < 0
                        ? 'var(--color-danger)'
                        : 'var(--color-success)',
                    fontWeight: 600,
                  }}
                >
                  Resultado: {formatBRL(ativo.resultadoMesCentavos, { privacidade, mostrarSinal: true })}
                </span>
                <span style={{ color: 'var(--color-info)', fontWeight: 600 }}>
                  Acumulado: {fmt(ativo.caixaAcumuladoCentavos)}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              Passe o mouse ou navegue por teclado sobre um mês para inspecionar os valores. * Indica mês com fatura a informar.
            </p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr
                className="border-b text-left text-xs uppercase tracking-wide"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
              >
                <th className="py-2 pr-3">Mês</th>
                <th className="py-2 px-2 text-right">Receitas</th>
                <th className="py-2 px-2 text-right">Fora cartões</th>
                <th className="py-2 px-2 text-right">Faturas</th>
                <th className="py-2 px-2 text-right">Resultado</th>
                <th className="py-2 pl-2 text-right">Acumulado</th>
              </tr>
            </thead>
            <tbody>
              {meses.map((m) => (
                <tr
                  key={m.competencia}
                  className="border-b"
                  style={{ borderColor: 'var(--color-border)' }}
                >
                  <td className="py-2.5 pr-3 font-medium">
                    {formatarCompetenciaBR(m.competencia, true)}
                    {m.incompleto && (
                      <span className="ml-1.5 text-xs" style={{ color: 'var(--color-warning)' }}>
                        (incompleto)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">{fmt(m.receitasPrevistasCentavos)}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {fmt(m.despesasForaCartoesPrevistasCentavos)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums">
                    {fmt(m.faturasCartoesPrevistasCentavos)}
                  </td>
                  <td
                    className="py-2.5 px-2 text-right tabular-nums font-semibold"
                    style={{
                      color:
                        m.resultadoMesCentavos < 0 ? 'var(--color-danger)' : 'var(--color-success)',
                    }}
                  >
                    {formatBRL(m.resultadoMesCentavos, { privacidade, mostrarSinal: true })}
                  </td>
                  <td
                    className="py-2.5 pl-2 text-right tabular-nums font-semibold"
                    style={{
                      color:
                        m.caixaAcumuladoCentavos < 0 ? 'var(--color-danger)' : 'var(--color-text)',
                    }}
                  >
                    {fmt(m.caixaAcumuladoCentavos)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 5. Cash Waterfall Composition Chart (Section 10)
// ============================================================================

export const CashWaterfallChart: React.FC<{
  mes: ResumoPrevisaoMensal;
}> = ({ mes }) => {
  const { privacidade } = useApp();
  const [showTable, setShowTable] = useState(false);

  const fmt = (v: Centavos) => formatBRL(v, { privacidade });

  const etapas = [
    {
      label: 'Receitas',
      delta: mes.receitasPrevistasCentavos,
      inicio: 0,
      fim: mes.receitasPrevistasCentavos,
      cor: 'var(--color-success)',
    },
    {
      label: 'Fora cartões',
      delta: -mes.despesasForaCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos,
      fim: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      cor: 'var(--color-brand-navy)',
    },
    {
      label: 'Faturas',
      delta: -mes.faturasCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      fim: mes.resultadoAntesProvisoesCentavos,
      cor: 'var(--color-warning)',
    },
    ...(mes.provisoesMesCentavos > 0
      ? [
          {
            label: 'Provisões',
            delta: -mes.provisoesMesCentavos,
            inicio: mes.resultadoAntesProvisoesCentavos,
            fim: mes.resultadoMesCentavos,
            cor: 'var(--color-info)',
          },
        ]
      : []),
    {
      label: 'Resultado',
      delta: mes.resultadoMesCentavos,
      inicio: 0,
      fim: mes.resultadoMesCentavos,
      cor: mes.resultadoMesCentavos < 0 ? 'var(--color-danger)' : 'var(--color-primary)',
    },
  ];

  const valores = etapas.flatMap((e) => [e.inicio, e.fim, 0]);
  const maxV = Math.max(10000, ...valores);
  const minV = Math.min(0, ...valores);
  const span = Math.max(10000, maxV - minV);

  const W = 580;
  const H = 200;
  const padT = 18;
  const padB = 34;
  const padX = 16;
  const chartH = H - padT - padB;
  const colW = (W - padX * 2) / etapas.length;
  const yOf = (v: Centavos) => padT + ((maxV - v) / span) * chartH;
  const yZero = yOf(0);

  return (
    <div>
      <ChartHeader
        title={`Cascata do fluxo mensal — ${formatarCompetenciaBR(mes.competencia, true)}`}
        subtitle="Como sua renda se transforma em despesas, faturas e sobra ou déficit no mês (BRL)"
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Cascata financeira de ${formatarCompetenciaBR(mes.competencia)}`}
            className="w-full h-auto min-w-[280px]"
          >
            <line
              x1={padX}
              y1={yZero}
              x2={W - padX}
              y2={yZero}
              stroke="var(--color-border-strong)"
              strokeWidth="1.2"
            />
            {etapas.map((et, i) => {
              const cx = padX + i * colW + colW / 2;
              const bw = Math.min(54, colW * 0.56);
              const yTop = Math.min(yOf(et.inicio), yOf(et.fim));
              const h = Math.max(3, Math.abs(yOf(et.fim) - yOf(et.inicio)));
              return (
                <g key={et.label}>
                  <rect
                    x={cx - bw / 2}
                    y={yTop}
                    width={bw}
                    height={h}
                    rx="5"
                    fill={et.cor}
                    opacity="0.9"
                  />
                  <text
                    x={cx}
                    y={H - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="var(--color-text-secondary)"
                  >
                    {et.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr
              className="border-b text-left text-xs uppercase"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
            >
              <th className="py-2">Etapa</th>
              <th className="py-2 text-right">Impacto</th>
              <th className="py-2 text-right">Saldo parcial</th>
            </tr>
          </thead>
          <tbody>
            {etapas.map((et) => (
              <tr key={et.label} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                <td className="py-2 font-medium">{et.label}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatBRL(et.delta, { privacidade, mostrarSinal: true })}
                </td>
                <td className="py-2 text-right tabular-nums font-semibold">{fmt(et.fim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

// ============================================================================
// 2. Expense Distribution Donut Chart (Section 10)
// ============================================================================

export interface SliceDonut {
  id: string;
  label: string;
  valueCentavos: Centavos;
  color: string;
}

export const ExpenseDistributionDonut: React.FC<{
  titulo: string;
  subtitulo: string;
  slices: SliceDonut[];
}> = ({ titulo, subtitulo, slices }) => {
  const { privacidade } = useApp();
  const [showTable, setShowTable] = useState(false);

  const ativos = slices.filter((s) => s.valueCentavos > 0);
  const total = ativos.reduce((acc, s) => acc + s.valueCentavos, 0);

  if (total <= 0) {
    return (
      <div className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
        Sem despesas previstas neste período para exibir distribuição.
      </div>
    );
  }

  const radius = 58;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div>
      <ChartHeader
        title={titulo}
        subtitle={subtitulo}
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative w-40 h-40 shrink-0">
            <svg viewBox="0 0 160 160" role="img" aria-label={titulo} className="w-full h-full -rotate-90">
              {ativos.map((s) => {
                const frac = s.valueCentavos / total;
                const dash = frac * circ;
                const currentOffset = offset;
                offset += dash;
                return (
                  <circle
                    key={s.id}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="transparent"
                    stroke={s.color}
                    strokeWidth="22"
                    strokeDasharray={`${dash} ${circ - dash}`}
                    strokeDashoffset={-currentOffset}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
              <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                Total
              </span>
              <span className="font-display font-bold text-sm tabular-nums">
                {formatBRL(total, { privacidade })}
              </span>
            </div>
          </div>

          <ul className="flex-1 w-full space-y-2 text-sm">
            {ativos.map((s) => {
              const pct = Math.round((s.valueCentavos / total) * 100);
              return (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="truncate">{s.label}</span>
                  </span>
                  <span className="tabular-nums font-medium shrink-0">
                    {formatBRL(s.valueCentavos, { privacidade })}{' '}
                    <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      ({pct}%)
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr
              className="border-b text-left text-xs uppercase"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
            >
              <th className="py-2">Grupo</th>
              <th className="py-2 text-right">Valor</th>
              <th className="py-2 text-right">Participação</th>
            </tr>
          </thead>
          <tbody>
            {ativos.map((s) => (
              <tr key={s.id} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                <td className="py-2">{s.label}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatBRL(s.valueCentavos, { privacidade })}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {((s.valueCentavos / total) * 100).toFixed(1)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

// ============================================================================
// 5. Cash Waterfall Composition Chart (Section 10)
// ============================================================================

export const CashWaterfallChart: React.FC<{
  mes: ResumoPrevisaoMensal;
}> = ({ mes }) => {
  const { privacidade } = useApp();
  const [showTable, setShowTable] = useState(false);

  const fmt = (v: Centavos) => formatBRL(v, { privacidade });

  const etapas = [
    {
      label: 'Receitas',
      delta: mes.receitasPrevistasCentavos,
      inicio: 0,
      fim: mes.receitasPrevistasCentavos,
      cor: 'var(--color-success)',
    },
    {
      label: 'Fora cartões',
      delta: -mes.despesasForaCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos,
      fim: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      cor: 'var(--color-brand-navy)',
    },
    {
      label: 'Faturas',
      delta: -mes.faturasCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      fim: mes.resultadoAntesProvisoesCentavos,
      cor: 'var(--color-warning)',
    },
    ...(mes.provisoesMesCentavos > 0
      ? [
          {
            label: 'Provisões',
            delta: -mes.provisoesMesCentavos,
            inicio: mes.resultadoAntesProvisoesCentavos,
            fim: mes.resultadoMesCentavos,
            cor: 'var(--color-info)',
          },
        ]
      : []),
    {
      label: 'Resultado',
      delta: mes.resultadoMesCentavos,
      inicio: 0,
      fim: mes.resultadoMesCentavos,
      cor: mes.resultadoMesCentavos < 0 ? 'var(--color-danger)' : 'var(--color-primary)',
    },
  ];

  const valores = etapas.flatMap((e) => [e.inicio, e.fim, 0]);
  const maxV = Math.max(10000, ...valores);
  const minV = Math.min(0, ...valores);
  const span = Math.max(10000, maxV - minV);

  const W = 580;
  const H = 200;
  const padT = 18;
  const padB = 34;
  const padX = 16;
  const chartH = H - padT - padB;
  const colW = (W - padX * 2) / etapas.length;
  const yOf = (v: Centavos) => padT + ((maxV - v) / span) * chartH;
  const yZero = yOf(0);

  return (
    <div>
      <ChartHeader
        title={`Cascata do fluxo mensal — ${formatarCompetenciaBR(mes.competencia, true)}`}
        subtitle="Como sua renda se transforma em despesas, faturas e sobra ou déficit no mês (BRL)"
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Cascata financeira de ${formatarCompetenciaBR(mes.competencia)}`}
            className="w-full h-auto min-w-[280px]"
          >
            <line
              x1={padX}
              y1={yZero}
              x2={W - padX}
              y2={yZero}
              stroke="var(--color-border-strong)"
              strokeWidth="1.2"
            />
            {etapas.map((et, i) => {
              const cx = padX + i * colW + colW / 2;
              const bw = Math.min(54, colW * 0.56);
              const yTop = Math.min(yOf(et.inicio), yOf(et.fim));
              const h = Math.max(3, Math.abs(yOf(et.fim) - yOf(et.inicio)));
              return (
                <g key={et.label}>
                  <rect
                    x={cx - bw / 2}
                    y={yTop}
                    width={bw}
                    height={h}
                    rx="5"
                    fill={et.cor}
                    opacity="0.9"
                  />
                  <text
                    x={cx}
                    y={H - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="var(--color-text-secondary)"
                  >
                    {et.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr
              className="border-b text-left text-xs uppercase"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
            >
              <th className="py-2">Etapa</th>
              <th className="py-2 text-right">Impacto</th>
              <th className="py-2 text-right">Saldo parcial</th>
            </tr>
          </thead>
          <tbody>
            {etapas.map((et) => (
              <tr key={et.label} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                <td className="py-2 font-medium">{et.label}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatBRL(et.delta, { privacidade, mostrarSinal: true })}
                </td>
                <td className="py-2 text-right tabular-nums font-semibold">{fmt(et.fim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

// ============================================================================
// 5. Cash Waterfall Composition Chart (Section 10)
// ============================================================================

export const CashWaterfallChart: React.FC<{
  mes: ResumoPrevisaoMensal;
}> = ({ mes }) => {
  const { privacidade } = useApp();
  const [showTable, setShowTable] = useState(false);

  const fmt = (v: Centavos) => formatBRL(v, { privacidade });

  const etapas = [
    {
      label: 'Receitas',
      delta: mes.receitasPrevistasCentavos,
      inicio: 0,
      fim: mes.receitasPrevistasCentavos,
      cor: 'var(--color-success)',
    },
    {
      label: 'Fora cartões',
      delta: -mes.despesasForaCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos,
      fim: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      cor: 'var(--color-brand-navy)',
    },
    {
      label: 'Faturas',
      delta: -mes.faturasCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      fim: mes.resultadoAntesProvisoesCentavos,
      cor: 'var(--color-warning)',
    },
    ...(mes.provisoesMesCentavos > 0
      ? [
          {
            label: 'Provisões',
            delta: -mes.provisoesMesCentavos,
            inicio: mes.resultadoAntesProvisoesCentavos,
            fim: mes.resultadoMesCentavos,
            cor: 'var(--color-info)',
          },
        ]
      : []),
    {
      label: 'Resultado',
      delta: mes.resultadoMesCentavos,
      inicio: 0,
      fim: mes.resultadoMesCentavos,
      cor: mes.resultadoMesCentavos < 0 ? 'var(--color-danger)' : 'var(--color-primary)',
    },
  ];

  const valores = etapas.flatMap((e) => [e.inicio, e.fim, 0]);
  const maxV = Math.max(10000, ...valores);
  const minV = Math.min(0, ...valores);
  const span = Math.max(10000, maxV - minV);

  const W = 580;
  const H = 200;
  const padT = 18;
  const padB = 34;
  const padX = 16;
  const chartH = H - padT - padB;
  const colW = (W - padX * 2) / etapas.length;
  const yOf = (v: Centavos) => padT + ((maxV - v) / span) * chartH;
  const yZero = yOf(0);

  return (
    <div>
      <ChartHeader
        title={`Cascata do fluxo mensal — ${formatarCompetenciaBR(mes.competencia, true)}`}
        subtitle="Como sua renda se transforma em despesas, faturas e sobra ou déficit no mês (BRL)"
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Cascata financeira de ${formatarCompetenciaBR(mes.competencia)}`}
            className="w-full h-auto min-w-[280px]"
          >
            <line
              x1={padX}
              y1={yZero}
              x2={W - padX}
              y2={yZero}
              stroke="var(--color-border-strong)"
              strokeWidth="1.2"
            />
            {etapas.map((et, i) => {
              const cx = padX + i * colW + colW / 2;
              const bw = Math.min(54, colW * 0.56);
              const yTop = Math.min(yOf(et.inicio), yOf(et.fim));
              const h = Math.max(3, Math.abs(yOf(et.fim) - yOf(et.inicio)));
              return (
                <g key={et.label}>
                  <rect
                    x={cx - bw / 2}
                    y={yTop}
                    width={bw}
                    height={h}
                    rx="5"
                    fill={et.cor}
                    opacity="0.9"
                  />
                  <text
                    x={cx}
                    y={H - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="var(--color-text-secondary)"
                  >
                    {et.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr
              className="border-b text-left text-xs uppercase"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
            >
              <th className="py-2">Etapa</th>
              <th className="py-2 text-right">Impacto</th>
              <th className="py-2 text-right">Saldo parcial</th>
            </tr>
          </thead>
          <tbody>
            {etapas.map((et) => (
              <tr key={et.label} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                <td className="py-2 font-medium">{et.label}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatBRL(et.delta, { privacidade, mostrarSinal: true })}
                </td>
                <td className="py-2 text-right tabular-nums font-semibold">{fmt(et.fim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

// ============================================================================
// 3. Stacked Bar for Credit Card Invoice Composition (Section 12)
// ============================================================================

export const CardCompositionStackedBar: React.FC<{
  segmentos: Array<{ label: string; valorCentavos: Centavos; color: string }>;
  totalCentavos: Centavos;
}> = ({ segmentos, totalCentavos }) => {
  const { privacidade } = useApp();
  const ativos = segmentos.filter((s) => s.valorCentavos > 0);
  if (totalCentavos <= 0 || ativos.length === 0) return null;

  return (
    <div className="space-y-2">
      <div
        className="w-full h-3 rounded-full overflow-hidden flex gap-0.5"
        style={{ backgroundColor: 'var(--color-surface-muted)' }}
        role="img"
        aria-label="Composição da fatura por tipo de gasto"
      >
        {ativos.map((seg) => {
          const pct = Math.max(3, (seg.valorCentavos / totalCentavos) * 100);
          return (
            <div
              key={seg.label}
              style={{ width: `${pct}%`, backgroundColor: seg.color }}
              title={`${seg.label}: ${formatBRL(seg.valorCentavos, { privacidade })}`}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
        {ativos.map((seg) => (
          <span key={seg.label} className="inline-flex items-center gap-1.5 tabular-nums">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: seg.color }} />
            {seg.label}: <strong style={{ color: 'var(--color-text)' }}>{formatBRL(seg.valorCentavos, { privacidade })}</strong>
          </span>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// 4. Debt Payoff Line Comparison Chart (Section 13)
// ============================================================================

export const DebtPayoffChart: React.FC<{
  base: ResultadoSimulacaoPrice;
  comparado?: ResultadoSimulacaoPrice | null;
  rotuloComparado?: string;
}> = ({ base, comparado, rotuloComparado = 'Cenário com amortização extra' }) => {
  const { privacidade } = useApp();
  const [showTable, setShowTable] = useState(false);

  const maxMes = Math.max(base.mesesAteQuitar, comparado?.mesesAteQuitar ?? 1);
  const maxSaldo = Math.max(base.saldoInicialCentavos, comparado?.saldoInicialCentavos ?? 1);

  const W = 640;
  const H = 220;
  const padL = 16;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;

  const toPath = (sim: ResultadoSimulacaoPrice) => {
    const pts: Array<[number, number]> = [[0, sim.saldoInicialCentavos]];
    for (const row of sim.cronograma) {
      pts.push([row.mes, row.saldoFinalCentavos]);
    }
    return pts
      .map(([m, s]) => {
        const x = padL + (m / maxMes) * chartW;
        const y = padT + ((maxSaldo - s) / maxSaldo) * chartH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  return (
    <div>
      <ChartHeader
        title="Evolução do saldo devedor até a quitação"
        subtitle="Simulação matemática no sistema Price • Valores em BRL • Linha tracejada é cenário simulado"
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-4 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 border-t-2" style={{ borderColor: 'var(--color-brand-navy)' }} />
              Sem extra ({base.mesesAteQuitar} meses)
            </span>
            {comparado && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-5 border-t-2 border-dashed"
                  style={{ borderColor: 'var(--color-success)' }}
                />
                {rotuloComparado} ({comparado.mesesAteQuitar} meses)
              </span>
            )}
          </div>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label="Comparativo de redução do saldo devedor"
            className="w-full h-auto"
          >
            <line
              x1={padL}
              y1={H - padB}
              x2={W - padR}
              y2={H - padB}
              stroke="var(--color-border-strong)"
              strokeWidth="1"
            />
            <polyline
              fill="none"
              stroke="var(--color-brand-navy)"
              strokeWidth="2.5"
              points={toPath(base)}
            />
            {comparado && (
              <polyline
                fill="none"
                stroke="var(--color-success)"
                strokeWidth="2.5"
                strokeDasharray="6 4"
                points={toPath(comparado)}
              />
            )}
            <text x={padL} y={H - 8} fontSize="11" fill="var(--color-text-muted)">
              Mês 0 ({formatBRL(maxSaldo, { privacidade })})
            </text>
            <text
              x={W - padR}
              y={H - 8}
              textAnchor="end"
              fontSize="11"
              fill="var(--color-text-muted)"
            >
              Mês {maxMes} (R$ 0,00)
            </text>
          </svg>
        </div>
      ) : (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead>
              <tr
                className="border-b text-left text-xs uppercase"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
              >
                <th className="py-2">Mês</th>
                <th className="py-2 text-right">Obrigatória</th>
                <th className="py-2 text-right">Extra</th>
                <th className="py-2 text-right">Juros</th>
                <th className="py-2 text-right">Saldo final</th>
              </tr>
            </thead>
            <tbody>
              {(comparado ?? base).cronograma.map((row) => (
                <tr key={row.mes} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                  <td className="py-1.5 tabular-nums">{row.mes}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatBRL(row.prestacaoObrigatoriaCentavos, { privacidade })}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatBRL(row.extraAplicadoCentavos, { privacidade })}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatBRL(row.jurosCentavos, { privacidade })}
                  </td>
                  <td className="py-1.5 text-right tabular-nums font-medium">
                    {formatBRL(row.saldoFinalCentavos, { privacidade })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 5. Cash Waterfall Composition Chart (Section 10)
// ============================================================================

export const CashWaterfallChart: React.FC<{
  mes: ResumoPrevisaoMensal;
}> = ({ mes }) => {
  const { privacidade } = useApp();
  const [showTable, setShowTable] = useState(false);

  const fmt = (v: Centavos) => formatBRL(v, { privacidade });

  const etapas = [
    {
      label: 'Receitas',
      delta: mes.receitasPrevistasCentavos,
      inicio: 0,
      fim: mes.receitasPrevistasCentavos,
      cor: 'var(--color-success)',
    },
    {
      label: 'Fora cartões',
      delta: -mes.despesasForaCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos,
      fim: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      cor: 'var(--color-brand-navy)',
    },
    {
      label: 'Faturas',
      delta: -mes.faturasCartoesPrevistasCentavos,
      inicio: mes.receitasPrevistasCentavos - mes.despesasForaCartoesPrevistasCentavos,
      fim: mes.resultadoAntesProvisoesCentavos,
      cor: 'var(--color-warning)',
    },
    ...(mes.provisoesMesCentavos > 0
      ? [
          {
            label: 'Provisões',
            delta: -mes.provisoesMesCentavos,
            inicio: mes.resultadoAntesProvisoesCentavos,
            fim: mes.resultadoMesCentavos,
            cor: 'var(--color-info)',
          },
        ]
      : []),
    {
      label: 'Resultado',
      delta: mes.resultadoMesCentavos,
      inicio: 0,
      fim: mes.resultadoMesCentavos,
      cor: mes.resultadoMesCentavos < 0 ? 'var(--color-danger)' : 'var(--color-primary)',
    },
  ];

  const valores = etapas.flatMap((e) => [e.inicio, e.fim, 0]);
  const maxV = Math.max(10000, ...valores);
  const minV = Math.min(0, ...valores);
  const span = Math.max(10000, maxV - minV);

  const W = 580;
  const H = 200;
  const padT = 18;
  const padB = 34;
  const padX = 16;
  const chartH = H - padT - padB;
  const colW = (W - padX * 2) / etapas.length;
  const yOf = (v: Centavos) => padT + ((maxV - v) / span) * chartH;
  const yZero = yOf(0);

  return (
    <div>
      <ChartHeader
        title={`Cascata do fluxo mensal — ${formatarCompetenciaBR(mes.competencia, true)}`}
        subtitle="Como sua renda se transforma em despesas, faturas e sobra ou déficit no mês (BRL)"
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Cascata financeira de ${formatarCompetenciaBR(mes.competencia)}`}
            className="w-full h-auto min-w-[280px]"
          >
            <line
              x1={padX}
              y1={yZero}
              x2={W - padX}
              y2={yZero}
              stroke="var(--color-border-strong)"
              strokeWidth="1.2"
            />
            {etapas.map((et, i) => {
              const cx = padX + i * colW + colW / 2;
              const bw = Math.min(54, colW * 0.56);
              const yTop = Math.min(yOf(et.inicio), yOf(et.fim));
              const h = Math.max(3, Math.abs(yOf(et.fim) - yOf(et.inicio)));
              return (
                <g key={et.label}>
                  <rect
                    x={cx - bw / 2}
                    y={yTop}
                    width={bw}
                    height={h}
                    rx="5"
                    fill={et.cor}
                    opacity="0.9"
                  />
                  <text
                    x={cx}
                    y={H - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="600"
                    fill="var(--color-text-secondary)"
                  >
                    {et.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr
              className="border-b text-left text-xs uppercase"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
            >
              <th className="py-2">Etapa</th>
              <th className="py-2 text-right">Impacto</th>
              <th className="py-2 text-right">Saldo parcial</th>
            </tr>
          </thead>
          <tbody>
            {etapas.map((et) => (
              <tr key={et.label} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                <td className="py-2 font-medium">{et.label}</td>
                <td className="py-2 text-right tabular-nums">
                  {formatBRL(et.delta, { privacidade, mostrarSinal: true })}
                </td>
                <td className="py-2 text-right tabular-nums font-semibold">{fmt(et.fim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
