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
  subAbaAlvo: string | null;
  navegarPara: (rota: RotaApp, subAba?: string) => void;
  consumirSubAbaAlvo: () => string | null;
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
  exportarBackupPessoalAtual: () => Promise<boolean>;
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
  const [subAbaAlvo, setSubAbaAlvo] = useState<string | null>(null);
  const subAbaAlvoRef = useRef<string | null>(null);
  const navegarPara = useCallback((proximaRota: RotaApp, subAba?: string) => {
    const alvo = subAba ?? null;
    subAbaAlvoRef.current = alvo;
    setSubAbaAlvo(alvo);
    setRota(proximaRota);
  }, []);
  const consumirSubAbaAlvo = useCallback(() => {
    const atual = subAbaAlvoRef.current;
    subAbaAlvoRef.current = null;
    setSubAbaAlvo(null);
    return atual;
  }, []);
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
  const sessaoIdRef = useRef<number>(0);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const fileHandleRef = useRef<FileSystemFileHandleLike | null>(null);
  const notificandoChavesRef = useRef<Set<string>>(new Set());
  const [arquivoVinculadoNome, setArquivoVinculadoNome] = useState<string | null>(null);
  const suportaSalvarDiretoArquivo =
    typeof window !== 'undefined' &&
    typeof (window as WindowWithFS).showSaveFilePicker === 'function';

  const enfileirarOperacao = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const tarefa = writeQueueRef.current.then(fn, fn);
    writeQueueRef.current = tarefa.catch(() => undefined);
    return tarefa;
  }, []);

  const resetarEstadosTransitorios = useCallback(() => {
    undoStackRef.current = [];
    setTemDesfazer(false);
    notificandoChavesRef.current.clear();
    fileHandleRef.current = null;
    setArquivoVinculadoNome(null);
    setBuscaGlobal('');
    setErroEspacoDisco(null);
    setModalRegistroAberto(false);
    setModalRevisaoAberto(false);
  }, []);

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
    const timer = window.setTimeout(() => {
      toastTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.podeDesfazer ? 7000 : 4200);
    toastTimersRef.current.set(id, timer);
  }, []);

  const dispensarToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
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
    let ativo = true;
    const cancelar = escutarSincronizacaoAbas(async (ev) => {
      if (!ativo || ev.modoDemo !== estadoRef.current.modoDemo) return;
      if (ev.revisaoLocal === -1) {
        const vazio = criarEstadoVazio(estadoRef.current.modoDemo);
        vazio.preferencias.tema = estadoRef.current.preferencias.tema;
        vazio.preferencias.modoPrivacidade = estadoRef.current.preferencias.modoPrivacidade;
        sessaoIdRef.current += 1;
        revisaoDiscoRef.current = 0;
        estadoRef.current = vazio;
        resetarEstadosTransitorios();
        setEstado(vazio);
        setCompetenciaSelecionada(extrairCompetencia(vazio.dataReferenciaHoje));
        return;
      }
      if (ev.forcarRecarga || ev.revisaoLocal > revisaoDiscoRef.current) {
        const modoAtual = estadoRef.current.modoDemo;
        const atualizado = await carregarEstado(modoAtual);
        if (!ativo || estadoRef.current.modoDemo !== modoAtual) return;
        if (atualizado) {
          revisaoDiscoRef.current = atualizado.revisaoLocal;
          estadoRef.current = atualizado;
          undoStackRef.current = [];
          setTemDesfazer(false);
          setEstado(atualizado);
          notificar({
            tipo: 'info',
            titulo: 'Dados sincronizados',
            descricao: 'Alterações feitas em outra aba foram carregadas automaticamente.',
          });
        }
      }
    });
    return () => {
      ativo = false;
      cancelar();
    };
  }, [estado.modoDemo, notificar, resetarEstadosTransitorios]);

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
    const corTema = temaEfetivo === 'escuro' ? '#0A1320' : '#0E2235';
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', corTema);
    });
  }, [temaEfetivo, plataforma.so, appInstaladoStandalone]);

  const atualizarEstado = useCallback(
    (
      mutador: (atual: EstadoApp) => EstadoApp,
      opcoes?: { toast?: Omit<ToastMensagem, 'id'>; permitirDesfazer?: boolean },
    ): Promise<boolean> => {
      const sessaoOrigem = sessaoIdRef.current;
      const modoOrigem = estadoRef.current.modoDemo;

      // Serialize writes through a single queue using estadoRef & session guard (prevents demo/real leaks)
      return enfileirarOperacao(async (): Promise<boolean> => {
        if (sessaoIdRef.current !== sessaoOrigem || estadoRef.current.modoDemo !== modoOrigem) {
          return false;
        }
        const anterior = estadoRef.current;
        const proximo = mutador(anterior);
        if (proximo === anterior) return true;

        const comRevisao: EstadoApp = {
          ...proximo,
          modoDemo: modoOrigem,
          revisaoLocal: Math.max(anterior.revisaoLocal + 1, proximo.revisaoLocal),
          atualizadoEm: new Date().toISOString(),
        };

        const res = await salvarEstado(comRevisao, {
          modoDemo: comRevisao.modoDemo,
          revisaoEsperadaNoDisco: revisaoDiscoRef.current,
        });

        if (sessaoIdRef.current !== sessaoOrigem || estadoRef.current.modoDemo !== modoOrigem) {
          return false;
        }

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
            if (recente && sessaoIdRef.current === sessaoOrigem) {
              revisaoDiscoRef.current = recente.revisaoLocal;
              estadoRef.current = recente;
              undoStackRef.current = [];
              setTemDesfazer(false);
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
      }).catch(() => false);
    },
    [enfileirarOperacao, notificar, plataforma],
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
      if (!gravadoComSucesso) {
        notificandoChavesRef.current.delete(urgente.chave);
        return;
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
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
    const sessaoOrigem = sessaoIdRef.current;
    await enfileirarOperacao(async () => {
      if (sessaoIdRef.current !== sessaoOrigem) return;
      const ultimo = undoStackRef.current[undoStackRef.current.length - 1];
      if (!ultimo) return;

      const restaurado: EstadoApp = {
        ...ultimo,
        revisaoLocal: Math.max(estadoRef.current.revisaoLocal, revisaoDiscoRef.current) + 1,
        atualizadoEm: new Date().toISOString(),
      };
      const res = await salvarEstado(restaurado, {
        modoDemo: restaurado.modoDemo,
        forcarSobrescrita: true,
      });
      if (res.ok && sessaoIdRef.current === sessaoOrigem) {
        undoStackRef.current.pop();
        setTemDesfazer(undoStackRef.current.length > 0);
        revisaoDiscoRef.current = restaurado.revisaoLocal;
        estadoRef.current = restaurado;
        setEstado(restaurado);
        notificar({
          tipo: 'info',
          titulo: 'Alteração desfeita',
          descricao: 'O estado anterior foi restaurado com segurança.',
        });
      } else if (!res.ok) {
        notificar({
          tipo: 'erro',
          titulo: 'Não foi possível desfazer',
          descricao: res.mensagem,
        });
      }
    });
  }, [enfileirarOperacao, notificar]);

  const setTema = useCallback(
    (tema: TemaPreferido) => {
      try {
        localStorage.setItem(PREF_TEMA_KEY, tema);
      } catch {
        // ignore
      }
      if (estadoRef.current.inicializado) {
        const anterior = estadoRef.current;
        const otimista: EstadoApp = {
          ...anterior,
          preferencias: { ...anterior.preferencias, tema },
        };
        setEstado(otimista);
        void atualizarEstado((e) => ({
          ...e,
          preferencias: { ...e.preferencias, tema },
        })).then((ok) => {
          if (!ok) setEstado(estadoRef.current);
        });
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
      // Sync ref preference field immediately so rapid clicks toggle reliably, while revisaoLocal waits for queue
      estadoRef.current = otimista;
      setEstado(otimista);
      void atualizarEstado((e) => ({
        ...e,
        preferencias: { ...e.preferencias, modoPrivacidade: novoValor },
      })).then((ok) => {
        if (!ok) setEstado(estadoRef.current);
      });
    } else {
      setEstado((e) => {
        const next = { ...e, preferencias: { ...e.preferencias, modoPrivacidade: novoValor } };
        estadoRef.current = next;
        return next;
      });
    }
  }, [atualizarEstado]);

  const alternarModoRecuperacao = useCallback(() => {
    let proximoAtivo = !estadoRef.current.planejamento.modoRecuperacaoAtivo;
    void atualizarEstado((e) => {
      proximoAtivo = !e.planejamento.modoRecuperacaoAtivo;
      return {
        ...e,
        planejamento: {
          ...e.planejamento,
          modoRecuperacaoAtivo: proximoAtivo,
        },
      };
    }).then((ok) => {
      if (ok) {
        notificar({
          tipo: 'info',
          titulo: proximoAtivo ? 'Modo Assistente ativado' : 'Painel Completo ativado',
          descricao: proximoAtivo
            ? 'Linguagem simples dizendo o que fazer, o que evitar e como ficam os próximos meses.'
            : 'Exibindo todos os gráficos e detalhamentos técnicos.',
        });
      }
    });
  }, [atualizarEstado, notificar]);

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
    await enfileirarOperacao(async () => {
      const { estado: estadoDemo } = aplicarImportacaoInicial(
        criarEstadoVazio(true),
        PLANO_DEMONSTRACAO_FICTICIO,
        { modoDemo: true },
      );
      estadoDemo.preferencias.tema = estadoRef.current.preferencias.tema;
      estadoDemo.preferencias.modoPrivacidade = estadoRef.current.preferencias.modoPrivacidade;

      const res = await salvarEstado(estadoDemo, { modoDemo: true, forcarSobrescrita: true });
      if (!res.ok) {
        notificar({
          tipo: 'erro',
          titulo: 'Erro ao abrir demonstração',
          descricao: res.mensagem,
        });
        return;
      }
      sessaoIdRef.current += 1;
      revisaoDiscoRef.current = estadoDemo.revisaoLocal;
      estadoRef.current = estadoDemo;
      resetarEstadosTransitorios();
      setEstado(estadoDemo);
      setCompetenciaSelecionada(estadoDemo.folha?.primeiroMesFinanciado ?? '2031-01');
      setRota('hoje');
      notificar({
        tipo: 'info',
        titulo: 'Modo Demonstração aberto',
        descricao: 'Área isolada com dados fictícios. Seus dados pessoais não são afetados.',
      });
    });
  }, [enfileirarOperacao, notificar, resetarEstadosTransitorios]);

  const sairModoDemo = useCallback(async () => {
    await enfileirarOperacao(async () => {
      const temaAtual = estadoRef.current.preferencias.tema;
      const privAtual = estadoRef.current.preferencias.modoPrivacidade;
      await apagarBase(true);
      const pessoal = await carregarEstado(false);
      sessaoIdRef.current += 1;
      resetarEstadosTransitorios();
      if (pessoal) {
        const hojeReal = hojeSaoPaulo();
        const dataBase = pessoal.importacao?.dataBase ?? pessoal.dataReferenciaHoje;
        const ajustado =
          compararDatas(hojeReal, dataBase) > 0 && pessoal.dataReferenciaHoje !== hojeReal
            ? { ...pessoal, dataReferenciaHoje: hojeReal }
            : pessoal;
        revisaoDiscoRef.current = ajustado.revisaoLocal;
        estadoRef.current = ajustado;
        setEstado(ajustado);
        setCompetenciaSelecionada(
          ajustado.folha?.primeiroMesFinanciado ?? extrairCompetencia(ajustado.dataReferenciaHoje),
        );
      } else {
        const vazio = criarEstadoVazio(false);
        vazio.preferencias.tema = temaAtual;
        vazio.preferencias.modoPrivacidade = privAtual;
        revisaoDiscoRef.current = 0;
        estadoRef.current = vazio;
        setEstado(vazio);
        setCompetenciaSelecionada(extrairCompetencia(vazio.dataReferenciaHoje));
      }
      setRota('hoje');
      notificar({
        tipo: 'sucesso',
        titulo: 'Saiu da demonstração',
        descricao: 'De volta à sua área pessoal isolada.',
      });
    });
  }, [enfileirarOperacao, notificar, resetarEstadosTransitorios]);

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
      await enfileirarOperacao(async () => {
        const pessoalDisco = await carregarEstado(false);
        const revBase = Math.max(
          pessoalDisco?.revisaoLocal ?? 0,
          estadoRef.current.modoDemo ? 0 : estadoRef.current.revisaoLocal,
        );
        const base = criarEstadoVazio(false);
        const hoje = base.dataReferenciaHoje;
        const compAtual = extrairCompetencia(hoje);
        const agora = new Date().toISOString();
        const temDadosCartao =
          Boolean(dados.nomeCartaoPrincipal?.trim()) ||
          dados.faturaAtualCartaoCentavos != null ||
          dados.diaVencimentoCartao != null;

        const novoEstado: EstadoApp = {
          ...base,
          inicializado: true,
          entrevistaConcluida: true,
          revisaoLocal: revBase + 1,
          atualizadoEm: agora,
          preferencias: { ...estadoRef.current.preferencias },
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
              saldoInicialSemLimiteCentavos: Math.max(0, dados.reservaSeparadaCentavos),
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
          cartoes: temDadosCartao
            ? [
                {
                  id: 'c1',
                  nome: dados.nomeCartaoPrincipal?.trim() || 'Cartão Principal',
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
                            totalReferenciaCentavos: Math.max(0, dados.faturaAtualCartaoCentavos),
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

        const res = await salvarEstado(novoEstado, { modoDemo: false, forcarSobrescrita: true });
        if (!res.ok) {
          notificar({
            tipo: 'erro',
            titulo: 'Erro ao salvar plano inicial',
            descricao: res.mensagem,
          });
          return;
        }
        sessaoIdRef.current += 1;
        revisaoDiscoRef.current = novoEstado.revisaoLocal;
        estadoRef.current = novoEstado;
        resetarEstadosTransitorios();
        setEstado(novoEstado);
        setCompetenciaSelecionada(compAtual);
        setRota('hoje');
        notificar({
          tipo: 'sucesso',
          titulo: 'Plano inicial criado',
          descricao: 'Você já pode acompanhar o mês e completar datas quando desejar.',
        });
      });
    },
    [enfileirarOperacao, notificar, resetarEstadosTransitorios],
  );

  const concluirEntrevistaCompleta = useCallback(
    async (novoEstado: EstadoApp): Promise<boolean> => {
      return enfileirarOperacao(async () => {
        const pessoalDisco = await carregarEstado(false);
        const revBase = Math.max(
          pessoalDisco?.revisaoLocal ?? 0,
          estadoRef.current.modoDemo ? 0 : estadoRef.current.revisaoLocal,
        );
        const normalizado: EstadoApp = {
          ...novoEstado,
          inicializado: true,
          entrevistaConcluida: true,
          modoDemo: false,
          revisaoLocal: revBase + 1,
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

        sessaoIdRef.current += 1;
        revisaoDiscoRef.current = normalizado.revisaoLocal;
        estadoRef.current = normalizado;
        resetarEstadosTransitorios();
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
      });
    },
    [enfileirarOperacao, notificar, resetarEstadosTransitorios],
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

      return enfileirarOperacao(async () => {
        const estavaEmDemo = estadoRef.current.modoDemo;
        const temaAtual = estadoRef.current.preferencias.tema;
        const privAtual = estadoRef.current.preferencias.modoPrivacidade;

        // If currently in demo mode and importing a personal plan, switch cleanly to personal DB
        const pessoalDisco = await carregarEstado(false);
        const baseAlvo = estavaEmDemo
          ? pessoalDisco ?? criarEstadoVazio(false)
          : estadoRef.current;

        const { estado: gerado, analise } = aplicarImportacaoInicial(
          baseAlvo,
          validacao.dados,
          { ...opcoes, modoDemo: false },
        );

        const revBase = Math.max(pessoalDisco?.revisaoLocal ?? 0, baseAlvo.revisaoLocal, gerado.revisaoLocal);
        const novoEstado: EstadoApp = {
          ...gerado,
          revisaoLocal:
            analise.tipo === 'identica_idempotente' ? baseAlvo.revisaoLocal : revBase + 1,
          preferencias: {
            ...gerado.preferencias,
            tema: temaAtual,
            modoPrivacidade: privAtual,
          },
        };

        if (analise.tipo !== 'identica_idempotente' || estavaEmDemo) {
          const res = await salvarEstado(novoEstado, {
            modoDemo: false,
            forcarSobrescrita: true,
          });
          if (!res.ok) {
            return { ok: false, mensagem: res.mensagem };
          }
        }

        sessaoIdRef.current += 1;
        revisaoDiscoRef.current = novoEstado.revisaoLocal;
        estadoRef.current = novoEstado;
        resetarEstadosTransitorios();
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
      });
    },
    [enfileirarOperacao, notificar, resetarEstadosTransitorios],
  );

  const restaurarBackup = useCallback(
    async (estadoRestaurado: EstadoApp): Promise<boolean> => {
      return enfileirarOperacao(async () => {
        const pessoalDisco = await carregarEstado(false);
        const migrado = migrarEstadoSeNecessario(estadoRestaurado, false);
        const hojeReal = hojeSaoPaulo();
        const dataBase = migrado.importacao?.dataBase ?? migrado.dataReferenciaHoje;
        const dataRefAtualizada =
          compararDatas(hojeReal, dataBase) > 0 ? hojeReal : migrado.dataReferenciaHoje;
        const revMonotonica =
          Math.max(
            pessoalDisco?.revisaoLocal ?? 0,
            estadoRef.current.modoDemo ? 0 : estadoRef.current.revisaoLocal,
            migrado.revisaoLocal,
          ) + 1;
        const normalizado: EstadoApp = {
          ...migrado,
          modoDemo: false,
          inicializado: true,
          dataReferenciaHoje: dataRefAtualizada,
          entrevistaConcluida: estadoRestaurado.entrevistaConcluida ?? true,
          revisaoLocal: revMonotonica,
          atualizadoEm: new Date().toISOString(),
        };
        const res = await salvarEstado(normalizado, { modoDemo: false, forcarSobrescrita: true });
        if (!res.ok) {
          notificar({ tipo: 'erro', titulo: 'Erro ao restaurar backup', descricao: res.mensagem });
          return false;
        }
        sessaoIdRef.current += 1;
        revisaoDiscoRef.current = normalizado.revisaoLocal;
        estadoRef.current = normalizado;
        resetarEstadosTransitorios();
        setEstado(normalizado);
        setCompetenciaSelecionada(
          normalizado.folha?.primeiroMesFinanciado ??
            extrairCompetencia(normalizado.dataReferenciaHoje),
        );
        setRota('hoje');
        notificar({
          tipo: 'sucesso',
          titulo: 'Backup restaurado',
          descricao: 'Histórico, faturas, pendências e vínculos recuperados integralmente.',
        });
        return true;
      });
    },
    [enfileirarOperacao, notificar, resetarEstadosTransitorios],
  );

  const registrarBackupRealizado = useCallback(async () => {
    await atualizarEstado((e) => ({
      ...e,
      ultimoBackupEm: new Date().toISOString(),
    }));
  }, [atualizarEstado]);

  const baixarBackupDeEstado = useCallback((alvo: EstadoApp, sufixoDemo: boolean) => {
    const backup = criarBackupCompleto(alvo);
    const json = JSON.stringify(backup, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dataTag = hojeSaoPaulo();
    a.href = url;
    a.download = `prumo-backup-${sufixoDemo ? 'demo-' : ''}${dataTag}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const exportarBackupJSON = useCallback(() => {
    const atual = estadoRef.current;
    baixarBackupDeEstado(atual, atual.modoDemo);

    if (!atual.modoDemo) {
      void registrarBackupRealizado();
    }
    notificar({
      tipo: 'sucesso',
      titulo: atual.modoDemo ? 'Backup da demonstração exportado' : 'Backup exportado',
      descricao:
        'Arquivo JSON salvo no seu aparelho. Como contém dados legíveis, guarde-o em local pessoal protegido.',
    });
  }, [baixarBackupDeEstado, registrarBackupRealizado, notificar]);

  const exportarBackupPessoalAtual = useCallback(async (): Promise<boolean> => {
    const atual = estadoRef.current;
    const alvo = atual.modoDemo ? await carregarEstado(false) : atual;
    if (!alvo || !alvo.inicializado) {
      notificar({
        tipo: 'info',
        titulo: 'Sem base pessoal para exportar',
        descricao: 'Não há dados pessoais salvos neste aparelho ainda.',
      });
      return false;
    }
    baixarBackupDeEstado(alvo, false);
    if (!atual.modoDemo) {
      void registrarBackupRealizado();
    }
    notificar({
      tipo: 'sucesso',
      titulo: 'Backup pessoal exportado',
      descricao: 'Seus dados pessoais reais foram salvos em JSON antes da substituição.',
    });
    return true;
  }, [baixarBackupDeEstado, registrarBackupRealizado, notificar]);

  const salvarNoArquivoLocal = useCallback(
    async (escolherNovo = false): Promise<boolean> => {
      const atual = estadoRef.current;
      // NEVER overwrite a linked personal backup file while in Demo Mode!
      if (atual.modoDemo) {
        notificar({
          tipo: 'atencao',
          titulo: 'Modo Demonstração ativo',
          descricao:
            'Para proteger seus arquivos pessoais, o salvamento direto em arquivo vinculado fica bloqueado na demonstração. Use "Exportar JSON" se quiser baixar o exemplo.',
        });
        return false;
      }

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

        await registrarBackupRealizado();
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
    if (estadoRef.current.modoDemo) {
      // In Demo Mode, only clear Demo and return cleanly to personal area (never leave personal DB orphaned!)
      await sairModoDemo();
      return;
    }
    await enfileirarOperacao(async () => {
      const atual = estadoRef.current;
      await apagarBase(false);
      const vazio = criarEstadoVazio(false);
      vazio.preferencias.tema = atual.preferencias.tema;
      vazio.preferencias.modoPrivacidade = atual.preferencias.modoPrivacidade;
      sessaoIdRef.current += 1;
      revisaoDiscoRef.current = 0;
      estadoRef.current = vazio;
      resetarEstadosTransitorios();
      setEstado(vazio);
      setCompetenciaSelecionada(extrairCompetencia(vazio.dataReferenciaHoje));
      setRota('hoje');
      notificar({
        tipo: 'info',
        titulo: 'Base apagada neste aparelho',
        descricao: 'Todos os dados locais foram removidos com segurança.',
      });
    });
  }, [enfileirarOperacao, notificar, resetarEstadosTransitorios, sairModoDemo]);

  const abrirRegistroRapido = useCallback((tipoInicial: 'saida' | 'entrada' = 'saida') => {
    setTipoRegistroInicial(tipoInicial);
    setModalRegistroAberto(true);
  }, []);

  const fecharRegistroRapido = useCallback(() => {
    setModalRegistroAberto(false);
  }, []);

  const dispararInstalacaoPWA = useCallback(async () => {
    if (!installEvent) return 'indisponivel' as const;
    try {
      await installEvent.prompt();
      const { outcome } = await installEvent.userChoice;
      if (outcome === 'accepted') {
        setInstallEvent(null);
      }
      return outcome;
    } catch {
      return 'indisponivel' as const;
    }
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

  const value = useMemo<AppContextValue>(
    () => ({
      carregando,
      estado,
      rota,
      setRota,
      subAbaAlvo,
      navegarPara,
      consumirSubAbaAlvo,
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
      exportarBackupPessoalAtual,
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
    }),
    [
      carregando,
      estado,
      rota,
      subAbaAlvo,
      navegarPara,
      consumirSubAbaAlvo,
      competenciaSelecionada,
      buscaGlobal,
      online,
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
      exportarBackupPessoalAtual,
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
      modalImportacaoAberto,
      toasts,
      notificar,
      dispensarToast,
      erroEspacoDisco,
      plataforma,
      installEvent,
      appInstaladoStandalone,
      dispararInstalacaoPWA,
      atualizacaoDisponivel,
      aplicarAtualizacaoPWA,
      dispensarAtualizacaoPWA,
      infoArmazenamento,
      atualizarInfoArmazenamento,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
