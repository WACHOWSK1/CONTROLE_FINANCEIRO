import React, { useState } from 'react';
import { ArrowRight, Ban, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { mascararTextoSePrivado } from '../../domain/money';
import { Badge } from './Primitives';

export interface AssistantPageGuideProps {
  /** Short badge label, e.g. "Assistente • Cartões" */
  selo?: string;
  /** Plain-Portuguese verdict / headline for this screen */
  titulo: string;
  /** Short 1-2 sentence explanation of what this screen does & current situation */
  resumo: string;
  /** Optional concrete "what to avoid" note for this screen */
  dicaEvitar?: string;
  /** Optional single clear primary action button */
  acaoPrincipal?: {
    rotulo: string;
    onClick: () => void;
  };
  /** Optional secondary action button */
  acaoSecundaria?: {
    rotulo: string;
    onClick: () => void;
  };
  /** Visual emphasis tone */
  tom?: 'padrao' | 'atencao' | 'critico' | 'positivo';
}

/**
 * Contextual inline assistant banner displayed at the top of every page
 * ONLY when Modo Assistente (modoRecuperacaoAtivo) is enabled.
 * Automatically masks currency values in Privacy Mode and offers a 1-tap switch to Full Mode.
 */
export const AssistantPageGuide: React.FC<AssistantPageGuideProps> = ({
  selo = 'Modo Assistente',
  titulo,
  resumo,
  dicaEvitar,
  acaoPrincipal,
  acaoSecundaria,
  tom = 'padrao',
}) => {
  const { estado, privacidade, alternarModoRecuperacao } = useApp();

  if (!estado.planejamento.modoRecuperacaoAtivo) return null;

  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);

  const cores =
    tom === 'critico'
      ? {
          bg: 'var(--color-danger-bg)',
          border: 'var(--color-danger-border)',
          iconColor: 'var(--color-danger)',
          badge: 'critico' as const,
        }
      : tom === 'atencao'
        ? {
            bg: 'var(--color-warning-bg)',
            border: 'var(--color-warning-border)',
            iconColor: 'var(--color-warning)',
            badge: 'atencao' as const,
          }
        : tom === 'positivo'
          ? {
              bg: 'var(--color-success-bg)',
              border: 'var(--color-success-border)',
              iconColor: 'var(--color-success)',
              badge: 'positivo' as const,
            }
          : {
              bg: 'var(--color-primary-soft)',
              border: 'var(--color-primary-subtle)',
              iconColor: 'var(--color-primary)',
              badge: 'info' as const,
            };

  return (
    <section
      aria-label={selo}
      className="no-print rounded-2xl p-4 sm:p-5 space-y-3 border"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderColor: cores.border,
        boxShadow: 'var(--shadow-sm)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="w-7 h-7 rounded-xl inline-flex items-center justify-center shrink-0"
            style={{ backgroundColor: cores.bg, color: cores.iconColor }}
            aria-hidden="true"
          >
            <Sparkles className="w-4 h-4" />
          </span>
          <Badge variant={cores.badge}>{selo}</Badge>
        </div>
        <button
          type="button"
          onClick={alternarModoRecuperacao}
          className="text-xs font-semibold underline"
          style={{ color: 'var(--color-text-secondary)' }}
        >
          Desativar assistente (ver completo)
        </button>
      </div>

      <div className="space-y-1">
        <h2 className="font-display font-bold text-base sm:text-lg leading-snug">
          {mask(titulo)}
        </h2>
        <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
          {mask(resumo)}
        </p>
      </div>

      {dicaEvitar && (
        <div
          className="rounded-xl px-3 py-2.5 flex items-start gap-2 text-xs leading-relaxed"
          style={{
            backgroundColor: 'var(--color-surface-subtle)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <Ban className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-danger)' }} aria-hidden="true" />
          <span>
            <strong style={{ color: 'var(--color-text)' }}>Evite aqui:</strong> {mask(dicaEvitar)}
          </span>
        </div>
      )}

      {(acaoPrincipal || acaoSecundaria) && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {acaoPrincipal && (
            <button
              type="button"
              onClick={acaoPrincipal.onClick}
              className="btn-base btn-sm btn-primary w-full sm:w-auto"
            >
              {acaoPrincipal.rotulo}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {acaoSecundaria && (
            <button
              type="button"
              onClick={acaoSecundaria.onClick}
              className="btn-base btn-sm btn-secondary w-full sm:w-auto"
            >
              {acaoSecundaria.rotulo}
            </button>
          )}
        </div>
      )}
    </section>
  );
};

export interface AdvancedDisclosureProps {
  titulo: string;
  subtitulo?: string;
  rotuloOcultar?: string;
  children: React.ReactNode;
}

/**
 * Progressive-disclosure wrapper for dense charts & advanced tools:
 * - In Painel Completo (modoRecuperacaoAtivo === false): renders children directly.
 * - In Modo Assistente (modoRecuperacaoAtivo === true): keeps technical charts/tools collapsed
 *   behind a single clear button so beginners are never overwhelmed.
 */
export const AdvancedDisclosure: React.FC<AdvancedDisclosureProps> = ({
  titulo,
  subtitulo,
  rotuloOcultar = 'Ocultar parte avançada',
  children,
}) => {
  const { estado } = useApp();
  const [aberto, setAberto] = useState(false);

  if (!estado.planejamento.modoRecuperacaoAtivo) {
    return <>{children}</>;
  }

  if (!aberto) {
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-expanded={false}
        className="w-full min-h-[54px] rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 text-left transition-colors"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border-strong)',
        }}
      >
        <span className="min-w-0">
          <span className="block font-semibold text-sm">{titulo}</span>
          {subtitulo && (
            <span
              className="block text-xs mt-0.5 leading-relaxed"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {subtitulo}
            </span>
          )}
        </span>
        <ChevronDown className="w-5 h-5 shrink-0" style={{ color: 'var(--color-primary)' }} />
      </button>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setAberto(false)}
          aria-expanded={true}
          className="inline-flex items-center gap-1 text-xs font-semibold"
          style={{ color: 'var(--color-primary)' }}
        >
          <ChevronUp className="w-4 h-4" />
          {rotuloOcultar}
        </button>
      </div>
      {children}
    </div>
  );
};
