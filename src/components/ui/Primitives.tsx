import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  Minus,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import type { Centavos } from '../../domain/types';
import { formatBRL, mascararTextoSePrivado, parseBRLParaCentavos } from '../../domain/money';
import { GLOSSARIO_FINANCEIRO } from '../../domain/assistant';
import { useApp } from '../../state/AppContext';

// ============================================================================
// MoneyText — Tabular numerals, privacy-aware, optional sign/semantic icon
// ============================================================================

export const MoneyText: React.FC<{
  value: Centavos | null | undefined;
  showSign?: boolean;
  className?: string;
  colorize?: boolean;
}> = ({ value, showSign = false, className = '', colorize = false }) => {
  const { privacidade } = useApp();
  const formatted = formatBRL(value, { privacidade, mostrarSinal: showSign });

  let colorStyle: React.CSSProperties | undefined;
  if (colorize && value !== null && value !== undefined) {
    if (value < 0) colorStyle = { color: 'var(--color-danger)' };
    else if (value > 0) colorStyle = { color: 'var(--color-success)' };
  }

  return (
    <span className={`money tabular-nums ${className}`} style={colorStyle}>
      {formatted}
    </span>
  );
};

// ============================================================================
// Badge — Never relies on color alone (uses icon or clear text label)
// ============================================================================

export type BadgeVariant =
  | 'neutro'
  | 'positivo'
  | 'atencao'
  | 'critico'
  | 'info'
  | 'estimativa'
  | 'realizado'
  | 'projetado';

const BADGE_STYLES: Record<
  BadgeVariant,
  { bg: string; color: string; border: string }
> = {
  neutro: {
    bg: 'var(--color-surface-muted)',
    color: 'var(--color-text-secondary)',
    border: 'var(--color-border)',
  },
  positivo: {
    bg: 'var(--color-success-bg)',
    color: 'var(--color-success)',
    border: 'var(--color-success-border)',
  },
  realizado: {
    bg: 'var(--color-success-bg)',
    color: 'var(--color-success)',
    border: 'var(--color-success-border)',
  },
  atencao: {
    bg: 'var(--color-warning-bg)',
    color: 'var(--color-warning)',
    border: 'var(--color-warning-border)',
  },
  estimativa: {
    bg: 'var(--color-warning-bg)',
    color: 'var(--color-warning)',
    border: 'var(--color-warning-border)',
  },
  critico: {
    bg: 'var(--color-danger-bg)',
    color: 'var(--color-danger)',
    border: 'var(--color-danger-border)',
  },
  info: {
    bg: 'var(--color-info-bg)',
    color: 'var(--color-info)',
    border: 'var(--color-info-border)',
  },
  projetado: {
    bg: 'var(--color-info-bg)',
    color: 'var(--color-info)',
    border: 'var(--color-info-border)',
  },
};

export const Badge: React.FC<{
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}> = ({ variant = 'neutro', children, className = '' }) => {
  const s = BADGE_STYLES[variant];
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold leading-5 whitespace-nowrap ${className}`}
      style={{
        backgroundColor: s.bg,
        color: s.color,
        border: `1px solid ${s.border}`,
      }}
    >
      {children}
    </span>
  );
};

// ============================================================================
// Card & ProgressBar
// ============================================================================

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
  padding?: 'sm' | 'md' | 'lg';
}> = ({ children, className = '', interactive = false, padding = 'md' }) => {
  const padClass = padding === 'sm' ? 'p-3.5 sm:p-4' : padding === 'lg' ? 'p-5 sm:p-6' : 'p-4 sm:p-5';
  return (
    <div
      className={`surface-card ${interactive ? 'surface-card-interactive' : ''} ${padClass} ${className}`}
    >
      {children}
    </div>
  );
};

export const ProgressBar: React.FC<{
  percent: number;
  label: string;
  tone?: 'primary' | 'positivo' | 'atencao' | 'critico';
}> = ({ percent, label, tone = 'primary' }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const fillMap = {
    primary: 'var(--color-primary)',
    positivo: 'var(--color-success)',
    atencao: 'var(--color-warning)',
    critico: 'var(--color-danger)',
  };

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="w-full h-2.5 rounded-full overflow-hidden"
      style={{ backgroundColor: 'var(--color-surface-muted)' }}
    >
      <div
        className="h-full rounded-full transition-all duration-200"
        style={{
          width: `${clamped}%`,
          backgroundColor: fillMap[tone],
        }}
      />
    </div>
  );
};

// ============================================================================
// AlertBanner — Respectful, objective, non-judgmental status callout
// ============================================================================

export const AlertBanner: React.FC<{
  severity: 'critico' | 'atencao' | 'info' | 'positivo';
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ severity, title, description, action, className = '' }) => {
  const { privacidade } = useApp();
  const styles = BADGE_STYLES[severity];
  const Icon =
    severity === 'critico'
      ? AlertCircle
      : severity === 'atencao'
        ? AlertTriangle
        : severity === 'positivo'
          ? CheckCircle2
          : Info;

  return (
    <div
      role={severity === 'critico' || severity === 'atencao' ? 'alert' : 'status'}
      className={`rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${className}`}
      style={{
        backgroundColor: styles.bg,
        border: `1px solid ${styles.border}`,
      }}
    >
      <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
        <Icon
          className="w-5 h-5 shrink-0 mt-0.5"
          style={{ color: styles.color }}
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="font-semibold text-sm sm:text-base leading-snug" style={{ color: 'var(--color-text)' }}>
            {mascararTextoSePrivado(title, privacidade)}
          </p>
          {description && (
            <p className="text-xs sm:text-sm mt-0.5 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {mascararTextoSePrivado(description, privacidade)}
            </p>
          )}
        </div>
      </div>
      {action && <div className="shrink-0 flex flex-wrap gap-2">{action}</div>}
    </div>
  );
};

// ============================================================================
// MoneyInput — Brazilian BRL decimal comma input with instant validation
// ============================================================================

export const MoneyInput: React.FC<{
  id?: string;
  label: string;
  value: string;
  onChange: (raw: string, centavos: Centavos | null) => void;
  placeholder?: string;
  allowNegative?: boolean;
  helperText?: string;
  error?: string | null;
  autoFocus?: boolean;
  size?: 'normal' | 'hero';
}> = ({
  id,
  label,
  value,
  onChange,
  placeholder = '0,00',
  allowNegative = false,
  helperText,
  error,
  autoFocus = false,
  size = 'normal',
}) => {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const { privacidade } = useApp();
  const [focado, setFocado] = useState(false);
  const parsed = parseBRLParaCentavos(value);
  const invalidNeg = !allowNegative && parsed !== null && parsed < 0;
  const invalidFormat =
    value.trim() !== '' &&
    parsed === null &&
    !(allowNegative && value.trim() === '-');
  const exibirMascara = privacidade && !focado && value.trim() !== '';

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={fieldId}
        className="block text-sm font-medium"
        style={{ color: 'var(--color-text)' }}
      >
        {label}
      </label>
      <div className="relative">
        <span
          className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-semibold select-none ${
            size === 'hero' ? 'text-lg' : 'text-sm'
          }`}
          style={{ color: 'var(--color-text-muted)' }}
          aria-hidden="true"
        >
          R$
        </span>
        <input
          id={fieldId}
          type="text"
          inputMode="decimal"
          enterKeyHint="done"
          autoFocus={autoFocus}
          value={exibirMascara ? '••••••' : value}
          placeholder={placeholder}
          onFocus={() => setFocado(true)}
          onBlur={() => setFocado(false)}
          onChange={(e) => {
            const raw = e.target.value;
            const c = parseBRLParaCentavos(raw);
            onChange(raw, !allowNegative && c !== null && c < 0 ? null : c);
          }}
          className={`input-field tabular-nums pl-11 ${
            size === 'hero' ? 'text-2xl font-display font-bold min-h-[56px]' : ''
          }`}
          aria-invalid={Boolean(error || invalidNeg || invalidFormat)}
        />
      </div>
      {(error || invalidNeg || invalidFormat) && (
        <p className="text-xs font-medium" style={{ color: 'var(--color-danger)' }}>
          {error ??
            (invalidNeg
              ? 'Informe um valor positivo em reais (ex.: 45,90).'
              : 'Formato inválido — use vírgula para centavos (ex.: 45,90 ou 1.250,00).')}
        </p>
      )}
      {!error && !invalidNeg && !invalidFormat && helperText && (
        <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          {helperText}
        </p>
      )}
    </div>
  );
};

// ============================================================================
// IntegerInput — Free-editing integer field (Android + iOS numeric keypad)
// Never snaps back to "1" or "0" on Backspace; optional ergonomic − / + stepper
// ============================================================================

export const IntegerInput: React.FC<{
  id?: string;
  ariaLabel?: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
  fallbackValue?: number;
  showStepper?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
}> = ({
  id,
  ariaLabel,
  value,
  onChange,
  min = 0,
  max = 999,
  allowEmpty = false,
  fallbackValue,
  showStepper = false,
  placeholder,
  disabled = false,
  className = '',
  inputClassName = '',
}) => {
  const [texto, setTexto] = useState<string>(() => (value === null ? '' : String(value)));
  const focadoRef = useRef(false);

  // Sync external updates (e.g. parent reset or sibling button) without interrupting active typing
  useEffect(() => {
    if (focadoRef.current) return;
    setTexto(value === null ? '' : String(value));
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let apenasDigitos = e.target.value.replace(/\D/g, '');
    if (apenasDigitos.length > 1) {
      apenasDigitos = apenasDigitos.replace(/^0+/, '') || '0';
    }

    if (apenasDigitos === '') {
      setTexto('');
      if (allowEmpty) onChange(null);
      return;
    }

    const parsed = Number.parseInt(apenasDigitos, 10);
    if (Number.isInteger(parsed)) {
      if (parsed > max) {
        setTexto(String(max));
        onChange(max);
      } else {
        setTexto(apenasDigitos);
        if (parsed >= min) {
          onChange(parsed);
        }
      }
    }
  };

  const handleBlur = () => {
    focadoRef.current = false;
    if (texto.trim() === '') {
      if (allowEmpty) {
        onChange(null);
        setTexto('');
      } else {
        const padrao = Math.max(min, Math.min(max, fallbackValue ?? value ?? min));
        onChange(padrao);
        setTexto(String(padrao));
      }
      return;
    }

    const parsed = Number.parseInt(texto, 10);
    const clamped = Number.isInteger(parsed)
      ? Math.max(min, Math.min(max, parsed))
      : Math.max(min, Math.min(max, fallbackValue ?? min));
    onChange(clamped);
    setTexto(String(clamped));
  };

  const ajustarPasso = (delta: number) => {
    if (disabled) return;
    const base =
      texto.trim() !== '' && Number.isInteger(Number.parseInt(texto, 10))
        ? Number.parseInt(texto, 10)
        : (value ?? fallbackValue ?? min);
    const proximo = Math.max(min, Math.min(max, base + delta));
    setTexto(String(proximo));
    onChange(proximo);
  };

  const valorNumericoAtual =
    texto.trim() !== '' && Number.isInteger(Number.parseInt(texto, 10))
      ? Number.parseInt(texto, 10)
      : (value ?? min);

  if (!showStepper) {
    return (
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        enterKeyHint="done"
        autoComplete="off"
        aria-label={ariaLabel}
        disabled={disabled}
        value={texto}
        placeholder={placeholder}
        onFocus={() => {
          focadoRef.current = true;
        }}
        onChange={handleChange}
        onBlur={handleBlur}
        className={`input-field tabular-nums ${inputClassName} ${className}`.trim()}
      />
    );
  }

  return (
    <div className={`flex items-center gap-1.5 ${className}`.trim()}>
      <button
        type="button"
        disabled={disabled || valorNumericoAtual <= min}
        onClick={() => ajustarPasso(-1)}
        aria-label={`Diminuir ${ariaLabel ?? 'quantidade'}`}
        className="min-w-[44px] min-h-[44px] rounded-xl border inline-flex items-center justify-center shrink-0 active:scale-95 transition-transform disabled:opacity-40"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border-strong)',
          color: 'var(--color-text)',
        }}
      >
        <Minus className="w-4 h-4" />
      </button>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        enterKeyHint="done"
        autoComplete="off"
        aria-label={ariaLabel}
        disabled={disabled}
        value={texto}
        placeholder={placeholder}
        onFocus={() => {
          focadoRef.current = true;
        }}
        onChange={handleChange}
        onBlur={handleBlur}
        className={`input-field tabular-nums text-center font-semibold min-w-0 flex-1 ${inputClassName}`.trim()}
      />
      <button
        type="button"
        disabled={disabled || valorNumericoAtual >= max}
        onClick={() => ajustarPasso(1)}
        aria-label={`Aumentar ${ariaLabel ?? 'quantidade'}`}
        className="min-w-[44px] min-h-[44px] rounded-xl border inline-flex items-center justify-center shrink-0 active:scale-95 transition-transform disabled:opacity-40"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderColor: 'var(--color-border-strong)',
          color: 'var(--color-text)',
        }}
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
};

// ============================================================================
// GlossaryTooltip — MD3 Mobile Bottom Sheet + Centered Desktop Popover (Zero edge clipping!)
// ============================================================================

export const GlossaryTooltip: React.FC<{
  termoId: string;
  label?: string;
}> = ({ termoId, label }) => {
  const [aberto, setAberto] = useState(false);
  const { plataforma } = useApp();
  const termo = GLOSSARIO_FINANCEIRO.find((g) => g.id === termoId);

  useEffect(() => {
    if (!aberto) return;
    const unlock = lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unlock();
      window.removeEventListener('keydown', onKey);
    };
  }, [aberto]);

  if (!termo) return null;

  return (
    <span className="inline-flex items-center">
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-expanded={aberto}
        aria-label={`Explicação sobre ${label ?? termo.termo}`}
        className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] -my-2 -mx-1 rounded-full hover:opacity-85 active:scale-95 transition-transform"
        style={{ color: 'var(--color-info)' }}
      >
        <HelpCircle className="w-4 h-4" aria-hidden="true" />
      </button>
      {aberto &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            style={{ backgroundColor: 'rgba(11, 18, 32, 0.56)', backdropFilter: 'blur(3px)' }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setAberto(false);
            }}
          >
            <span
              role="dialog"
              aria-modal="true"
              aria-label={termo.termo}
              className={`w-full sm:max-w-md max-h-[85dvh] overflow-y-auto overscroll-contain ${
                plataforma.ehIOS ? 'rounded-t-[20px]' : 'rounded-t-[28px]'
              } sm:rounded-2xl p-5 pb-safe text-left block`}
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border-strong)',
                boxShadow: 'var(--shadow-modal)',
              }}
            >
              {/* Platform-native bottom-sheet grabber cue */}
              <span
                className={`sm:hidden block rounded-full mx-auto mb-3.5 ${
                  plataforma.ehIOS ? 'w-9 h-[5px] opacity-70' : 'w-10 h-1'
                }`}
                style={{ backgroundColor: 'var(--color-border-strong)' }}
                aria-hidden="true"
              />
              <span className="flex items-start justify-between gap-2 mb-2">
                <span className="font-display font-bold text-base" style={{ color: 'var(--color-text)' }}>
                  {termo.termo}
                </span>
                <button
                  type="button"
                  onClick={() => setAberto(false)}
                  aria-label="Fechar explicação"
                  className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 inline-flex items-center justify-center rounded-xl"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  <X className="w-5 h-5" />
                </button>
              </span>
              <span className="block text-sm font-medium mb-2" style={{ color: 'var(--color-primary)' }}>
                {termo.resumoCurto}
              </span>
              <span className="block text-sm leading-relaxed mb-3" style={{ color: 'var(--color-text-secondary)' }}>
                {termo.explicacaoPratica}
              </span>
              <span
                className="block text-xs sm:text-sm rounded-xl p-3"
                style={{
                  backgroundColor: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                }}
              >
                <strong>No Prumo:</strong> {termo.comoAplicarAqui}
              </span>
            </span>
          </span>,
          document.body,
        )}
    </span>
  );
};

// ============================================================================
// Accessible Modal / Material Design 3 Responsive Bottom Sheet
// ============================================================================

// Reference-counted body scroll lock prevents overlapping modals from ever leaving body permanently locked!
let activeScrollLocks = 0;

function lockBodyScroll(): () => void {
  activeScrollLocks += 1;
  if (activeScrollLocks === 1) {
    document.body.style.overflow = 'hidden';
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeScrollLocks = Math.max(0, activeScrollLocks - 1);
    if (activeScrollLocks === 0) {
      document.body.style.overflow = '';
    }
  };
}

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'md', footer, children }) => {
  const titleId = useId();
  const { plataforma } = useApp();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const unlock = lockBodyScroll();

    const getFocusables = (): HTMLElement[] => {
      const container = dialogRef.current;
      if (!container) return [];
      return Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };

    // Move focus inside dialog if no child autoFocused
    const container = dialogRef.current;
    if (container && !container.contains(document.activeElement)) {
      const first = getFocusables()[0];
      if (first) first.focus();
      else container.focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusables();
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !dialogRef.current?.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !dialogRef.current?.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unlock();
      window.removeEventListener('keydown', onKey);
      if (previousFocus && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  const maxMap = {
    sm: 'max-w-md',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(11, 18, 32, 0.58)', backdropFilter: 'blur(3px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`w-full ${maxMap[maxWidth]} max-h-[90dvh] flex flex-col ${
          plataforma.ehIOS ? 'rounded-t-[20px]' : 'rounded-t-[28px]'
        } sm:rounded-2xl overflow-hidden`}
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        {/* Platform-native bottom-sheet grabber cue on mobile (HIG slim pill on iOS, MD3 pill on Android) */}
        <div className="sm:hidden pt-2.5 pb-0.5 flex justify-center shrink-0" aria-hidden="true">
          <div
            className={plataforma.ehIOS ? 'w-9 h-[5px] rounded-full opacity-70' : 'w-10 h-1 rounded-full'}
            style={{ backgroundColor: 'var(--color-border-strong)' }}
          />
        </div>

        <div
          className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b shrink-0"
          style={{ borderColor: 'var(--color-border)' }}
        >
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-display font-bold text-base sm:text-lg leading-snug"
              style={{ color: 'var(--color-text)' }}
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs sm:text-sm mt-0.5 leading-snug" style={{ color: 'var(--color-text-secondary)' }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="min-w-[48px] min-h-[48px] -mr-2.5 -mt-1.5 inline-flex items-center justify-center rounded-xl hover:opacity-80 active:scale-95"
            style={{ color: 'var(--color-text-secondary)' }}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div
          className={`p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 min-h-0 touch-pan-y ${footer ? '' : 'pb-safe'}`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {children}
        </div>

        {footer && (
          <div
            className="px-4 sm:px-5 py-3 border-t shrink-0 pb-safe"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

// ============================================================================
// EmptyState & ToastStack
// ============================================================================

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="surface-subtle p-8 text-center flex flex-col items-center justify-center gap-3">
    <div
      className="w-12 h-12 rounded-2xl flex items-center justify-center"
      style={{ backgroundColor: 'var(--color-surface-muted)', color: 'var(--color-primary)' }}
    >
      {icon}
    </div>
    <h3 className="font-display font-bold text-base" style={{ color: 'var(--color-text)' }}>
      {title}
    </h3>
    <p className="text-sm max-w-md" style={{ color: 'var(--color-text-secondary)' }}>
      {description}
    </p>
    {action && <div className="mt-1">{action}</div>}
  </div>
);

export const ToastStack: React.FC = () => {
  const { toasts, dispensarToast, desfazerUltimaAcao, privacidade } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed z-[60] toast-mobile-offset right-3 sm:right-5 left-3 sm:left-auto flex flex-col gap-2 max-w-md pointer-events-none"
    >
      {toasts.map((t) => {
        const s =
          t.tipo === 'sucesso'
            ? BADGE_STYLES.positivo
            : t.tipo === 'erro'
              ? BADGE_STYLES.critico
              : t.tipo === 'atencao'
                ? BADGE_STYLES.atencao
                : BADGE_STYLES.info;
        return (
          <div
            key={t.id}
            className="pointer-events-auto rounded-2xl p-3.5 flex items-start justify-between gap-3"
            style={{
              backgroundColor: 'var(--color-surface)',
              border: `1px solid ${s.border}`,
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <div className="min-w-0">
              <p className="font-semibold text-sm" style={{ color: 'var(--color-text)' }}>
                {mascararTextoSePrivado(t.titulo, privacidade)}
              </p>
              {t.descricao && (
                <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                  {mascararTextoSePrivado(t.descricao, privacidade)}
                </p>
              )}
              {t.podeDesfazer && (
                <button
                  type="button"
                  onClick={() => {
                    void desfazerUltimaAcao();
                    dispensarToast(t.id);
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-lg"
                  style={{
                    backgroundColor: 'var(--color-primary-subtle)',
                    color: 'var(--color-primary)',
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Desfazer
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => dispensarToast(t.id)}
              aria-label="Dispensar aviso"
              className="p-1 rounded-lg shrink-0"
              style={{ color: 'var(--color-text-muted)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
