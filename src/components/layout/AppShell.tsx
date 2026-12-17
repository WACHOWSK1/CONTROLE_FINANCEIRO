import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  Home,
  Landmark,
  Menu,
  MessageSquareText,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  Share,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Sun,
  Target,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp, type RotaApp } from '../../state/AppContext';
import { adicionarMeses, formatarCompetenciaBR } from '../../domain/date';
import { mascararTextoSePrivado } from '../../domain/money';
import { calcularQuantoCabeGastarHoje } from '../../domain/cashflow';
import { interpretarRealidadeFinanceira } from '../../domain/advisor';
import { AlertBanner, Badge, Modal } from '../ui/Primitives';

interface NavItem {
  id: RotaApp;
  label: string;
  shortLabel: string;
  simpleLabel: string;
  simpleShortLabel: string;
  simpleHint: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  grupo: 'dia' | 'plano' | 'sistema';
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'hoje',
    label: 'Hoje',
    shortLabel: 'Hoje',
    simpleLabel: 'Início',
    simpleShortLabel: 'Início',
    simpleHint: 'Resumo e o que fazer',
    icon: Home,
    grupo: 'dia',
  },
  {
    id: 'calendario',
    label: 'Calendário e Extrato',
    shortLabel: 'Calendário',
    simpleLabel: 'Minhas Contas',
    simpleShortLabel: 'Contas',
    simpleHint: 'Entradas, saídas e datas',
    icon: CalendarDays,
    grupo: 'dia',
  },
  {
    id: 'cartoes',
    label: 'Cartões e Assinaturas',
    shortLabel: 'Cartões',
    simpleLabel: 'Cartões',
    simpleShortLabel: 'Cartões',
    simpleHint: 'Faturas e assinaturas',
    icon: CreditCard,
    grupo: 'dia',
  },
  {
    id: 'plano',
    label: 'Plano e Orçamento',
    shortLabel: 'Plano',
    simpleLabel: 'Próximos Meses',
    simpleShortLabel: 'Meses',
    simpleHint: 'Vai sobrar ou faltar?',
    icon: Target,
    grupo: 'plano',
  },
  {
    id: 'dividas',
    label: 'Dívidas e Consignado',
    shortLabel: 'Dívidas',
    simpleLabel: 'Empréstimo',
    simpleShortLabel: 'Empréstimo',
    simpleHint: 'Parcela e como baixar',
    icon: Landmark,
    grupo: 'plano',
  },
  {
    id: 'simular',
    label: 'Cabe comprar?',
    shortLabel: 'Simular',
    simpleLabel: 'Posso Comprar?',
    simpleShortLabel: 'Comprar?',
    simpleHint: 'Teste antes de gastar',
    icon: ShoppingBag,
    grupo: 'plano',
  },
  {
    id: 'assistente',
    label: 'Assistente e Educação',
    shortLabel: 'Guias',
    simpleLabel: 'Dúvidas e Dicas',
    simpleShortLabel: 'Dúvidas',
    simpleHint: 'Explicações simples',
    icon: BookOpen,
    grupo: 'sistema',
  },
  {
    id: 'configuracoes',
    label: 'Configurações',
    shortLabel: 'Ajustes',
    simpleLabel: 'Ajustes',
    simpleShortLabel: 'Ajustes',
    simpleHint: 'Backup e Modo Assistente',
    icon: Settings,
    grupo: 'sistema',
  },
];

const BrandMark: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <img src="/favicon.svg" alt="" aria-hidden="true" className="w-8 h-8 rounded-lg shrink-0" />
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
    navegarPara,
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
    abrirEntrevistaGuiada,
    sairModoDemo,
    abrirRegistroRapido,
    erroEspacoDisco,
    exportarBackupJSON,
    salvarNoArquivoLocal,
    arquivoVinculadoNome,
    atualizacaoDisponivel,
    aplicarAtualizacaoPWA,
    dispensarAtualizacaoPWA,
    podeInstalarPWA,
    appInstaladoStandalone,
    plataforma,
    dispararInstalacaoPWA,
  } = useApp();

  const [sidebarRecolhida, setSidebarRecolhida] = useState(false);
  const [menuMobileAberto, setMenuMobileAberto] = useState(false);
  const [painelPendenciasAberto, setPainelPendenciasAberto] = useState(false);
  const [modalInstalarIOS, setModalInstalarIOS] = useState(false);

  // Reset scroll to top cleanly on route change
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [rota]);

  // Escape key & scroll lock for Mobile Secondary Drawer
  useEffect(() => {
    if (!menuMobileAberto) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuMobileAberto(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [menuMobileAberto]);

  const hojeCalc = useMemo(() => calcularQuantoCabeGastarHoje(estado), [estado]);
  const realidade = useMemo(
    () => interpretarRealidadeFinanceira(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const pendenciasCount = hojeCalc.pendenciasBloqueantes.length;
  const itemAtivo = NAV_ITEMS.find((i) => i.id === rota) ?? NAV_ITEMS[0];
  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;

  const grupos: Array<{ key: NavItem['grupo']; titulo: string }> = modoAssistente
    ? [
        { key: 'dia', titulo: 'Seu dia a dia' },
        { key: 'plano', titulo: 'Decisões e futuro' },
        { key: 'sistema', titulo: 'Ajuda e ajustes' },
      ]
    : [
        { key: 'dia', titulo: 'Dia a dia' },
        { key: 'plano', titulo: 'Planejamento' },
        { key: 'sistema', titulo: 'Apoio e sistema' },
      ];

  const renderMobileNavTab = (tabId: RotaApp) => {
    const item = NAV_ITEMS.find((i) => i.id === tabId)!;
    const Icon = item.icon;
    const ativo = rota === tabId;
    return (
      <button
        key={tabId}
        type="button"
        onClick={() => setRota(tabId)}
        aria-current={ativo ? 'page' : undefined}
        className={`min-h-[56px] flex flex-col items-center justify-center ${
          plataforma.ehIOS ? 'gap-0.5 text-[10px]' : 'gap-1 text-[11px]'
        } font-semibold transition-colors active:scale-95`}
        style={{
          color: ativo ? 'var(--color-primary)' : 'var(--color-text-secondary)',
        }}
      >
        <span
          className={
            plataforma.ehIOS
              ? 'px-2 py-0.5 transition-colors inline-flex items-center justify-center'
              : 'px-3.5 py-1 rounded-full transition-colors inline-flex items-center justify-center'
          }
          style={{
            backgroundColor: !plataforma.ehIOS && ativo ? 'var(--color-primary-subtle)' : 'transparent',
          }}
        >
          <Icon
            className={plataforma.ehIOS ? 'w-[22px] h-[22px]' : 'w-5 h-5'}
            strokeWidth={plataforma.ehIOS && ativo ? 2.4 : 2}
            aria-hidden="true"
          />
        </span>
        <span className="leading-none">
          {modoAssistente ? item.simpleShortLabel : item.shortLabel}
        </span>
      </button>
    );
  };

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
                const rotulo = modoAssistente ? item.simpleLabel : item.label;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRota(item.id)}
                    aria-current={ativo ? 'page' : undefined}
                    title={sidebarRecolhida ? rotulo : undefined}
                    className={`w-full min-h-[44px] rounded-xl flex items-center gap-3 px-3 py-1.5 text-left text-sm font-medium transition-all ${
                      sidebarRecolhida ? 'justify-center px-0' : ''
                    } ${!ativo ? 'hover:bg-white/8' : ''}`}
                    style={{
                      backgroundColor: ativo ? 'var(--color-primary)' : 'transparent',
                      color: ativo ? 'var(--color-on-primary)' : 'var(--color-sidebar-text)',
                      boxShadow: ativo ? '0 4px 12px rgba(13, 122, 111, 0.35)' : 'none',
                    }}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    {!sidebarRecolhida && (
                      <span className="min-w-0 flex-1">
                        <span className="block truncate leading-tight">{rotulo}</span>
                        {modoAssistente && (
                          <span
                            className="block truncate text-[11px] font-normal mt-0.5 leading-tight"
                            style={{
                              color: ativo ? 'var(--color-on-primary)' : 'var(--color-sidebar-muted)',
                              opacity: ativo ? 0.85 : 1,
                            }}
                          >
                            {item.simpleHint}
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-2">
          {!sidebarRecolhida && (
            <button
              type="button"
              onClick={() => navegarPara('assistente', 'plano90')}
              className="w-full px-3 py-2.5 rounded-xl text-left text-xs transition-colors hover:bg-white/10 space-y-1.5"
              style={{
                backgroundColor: 'var(--color-sidebar-surface)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: '#5EEAD4' }}>
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Plano 90 dias</span>
                </span>
                <span className="tabular-nums font-bold text-[11px]">
                  {realidade.progresso90DiasPct}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full overflow-hidden bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(6, realidade.progresso90DiasPct)}%`,
                    backgroundColor: '#2DD4BF',
                  }}
                />
              </div>
              <p className="text-[10px] truncate opacity-80">{realidade.situacaoSelo}</p>
            </button>
          )}
          {!sidebarRecolhida && (
            <button
              type="button"
              onClick={alternarModoRecuperacao}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors"
              style={{
                backgroundColor: 'var(--color-sidebar-surface)',
                border: modoAssistente
                  ? '1px solid rgba(94, 234, 212, 0.35)'
                  : '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <span className="min-w-0">
                <strong className="block text-xs leading-tight">
                  {modoAssistente ? 'Modo Assistente' : 'Painel Completo'}
                </strong>
                <span className="block text-[10px] opacity-75 truncate mt-0.5">
                  {modoAssistente ? 'Toque para ver completo' : 'Toque para modo simples'}
                </span>
              </span>
              <Badge variant={modoAssistente ? 'positivo' : 'neutro'}>
                {modoAssistente ? 'Ativo' : 'Off'}
              </Badge>
            </button>
          )}
          {!sidebarRecolhida && !estado.modoDemo && (
            <button
              type="button"
              onClick={() => void salvarNoArquivoLocal(false)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors"
              style={{
                backgroundColor: 'var(--color-sidebar-surface)',
                color: '#5EEAD4',
                border: '1px solid rgba(94, 234, 212, 0.28)',
              }}
              title="Salva seus dados em um arquivo JSON (ex.: pasta OneDrive/Google Drive)"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Save className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {arquivoVinculadoNome ? `Salvar em ${arquivoVinculadoNome}` : 'Salvar arquivo (Backup)'}
                </span>
              </span>
            </button>
          )}
          {podeInstalarPWA && !sidebarRecolhida && (
            <button
              type="button"
              onClick={() => void dispararInstalacaoPWA()}
              className="w-full min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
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
              Salvo automaticamente neste aparelho. Use &ldquo;Salvar arquivo&rdquo; para guardar cópia no OneDrive ou trocar de aparelho.
            </p>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Demo Mode Isolation Strip */}
        {/* Top App Bar — Translucent frosted header on desktop & adaptive Android MD3 / iOS HIG on mobile */}
        <header
          className={`sticky top-0 z-20 pt-safe-top ${
            plataforma.ehIOS ? 'ios-bar-surface' : 'backdrop-blur-md'
          }`}
          style={{
            backgroundColor: plataforma.ehIOS
              ? undefined
              : 'color-mix(in srgb, var(--color-surface) 92%, transparent)',
            borderBottom: '1px solid var(--color-border)',
          }}
        >
          <div className="px-2 sm:px-6 h-14 lg:h-16 flex items-center justify-between gap-2">
          {/* Left: Hamburger (48px target) + Single-line Title */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 lg:flex-initial">
            <button
              type="button"
              onClick={() => setMenuMobileAberto(true)}
              aria-label="Abrir menu de seções"
              className="lg:hidden min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-xl active:scale-95"
              style={{ color: 'var(--color-text)' }}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex items-center gap-2">
              <h1
                className="font-display font-bold text-base sm:text-lg leading-none truncate"
                style={{ color: 'var(--color-text)' }}
              >
                {modoAssistente ? itemAtivo.simpleLabel : itemAtivo.label}
              </h1>
              {!online && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: 'var(--color-warning-bg)',
                    color: 'var(--color-warning)',
                  }}
                >
                  <WifiOff className="w-3 h-3" /> Off-line
                </span>
              )}
            </div>
          </div>

          {/* Center: Desktop/Tablet Month Selector */}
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

          {/* Right: Clean trailing icon actions (48px mobile targets; Desktop CTA hidden on mobile!) */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <div className="hidden xl:flex items-center relative w-52">
              <Search
                className="w-4 h-4 absolute left-3 pointer-events-none"
                style={{ color: 'var(--color-text-muted)' }}
              />
              <input
                type="search"
                value={buscaGlobal}
                onChange={(e) => setBuscaGlobal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && buscaGlobal.trim()) {
                    navegarPara('calendario', 'extrato');
                  }
                }}
                placeholder="Buscar lançamentos..."
                aria-label="Buscar lançamentos, cartões ou assinaturas"
                className="input-field pl-9 min-h-[38px] text-sm"
              />
            </div>

            <button
              type="button"
              onClick={alternarModoRecuperacao}
              aria-pressed={estado.planejamento.modoRecuperacaoAtivo}
              title="Alternar entre Modo Assistente (Simples) e Painel Completo"
              className="hidden md:inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl text-xs font-semibold border transition-colors"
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
              <span className="hidden xl:inline">
                {estado.planejamento.modoRecuperacaoAtivo ? 'Assistente' : 'Completo'}
              </span>
            </button>

            {/* Notifications / Pending Items trigger — opens MD3 Bottom Sheet Modal (zero clipping!) */}
            <button
              type="button"
              onClick={() => setPainelPendenciasAberto(true)}
              aria-label={`Pendências e avisos (${pendenciasCount})`}
              aria-expanded={painelPendenciasAberto}
              className="relative min-w-[46px] min-h-[46px] inline-flex items-center justify-center rounded-xl active:scale-95"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              <Bell className="w-5 h-5" />
              {pendenciasCount > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center"
                  style={{ backgroundColor: 'var(--color-warning)', color: 'var(--color-on-warning)' }}
                >
                  {pendenciasCount}
                </span>
              )}
            </button>

            {/* Privacy Mode Toggle */}
            <button
              type="button"
              onClick={alternarPrivacidade}
              aria-pressed={privacidade}
              aria-label={privacidade ? 'Mostrar valores monetários' : 'Ocultar valores monetários'}
              title={privacidade ? 'Mostrar valores' : 'Modo privacidade (ocultar valores)'}
              className="min-w-[46px] min-h-[46px] inline-flex items-center justify-center rounded-xl active:scale-95"
              style={{
                color: privacidade ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                backgroundColor: privacidade ? 'var(--color-primary-subtle)' : 'transparent',
              }}
            >
              {privacidade ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>

            {/* Desktop Theme Toggle */}
            <button
              type="button"
              onClick={alternarTemaRapido}
              aria-label={temaEfetivo === 'escuro' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={temaEfetivo === 'escuro' ? 'Tema claro' : 'Tema escuro'}
              className="hidden sm:inline-flex min-w-[46px] min-h-[46px] items-center justify-center rounded-xl"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {temaEfetivo === 'escuro' ? (
                <Sun className="w-5 h-5" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
            </button>

            {/* Mobile Settings shortcut in header (per Briefing) */}
            <button
              type="button"
              onClick={() => setRota('configuracoes')}
              aria-label="Abrir Configurações"
              className="lg:hidden min-w-[46px] min-h-[46px] inline-flex items-center justify-center rounded-xl active:scale-95"
              style={{
                color: rota === 'configuracoes' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
              }}
            >
              <Settings className="w-5 h-5" />
            </button>

            {/* Desktop Primary Quick-Add Button — properly hidden on mobile thanks to @layer components! */}
            <button
              type="button"
              onClick={() => abrirRegistroRapido('saida')}
              className="hidden lg:inline-flex btn-base btn-primary"
            >
              <Plus className="w-4 h-4" />
              Registrar
            </button>
          </div>
          </div>
        </header>

        {estado.modoDemo && (
          <div
            className="no-print px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--color-info-bg)',
              color: 'var(--color-info)',
              borderBottom: '1px solid var(--color-info-border)',
            }}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <FlaskConical className="w-4 h-4 shrink-0" />
              <span className="truncate">
                <strong>Modo Demonstração</strong> — dados fictícios isolados.
              </span>
            </span>
            <button
              type="button"
              onClick={() => void sairModoDemo()}
              className="px-3 py-1.5 rounded-lg font-semibold shrink-0"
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

        {/* Mobile Compact Context Bar (< md): Month Selector + Single Recovery Mode Pill */}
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
              className="w-10 h-9 inline-flex items-center justify-center rounded-lg active:scale-95"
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
              className="w-10 h-9 inline-flex items-center justify-center rounded-lg active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={alternarModoRecuperacao}
            aria-pressed={estado.planejamento.modoRecuperacaoAtivo}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold border active:scale-95"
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
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>
              {estado.planejamento.modoRecuperacaoAtivo ? 'Modo Assistente' : 'Painel Completo'}
            </span>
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

        {/* Main Content Area — balanced editorial container on desktop, generous bottom clearance on mobile */}
        <main
          id="conteudo-principal"
          className="flex-1 w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-7 pb-28 lg:pb-12 animate-enter"
        >
          {children}
        </main>
      </div>

      {/* Thumb-Zone 5-Slot Bottom Navigation Bar — Adapts to Android MD3 vs iOS Apple HIG */}
      <nav
        aria-label="Navegação inferior"
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 pb-safe ${
          plataforma.ehIOS ? 'ios-bar-surface' : ''
        }`}
        style={{
          backgroundColor: plataforma.ehIOS ? undefined : 'var(--color-surface)',
          borderTop: '1px solid var(--color-border)',
          boxShadow: plataforma.ehIOS ? 'none' : '0 -2px 12px rgba(11, 18, 32, 0.08)',
        }}
      >
        <div className={`grid grid-cols-5 items-center ${plataforma.ehIOS ? 'h-[62px]' : 'h-[68px]'} px-1`}>
          {renderMobileNavTab('hoje')}
          {renderMobileNavTab('calendario')}

          {/* Centered ergonomic thumb-zone Registrar button (circle on iOS HIG, squircle FAB on Android MD3) */}
          <div className="flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={() => abrirRegistroRapido('saida')}
              aria-label="Registrar"
              className={`w-12 h-12 ${
                plataforma.ehIOS ? 'rounded-full' : 'rounded-2xl'
              } flex items-center justify-center active:scale-95 transition-transform`}
              style={{
                backgroundColor: 'var(--color-primary)',
                color: 'var(--color-on-primary)',
                boxShadow: '0 4px 14px rgba(13, 122, 111, 0.38)',
              }}
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
          </div>

          {renderMobileNavTab('cartoes')}
          {renderMobileNavTab('plano')}
        </div>
      </nav>

      {/* MD3 Modal Bottom Sheet: Notifications / Pendências de conferência (zero left/right clipping!) */}
      <Modal
        open={painelPendenciasAberto}
        onClose={() => setPainelPendenciasAberto(false)}
        title="Pendências de conferência"
        subtitle={
          pendenciasCount > 0
            ? `${pendenciasCount} item(ns) para completar e liberar a leitura diária completa.`
            : 'Tudo conferido neste ciclo.'
        }
        maxWidth="md"
      >
        {pendenciasCount === 0 ? (
          <div className="py-4 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: 'var(--color-success)' }} />
            <p className="text-sm font-semibold">Nenhuma pendência obrigatória encontrada.</p>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Vencimentos principais, faturas e encargos estão preenchidos.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                setPainelPendenciasAberto(false);
                void abrirEntrevistaGuiada();
              }}
              className="btn-base btn-primary w-full"
            >
              <MessageSquareText className="w-4 h-4" />
              Responder tudo passo a passo (entrevista)
            </button>
            <ul className="space-y-2.5">
              {hojeCalc.pendenciasBloqueantes.map((p, idx) => (
                <li
                  key={idx}
                  className="rounded-xl p-3.5 flex items-center justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--color-warning-bg)',
                    border: '1px solid var(--color-warning-border)',
                  }}
                >
                  <span className="text-sm leading-snug min-w-0" style={{ color: 'var(--color-text)' }}>
                    {mascararTextoSePrivado(p, privacidade)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPainelPendenciasAberto(false);
                      setRota(
                        /(cart[ãa]o|fatura|vencimento do)/i.test(p) ? 'cartoes' : 'calendario',
                      );
                    }}
                    className="btn-base btn-sm btn-secondary shrink-0"
                  >
                    Resolver
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Modal>

      {/* Mobile Secondary Drawer */}
      {menuMobileAberto && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          style={{ backgroundColor: 'rgba(11,18,32,0.58)', backdropFilter: 'blur(2px)' }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMenuMobileAberto(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu completo"
            className="w-[290px] max-w-[85vw] h-full flex flex-col"
            style={{
              backgroundColor: 'var(--color-sidebar-bg)',
              color: 'var(--color-sidebar-text)',
            }}
          >
            <div className="pt-safe-top border-b border-white/10 shrink-0">
              <div className="h-14 px-4 flex items-center justify-between">
                <BrandMark />
                <button
                  type="button"
                  onClick={() => setMenuMobileAberto(false)}
                  aria-label="Fechar menu"
                  className="min-w-[48px] min-h-[48px] -mr-2 inline-flex items-center justify-center rounded-xl"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 pb-safe space-y-1"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {/* Mobile Quick Reality & 90-Day Banner inside Drawer */}
              <button
                type="button"
                onClick={() => {
                  navegarPara('assistente', 'plano90');
                  setMenuMobileAberto(false);
                }}
                className="w-full mb-2 p-3 rounded-xl text-left text-xs space-y-1.5"
                style={{
                  backgroundColor: 'var(--color-sidebar-surface)',
                  border: '1px solid rgba(94, 234, 212, 0.25)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: '#5EEAD4' }}>
                    <Compass className="w-3.5 h-3.5" />
                    Seu direcionamento
                  </span>
                  <span className="tabular-nums font-bold">{realidade.progresso90DiasPct}%</span>
                </div>
                <p className="text-[11px] opacity-85 truncate">{realidade.situacaoSelo}</p>
              </button>

              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const ativo = rota === item.id;
                const rotulo = modoAssistente ? item.simpleLabel : item.label;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRota(item.id);
                      setMenuMobileAberto(false);
                    }}
                    className="w-full min-h-[48px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-left text-sm font-medium active:scale-[0.98]"
                    style={{
                      backgroundColor: ativo ? 'var(--color-primary)' : 'transparent',
                      color: ativo ? 'var(--color-on-primary)' : 'var(--color-sidebar-text)',
                    }}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate leading-tight">{rotulo}</span>
                      {modoAssistente && (
                        <span
                          className="block truncate text-[11px] font-normal mt-0.5 leading-tight"
                          style={{
                            color: ativo ? 'var(--color-on-primary)' : 'var(--color-sidebar-muted)',
                            opacity: ativo ? 0.85 : 1,
                          }}
                        >
                          {item.simpleHint}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}

              <div className="pt-4 mt-4 border-t border-white/10 space-y-2 px-1">
                {!estado.modoDemo && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuMobileAberto(false);
                      void salvarNoArquivoLocal(false);
                    }}
                    className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--color-sidebar-surface)',
                      color: '#5EEAD4',
                      border: '1px solid rgba(94, 234, 212, 0.28)',
                    }}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Save className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {arquivoVinculadoNome ? `Salvar (${arquivoVinculadoNome})` : 'Salvar arquivo (Backup)'}
                      </span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-80 shrink-0" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuMobileAberto(false);
                    void abrirEntrevistaGuiada();
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-xs font-semibold"
                  style={{ backgroundColor: 'var(--color-sidebar-surface)' }}
                >
                  <span className="inline-flex items-center gap-2">
                    <MessageSquareText className="w-4 h-4" /> Entrevista guiada
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-80" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    alternarModoRecuperacao();
                    setMenuMobileAberto(false);
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-xs font-semibold"
                  style={{ backgroundColor: 'var(--color-sidebar-surface)' }}
                >
                  <span className="inline-flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4" /> Modo Assistente
                  </span>
                  <Badge variant={estado.planejamento.modoRecuperacaoAtivo ? 'positivo' : 'neutro'}>
                    {estado.planejamento.modoRecuperacaoAtivo ? 'Ativo' : 'Completo'}
                  </Badge>
                </button>
                <button
                  type="button"
                  onClick={alternarTemaRapido}
                  className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-between text-xs font-semibold"
                  style={{ backgroundColor: 'var(--color-sidebar-surface)' }}
                >
                  <span className="inline-flex items-center gap-2">
                    {temaEfetivo === 'escuro' ? (
                      <Sun className="w-4 h-4" />
                    ) : (
                      <Moon className="w-4 h-4" />
                    )}
                    Tema visual
                  </span>
                  <span>{temaEfetivo === 'escuro' ? 'Escuro' : 'Claro'}</span>
                </button>
                {podeInstalarPWA && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuMobileAberto(false);
                      void dispararInstalacaoPWA();
                    }}
                    className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-center gap-2 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-on-primary)',
                    }}
                  >
                    <Download className="w-4 h-4" /> Instalar aplicativo
                  </button>
                )}
                {plataforma.ehIOS && !appInstaladoStandalone && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuMobileAberto(false);
                      setModalInstalarIOS(true);
                    }}
                    className="w-full min-h-[48px] px-3.5 rounded-xl flex items-center justify-center gap-2 text-xs font-semibold"
                    style={{
                      backgroundColor: 'var(--color-primary)',
                      color: 'var(--color-on-primary)',
                    }}
                  >
                    <Share className="w-4 h-4" /> Instalar no {plataforma.ehIPad ? 'iPad' : 'iPhone'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* iOS Safari Step-by-Step PWA Installation Guide Modal */}
      <Modal
        open={modalInstalarIOS}
        onClose={() => setModalInstalarIOS(false)}
        title={`Instalar Prumo no ${plataforma.ehIPad ? 'iPad' : 'iPhone'}`}
        subtitle="No iOS, a instalação é feita diretamente pelo botão Compartilhar do Safari."
        maxWidth="sm"
      >
        <div className="space-y-3 text-sm">
          {!plataforma.ehSafariIOS && (
            <AlertBanner
              severity="atencao"
              title="Abra este endereço no Safari"
              description="No iPhone/iPad, outros navegadores não conseguem criar o ícone de aplicativo completo. Copie o endereço e abra no Safari."
            />
          )}
          <ol className="space-y-2.5 text-xs sm:text-sm">
            <li className="surface-subtle p-3 flex items-start gap-2.5">
              <span
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-bold shrink-0"
                style={{ backgroundColor: 'var(--color-primary-subtle)', color: 'var(--color-primary)' }}
              >
                1
              </span>
              <span>
                Toque no botão <strong>Compartilhar</strong>{' '}
                <Share className="w-3.5 h-3.5 inline-block mx-0.5 align-text-bottom" /> na barra
                inferior do Safari.
              </span>
            </li>
            <li className="surface-subtle p-3 flex items-start gap-2.5">
              <span
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-bold shrink-0"
                style={{ backgroundColor: 'var(--color-primary-subtle)', color: 'var(--color-primary)' }}
              >
                2
              </span>
              <span>
                Role a lista para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="surface-subtle p-3 flex items-start gap-2.5">
              <span
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-bold shrink-0"
                style={{ backgroundColor: 'var(--color-primary-subtle)', color: 'var(--color-primary)' }}
              >
                3
              </span>
              <span>
                Toque em <strong>Adicionar</strong> no canto superior direito. O Prumo abrirá em
                tela cheia como aplicativo nativo!
              </span>
            </li>
          </ol>
          <p className="text-xs flex items-center gap-1.5" style={{ color: 'var(--color-text-muted)' }}>
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            Dica: faça um backup em JSON antes de migrar do navegador para o ícone da Tela de Início, pois o iOS separa o armazenamento entre os dois.
          </p>
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setModalInstalarIOS(false)}
              className="btn-base btn-primary w-full sm:w-auto"
            >
              Entendi
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
