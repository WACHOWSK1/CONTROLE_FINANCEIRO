import React, { useState } from 'react';
import {
  Bell,
  BellOff,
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
  Save,
  Share,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { exportarMovimentosCSV, gerarICSRevisaoSemanal } from '../domain/actions';
import { obterParametrosAlertas } from '../domain/alerts';
import { solicitarPersistenciaArmazenamento } from '../storage/db';
import { formatarDataBR, hojeSaoPaulo, isoParaDataCivilSaoPaulo } from '../domain/date';
import { centavosParaInput, parseBRLParaCentavos } from '../domain/money';
import { AlertBanner, Badge, Card, Modal } from '../components/ui/Primitives';
import type { TemaPreferido } from '../domain/types';

export const ConfiguracoesPage: React.FC = () => {
  const {
    estado,
    privacidade,
    alternarPrivacidade,
    setTema,
    atualizarEstado,
    navegarPara,
    exportarBackupJSON,
    salvarNoArquivoLocal,
    arquivoVinculadoNome,
    desvincularArquivoLocal,
    suportaSalvarDiretoArquivo,
    alternarNotificacoesNavegador,
    setModalImportacaoAberto,
    apagarTodosOsDados,
    entrarModoDemo,
    sairModoDemo,
    abrirEntrevistaGuiada,
    alternarModoRecuperacao,
    podeInstalarPWA,
    appInstaladoStandalone,
    plataforma,
    dispararInstalacaoPWA,
    infoArmazenamento,
    atualizarInfoArmazenamento,
    notificar,
  } = useApp();

  const [modalApagar, setModalApagar] = useState(false);
  const [confirmacaoTexto, setConfirmacaoTexto] = useState('');

  const paramsAtuais = obterParametrosAlertas(estado);
  const [mostrarParams, setMostrarParams] = useState(false);
  const [pFatDias, setPFatDias] = useState(String(paramsAtuais.diasFaturaProxima));
  const [pParcialDias, setPParcialDias] = useState(String(paramsAtuais.diasJanelaParcial));
  const [pProvDias, setPProvDias] = useState(String(paramsAtuais.diasProvisaoProxima));
  const [pEnvPct, setPEnvPct] = useState(String(paramsAtuais.percentualEnvelopeAtencao));
  const [pPisoHora, setPPisoHora] = useState(
    centavosParaInput(paramsAtuais.pisoHoraRendaExtraCentavos),
  );

  const handleExportarCSV = () => {
    const csv = exportarMovimentosCSV(estado);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prumo-movimentos-${hojeSaoPaulo()}.csv`;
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

      {/* Quick Shortcuts to Edit Expenses, Accounts & Cards Configured in the Interview */}
      <Card padding="lg" className="space-y-3">
        <div className="flex items-start gap-3">
          <span
            className="w-10 h-10 rounded-2xl inline-flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--color-primary-subtle)',
              color: 'var(--color-primary)',
            }}
          >
            <Sliders className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base">
              Editar gastos, contas e cartões da entrevista
            </h2>
            <p className="text-xs sm:text-sm mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              Você pode alterar, adicionar ou remover qualquer valor informado na entrevista sem precisar começar do zero.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navegarPara('plano', 'envelopes')}
            className="btn-base btn-sm btn-primary"
          >
            Editar gastos mensais ({estado.categorias.filter((c) => c.ativa).length})
          </button>
          <button
            type="button"
            onClick={() => navegarPara('calendario', 'calendario')}
            className="btn-base btn-sm btn-secondary"
          >
            Contas bancárias e datas de salário
          </button>
          <button
            type="button"
            onClick={() => navegarPara('cartoes')}
            className="btn-base btn-sm btn-secondary"
          >
            Cartões, assinaturas e parcelas
          </button>
        </div>
      </Card>

      {/* Prominent 1-click Save & Sync Card (Never re-fill data again!) */}
      <Card padding="lg" className="space-y-4 border-2 border-[var(--color-primary)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span
              className="w-10 h-10 rounded-2xl inline-flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--color-primary-subtle)',
                color: 'var(--color-primary)',
              }}
            >
              <Save className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display font-bold text-base">
                  Salvar seus dados para nunca precisar preencher de novo
                </h2>
                <Badge variant="positivo">Auto-salvamento ativo</Badge>
              </div>
              <p className="text-xs sm:text-sm mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                Tudo o que você altera fica gravado automaticamente neste navegador (IndexedDB + cópia de segurança local). Para <strong>usar no celular e no computador</strong> ou se proteger caso limpe o navegador, salve <strong>1 único arquivo JSON</strong> na sua pasta do OneDrive / Google Drive.
              </p>
              {arquivoVinculadoNome && (
                <p className="text-xs mt-1.5 font-semibold" style={{ color: 'var(--color-primary)' }}>
                  Arquivo vinculado nesta sessão: {arquivoVinculadoNome} (clique em &ldquo;Salvar arquivo agora&rdquo; para atualizar em 1 clique).
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={estado.modoDemo}
            onClick={() => void salvarNoArquivoLocal(false)}
            className="btn-base btn-primary"
          >
            <Save className="w-4 h-4" />
            {estado.modoDemo
              ? 'Indisponível na demonstração'
              : arquivoVinculadoNome
                ? `Salvar em ${arquivoVinculadoNome}`
                : suportaSalvarDiretoArquivo
                  ? 'Salvar arquivo agora (OneDrive / PC)'
                  : 'Baixar arquivo atualizado (.json)'}
          </button>
          {!estado.modoDemo && arquivoVinculadoNome && suportaSalvarDiretoArquivo && (
            <>
              <button
                type="button"
                onClick={() => void salvarNoArquivoLocal(true)}
                className="btn-base btn-secondary"
              >
                Escolher outro arquivo
              </button>
              <button
                type="button"
                onClick={desvincularArquivoLocal}
                className="btn-base btn-ghost"
              >
                Desvincular arquivo
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setModalImportacaoAberto(true)}
            className="btn-base btn-secondary"
          >
            <Upload className="w-4 h-4" />
            Carregar arquivo salvo
          </button>
        </div>

        <div className="surface-subtle p-3 text-xs leading-relaxed space-y-1" style={{ color: 'var(--color-text-secondary)' }}>
          <p>
            <strong>Dica importante:</strong> não use em <em>Aba Anônima</em> (ela apaga tudo ao fechar). E se você reimportar o arquivo inicial antigo em vez do seu backup salvo, ele volta para os valores antigos — sempre abra o <strong>arquivo salvo mais recente</strong>.
          </p>
          {plataforma.ehIOS && (
            <p>
              <strong>No {plataforma.ehIPad ? 'iPad' : 'iPhone'} (iOS):</strong> o arquivo salvo vai para o app <strong>Arquivos</strong> (você pode escolher salvar no iCloud Drive ou OneDrive). Se instalar o Prumo na Tela de Início depois, basta carregar esse arquivo JSON lá dentro.
            </p>
          )}
          {plataforma.ehAndroid && (
            <p>
              <strong>No Android:</strong> o arquivo salvo vai para a pasta <strong>Downloads</strong> — você pode compartilhá-lo com o Google Drive ou OneDrive para sincronizar com o computador.
            </p>
          )}
        </div>
      </Card>

      {/* Privacy & Storage Transparency Banner (Section 19) */}
      <AlertBanner
        severity="info"
        title="Onde seus dados ficam guardados"
        description="Todas as informações ficam exclusivamente neste aparelho. Nada é enviado para servidores externos. Instalar o aplicativo (PWA) melhora o acesso off-line, mas NÃO envia dados para a nuvem — usar 'Salvar arquivo agora' na pasta do OneDrive/Drive é o jeito mais seguro e privado de sincronizar PC e celular."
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
                      ? formatarDataBR(isoParaDataCivilSaoPaulo(estado.ultimoBackupEm))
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
                  UX adaptada: <strong>{plataforma.rotuloEstiloUX}</strong> • BRL • Esquema v{estado.versaoEsquema}
                </p>
              </div>
            </div>
            <Badge variant={appInstaladoStandalone ? 'positivo' : 'neutro'}>
              {appInstaladoStandalone ? 'Instalado (Standalone)' : plataforma.rotuloSO}
            </Badge>
          </div>

          {podeInstalarPWA ? (
            <button
              type="button"
              onClick={() => void dispararInstalacaoPWA()}
              className="btn-base btn-primary w-full"
            >
              <Download className="w-4 h-4" />
              Instalar Prumo neste {plataforma.ehAndroid ? 'Android' : 'aparelho'}
            </button>
          ) : plataforma.ehIOS ? (
            <div className="surface-subtle p-3.5 space-y-2 text-xs">
              <p className="font-semibold flex items-center gap-1.5">
                <Share className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                Como instalar no {plataforma.ehIPad ? 'iPad' : 'iPhone'} (Safari):
              </p>
              {!plataforma.ehSafariIOS && (
                <p className="font-medium" style={{ color: 'var(--color-warning)' }}>
                  Você está usando outro navegador no iOS — abra este link no <strong>Safari</strong> para habilitar a instalação.
                </p>
              )}
              <p style={{ color: 'var(--color-text-secondary)' }}>
                1. Toque no botão <strong>Compartilhar</strong> (quadrado com seta para cima) na barra do Safari.
                <br />
                2. Escolha <em>Adicionar à Tela de Início</em> → <em>Adicionar</em>.
              </p>
            </div>
          ) : plataforma.ehAndroid ? (
            <div className="surface-subtle p-3.5 space-y-2 text-xs">
              <p className="font-semibold flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                Como instalar no Android (Chrome):
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                Toque no menu ⋮ no canto superior direito → <em>Adicionar à tela inicial</em> → <em>Instalar aplicativo</em>.
              </p>
            </div>
          ) : (
            <div className="surface-subtle p-3.5 space-y-2 text-xs">
              <p className="font-semibold flex items-center gap-1.5">
                <Laptop className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                Chrome / Edge no computador:
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                Clique no ícone de instalação na barra de endereço ou abra o menu ⋮ → <em>Salvar e compartilhar</em> → <em>Instalar Prumo</em>.
              </p>
              <p className="font-semibold flex items-center gap-1.5 pt-1">
                <Smartphone className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                No celular (Android ou iPhone):
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                <strong>Android:</strong> menu ⋮ → <em>Instalar aplicativo</em>.{' '}
                <strong>iPhone/iPad:</strong> abra no Safari → botão <em>Compartilhar</em> → <em>Adicionar à Tela de Início</em>.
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

          <div className="surface-subtle p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-sm">Notificações neutras do navegador (opcional)</p>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Envia aviso urgente sem expor valores (&ldquo;Você tem uma revisão financeira pendente&rdquo;) quando houver falta de caixa ou conta vencida.
                {plataforma.ehIOS && !appInstaladoStandalone
                  ? ' No iPhone/iPad (iOS), instale primeiro na Tela de Início pelo Safari para habilitar notificações.'
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void alternarNotificacoesNavegador()}
              aria-pressed={Boolean(estado.preferencias.notificacoesNavegadorAtivas)}
              className="btn-base btn-sm btn-secondary shrink-0"
            >
              {estado.preferencias.notificacoesNavegadorAtivas ? (
                <Bell className="w-4 h-4" />
              ) : (
                <BellOff className="w-4 h-4" />
              )}
              {estado.preferencias.notificacoesNavegadorAtivas ? 'Ativas' : 'Desligadas'}
            </button>
          </div>

          <div className="surface-subtle p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-sm flex items-center gap-1.5">
                  <Sliders className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                  Parâmetros dos alertas financeiros
                </p>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Ajuste janelas de antecedência (fatura: {paramsAtuais.diasFaturaProxima}d • provisões: {paramsAtuais.diasProvisaoProxima}d • limite categoria: {paramsAtuais.percentualEnvelopeAtencao}%).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!mostrarParams) {
                    const p = obterParametrosAlertas(estado);
                    setPFatDias(String(p.diasFaturaProxima));
                    setPParcialDias(String(p.diasJanelaParcial));
                    setPProvDias(String(p.diasProvisaoProxima));
                    setPEnvPct(String(p.percentualEnvelopeAtencao));
                    setPPisoHora(centavosParaInput(p.pisoHoraRendaExtraCentavos));
                  }
                  setMostrarParams((v) => !v);
                }}
                className="btn-base btn-sm btn-ghost shrink-0"
              >
                {mostrarParams ? 'Ocultar' : 'Ajustar'}
              </button>
            </div>

            {mostrarParams && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const piso = parseBRLParaCentavos(pPisoHora) ?? paramsAtuais.pisoHoraRendaExtraCentavos;
                  const ok = await atualizarEstado(
                    (atual) => ({
                      ...atual,
                      planejamento: {
                        ...atual.planejamento,
                        parametrosAlertas: {
                          ...obterParametrosAlertas(atual),
                          diasFaturaProxima: Math.max(1, Math.min(30, Number(pFatDias) || 3)),
                          diasJanelaParcial: Math.max(1, Math.min(30, Number(pParcialDias) || 7)),
                          diasProvisaoProxima: Math.max(7, Math.min(365, Number(pProvDias) || 90)),
                          percentualEnvelopeAtencao: Math.max(50, Math.min(99, Number(pEnvPct) || 80)),
                          pisoHoraRendaExtraCentavos: Math.max(0, piso),
                        },
                      },
                    }),
                    { toast: { tipo: 'sucesso', titulo: 'Parâmetros dos alertas salvos' } },
                  );
                  if (ok) setMostrarParams(false);
                }}
                className="space-y-3 pt-2 border-t"
                style={{ borderColor: 'var(--color-border)' }}
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <label htmlFor="pa-fat" className="block font-semibold mb-1">
                      Fatura próxima (dias)
                    </label>
                    <input
                      id="pa-fat"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      value={pFatDias}
                      onChange={(e) => setPFatDias(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      className="input-field min-h-[38px] text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="pa-parc" className="block font-semibold mb-1">
                      Janela parcial (dias)
                    </label>
                    <input
                      id="pa-parc"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      value={pParcialDias}
                      onChange={(e) => setPParcialDias(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      className="input-field min-h-[38px] text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="pa-prov" className="block font-semibold mb-1">
                      Provisão anual (dias)
                    </label>
                    <input
                      id="pa-prov"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      value={pProvDias}
                      onChange={(e) => setPProvDias(e.target.value.replace(/\D/g, '').slice(0, 3))}
                      className="input-field min-h-[38px] text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="pa-env" className="block font-semibold mb-1">
                      Aviso teto categoria (%)
                    </label>
                    <input
                      id="pa-env"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      value={pEnvPct}
                      onChange={(e) => setPEnvPct(e.target.value.replace(/\D/g, '').slice(0, 2))}
                      className="input-field min-h-[38px] text-xs tabular-nums"
                    />
                  </div>
                  <div className="col-span-2">
                    <label htmlFor="pa-hora" className="block font-semibold mb-1">
                      Piso líquido/hora renda extra (R$)
                    </label>
                    <input
                      id="pa-hora"
                      type="text"
                      inputMode="decimal"
                      value={pPisoHora}
                      onChange={(e) => setPPisoHora(e.target.value)}
                      className="input-field min-h-[38px] text-xs"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="btn-base btn-sm btn-primary">
                    Salvar parâmetros
                  </button>
                </div>
              </form>
            )}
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
                {estado.modoDemo
                  ? 'Limpar e sair da demonstração'
                  : 'Apagar base local deste aparelho'}
              </p>
              <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                {estado.modoDemo
                  ? 'A demonstração é isolada: seus dados pessoais reais permanecem intactos.'
                  : `Remove ${estado.movimentos.length} movimentações, ${estado.cartoes.length} cartões e configurações locais.`}
              </p>
            </div>
            {estado.modoDemo ? (
              <button
                type="button"
                onClick={() => void sairModoDemo()}
                className="btn-base btn-sm btn-secondary"
              >
                <FlaskConical className="w-4 h-4" />
                Limpar demonstração
              </button>
            ) : (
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
            )}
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
