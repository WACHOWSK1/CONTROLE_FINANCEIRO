import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Compass,
  Lightbulb,
  ListChecks,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { EstadoApp } from '../../domain/types';
import { interpretarRealidadeFinanceira } from '../../domain/advisor';
import { calcularSaldosContas } from '../../domain/cashflow';
import { formatBRL, mascararTextoSePrivado } from '../../domain/money';
import { formatarDataBR } from '../../domain/date';
import { Badge, Card, MoneyText } from '../ui/Primitives';
import { useApp } from '../../state/AppContext';

interface InterviewDiagnosisSummaryProps {
  estado: EstadoApp;
  privacidade?: boolean;
}

/**
 * Rich, transparent post-interview Reality Interpretation & Action Plan card.
 * Shown at the end of BOTH setup interviews so the user immediately sees:
 * 1) Their diagnosed financial reality (PDF p. 03 Triage)
 * 2) Recommended budgeting method & habit tweak (PDF pp. 05 & 11)
 * 3) Calibrated CVM emergency reserve & 13-week minimum balance (PDF pp. 06 & 09)
 * 4) Top 3 concrete, tailored next steps + 90-day roadmap preview (PDF p. 49)
 */
export const InterviewDiagnosisSummary: React.FC<InterviewDiagnosisSummaryProps> = ({
  estado,
  privacidade: privacidadeProp,
}) => {
  const { privacidade: privacidadeApp } = useApp();
  const privacidade = privacidadeProp ?? privacidadeApp;
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);
  const fmt = (c: number | null | undefined) => formatBRL(c, { privacidade });

  const analise = useMemo(() => interpretarRealidadeFinanceira(estado), [estado]);
  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);

  const tomEstilo =
    analise.severidade === 'critico'
      ? {
          bg: 'var(--color-danger-bg)',
          border: 'var(--color-danger-border)',
          color: 'var(--color-danger)',
          badge: 'critico' as const,
        }
      : analise.severidade === 'atencao'
        ? {
            bg: 'var(--color-warning-bg)',
            border: 'var(--color-warning-border)',
            color: 'var(--color-warning)',
            badge: 'atencao' as const,
          }
        : analise.severidade === 'positivo'
          ? {
              bg: 'var(--color-success-bg)',
              border: 'var(--color-success-border)',
              color: 'var(--color-success)',
              badge: 'positivo' as const,
            }
          : {
              bg: 'var(--color-info-bg)',
              border: 'var(--color-info-border)',
              color: 'var(--color-info)',
              badge: 'info' as const,
            };

  return (
    <div className="space-y-4">
      {/* 1. Primary Reality Diagnosis Banner (PDF p. 03 Triage) */}
      <div
        className="rounded-2xl p-4 sm:p-5 space-y-3 border-2"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: tomEstilo.border,
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0"
              style={{ backgroundColor: tomEstilo.bg, color: tomEstilo.color }}
              aria-hidden="true"
            >
              <Compass className="w-4 h-4" />
            </span>
            <Badge variant={tomEstilo.badge}>{analise.situacaoSelo}</Badge>
          </div>
          <span className="text-[11px] font-semibold" style={{ color: 'var(--color-text-muted)' }}>
            Leitura baseada nos seus números
          </span>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display font-extrabold text-lg sm:text-xl leading-snug">
            {mask(analise.situacaoTitulo)}
          </h2>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            {mask(analise.leituraRealidade)}
          </p>
        </div>

        <div
          className="rounded-xl p-3.5 text-xs sm:text-sm leading-relaxed"
          style={{
            backgroundColor: tomEstilo.bg,
            color: 'var(--color-text)',
          }}
        >
          <strong>Direcionamento imediato:</strong> {mask(analise.primeiraAcaoGuia)}
        </div>
      </div>

      {/* 2. Key Numbers Snapshot (4 crisp tiles) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="surface-card p-3.5 min-w-0">
          <p className="text-[11px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
            Saldo real em conta
          </p>
          <p className="font-display font-extrabold text-lg mt-0.5 tabular-nums">
            <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
            Sem limite bancário
          </p>
        </div>

        <div className="surface-card p-3.5">
          <p className="text-[11px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
            Menor saldo (13 semanas)
          </p>
          <p className="font-display font-extrabold text-lg mt-0.5 tabular-nums">
            <MoneyText value={analise.fluxo13Semanas.menorSaldoProjetadoCentavos} colorize />
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
            {analise.fluxo13Semanas.reforcoNecessarioCentavos > 0
              ? `Reforço: ${fmt(analise.fluxo13Semanas.reforcoNecessarioCentavos)} (${formatarDataBR(analise.fluxo13Semanas.dataMenorSaldo)})`
              : `Acima do piso de ${fmt(analise.fluxo13Semanas.pisoCaixaDesejadoCentavos)}`}
          </p>
        </div>

        <div className="surface-card p-3.5">
          <p className="text-[11px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
            Reserva calibrada ({analise.reservaCalibrada.mesesRecomendados}m)
          </p>
          <p className="font-display font-extrabold text-lg mt-0.5 tabular-nums">
            {fmt(analise.reservaCalibrada.metaIdealCentavos)}
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
            Hoje: {fmt(saldos.saldoReservaSeparadaCentavos)} • 1º degrau:{' '}
            {fmt(analise.reservaCalibrada.metaPrimeiroDegrauCentavos)}
          </p>
        </div>

        <div className="surface-card p-3.5">
          <p className="text-[11px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
            Limite realista p/ acordos
          </p>
          <p className="font-display font-extrabold text-lg mt-0.5 tabular-nums">
            {fmt(analise.negociacao.limiteMensalRealistaCentavos)}
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
            Máximo seguro por mês
          </p>
        </div>
      </div>

      {/* 3. Recommended Budget Method & Behavioral Tweak (PDF pp. 05 & 11) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card padding="md" className="space-y-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
            <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>
              Método recomendado para você
            </p>
          </div>
          <p className="font-display font-bold text-base">{analise.metodoOrcamento.nome}</p>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            {mask(analise.metodoOrcamento.motivoEscolha)}
          </p>
        </Card>

        <Card padding="md" className="space-y-2">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 shrink-0" style={{ color: 'var(--color-warning)' }} />
            <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-warning)' }}>
              Hábito de alto impacto
            </p>
          </div>
          <p className="font-display font-bold text-sm leading-snug">
            {analise.intervencaoComportamental.desafio}
          </p>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            {mask(analise.intervencaoComportamental.mudancaRotina)}
          </p>
        </Card>
      </div>

      {/* 4. Top 3 Tailored Improvement Steps */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
            <h3 className="font-display font-bold text-base">
              Seus primeiros passos para melhorar
            </h3>
          </div>
          <Badge variant="positivo">Plano personalizado</Badge>
        </div>

        <ol className="space-y-2.5">
          {analise.planoMelhoria.slice(0, 3).map((rec, idx) => (
            <li
              key={rec.id}
              className="surface-subtle p-3 flex items-start gap-3"
            >
              <span
                className="w-6 h-6 rounded-full shrink-0 text-xs font-bold flex items-center justify-center mt-0.5"
                style={{
                  backgroundColor:
                    rec.severidade === 'critico'
                      ? 'var(--color-danger-bg)'
                      : rec.severidade === 'atencao'
                        ? 'var(--color-warning-bg)'
                        : 'var(--color-primary-subtle)',
                  color:
                    rec.severidade === 'critico'
                      ? 'var(--color-danger)'
                      : rec.severidade === 'atencao'
                        ? 'var(--color-warning)'
                        : 'var(--color-primary)',
                }}
              >
                {idx + 1}
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-sm leading-snug">{mask(rec.titulo)}</p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  {mask(rec.oQueFazer)}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div
          className="pt-2 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-secondary)' }}
        >
          <span className="inline-flex items-center gap-1.5">
            <ListChecks className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
            Seu <strong>Plano interativo de 90 dias</strong> já foi gerado na{' '}
            {estado.planejamento.modoRecuperacaoAtivo
              ? 'aba Dúvidas e Dicas'
              : 'aba Assistente e Educação'}
            .
          </span>
          <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--color-success)' }}>
            <ShieldCheck className="w-3.5 h-3.5" />
            100% off-line
          </span>
        </div>
      </Card>

      {analise.rendaIrregularGuia.aplicavel && (
        <div
          className="rounded-2xl p-3.5 border text-xs leading-relaxed flex items-start gap-2.5"
          style={{
            backgroundColor: 'var(--color-info-bg)',
            borderColor: 'var(--color-info-border)',
            color: 'var(--color-text)',
          }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-info)' }} />
          <div>
            <strong>Dica para renda variável / negócio:</strong>{' '}
            {mask(analise.rendaIrregularGuia.dicaPrincipal)}
          </div>
        </div>
      )}
    </div>
  );
};
