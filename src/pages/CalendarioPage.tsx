import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  Clock,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
  calcularVirada,
} from '../domain/cashflow';
import {
  cancelarOuExcluirMovimento,
  confirmarMovimentoPrevisto,
  debitarEncargosPendentesNoExtrato,
  editarDataMovimento,
  transferirEntreContas,
} from '../domain/actions';
import { formatarCompetenciaBR, formatarDataBR } from '../domain/date';
import { centavosParaInput, formatBRL } from '../domain/money';
import type { Centavos, MovimentoCaixa } from '../domain/types';
import {
  AlertBanner,
  Badge,
  Card,
  EmptyState,
  Modal,
  MoneyInput,
  MoneyText,
} from '../components/ui/Primitives';
import { AssistantPageGuide } from '../components/ui/AssistantPageGuide';

export const CalendarioPage: React.FC = () => {
  const {
    estado,
    competenciaSelecionada,
    buscaGlobal,
    setBuscaGlobal,
    atualizarEstado,
    abrirRegistroRapido,
    abrirEntrevistaGuiada,
    setRota,
  } = useApp();
  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;

  const [aba, setAba] = useState<'calendario' | 'extrato'>('calendario');
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'previsto' | 'confirmado'>('todos');
  const [filtroContaId, setFiltroContaId] = useState<string>('todas');

  // Habitual salary & help day config modal
  const [modalDatasRenda, setModalDatasRenda] = useState(false);
  const [diaSalInput, setDiaSalInput] = useState(() => estado.folha?.diaHabitualCredito?.toString() ?? '');
  const [diaAjudaInput, setDiaAjudaInput] = useState(() => estado.ajudaMensal?.diaCredito?.toString() ?? '');

  // Confirm predicted event modal state
  const [movConfirmar, setMovConfirmar] = useState<MovimentoCaixa | null>(null);
  const [valorConfStr, setValorConfStr] = useState('');
  const [valorConfCentavos, setValorConfCentavos] = useState<Centavos | null>(null);
  const [dataConf, setDataConf] = useState(estado.dataReferenciaHoje);

  // Edit date modal
  const [movEditarData, setMovEditarData] = useState<MovimentoCaixa | null>(null);
  const [novaData, setNovaData] = useState(estado.dataReferenciaHoje);

  // Transfer between accounts modal
  const [modalTransf, setModalTransf] = useState(false);
  const [origemId, setOrigemId] = useState(estado.contas[0]?.id ?? 'principal');
  const [destinoId, setDestinoId] = useState(estado.contas[1]?.id ?? 'reserva');
  const [valorTransfStr, setValorTransfStr] = useState('');
  const [valorTransfCentavos, setValorTransfCentavos] = useState<Centavos | null>(null);
  const [dataTransf, setDataTransf] = useState(estado.dataReferenciaHoje);

  // Encargos pendentes quick confirm
  const [encargosStr, setEncargosStr] = useState('0,00');
  const [encargosCentavos, setEncargosCentavos] = useState<Centavos | null>(0);
  const [modalEncargos, setModalEncargos] = useState(false);

  // Confirm delete state
  const [movExcluir, setMovExcluir] = useState<MovimentoCaixa | null>(null);

  const saldos = useMemo(() => calcularSaldosContas(estado), [estado]);
  const virada = useMemo(() => calcularVirada(estado), [estado]);
  const hojeCalc = useMemo(() => calcularQuantoCabeGastarHoje(estado), [estado]);

  const movimentosFiltrados = useMemo(() => {
    const q = buscaGlobal.trim().toLowerCase();
    return estado.movimentos
      .filter((m) => {
        if (filtroEstado !== 'todos' && m.estado !== filtroEstado) return false;
        if (filtroContaId !== 'todas' && m.contaId !== filtroContaId) return false;
        if (q && !m.descricao.toLowerCase().includes(q) && !(m.nota ?? '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = a.dataPagamento ?? a.dataVencimento ?? a.dataOcorrencia ?? '9999-99-99';
        const db = b.dataPagamento ?? b.dataVencimento ?? b.dataOcorrencia ?? '9999-99-99';
        return db.localeCompare(da);
      });
  }, [estado.movimentos, filtroEstado, filtroContaId, buscaGlobal]);

  const previstosPendentes = useMemo(
    () => estado.movimentos.filter((m) => m.estado === 'previsto'),
    [estado.movimentos],
  );

  const abrirConfirmacao = (m: MovimentoCaixa) => {
    setMovConfirmar(m);
    setValorConfStr(centavosParaInput(m.valorPrevistoCentavos));
    setValorConfCentavos(m.valorPrevistoCentavos);
    setDataConf(m.dataVencimento ?? m.dataOcorrencia ?? estado.dataReferenciaHoje);
  };

  const handleConfirmarMov = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movConfirmar || valorConfCentavos === null || valorConfCentavos < 0) return;
    const desvio = valorConfCentavos - movConfirmar.valorPrevistoCentavos;
    await atualizarEstado(
      (atual) => confirmarMovimentoPrevisto(atual, movConfirmar.id, valorConfCentavos, dataConf),
      {
        permitirDesfazer: true,
        toast: {
          tipo: 'sucesso',
          titulo: 'Lançamento confirmado no extrato',
          descricao:
            desvio !== 0
              ? `Realizado ${formatBRL(valorConfCentavos)} (desvio de ${formatBRL(desvio, { mostrarSinal: true })} sobre o previsto).`
              : `${movConfirmar.descricao} confirmado por ${formatBRL(valorConfCentavos)}.`,
        },
      },
    );
    setMovConfirmar(null);
  };

  const handleSalvarData = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movEditarData || !novaData) return;
    await atualizarEstado(
      (atual) => editarDataMovimento(atual, movEditarData.id, novaData),
      {
        permitirDesfazer: true,
        toast: {
          tipo: 'sucesso',
          titulo: 'Data atualizada',
          descricao: `${movEditarData.descricao} agora em ${formatarDataBR(novaData)}.`,
        },
      },
    );
    setMovEditarData(null);
  };

  const handleTransferir = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valorTransfCentavos || valorTransfCentavos <= 0 || origemId === destinoId) return;
    await atualizarEstado(
      (atual) =>
        transferirEntreContas(atual, origemId, destinoId, valorTransfCentavos, dataTransf),
      {
        permitirDesfazer: true,
        toast: {
          tipo: 'sucesso',
          titulo: 'Transferência registrada',
          descricao: `${formatBRL(valorTransfCentavos)} movidos entre contas próprias. Patrimônio agregado inalterado.`,
        },
      },
    );
    setModalTransf(false);
    setValorTransfStr('');
    setValorTransfCentavos(null);
  };

  const handleSalvarEncargos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (encargosCentavos === null || encargosCentavos < 0) return;
    await atualizarEstado(
      (atual) => ({
        ...atual,
        contas: atual.contas.map((c) =>
          c.incluirNoCaixaOperacional
            ? { ...c, encargosPendentesCentavos: encargosCentavos }
            : c,
        ),
      }),
      {
        toast: {
          tipo: 'sucesso',
          titulo: 'Encargos pendentes atualizados',
          descricao: `Registrado ${formatBRL(encargosCentavos)} para conferência.`,
        },
      },
    );
    setModalEncargos(false);
  };

  const handleResponderAjudaDez = async (jaEstavaNoSaldo: boolean) => {
    await atualizarEstado(
      (atual) => {
        if (!atual.dezembro) return atual;
        const jaTemMov = atual.movimentos.some(
          (m) => m.chaveOcorrencia === `ajuda:${atual.dezembro!.ano}-12`,
        );
        const novosMovs = [...atual.movimentos];
        if (!jaEstavaNoSaldo && !jaTemMov && atual.dezembro.contribuicaoDezembroValorCentavos > 0) {
          novosMovs.unshift({
            id: `mov-ajuda-${atual.dezembro.ano}-12`,
            chaveOcorrencia: `ajuda:${atual.dezembro.ano}-12`,
            tipo: 'entrada',
            descricao: `Ajuda mensal (${atual.dezembro.ano}-12)`,
            contaId: atual.contas[0]?.id ?? 'principal',
            categoriaId: null,
            meioPagamento: 'pix',
            estado: 'previsto',
            origem: 'informado',
            valorPrevistoCentavos: atual.dezembro.contribuicaoDezembroValorCentavos,
            valorRealizadoCentavos: null,
            desvioCentavos: 0,
            dataOcorrencia: null,
            dataVencimento: null,
            dataPagamento: null,
            mesFinanciado: `${atual.dezembro.ano}-12`,
            criadoEm: new Date().toISOString(),
          });
        }
        return {
          ...atual,
          dezembro: { ...atual.dezembro, contribuicaoDezembroRecebida: jaEstavaNoSaldo },
          movimentos: novosMovs,
        };
      },
      {
        toast: {
          tipo: 'sucesso',
          titulo: 'Ajuda de dezembro definida',
          descricao: jaEstavaNoSaldo
            ? 'Marcada como já incluída no saldo inicial (sem duplicar entrada).'
            : 'Adicionada como entrada prevista em dezembro para você confirmar quando cair.',
        },
      },
    );
  };

  return (
    <div className="space-y-5">
      <AssistantPageGuide
        selo="Assistente • Minhas Contas"
        tom={
          saldos.saldoOperacionalRealCentavos < 0 || hojeCalc.menorSaldoProjetadoCentavos < 0
            ? 'critico'
            : hojeCalc.pendenciasBloqueantes.length > 0
              ? 'atencao'
              : 'positivo'
        }
        titulo={
          saldos.saldoOperacionalRealCentavos < 0
            ? `Sua conta está em ${formatBRL(saldos.saldoOperacionalRealCentavos)} hoje.`
            : hojeCalc.pendenciasBloqueantes.length > 0
              ? `Faltam ${hojeCalc.pendenciasBloqueantes.length} informação(ões) para completar o calendário.`
              : `Seu saldo atual é ${formatBRL(saldos.saldoOperacionalRealCentavos)} com as datas em ordem.`
        }
        resumo={
          previstosPendentes.length > 0
            ? `Aqui você vê a ordem em que o dinheiro entra e sai. Há ${previstosPendentes.length} lançamento(s) previsto(s): quando o dinheiro cair ou você pagar, toque em "Confirmar" com o valor real.`
            : 'Aqui você acompanha suas entradas e saídas por data. Toque no botão abaixo sempre que fizer um gasto ou receber dinheiro.'
        }
        dicaEvitar={
          saldos.saldoOperacionalRealCentavos < 0
            ? 'Evite considerar o limite do cheque especial como dinheiro disponível.'
            : 'Não confirme um pagamento ou salário antes de ele realmente aparecer no extrato do banco.'
        }
        acaoPrincipal={
          hojeCalc.pendenciasBloqueantes.length > 0
            ? {
                rotulo: 'Completar datas na entrevista',
                onClick: () => void abrirEntrevistaGuiada(),
              }
            : {
                rotulo: 'Anotar gasto ou entrada',
                onClick: () => abrirRegistroRapido('saida'),
              }
        }
        acaoSecundaria={
          hojeCalc.pendenciasBloqueantes.length > 0
            ? {
                rotulo: 'Anotar gasto agora',
                onClick: () => abrirRegistroRapido('saida'),
              }
            : undefined
        }
      />

      {/* Top Action Strip & Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="grid grid-cols-2 sm:inline-flex p-1 rounded-xl"
          style={{ backgroundColor: 'var(--color-surface-muted)' }}
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={aba === 'calendario'}
            onClick={() => setAba('calendario')}
            className="min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors"
            style={{
              backgroundColor: aba === 'calendario' ? 'var(--color-surface)' : 'transparent',
              color: aba === 'calendario' ? 'var(--color-text)' : 'var(--color-text-secondary)',
            }}
          >
            {modoAssistente ? 'Datas e contas' : 'Calendário e vencimentos'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === 'extrato'}
            onClick={() => setAba('extrato')}
            className="min-h-[40px] px-4 rounded-lg text-sm font-semibold transition-colors"
            style={{
              backgroundColor: aba === 'extrato' ? 'var(--color-surface)' : 'transparent',
              color: aba === 'extrato' ? 'var(--color-text)' : 'var(--color-text-secondary)',
            }}
          >
            {modoAssistente ? `Tudo registrado (${estado.movimentos.length})` : `Extrato (${estado.movimentos.length})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDiaSalInput(estado.folha?.diaHabitualCredito?.toString() ?? '');
              setDiaAjudaInput(estado.ajudaMensal?.diaCredito?.toString() ?? '');
              setModalDatasRenda(true);
            }}
            className="btn-base btn-sm btn-secondary"
          >
            <Clock className="w-4 h-4" />
            Datas de salário
          </button>
          {estado.contas.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setOrigemId(
                  estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
                    estado.contas[0]?.id ??
                    'principal',
                );
                setDestinoId(
                  estado.contas.find((c) => !c.incluirNoCaixaOperacional)?.id ??
                    estado.contas[1]?.id ??
                    'reserva',
                );
                setDataTransf(estado.dataReferenciaHoje);
                setModalTransf(true);
              }}
              className="btn-base btn-sm btn-secondary"
            >
              <ArrowLeftRight className="w-4 h-4" />
              {modoAssistente ? 'Mover para reserva' : 'Transferir entre contas'}
            </button>
          )}
          <button
            type="button"
            onClick={() => abrirRegistroRapido('saida')}
            className="btn-base btn-sm btn-primary"
          >
            <Plus className="w-4 h-4" />
            {modoAssistente ? 'Anotar gasto/entrada' : 'Registrar movimento'}
          </button>
        </div>
      </div>

      {/* Summary Strip: Rollover & Lowest Projected Balance */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <Card padding="md">
          <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
            Saldo real na conta
          </p>
          <p className="font-display font-extrabold text-2xl mt-1">
            <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
            Salário reservado p/ {formatarCompetenciaBR(virada.primeiroMesFinanciado, true)}:{' '}
            <strong className="tabular-nums">
              <MoneyText value={virada.salarioReservadoProximoMesCentavos} />
            </strong>
          </p>
        </Card>

        <Card padding="md">
          <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
            Caixa de transição (regra de virada)
          </p>
          <p className="font-display font-extrabold text-2xl mt-1">
            <MoneyText value={virada.caixaTransicaoCentavos} colorize />
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
            Exclui o salário já reservado para {formatarCompetenciaBR(virada.primeiroMesFinanciado, true)}.
          </p>
        </Card>

        <Card padding="md">
          <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
            Menor saldo antes do próximo salário
          </p>
          <p className="font-display font-extrabold text-2xl mt-1">
            <MoneyText value={hojeCalc.menorSaldoProjetadoCentavos} colorize />
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
            Data crítica: <strong>{formatarDataBR(hojeCalc.primeiraDataCritica)}</strong> (débitos antes de créditos no mesmo dia).
          </p>
        </Card>
      </div>

      {/* Pending confirmations (Encargos & December contribution) */}
      {(virada.encargosPendentesIndefinidos ||
        virada.encargosPendentesInformadosCentavos > 0 ||
        virada.ajudaDezembroIndefinida) && (
        <div className="space-y-2.5">
          {virada.encargosPendentesIndefinidos && (
            <AlertBanner
              severity="atencao"
              title="Encargos bancários pendentes a informar"
              description="Confirme no banco o valor de juros/IOF do cheque especial (ou informe R$ 0,00 se não houver cobrança pendente)."
              action={
                <button
                  type="button"
                  onClick={() => setModalEncargos(true)}
                  className="btn-base btn-sm btn-secondary"
                >
                  Informar encargos
                </button>
              }
            />
          )}
          {!virada.encargosPendentesIndefinidos && virada.encargosPendentesInformadosCentavos > 0 && (
            <AlertBanner
              severity="atencao"
              title={`Encargos pendentes reservados: ${formatBRL(virada.encargosPendentesInformadosCentavos)}`}
              description="Já descontados da projeção de caixa. Quando o banco efetivamente debitar, confirme para lançar no extrato uma única vez."
              action={
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEncargosStr(centavosParaInput(virada.encargosPendentesInformadosCentavos));
                      setEncargosCentavos(virada.encargosPendentesInformadosCentavos);
                      setModalEncargos(true);
                    }}
                    className="btn-base btn-sm btn-secondary"
                  >
                    Ajustar valor
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void atualizarEstado(
                        (atual) =>
                          debitarEncargosPendentesNoExtrato(
                            atual,
                            atual.contas.find((c) => c.incluirNoCaixaOperacional)?.id ?? 'principal',
                            atual.dataReferenciaHoje,
                          ),
                        {
                          permitirDesfazer: true,
                          toast: {
                            tipo: 'sucesso',
                            titulo: 'Débito de encargos lançado no extrato',
                            descricao: 'A pendência foi zerada para evitar desconto duplicado.',
                          },
                        },
                      )
                    }
                    className="btn-base btn-sm btn-primary"
                  >
                    Confirmar débito no extrato
                  </button>
                </div>
              }
            />
          )}
          {virada.ajudaDezembroIndefinida && (
            <AlertBanner
              severity="info"
              title="Ajuda de dezembro com situação desconhecida"
              description="Por prudência, este valor está fora do cenário base até você confirmar se já integrava o saldo inicial ou se ainda será creditado."
              action={
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResponderAjudaDez(true)}
                    className="btn-base btn-sm btn-secondary"
                  >
                    Já estava no saldo
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResponderAjudaDez(false)}
                    className="btn-base btn-sm btn-primary"
                  >
                    Ainda vai entrar
                  </button>
                </div>
              }
            />
          )}
        </div>
      )}

      {aba === 'calendario' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Scheduled Timeline */}
          <Card padding="lg" className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base">Linha do tempo até o próximo salário</h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  Competência em foco: {formatarCompetenciaBR(competenciaSelecionada)} • Previsões aguardando confirmação
                </p>
              </div>
              <Badge variant="projetado">Ordem prudente</Badge>
            </div>

            {previstosPendentes.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-6 h-6" />}
                title="Sem previsões pendentes"
                description="Todos os lançamentos previstos já foram confirmados ou não há vencimentos agendados."
              />
            ) : (
              <div className="space-y-2.5">
                {previstosPendentes
                  .slice()
                  .sort((a, b) =>
                    (a.dataVencimento ?? a.dataOcorrencia ?? '9999-99-99').localeCompare(
                      b.dataVencimento ?? b.dataOcorrencia ?? '9999-99-99',
                    ),
                  )
                  .map((m) => (
                    <div
                      key={m.id}
                      className="surface-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm">{m.descricao}</span>
                          <Badge variant={m.origem === 'estimativa' ? 'estimativa' : 'projetado'}>
                            {m.origem === 'estimativa' ? 'Estimativa' : 'Previsto'}
                          </Badge>
                        </div>
                        <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                          Data: <strong>{formatarDataBR(m.dataVencimento ?? m.dataOcorrencia)}</strong> •
                          Financia {formatarCompetenciaBR(m.mesFinanciado, true)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="font-display font-bold text-base mr-1">
                          <MoneyText
                            value={m.tipo === 'saida' ? -m.valorPrevistoCentavos : m.valorPrevistoCentavos}
                            showSign
                            colorize
                          />
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setMovEditarData(m);
                            setNovaData(m.dataVencimento ?? m.dataOcorrencia ?? estado.dataReferenciaHoje);
                          }}
                          className="btn-base btn-sm btn-secondary"
                          title="Informar ou alterar data"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Data
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirConfirmacao(m)}
                          className="btn-base btn-sm btn-primary"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Confirmar
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {/* Daily Prudent Running-Balance Timeline (reveals intraday dips before salary!) */}
            {hojeCalc.linhaDoTempo.length > 0 && (
              <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--color-border)' }}>
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                  Evolução diária até {formatarDataBR(hojeCalc.dataFimHorizonte)}
                </p>
                <div className="space-y-1.5">
                  {hojeCalc.linhaDoTempo.map((pt) => (
                    <div
                      key={pt.data}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2 rounded-lg"
                      style={{ backgroundColor: 'var(--color-surface-subtle)' }}
                    >
                      <div>
                        <strong className="tabular-nums">{formatarDataBR(pt.data)}</strong>
                        {pt.eventos.length > 0 && (
                          <span className="ml-2" style={{ color: 'var(--color-text-secondary)' }}>
                            {pt.eventos.map((e) => e.titulo).join(', ')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        {pt.saidasCentavos > 0 && (
                          <span style={{ color: 'var(--color-danger)' }}>
                            −{formatBRL(pt.saidasCentavos)}
                          </span>
                        )}
                        {pt.entradasCentavos > 0 && (
                          <span style={{ color: 'var(--color-success)' }}>
                            +{formatBRL(pt.entradasCentavos)}
                          </span>
                        )}
                        <strong
                          style={{
                            color:
                              pt.saldoMinimoNoDiaCentavos < 0
                                ? 'var(--color-danger)'
                                : 'var(--color-text)',
                          }}
                        >
                          Saldo: <MoneyText value={pt.saldoFimDoDiaCentavos} />
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Items Missing Dates */}
          <Card padding="lg" className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5" style={{ color: 'var(--color-warning)' }} />
                <h2 className="font-display font-bold text-base">Contas e faturas sem data</h2>
              </div>
              <Badge variant={hojeCalc.eventosSemData.length > 0 ? 'atencao' : 'positivo'}>
                {hojeCalc.eventosSemData.length} item(ns)
              </Badge>
            </div>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Enquanto faltarem vencimentos, o total do mês pode fechar no azul e faltar saldo no dia do pagamento.
            </p>

            {hojeCalc.eventosSemData.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--color-success)' }}>
                Todas as contas e faturas do horizonte têm data definida.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {hojeCalc.eventosSemData.map((ev) => (
                  <li
                    key={ev.id}
                    className="surface-subtle p-3 flex items-center justify-between gap-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{ev.titulo}</p>
                      <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        <MoneyText value={ev.valorCentavos} /> • Data a informar
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (ev.cartaoId) {
                          setRota('cartoes');
                        } else if (ev.movimentoId) {
                          const mov = estado.movimentos.find((m) => m.id === ev.movimentoId);
                          if (mov) {
                            setMovEditarData(mov);
                            setNovaData(estado.dataReferenciaHoje);
                          }
                        }
                      }}
                      className="btn-base btn-sm btn-secondary shrink-0"
                    >
                      Informar data
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : (
        /* Full Filterable Statement */
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display font-bold text-base">Extrato completo de movimentações</h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={buscaGlobal}
                onChange={(e) => setBuscaGlobal(e.target.value)}
                placeholder="Buscar no extrato..."
                aria-label="Buscar movimentações no extrato"
                className="input-field min-h-[36px] text-xs w-full sm:w-48"
              />
              {estado.contas.length > 1 && (
                <select
                  aria-label="Filtrar por conta"
                  value={filtroContaId}
                  onChange={(e) => setFiltroContaId(e.target.value)}
                  className="input-field min-h-[36px] text-xs w-auto py-1"
                >
                  <option value="todas">Todas as contas</option>
                  {estado.contas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex flex-wrap gap-1.5">
                {(['todos', 'confirmado', 'previsto'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFiltroEstado(st)}
                    className="btn-base btn-sm"
                    style={{
                      backgroundColor:
                        filtroEstado === st ? 'var(--color-primary)' : 'var(--color-surface-muted)',
                      color: filtroEstado === st ? 'var(--color-on-primary)' : 'var(--color-text)',
                    }}
                  >
                    {st === 'todos' ? 'Todos' : st === 'confirmado' ? 'Realizados' : 'Previstos'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {movimentosFiltrados.length === 0 ? (
            <EmptyState
              icon={<Calendar className="w-6 h-6" />}
              title="Nenhuma movimentação encontrada"
              description="Ajuste o filtro ou clique em Registrar para incluir um lançamento."
            />
          ) : (
            <>
              {/* Mobile-native card list (< md: zero horizontal scroll!) */}
              <div className="md:hidden space-y-2.5">
                {movimentosFiltrados.map((m) => {
                  const val =
                    m.estado === 'confirmado'
                      ? (m.valorRealizadoCentavos ?? m.valorPrevistoCentavos)
                      : m.valorPrevistoCentavos;
                  const assinado =
                    m.tipo === 'saida' || m.tipo === 'transferencia_saida' ? -val : val;
                  return (
                    <div key={m.id} className="surface-subtle p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-sm leading-snug">{m.descricao}</p>
                          <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                            {formatarDataBR(m.dataPagamento ?? m.dataVencimento ?? m.dataOcorrencia)} •{' '}
                            {m.meioPagamento.toUpperCase()}
                          </p>
                        </div>
                        <span className="font-display font-bold text-base shrink-0">
                          <MoneyText value={assinado} showSign colorize />
                        </span>
                      </div>
                      <div
                        className="flex items-center justify-between gap-2 pt-2 border-t"
                        style={{ borderColor: 'var(--color-border)' }}
                      >
                        <Badge variant={m.estado === 'confirmado' ? 'realizado' : 'projetado'}>
                          {m.estado === 'confirmado' ? 'Realizado' : 'Previsto'}
                        </Badge>
                        <div className="inline-flex items-center gap-1.5">
                          {m.estado === 'previsto' && (
                            <button
                              type="button"
                              onClick={() => abrirConfirmacao(m)}
                              className="btn-base btn-sm btn-primary"
                            >
                              <Check className="w-3.5 h-3.5" /> Confirmar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setMovEditarData(m);
                              setNovaData(
                                m.dataPagamento ??
                                  m.dataVencimento ??
                                  m.dataOcorrencia ??
                                  estado.dataReferenciaHoje,
                              );
                            }}
                            aria-label={`Editar data de ${m.descricao}`}
                            className="btn-base btn-sm btn-secondary"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setMovExcluir(m)}
                            aria-label={`Excluir ${m.descricao}`}
                            className="btn-base btn-sm btn-ghost"
                            style={{ color: 'var(--color-danger)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop statement table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                <thead>
                  <tr
                    className="border-b text-left text-xs uppercase tracking-wide"
                    style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                  >
                    <th className="py-2 pr-3">Data</th>
                    <th className="py-2 px-2">Descrição</th>
                    <th className="py-2 px-2">Status</th>
                    <th className="py-2 px-2 text-right">Valor</th>
                    <th className="py-2 pl-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {movimentosFiltrados.map((m) => {
                    const val =
                      m.estado === 'confirmado'
                        ? (m.valorRealizadoCentavos ?? m.valorPrevistoCentavos)
                        : m.valorPrevistoCentavos;
                    const assinado =
                      m.tipo === 'saida' || m.tipo === 'transferencia_saida' ? -val : val;
                    return (
                      <tr
                        key={m.id}
                        className="border-b"
                        style={{ borderColor: 'var(--color-border)' }}
                      >
                        <td className="py-3 pr-3 whitespace-nowrap text-xs">
                          {formatarDataBR(m.dataPagamento ?? m.dataVencimento ?? m.dataOcorrencia)}
                        </td>
                        <td className="py-3 px-2">
                          <p className="font-medium">{m.descricao}</p>
                          <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                            Comp. {formatarCompetenciaBR(m.mesFinanciado, true)} • {m.meioPagamento.toUpperCase()}
                            {m.desvioCentavos !== 0 &&
                              ` • Desvio ${formatBRL(m.desvioCentavos, { mostrarSinal: true })}`}
                          </p>
                        </td>
                        <td className="py-3 px-2">
                          <Badge variant={m.estado === 'confirmado' ? 'realizado' : 'projetado'}>
                            {m.estado === 'confirmado' ? 'Realizado' : 'Previsto'}
                          </Badge>
                        </td>
                        <td className="py-3 px-2 text-right font-semibold whitespace-nowrap">
                          <MoneyText value={assinado} showSign colorize />
                        </td>
                        <td className="py-3 pl-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {m.estado === 'previsto' && (
                              <button
                                type="button"
                                onClick={() => abrirConfirmacao(m)}
                                aria-label={`Confirmar ${m.descricao}`}
                                className="btn-base btn-sm btn-primary"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setMovEditarData(m);
                                setNovaData(
                                  m.dataPagamento ??
                                    m.dataVencimento ??
                                    m.dataOcorrencia ??
                                    estado.dataReferenciaHoje,
                                );
                              }}
                              aria-label={`Editar data de ${m.descricao}`}
                              className="btn-base btn-sm btn-ghost"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setMovExcluir(m)}
                              aria-label={`Excluir ${m.descricao}`}
                              className="btn-base btn-sm btn-ghost"
                              style={{ color: 'var(--color-danger)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Card>
      )}

      {/* Modal: Confirm Predicted Event */}
      <Modal
        open={movConfirmar !== null}
        onClose={() => setMovConfirmar(null)}
        title="Confirmar realização"
        subtitle={
          movConfirmar
            ? `Previsto: ${formatBRL(movConfirmar.valorPrevistoCentavos)}. Se o valor real diferir, o desvio será registrado automaticamente.`
            : undefined
        }
      >
        <form onSubmit={handleConfirmarMov} className="space-y-4">
          <MoneyInput
            label="Valor efetivamente pago ou recebido"
            value={valorConfStr}
            onChange={(raw, c) => {
              setValorConfStr(raw);
              setValorConfCentavos(c);
            }}
            autoFocus
          />
          <div>
            <label htmlFor="conf-data" className="block text-sm font-medium mb-1">
              Data efetiva exibida pelo banco
            </label>
            <input
              id="conf-data"
              type="date"
              value={dataConf}
              onChange={(e) => setDataConf(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMovConfirmar(null)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Confirmar no extrato
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Date */}
      <Modal
        open={movEditarData !== null}
        onClose={() => setMovEditarData(null)}
        title="Atualizar data"
        subtitle={movEditarData?.descricao}
        maxWidth="sm"
      >
        <form onSubmit={handleSalvarData} className="space-y-4">
          <div>
            <label htmlFor="edit-data" className="block text-sm font-medium mb-1">
              Nova data
            </label>
            <input
              id="edit-data"
              type="date"
              value={novaData}
              onChange={(e) => setNovaData(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMovEditarData(null)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar data
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Transfer between own accounts */}
      <Modal
        open={modalTransf}
        onClose={() => setModalTransf(false)}
        title="Transferência entre contas próprias"
        subtitle="Movimenta origem e destino com vínculo único — não altera o patrimônio agregado nem conta como despesa."
      >
        <form onSubmit={handleTransferir} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tr-orig" className="block text-xs font-semibold mb-1">
                Conta de saída
              </label>
              <select
                id="tr-orig"
                value={origemId}
                onChange={(e) => setOrigemId(e.target.value)}
                className="input-field"
              >
                {estado.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="tr-dest" className="block text-xs font-semibold mb-1">
                Conta de destino
              </label>
              <select
                id="tr-dest"
                value={destinoId}
                onChange={(e) => setDestinoId(e.target.value)}
                className="input-field"
              >
                {estado.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <MoneyInput
            label="Valor a transferir"
            value={valorTransfStr}
            onChange={(raw, c) => {
              setValorTransfStr(raw);
              setValorTransfCentavos(c);
            }}
          />
          <div>
            <label htmlFor="tr-data" className="block text-xs font-semibold mb-1">
              Data
            </label>
            <input
              id="tr-data"
              type="date"
              value={dataTransf}
              onChange={(e) => setDataTransf(e.target.value)}
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalTransf(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary" disabled={origemId === destinoId}>
              Confirmar transferência
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Pending Bank Charges */}
      <Modal
        open={modalEncargos}
        onClose={() => setModalEncargos(false)}
        title="Confirmar encargos pendentes da conta"
        subtitle="Informe o valor de juros e IOF ainda a debitar (ou R$ 0,00 se não houver cobrança pendente)."
        maxWidth="sm"
      >
        <form onSubmit={handleSalvarEncargos} className="space-y-4">
          <MoneyInput
            label="Encargos pendentes (R$)"
            value={encargosStr}
            onChange={(raw, c) => {
              setEncargosStr(raw);
              setEncargosCentavos(c);
            }}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalEncargos(false)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Habitual Salary & Help Days */}
      <Modal
        open={modalDatasRenda}
        onClose={() => setModalDatasRenda(false)}
        title="Datas habituais de crédito"
        subtitle="Informar o dia habitual do salário ajuda a calcular o horizonte diário nos próximos meses."
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const dSal = diaSalInput ? Math.max(1, Math.min(31, Number(diaSalInput))) : null;
            const dAjuda = diaAjudaInput ? Math.max(1, Math.min(31, Number(diaAjudaInput))) : null;
            await atualizarEstado(
              (atual) => ({
                ...atual,
                folha: atual.folha ? { ...atual.folha, diaHabitualCredito: dSal } : atual.folha,
                ajudaMensal: atual.ajudaMensal
                  ? { ...atual.ajudaMensal, diaCredito: dAjuda }
                  : atual.ajudaMensal,
              }),
              {
                toast: { tipo: 'sucesso', titulo: 'Datas habituais atualizadas' },
              },
            );
            setModalDatasRenda(false);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="dh-sal" className="block text-sm font-medium mb-1">
              Dia habitual do salário (1 a 31)
            </label>
            <input
              id="dh-sal"
              type="number"
              min={1}
              max={31}
              value={diaSalInput}
              onChange={(e) => setDiaSalInput(e.target.value)}
              placeholder="Ex.: 29 ou 5"
              className="input-field"
            />
          </div>
          {estado.ajudaMensal && (
            <div>
              <label htmlFor="dh-ajuda" className="block text-sm font-medium mb-1">
                Dia previsto da ajuda mensal (opcional)
              </label>
              <input
                id="dh-ajuda"
                type="number"
                min={1}
                max={31}
                value={diaAjudaInput}
                onChange={(e) => setDiaAjudaInput(e.target.value)}
                placeholder="Ex.: 10"
                className="input-field"
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalDatasRenda(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              Salvar datas
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Confirmation (error prevention) */}
      <Modal
        open={movExcluir !== null}
        onClose={() => setMovExcluir(null)}
        title="Confirmar exclusão do lançamento"
        subtitle="Você ainda poderá desfazer logo após excluir."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm">
            Deseja remover <strong>{movExcluir?.descricao}</strong>?
            {movExcluir?.faturaVinculo &&
              ' Como este lançamento paga uma fatura, o saldo pendente da fatura voltará a ficar em aberto.'}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMovExcluir(null)} className="btn-base btn-secondary">
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!movExcluir) return;
                await atualizarEstado(
                  (atual) => cancelarOuExcluirMovimento(atual, movExcluir.id),
                  {
                    permitirDesfazer: true,
                    toast: {
                      tipo: 'info',
                      titulo: 'Movimento excluído',
                      descricao: `${movExcluir.descricao} foi removido.`,
                    },
                  },
                );
                setMovExcluir(null);
              }}
              className="btn-base btn-danger"
            >
              Excluir
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
