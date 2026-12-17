import React, { Suspense, lazy } from 'react';
import { AppProvider, useApp } from './state/AppContext';
import { AppShell } from './components/layout/AppShell';
import { OnboardingPage } from './pages/OnboardingPage';
import { HojePage } from './pages/HojePage';
import { QuickEntryModal } from './components/modals/QuickEntryModal';
import { ImportPlanModal } from './components/modals/ImportPlanModal';
import { WeeklyReviewModal } from './components/modals/WeeklyReviewModal';
import { ToastStack } from './components/ui/Primitives';

// Lazy-load secondary routes & interviews to keep initial JS bundle lean on mobile 4G
// (Workbox precaches every chunk automatically so offline airplane-mode remains 100% instant!)
const PostImportInterviewPage = lazy(() =>
  import('./pages/PostImportInterviewPage').then((m) => ({ default: m.PostImportInterviewPage })),
);
const CalendarioPage = lazy(() =>
  import('./pages/CalendarioPage').then((m) => ({ default: m.CalendarioPage })),
);
const CartoesPage = lazy(() =>
  import('./pages/CartoesPage').then((m) => ({ default: m.CartoesPage })),
);
const PlanoPage = lazy(() =>
  import('./pages/PlanoPage').then((m) => ({ default: m.PlanoPage })),
);
const DividasPage = lazy(() =>
  import('./pages/DividasPage').then((m) => ({ default: m.DividasPage })),
);
const SimularCompraPage = lazy(() =>
  import('./pages/SimularCompraPage').then((m) => ({ default: m.SimularCompraPage })),
);
const AssistenteEducacaoPage = lazy(() =>
  import('./pages/AssistenteEducacaoPage').then((m) => ({ default: m.AssistenteEducacaoPage })),
);
const ConfiguracoesPage = lazy(() =>
  import('./pages/ConfiguracoesPage').then((m) => ({ default: m.ConfiguracoesPage })),
);

const RouteLoadingFallback: React.FC = () => (
  <div className="space-y-4 py-4" aria-label="Carregando tela">
    <div className="skeleton h-28 w-full rounded-2xl" />
    <div className="skeleton h-40 w-full rounded-2xl" />
  </div>
);

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Erro inesperado na interface.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6">
          <div className="surface-card max-w-md w-full p-6 space-y-4">
            <h1 className="font-display font-extrabold text-xl">
              Ocorreu um erro inesperado
            </h1>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              Seus dados locais continuam salvos com segurança neste aparelho. Recarregue o
              aplicativo para continuar.
            </p>
            {this.state.message && (
              <p
                className="text-xs font-mono p-2.5 rounded-lg break-words"
                style={{ backgroundColor: 'var(--color-surface-subtle)', color: 'var(--color-text-muted)' }}
              >
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-base btn-primary w-full"
            >
              Recarregar Prumo
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AppRouter: React.FC = () => {
  const { carregando, estado, rota } = useApp();

  if (carregando) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          <div className="flex items-center gap-3">
            <img src="/favicon.svg" alt="" className="w-10 h-10 rounded-xl" />
            <div className="space-y-1.5 flex-1">
              <div className="skeleton h-4 w-28" />
              <div className="skeleton h-3 w-44" />
            </div>
          </div>
          <div className="skeleton h-28 w-full rounded-2xl" />
          <div className="skeleton h-20 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  const painelAtivo = estado.inicializado && estado.entrevistaConcluida;

  return (
    <>
      {!estado.inicializado ? (
        <OnboardingPage />
      ) : !estado.entrevistaConcluida ? (
        <Suspense
          fallback={
            <div className="min-h-dvh flex items-center justify-center p-6">
              <div className="w-full max-w-md">
                <RouteLoadingFallback />
              </div>
            </div>
          }
        >
          <PostImportInterviewPage />
        </Suspense>
      ) : (
        <AppShell>
          <Suspense fallback={<RouteLoadingFallback />}>
            {rota === 'hoje' && <HojePage />}
            {rota === 'calendario' && <CalendarioPage />}
            {rota === 'cartoes' && <CartoesPage />}
            {rota === 'plano' && <PlanoPage />}
            {rota === 'dividas' && <DividasPage />}
            {rota === 'simular' && <SimularCompraPage />}
            {rota === 'assistente' && <AssistenteEducacaoPage />}
            {rota === 'configuracoes' && <ConfiguracoesPage />}
          </Suspense>
        </AppShell>
      )}

      {painelAtivo && <QuickEntryModal />}
      <ImportPlanModal />
      {painelAtivo && <WeeklyReviewModal />}
      <ToastStack />
    </>
  );
};

export const App: React.FC = () => (
  <AppErrorBoundary>
    <AppProvider>
      <AppRouter />
    </AppProvider>
  </AppErrorBoundary>
);

export default App;
