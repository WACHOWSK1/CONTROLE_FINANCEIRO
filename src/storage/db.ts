import type { EstadoApp } from '../domain/types';
import { VERSAO_ESQUEMA_ATUAL, criarEstadoVazio } from '../domain/demoData';

const DB_PESSOAL = 'prumo_financas_pessoais_v1';
const DB_DEMO = 'prumo_financas_demo_v1';
const STORE_ESTADO = 'estado_app';
const KEY_PRINCIPAL = 'principal';
const SYNC_CHANNEL_NAME = 'prumo_financas_sync_v1';
const LS_MIRROR_PESSOAL = 'prumo_financas_espelho_pessoal_v1';
let persistenciaSolicitada = false;

function salvarEspelhoLocalStorage(estado: EstadoApp): boolean {
  if (estado.modoDemo || typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(LS_MIRROR_PESSOAL, JSON.stringify(estado));
    return true;
  } catch {
    return false;
  }
}

function carregarEspelhoLocalStorage(): EstadoApp | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LS_MIRROR_PESSOAL);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EstadoApp;
    if (parsed && typeof parsed === 'object' && parsed.moeda === 'BRL') {
      return migrarEstadoSeNecessario(parsed, false);
    }
  } catch {
    // ignore corrupt mirror
  }
  return null;
}

function limparEspelhoLocalStorage(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(LS_MIRROR_PESSOAL);
  } catch {
    // ignore
  }
}

export type ResultadoGravacao =
  | { ok: true; revisaoLocal: number }
  | {
      ok: false;
      motivo: 'sem_espaco' | 'conflito_concorrencia' | 'erro_armazenamento';
      mensagem: string;
      revisaoAtualNoDisco?: number;
    };

export interface InfoArmazenamento {
  persistente: boolean | null;
  usoBytes: number | null;
  cotaBytes: number | null;
}

let gravacoesEmAndamento = 0;

export function temGravacoesPendentes(): boolean {
  return gravacoesEmAndamento > 0;
}

function nomeBanco(modoDemo: boolean): string {
  return modoDemo ? DB_DEMO : DB_PESSOAL;
}

function abrirBanco(modoDemo: boolean): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(nomeBanco(modoDemo), VERSAO_ESQUEMA_ATUAL);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ESTADO)) {
        db.createObjectStore(STORE_ESTADO);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Não foi possível abrir o IndexedDB.'));
  });
}

export function migrarEstadoSeNecessario(estado: EstadoApp, modoDemo: boolean): EstadoApp {
  const base = criarEstadoVazio(modoDemo);
  return {
    ...base,
    ...estado,
    // Existing saved states from before the interview feature stay directly on dashboard
    entrevistaConcluida: estado.entrevistaConcluida ?? true,
    modoDemo,
    versaoEsquema: VERSAO_ESQUEMA_ATUAL,
    planejamento: {
      ...base.planejamento,
      ...(estado.planejamento ?? {}),
      parametrosAlertas: {
        ...base.planejamento.parametrosAlertas!,
        ...(estado.planejamento?.parametrosAlertas ?? {}),
      },
    },
    preferencias: {
      ...base.preferencias,
      ...(estado.preferencias ?? {}),
    },
    posicoesReserva: estado.posicoesReserva ?? [],
    metasFinanceiras: estado.metasFinanceiras ?? [],
    alertasEstado: estado.alertasEstado ?? {},
  };
}

export async function carregarEstado(modoDemo = false): Promise<EstadoApp | null> {
  try {
    const db = await abrirBanco(modoDemo);
    try {
      const idbVal = await new Promise<EstadoApp | null>((resolve, reject) => {
        const tx = db.transaction(STORE_ESTADO, 'readonly');
        const store = tx.objectStore(STORE_ESTADO);
        const req = store.get(KEY_PRINCIPAL);
        req.onsuccess = () => {
          const val = req.result as EstadoApp | undefined;
          resolve(val ? migrarEstadoSeNecessario(val, modoDemo) : null);
        };
        req.onerror = () => reject(req.error);
      });
      const espelho = !modoDemo ? carregarEspelhoLocalStorage() : null;
      if (idbVal && espelho) {
        return espelho.revisaoLocal > idbVal.revisaoLocal ? espelho : idbVal;
      }
      if (idbVal) return idbVal;
      if (espelho) return espelho;
      return null;
    } finally {
      db.close();
    }
  } catch {
    if (!modoDemo) {
      return carregarEspelhoLocalStorage();
    }
    return null;
  }
}

/**
 * Atomically persists EstadoApp to IndexedDB with optimistic concurrency check
 * against concurrent multi-tab overwrites and explicit QuotaExceededError handling.
 */
export async function salvarEstado(
  estado: EstadoApp,
  opcoes: {
    modoDemo?: boolean;
    revisaoEsperadaNoDisco?: number | null;
    forcarSobrescrita?: boolean;
  } = {},
): Promise<ResultadoGravacao> {
  const modoDemo = opcoes.modoDemo ?? estado.modoDemo;
  gravacoesEmAndamento += 1;

  try {
    const db = await abrirBanco(modoDemo);
    try {
      const resultado = await new Promise<ResultadoGravacao>((resolve) => {
        const tx = db.transaction(STORE_ESTADO, 'readwrite');
        const store = tx.objectStore(STORE_ESTADO);

        const getReq = store.get(KEY_PRINCIPAL);
        getReq.onsuccess = () => {
          const atual = getReq.result as EstadoApp | undefined;
          const revDisco = atual?.revisaoLocal ?? 0;

          if (
            !opcoes.forcarSobrescrita &&
            opcoes.revisaoEsperadaNoDisco !== undefined &&
            opcoes.revisaoEsperadaNoDisco !== null &&
            revDisco > opcoes.revisaoEsperadaNoDisco
          ) {
            tx.abort();
            resolve({
              ok: false,
              motivo: 'conflito_concorrencia',
              mensagem:
                'Os dados foram alterados em outra aba aberta. Recarregando a versão mais recente para evitar perda de informações.',
              revisaoAtualNoDisco: revDisco,
            });
            return;
          }

          const paraSalvar: EstadoApp = {
            ...estado,
            modoDemo,
            versaoEsquema: VERSAO_ESQUEMA_ATUAL,
          };

          const putReq = store.put(paraSalvar, KEY_PRINCIPAL);
          putReq.onerror = () => {
            const err = putReq.error;
            if (err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
              resolve({
                ok: false,
                motivo: 'sem_espaco',
                mensagem:
                  'O navegador ficou sem espaço disponível para salvar. Exporte um backup em JSON agora para preservar seus dados.',
              });
            } else {
              resolve({
                ok: false,
                motivo: 'erro_armazenamento',
                mensagem: 'Falha ao gravar no armazenamento local. A base anterior foi preservada.',
              });
            }
          };
        };

        tx.oncomplete = () => {
          if (!modoDemo) {
            salvarEspelhoLocalStorage(estado);
            if (!persistenciaSolicitada) {
              persistenciaSolicitada = true;
              void solicitarPersistenciaArmazenamento();
            }
          }
          notificarOutrasAbas(modoDemo, estado.revisaoLocal);
          resolve({ ok: true, revisaoLocal: estado.revisaoLocal });
        };

        tx.onerror = () => {
          const err = tx.error;
          if (err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
            resolve({
              ok: false,
              motivo: 'sem_espaco',
              mensagem:
                'O navegador ficou sem espaço disponível para salvar. Exporte um backup em JSON agora para preservar seus dados.',
            });
          } else {
            resolve({
              ok: false,
              motivo: 'erro_armazenamento',
              mensagem: 'Erro durante a transação local. Os dados anteriores permanecem intactos.',
            });
          }
        };
      });

      return resultado;
    } finally {
      db.close();
    }
  } catch (err) {
    const isQuota =
      err instanceof Error &&
      (err.name === 'QuotaExceededError' || err.message.includes('QuotaExceeded'));
    if (!isQuota && !modoDemo && salvarEspelhoLocalStorage(estado)) {
      notificarOutrasAbas(modoDemo, estado.revisaoLocal);
      return { ok: true, revisaoLocal: estado.revisaoLocal };
    }
    return {
      ok: false,
      motivo: isQuota ? 'sem_espaco' : 'erro_armazenamento',
      mensagem: isQuota
        ? 'Sem espaço de armazenamento no navegador. Exporte seu backup em JSON imediatamente.'
        : 'Não foi possível acessar o armazenamento local do navegador.',
    };
  } finally {
    gravacoesEmAndamento = Math.max(0, gravacoesEmAndamento - 1);
  }
}

export async function apagarBase(modoDemo = false): Promise<void> {
  if (!modoDemo) {
    limparEspelhoLocalStorage();
  }
  try {
    const db = await abrirBanco(modoDemo);
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ESTADO, 'readwrite');
        tx.objectStore(STORE_ESTADO).clear();
        tx.oncomplete = () => {
          notificarOutrasAbas(modoDemo, -1);
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    notificarOutrasAbas(modoDemo, -1);
  }
}

function notificarOutrasAbas(modoDemo: boolean, revisaoLocal: number): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.postMessage({ tipo: 'estado_atualizado', modoDemo, revisaoLocal });
    ch.close();
  } catch {
    // Ignore in environments where BroadcastChannel is unavailable
  }
}

export function escutarSincronizacaoAbas(
  callback: (evento: { modoDemo: boolean; revisaoLocal: number }) => void,
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.onmessage = (ev: MessageEvent) => {
      if (ev.data && ev.data.tipo === 'estado_atualizado') {
        callback({ modoDemo: Boolean(ev.data.modoDemo), revisaoLocal: Number(ev.data.revisaoLocal) });
      }
    };
    return () => ch.close();
  } catch {
    return () => {};
  }
}

export async function obterInfoArmazenamento(): Promise<InfoArmazenamento> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { persistente: null, usoBytes: null, cotaBytes: null };
  }
  try {
    const persisted =
      typeof navigator.storage.persisted === 'function'
        ? await navigator.storage.persisted()
        : null;
    const estimate =
      typeof navigator.storage.estimate === 'function'
        ? await navigator.storage.estimate()
        : null;
    return {
      persistente: persisted,
      usoBytes: estimate?.usage ?? null,
      cotaBytes: estimate?.quota ?? null,
    };
  } catch {
    return { persistente: null, usoBytes: null, cotaBytes: null };
  }
}

export async function solicitarPersistenciaArmazenamento(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
