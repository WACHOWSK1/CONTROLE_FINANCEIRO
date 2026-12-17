import React, { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileJson, Upload } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import {
  analisarImportacaoInicial,
  validarArquivoInicial,
  validarBackupCompleto,
  type AnaliseImportacaoInicial,
} from '../../domain/importer';
import type { ArquivoInicialPlano, BackupCompleto } from '../../domain/types';
import { AlertBanner, Badge, Modal } from '../ui/Primitives';
import { formatBRL } from '../../domain/money';
import { formatarDataBR, isoParaDataCivilSaoPaulo } from '../../domain/date';
import { criarEstadoVazio } from '../../domain/demoData';
import { carregarEstado } from '../../storage/db';

type PreviaArquivo =
  | {
      kind: 'inicial';
      dados: ArquivoInicialPlano;
      analise: AnaliseImportacaoInicial;
    }
  | {
      kind: 'backup';
      dados: BackupCompleto;
      substituiraBasePessoal: boolean;
    };

export const ImportPlanModal: React.FC = () => {
  const {
    estado,
    modalImportacaoAberto,
    setModalImportacaoAberto,
    importarPlanoInicial,
    restaurarBackup,
    exportarBackupPessoalAtual,
    privacidade,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  const [previa, setPrevia] = useState<PreviaArquivo | null>(null);
  const [resolucaoConflitos, setResolucaoConflitos] = useState<
    Record<string, 'manter_local' | 'usar_arquivo'>
  >({});
  const [confirmadoSubstituir, setConfirmadoSubstituir] = useState(false);
  const [importando, setImportando] = useState(false);

  const reset = () => {
    setNomeArquivo(null);
    setErros([]);
    setPrevia(null);
    setResolucaoConflitos({});
    setConfirmadoSubstituir(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    reset();
    setNomeArquivo(file.name);

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);

      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'formato' in parsed &&
        (parsed as { formato: unknown }).formato === 'financas-pessoais/backup'
      ) {
        const val = validarBackupCompleto(parsed);
        if (!val.valido) {
          setErros(val.erros.map((er) => `${er.campo}: ${er.mensagem}`));
          return;
        }
        const temBasePessoal = estado.modoDemo
          ? Boolean((await carregarEstado(false))?.inicializado)
          : estado.inicializado;
        setPrevia({ kind: 'backup', dados: val.dados, substituiraBasePessoal: temBasePessoal });
        return;
      }

      const val = validarArquivoInicial(parsed);
      if (!val.valido) {
        setErros(val.erros.map((er) => `${er.campo}: ${er.mensagem}`));
        return;
      }

      // When currently in Demo Mode, compare against real personal DB (never against demo!)
      const baseComparacao = estado.modoDemo
        ? ((await carregarEstado(false)) ?? criarEstadoVazio(false))
        : estado;
      const analise = analisarImportacaoInicial(baseComparacao, val.dados);
      setPrevia({ kind: 'inicial', dados: val.dados, analise });
    } catch {
      setErros(['Não foi possível ler o arquivo como JSON UTF-8 válido. A base atual não foi alterada.']);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmar = async () => {
    if (!previa) return;
    setImportando(true);
    try {
      if (previa.kind === 'backup') {
        const ok = await restaurarBackup(previa.dados.estado);
        if (ok) {
          reset();
          setModalImportacaoAberto(false);
        }
      } else {
        const res = await importarPlanoInicial(previa.dados, {
          resolucaoConflitos,
          forcarSubstituicao:
            previa.analise.tipo === 'outro_plano' || previa.analise.tipo === 'conflito_conteudo',
        });
        if (res.ok) {
          reset();
          setModalImportacaoAberto(false);
        } else {
          setErros([res.mensagem]);
        }
      }
    } catch {
      setErros(['Falha inesperada ao processar o arquivo selecionado. Seus dados anteriores permanecem intactos.']);
    } finally {
      setImportando(false);
    }
  };

  const exigeConfirmacaoSubstituicao =
    (previa?.kind === 'backup' && previa.substituiraBasePessoal) ||
    (previa?.kind === 'inicial' &&
      (previa.analise.tipo === 'outro_plano' || previa.analise.tipo === 'conflito_conteudo'));

  return (
    <Modal
      open={modalImportacaoAberto}
      onClose={() => {
        reset();
        setModalImportacaoAberto(false);
      }}
      title="Importar plano ou restaurar backup"
      subtitle="Leitura 100% local no seu navegador. Nenhum dado sai deste aparelho."
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div
          className="border-2 border-dashed rounded-2xl p-6 text-center space-y-3"
          style={{
            borderColor: 'var(--color-border-strong)',
            backgroundColor: 'var(--color-surface-subtle)',
          }}
        >
          <FileJson
            className="w-10 h-10 mx-auto"
            style={{ color: 'var(--color-primary)' }}
          />
          <div>
            <p className="font-semibold text-sm">
              {nomeArquivo ? `Arquivo selecionado: ${nomeArquivo}` : 'Selecione seu arquivo JSON local'}
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
              Aceita plano inicial (<code>financas-pessoais/inicial</code>) ou backup completo (<code>financas-pessoais/backup</code>).
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileChange(e)}
            className="sr-only"
            id="input-importar-json"
          />
          <label htmlFor="input-importar-json" className="btn-base btn-secondary inline-flex cursor-pointer">
            <Upload className="w-4 h-4" />
            Escolher arquivo JSON
          </label>
        </div>

        {/* Validation Errors */}
        {erros.length > 0 && (
          <AlertBanner
            severity="critico"
            title="Arquivo rejeitado na validação — seus dados anteriores permanecem intactos"
            description={erros.slice(0, 4).join(' • ')}
          />
        )}

        {/* Preview: Initial Plan */}
        {previa?.kind === 'inicial' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5" style={{ color: 'var(--color-success)' }} />
                <span className="font-semibold text-sm">Prévia validada</span>
              </div>
              <Badge
                variant={
                  previa.analise.tipo === 'identica_idempotente'
                    ? 'info'
                    : previa.analise.tipo === 'revisao_posterior'
                      ? 'positivo'
                      : previa.analise.tipo === 'nova_base'
                        ? 'positivo'
                        : 'atencao'
                }
              >
                {previa.analise.tipo === 'nova_base' && 'Nova base inicial'}
                {previa.analise.tipo === 'identica_idempotente' && 'Já importado (sem alterações)'}
                {previa.analise.tipo === 'revisao_posterior' &&
                  `Mesclar revisão ${previa.analise.revisaoAtual} → ${previa.analise.revisaoNova}`}
                {previa.analise.tipo === 'conflito_conteudo' && 'Mesmo ID com conteúdo diferente'}
                {previa.analise.tipo === 'outro_plano' && 'Plano diferente (substituirá a base)'}
              </Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="surface-subtle p-3">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Saldo inicial ({formatarDataBR(previa.dados.dataBase)})
                </p>
                <p className="font-display font-bold text-base tabular-nums mt-0.5">
                  {formatBRL(previa.analise.resumoPrevia.saldoInicialCentavos, { privacidade })}
                </p>
              </div>
              <div className="surface-subtle p-3">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Salário líquido
                </p>
                <p className="font-display font-bold text-base tabular-nums mt-0.5">
                  {formatBRL(previa.analise.resumoPrevia.salarioLiquidoCentavos, { privacidade })}
                </p>
              </div>
              <div className="surface-subtle p-3">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Fora dos cartões
                </p>
                <p className="font-display font-bold text-base tabular-nums mt-0.5">
                  {formatBRL(previa.analise.resumoPrevia.despesasForaCartoesCentavos, { privacidade })}
                </p>
              </div>
              <div className="surface-subtle p-3">
                <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Cartões e cobranças
                </p>
                <p className="font-display font-bold text-base tabular-nums mt-0.5">
                  {previa.analise.resumoPrevia.quantidadeCartoes} cartões •{' '}
                  {previa.analise.resumoPrevia.quantidadeRecorrencias} mensais
                </p>
              </div>
            </div>

            {/* Revision Diffs */}
            {previa.analise.diferencas.length > 0 && (
              <div className="surface-subtle p-3.5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                  Diferenças detectadas na revisão
                </p>
                <ul className="space-y-2">
                  {previa.analise.diferencas.map((d) => (
                    <li
                      key={d.id}
                      className="text-xs flex flex-wrap items-center justify-between gap-2 py-1 border-b last:border-b-0"
                      style={{ borderColor: 'var(--color-border)' }}
                    >
                      <span>{d.descricao}</span>
                      {d.conflitoComEdicaoManual &&
                        previa.analise.tipo === 'revisao_posterior' && (
                        <select
                          aria-label={`Resolver conflito em ${d.descricao}`}
                          value={resolucaoConflitos[d.id] ?? 'manter_local'}
                          onChange={(e) =>
                            setResolucaoConflitos((prev) => ({
                              ...prev,
                              [d.id]: e.target.value as 'manter_local' | 'usar_arquivo',
                            }))
                          }
                          className="input-field min-h-[34px] w-auto text-xs"
                        >
                          <option value="manter_local">Manter minha edição local</option>
                          <option value="usar_arquivo">Usar valor do arquivo</option>
                        </select>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Pending items summary */}
            {previa.analise.resumoPrevia.pendenciasIdentificadas.length > 0 && (
              <div
                className="rounded-2xl p-3.5 space-y-1.5"
                style={{
                  backgroundColor: 'var(--color-primary-soft)',
                  border: '1px solid var(--color-primary-subtle)',
                }}
              >
                <p className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--color-primary)' }}>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Não precisa configurar nada manualmente agora
                </p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                  Identificamos {previa.analise.resumoPrevia.pendenciasIdentificadas.length}{' '}
                  detalhe(s) para confirmar. Ao avançar, o próprio aplicativo fará perguntas rápidas
                  de múltipla escolha para montar o seu painel pronto.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Preview: Full Backup */}
        {previa?.kind === 'backup' && (
          <div className="space-y-3">
            <AlertBanner
              severity="info"
              title="Backup completo validado"
              description={`Exportado em ${formatarDataBR(isoParaDataCivilSaoPaulo(previa.dados.exportadoEm))} • ${previa.dados.estado.movimentos?.length ?? 0} movimentações • ${previa.dados.estado.cartoes?.length ?? 0} cartões • ${previa.dados.estado.provisoes?.length ?? 0} provisões.`}
            />
          </div>
        )}

        {/* Replacement safety guard with pre-backup offer */}
        {exigeConfirmacaoSubstituicao && (
          <div
            className="rounded-2xl p-4 space-y-3"
            style={{
              backgroundColor: 'var(--color-warning-bg)',
              border: '1px solid var(--color-warning-border)',
            }}
          >
            <p className="text-sm font-semibold">
              Esta ação substituirá os dados pessoais atuais neste aparelho.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void exportarBackupPessoalAtual()}
                className="btn-base btn-sm btn-secondary"
              >
                <Download className="w-4 h-4" />
                Baixar backup pessoal antes
              </button>
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmadoSubstituir}
                  onChange={(e) => setConfirmadoSubstituir(e.target.checked)}
                  className="w-4 h-4 accent-[var(--color-primary)]"
                />
                Confirmo que desejo substituir a base local
              </label>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => {
              reset();
              setModalImportacaoAberto(false);
            }}
            className="btn-base btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!previa || importando || (exigeConfirmacaoSubstituicao && !confirmadoSubstituir)}
            onClick={() => void handleConfirmar()}
            className="btn-base btn-primary"
          >
            {importando
              ? 'Gravando...'
              : previa?.kind === 'backup'
                ? 'Restaurar backup'
                : previa?.kind === 'inicial' &&
                    (previa.analise.tipo === 'nova_base' ||
                      previa.analise.tipo === 'outro_plano' ||
                      previa.analise.tipo === 'conflito_conteudo')
                  ? 'Avançar para perguntas rápidas'
                  : 'Confirmar importação'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
