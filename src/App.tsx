import React from 'react';
import { AppProvider, useApp } from './state/AppContext';
import { AppShell } from './components/layout/AppShell';
import { OnboardingPage } from './pages/OnboardingPage';
import { PostImportInterviewPage } from './pages/PostImportInterviewPage';
import { HojePage } from './pages/HojePage';
import { CalendarioPage } from './pages/CalendarioPage';
import { CartoesPage } from './pages/CartoesPage';
import { PlanoPage } from './pages/PlanoPage';
import { DividasPage } from './pages/DividasPage';
import { SimularCompraPage } from './pages/SimularCompraPage';
import { AssistenteEducacaoPage } from './pages/AssistenteEducacaoPage';
import { ConfiguracoesPage } from './pages/ConfiguracoesPage';
import { QuickEntryModal } from './components/modals/QuickEntryModal';
import { ImportPlanModal } from './components/modals/ImportPlanModal';
import { WeeklyReviewModal } from './components/modals/WeeklyReviewModal';
import { ToastStack } from './components/ui/Primitives';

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

  return (
    <>
      {!estado.inicializado ? (
        <OnboardingPage />
      ) : !estado.entrevistaConcluida ? (
        <PostImportInterviewPage />
      ) : (
        <AppShell>
          {rota === 'hoje' && <HojePage />}
          {rota === 'calendario' && <CalendarioPage />}
          {rota === 'cartoes' && <CartoesPage />}
          {rota === 'plano' && <PlanoPage />}
          {rota === 'dividas' && <DividasPage />}
          {rota === 'simular' && <SimularCompraPage />}
          {rota === 'assistente' && <AssistenteEducacaoPage />}
          {rota === 'configuracoes' && <ConfiguracoesPage />}
        </AppShell>
      )}

      <QuickEntryModal />
      <ImportPlanModal />
      <WeeklyReviewModal />
      <ToastStack />
    </>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <AppRouter />
  </AppProvider>
);

export default App;
