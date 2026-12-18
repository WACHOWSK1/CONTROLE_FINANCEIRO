import type {
  DividaInventario,
  EstabilidadeRenda,
  EstadoApp,
  FocoFinanceiroPrincipal,
  HabitoDesafioFinanceiro,
  ModalidadeDivida,
  PerfilFinanceiroUsuario,
} from '../domain/types';
import { VERSAO_ESQUEMA_ATUAL, criarEstadoVazio } from '../domain/demoData';
import { criarPerfilFinanceiroPadrao } from '../domain/actions';
import { hojeSaoPaulo, validarDataCivil } from '../domain/date';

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

const FOCOS_VALIDOS = new Set<FocoFinanceiroPrincipal>([
  'fechar_mes',
  'quitar_dividas',
  'organizar_datas',
  'renda_irregular',
  'construir_reserva',
  'investir_patrimonio',
]);
const ESTABILIDADES_VALIDAS = new Set<EstabilidadeRenda>([
  'estavel',
  'mista',
  'variavel',
  'negocio_proprio',
]);
const HABITOS_VALIDOS = new Set<HabitoDesafioFinanceiro>([
  'esquecimento',
  'impulso',
  'desmotivacao',
  'estouro_categoria',
  'sem_destino',
  'controle_ok',
]);
const MODALIDADES_VALIDAS = new Set<ModalidadeDivida>([
  'cartao_rotativo',
  'cheque_especial',
  'emprestimo_pessoal',
  'consignado',
  'financiamento_bem',
  'divida_ativa',
  'outro',
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function inteiroNaoNegativo(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : fallback;
}

function inteiroPositivoOuNull(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const r = Math.round(v);
  return r > 0 ? r : null;
}

function sanitizarPerfilFinanceiro(raw: unknown): PerfilFinanceiroUsuario | null {
  if (!isPlainObject(raw)) return null;
  const def = criarPerfilFinanceiroPadrao();
  const estabilidade = ESTABILIDADES_VALIDAS.has(raw.estabilidadeRenda as EstabilidadeRenda)
    ? (raw.estabilidadeRenda as EstabilidadeRenda)
    : def.estabilidadeRenda;
  const possuiSegunda = Boolean(raw.possuiSegundaRendaCasa);
  const possuiInv = Boolean(raw.possuiInvestimentos);

  const focoPrincipalRawValido = FOCOS_VALIDOS.has(raw.focoPrincipal as FocoFinanceiroPrincipal)
    ? (raw.focoPrincipal as FocoFinanceiroPrincipal)
    : null;
  const focosArrayValidos = Array.isArray(raw.focosSelecionados)
    ? Array.from(
        new Set(
          raw.focosSelecionados.filter((f): f is FocoFinanceiroPrincipal =>
            FOCOS_VALIDOS.has(f as FocoFinanceiroPrincipal),
          ),
        ),
      )
    : [];
  const focosSelecionados: FocoFinanceiroPrincipal[] = focoPrincipalRawValido
    ? Array.from(new Set([focoPrincipalRawValido, ...focosArrayValidos]))
    : focosArrayValidos.length > 0
      ? focosArrayValidos
      : [def.focoPrincipal];
  const focoPrincipal = focosSelecionados[0];

  const habitoRawValido = HABITOS_VALIDOS.has(raw.habitoDesafio as HabitoDesafioFinanceiro)
    ? (raw.habitoDesafio as HabitoDesafioFinanceiro)
    : null;
  const habitosArrayValidos = Array.isArray(raw.habitosSelecionados)
    ? Array.from(
        new Set(
          raw.habitosSelecionados.filter((h): h is HabitoDesafioFinanceiro =>
            HABITOS_VALIDOS.has(h as HabitoDesafioFinanceiro),
          ),
        ),
      )
    : [];
  const habitosSelecionados: HabitoDesafioFinanceiro[] = habitoRawValido
    ? Array.from(new Set([habitoRawValido, ...habitosArrayValidos]))
    : habitosArrayValidos.length > 0
      ? habitosArrayValidos
      : [def.habitoDesafio];
  const habitoDesafio = habitosSelecionados[0];

  return {
    focoPrincipal,
    focosSelecionados,
    estabilidadeRenda: estabilidade,
    rendaMesFracoCentavos:
      estabilidade === 'estavel' ? null : inteiroPositivoOuNull(raw.rendaMesFracoCentavos),
    possuiDependentes: Boolean(raw.possuiDependentes),
    possuiSegundaRendaCasa: possuiSegunda,
    valorSegundaRendaCentavos: possuiSegunda
      ? inteiroPositivoOuNull(raw.valorSegundaRendaCentavos)
      : null,
    habitoDesafio,
    habitosSelecionados,
    temGarantiaEmRisco: Boolean(raw.temGarantiaEmRisco),
    usaChequeEspecialOuRotativo: Boolean(raw.usaChequeEspecialOuRotativo),
    parcelasNaoCabemNaRenda: Boolean(raw.parcelasNaoCabemNaRenda),
    pisoCaixaDesejadoCentavos: inteiroNaoNegativo(
      raw.pisoCaixaDesejadoCentavos,
      def.pisoCaixaDesejadoCentavos,
    ),
    valorGatilhoImpulsoCentavos:
      raw.valorGatilhoImpulsoCentavos === null
        ? null
        : inteiroPositivoOuNull(raw.valorGatilhoImpulsoCentavos) ??
          def.valorGatilhoImpulsoCentavos,
    possuiInvestimentos: possuiInv,
    patrimonioInvestidoCentavos: possuiInv
      ? inteiroPositivoOuNull(raw.patrimonioInvestidoCentavos)
      : null,
    toleranciaQuedaPct:
      typeof raw.toleranciaQuedaPct === 'number' && Number.isFinite(raw.toleranciaQuedaPct)
        ? Math.max(0, Math.min(100, Math.round(raw.toleranciaQuedaPct)))
        : null,
    preenchidoEm: typeof raw.preenchidoEm === 'string' && raw.preenchidoEm.trim() ? raw.preenchidoEm : null,
  };
}

function sanitizarDividasInventario(raw: unknown): DividaInventario[] {
  if (!Array.isArray(raw)) return [];
  const vistas = new Set<string>();
  const out: DividaInventario[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const credor = typeof item.credor === 'string' ? item.credor.trim() : '';
    const saldo = inteiroPositivoOuNull(item.saldoQuitacaoCentavos);
    if (!id || !credor || saldo === null || vistas.has(id)) continue;
    vistas.add(id);
    const dia =
      typeof item.diaVencimento === 'number' &&
      Number.isInteger(item.diaVencimento) &&
      item.diaVencimento >= 1 &&
      item.diaVencimento <= 31
        ? item.diaVencimento
        : null;
    out.push({
      id,
      credor,
      modalidade: MODALIDADES_VALIDAS.has(item.modalidade as ModalidadeDivida)
        ? (item.modalidade as ModalidadeDivida)
        : 'outro',
      saldoQuitacaoCentavos: saldo,
      taxaMensalBp: Math.min(10000, inteiroNaoNegativo(item.taxaMensalBp, 0)),
      cetAnualBp:
        typeof item.cetAnualBp === 'number' && Number.isFinite(item.cetAnualBp)
          ? Math.max(0, Math.min(1000000, Math.round(item.cetAnualBp)))
          : null,
      pagamentoMinimoCentavos: inteiroNaoNegativo(item.pagamentoMinimoCentavos, 0),
      mesesRestantes: inteiroPositivoOuNull(item.mesesRestantes),
      diaVencimento: dia,
      possuiGarantiaEssencial: Boolean(item.possuiGarantiaEssencial),
      emAtraso: Boolean(item.emAtraso),
      proximaAcao: typeof item.proximaAcao === 'string' ? item.proximaAcao : null,
      ativa: item.ativa !== false,
    });
  }
  return out;
}

function sanitizarPlano90Dias(raw: unknown): Record<string, boolean> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.trim() && typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

export function migrarEstadoSeNecessario(estado: EstadoApp, modoDemo: boolean): EstadoApp {
  const base = criarEstadoVazio(modoDemo);
  const st = isPlainObject(estado) ? (estado as Partial<EstadoApp>) : {};
  const planRaw: Partial<EstadoApp['planejamento']> = isPlainObject(st.planejamento)
    ? (st.planejamento as Partial<EstadoApp['planejamento']>)
    : {};
  const alertParamsRaw: Partial<EstadoApp['planejamento']['parametrosAlertas']> = isPlainObject(
    planRaw.parametrosAlertas,
  )
    ? (planRaw.parametrosAlertas as Partial<EstadoApp['planejamento']['parametrosAlertas']>)
    : {};
  const prefRaw: Partial<EstadoApp['preferencias']> = isPlainObject(st.preferencias)
    ? (st.preferencias as Partial<EstadoApp['preferencias']>)
    : {};

  return {
    ...base,
    ...st,
    // Existing saved states from before the interview feature stay directly on dashboard
    entrevistaConcluida: st.entrevistaConcluida ?? true,
    modoDemo,
    versaoEsquema: VERSAO_ESQUEMA_ATUAL,
    dataReferenciaHoje: validarDataCivil(st.dataReferenciaHoje)
      ? st.dataReferenciaHoje
      : hojeSaoPaulo(),
    revisaoLocal: Math.max(1, inteiroNaoNegativo(st.revisaoLocal, 1)),
    contas: Array.isArray(st.contas) ? st.contas : base.contas,
    categorias: Array.isArray(st.categorias) ? st.categorias : base.categorias,
    movimentos: Array.isArray(st.movimentos) ? st.movimentos : base.movimentos,
    cartoes: Array.isArray(st.cartoes)
      ? st.cartoes.map((c) => ({
          ...c,
          faturas: Array.isArray(c.faturas) ? c.faturas : [],
          compras: Array.isArray(c.compras) ? c.compras : [],
          pagamentos: Array.isArray(c.pagamentos) ? c.pagamentos : [],
          recorrenciasMensais: Array.isArray(c.recorrenciasMensais) ? c.recorrenciasMensais : [],
          parcelamentosObservados: Array.isArray(c.parcelamentosObservados)
            ? c.parcelamentosObservados.map((p) => ({
                ...p,
                conferencias: Array.isArray(p.conferencias) ? p.conferencias : [],
              }))
            : [],
          coberturaPorFatura: Array.isArray(c.coberturaPorFatura) ? c.coberturaPorFatura : [],
        }))
      : base.cartoes,
    provisoes: Array.isArray(st.provisoes) ? st.provisoes : base.provisoes,
    aportesReserva: Array.isArray(st.aportesReserva) ? st.aportesReserva : base.aportesReserva,
    rendasExtras: Array.isArray(st.rendasExtras) ? st.rendasExtras : base.rendasExtras,
    revisoesSemanais: Array.isArray(st.revisoesSemanais) ? st.revisoesSemanais : base.revisoesSemanais,
    planejamento: {
      ...base.planejamento,
      ...planRaw,
      parametrosAlertas: {
        ...base.planejamento.parametrosAlertas!,
        ...alertParamsRaw,
      },
    },
    preferencias: {
      ...base.preferencias,
      ...prefRaw,
    },
    posicoesReserva: Array.isArray(st.posicoesReserva) ? st.posicoesReserva : [],
    metasFinanceiras: Array.isArray(st.metasFinanceiras) ? st.metasFinanceiras : [],
    alertasEstado: isPlainObject(st.alertasEstado) ? (st.alertasEstado as EstadoApp['alertasEstado']) : {},
    perfilFinanceiro: sanitizarPerfilFinanceiro(st.perfilFinanceiro),
    dividasInventario: sanitizarDividasInventario(st.dividasInventario),
    plano90Dias: sanitizarPlano90Dias(st.plano90Dias),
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

          tx.oncomplete = () => {
            if (!modoDemo) {
              const espelhoOk = salvarEspelhoLocalStorage(paraSalvar);
              if (!espelhoOk) {
                // Prevent a stale localStorage mirror with higher/outdated revision from superseding IDB on reload
                limparEspelhoLocalStorage();
              }
              if (!persistenciaSolicitada) {
                persistenciaSolicitada = true;
                void solicitarPersistenciaArmazenamento();
              }
            }
            notificarOutrasAbas(modoDemo, paraSalvar.revisaoLocal, Boolean(opcoes.forcarSobrescrita));
            resolve({ ok: true, revisaoLocal: paraSalvar.revisaoLocal });
          };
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
    const paraSalvarFallback: EstadoApp = {
      ...estado,
      modoDemo,
      versaoEsquema: VERSAO_ESQUEMA_ATUAL,
    };
    if (!isQuota && !modoDemo && salvarEspelhoLocalStorage(paraSalvarFallback)) {
      notificarOutrasAbas(modoDemo, paraSalvarFallback.revisaoLocal, Boolean(opcoes.forcarSobrescrita));
      return { ok: true, revisaoLocal: paraSalvarFallback.revisaoLocal };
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

function notificarOutrasAbas(modoDemo: boolean, revisaoLocal: number, forcarRecarga = false): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.postMessage({ tipo: 'estado_atualizado', modoDemo, revisaoLocal, forcarRecarga });
    ch.close();
  } catch {
    // Ignore in environments where BroadcastChannel is unavailable
  }
}

export function escutarSincronizacaoAbas(
  callback: (evento: { modoDemo: boolean; revisaoLocal: number; forcarRecarga?: boolean }) => void,
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  try {
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    ch.onmessage = (ev: MessageEvent) => {
      if (ev.data && ev.data.tipo === 'estado_atualizado') {
        callback({
          modoDemo: Boolean(ev.data.modoDemo),
          revisaoLocal: Number(ev.data.revisaoLocal),
          forcarRecarga: Boolean(ev.data.forcarRecarga),
        });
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
