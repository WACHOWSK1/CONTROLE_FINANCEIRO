import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  GLOSSARIO_FINANCEIRO,
  gerarDiagnosticoFinanceiro,
} from '../domain/assistant';
import { calcularProjecaoMultiMeses, calcularSaldosContas } from '../domain/cashflow';
import { formatarCompetenciaBR } from '../domain/date';
import { mascararTextoSePrivado } from '../domain/money';
import { Badge, Card, MoneyText } from '../components/ui/Primitives';
import { AssistantPageGuide } from '../components/ui/AssistantPageGuide';

export const AssistenteEducacaoPage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    setRota,
    setModalRevisaoAberto,
    abrirEntrevistaGuiada,
    privacidade,
  } = useApp();
  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);
  const [aba, setAba] = useState<'assistente' | 'educacao' | 'relatorio'>('assistente');
  const [termoAberto, setTermoAberto] = useState<string | null>(GLOSSARIO_FINANCEIRO[0].id);

  const diagnostico = useMemo(
    () => gerarDiagnosticoFinanceiro(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const projecao = useMemo(() => calcularProjecaoMultiMeses(estado, 6), [estado]);
  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);

  return (
    <div className="space-y-5">
      <AssistantPageGuide
        selo="Assistente • Dúvidas e Dicas"
        tom="padrao"
        titulo="Aqui estão as explicações simples sobre suas finanças, sem termos difíceis."
        resumo="Veja o que o aplicativo identificou nos seus números, tire dúvidas no dicionário fácil ou gere um resumo limpo para salvar ou imprimir."
        acaoPrincipal={{
          rotulo: 'Responder perguntas na entrevista guiada',
          onClick: () => void abrirEntrevistaGuiada(),
        }}
      />

      <div
        className="inline-flex flex-wrap p-1 rounded-xl gap-1"
        style={{ backgroundColor: 'var(--color-surface-muted)' }}
        role="tablist"
      >
        {[
          {
            id: 'assistente' as const,
            label: modoAssistente ? 'O que percebi nas contas' : 'Assistente por regras',
            icon: Compass,
          },
          {
            id: 'educacao' as const,
            label: modoAssistente ? 'Dicionário fácil' : 'Educação contextual',
            icon: BookOpen,
          },
          {
            id: 'relatorio' as const,
            label: modoAssistente ? 'Resumo para imprimir' : 'Relatório executivo',
            icon: FileSpreadsheet,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const ativo = aba === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={ativo}
              onClick={() => setAba(tab.id)}
              className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
              style={{
                backgroundColor: ativo ? 'var(--color-surface)' : 'transparent',
                color: ativo ? 'var(--color-text)' : 'var(--color-text-secondary)',
              }}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Verifiable Local Rule-Based Assistant (Section 15) */}
      {aba === 'assistente' && (
        <div className="space-y-4">
          <div className="surface-subtle p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span style={{ color: 'var(--color-text-secondary)' }}>
              <strong>Transparência:</strong> todas as orientações abaixo são geradas por regras financeiras locais verificáveis sobre seus dados neste aparelho — sem uso de inteligência artificial externa nem envio de dados.
            </span>
            <Badge variant="info">Regras locais 100% off-line</Badge>
          </div>

          {diagnostico.orientacoes.length === 0 ? (
            <Card padding="lg">
              <p className="font-semibold text-base">Nenhum ponto crítico detectado no momento.</p>
              <p className="text-sm mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                Continue fazendo a revisão semanal de 10 minutos para manter saldo, faturas e reserva em dia.
              </p>
            </Card>
          ) : (
            <div className="space-y-3.5">
              {diagnostico.orientacoes.map((ori) => (
                <Card key={ori.id} padding="lg" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge
                      variant={
                        ori.severidade === 'critico'
                          ? 'critico'
                          : ori.severidade === 'atencao'
                            ? 'atencao'
                            : ori.severidade === 'positivo'
                              ? 'positivo'
                              : 'info'
                      }
                    >
                      {ori.categoria.toUpperCase()}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                    <div className="surface-subtle p-3">
                      <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                        1. O que está acontecendo
                      </p>
                      <p className="mt-1 font-medium">{mask(ori.oQueEstaAcontecendo)}</p>
                    </div>
                    <div className="surface-subtle p-3">
                      <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                        2. Por que acontece
                      </p>
                      <p className="mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                        {mask(ori.porQueAcontece)}
                      </p>
                    </div>
                    <div className="surface-subtle p-3">
                      <p className="text-[11px] font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                        3. Impacto financeiro
                      </p>
                      <p className="mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                        {mask(ori.impactoFinanceiro)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                    <ul className="list-disc pl-5 text-xs space-y-1" style={{ color: 'var(--color-text-secondary)' }}>
                      {ori.acoesSugeridas.map((a, i) => (
                        <li key={i}>{mask(a)}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => {
                        if (ori.acaoDiretaDestino === 'revisao') setModalRevisaoAberto(true);
                        else setRota(ori.acaoDiretaDestino);
                      }}
                      className="btn-base btn-sm btn-primary shrink-0"
                    >
                      {ori.acaoDiretaRotulo}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Contextual Financial Education (Section 16) */}
      {aba === 'educacao' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {GLOSSARIO_FINANCEIRO.map((item) => {
            const aberto = termoAberto === item.id;
            return (
              <Card key={item.id} padding="md" className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setTermoAberto(aberto ? null : item.id)}
                  aria-expanded={aberto}
                  className="w-full text-left flex items-start justify-between gap-2"
                >
                  <div>
                    <h3 className="font-display font-bold text-base">{item.termo}</h3>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--color-primary)' }}>
                      {item.resumoCurto}
                    </p>
                  </div>
                  <Badge variant="neutro">{aberto ? 'Recolher' : 'Ler'}</Badge>
                </button>
                {aberto && (
                  <div className="space-y-2 pt-2 border-t text-sm" style={{ borderColor: 'var(--color-border)' }}>
                    <p style={{ color: 'var(--color-text-secondary)' }}>{item.explicacaoPratica}</p>
                    <p className="surface-subtle p-3 text-xs">
                      <strong>Como aplicar no Prumo:</strong> {item.comoAplicarAqui}
                    </p>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* TAB 3: Executive Monthly Report */}
      {aba === 'relatorio' && (
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg">Resumo executivo de planejamento (6 meses)</h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Posição real, caixa de transição e projeção mensal consolidada.
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-base btn-sm btn-secondary"
            >
              <Printer className="w-4 h-4" />
              Imprimir / PDF
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Saldo operacional real
              </p>
              <p className="font-display font-bold text-xl mt-0.5">
                <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
              </p>
            </div>
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Reserva separada
              </p>
              <p className="font-display font-bold text-xl mt-0.5">
                <MoneyText value={saldos.saldoReservaSeparadaCentavos} />
              </p>
            </div>
            <div className="surface-subtle p-3.5">
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Caixa de transição (virada)
              </p>
              <p className="font-display font-bold text-xl mt-0.5">
                <MoneyText value={projecao.virada.caixaTransicaoCentavos} colorize />
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr
                  className="border-b text-left text-xs uppercase"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                >
                  <th className="py-2 pr-3">Mês</th>
                  <th className="py-2 px-2 text-right">Receitas</th>
                  <th className="py-2 px-2 text-right">Fora cartões</th>
                  <th className="py-2 px-2 text-right">Faturas</th>
                  <th className="py-2 px-2 text-right">Resultado</th>
                  <th className="py-2 pl-2 text-right">Acumulado</th>
                </tr>
              </thead>
              <tbody>
                {projecao.meses.map((m) => (
                  <tr key={m.competencia} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                    <td className="py-2.5 pr-3 font-medium">
                      {formatarCompetenciaBR(m.competencia)}
                      {m.incompleto && (
                        <span className="ml-1.5 text-xs" style={{ color: 'var(--color-warning)' }}>
                          (parcial)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <MoneyText value={m.receitasPrevistasCentavos} />
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <MoneyText value={m.despesasForaCartoesPrevistasCentavos} />
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      <MoneyText value={m.faturasCartoesPrevistasCentavos} />
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                      <MoneyText value={m.resultadoMesCentavos} showSign colorize />
                    </td>
                    <td className="py-2.5 pl-2 text-right tabular-nums font-semibold">
                      <MoneyText value={m.caixaAcumuladoCentavos} colorize />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
};
