import React, { useRef, useState } from 'react';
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
  <div className="flex items-start justify-between gap-3 mb-4">
    <div className="min-w-0 flex-1">
      <h3 className="font-display font-bold text-base leading-snug" style={{ color: 'var(--color-text)' }}>
        {title}
      </h3>
      <p className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--color-text-secondary)' }}>
        {subtitle}
      </p>
    </div>
    <button
      type="button"
      onClick={onToggleTable}
      className="btn-base btn-sm btn-secondary shrink-0 whitespace-nowrap"
      aria-pressed={showTable}
    >
      {showTable ? <BarChart3 className="w-4 h-4 shrink-0" /> : <TableIcon className="w-4 h-4 shrink-0" />}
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
  const [ativoIdx, setAtivoIdx] = useState<number>(0);
  const colRefs = useRef<Array<SVGGElement | null>>([]);

  if (meses.length === 0) return null;

  const fmt = (v: Centavos) => formatBRL(v, { privacidade });
  const periodo = `${formatarCompetenciaBR(meses[0].competencia, true)} a ${formatarCompetenciaBR(meses[meses.length - 1].competencia, true)}`;
  const saidasTotaisMes = (m: ResumoPrevisaoMensal): Centavos =>
    m.despesasForaCartoesPrevistasCentavos +
    m.faturasCartoesPrevistasCentavos +
    m.provisoesMesCentavos +
    m.extraAmortizacaoCentavos;
  const temProvisoes = meses.some((m) => m.provisoesMesCentavos > 0);
  const temExtraAmort = meses.some((m) => m.extraAmortizacaoCentavos > 0);

  const maxBar = Math.max(
    10000,
    ...meses.map((m) =>
      Math.max(
        m.receitasPrevistasCentavos,
        saidasTotaisMes(m),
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

  const idxSeguro = Math.min(Math.max(0, ativoIdx), meses.length - 1);
  const ativo = meses[idxSeguro];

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
              <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: 'var(--color-chart-navy)' }} />
              Saídas totais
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
              <line
                x1={padL}
                y1={yZero}
                x2={W - padR}
                y2={yZero}
                stroke="var(--color-border-strong)"
                strokeWidth="1.2"
              />
              {meses.map((m, i) => {
                const cx = padL + i * colW + colW / 2;
                const barW = Math.min(24, colW * 0.28);
                const despesasTotais = saidasTotaisMes(m);
                const yRec = yOf(m.receitasPrevistasCentavos);
                const yDesp = yOf(despesasTotais);
                const isSelected = idxSeguro === i;

                return (
                  <g
                    key={m.competencia}
                    ref={(el) => {
                      colRefs.current[i] = el;
                    }}
                    tabIndex={0}
                    role="button"
                    aria-pressed={isSelected}
                    aria-label={`${formatarCompetenciaBR(m.competencia)}: Receitas ${fmt(m.receitasPrevistasCentavos)}, Saídas ${fmt(despesasTotais)}, Acumulado ${fmt(m.caixaAcumuladoCentavos)}`}
                    onClick={() => setAtivoIdx(i)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setAtivoIdx(i);
                      } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        const prox = Math.max(0, i - 1);
                        setAtivoIdx(prox);
                        colRefs.current[prox]?.focus();
                      } else if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        const prox = Math.min(meses.length - 1, i + 1);
                        setAtivoIdx(prox);
                        colRefs.current[prox]?.focus();
                      } else if (e.key === 'Home') {
                        e.preventDefault();
                        setAtivoIdx(0);
                        colRefs.current[0]?.focus();
                      } else if (e.key === 'End') {
                        e.preventDefault();
                        const ultimo = meses.length - 1;
                        setAtivoIdx(ultimo);
                        colRefs.current[ultimo]?.focus();
                      }
                    }}
                    onMouseEnter={() => setAtivoIdx(i)}
                    onFocus={() => setAtivoIdx(i)}
                    style={{ cursor: 'pointer' }}
                  >
                    {/* Edge-to-edge transparent hit target prevents hover gaps/flicker between bars */}
                    <rect
                      x={padL + i * colW}
                      y={padT - 8}
                      width={colW}
                      height={H - padT + 8}
                      fill="transparent"
                    />
                    <rect
                      x={padL + i * colW + 4}
                      y={padT - 6}
                      width={Math.max(0, colW - 8)}
                      height={chartH + 12}
                      rx="8"
                      fill="var(--color-surface-subtle)"
                      opacity={isSelected ? 1 : 0}
                      style={{ transition: 'opacity 140ms ease' }}
                    />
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
                      fill="var(--color-chart-navy)"
                      opacity={m.incompleto ? 0.55 : 0.88}
                    />
                    <text
                      x={cx}
                      y={H - 10}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isSelected ? '700' : '500'}
                      fill={isSelected ? 'var(--color-text)' : 'var(--color-text-secondary)'}
                    >
                      {formatarCompetenciaBR(m.competencia, true)}
                      {m.incompleto ? '*' : ''}
                    </text>
                  </g>
                );
              })}

              <polyline
                fill="none"
                stroke="var(--color-info)"
                strokeWidth="2.5"
                strokeDasharray="6 4"
                points={linePoints}
                style={{ pointerEvents: 'none' }}
              />
              {meses.map((m, i) => {
                const cx = padL + i * colW + colW / 2;
                const cy = yOf(m.caixaAcumuladoCentavos);
                return (
                  <circle
                    key={`pt-${m.competencia}`}
                    cx={cx}
                    cy={cy}
                    r={idxSeguro === i ? 6 : 4}
                    fill={
                      m.caixaAcumuladoCentavos < 0 ? 'var(--color-danger)' : 'var(--color-info)'
                    }
                    stroke="var(--color-surface)"
                    strokeWidth="2"
                    style={{ pointerEvents: 'none' }}
                  />
                );
              })}
            </svg>
          </div>

          <div className="surface-subtle px-3.5 py-2.5 min-h-[68px] flex flex-col justify-center gap-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <strong className="truncate" style={{ color: 'var(--color-text)' }}>
                {formatarCompetenciaBR(ativo.competencia)}
                {ativo.incompleto ? ' (parcial — fatura a informar)' : ''}
              </strong>
              {meses.some((m) => m.incompleto) && (
                <span
                  className="hidden sm:inline text-[11px] shrink-0"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  * Fatura a informar
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
              <span>Receitas: {fmt(ativo.receitasPrevistasCentavos)}</span>
              <span>Saídas: {fmt(saidasTotaisMes(ativo))}</span>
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
                {temProvisoes && (
                  <th className="py-2 px-2 text-right">Provisões</th>
                )}
                {temExtraAmort && (
                  <th className="py-2 px-2 text-right">Amort. extra</th>
                )}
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
                  {temProvisoes && (
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {fmt(m.provisoesMesCentavos)}
                    </td>
                  )}
                  {temExtraAmort && (
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {fmt(m.extraAmortizacaoCentavos)}
                    </td>
                  )}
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
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [mostrarTodas, setMostrarTodas] = useState(false);

  const ativos = [...slices]
    .filter((s) => s.valueCentavos > 0)
    .sort((a, b) => b.valueCentavos - a.valueCentavos);
  const total = ativos.reduce((acc, s) => acc + s.valueCentavos, 0);

  if (total <= 0) {
    return (
      <div className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
        Sem despesas previstas neste período para exibir distribuição.
      </div>
    );
  }

  const radius = 68;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  const ativoId = hoveredId ?? pinnedId;
  const ativoSlice = ativos.find((s) => s.id === ativoId) ?? null;

  const formatarPctCurto = (valor: Centavos): string => {
    const pct = (valor / total) * 100;
    if (pct > 0 && pct < 1) return '<1%';
    return `${Math.round(pct)}%`;
  };

  const LIMITE_INICIAL = 6;
  const excedentes = ativos.length > LIMITE_INICIAL ? ativos.slice(LIMITE_INICIAL) : [];
  const visiveis = mostrarTodas || excedentes.length === 0 ? ativos : ativos.slice(0, LIMITE_INICIAL);
  const totalExcedentes = excedentes.reduce((acc, s) => acc + s.valueCentavos, 0);

  return (
    <div className="min-w-0">
      <ChartHeader
        title={titulo}
        subtitle={subtitulo}
        showTable={showTable}
        onToggleTable={() => setShowTable((v) => !v)}
      />

      {!showTable ? (
        <div
          className="flex flex-col items-center gap-4 min-w-0"
          onMouseLeave={() => setHoveredId(null)}
        >
          <div className="relative w-44 h-44 shrink-0">
            <svg
              viewBox="0 0 180 180"
              role="img"
              aria-label={titulo}
              className="w-full h-full -rotate-90"
            >
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="transparent"
                stroke="var(--color-surface-muted)"
                strokeWidth="22"
              />
              {ativos.map((s) => {
                const frac = s.valueCentavos / total;
                const dash = frac * circ;
                const currentOffset = offset;
                offset += dash;
                const gap = ativos.length > 1 ? Math.min(2, dash * 0.25) : 0;
                const visibleDash = Math.max(1.5, dash - gap);
                const apagada = ativoSlice !== null && ativoSlice.id !== s.id;

                return (
                  <circle
                    key={s.id}
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="transparent"
                    stroke={s.color}
                    strokeWidth="22"
                    strokeLinecap="butt"
                    strokeDasharray={`${visibleDash} ${Math.max(0, circ - visibleDash)}`}
                    strokeDashoffset={-currentOffset}
                    opacity={apagada ? 0.28 : 1}
                    onMouseEnter={() => setHoveredId(s.id)}
                    onClick={() => {
                      const seraFixada = pinnedId !== s.id;
                      setPinnedId(seraFixada ? s.id : null);
                      if (seraFixada && excedentes.some((e) => e.id === s.id)) {
                        setMostrarTodas(true);
                      }
                    }}
                    style={{ cursor: 'pointer', transition: 'opacity 150ms ease' }}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
              <span
                className="inline-flex items-center justify-center gap-1 text-[11px] font-medium max-w-[108px]"
                style={{ color: 'var(--color-text-muted)' }}
              >
                {ativoSlice && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: ativoSlice.color }}
                  />
                )}
                <span className="truncate">{ativoSlice ? ativoSlice.label : 'Total'}</span>
              </span>
              <span className="font-display font-extrabold text-sm tabular-nums mt-0.5 max-w-[108px] truncate whitespace-nowrap">
                {formatBRL(ativoSlice ? ativoSlice.valueCentavos : total, { privacidade })}
              </span>
              <span
                className="text-[11px] font-semibold tabular-nums h-4 leading-4 mt-0.5 max-w-[108px] truncate whitespace-nowrap"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {ativoSlice
                  ? `${((ativoSlice.valueCentavos / total) * 100).toFixed(1).replace('.', ',')}% do total`
                  : `${ativos.length} ${ativos.length === 1 ? 'grupo' : 'grupos'}`}
              </span>
            </div>
          </div>

          <div className="w-full min-w-0 space-y-1">
            <ul className="w-full min-w-0 space-y-1">
              {visiveis.map((s) => {
                const selecionada = ativoSlice?.id === s.id;
                const pctBar = Math.max(2, (s.valueCentavos / total) * 100);
                return (
                  <li key={s.id} className="min-w-0">
                    <button
                      type="button"
                      onMouseEnter={() => setHoveredId(s.id)}
                      onFocus={() => setHoveredId(s.id)}
                      onBlur={() => setHoveredId(null)}
                      onClick={() => setPinnedId((prev) => (prev === s.id ? null : s.id))}
                      aria-pressed={pinnedId === s.id}
                      className="w-full min-w-0 text-left rounded-lg px-2 py-1.5 transition-colors"
                      style={{
                        backgroundColor: selecionada
                          ? 'var(--color-surface-subtle)'
                          : 'transparent',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: s.color }}
                          />
                          <span
                            className="text-xs font-medium truncate"
                            style={{ color: 'var(--color-text)' }}
                            title={s.label}
                          >
                            {s.label}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 shrink-0 tabular-nums">
                          <span
                            className="text-xs font-semibold"
                            style={{ color: 'var(--color-text)' }}
                          >
                            {formatBRL(s.valueCentavos, { privacidade })}
                          </span>
                          <span
                            className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md min-w-[36px] text-center"
                            style={{
                              backgroundColor: 'var(--color-surface-muted)',
                              color: 'var(--color-text-secondary)',
                            }}
                          >
                            {formatarPctCurto(s.valueCentavos)}
                          </span>
                        </span>
                      </div>
                      <div
                        className="mt-1.5 h-1 w-full rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--color-surface-muted)' }}
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${pctBar}%`,
                            backgroundColor: s.color,
                            opacity: ativoSlice && !selecionada ? 0.4 : 1,
                            transition: 'opacity 150ms ease',
                          }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>

            {excedentes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMostrarTodas((prev) => {
                    const proximo = !prev;
                    if (!proximo && pinnedId && excedentes.some((e) => e.id === pinnedId)) {
                      setPinnedId(null);
                    }
                    return proximo;
                  });
                }}
                aria-expanded={mostrarTodas}
                className="w-full text-center text-xs font-semibold py-2 px-3 rounded-lg transition-colors"
                style={{
                  color: 'var(--color-primary)',
                  backgroundColor: 'var(--color-surface-subtle)',
                }}
              >
                {mostrarTodas
                  ? 'Mostrar apenas os principais grupos'
                  : `Ver mais ${excedentes.length} ${excedentes.length === 1 ? 'categoria' : 'categorias'} (${formatBRL(totalExcedentes, { privacidade })} • ${formatarPctCurto(totalExcedentes)})`}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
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
                  <td className="py-2">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <span>{s.label}</span>
                    </span>
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {formatBRL(s.valueCentavos, { privacidade })}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {((s.valueCentavos / total) * 100).toFixed(1).replace('.', ',')}%
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="pt-2.5">Total</td>
                <td className="pt-2.5 text-right tabular-nums">
                  {formatBRL(total, { privacidade })}
                </td>
                <td className="pt-2.5 text-right tabular-nums">100,0%</td>
              </tr>
            </tfoot>
          </table>
        </div>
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
            {seg.label}:{' '}
            <strong style={{ color: 'var(--color-text)' }}>
              {formatBRL(seg.valorCentavos, { privacidade })}
            </strong>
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
              <span className="w-5 border-t-2" style={{ borderColor: 'var(--color-chart-navy)' }} />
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
              stroke="var(--color-chart-navy)"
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
        <div className="max-h-64 overflow-y-auto overflow-x-auto">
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
      cor: 'var(--color-chart-navy)',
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
            fim: mes.resultadoAntesProvisoesCentavos - mes.provisoesMesCentavos,
            cor: 'var(--color-info)',
          },
        ]
      : []),
    ...(mes.extraAmortizacaoCentavos > 0
      ? [
          {
            label: 'Amort. extra',
            delta: -mes.extraAmortizacaoCentavos,
            inicio: mes.resultadoAntesProvisoesCentavos - mes.provisoesMesCentavos,
            fim: mes.resultadoMesCentavos,
            cor: 'var(--color-danger)',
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
        <div className="overflow-x-auto">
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
        </div>
      )}
    </div>
  );
};
