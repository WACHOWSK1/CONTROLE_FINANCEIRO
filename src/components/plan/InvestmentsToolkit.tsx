import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Layers,
  Percent,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../../state/AppContext';
import {
  ALTERNATIVAS_RESERVA_GUIA,
  interpretarRealidadeFinanceira,
} from '../../domain/advisor';
import {
  calcularAcumulacaoReal,
  calcularEconomiaCorte12Meses,
  compararRendaFixaTributadaVsIsenta,
} from '../../domain/calculators';
import { calcularSaldosContas } from '../../domain/cashflow';
import { formatBRL, parsePercentualBR } from '../../domain/money';
import type { Centavos } from '../../domain/types';
import { Badge, Card, MoneyInput, ProgressBar } from '../ui/Primitives';

/**
 * Interactive Investments, 2-Layer Reserve & Long-Term Real Accumulation Toolkit
 * implementing PDF Chapters 1 (p. 9), 5 (pp. 31–35), and 6 (pp. 43–44).
 */
export const InvestmentsToolkit: React.FC = () => {
  const { estado, privacidade } = useApp();
  const fmt = (c: Centavos) => formatBRL(c, { privacidade });

  const analise = useMemo(() => interpretarRealidadeFinanceira(estado), [estado]);
  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);

  // 1. CDB vs LCI/LCA & Real Return (PDF p. 33)
  const [rfValorStr, setRfValorStr] = useState('10.000,00');
  const [rfValorC, setRfValorC] = useState<Centavos | null>(1000000);
  const [rfPrazoDias, setRfPrazoDias] = useState(365);
  const [rfCdbPct, setRfCdbPct] = useState('12,00');
  const [rfLciPct, setRfLciPct] = useState('10,00');
  const [rfIpcaPct, setRfIpcaPct] = useState('4,50');

  const compRF = useMemo(() => {
    const cdbAnual = Math.max(0, parsePercentualBR(rfCdbPct) ?? 0) / 100;
    const lciAnual = Math.max(0, parsePercentualBR(rfLciPct) ?? 0) / 100;
    const ipcaAnual = Math.max(0, parsePercentualBR(rfIpcaPct) ?? 0) / 100;
    const fatorAnos = Math.max(1, rfPrazoDias) / 365;
    // Compound annual rates accurately to the selected horizon (at 365d -> exact 1-year PDF p. 33 figures!)
    const cdbPeriodoBp = Math.round((Math.pow(1 + cdbAnual, fatorAnos) - 1) * 10000);
    const lciPeriodoBp = Math.round((Math.pow(1 + lciAnual, fatorAnos) - 1) * 10000);
    const ipcaPeriodoBp = Math.round((Math.pow(1 + ipcaAnual, fatorAnos) - 1) * 10000);
    return compararRendaFixaTributadaVsIsenta(
      Math.max(0, rfValorC ?? 0),
      rfPrazoDias,
      cdbPeriodoBp,
      lciPeriodoBp,
      ipcaPeriodoBp,
    );
  }, [rfValorC, rfPrazoDias, rfCdbPct, rfLciPct, rfIpcaPct]);

  // 2. Real Purchasing-Power Accumulation & Retirement Planner (PDF pp. 43–44)
  const [acAporteStr, setAcAporteStr] = useState('600,00');
  const [acAporteC, setAcAporteC] = useState<Centavos | null>(60000);
  const [acInicialStr, setAcInicialStr] = useState('0,00');
  const [acInicialC, setAcInicialC] = useState<Centavos | null>(0);
  const [acAnos, setAcAnos] = useState(20);
  const [acRetiradaStr, setAcRetiradaStr] = useState('2.000,00');
  const [acRetiradaC, setAcRetiradaC] = useState<Centavos | null>(200000);

  const cenariosAcum = useMemo(
    () =>
      [0, 200, 400, 600].map((taxaBp) =>
        calcularAcumulacaoReal({
          aporteMensalCentavos: Math.max(0, acAporteC ?? 0),
          capitalInicialCentavos: Math.max(0, acInicialC ?? 0),
          horizonteAnos: acAnos,
          taxaRealAnualBp: taxaBp,
          retiradaMensalDesejadaCentavos: acRetiradaC,
          anosRetirada: 30,
        }),
      ),
    [acAporteC, acInicialC, acAnos, acRetiradaC],
  );

  const pctMetaReserva =
    analise.reservaCalibrada.metaIdealCentavos > 0
      ? Math.min(
          100,
          Math.round(
            (saldos.saldoReservaSeparadaCentavos / analise.reservaCalibrada.metaIdealCentavos) * 100,
          ),
        )
      : 0;

  return (
    <div className="space-y-4">
      {/* 1. CVM-Calibrated 2-Layer Emergency Reserve (PDF pp. 9 & 32) */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Layers className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
            <div>
              <h2 className="font-display font-bold text-lg">
                Onde guardar a reserva em duas camadas
              </h2>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                {analise.reservaCalibrada.motivoMeses}
              </p>
            </div>
          </div>
          <Badge variant={pctMetaReserva >= 100 ? 'positivo' : 'info'}>
            Meta: {analise.reservaCalibrada.mesesRecomendados} meses (
            {fmt(analise.reservaCalibrada.metaIdealCentavos)})
          </Badge>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-xs tabular-nums">
            <span>
              Reserva atual: <strong>{fmt(saldos.saldoReservaSeparadaCentavos)}</strong> (
              {analise.reservaCalibrada.coberturaAtualMeses.toLocaleString('pt-BR')} meses)
            </span>
            <span>{pctMetaReserva}% da meta calibrada</span>
          </div>
          <ProgressBar
            percent={pctMetaReserva}
            label="Progresso da reserva calibrada"
            tone={pctMetaReserva >= 100 ? 'positivo' : 'primary'}
          />
        </div>

        <p
          className="text-xs rounded-xl p-3 leading-relaxed"
          style={{
            backgroundColor: 'var(--color-primary-soft)',
            color: 'var(--color-text)',
          }}
        >
          <strong>Teste de acesso em duas camadas:</strong> {analise.reservaCalibrada.regraDuasCamadas}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {ALTERNATIVAS_RESERVA_GUIA.map((alt) => (
            <div key={alt.nome} className="surface-subtle p-3 space-y-1 text-xs">
              <p className="font-bold text-sm">{alt.nome}</p>
              <p style={{ color: 'var(--color-text-secondary)' }}>{alt.comoFunciona}</p>
              <p style={{ color: 'var(--color-primary)' }}>
                <strong>O que testar:</strong> {alt.oQueTestar}
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* 2. Net & Real Return Comparator: CDB vs LCI/LCA (PDF p. 33) */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Percent className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
            <div>
              <h2 className="font-display font-bold text-lg">
                Compare rendimento líquido e ganho real (CDB vs. LCI/LCA)
              </h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Rentabilidade anunciada é bruta. Compare pelo líquido descontando IR regressivo e
                inflação (Guia p. 33).
              </p>
            </div>
          </div>
          <Badge variant="info">IR no prazo: {compRF.aliquotaIRPct.toLocaleString('pt-BR')}%</Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          <MoneyInput
            label="Valor aplicado"
            value={rfValorStr}
            onChange={(raw, c) => {
              setRfValorStr(raw);
              setRfValorC(c);
            }}
          />
          <div>
            <label htmlFor="rf-prazo" className="block text-sm font-medium mb-1.5">
              Prazo
            </label>
            <select
              id="rf-prazo"
              value={rfPrazoDias}
              onChange={(e) => setRfPrazoDias(Number(e.target.value))}
              className="input-field text-sm"
            >
              <option value={180}>Até 180d (22,5%)</option>
              <option value={360}>181–360d (20%)</option>
              <option value={365}>361–720d (17,5%)</option>
              <option value={730}>Acima 720d (15%)</option>
            </select>
          </div>
          <div>
            <label htmlFor="rf-cdb" className="block text-sm font-medium mb-1.5">
              CDB bruto (% a.a.)
            </label>
            <input
              id="rf-cdb"
              type="text"
              inputMode="decimal"
              value={rfCdbPct}
              onChange={(e) => setRfCdbPct(e.target.value)}
              className="input-field tabular-nums text-sm"
            />
          </div>
          <div>
            <label htmlFor="rf-lci" className="block text-sm font-medium mb-1.5">
              LCI/LCA isenta (% a.a.)
            </label>
            <input
              id="rf-lci"
              type="text"
              inputMode="decimal"
              value={rfLciPct}
              onChange={(e) => setRfLciPct(e.target.value)}
              className="input-field tabular-nums text-sm"
            />
          </div>
          <div>
            <label htmlFor="rf-ipca" className="block text-sm font-medium mb-1.5">
              Inflação estimada (% a.a.)
            </label>
            <input
              id="rf-ipca"
              type="text"
              inputMode="decimal"
              value={rfIpcaPct}
              onChange={(e) => setRfIpcaPct(e.target.value)}
              className="input-field tabular-nums text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="surface-subtle p-3.5 space-y-1">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              CDB líquido após IR ({compRF.aliquotaIRPct.toLocaleString('pt-BR')}%)
            </p>
            <p className="font-display font-extrabold text-xl tabular-nums">
              {fmt(compRF.cdbGanhoLiquidoCentavos)}
            </p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Taxa líquida: <strong>{compRF.cdbTaxaLiquidaPeriodoPct.toLocaleString('pt-BR')}%</strong> •
              Ganho real: <strong>{compRF.ganhoRealCdbPct.toLocaleString('pt-BR')}%</strong>
            </p>
          </div>

          <div className="surface-subtle p-3.5 space-y-1">
            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              LCI/LCA isenta (PF)
            </p>
            <p className="font-display font-extrabold text-xl tabular-nums">
              {fmt(compRF.lciGanhoLiquidoCentavos)}
            </p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Equivale a um CDB de{' '}
              <strong>{compRF.taxaTributavelEquivalenteLciPct.toLocaleString('pt-BR')}%</strong> •
              Ganho real: <strong>{compRF.ganhoRealLciPct.toLocaleString('pt-BR')}%</strong>
            </p>
          </div>

          <div
            className="rounded-xl p-3.5 border space-y-1"
            style={{
              backgroundColor: 'var(--color-primary-soft)',
              borderColor: 'var(--color-primary-subtle)',
            }}
          >
            <p className="text-xs font-bold uppercase" style={{ color: 'var(--color-primary)' }}>
              Resultado líquido
            </p>
            <p className="font-display font-bold text-base">
              {compRF.melhorOpcao === 'empate'
                ? 'Empate técnico no período'
                : compRF.melhorOpcao === 'lci'
                  ? `LCI/LCA rende ${fmt(compRF.diferencaLiquidaCentavos)} a mais`
                  : `CDB rende ${fmt(compRF.diferencaLiquidaCentavos)} a mais`}
            </p>
            <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
              Confira carência, risco do emissor e teto do FGC (R$ 250 mil por conglomerado).
            </p>
          </div>
        </div>
      </Card>

      {/* 3. Real Purchasing-Power Accumulation & Retirement Planner (PDF pp. 43–44) */}
      <Card padding="lg" className="space-y-4">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
          <div>
            <h2 className="font-display font-bold text-lg">
              Simulador de longo prazo e aposentadoria (em poder de compra de hoje)
            </h2>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Para metas distantes, projete sempre com taxas reais (acima da inflação) e resista a
              exagerar a taxa esperada só para a conta caber (Guia pp. 43–44).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <MoneyInput
            label="Aporte mensal (hoje)"
            value={acAporteStr}
            onChange={(raw, c) => {
              setAcAporteStr(raw);
              setAcAporteC(c);
            }}
          />
          <MoneyInput
            label="Capital inicial (opcional)"
            value={acInicialStr}
            onChange={(raw, c) => {
              setAcInicialStr(raw);
              setAcInicialC(c);
            }}
          />
          <div>
            <label htmlFor="ac-anos" className="block text-sm font-medium mb-1.5">
              Horizonte (anos)
            </label>
            <select
              id="ac-anos"
              value={acAnos}
              onChange={(e) => setAcAnos(Number(e.target.value))}
              className="input-field text-sm"
            >
              {[5, 10, 15, 20, 25, 30].map((y) => (
                <option key={y} value={y}>
                  {y} anos
                </option>
              ))}
            </select>
          </div>
          <MoneyInput
            label="Renda complementar desejada"
            value={acRetiradaStr}
            onChange={(raw, c) => {
              setAcRetiradaStr(raw);
              setAcRetiradaC(c);
            }}
            helperText="Para fase de 30 anos de retiradas"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead>
              <tr
                className="border-b text-left text-[11px] uppercase"
                style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
              >
                <th className="py-2 pr-2">Taxa real líquida</th>
                <th className="py-2 px-2 text-right">Total aportado</th>
                <th className="py-2 px-2 text-right">Saldo em {acAnos} anos</th>
                <th className="py-2 pl-2 text-right">Capital p/ 30 anos de renda</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {cenariosAcum.map((cen) => (
                <tr key={cen.taxaRealAnualPct} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                  <td className="py-2.5 pr-2 font-semibold">
                    {cen.taxaRealAnualPct.toLocaleString('pt-BR')}% a.a. real
                  </td>
                  <td className="py-2.5 px-2 text-right">{fmt(cen.totalAportadoCentavos)}</td>
                  <td className="py-2.5 px-2 text-right font-bold" style={{ color: 'var(--color-primary)' }}>
                    {fmt(cen.saldoFinalRealCentavos)}
                  </td>
                  <td className="py-2.5 pl-2 text-right font-medium">
                    {cen.capitalAposentadoriaNecessarioCentavos
                      ? fmt(cen.capitalAposentadoriaNecessarioCentavos)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="surface-subtle p-3 text-xs flex items-start gap-2" style={{ color: 'var(--color-text-secondary)' }}>
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-primary)' }} />
          <span>
            <strong>Regra da Política de Investimento (Ficha p. 55):</strong> antes de escolher um
            ativo, responda: (1) quando o dinheiro será usado? (2) quanto pode cair em reais sem
            inviabilizar a meta? (3) o aporte mensal é suficiente sem assumir risco excessivo?
          </span>
        </div>
      </Card>
    </div>
  );
};

/**
 * Compact 12-Month Provable Cut Savings Calculator (PDF p. 08) for the Envelopes tab.
 */
export const ProvableCutCalculator: React.FC = () => {
  const { privacidade } = useApp();
  const fmt = (c: Centavos) => formatBRL(c, { privacidade });

  const [antesStr, setAntesStr] = useState('150,00');
  const [antesC, setAntesC] = useState<Centavos | null>(15000);
  const [depoisStr, setDepoisStr] = useState('95,00');
  const [depoisC, setDepoisC] = useState<Centavos | null>(9500);
  const [custoStr, setCustoStr] = useState('110,00');
  const [custoC, setCustoC] = useState<Centavos | null>(11000);

  const res = useMemo(
    () =>
      calcularEconomiaCorte12Meses(
        Math.max(0, antesC ?? 0),
        Math.max(0, depoisC ?? 0),
        Math.max(0, custoC ?? 0),
      ),
    [antesC, depoisC, custoC],
  );

  return (
    <Card padding="lg" className="space-y-3.5">
      <div className="flex items-center gap-2">
        <Calculator className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
        <div>
          <h3 className="font-display font-bold text-base">
            Calculadora de corte com efeito comprovável (12 meses)
          </h3>
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            Economia real = 12 × redução mensal − custos de troca/multa (Guia p. 08).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MoneyInput
          label="Custo atual / mês"
          value={antesStr}
          onChange={(raw, c) => {
            setAntesStr(raw);
            setAntesC(c);
          }}
        />
        <MoneyInput
          label="Novo custo / mês"
          value={depoisStr}
          onChange={(raw, c) => {
            setDepoisStr(raw);
            setDepoisC(c);
          }}
        />
        <MoneyInput
          label="Custo inicial / multa"
          value={custoStr}
          onChange={(raw, c) => {
            setCustoStr(raw);
            setCustoC(c);
          }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="surface-subtle p-3">
          <p style={{ color: 'var(--color-text-muted)' }}>Redução mensal</p>
          <p className="font-display font-bold text-base mt-0.5 tabular-nums">
            {fmt(res.reducaoMensalCentavos)}
          </p>
        </div>
        <div className="surface-subtle p-3">
          <p style={{ color: 'var(--color-text-muted)' }}>Retorno do custo inicial</p>
          <p className="font-display font-bold text-base mt-0.5 tabular-nums">
            {res.mesesPayback !== null ? `${res.mesesPayback.toLocaleString('pt-BR')} meses` : '—'}
          </p>
        </div>
        <div
          className="rounded-xl p-3 border"
          style={{
            backgroundColor: res.valeAPenaEm12Meses
              ? 'var(--color-success-bg)'
              : 'var(--color-warning-bg)',
            borderColor: res.valeAPenaEm12Meses
              ? 'var(--color-success-border)'
              : 'var(--color-warning-border)',
          }}
        >
          <p style={{ color: 'var(--color-text-muted)' }}>Economia líquida em 12 meses</p>
          <p
            className="font-display font-extrabold text-base mt-0.5 tabular-nums"
            style={{
              color: res.valeAPenaEm12Meses ? 'var(--color-success)' : 'var(--color-warning)',
            }}
          >
            {fmt(res.economia12MesesCentavos)}
          </p>
        </div>
      </div>
    </Card>
  );
};
