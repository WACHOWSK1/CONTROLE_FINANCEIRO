import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  Home,
  Landmark,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sun,
  Target,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp, type RotaApp } from '../../state/AppContext';
import { adicionarMeses, formatarCompetenciaBR } from '../../domain/date';
import { calcularQuantoCabeGastarHoje } from '../../domain/cashflow';
import { AlertBanner, Badge } from '../ui/Primitives';

interface NavItem {
  id: RotaApp;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  grupo: 'dia' | 'plano' | 'sistema';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'hoje', label: 'Hoje', shortLabel: 'Hoje', icon: Home, grupo: 'dia' },
  {
    id: 'calendario',
    label: 'Calendário e Extrato',
    shortLabel: 'Calendário',
    icon: CalendarDays,
    grupo: 'dia',
  },
  {
    id: 'cartoes',
    label: 'Cartões e Assinaturas',
    shortLabel: 'Cartões',
    icon: CreditCard,
    grupo: 'dia',
  },
  {
    id: 'plano',
    label: 'Plano e Orçamento',
    shortLabel: 'Plano',
    icon: Target,
    grupo: 'plano',
  },
  {
    id: 'dividas',
    label: 'Dívidas e Consignado',
    shortLabel: 'Dívidas',
    icon: Landmark,
    grupo: 'plano',
  },
  {
    id: 'simular',
    label: 'Cabe comprar?',
    shortLabel: 'Simular',
    icon: ShoppingBag,
    grupo: 'plano',
  },
  {
    id: 'assistente',
    label: 'Assistente e Educação',
    shortLabel: 'Guias',
    icon: BookOpen,
    grupo: 'sistema',
  },
  {
    id: 'configuracoes',
    label: 'Configurações',
    shortLabel: 'Ajustes',
    icon: Settings,
    grupo: 'sistema',
  },
];

const MOBILE_BOTTOM_TABS: RotaApp[] = ['hoje', 'calendario', 'cartoes', 'plano'];

const BrandMark: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <img
      src="/favicon.svg"
      alt=""
      aria-hidden="true"
      className="w-8 h-8 rounded-lg shrink-0"
    />
    {!compact && (
      <div className="min-w-0">
        <p className="font-display font-bold text-base leading-tight tracking-tight truncate">
          Prumo
        </p>
        <p className="text-[11px] leading-tight opacity-75 truncate">Cockpit financeiro</p>
      </div>
    )}
  </div>
);

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    estado,
    rota,
    setRota,
    competenciaSelecionada,
    setCompetenciaSelecionada,
    buscaGlobal,
    setBuscaGlobal,
    online,
    privacidade,
    alternarPrivacidade,
    temaEfetivo,
    alternarTemaRapido,
    alternarModoRecuperacao,
    sairModoDemo,
    abrirRegistroRapido,
    erroEspacoDisco,
    exportarBackupJSON,
    atualizacaoDisponivel,
    aplicarAtualizacaoPWA,
    dispensarAtualizacaoPWA,
    podeInstalarPWA,
    dispararInstalacaoPWA,
  } = useApp();

  const [sidebarRecolhida, setSidebarRecolhida] = useState(false);
  const [menuMobileAberto, setMenuMobileAberto] = useState(false);
  const [painelPendenciasAberto, setPainelPendenciasAberto] = useState(false);

  const hojeCalc = useMemo(() => calcularQuantoCabeGastarHoje(estado), [estado]);
  const pendenciasCount = hojeCalc.pendenciasBloqueantes.length;
  const itemAtivo = NAV_ITEMS.find((i) => i.id === rota) ?? NAV_ITEMS[0];

  const grupos: Array<{ key: NavItem['grupo']; titulo: string }> = [
    { key: 'dia', titulo: 'Dia a dia' },
    { key: 'plano', titulo: 'Planejamento' },
    { key: 'sistema', titulo: 'Apoio e sistema' },
  ];

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      <a href="#conteudo-principal" className="skip-link">
        Ir para o conteúdo principal
      </a>

      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Navegação principal"
        className="hidden lg:flex flex-col shrink-0 sticky top-0 h-dvh transition-all duration-200 select-none z-30"
        style={{
          width: sidebarRecolhida ? 'var(--sidebar-collapsed)' : 'var(--sidebar-width)',
          backgroundColor: 'var(--color-sidebar-bg)',
          color: 'var(--color-sidebar-text)',
          borderRight: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <BrandMark compact={sidebarRecolhida} />
          <button
            type="button"
            onClick={() => setSidebarRecolhida((v) => !v)}
            aria-label={sidebarRecolhida ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-white/10 transition-colors"
            style={{ color: 'var(--color-sidebar-muted)' }}
          >
            {sidebarRecolhida ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {grupos.map((g) => (
            <div key={g.key} className="space-y-1">
              {!sidebarRecolhida && (
                <p
                  className="px-3 text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                  style={{ color: 'var(--color-sidebar-muted)' }}
                >
                  {g.titulo}
                </p>
              )}
              {NAV_ITEMS.filter((i) => i.grupo === g.key).map((item) => {
                const Icon = item.icon;
                const ativo = rota === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRota(item.id)}
                    aria-current={ativo ? 'page' : undefined}
                    title={sidebarRecolhida ? item.label : undefined}
                    className={`w-full min-h-[44px] rounded-xl flex items-center gap-3 px-3 text-sm font-medium transition-colors ${
                      sidebarRecolhida ? 'justify-center px-0' : ''
                    }`}
                    style={{
                      backgroundColor: ativo ? 'var(--color-primary)' : 'transparent',
                      color: ativo ? 'var(--color-on-primary)' : 'var(--color-sidebar-text)',
                    }}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    {!sidebarRecolhida && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer: Contextual Install / Privacy badge */}
        <div className="p-3 border-t border-white/10 space-y-2">
          {podeInstalarPWA && !sidebarRecolhida && (
            <button
              type="button"
              onClick={() => void dispararInstalacaoPWA()}
              className="w-full min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
              style={{
                backgroundColor: 'var(--color-sidebar-surface)',
                color: '#5EEAD4',
                border: '1px solid rgba(94, 234, 212, 0.25)',
              }}
            >
              <Download className="w-4 h-4" />
              Instalar aplicativo
            </button>
          )}
          {!sidebarRecolhida && (
            <p className="text-[11px] px-2 leading-snug" style={{ color: 'var(--color-sidebar-muted)' }}>
              Dados 100% locais neste aparelho. Sem nuvem ou envio externo.
            </p>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Demo Mode Isolation Strip */}
        {estado.modoDemo && (
          <div
            className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--color-info-bg)',
              color: 'var(--color-info)',
              borderBottom: '1px solid var(--color-info-border)',
            }}
          >
            <span className="inline-flex items-center gap-2">
              <FlaskConical className="w-4 h-4 shrink-0" />
              <span>
                <strong>Modo Demonstração</strong> — usando dados fictícios isolados. Seus dados pessoais não são afetados.
              </span>
            </span>
            <button
              type="button"
              onClick={() => void sairModoDemo()}
              className="px-3 py-1 rounded-lg font-semibold"
              style={{
                backgroundColor: 'var(--color-surface)',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border-strong)',
              }}
            >
              Sair da demonstração
            </button>
          </div>
        )}

        {/* Top Bar */}
        <header
          className="sticky top-0 z-20 px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3"
          style={{
            backgroundColor: 'var(--color-surface)',
            borderBottom: '1px solid var(--color-border)',
          }}
        >
          {/* Left: Mobile Menu + Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMenuMobileAberto(true)}
              aria-label="Abrir menu de seções"
              className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 inline-flex items-center justify-center rounded-xl"
              style={{ color: 'var(--color-text)' }}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1
                className="font-display font-bold text-base sm:text-lg leading-tight truncate"
                style={{ color: 'var(--color-text)' }}
              >
                {itemAtivo.label}
              </h1>
              <div className="flex items-center gap-2">
                {!online && (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-semibold"
                    style={{ color: 'var(--color-warning)' }}
                  >
                    <WifiOff className="w-3 h-3" /> Off-line
                  </span>
                )}
                {estado.planejamento.modoRecuperacaoAtivo && (
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: 'var(--color-primary)' }}
                  >
                    Modo Recuperação ativo
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Center: Month Selector (inline on md+ desktop/tablet; mobile gets dedicated sub-bar below for 360px clarity) */}
          <div
            className="hidden md:flex items-center rounded-xl border p-0.5 shrink-0"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface-subtle)',
            }}
            aria-label="Seletor de competência mensal"
          >
            <button
              type="button"
              onClick={() => setCompetenciaSelecionada(adicionarMeses(competenciaSelecionada, -1))}
              aria-label="Mês anterior"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg hover:opacity-80"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs sm:text-sm font-semibold tabular-nums min-w-[78px] text-center">
              {formatarCompetenciaBR(competenciaSelecionada, true)}
            </span>
            <button
              type="button"
              onClick={() => setCompetenciaSelecionada(adicionarMeses(competenciaSelecionada, 1))}
              aria-label="Próximo mês"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg hover:opacity-80"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Right: Search, Mode, Notifications, Privacy, Theme, Quick Add */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <div className="hidden xl:flex items-center relative w-52">
              <Search
                className="w-4 h-4 absolute left-3 pointer-events-none"
                style={{ color: 'var(--color-text-muted)' }}
              />
              <input
                type="search"
                value={buscaGlobal}
                onChange={(e) => setBuscaGlobal(e.target.value)}
                placeholder="Buscar lançamentos..."
                aria-label="Buscar lançamentos, cartões ou assinaturas"
                className="input-field pl-9 min-h-[38px] text-sm"
              />
            </div>

            <button
              type="button"
              onClick={alternarModoRecuperacao}
              aria-pressed={estado.planejamento.modoRecuperacaoAtivo}
              title="Alternar Modo Foco: Recuperação Financeira"
              className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition-colors"
              style={{
                backgroundColor: estado.planejamento.modoRecuperacaoAtivo
                  ? 'var(--color-primary-subtle)'
                  : 'var(--color-surface)',
                color: estado.planejamento.modoRecuperacaoAtivo
                  ? 'var(--color-primary)'
                  : 'var(--color-text-secondary)',
                borderColor: estado.planejamento.modoRecuperacaoAtivo
                  ? 'var(--color-primary)'
                  : 'var(--color-border)',
              }}
            >
              <ShieldAlert className="w-4 h-4" />
              <span className="hidden xl:inline">Recuperação</span>
            </button>

            {/* Notifications / Pending Items */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setPainelPendenciasAberto((v) => !v)}
                aria-label={`Pendências e avisos (${pendenciasCount})`}
                aria-expanded={painelPendenciasAberto}
                className="relative min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl hover:opacity-80"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                <Bell className="w-5 h-5" />
                {pendenciasCount > 0 && (
                  <span
                    className="absolute top-2 right-2 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
                    style={{ backgroundColor: 'var(--color-warning)', color: '#FFFFFF' }}
                  >
                    {pendenciasCount}
                  </span>
                )}
              </button>

              {painelPendenciasAberto && (
                <div
                  role="dialog"
                  aria-label="Central de pendências"
                  className="absolute right-0 top-12 w-80 max-w-[90vw] rounded-2xl p-4 z-40"
                  style={{
                    backgroundColor: 'var(--color-surface)',
                    border: '1px solid var(--color-border-strong)',
                    boxShadow: 'var(--shadow-md)',
                  }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="font-display font-bold text-sm">Pendências de conferência</h2>
                    <button
                      type="button"
                      onClick={() => setPainelPendenciasAberto(false)}
                      aria-label="Fechar central de pendências"
                      className="p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {pendenciasCount === 0 ? (
                    <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                      Nenhuma pendência obrigatória encontrada neste ciclo.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {hojeCalc.pendenciasBloqueantes.map((p, idx) => (
                        <li
                          key={idx}
                          className="text-xs p-2.5 rounded-xl flex items-start justify-between gap-2"
                          style={{
                            backgroundColor: 'var(--color-warning-bg)',
                            border: '1px solid var(--color-warning-border)',
                          }}
                        >
                          <span>{p}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setPainelPendenciasAberto(false);
                              setRota(p.toLowerCase().includes('cartão') ? 'cartoes' : 'calendario');
                            }}
                            className="font-semibold underline shrink-0"
                            style={{ color: 'var(--color-warning)' }}
                          >
                            Resolver
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Privacy Mode Toggle */}
            <button
              type="button"
              onClick={alternarPrivacidade}
              aria-pressed={privacidade}
              aria-label={privacidade ? 'Mostrar valores monetários' : 'Ocultar valores monetários'}
              title={privacidade ? 'Mostrar valores' : 'Modo privacidade (ocultar valores)'}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl"
              style={{
                color: privacidade ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                backgroundColor: privacidade ? 'var(--color-primary-subtle)' : 'transparent',
              }}
            >
              {privacidade ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={alternarTemaRapido}
              aria-label={temaEfetivo === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={temaEfetivo === 'escuro' ? 'Tema claro' : 'Tema escuro'}
              className="hidden sm:inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-xl"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {temaEfetivo === 'escuro' ? (
                <Sun className="w-5 h-5" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
            </button>

            {/* Mobile Settings shortcut in header (per Briefing!) */}
            <button
              type="button"
              onClick={() => setRota('configuracoes')}
              aria-label="Abrir Configurações"
              className="sm:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              <Settings className="w-5 h-5" />
            </button>

            {/* Desktop Primary Quick-Add Button */}
            <button
              type="button"
              onClick={() => abrirRegistroRapido('saida')}
              className="hidden sm:inline-flex btn-base btn-primary"
            >
              <Plus className="w-4 h-4" />
              Registrar
            </button>
          </div>
        </header>

        {/* Mobile Compact Context Bar (< md): Month Selector + Recovery Mode pill (prevents 360px header crowding) */}
        <div
          className="md:hidden px-3 py-2 flex items-center justify-between gap-2 border-b"
          style={{
            backgroundColor: 'var(--color-surface-subtle)',
            borderColor: 'var(--color-border)',
          }}
        >
          <div
            className="flex items-center rounded-xl border p-0.5"
            style={{
              borderColor: 'var(--color-border)',
              backgroundColor: 'var(--color-surface)',
            }}
            aria-label="Seletor de competência mensal móvel"
          >
            <button
              type="button"
              onClick={() => setCompetenciaSelecionada(adicionarMeses(competenciaSelecionada, -1))}
              aria-label="Mês anterior"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-semibold tabular-nums min-w-[74px] text-center">
              {formatarCompetenciaBR(competenciaSelecionada, true)}
            </span>
            <button
              type="button"
              onClick={() => setCompetenciaSelecionada(adicionarMeses(competenciaSelecionada, 1))}
              aria-label="Próximo mês"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={alternarModoRecuperacao}
            aria-pressed={estado.planejamento.modoRecuperacaoAtivo}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold border"
            style={{
              backgroundColor: estado.planejamento.modoRecuperacaoAtivo
                ? 'var(--color-primary-subtle)'
                : 'var(--color-surface)',
              color: estado.planejamento.modoRecuperacaoAtivo
                ? 'var(--color-primary)'
                : 'var(--color-text-secondary)',
              borderColor: estado.planejamento.modoRecuperacaoAtivo
                ? 'var(--color-primary)'
                : 'var(--color-border)',
            }}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Recuperação
          </button>
        </div>

        {/* System Status Banners (SW Update / Quota Exceeded) */}
        <div className="px-3 sm:px-6 pt-3 space-y-2 max-w-[1400px] w-full mx-auto empty:hidden">
          {erroEspacoDisco && (
            <AlertBanner
              severity="critico"
              title="Armazenamento cheio neste navegador"
              description={erroEspacoDisco}
              action={
                <button
                  type="button"
                  onClick={exportarBackupJSON}
                  className="btn-base btn-sm btn-danger"
                >
                  Exportar backup agora
                </button>
              }
            />
          )}

          {atualizacaoDisponivel && (
            <AlertBanner
              severity="info"
              title="Nova versão do Prumo disponível"
              description="Seus dados em IndexedDB serão preservados integralmente após atualizar."
              action={
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={dispensarAtualizacaoPWA}
                    className="btn-base btn-sm btn-ghost"
                  >
                    Depois
                  </button>
                  <button
                    type="button"
                    onClick={aplicarAtualizacaoPWA}
                    className="btn-base btn-sm btn-primary"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Atualizar agora
                  </button>
                </div>
              }
            />
          )}
        </div>

        {/* Main Content Area */}
        <main
          id="conteudo-principal"
          className="flex-1 w-full max-w-[1400px] mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-28 lg:pb-10"
        >
          {children}
        </main>
      </div>

      {/* Mobile Floating Thumb-Reachable "+ Registrar" Action */}
      <button
        type="button"
        onClick={() => abrirRegistroRapido('saida')}
        aria-label="Registrar nova movimentação"
        className="sm:hidden fixed right-4 z-30 min-h-[52px] px-4 rounded-full font-semibold text-sm flex items-center gap-2 shadow-lg"
        style={{
          bottom: 'calc(var(--bottomnav-height) + 14px)',
          backgroundColor: 'var(--color-primary)',
          color: 'var(--color-on-primary)',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        <Plus className="w-5 h-5" />
        Registrar
      </button>

      {/* Mobile Bottom Navigation (4 priority items per Briefing & UX Guidelines) */}
      <nav
        aria-label="Navegação inferior"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 pb-safe"
        style={{
          backgroundColor: 'var(--color-surface)',
          borderTop: '1px solid var(--color-border)',
        }}
      >
        <div className="grid grid-cols-4 h-[64px]">
          {MOBILE_BOTTOM_TABS.map((tabId) => {
            const item = NAV_ITEMS.find((i) => i.id === tabId)!;
            const Icon = item.icon;
            const ativo = rota === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => setRota(tabId)}
                aria-current={ativo ? 'page' : undefined}
                className="flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors"
                style={{
                  color: ativo ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                }}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Secondary Drawer */}
      {menuMobileAberto && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          style={{ backgroundColor: 'rgba(11,18,32,0.58)' }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMenuMobileAberto(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu completo"
            className="w-72 max-w-[85vw] h-full flex flex-col"
            style={{
              backgroundColor: 'var(--color-sidebar-bg)',
              color: 'var(--color-sidebar-text)',
            }}
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <BrandMark />
              <button
                type="button"
                onClick={() => setMenuMobileAberto(false)}
                aria-label="Fechar menu"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const ativo = rota === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRota(item.id);
                      setMenuMobileAberto(false);
                    }}
                    className="w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium"
                    style={{
                      backgroundColor: ativo ? 'var(--color-primary)' : 'transparent',
                      color: ativo ? 'var(--color-on-primary)' : 'var(--color-sidebar-text)',
                    }}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="pt-4 mt-4 border-t border-white/10 space-y-2 px-2">
                <button
                  type="button"
                  onClick={() => {
                    alternarModoRecuperacao();
                    setMenuMobileAberto(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-xs font-semibold"
                  style={{ backgroundColor: 'var(--color-sidebar-surface)' }}
                >
                  <span className="inline-flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4" /> Modo Recuperação
                  </span>
                  <Badge variant={estado.planejamento.modoRecuperacaoAtivo ? 'positivo' : 'neutro'}>
                    {estado.planejamento.modoRecuperacaoAtivo ? 'Ativo' : 'Desligado'}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={alternarTemaRapido}
                  className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between text-xs font-semibold"
                  style={{ backgroundColor: 'var(--color-sidebar-surface)' }}
                >
                  <span className="inline-flex items-center gap-2">
                    {temaEfetivo === 'escuro' ? (
                      <Sun className="w-4 h-4" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                    Tema
                  </span>
                  <span>{temaEfetivo === 'escuro' ? 'Escuro' : 'Claro'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
