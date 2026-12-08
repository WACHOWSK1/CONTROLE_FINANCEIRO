import React, { useState } from 'react';
import {
  CalendarPlus,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FlaskConical,
  HardDrive,
  Laptop,
  MessageSquareText,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { exportarMovimentosCSV, gerarICSRevisaoSemanal } from '../domain/actions';
import { solicitarPersistenciaArmazenamento } from '../storage/db';
import { formatarDataBR } from '../domain/date';
import { AlertBanner, Badge, Card, Modal } from '../components/ui/Primitives';
import type { TemaPreferido } from '../domain/types';

export const ConfiguracoesPage: React.FC = () => {
  const {
    estado,
    privacidade,
    alternarPrivacidade,
    setTema,
    exportarBackupJSON,
    setModalImportacaoAberto,
    apagarTodosOsDados,
    entrarModoDemo,
    sairModoDemo,
    abrirEntrevistaGuiada,
    alternarModoRecuperacao,
    podeInstalarPWA,
    appInstaladoStandalone,
    dispararInstalacaoPWA,
    infoArmazenamento,
    atualizarInfoArmazenamento,
    notificar,
  } = useApp();

  const [modalApagar, setModalApagar] = useState(false);
  const [confirmacaoTexto, setConfirmacaoTexto] = useState('');

  const handleExportarCSV = () => {
    const csv = exportarMovimentosCSV(estado);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prumo-movimentos-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notificar({
      tipo: 'sucesso',
      titulo: 'CSV exportado para leitura',
      descricao: 'Lembre-se: o CSV serve apenas para leitura em planilhas. Para restaurar dados, use o backup JSON completo.',
    });
  };

  const handleBaixarICS = () => {
    const ics = gerarICSRevisaoSemanal(
      estado.preferencias.lembreteSemanalDia,
      estado.preferencias.lembreteSemanalHora,
    );
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prumo-rotina-semanal.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notificar({
      tipo: 'sucesso',
      titulo: 'Lembrete semanal (.ics) gerado',
      descricao: 'Título neutro sem dados financeiros. Abra o arquivo para adicionar ao calendário do aparelho.',
    });
  };

  const handlePedirPersistencia = async () => {
    const ok = await solicitarPersistenciaArmazenamento();
    await atualizarInfoArmazenamento();
    notificar({
      tipo: ok ? 'sucesso' : 'info',
      titulo: ok ? 'Armazenamento persistente concedido' : 'Persistência gerenciada pelo navegador',
      descricao: ok
        ? 'O navegador reduziu a chance de limpar seus dados automaticamente. Continue mantendo backups externos em JSON.'
        : 'O navegador manteve o armazenamento padrão. Faça backups regulares em JSON para proteger contra limpeza do navegador.',
    });
  };

  const usoMB =
    infoArmazenamento.usoBytes !== null
      ? (infoArmazenamento.usoBytes / (1024 * 1024)).toFixed(2)
      : null;

  return (
    <div className="space-y-5">
      {/* App-Wide Assistant Mode Master Switch */}
      <Card padding="lg" className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span
              className="w-10 h-10 rounded-2xl inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: estado.planejamento.modoRecuperacaoAtivo
                  ? 'var(--color-primary-subtle)'
                  : 'var(--color-surface-muted)',
                color: estado.planejamento.modoRecuperacaoAtivo
                  ? 'var(--color-primary)'
                  : 'var(--color-text-secondary)',
              }}
            >
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display font-bold text-base">
                  Modo Assistente em todo o aplicativo
                </h2>
                <Badge variant={estado.planejamento.modoRecuperacaoAtivo ? 'positivo' : 'neutro'}>
                  {estado.planejamento.modoRecuperacaoAtivo ? 'Ativado' : 'Desativado (Completo)'}
                </Badge>
              </div>
              <p className="text-xs sm:text-sm mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                {estado.planejamento.modoRecuperacaoAtivo
                  ? 'Todas as telas usam linguagem simples, mostram um guia no topo dizendo o que fazer e recolhem gráficos avançados para facilitar o uso.'
                  : 'Você está no Painel Completo: todos os gráficos, tabelas comparativas e ferramentas técnicas aparecem abertos diretamente em todas as telas.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={alternarModoRecuperacao}
            aria-pressed={estado.planejamento.modoRecuperacaoAtivo}
            className={`btn-base btn-sm shrink-0 w-full sm:w-auto ${
              estado.planejamento.modoRecuperacaoAtivo ? 'btn-secondary' : 'btn-primary'
            }`}
          >
            {estado.planejamento.modoRecuperacaoAtivo
              ? 'Desativar assistente (Painel Completo)'
              : 'Ativar Modo Assistente'}
          </button>
        </div>
      </Card>

      {/* Privacy & Storage Transparency Banner (Section 19) */}
      <AlertBanner
        severity="info"
        title="Onde seus dados ficam guardados"
        description="Todas as informações ficam exclusivamente no IndexedDB deste navegador neste aparelho. Nada é enviado para servidores externos. Instalar o aplicativo (PWA) melhora o acesso off-line, mas NÃO cria backup automático nem substitui guardar seu arquivo JSON em local pessoal protegido."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Backup, Export & Restore */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
              <div>
                <h2 className="font-display font-bold text-base">Backup, exportação e restauração</h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Último backup registrado:{' '}
                  <strong>
                    {estado.ultimoBackupEm
                      ? formatarDataBR(estado.ultimoBackupEm.slice(0, 10))
                      : 'Nenhum backup realizado ainda'}
                  </strong>
                </p>
              </div>
            </div>
            <Badge variant={estado.ultimoBackupEm ? 'positivo' : 'atencao'}>
              {estado.ultimoBackupEm ? 'Em dia' : 'Recomendado'}
            </Badge>
          </div>

          <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            O backup em JSON preserva todo o histórico, cartões, pendências, vínculos e configurações. Atenção: o arquivo contém dados financeiros legíveis — guarde-o em uma pasta pessoal protegida.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button type="button" onClick={exportarBackupJSON} className="btn-base btn-primary w-full">
              <Download className="w-4 h-4" />
              Exportar backup JSON
            </button>
            <button
              type="button"
              onClick={() => setModalImportacaoAberto(true)}
              className="btn-base btn-secondary w-full"
            >
              <Upload className="w-4 h-4" />
              Importar plano / restaurar
            </button>
            <button
              type="button"
              onClick={handleExportarCSV}
              className="btn-base btn-secondary w-full"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Exportar CSV (leitura)
            </button>
            <button
              type="button"
              onClick={handleBaixarICS}
              className="btn-base btn-secondary w-full"
            >
              <CalendarPlus className="w-4 h-4" />
              Lembrete semanal (.ics)
            </button>
          </div>
        </Card>

        {/* PWA Installation & Device Storage */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
              <div>
                <h2 className="font-display font-bold text-base">Instalação (PWA) e aparelho</h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Moeda: BRL • Fuso: America/Sao_Paulo • Esquema v{estado.versaoEsquema}
                </p>
              </div>
            </div>
            <Badge variant={appInstaladoStandalone ? 'positivo' : 'neutro'}>
              {appInstaladoStandalone ? 'Instalado (Standalone)' : 'No navegador'}
            </Badge>
          </div>

          {podeInstalarPWA ? (
            <button
              type="button"
              onClick={() => void dispararInstalacaoPWA()}
              className="btn-base btn-primary w-full"
            >
              <Download className="w-4 h-4" />
              Instalar Prumo neste aparelho
            </button>
          ) : (
            <div className="surface-subtle p-3.5 space-y-2 text-xs">
              <p className="font-semibold flex items-center gap-1.5">
                <Laptop className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                Chrome no computador:
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                Clique no ícone de instalação na barra de endereço ou abra o menu ⋮ → <em>Salvar e compartilhar</em> → <em>Instalar Prumo</em>.
              </p>
              <p className="font-semibold flex items-center gap-1.5 pt-1">
                <Smartphone className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                Chrome no Android:
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                Toque no menu ⋮ → <em>Adicionar à tela inicial</em> → <em>Instalar aplicativo</em>.
              </p>
            </div>
          )}

          <div className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <p className="font-semibold">
                Armazenamento persistente:{' '}
                {infoArmazenamento.persistente === true
                  ? 'Ativo'
                  : infoArmazenamento.persistente === false
                    ? 'Padrão do navegador'
                    : 'Indisponível'}
              </p>
              {usoMB !== null && (
                <p style={{ color: 'var(--color-text-muted)' }}>
                  Uso estimado nesta origem: {usoMB} MB
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handlePedirPersistencia()}
              className="btn-base btn-sm btn-secondary"
            >
              <ShieldCheck className="w-4 h-4" />
              Solicitar proteção local
            </button>
          </div>
        </Card>

        {/* Appearance, Accessibility & Privacy */}
        <Card padding="lg" className="space-y-4">
          <h2 className="font-display font-bold text-base">Aparência, acessibilidade e privacidade</h2>

          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
              Tema visual
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'sistema', label: 'Sistema', icon: Monitor },
                  { id: 'claro', label: 'Claro', icon: Sun },
                  { id: 'escuro', label: 'Escuro', icon: Moon },
                ] as Array<{ id: TemaPreferido; label: string; icon: React.ComponentType<{ className?: string }> }>
              ).map((opt) => {
                const Icon = opt.icon;
                const ativo = estado.preferencias.tema === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setTema(opt.id)}
                    className="min-h-[44px] px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 border"
                    style={{
                      backgroundColor: ativo ? 'var(--color-primary-subtle)' : 'var(--color-surface)',
                      borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                      color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                    }}
                  >
                    <Icon className="w-4 h-4" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="surface-subtle p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">Modo de privacidade (ocultar valores)</p>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Substitui todos os valores em reais por R$ ••••• em telas, tabelas e gráficos.
              </p>
            </div>
            <button
              type="button"
              onClick={alternarPrivacidade}
              aria-pressed={privacidade}
              className="btn-base btn-sm btn-secondary shrink-0"
            >
              {privacidade ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {privacidade ? 'Oculto' : 'Visível'}
            </button>
          </div>

          <div className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">Entrevista guiada de configuração</p>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Responda perguntas simples de múltipla escolha para completar pendências ou mudar o estilo do painel.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void abrirEntrevistaGuiada()}
              className="btn-base btn-sm btn-primary shrink-0"
            >
              <MessageSquareText className="w-4 h-4" />
              Abrir entrevista
            </button>
          </div>
        </Card>

        {/* Demo Mode & Danger Zone */}
        <Card padding="lg" className="space-y-4">
          <h2 className="font-display font-bold text-base">Área de testes e limpeza da base</h2>

          <div className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">Ambiente de demonstração isolado</p>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Usa exclusivamente dados fictícios em armazenamento separado da sua base pessoal.
              </p>
            </div>
            {estado.modoDemo ? (
              <button
                type="button"
                onClick={() => void sairModoDemo()}
                className="btn-base btn-sm btn-primary"
              >
                Sair da demonstração
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void entrarModoDemo()}
                className="btn-base btn-sm btn-secondary"
              >
                <FlaskConical className="w-4 h-4" />
                Abrir demonstração
              </button>
            )}
          </div>

          <div
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--color-danger-bg)',
              border: '1px solid var(--color-danger-border)',
            }}
          >
            <div>
              <p className="font-semibold text-sm" style={{ color: 'var(--color-danger)' }}>
                Apagar base local deste aparelho
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                Remove {estado.movimentos.length} movimentações, {estado.cartoes.length} cartões e configurações locais.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setConfirmacaoTexto('');
                setModalApagar(true);
              }}
              className="btn-base btn-sm btn-danger"
            >
              <Trash2 className="w-4 h-4" />
              Apagar dados
            </button>
          </div>
        </Card>
      </div>

      {/* Confirm Delete Modal */}
      <Modal
        open={modalApagar}
        onClose={() => setModalApagar(false)}
        title="Confirmar exclusão completa da base local"
        subtitle="Esta operação não pode ser desfeita depois de concluída."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <div className="surface-subtle p-3 text-xs space-y-1">
            <p>
              <strong>Resumo do que será removido:</strong>
            </p>
            <p>• {estado.contas.length} conta(s)</p>
            <p>• {estado.movimentos.length} movimentação(ões)</p>
            <p>• {estado.cartoes.length} cartão(ões)</p>
            <p>• {estado.provisoes.length} provisão(ões) e {estado.rendasExtras.length} serviço(s)</p>
          </div>

          <button
            type="button"
            onClick={exportarBackupJSON}
            className="btn-base btn-sm btn-secondary w-full"
          >
            <Download className="w-4 h-4" />
            Exportar backup JSON antes de apagar
          </button>

          <div>
            <label htmlFor="del-confirm" className="block text-xs font-semibold mb-1">
              Digite <code>APAGAR</code> para confirmar:
            </label>
            <input
              id="del-confirm"
              type="text"
              value={confirmacaoTexto}
              onChange={(e) => setConfirmacaoTexto(e.target.value)}
              placeholder="APAGAR"
              className="input-field text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalApagar(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button
              type="button"
              disabled={confirmacaoTexto.trim().toUpperCase() !== 'APAGAR'}
              onClick={async () => {
                await apagarTodosOsDados();
                setModalApagar(false);
              }}
              className="btn-base btn-danger"
            >
              Confirmar exclusão
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
