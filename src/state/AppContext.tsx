import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { Competencia, EstadoApp, TemaPreferido } from '../domain/types';
import { PLANO_DEMONSTRACAO_FICTICIO, criarEstadoVazio } from '../domain/demoData';
import {
  aplicarImportacaoInicial,
  criarBackupCompleto,
  validarArquivoInicial,
  type OpcoesAplicacaoImportacao,
} from '../domain/importer';
import {
  apagarBase,
  carregarEstado,
  escutarSincronizacaoAbas,
  migrarEstadoSeNecessario,
  obterInfoArmazenamento,
  salvarEstado,
  temGravacoesPendentes,
  type InfoArmazenamento,
} from '../storage/db';
import { compararDatas, extrairCompetencia, hojeSaoPaulo } from '../domain/date';
import { avaliarAlertasFinanceiros } from '../domain/alerts';
import { atualizarEstadoAlerta } from '../domain/actions';
import { detectarPlataforma, vibrarLeveAndroid, type InfoPlataforma } from '../domain/platform';

export type RotaApp =
  | 'hoje'
  | 'calendario'
  | 'cartoes'
  | 'plano'
  | 'dividas'
  | 'simular'
  | 'assistente'
  | 'configuracoes';

export interface ToastMensagem {
  id: string;
  tipo: 'sucesso' | 'erro' | 'info' | 'atencao';
  titulo: string;
  descricao?: string;
  podeDesfazer?: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface FileSystemWritableLike {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FileSystemFileHandleLike {
  name: string;
  createWritable: () => Promise<FileSystemWritableLike>;
}

type WindowWithFS = Window & {
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandleLike>;
};

interface AppContextValue {
  carregando: boolean;
  estado: EstadoApp;
  rota: RotaApp;
  setRota: (rota: RotaApp) => void;
  competenciaSelecionada: Competencia;
  setCompetenciaSelecionada: (comp: Competencia) => void;
  buscaGlobal: string;
  setBuscaGlobal: (q: string) => void;
  online: boolean;
  privacidade: boolean;
  alternarPrivacidade: () => void;
  temaEfetivo: 'claro' | 'escuro';
  setTema: (tema: TemaPreferido) => void;
  alternarTemaRapido: () => void;
  alternarModoRecuperacao: () => void;
  abrirEntrevistaGuiada: () => Promise<void>;
  concluirEntrevistaGuiada: () => Promise<void>;

  // State mutations with atomic IndexedDB save & undo snapshot
  atualizarEstado: (
    mutador: (atual: EstadoApp) => EstadoApp,
    opcoes?: { toast?: Omit<ToastMensagem, 'id'>; permitirDesfazer?: boolean },
  ) => Promise<boolean>;
  desfazerUltimaAcao: () => Promise<void>;
  temDesfazer: boolean;

  // Onboarding, Demo isolation, Backup & Import
  entrarModoDemo: () => Promise<void>;
  sairModoDemo: () => Promise<void>;
  iniciarDoZero: (dados: {
    saldoSemLimiteCentavos: number;
    reservaSeparadaCentavos: number;
    salarioLiquidoCentavos: number;
    diaCreditoSalario: number | null;
    despesasForaCartoesCentavos: number;
    nomeCartaoPrincipal?: string;
    faturaAtualCartaoCentavos?: number | null;
    diaVencimentoCartao?: number | null;
  }) => Promise<void>;
  concluirEntrevistaCompleta: (novoEstado: EstadoApp) => Promise<boolean>;
  importarPlanoInicial: (
    rawJson: unknown,
    opcoes?: OpcoesAplicacaoImportacao,
  ) => Promise<{ ok: boolean; mensagem: string }>;
  restaurarBackup: (estadoRestaurado: EstadoApp) => Promise<boolean>;
  registrarBackupRealizado: () => Promise<void>;
  exportarBackupJSON: () => void;
  salvarNoArquivoLocal: (escolherNovo?: boolean) => Promise<boolean>;
  arquivoVinculadoNome: string | null;
  suportaSalvarDiretoArquivo: boolean;
  desvincularArquivoLocal: () => void;
  alternarNotificacoesNavegador: () => Promise<void>;
  apagarTodosOsDados: () => Promise<void>;

  // Modals & Drawers
  modalRegistroAberto: boolean;
  abrirRegistroRapido: (tipoInicial?: 'saida' | 'entrada') => void;
  fecharRegistroRapido: () => void;
  tipoRegistroInicial: 'saida' | 'entrada';

  modalRevisaoAberto: boolean;
  setModalRevisaoAberto: (v: boolean) => void;

  modalImportacaoAberto: boolean;
  setModalImportacaoAberto: (v: boolean) => void;

  // Toasts & Alerts
  toasts: ToastMensagem[];
  notificar: (toast: Omit<ToastMensagem, 'id'>) => void;
  dispensarToast: (id: string) => void;
  erroEspacoDisco: string | null;

  // PWA, Platform & Storage info
  plataforma: InfoPlataforma;
  podeInstalarPWA: boolean;
  appInstaladoStandalone: boolean;
  dispararInstalacaoPWA: () => Promise<'accepted' | 'dismissed' | 'indisponivel'>;
  atualizacaoDisponivel: boolean;
  aplicarAtualizacaoPWA: () => void;
  dispensarAtualizacaoPWA: () => void;
  infoArmazenamento: InfoArmazenamento;
  atualizarInfoArmazenamento: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const PREF_TEMA_KEY = 'prumo_tema_preferido';
const PREF_PRIVACIDADE_KEY = 'prumo_modo_privacidade';

function lerTemaLocal(): TemaPreferido {
  try {
    const v = localStorage.getItem(PREF_TEMA_KEY);
    if (v === 'claro' || v === 'escuro' || v === 'sistema') return v;
  } catch {
    // ignore
  }
  return 'sistema';
}

function resolverTemaEfetivo(tema: TemaPreferido): 'claro' | 'escuro' {
  if (tema === 'claro') return 'claro';
  if (tema === 'escuro') return 'escuro';
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'escuro';
  }
  return 'claro';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [carregando, setCarregando] = useState(true);
  const [estado, setEstado] = useState<EstadoApp>(() => {
    const vazio = criarEstadoVazio(false);
    vazio.preferencias.tema = lerTemaLocal();
    try {
      vazio.preferencias.modoPrivacidade = localStorage.getItem(PREF_PRIVACIDADE_KEY) === '1';
    } catch {
      // ignore
    }
    return vazio;
  });

  const [rota, setRota] = useState<RotaApp>('hoje');
  const [competenciaSelecionada, setCompetenciaSelecionada] = useState<Competencia>(() =>
    extrairCompetencia(estado.dataReferenciaHoje),
  );
  const [buscaGlobal, setBuscaGlobal] = useState('');
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [temaSistemaEscuro, setTemaSistemaEscuro] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
      : false,
  );

  const [modalRegistroAberto, setModalRegistroAberto] = useState(false);
  const [tipoRegistroInicial, setTipoRegistroInicial] = useState<'saida' | 'entrada'>('saida');
  const [modalRevisaoAberto, setModalRevisaoAberto] = useState(false);
  const [modalImportacaoAberto, setModalImportacaoAberto] = useState(false);

  const [toasts, setToasts] = useState<ToastMensagem[]>([]);
  const [erroEspacoDisco, setErroEspacoDisco] = useState<string | null>(null);
  const [infoArmazenamento, setInfoArmazenamento] = useState<InfoArmazenamento>({
    persistente: null,
    usoBytes: null,
    cotaBytes: null,
  });

  const undoStackRef = useRef<EstadoApp[]>([]);
  const [temDesfazer, setTemDesfazer] = useState(false);
  const revisaoDiscoRef = useRef<number>(0);
  const estadoRef = useRef<EstadoApp>(estado);
  estadoRef.current = estado;
  const writeQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const fileHandleRef = useRef<FileSystemFileHandleLike | null>(null);
  const notificandoChavesRef = useRef<Set<string>>(new Set());
  const [arquivoVinculadoNome, setArquivoVinculadoNome] = useState<string | null>(null);
  const suportaSalvarDiretoArquivo =
    typeof window !== 'undefined' &&
    typeof (window as WindowWithFS).showSaveFilePicker === 'function';

  // Platform detection (Android vs iOS vs Desktop)
  const plataforma = useMemo<InfoPlataforma>(() => detectarPlataforma(), []);

  // PWA Install Prompt
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [appInstaladoStandalone, setAppInstaladoStandalone] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  });

  // Service Worker update management via vite-plugin-pwa
  const {
    needRefresh: [atualizacaoDisponivel, setAtualizacaoDisponivel],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.warn('SW registration skipped/failed:', error);
    },
  });

  const notificar = useCallback((toast: Omit<ToastMensagem, 'id'>) => {
    const id = `toast-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.podeDesfazer ? 7000 : 4200);
  }, []);

  const dispensarToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const atualizarInfoArmazenamento = useCallback(async () => {
    const info = await obterInfoArmazenamento();
    setInfoArmazenamento(info);
  }, []);

  // Load initial personal state from IndexedDB on mount
  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const salvo = await carregarEstado(false);
        if (!ativo) return;
        if (salvo) {
          // Advance personal reference date automatically to today in America/Sao_Paulo
          // whenever real calendar date has progressed past dataBase (Demo stays pinned!)
          const hojeReal = hojeSaoPaulo();
          const dataBase = salvo.importacao?.dataBase ?? salvo.dataReferenciaHoje;
          const ajustado =
            !salvo.modoDemo && compararDatas(hojeReal, dataBase) > 0 && salvo.dataReferenciaHoje !== hojeReal
              ? { ...salvo, dataReferenciaHoje: hojeReal }
              : salvo;
          revisaoDiscoRef.current = ajustado.revisaoLocal;
          estadoRef.current = ajustado;
          setEstado(ajustado);
          setCompetenciaSelecionada(
            ajustado.folha?.primeiroMesFinanciado ?? extrairCompetencia(ajustado.dataReferenciaHoje),
          );
        }
      } catch {
        // Keep clean empty state
      } finally {
        if (ativo) {
          setCarregando(false);
          void atualizarInfoArmazenamento();
        }
      }
    })();
    return () => {
      ativo = false;
    };
  }, [atualizarInfoArmazenamento]);

  // Cross-tab BroadcastChannel synchronization
  useEffect(() => {
    return escutarSincronizacaoAbas(async (ev) => {
      if (ev.modoDemo !== estado.modoDemo) return;
      if (ev.revisaoLocal === -1) {
        const vazio = criarEstadoVazio(estado.modoDemo);
        revisaoDiscoRef.current = 0;
        estadoRef.current = vazio;
        setEstado(vazio);
        return;
      }
      if (ev.revisaoLocal > revisaoDiscoRef.current) {
        const atualizado = await carregarEstado(estado.modoDemo);
        if (atualizado) {
          revisaoDiscoRef.current = atualizado.revisaoLocal;
          estadoRef.current = atualizado;
          setEstado(atualizado);
          notificar({
            tipo: 'info',
            titulo: 'Dados sincronizados',
            descricao: 'Alterações feitas em outra aba foram carregadas automaticamente.',
          });
        }
      }
    });
  }, [estado.modoDemo, notificar]);

  // Online / Offline listeners
  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      notificar({
        tipo: 'sucesso',
        titulo: 'Conexão restabelecida',
        descricao: 'Todos os seus lançamentos locais permanecem salvos neste aparelho.',
      });
    };
    const onOffline = () => {
      setOnline(false);
      notificar({
        tipo: 'info',
        titulo: 'Modo off-line ativo',
        descricao: 'Você pode consultar, lançar, simular e exportar normalmente sem internet.',
      });
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [notificar]);

  // Automatic civil-day rollover check & focus/visibility re-evaluation (Alertas v1.0)
  useEffect(() => {
    const checarViradaDia = () => {
      const atual = estadoRef.current;
      if (!atual.inicializado || atual.modoDemo) return;
      const hojeReal = hojeSaoPaulo();
      const dataBase = atual.importacao?.dataBase ?? atual.dataReferenciaHoje;
      if (compararDatas(hojeReal, dataBase) > 0 && atual.dataReferenciaHoje !== hojeReal) {
        const proximo = { ...atual, dataReferenciaHoje: hojeReal };
        estadoRef.current = proximo;
        setEstado(proximo);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checarViradaDia();
    };
    const timer = window.setInterval(checarViradaDia, 60_000);
    window.addEventListener('focus', checarViradaDia);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checarViradaDia);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Capture PWA beforeinstallprompt & appinstalled
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setAppInstaladoStandalone(true);
      notificar({
        tipo: 'sucesso',
        titulo: 'Prumo instalado',
        descricao: 'Agora você pode abrir o aplicativo diretamente pelo ícone do seu aparelho.',
      });
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [notificar]);

  // System dark-mode listener
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setTemaSistemaEscuro(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const temaEfetivo: 'claro' | 'escuro' = useMemo(() => {
    if (estado.preferencias.tema === 'claro') return 'claro';
    if (estado.preferencias.tema === 'escuro') return 'escuro';
    return temaSistemaEscuro ? 'escuro' : 'claro';
  }, [estado.preferencias.tema, temaSistemaEscuro]);

  // Apply theme & platform attributes to HTML root & sync all theme-color meta tags
  useEffect(() => {
    document.documentElement.dataset.theme = temaEfetivo === 'escuro' ? 'dark' : 'light';
    document.documentElement.dataset.platform = plataforma.so;
    document.documentElement.dataset.standalone = appInstaladoStandalone ? '1' : '0';
    const corTema = temaEfetivo === 'escuro' ? '#0B1220' : '#14283F';
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', corTema);
    });
  }, [temaEfetivo, plataforma.so, appInstaladoStandalone]);

  const atualizarEstado = useCallback(
    (
      mutador: (atual: EstadoApp) => EstadoApp,
      opcoes?: { toast?: Omit<ToastMensagem, 'id'>; permitirDesfazer?: boolean },
    ): Promise<boolean> => {
      // Serialize writes through a promise chain using estadoRef to prevent rapid-click stale closures
      const tarefa = writeQueueRef.current.then(async (): Promise<boolean> => {
        const anterior = estadoRef.current;
        const proximo = mutador(anterior);
        if (proximo === anterior) return true;

        const comRevisao: EstadoApp = {
          ...proximo,
          revisaoLocal: Math.max(anterior.revisaoLocal + 1, proximo.revisaoLocal),
          atualizadoEm: new Date().toISOString(),
        };

        const res = await salvarEstado(comRevisao, {
          modoDemo: comRevisao.modoDemo,
          revisaoEsperadaNoDisco: revisaoDiscoRef.current,
        });

        if (!res.ok) {
          if (res.motivo === 'sem_espaco') {
            setErroEspacoDisco(res.mensagem);
            notificar({
              tipo: 'erro',
              titulo: 'Espaço insuficiente no navegador',
              descricao: res.mensagem,
            });
            return false;
          }
          if (res.motivo === 'conflito_concorrencia') {
            const recente = await carregarEstado(comRevisao.modoDemo);
            if (recente) {
              revisaoDiscoRef.current = recente.revisaoLocal;
              estadoRef.current = recente;
              setEstado(recente);
            }
            notificar({
              tipo: 'atencao',
              titulo: 'Conflito entre abas evitado',
              descricao: res.mensagem,
            });
            return false;
          }
          notificar({ tipo: 'erro', titulo: 'Erro ao salvar', descricao: res.mensagem });
          return false;
        }

        if (opcoes?.permitirDesfazer) {
          undoStackRef.current = [...undoStackRef.current.slice(-14), anterior];
          setTemDesfazer(true);
        }

        revisaoDiscoRef.current = comRevisao.revisaoLocal;
        estadoRef.current = comRevisao;
        setErroEspacoDisco(null);
        setEstado(comRevisao);
        if (opcoes?.toast) {
          notificar({ ...opcoes.toast, podeDesfazer: opcoes.permitirDesfazer });
          if (opcoes.toast.tipo === 'sucesso') {
            vibrarLeveAndroid(plataforma, 10);
          }
        }
        return true;
      });

      writeQueueRef.current = tarefa.catch(() => false);
      return tarefa;
    },
    [notificar, plataforma],
  );

  // Post-save neutral urgent browser notification & automatic alert closure (Alertas v1.0)
  useEffect(() => {
    if (!estado.inicializado || estado.modoDemo) return;
    const aval = avaliarAlertasFinanceiros(estado, { evento: 'movimentacao' });

    // Auto-close alerts whose underlying conditions are resolved
    if (aval.chavesResolvidas.length > 0) {
      const chaves = aval.chavesResolvidas;
      void atualizarEstado((atual) => {
        const mapa = { ...(atual.alertasEstado ?? {}) };
        let mudou = false;
        for (const ch of chaves) {
          if (mapa[ch] && mapa[ch].status !== 'encerrado') {
            mapa[ch] = {
              ...mapa[ch],
              status: 'encerrado',
            };
            mudou = true;
          }
        }
        return mudou ? { ...atual, alertasEstado: mapa } : atual;
      });
    }

    // Dispatch at most ONE neutral browser notification per occurrence key AFTER confirmed DB save
    if (
      !estado.preferencias.notificacoesNavegadorAtivas ||
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    const urgente = aval.ativos.find(
      (al) =>
        al.urgenteParaNotificacao &&
        !estado.alertasEstado?.[al.chave]?.notificadoEm &&
        !notificandoChavesRef.current.has(al.chave),
    );
    if (!urgente) return;

    notificandoChavesRef.current.add(urgente.chave);
    const agoraIso = new Date().toISOString();
    void atualizarEstado((atual) => {
      const prev = atual.alertasEstado?.[urgente.chave];
      if (prev?.notificadoEm) return atual;
      return atualizarEstadoAlerta(atual, urgente.chave, {
        status: prev?.status ?? 'ativo',
        adiadoAte: prev?.adiadoAte ?? null,
        vistoEm: prev?.vistoEm ?? agoraIso,
        ultimaGravidade: urgente.gravidadePeso,
        ultimaDataCritica: urgente.dataCritica,
        ultimoValorImpactoCentavos: urgente.valorImpactoCentavos,
        notificadoEm: agoraIso,
      });
    }).then((gravadoComSucesso) => {
      if (gravadoComSucesso && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('Prumo', {
            body: 'Você tem uma revisão financeira pendente',
            tag: urgente.chave,
          });
        } catch {
          // Ignore browser restrictions in non-SW contexts
        }
      }
    });
  }, [
    estado.inicializado,
    estado.modoDemo,
    estado.revisaoLocal,
    estado.dataReferenciaHoje,
    estado.preferencias.notificacoesNavegadorAtivas,
    estado,
    atualizarEstado,
  ]);

  const desfazerUltimaAcao = useCallback(async () => {
    const ultimo = undoStackRef.current.pop();
    setTemDesfazer(undoStackRef.current.length > 0);
    if (!ultimo) return;

    await writeQueueRef.current.then(async () => {
      const restaurado: EstadoApp = {
        ...ultimo,
        revisaoLocal: Math.max(estadoRef.current.revisaoLocal, revisaoDiscoRef.current) + 1,
        atualizadoEm: new Date().toISOString(),
      };
      const res = await salvarEstado(restaurado, {
        modoDemo: restaurado.modoDemo,
        forcarSobrescrita: true,
      });
      if (res.ok) {
        revisaoDiscoRef.current = restaurado.revisaoLocal;
        estadoRef.current = restaurado;
        setEstado(restaurado);
        notificar({
          tipo: 'info',
          titulo: 'Alteração desfeita',
          descricao: 'O estado anterior foi restaurado com segurança.',
        });
      }
    });
  }, [notificar]);

  const setTema = useCallback(
    (tema: TemaPreferido) => {
      try {
        localStorage.setItem(PREF_TEMA_KEY, tema);
      } catch {
        // ignore
      }
      if (estadoRef.current.inicializado) {
        const otimista: EstadoApp = {
          ...estadoRef.current,
          preferencias: { ...estadoRef.current.preferencias, tema },
        };
        setEstado(otimista);
        void atualizarEstado((e) => ({
          ...e,
          preferencias: { ...e.preferencias, tema },
        }));
      } else {
        setEstado((e) => {
          const next = { ...e, preferencias: { ...e.preferencias, tema } };
          estadoRef.current = next;
          return next;
        });
      }
    },
    [atualizarEstado],
  );

  const alternarTemaRapido = useCallback(() => {
    const efetivo = resolverTemaEfetivo(estadoRef.current.preferencias.tema);
    setTema(efetivo === 'escuro' ? 'claro' : 'escuro');
  }, [setTema]);

  const alternarPrivacidade = useCallback(() => {
    const novoValor = !estadoRef.current.preferencias.modoPrivacidade;
    try {
      localStorage.setItem(PREF_PRIVACIDADE_KEY, novoValor ? '1' : '0');
    } catch {
      // ignore
    }
    if (estadoRef.current.inicializado) {
      const otimista: EstadoApp = {
        ...estadoRef.current,
        preferencias: { ...estadoRef.current.preferencias, modoPrivacidade: novoValor },
      };
      setEstado(otimista);
      void atualizarEstado((e) => ({
        ...e,
        preferencias: { ...e.preferencias, modoPrivacidade: novoValor },
      }));
    } else {
      setEstado((e) => {
        const next = { ...e, preferencias: { ...e.preferencias, modoPrivacidade: novoValor } };
        estadoRef.current = next;
        return next;
      });
    }
  }, [atualizarEstado]);

  const alternarModoRecuperacao = useCallback(() => {
    void atualizarEstado(
      (e) => ({
        ...e,
        planejamento: {
          ...e.planejamento,
          modoRecuperacaoAtivo: !e.planejamento.modoRecuperacaoAtivo,
        },
      }),
      {
        toast: {
          tipo: 'info',
          titulo: estado.planejamento.modoRecuperacaoAtivo
            ? 'Painel Completo ativado'
            : 'Modo Assistente ativado',
          descricao: estado.planejamento.modoRecuperacaoAtivo
            ? 'Exibindo todos os gráficos e detalhamentos técnicos.'
            : 'Linguagem simples dizendo o que fazer, o que evitar e como ficam os próximos meses.',
        },
      },
    );
  }, [estado.planejamento.modoRecuperacaoAtivo, atualizarEstado]);

  const abrirEntrevistaGuiada = useCallback(async () => {
    await atualizarEstado((e) => ({
      ...e,
      entrevistaConcluida: false,
    }));
  }, [atualizarEstado]);

  const concluirEntrevistaGuiada = useCallback(async () => {
    await atualizarEstado((e) => ({
      ...e,
      entrevistaConcluida: true,
    }));
    setRota('hoje');
  }, [atualizarEstado]);

  const entrarModoDemo = useCallback(async () => {
    const { estado: estadoDemo } = aplicarImportacaoInicial(
      criarEstadoVazio(true),
      PLANO_DEMONSTRACAO_FICTICIO,
      { modoDemo: true },
    );
    estadoDemo.preferencias.tema = estado.preferencias.tema;
    estadoDemo.preferencias.modoPrivacidade = estado.preferencias.modoPrivacidade;

    await salvarEstado(estadoDemo, { modoDemo: true, forcarSobrescrita: true });
    revisaoDiscoRef.current = estadoDemo.revisaoLocal;
    estadoRef.current = estadoDemo;
    undoStackRef.current = [];
    setTemDesfazer(false);
    setEstado(estadoDemo);
    setCompetenciaSelecionada(estadoDemo.folha?.primeiroMesFinanciado ?? '2031-01');
    setRota('hoje');
    notificar({
      tipo: 'info',
      titulo: 'Modo Demonstração aberto',
      descricao: 'Área isolada com dados fictícios. Seus dados pessoais não são afetados.',
    });
  }, [estado.preferencias.tema, estado.preferencias.modoPrivacidade, notificar]);

  const sairModoDemo = useCallback(async () => {
    await apagarBase(true);
    const pessoal = await carregarEstado(false);
    undoStackRef.current = [];
    setTemDesfazer(false);
    if (pessoal) {
      revisaoDiscoRef.current = pessoal.revisaoLocal;
      estadoRef.current = pessoal;
      setEstado(pessoal);
      setCompetenciaSelecionada(
        pessoal.folha?.primeiroMesFinanciado ?? extrairCompetencia(pessoal.dataReferenciaHoje),
      );
    } else {
      const vazio = criarEstadoVazio(false);
      vazio.preferencias.tema = estadoRef.current.preferencias.tema;
      vazio.preferencias.modoPrivacidade = estadoRef.current.preferencias.modoPrivacidade;
      revisaoDiscoRef.current = 0;
      estadoRef.current = vazio;
      setEstado(vazio);
    }
    setRota('hoje');
    notificar({
      tipo: 'sucesso',
      titulo: 'Saiu da demonstração',
      descricao: 'De volta à sua área pessoal isolada.',
    });
  }, [estado.preferencias.tema, notificar]);

  const iniciarDoZero = useCallback(
    async (dados: {
      saldoSemLimiteCentavos: number;
      reservaSeparadaCentavos: number;
      salarioLiquidoCentavos: number;
      diaCreditoSalario: number | null;
      despesasForaCartoesCentavos: number;
      nomeCartaoPrincipal?: string;
      faturaAtualCartaoCentavos?: number | null;
      diaVencimentoCartao?: number | null;
    }) => {
      const base = criarEstadoVazio(false);
      const hoje = base.dataReferenciaHoje;
      const compAtual = extrairCompetencia(hoje);
      const agora = new Date().toISOString();

      const novoEstado: EstadoApp = {
        ...base,
        inicializado: true,
        entrevistaConcluida: true,
        revisaoLocal: 1,
        atualizadoEm: agora,
        preferencias: { ...estado.preferencias },
        contas: [
          {
            id: 'principal',
            nome: 'Conta principal',
            tipo: 'corrente',
            saldoInicialSemLimiteCentavos: dados.saldoSemLimiteCentavos,
            dataBaseSaldo: hoje,
            incluirNoCaixaOperacional: true,
            encargosPendentesCentavos: dados.saldoSemLimiteCentavos < 0 ? null : 0,
            encargosPendentesData: null,
          },
          {
            id: 'reserva',
            nome: 'Reserva separada',
            tipo: 'reserva',
            saldoInicialSemLimiteCentavos: dados.reservaSeparadaCentavos,
            dataBaseSaldo: hoje,
            incluirNoCaixaOperacional: false,
            encargosPendentesCentavos: 0,
            encargosPendentesData: null,
          },
        ],
        folha:
          dados.salarioLiquidoCentavos > 0
            ? {
                competenciaReferencia: compAtual,
                liquidoCreditadoCentavos: dados.salarioLiquidoCentavos,
                liquidoAntesConsignadoCentavos: dados.salarioLiquidoCentavos,
                consignadoJaRetido: false,
                primeiroMesFinanciado: compAtual,
                dataPrimeiroCreditoPrevisto: null,
                diaHabitualCredito: dados.diaCreditoSalario,
              }
            : null,
        categorias: [
          {
            id: 'contas',
            nome: 'Contas da casa',
            baseMensalCentavos: Math.round(dados.despesasForaCartoesCentavos * 0.25),
            metaTesteCentavos: Math.round(dados.despesasForaCartoesCentavos * 0.23),
            diaVencimento: null,
            essencial: true,
            flexivelSemanal: false,
            icone: 'Zap',
            ativa: true,
          },
          {
            id: 'alimentacao',
            nome: 'Alimentação',
            baseMensalCentavos: Math.round(dados.despesasForaCartoesCentavos * 0.45),
            metaTesteCentavos: Math.round(dados.despesasForaCartoesCentavos * 0.4),
            diaVencimento: null,
            essencial: true,
            flexivelSemanal: false,
            icone: 'ShoppingCart',
            ativa: true,
          },
          {
            id: 'transporte',
            nome: 'Transporte',
            baseMensalCentavos: Math.round(dados.despesasForaCartoesCentavos * 0.2),
            metaTesteCentavos: Math.round(dados.despesasForaCartoesCentavos * 0.18),
            diaVencimento: null,
            essencial: true,
            flexivelSemanal: true,
            icone: 'Car',
            ativa: true,
          },
          {
            id: 'outros',
            nome: 'Outros',
            baseMensalCentavos:
              dados.despesasForaCartoesCentavos -
              Math.round(dados.despesasForaCartoesCentavos * 0.25) -
              Math.round(dados.despesasForaCartoesCentavos * 0.45) -
              Math.round(dados.despesasForaCartoesCentavos * 0.2),
            metaTesteCentavos: Math.round(dados.despesasForaCartoesCentavos * 0.08),
            diaVencimento: null,
            essencial: false,
            flexivelSemanal: true,
            icone: 'Package',
            ativa: true,
          },
        ],
        cartoes: dados.nomeCartaoPrincipal?.trim()
          ? [
              {
                id: 'c1',
                nome: dados.nomeCartaoPrincipal.trim(),
                diaFechamento: null,
                diaVencimento: dados.diaVencimentoCartao ?? null,
                limiteTotalCentavos: null,
                mediaMensalCentavos: null,
                mediaCobreApenasDemaisGastos: false,
                origemReferencia: null,
                primeiroMesVencimentoRecorrencias: compAtual,
                coberturaPadraoRecorrencias: 'a_conferir',
                coberturaPorFatura: [],
                recorrenciasMensais: [],
                parcelamentosObservados: [],
                faturas:
                  dados.faturaAtualCartaoCentavos != null
                    ? [
                        {
                          mesVencimento: compAtual,
                          totalReferenciaCentavos: dados.faturaAtualCartaoCentavos,
                          dataConferenciaReferencia: hoje,
                          status: 'aberta',
                          totalFechadoCentavos: null,
                          dataFechamentoEfetiva: null,
                          dataVencimentoEfetiva: null,
                          encargosParcialPendentes: false,
                          divergenciaConciliada: false,
                        },
                      ]
                    : [],
                compras: [],
                pagamentos: [],
              },
            ]
          : [],
        planejamento: {
          ...base.planejamento,
          metaInicialReservaCentavos: Math.max(100000, dados.despesasForaCartoesCentavos),
          modoRecuperacaoAtivo: dados.saldoSemLimiteCentavos < 0,
        },
      };

      await salvarEstado(novoEstado, { modoDemo: false, forcarSobrescrita: true });
      revisaoDiscoRef.current = novoEstado.revisaoLocal;
      estadoRef.current = novoEstado;
      setEstado(novoEstado);
      setCompetenciaSelecionada(compAtual);
      setRota('hoje');
      notificar({
        tipo: 'sucesso',
        titulo: 'Plano inicial criado',
        descricao: 'Você já pode acompanhar o mês e completar datas quando desejar.',
      });
    },
    [estado.preferencias, notificar],
  );

  const concluirEntrevistaCompleta = useCallback(
    async (novoEstado: EstadoApp): Promise<boolean> => {
      const normalizado: EstadoApp = {
        ...novoEstado,
        inicializado: true,
        entrevistaConcluida: true,
        modoDemo: false,
        revisaoLocal: Math.max(1, estadoRef.current.revisaoLocal + 1),
        atualizadoEm: new Date().toISOString(),
        preferencias: {
          ...novoEstado.preferencias,
          tema: estadoRef.current.preferencias.tema,
          modoPrivacidade: estadoRef.current.preferencias.modoPrivacidade,
        },
      };

      const res = await salvarEstado(normalizado, { modoDemo: false, forcarSobrescrita: true });
      if (!res.ok) {
        notificar({
          tipo: 'erro',
          titulo: 'Erro ao salvar entrevista',
          descricao: res.mensagem,
        });
        return false;
      }

      revisaoDiscoRef.current = normalizado.revisaoLocal;
      estadoRef.current = normalizado;
      notificandoChavesRef.current.clear();
      undoStackRef.current = [];
      setTemDesfazer(false);
      setEstado(normalizado);
      setCompetenciaSelecionada(
        normalizado.folha?.primeiroMesFinanciado ??
          extrairCompetencia(normalizado.dataReferenciaHoje),
      );
      setRota('hoje');
      notificar({
        tipo: 'sucesso',
        titulo: 'Seu painel foi montado!',
        descricao:
          'Todos os dados foram salvos neste aparelho. O que ficou para depois pode ser preenchido a qualquer momento.',
      });
      return true;
    },
    [notificar],
  );

  const importarPlanoInicial = useCallback(
    async (
      rawJson: unknown,
      opcoes?: OpcoesAplicacaoImportacao,
    ): Promise<{ ok: boolean; mensagem: string }> => {
      const validacao = validarArquivoInicial(rawJson);
      if (!validacao.valido) {
        return {
          ok: false,
          mensagem: validacao.erros.map((e) => `${e.campo}: ${e.mensagem}`).join(' | '),
        };
      }

      // If currently in demo mode and importing a personal plan, switch cleanly to personal DB
      const baseAlvo = estado.modoDemo
        ? (await carregarEstado(false)) ?? criarEstadoVazio(false)
        : estado;

      const { estado: novoEstado, analise } = aplicarImportacaoInicial(
        baseAlvo,
        validacao.dados,
        { ...opcoes, modoDemo: false },
      );

      novoEstado.preferencias = {
        ...novoEstado.preferencias,
        tema: estado.preferencias.tema,
        modoPrivacidade: estado.preferencias.modoPrivacidade,
      };

      const res = await salvarEstado(novoEstado, {
        modoDemo: false,
        forcarSobrescrita: true,
      });
      if (!res.ok) {
        return { ok: false, mensagem: res.mensagem };
      }

      revisaoDiscoRef.current = novoEstado.revisaoLocal;
      estadoRef.current = novoEstado;
      notificandoChavesRef.current.clear();
      undoStackRef.current = [];
      setTemDesfazer(false);
      setEstado(novoEstado);
      setCompetenciaSelecionada(
        novoEstado.folha?.primeiroMesFinanciado ?? extrairCompetencia(novoEstado.dataReferenciaHoje),
      );
      setRota('hoje');

      const msg =
        analise.tipo === 'identica_idempotente'
          ? 'Arquivo já importado anteriormente. Nenhuma duplicação foi criada.'
          : analise.tipo === 'revisao_posterior'
            ? `Revisão ${analise.revisaoNova} mesclada preservando seus lançamentos e edições.`
            : 'Arquivo lido! Agora responda perguntas rápidas para montarmos seu painel.';

      notificar({ tipo: 'sucesso', titulo: 'Arquivo importado', descricao: msg });
      return { ok: true, mensagem: msg };
    },
    [estado, notificar],
  );

  const restaurarBackup = useCallback(
    async (estadoRestaurado: EstadoApp): Promise<boolean> => {
      const migrado = migrarEstadoSeNecessario(estadoRestaurado, false);
      const normalizado: EstadoApp = {
        ...migrado,
        modoDemo: false,
        inicializado: true,
        entrevistaConcluida: estadoRestaurado.entrevistaConcluida ?? true,
        revisaoLocal: Math.max(estadoRef.current.revisaoLocal + 1, migrado.revisaoLocal + 1),
        atualizadoEm: new Date().toISOString(),
      };
      const res = await salvarEstado(normalizado, { modoDemo: false, forcarSobrescrita: true });
      if (!res.ok) {
        notificar({ tipo: 'erro', titulo: 'Erro ao restaurar backup', descricao: res.mensagem });
        return false;
      }
      revisaoDiscoRef.current = normalizado.revisaoLocal;
      estadoRef.current = normalizado;
      notificandoChavesRef.current.clear();
      undoStackRef.current = [];
      setTemDesfazer(false);
      setEstado(normalizado);
      setCompetenciaSelecionada(
        normalizado.folha?.primeiroMesFinanciado ??
          extrairCompetencia(normalizado.dataReferenciaHoje),
      );
      notificar({
        tipo: 'sucesso',
        titulo: 'Backup restaurado',
        descricao: 'Histórico, faturas, pendências e vínculos recuperados integralmente.',
      });
      return true;
    },
    [notificar],
  );

  const registrarBackupRealizado = useCallback(async () => {
    await atualizarEstado((e) => ({
      ...e,
      ultimoBackupEm: new Date().toISOString(),
    }));
  }, [atualizarEstado]);

  const exportarBackupJSON = useCallback(() => {
    const atual = estadoRef.current;
    const backup = criarBackupCompleto(atual);
    const json = JSON.stringify(backup, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dataTag = hojeSaoPaulo();
    a.href = url;
    a.download = `prumo-backup-${atual.modoDemo ? 'demo-' : ''}${dataTag}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    if (!atual.modoDemo) {
      void registrarBackupRealizado();
    }
    notificar({
      tipo: 'sucesso',
      titulo: 'Backup exportado',
      descricao:
        'Arquivo JSON salvo no seu aparelho. Como contém dados legíveis, guarde-o em local pessoal protegido.',
    });
  }, [registrarBackupRealizado, notificar]);

  const salvarNoArquivoLocal = useCallback(
    async (escolherNovo = false): Promise<boolean> => {
      const win = typeof window !== 'undefined' ? (window as WindowWithFS) : null;
      if (!win?.showSaveFilePicker) {
        exportarBackupJSON();
        return true;
      }

      try {
        let handle = escolherNovo ? null : fileHandleRef.current;
        if (!handle) {
          const dataTag = hojeSaoPaulo();
          handle = await win.showSaveFilePicker({
            suggestedName: `prumo-dados-${dataTag}.json`,
            types: [
              {
                description: 'Backup Prumo (.json)',
                accept: { 'application/json': ['.json'] },
              },
            ],
          });
          fileHandleRef.current = handle;
          setArquivoVinculadoNome(handle.name);
        }

        const backup = criarBackupCompleto(estadoRef.current);
        const writable = await handle.createWritable();
        await writable.write(JSON.stringify(backup, null, 2));
        await writable.close();

        if (!estadoRef.current.modoDemo) {
          await registrarBackupRealizado();
        }
        notificar({
          tipo: 'sucesso',
          titulo: `Salvo em ${handle.name}`,
          descricao:
            'Todas as suas alterações foram gravadas direto no arquivo escolhido (ótimo para sincronizar via OneDrive/Drive).',
        });
        return true;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return false;
        }
        // Fallback smoothly to regular JSON download if permission/handle expired
        fileHandleRef.current = null;
        setArquivoVinculadoNome(null);
        exportarBackupJSON();
        return true;
      }
    },
    [exportarBackupJSON, registrarBackupRealizado, notificar],
  );

  const desvincularArquivoLocal = useCallback(() => {
    fileHandleRef.current = null;
    setArquivoVinculadoNome(null);
  }, []);

  const alternarNotificacoesNavegador = useCallback(async () => {
    const atualAtivo = Boolean(estadoRef.current.preferencias.notificacoesNavegadorAtivas);
    if (atualAtivo) {
      await atualizarEstado(
        (e) => ({
          ...e,
          preferencias: { ...e.preferencias, notificacoesNavegadorAtivas: false },
        }),
        { toast: { tipo: 'info', titulo: 'Notificações do navegador desativadas' } },
      );
      return;
    }

    if (typeof Notification === 'undefined') {
      notificar({
        tipo: 'atencao',
        titulo: 'Navegador sem suporte a notificações',
        descricao: 'Você continua vendo todos os avisos dentro do aplicativo e pode baixar o lembrete .ics.',
      });
      return;
    }

    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm !== 'granted') {
      notificar({
        tipo: 'atencao',
        titulo: 'Permissão não concedida',
        descricao: 'Os avisos continuam aparecendo normalmente dentro do aplicativo.',
      });
      return;
    }

    await atualizarEstado(
      (e) => ({
        ...e,
        preferencias: { ...e.preferencias, notificacoesNavegadorAtivas: true },
      }),
      {
        toast: {
          tipo: 'sucesso',
          titulo: 'Notificações neutras ativadas',
          descricao: 'Avisos urgentes usarão apenas o texto neutro "Você tem uma revisão financeira pendente", sem valores.',
        },
      },
    );
  }, [atualizarEstado, notificar]);

  const apagarTodosOsDados = useCallback(async () => {
    const atual = estadoRef.current;
    await apagarBase(atual.modoDemo);
    const vazio = criarEstadoVazio(false);
    vazio.preferencias.tema = atual.preferencias.tema;
    vazio.preferencias.modoPrivacidade = atual.preferencias.modoPrivacidade;
    revisaoDiscoRef.current = 0;
    estadoRef.current = vazio;
    notificandoChavesRef.current.clear();
    fileHandleRef.current = null;
    setArquivoVinculadoNome(null);
    undoStackRef.current = [];
    setTemDesfazer(false);
    setEstado(vazio);
    setRota('hoje');
    notificar({
      tipo: 'info',
      titulo: 'Base apagada neste aparelho',
      descricao: 'Todos os dados locais foram removidos com segurança.',
    });
  }, [notificar]);

  const abrirRegistroRapido = useCallback((tipoInicial: 'saida' | 'entrada' = 'saida') => {
    setTipoRegistroInicial(tipoInicial);
    setModalRegistroAberto(true);
  }, []);

  const fecharRegistroRapido = useCallback(() => {
    setModalRegistroAberto(false);
  }, []);

  const dispararInstalacaoPWA = useCallback(async () => {
    if (!installEvent) return 'indisponivel' as const;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    if (outcome === 'accepted') {
      setInstallEvent(null);
    }
    return outcome;
  }, [installEvent]);

  const aplicarAtualizacaoPWA = useCallback(() => {
    if (temGravacoesPendentes()) {
      notificar({
        tipo: 'atencao',
        titulo: 'Aguarde a gravação finalizar',
        descricao: 'Há uma gravação pendente em andamento. Tente atualizar novamente em instantes.',
      });
      return;
    }
    void updateServiceWorker(true);
  }, [notificar, updateServiceWorker]);

  const dispensarAtualizacaoPWA = useCallback(() => {
    setAtualizacaoDisponivel(false);
  }, [setAtualizacaoDisponivel]);

  const value: AppContextValue = {
    carregando,
    estado,
    rota,
    setRota,
    competenciaSelecionada,
    setCompetenciaSelecionada,
    buscaGlobal,
    setBuscaGlobal,
    online,
    privacidade: estado.preferencias.modoPrivacidade,
    alternarPrivacidade,
    temaEfetivo,
    setTema,
    alternarTemaRapido,
    alternarModoRecuperacao,
    abrirEntrevistaGuiada,
    concluirEntrevistaGuiada,
    atualizarEstado,
    desfazerUltimaAcao,
    temDesfazer,
    entrarModoDemo,
    sairModoDemo,
    iniciarDoZero,
    concluirEntrevistaCompleta,
    importarPlanoInicial,
    restaurarBackup,
    registrarBackupRealizado,
    exportarBackupJSON,
    salvarNoArquivoLocal,
    arquivoVinculadoNome,
    suportaSalvarDiretoArquivo,
    desvincularArquivoLocal,
    alternarNotificacoesNavegador,
    apagarTodosOsDados,
    modalRegistroAberto,
    abrirRegistroRapido,
    fecharRegistroRapido,
    tipoRegistroInicial,
    modalRevisaoAberto,
    setModalRevisaoAberto,
    modalImportacaoAberto,
    setModalImportacaoAberto,
    toasts,
    notificar,
    dispensarToast,
    erroEspacoDisco,
    plataforma,
    podeInstalarPWA: installEvent !== null && !appInstaladoStandalone,
    appInstaladoStandalone,
    dispararInstalacaoPWA,
    atualizacaoDisponivel,
    aplicarAtualizacaoPWA,
    dispensarAtualizacaoPWA,
    infoArmazenamento,
    atualizarInfoArmazenamento,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
