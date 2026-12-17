import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  Clock,
  Edit3,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
  calcularVirada,
} from '../domain/cashflow';
import {
  adicionarContaBancaria,
  cancelarOuExcluirMovimento,
  confirmarMovimentoPrevisto,
  debitarEncargosPendentesNoExtrato,
  editarContaBancaria,
  editarMovimentoCaixa,
  excluirContaBancaria,
  transferirEntreContas,
} from '../domain/actions';
import { formatarCompetenciaBR, formatarDataBR } from '../domain/date';
import { centavosParaInput, formatBRL } from '../domain/money';
import type { Centavos, Conta, MovimentoCaixa } from '../domain/types';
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
import { Weekly13ForecastPanel } from '../components/cashflow/Weekly13ForecastPanel';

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
    subAbaAlvo,
    consumirSubAbaAlvo,
    privacidade,
  } = useApp();
  const modoAssistente = estado.planejamento.modoRecuperacaoAtivo;
  const qtdContasOperacionais = useMemo(
    () => estado.contas.filter((c) => c.incluirNoCaixaOperacional).length,
    [estado.contas],
  );

  const [aba, setAba] = useState<'calendario' | 'semanas13' | 'extrato'>('calendario');

  useEffect(() => {
    if (!subAbaAlvo) return;
    if (subAbaAlvo === 'semanas13' || subAbaAlvo === 'extrato' || subAbaAlvo === 'calendario') {
      setAba(subAbaAlvo);
      consumirSubAbaAlvo();
    }
  }, [subAbaAlvo, consumirSubAbaAlvo]);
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

  // Full Edit Movement Modal (description, value, date, essential)
  const [movEditar, setMovEditar] = useState<MovimentoCaixa | null>(null);
  const [edDesc, setEdDesc] = useState('');
  const [edValStr, setEdValStr] = useState('');
  const [edValC, setEdValC] = useState<Centavos | null>(null);
  const [edData, setEdData] = useState('');
  const [edEssencial, setEdEssencial] = useState(false);

  // Manage Bank Accounts Modal (Add / Edit / Delete accounts!)
  const [modalContas, setModalContas] = useState(false);
  const [contaEditando, setContaEditando] = useState<Conta | null>(null);
  const [contaNome, setContaNome] = useState('');
  const [contaSaldoStr, setContaSaldoStr] = useState('0,00');
  const [contaSaldoC, setContaSaldoC] = useState<Centavos | null>(0);
  const [contaOperacional, setContaOperacional] = useState(true);
  const [contaExcluir, setContaExcluir] = useState<Conta | null>(null);

  const abrirEditarMovimento = (m: MovimentoCaixa) => {
    setMovEditar(m);
    setEdDesc(m.descricao);
    const val =
      m.estado === 'confirmado'
        ? (m.valorRealizadoCentavos ?? m.valorPrevistoCentavos)
        : m.valorPrevistoCentavos;
    setEdValStr(centavosParaInput(val));
    setEdValC(val);
    setEdData(m.dataPagamento ?? m.dataVencimento ?? m.dataOcorrencia ?? '');
    setEdEssencial(Boolean(m.essencial));
  };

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
      (atual) => {
        const contasOp = atual.contas.filter((c) => c.incluirNoCaixaOperacional);
        const alvo =
          contasOp.find((c) => c.encargosPendentesCentavos === null) ??
          contasOp.find((c) => (c.encargosPendentesCentavos ?? 0) > 0) ??
          contasOp[0];
        if (!alvo) return atual;
        return {
          ...atual,
          contas: atual.contas.map((c) =>
            c.id === alvo.id ? { ...c, encargosPendentesCentavos: encargosCentavos } : c,
          ),
        };
      },
      {
        toast: {
          tipo: 'sucesso',
          titulo: 'Encargos pendentes atualizados',
          descricao: `Registrado ${formatBRL(encargosCentavos, { privacidade })} para conferência.`,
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
            contaId:
              atual.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
              atual.contas[0]?.id ??
              'principal',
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
          className="flex overflow-x-auto no-scrollbar p-1 rounded-xl gap-1"
          style={{ backgroundColor: 'var(--color-surface-muted)' }}
          role="tablist"
          aria-label="Visualizações de contas e calendário"
        >
          <button
            type="button"
            role="tab"
            aria-selected={aba === 'calendario'}
            onClick={() => setAba('calendario')}
            className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors"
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
            aria-selected={aba === 'semanas13'}
            onClick={() => setAba('semanas13')}
            className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors"
            style={{
              backgroundColor: aba === 'semanas13' ? 'var(--color-surface)' : 'transparent',
              color: aba === 'semanas13' ? 'var(--color-text)' : 'var(--color-text-secondary)',
            }}
          >
            Previsão 13 semanas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === 'extrato'}
            onClick={() => setAba('extrato')}
            className="min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors"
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
              setContaEditando(null);
              setContaNome('');
              setContaSaldoStr('0,00');
              setContaSaldoC(0);
              setContaOperacional(true);
              setModalContas(true);
            }}
            className="btn-base btn-sm btn-secondary"
          >
            <Wallet className="w-4 h-4" />
            Contas bancárias ({estado.contas.length})
          </button>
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
                const orig =
                  estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
                  estado.contas[0]?.id ??
                  'principal';
                const dest =
                  estado.contas.find((c) => !c.incluirNoCaixaOperacional && c.id !== orig)?.id ??
                  estado.contas.find((c) => c.id !== orig)?.id ??
                  orig;
                setOrigemId(orig);
                setDestinoId(dest);
                setValorTransfStr('');
                setValorTransfCentavos(null);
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
                        (atual) => {
                          const contaAlvo =
                            atual.contas.find(
                              (c) =>
                                c.incluirNoCaixaOperacional &&
                                (c.encargosPendentesCentavos ?? 0) > 0,
                            ) ?? atual.contas.find((c) => c.incluirNoCaixaOperacional);
                          return debitarEncargosPendentesNoExtrato(
                            atual,
                            contaAlvo?.id ?? 'principal',
                            atual.dataReferenciaHoje,
                          );
                        },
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

      {aba === 'calendario' && (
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
                          onClick={() => abrirEditarMovimento(m)}
                          className="btn-base btn-sm btn-secondary"
                          title="Editar valor, nome ou data"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirConfirmacao(m)}
                          className="btn-base btn-sm btn-primary"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Confirmar
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir ${m.descricao}`}
                          onClick={() => setMovExcluir(m)}
                          className="btn-base btn-sm btn-ghost"
                          style={{ color: 'var(--color-danger)' }}
                          title="Excluir este valor previsto"
                        >
                          <Trash2 className="w-4 h-4" />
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
                            −{formatBRL(pt.saidasCentavos, { privacidade })}
                          </span>
                        )}
                        {pt.entradasCentavos > 0 && (
                          <span style={{ color: 'var(--color-success)' }}>
                            +{formatBRL(pt.entradasCentavos, { privacidade })}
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
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (ev.cartaoId) {
                            setRota('cartoes');
                          } else if (ev.movimentoId) {
                            const mov = estado.movimentos.find((m) => m.id === ev.movimentoId);
                            if (mov) abrirEditarMovimento(mov);
                          }
                        }}
                        className="btn-base btn-sm btn-secondary shrink-0"
                      >
                        {ev.cartaoId ? 'Informar data' : 'Editar'}
                      </button>
                      {ev.movimentoId && (
                        <button
                          type="button"
                          aria-label={`Excluir ${ev.titulo}`}
                          onClick={() => {
                            const mov = estado.movimentos.find((m) => m.id === ev.movimentoId);
                            if (mov) setMovExcluir(mov);
                          }}
                          className="btn-base btn-sm btn-ghost shrink-0"
                          style={{ color: 'var(--color-danger)' }}
                          title="Excluir esta conta"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      {aba === 'semanas13' && <Weekly13ForecastPanel />}

      {aba === 'extrato' && (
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
                            onClick={() => abrirEditarMovimento(m)}
                            aria-label={`Editar ${m.descricao}`}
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
                              ` • Desvio ${formatBRL(m.desvioCentavos, { privacidade, mostrarSinal: true })}`}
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
                              onClick={() => abrirEditarMovimento(m)}
                              aria-label={`Editar ${m.descricao}`}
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
            ? `Previsto: ${formatBRL(movConfirmar.valorPrevistoCentavos, { privacidade })}. Se o valor real diferir, o desvio será registrado automaticamente.`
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
            const parseDia = (s: string) => {
              const n = Number(s);
              return s.trim() && Number.isInteger(n) && n >= 1 ? Math.min(31, n) : null;
            };
            const dSal = parseDia(diaSalInput);
            const dAjuda = parseDia(diaAjudaInput);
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
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              enterKeyHint="done"
              value={diaSalInput}
              onChange={(e) => setDiaSalInput(e.target.value.replace(/\D/g, '').slice(0, 2))}
              placeholder="Ex.: 29 ou 5"
              className="input-field tabular-nums"
            />
          </div>
          {estado.ajudaMensal && (
            <div>
              <label htmlFor="dh-ajuda" className="block text-sm font-medium mb-1">
                Dia previsto da ajuda mensal (opcional)
              </label>
              <input
                id="dh-ajuda"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                enterKeyHint="done"
                value={diaAjudaInput}
                onChange={(e) => setDiaAjudaInput(e.target.value.replace(/\D/g, '').slice(0, 2))}
                placeholder="Ex.: 10"
                className="input-field tabular-nums"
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

      {/* Modal: Edit Movement (Description, Value, Date, Essential) */}
      <Modal
        open={movEditar !== null}
        onClose={() => setMovEditar(null)}
        title="Editar lançamento ou previsão"
        subtitle={movEditar ? movEditar.descricao : ''}
        maxWidth="sm"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!movEditar || edValC === null || edValC < 0) return;
            await atualizarEstado(
              (atual) =>
                editarMovimentoCaixa(atual, movEditar.id, {
                  descricao: edDesc,
                  valorCentavos: edValC,
                  data: edData || null,
                  essencial: edEssencial,
                }),
              {
                permitirDesfazer: true,
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Lançamento atualizado',
                  descricao: `${edDesc.trim() || movEditar.descricao}: ${formatBRL(edValC)}.`,
                },
              },
            );
            setMovEditar(null);
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="ed-mov-desc" className="block text-sm font-medium mb-1">
              Descrição
            </label>
            <input
              id="ed-mov-desc"
              type="text"
              value={edDesc}
              onChange={(e) => setEdDesc(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <MoneyInput
            label="Valor (R$)"
            value={edValStr}
            onChange={(raw, c) => {
              setEdValStr(raw);
              setEdValC(c);
            }}
          />
          <div>
            <label htmlFor="ed-mov-data" className="block text-sm font-medium mb-1">
              Data (opcional)
            </label>
            <input
              id="ed-mov-data"
              type="date"
              value={edData}
              onChange={(e) => setEdData(e.target.value)}
              className="input-field"
            />
          </div>
          {movEditar?.tipo === 'saida' && (
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={edEssencial}
                onChange={(e) => setEdEssencial(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)]"
              />
              Marcar como conta essencial (moradia, luz, água, remédio etc.)
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
            <button
              type="button"
              onClick={() => {
                const alvo = movEditar;
                setMovEditar(null);
                if (alvo) setMovExcluir(alvo);
              }}
              className="btn-base btn-sm btn-danger"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMovEditar(null)}
                className="btn-base btn-secondary"
              >
                Cancelar
              </button>
              <button type="submit" className="btn-base btn-primary">
                Salvar alterações
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal: Manage Bank Accounts (Add, Edit initial balance, Delete account!) */}
      <Modal
        open={modalContas}
        onClose={() => {
          setModalContas(false);
          setContaEditando(null);
        }}
        title="Gerenciar contas bancárias"
        subtitle="Edite o saldo inicial, adicione outra conta ou remova contas que você não usa mais."
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {estado.contas.map((c) => {
              const saldoAtual = saldos.porConta[c.id] ?? c.saldoInicialSemLimiteCentavos;
              return (
                <div
                  key={c.id}
                  className="surface-subtle p-3 rounded-xl flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="truncate">{c.nome}</strong>
                      <Badge variant={c.incluirNoCaixaOperacional ? 'info' : 'positivo'}>
                        {c.incluirNoCaixaOperacional ? 'Dia a dia' : 'Reserva separada'}
                      </Badge>
                    </div>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                      Saldo atual: <strong><MoneyText value={saldoAtual} colorize /></strong> •
                      Saldo inicial: <MoneyText value={c.saldoInicialSemLimiteCentavos} />
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setContaEditando(c);
                        setContaNome(c.nome);
                        setContaSaldoStr(centavosParaInput(c.saldoInicialSemLimiteCentavos));
                        setContaSaldoC(c.saldoInicialSemLimiteCentavos);
                        setContaOperacional(c.incluirNoCaixaOperacional);
                      }}
                      className="btn-base btn-sm btn-secondary"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    {estado.contas.length > 1 &&
                      !(c.incluirNoCaixaOperacional && qtdContasOperacionais <= 1) && (
                        <button
                          type="button"
                          aria-label={`Excluir conta ${c.nome}`}
                          onClick={() => setContaExcluir(c)}
                          className="btn-base btn-sm btn-ghost"
                          style={{ color: 'var(--color-danger)' }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!contaNome.trim() || contaSaldoC === null) return;
              if (contaEditando) {
                await atualizarEstado(
                  (atual) =>
                    editarContaBancaria(atual, contaEditando.id, {
                      nome: contaNome,
                      saldoInicialSemLimiteCentavos: contaSaldoC,
                      incluirNoCaixaOperacional: contaOperacional,
                      encargosPendentesCentavos: contaEditando.encargosPendentesCentavos,
                    }),
                  {
                    permitirDesfazer: true,
                    toast: { tipo: 'sucesso', titulo: `Conta "${contaNome.trim()}" atualizada` },
                  },
                );
                setContaEditando(null);
              } else {
                await atualizarEstado(
                  (atual) =>
                    adicionarContaBancaria(atual, {
                      nome: contaNome,
                      tipo: contaOperacional ? 'corrente' : 'reserva',
                      saldoInicialSemLimiteCentavos: contaSaldoC,
                      incluirNoCaixaOperacional: contaOperacional,
                      encargosPendentesCentavos: contaSaldoC < 0 ? null : 0,
                    }),
                  {
                    permitirDesfazer: true,
                    toast: { tipo: 'sucesso', titulo: `Conta "${contaNome.trim()}" adicionada` },
                  },
                );
              }
              setContaNome('');
              setContaSaldoStr('0,00');
              setContaSaldoC(0);
              setContaOperacional(true);
            }}
            className="surface-subtle p-4 rounded-2xl space-y-3"
          >
            <p className="text-sm font-bold">
              {contaEditando ? `Editando: ${contaEditando.nome}` : 'Adicionar nova conta bancária'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="acc-nome" className="block text-xs font-semibold mb-1">
                  Nome da conta
                </label>
                <input
                  id="acc-nome"
                  type="text"
                  value={contaNome}
                  onChange={(e) => setContaNome(e.target.value)}
                  placeholder="Ex.: Conta Secundária"
                  className="input-field"
                  required
                />
              </div>
              <MoneyInput
                label="Saldo inicial sem limite"
                value={contaSaldoStr}
                onChange={(raw, c) => {
                  setContaSaldoStr(raw);
                  setContaSaldoC(c);
                }}
                allowNegative
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={contaOperacional}
                disabled={
                  Boolean(contaEditando?.incluirNoCaixaOperacional) && qtdContasOperacionais <= 1
                }
                onChange={(e) => setContaOperacional(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)]"
              />
              {Boolean(contaEditando?.incluirNoCaixaOperacional) && qtdContasOperacionais <= 1
                ? 'Conta principal do dia a dia (adicione outra conta corrente antes de alterar este tipo)'
                : 'Incluir no dinheiro disponível do dia a dia (desmarque se for reserva separada)'}
            </label>
            <div className="flex justify-end gap-2">
              {contaEditando && (
                <button
                  type="button"
                  onClick={() => {
                    setContaEditando(null);
                    setContaNome('');
                    setContaSaldoStr('0,00');
                    setContaSaldoC(0);
                  }}
                  className="btn-base btn-sm btn-secondary"
                >
                  Cancelar edição
                </button>
              )}
              <button type="submit" className="btn-base btn-sm btn-primary">
                {contaEditando ? 'Salvar conta' : 'Adicionar conta'}
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Modal: Confirm Delete Bank Account */}
      <Modal
        open={contaExcluir !== null}
        onClose={() => setContaExcluir(null)}
        title="Excluir conta bancária"
        subtitle="Você pode desfazer logo após excluir."
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-sm">
            Deseja excluir a conta <strong>{contaExcluir?.nome}</strong> e os lançamentos vinculados
            apenas a ela?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setContaExcluir(null)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!contaExcluir) return;
                const removidaId = contaExcluir.id;
                await atualizarEstado((atual) => excluirContaBancaria(atual, removidaId), {
                  permitirDesfazer: true,
                  toast: { tipo: 'info', titulo: `Conta "${contaExcluir.nome}" excluída` },
                });
                if (filtroContaId === removidaId) setFiltroContaId('todas');
                setContaExcluir(null);
              }}
              className="btn-base btn-danger"
            >
              Excluir conta
            </button>
          </div>
        </div>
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
