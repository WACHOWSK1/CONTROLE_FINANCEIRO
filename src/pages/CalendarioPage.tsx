import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Edit3,
  Plus,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularDataCreditoSalarioCompetencia,
  calcularProspeccaoCompetencia,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
  calcularVirada,
} from '../domain/cashflow';
import {
  adicionarContaBancaria,
  atualizarCicloSalarioEPrimeiroMes,
  cancelarOuExcluirMovimento,
  confirmarMovimentoPrevisto,
  debitarEncargosPendentesNoExtrato,
  editarContaBancaria,
  editarMovimentoCaixa,
  excluirContaBancaria,
  transferirEntreContas,
} from '../domain/actions';
import {
  adicionarMeses,
  compararCompetencias,
  extrairCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
  resolverDiaNoMes,
} from '../domain/date';
import { centavosParaInput, formatBRL } from '../domain/money';
import type { Centavos, Conta, DataCivil, MovimentoCaixa } from '../domain/types';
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
    navegarPara,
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
  const [mesAtualJaPagoInput, setMesAtualJaPagoInput] = useState(() =>
    Boolean(
      estado.folha &&
        compararCompetencias(
          estado.folha.primeiroMesFinanciado,
          extrairCompetencia(estado.dataReferenciaHoje),
        ) > 0,
    ),
  );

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

  const compHoje = extrairCompetencia(estado.dataReferenciaHoje);
  const compProximoMes = adicionarMeses(compHoje, 1);
  const visualizandoMesAtual = competenciaSelecionada === compHoje;
  const mesAtualJaPagoAtivo = Boolean(
    estado.folha && compararCompetencias(estado.folha.primeiroMesFinanciado, compHoje) > 0,
  );
  const precisaAjustarMesAtualPago =
    saldos.saldoOperacionalRealCentavos >= 0 &&
    hojeCalc.menorSaldoProjetadoCentavos < 0 &&
    hojeCalc.orcamentoEssencialRestanteCentavos > 0 &&
    Boolean(estado.folha && estado.folha.primeiroMesFinanciado === compHoje);

  const prospeccaoMes = useMemo(
    () => calcularProspeccaoCompetencia(estado, competenciaSelecionada),
    [estado, competenciaSelecionada],
  );
  const previsaoMesSelecionado = prospeccaoMes.mes;

  // Derive the exact competence funded by the next expected salary credit (prevents showing old primeiroMesFinanciado!)
  const compProximoSalarioFinanciado = useMemo(() => {
    if (!estado.folha || !hojeCalc.proximaEntradaSalarialData) {
      return virada.primeiroMesFinanciado;
    }
    const dt = hojeCalc.proximaEntradaSalarialData;
    const movMatch = estado.movimentos.find(
      (m) =>
        m.estado === 'previsto' &&
        m.tipo === 'entrada' &&
        m.meioPagamento === 'folha' &&
        m.dataOcorrencia === dt,
    );
    if (movMatch) return movMatch.mesFinanciado;
    const salarioCaiNoMesAnterior = Boolean(
      estado.folha.dataPrimeiroCreditoPrevisto &&
        compararCompetencias(
          extrairCompetencia(estado.folha.dataPrimeiroCreditoPrevisto),
          estado.folha.primeiroMesFinanciado,
        ) < 0,
    );
    return salarioCaiNoMesAnterior
      ? adicionarMeses(extrairCompetencia(dt), 1)
      : extrairCompetencia(dt);
  }, [estado.folha, estado.movimentos, hojeCalc.proximaEntradaSalarialData, virada.primeiroMesFinanciado]);

  // Unified competence-aware timeline for the selected month (< dez/2026 | jan/2027 >)
  interface ItemAgendaMes {
    id: string;
    data: DataCivil | null;
    titulo: string;
    subtitulo: string;
    valorAssinadoCentavos: Centavos;
    badge: string;
    badgeVariant: 'projetado' | 'estimativa' | 'positivo' | 'atencao' | 'neutro' | 'info';
    kind: 'movimento' | 'salario' | 'ajuda' | 'fatura' | 'categoria' | 'provisao';
    movimento?: MovimentoCaixa;
    cartaoId?: string;
    jaPaga?: boolean;
  }

  const { agendaMesSelecionado, categoriasSemDiaNoMes, faturasSemDataNoMes } = useMemo(() => {
    const itens: ItemAgendaMes[] = [];
    const semDiaCats: Array<{
      id: string;
      nome: string;
      valorCentavos: Centavos;
      essencial: boolean;
    }> = [];
    const semDataFats: Array<{
      id: string;
      titulo: string;
      valorCentavos: Centavos;
      cartaoId: string;
    }> = [];

    // 1. Predicted cash movements belonging to the selected competence (either financed or occurring in it)
    const chavesMovNoMes = new Set<string>();
    for (const m of estado.movimentos) {
      if (m.estado === 'cancelado') continue;
      if (m.chaveOcorrencia) chavesMovNoMes.add(m.chaveOcorrencia);
      if (m.estado !== 'previsto') continue;
      const dtMov = m.dataVencimento ?? m.dataOcorrencia;
      const compDt = dtMov ? extrairCompetencia(dtMov) : null;
      const pertenceAoMes =
        m.mesFinanciado === competenciaSelecionada ||
        compDt === competenciaSelecionada ||
        (visualizandoMesAtual && compDt !== null && compararCompetencias(compDt, compHoje) < 0);
      if (!pertenceAoMes) continue;

      const valorAssinado =
        m.tipo === 'saida' || m.tipo === 'transferencia_saida'
          ? -m.valorPrevistoCentavos
          : m.valorPrevistoCentavos;

      itens.push({
        id: `mov:${m.id}`,
        data: dtMov,
        titulo: m.descricao,
        subtitulo:
          m.mesFinanciado !== compDt && dtMov
            ? `Cai em ${formatarDataBR(dtMov)} • paga ${formatarCompetenciaBR(m.mesFinanciado, true)}`
            : dtMov
              ? `Data prevista: ${formatarDataBR(dtMov)}`
              : 'Data a informar',
        valorAssinadoCentavos: valorAssinado,
        badge: m.origem === 'estimativa' ? 'Estimativa' : 'Previsto',
        badgeVariant: m.origem === 'estimativa' ? 'estimativa' : 'projetado',
        kind: 'movimento',
        movimento: m,
      });
    }

    // 2. Planned monthly salary for the selected competence (when not already represented by a movement)
    if (
      estado.folha &&
      previsaoMesSelecionado.salarioConsideradoCentavos > 0 &&
      !chavesMovNoMes.has(`salario:${competenciaSelecionada}`)
    ) {
      const dtSal = calcularDataCreditoSalarioCompetencia(estado.folha, competenciaSelecionada);
      itens.push({
        id: `plan-sal:${competenciaSelecionada}`,
        data: dtSal,
        titulo: `Salário líquido (${formatarCompetenciaBR(competenciaSelecionada, true)})`,
        subtitulo: dtSal
          ? `Previsto para cair em ${formatarDataBR(dtSal)}`
          : 'Dia do salário não informado ainda',
        valorAssinadoCentavos: previsaoMesSelecionado.salarioConsideradoCentavos,
        badge: 'Salário previsto',
        badgeVariant: 'positivo',
        kind: 'salario',
      });
    }

    // 3. Planned monthly help for the selected competence
    if (
      estado.ajudaMensal &&
      previsaoMesSelecionado.ajudaConsideradaCentavos > 0 &&
      !chavesMovNoMes.has(`ajuda:${competenciaSelecionada}`)
    ) {
      const dtAj =
        estado.ajudaMensal.diaCredito !== null
          ? resolverDiaNoMes(competenciaSelecionada, estado.ajudaMensal.diaCredito)
          : null;
      itens.push({
        id: `plan-ajuda:${competenciaSelecionada}`,
        data: dtAj,
        titulo: 'Ajuda mensal prevista',
        subtitulo: dtAj ? `Previsto para ${formatarDataBR(dtAj)}` : 'Sem dia fixo informado',
        valorAssinadoCentavos: previsaoMesSelecionado.ajudaConsideradaCentavos,
        badge: 'Entrada mensal',
        badgeVariant: 'info',
        kind: 'ajuda',
      });
    }

    // 4. Credit card invoices due in the selected competence
    for (const fat of previsaoMesSelecionado.faturasDetalhe) {
      const pagaIntegralmente =
        fat.status === 'paga' || (fat.totalPagoCentavos > 0 && fat.saldoPendenteCentavos === 0);
      if (fat.totalSelecionadoCentavos <= 0 && !pagaIntegralmente && !fat.incompleta) continue;

      if (!fat.dataVencimento && !pagaIntegralmente) {
        semDataFats.push({
          id: `fat-sem-data:${fat.cartaoId}:${competenciaSelecionada}`,
          titulo: `Fatura ${fat.cartaoNome}`,
          valorCentavos: fat.saldoPendenteCentavos > 0 ? fat.saldoPendenteCentavos : fat.totalSelecionadoCentavos,
          cartaoId: fat.cartaoId,
        });
      }

      const valorExibido = pagaIntegralmente
        ? fat.totalPagoCentavos > 0
          ? fat.totalPagoCentavos
          : fat.totalSelecionadoCentavos
        : fat.saldoPendenteCentavos > 0
          ? fat.saldoPendenteCentavos
          : fat.totalSelecionadoCentavos;

      itens.push({
        id: `fat:${fat.cartaoId}:${competenciaSelecionada}`,
        data: fat.dataVencimento,
        titulo: `Fatura ${fat.cartaoNome}`,
        subtitulo: fat.dataVencimento
          ? `Vencimento: ${formatarDataBR(fat.dataVencimento)}${pagaIntegralmente ? ' • já paga' : fat.modoCalculo === 'media' ? ' • estimativa pela média' : ''}`
          : 'Vencimento a informar no cartão',
        valorAssinadoCentavos: -valorExibido,
        badge: pagaIntegralmente
          ? 'Paga'
          : fat.incompleta
            ? 'Falta valor'
            : fat.modoCalculo === 'fechada'
              ? 'Fechada'
              : fat.modoCalculo === 'media'
                ? 'Média'
                : 'Aberta',
        badgeVariant: pagaIntegralmente
          ? 'positivo'
          : fat.incompleta
            ? 'atencao'
            : fat.modoCalculo === 'media'
              ? 'estimativa'
              : 'projetado',
        kind: 'fatura',
        cartaoId: fat.cartaoId,
        jaPaga: pagaIntegralmente,
      });
    }

    // 5. Monthly categories still remaining for this competence (uses restanteCentavos to avoid duplicating scheduled/paid bills!)
    for (const catDet of previsaoMesSelecionado.categoriasDetalhe) {
      if (catDet.restanteCentavos <= 0) continue;
      const catObj = estado.categorias.find((c) => c.id === catDet.categoriaId);
      if (catObj && catObj.diaVencimento !== null) {
        const dtCat = resolverDiaNoMes(competenciaSelecionada, catObj.diaVencimento);
        itens.push({
          id: `cat:${catDet.categoriaId}:${competenciaSelecionada}`,
          data: dtCat,
          titulo: catDet.nome,
          subtitulo: `Vence dia ${catObj.diaVencimento} (${formatarDataBR(dtCat)}) • gasto mensal restante`,
          valorAssinadoCentavos: -catDet.restanteCentavos,
          badge: catDet.essencial ? 'Essencial' : 'Gasto mensal',
          badgeVariant: catDet.essencial ? 'info' : 'neutro',
          kind: 'categoria',
        });
      } else {
        semDiaCats.push({
          id: catDet.categoriaId,
          nome: catDet.nome,
          valorCentavos: catDet.restanteCentavos,
          essencial: catDet.essencial,
        });
      }
    }

    // 6. Annual provisions due in this competence
    for (const prov of estado.provisoes) {
      if (!prov.ativa || prov.liquidada) continue;
      const compProv = prov.dataVencimento
        ? extrairCompetencia(prov.dataVencimento)
        : prov.mesVencimento;
      if (compProv !== competenciaSelecionada) continue;
      const falta = Math.max(0, prov.custoEsperadoCentavos - prov.reservadoCentavos);
      itens.push({
        id: `prov:${prov.id}`,
        data: prov.dataVencimento,
        titulo: `Conta anual: ${prov.nome}`,
        subtitulo: prov.dataVencimento
          ? prov.reservadoCentavos > 0
            ? `Vence em ${formatarDataBR(prov.dataVencimento)} • já guardado: ${formatBRL(prov.reservadoCentavos, { privacidade })}`
            : `Vence em ${formatarDataBR(prov.dataVencimento)}`
          : prov.reservadoCentavos > 0
            ? `Prevista para ${formatarCompetenciaBR(competenciaSelecionada, true)} • já guardado: ${formatBRL(prov.reservadoCentavos, { privacidade })}`
            : `Prevista para ${formatarCompetenciaBR(competenciaSelecionada, true)}`,
        valorAssinadoCentavos: -(falta > 0 ? falta : prov.custoEsperadoCentavos),
        badge: 'Conta anual',
        badgeVariant: 'atencao',
        kind: 'provisao',
      });
    }

    itens.sort((a, b) => {
      const da = a.data ?? '9999-99-99';
      const db = b.data ?? '9999-99-99';
      if (da !== db) return da.localeCompare(db);
      return b.valorAssinadoCentavos - a.valorAssinadoCentavos;
    });

    return {
      agendaMesSelecionado: itens,
      categoriasSemDiaNoMes: semDiaCats,
      faturasSemDataNoMes: semDataFats,
    };
  }, [estado, competenciaSelecionada, previsaoMesSelecionado, privacidade, visualizandoMesAtual, compHoje]);

  const totalCategoriasSemDiaNoMes = useMemo(
    () => categoriasSemDiaNoMes.reduce((acc, c) => acc + c.valorCentavos, 0),
    [categoriasSemDiaNoMes],
  );
  const qtdSemDataExibida = visualizandoMesAtual
    ? hojeCalc.eventosSemData.length
    : faturasSemDataNoMes.length;
  const totalSaidasMesSelecionado =
    previsaoMesSelecionado.faturasCartoesPrevistasCentavos +
    previsaoMesSelecionado.despesasForaCartoesPrevistasCentavos +
    previsaoMesSelecionado.provisoesMesCentavos +
    previsaoMesSelecionado.extraAmortizacaoCentavos;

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
          saldos.saldoOperacionalRealCentavos < 0
            ? 'critico'
            : hojeCalc.menorSaldoProjetadoCentavos < 0 || hojeCalc.pendenciasBloqueantes.length > 0
              ? 'atencao'
              : 'positivo'
        }
        titulo={
          saldos.saldoOperacionalRealCentavos < 0
            ? `Sua conta está no negativo (${formatBRL(saldos.saldoOperacionalRealCentavos)}) hoje.`
            : precisaAjustarMesAtualPago
              ? `Você tem ${formatBRL(saldos.saldoOperacionalRealCentavos)} hoje, mas ${formatBRL(hojeCalc.orcamentoEssencialRestanteCentavos)} de gastos de ${formatarCompetenciaBR(compHoje, true)} ainda estão sendo descontados.`
              : hojeCalc.menorSaldoProjetadoCentavos < 0
                ? `Você tem ${formatBRL(saldos.saldoOperacionalRealCentavos)} hoje, mas contas antes do próximo salário deixam o saldo em ${formatBRL(hojeCalc.menorSaldoProjetadoCentavos)}.`
                : hojeCalc.pendenciasBloqueantes.length > 0
                  ? `Faltam ${hojeCalc.pendenciasBloqueantes.length} informação(ões) para completar o calendário.`
                  : `Você tem ${formatBRL(saldos.saldoOperacionalRealCentavos)} hoje e está tranquilo até o próximo salário.`
        }
        resumo={
          precisaAjustarMesAtualPago
            ? `Se você já pagou as contas de ${formatarCompetenciaBR(compHoje)} e só vai pagar novas contas em ${formatarCompetenciaBR(compProximoMes)}, toque no aviso abaixo para avisar o aplicativo em 1 clique.`
            : `Use as setas do mês no topo (${formatarCompetenciaBR(competenciaSelecionada, true)}) para ver entradas, faturas e gastos previstos de cada mês.`
        }
        dicaEvitar={
          saldos.saldoOperacionalRealCentavos < 0
            ? 'Evite considerar o limite do cheque especial como dinheiro disponível.'
            : 'Só clique em "Confirmar" em um pagamento ou salário depois que ele aparecer no extrato real do banco.'
        }
        acaoPrincipal={
          precisaAjustarMesAtualPago
            ? {
                rotulo: `Já paguei ${formatarCompetenciaBR(compHoje, true)}`,
                onClick: () =>
                  void atualizarEstado(
                    (atual) =>
                      atualizarCicloSalarioEPrimeiroMes(atual, { mesAtualJaPago: true }),
                    {
                      permitirDesfazer: true,
                      toast: {
                        tipo: 'sucesso',
                        titulo: `Contas de ${formatarCompetenciaBR(compHoje, true)} marcadas como já pagas`,
                        descricao: `Seu saldo atual ficou livre e o próximo salário agora cobre ${formatarCompetenciaBR(compProximoMes, true)}.`,
                      },
                    },
                  ),
              }
            : hojeCalc.pendenciasBloqueantes.length > 0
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
          precisaAjustarMesAtualPago
            ? {
                rotulo: 'Editar gastos mensais',
                onClick: () => navegarPara('plano', 'envelopes'),
              }
            : hojeCalc.pendenciasBloqueantes.length > 0
              ? {
                  rotulo: 'Anotar gasto agora',
                  onClick: () => abrirRegistroRapido('saida'),
                }
              : {
                  rotulo: 'Editar gastos mensais',
                  onClick: () => navegarPara('plano', 'envelopes'),
                }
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
          {(estado.folha !== null || estado.ajudaMensal !== null) && (
            <button
              type="button"
              onClick={() => {
                setDiaSalInput(estado.folha?.diaHabitualCredito?.toString() ?? '');
                setDiaAjudaInput(estado.ajudaMensal?.diaCredito?.toString() ?? '');
                setMesAtualJaPagoInput(mesAtualJaPagoAtivo);
                setModalDatasRenda(true);
              }}
              className="btn-base btn-sm btn-secondary"
            >
              <Clock className="w-4 h-4" />
              Datas de salário
            </button>
          )}
          <button
            type="button"
            onClick={() => navegarPara('plano', 'envelopes')}
            className="btn-base btn-sm btn-secondary"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Editar gastos mensais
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

      {/* Summary Strip: Projects Chained Balance + Outflows for Future Months, Real Balance for Today */}
      {prospeccaoMes.ehMesFuturo ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                Saldo projetado em {formatarCompetenciaBR(competenciaSelecionada, true)}
              </p>
              <Badge variant="projetado">Com entradas</Badge>
            </div>
            <p className="font-display font-extrabold text-2xl mt-1">
              <MoneyText value={prospeccaoMes.saldoComEntradasCentavos} colorize />
            </p>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {prospeccaoMes.indiceNaProjecao === 0 &&
              prospeccaoMes.saldoAberturaCentavos === saldos.saldoOperacionalRealCentavos ? (
                <>
                  Dinheiro nas contas hoje: <strong className="tabular-nums">{formatBRL(saldos.saldoOperacionalRealCentavos, { privacidade })}</strong> + entradas de <strong className="tabular-nums">{formatBRL(prospeccaoMes.entradasMesCentavos, { privacidade })}</strong>
                  {prospeccaoMes.dataEntradaSalario ? ` (${formatarDataBR(prospeccaoMes.dataEntradaSalario)})` : ''}.
                </>
              ) : (
                <>
                  Vem de {prospeccaoMes.competenciaAnterior ? formatarCompetenciaBR(prospeccaoMes.competenciaAnterior, true) : 'mês anterior'} (<strong className="tabular-nums">{formatBRL(prospeccaoMes.saldoAberturaCentavos, { privacidade })}</strong>) + entradas de <strong className="tabular-nums">{formatBRL(prospeccaoMes.entradasMesCentavos, { privacidade })}</strong>
                  {prospeccaoMes.dataEntradaSalario ? ` (${formatarDataBR(prospeccaoMes.dataEntradaSalario)})` : ''} • Dinheiro nas contas hoje: <strong className="tabular-nums">{formatBRL(saldos.saldoOperacionalRealCentavos, { privacidade })}</strong>.
                </>
              )}
            </p>
          </Card>

          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                Saídas projetadas em {formatarCompetenciaBR(competenciaSelecionada, true)}
              </p>
              {prospeccaoMes.possuiCartaoParcialSemMedia && <Badge variant="atencao">Parcial</Badge>}
            </div>
            <p className="font-display font-extrabold text-2xl mt-1">
              <MoneyText
                value={-prospeccaoMes.totalSaidasMesCentavos}
                showSign={prospeccaoMes.totalSaidasMesCentavos > 0}
                colorize
              />
            </p>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              Faturas dos cartões: <strong className="tabular-nums">{formatBRL(prospeccaoMes.faturasMesCentavos, { privacidade })}</strong> • Gastos mensais: <strong className="tabular-nums">{formatBRL(prospeccaoMes.gastosMensaisCentavos, { privacidade })}</strong>
              {prospeccaoMes.outrasSaidasMesCentavos > 0 && (
                <> • Provisões/extras: <strong className="tabular-nums">{formatBRL(prospeccaoMes.outrasSaidasMesCentavos, { privacidade })}</strong></>
              )}
              .
            </p>
          </Card>

          <Card padding="md">
            <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
              Saldo ao fim de {formatarCompetenciaBR(competenciaSelecionada, true)}
            </p>
            <p className="font-display font-extrabold text-2xl mt-1">
              <MoneyText value={prospeccaoMes.saldoFinalProjetadoCentavos} showSign colorize />
            </p>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              Resultado isolado do mês:{' '}
              <strong className="tabular-nums">
                {formatBRL(prospeccaoMes.resultadoIsoladoMesCentavos, { privacidade, mostrarSinal: true })}
              </strong>
              {prospeccaoMes.possuiCartaoParcialSemMedia
                ? ' (alguns cartões sem média ainda somam só assinaturas/parcelas).'
                : '.'}
            </p>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <Card padding="md">
            <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
              {modoAssistente ? 'Dinheiro nas contas hoje' : 'Saldo real na conta'}
            </p>
            <p className="font-display font-extrabold text-2xl mt-1">
              <MoneyText value={saldos.saldoOperacionalRealCentavos} colorize />
            </p>
            <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
              {modoAssistente ? (
                'Soma do saldo real das suas contas do dia a dia (sem limite nem reserva).'
              ) : (
                <>
                  Salário reservado p/ {formatarCompetenciaBR(virada.primeiroMesFinanciado, true)}:{' '}
                  <strong className="tabular-nums">
                    <MoneyText value={virada.salarioReservadoProximoMesCentavos} />
                  </strong>
                </>
              )}
            </p>
          </Card>

          {modoAssistente ? (
            <Card padding="md">
              <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
                {estado.folha ? 'Próximo salário previsto' : 'Reserva separada'}
              </p>
              <p className="font-display font-extrabold text-2xl mt-1">
                <MoneyText
                  value={
                    estado.folha
                      ? estado.folha.liquidoCreditadoCentavos
                      : saldos.saldoReservaSeparadaCentavos
                  }
                  colorize={Boolean(estado.folha)}
                />
              </p>
              <p className="text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                {estado.folha ? (
                  hojeCalc.proximaEntradaSalarialData ? (
                    <>
                      Previsto para <strong>{formatarDataBR(hojeCalc.proximaEntradaSalarialData)}</strong> • paga{' '}
                      <strong>{formatarCompetenciaBR(compProximoSalarioFinanciado, true)}</strong>
                    </>
                  ) : (
                    'Informe o dia em que cai no botão "Datas de salário".'
                  )
                ) : (
                  'Dinheiro guardado fora das contas do dia a dia.'
                )}
              </p>
            </Card>
          ) : (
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
          )}

          <Card padding="md">
            <p className="text-xs font-semibold uppercase" style={{ color: 'var(--color-text-muted)' }}>
              {modoAssistente ? 'Quanto sobra até o salário' : 'Menor saldo antes do próximo salário'}
            </p>
            <p className="font-display font-extrabold text-2xl mt-1">
              <MoneyText value={hojeCalc.menorSaldoProjetadoCentavos} colorize />
            </p>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {modoAssistente ? (
                hojeCalc.orcamentoEssencialRestanteCentavos > 0 &&
                hojeCalc.compromissosNoHorizonteCentavos > 0 ? (
                  <>
                    Desconta{' '}
                    <strong>{formatBRL(hojeCalc.compromissosNoHorizonteCentavos, { privacidade })}</strong>{' '}
                    em contas/faturas e{' '}
                    <strong>{formatBRL(hojeCalc.orcamentoEssencialRestanteCentavos, { privacidade })}</strong>{' '}
                    de gastos mensais de {formatarCompetenciaBR(compHoje, true)}.
                  </>
                ) : hojeCalc.orcamentoEssencialRestanteCentavos > 0 ? (
                  <>
                    Desconta{' '}
                    <strong>{formatBRL(hojeCalc.orcamentoEssencialRestanteCentavos, { privacidade })}</strong>{' '}
                    de gastos mensais previstos para {formatarCompetenciaBR(compHoje, true)}.
                  </>
                ) : hojeCalc.compromissosNoHorizonteCentavos > 0 ? (
                  <>
                    Já desconta{' '}
                    <strong>{formatBRL(hojeCalc.compromissosNoHorizonteCentavos, { privacidade })}</strong>{' '}
                    em contas previstas até {formatarDataBR(hojeCalc.dataFimHorizonte)}.
                  </>
                ) : (
                  <>
                    Nenhuma conta prevista para vencer até{' '}
                    <strong>{formatarDataBR(hojeCalc.dataFimHorizonte)}</strong>.
                  </>
                )
              ) : (
                <>
                  Data crítica: <strong>{formatarDataBR(hojeCalc.primeiraDataCritica)}</strong>
                  {hojeCalc.orcamentoEssencialRestanteCentavos > 0
                    ? ` (inclui ${formatBRL(hojeCalc.orcamentoEssencialRestanteCentavos, { privacidade })} de essenciais de ${formatarCompetenciaBR(compHoje, true)}).`
                    : ' (débitos antes de créditos no mesmo dia).'}
                </>
              )}
            </p>
          </Card>
        </div>
      )}

      {/* 1-Click Fix Banner when current-month essential budget makes a positive balance look negative */}
      {precisaAjustarMesAtualPago && (
        <AlertBanner
          severity="info"
          title={`As contas de ${formatarCompetenciaBR(compHoje)} já estão pagas?`}
          description={`O saldo antes do salário aparece negativo (${formatBRL(hojeCalc.menorSaldoProjetadoCentavos)}) porque o aplicativo está descontando ${formatBRL(hojeCalc.orcamentoEssencialRestanteCentavos)} de gastos mensais de ${formatarCompetenciaBR(compHoje, true)} do seu saldo de hoje (${formatBRL(saldos.saldoOperacionalRealCentavos)}). Se este mês já está pago e o próximo salário vai pagar ${formatarCompetenciaBR(compProximoMes, true)}, ajuste em 1 toque:`}
          action={
            <button
              type="button"
              onClick={() =>
                void atualizarEstado(
                  (atual) => atualizarCicloSalarioEPrimeiroMes(atual, { mesAtualJaPago: true }),
                  {
                    permitirDesfazer: true,
                    toast: {
                      tipo: 'sucesso',
                      titulo: `Contas de ${formatarCompetenciaBR(compHoje, true)} marcadas como pagas`,
                      descricao: `Agora seu saldo atual fica livre e o próximo salário cobre ${formatarCompetenciaBR(compProximoMes, true)}.`,
                    },
                  },
                )
              }
              className="btn-base btn-sm btn-primary"
            >
              Já paguei {formatarCompetenciaBR(compHoje, true)} (próximo salário paga {formatarCompetenciaBR(compProximoMes, true)})
            </button>
          }
        />
      )}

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
          {/* Scheduled Timeline — reacts dynamically to competenciaSelecionada! */}
          <Card padding="lg" className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-base">
                  {modoAssistente
                    ? `Entradas e contas de ${formatarCompetenciaBR(competenciaSelecionada)}`
                    : `Agenda de ${formatarCompetenciaBR(competenciaSelecionada)}`}
                </h2>
                <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  {visualizandoMesAtual
                    ? 'Salário, faturas e vencimentos previstos para este mês.'
                    : `Previsão de entradas, faturas de cartão e contas agendadas para ${formatarCompetenciaBR(competenciaSelecionada)}.`}
                </p>
              </div>
              <Badge variant="projetado">
                {modoAssistente ? formatarCompetenciaBR(competenciaSelecionada, true) : 'Ordem prudente'}
              </Badge>
            </div>

            {/* Monthly Summary Strip for the Selected Month */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="surface-subtle p-2.5 rounded-xl">
                <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  Entradas
                </p>
                <p className="font-display font-bold text-sm sm:text-base tabular-nums">
                  <MoneyText value={previsaoMesSelecionado.receitasPrevistasCentavos} />
                </p>
              </div>
              <div className="surface-subtle p-2.5 rounded-xl">
                <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  Saídas do mês
                </p>
                <p className="font-display font-bold text-sm sm:text-base tabular-nums">
                  <MoneyText value={totalSaidasMesSelecionado} />
                </p>
              </div>
              <div className="surface-subtle p-2.5 rounded-xl">
                <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  Resultado do mês
                </p>
                <p className="font-display font-bold text-sm sm:text-base tabular-nums">
                  <MoneyText value={previsaoMesSelecionado.resultadoMesCentavos} showSign colorize />
                </p>
              </div>
              <div className="surface-subtle p-2.5 rounded-xl">
                <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  Saldo final
                </p>
                <p className="font-display font-bold text-sm sm:text-base tabular-nums">
                  <MoneyText value={prospeccaoMes.saldoFinalProjetadoCentavos} showSign colorize />
                </p>
              </div>
            </div>

            {agendaMesSelecionado.length === 0 && categoriasSemDiaNoMes.length === 0 ? (
              <EmptyState
                icon={<Calendar className="w-6 h-6" />}
                title={`Sem contas agendadas em ${formatarCompetenciaBR(competenciaSelecionada, true)}`}
                description="Não há entradas, faturas abertas ou lançamentos previstos para este mês."
              />
            ) : (
              <div className="space-y-2.5">
                {agendaMesSelecionado.map((item) => (
                  <div
                    key={item.id}
                    className="surface-subtle p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {item.kind === 'fatura' && (
                          <CreditCard className="w-4 h-4 shrink-0" style={{ color: 'var(--color-primary)' }} />
                        )}
                        <span className="font-semibold text-sm">{item.titulo}</span>
                        <Badge variant={item.badgeVariant}>{item.badge}</Badge>
                      </div>
                      <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                        {item.subtitulo}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="font-display font-bold text-base mr-1">
                        <MoneyText
                          value={item.valorAssinadoCentavos}
                          showSign={!item.jaPaga}
                          colorize={!item.jaPaga}
                        />
                      </span>
                      {item.kind === 'movimento' && item.movimento && (
                        <>
                          <button
                            type="button"
                            onClick={() => abrirEditarMovimento(item.movimento!)}
                            className="btn-base btn-sm btn-secondary"
                            title="Editar valor, nome ou data"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => abrirConfirmacao(item.movimento!)}
                            className="btn-base btn-sm btn-primary"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Confirmar
                          </button>
                          <button
                            type="button"
                            aria-label={`Excluir ${item.movimento.descricao}`}
                            onClick={() => setMovExcluir(item.movimento!)}
                            className="btn-base btn-sm btn-ghost"
                            style={{ color: 'var(--color-danger)' }}
                            title="Excluir este valor previsto"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {item.kind === 'fatura' && (
                        <button
                          type="button"
                          onClick={() => navegarPara('cartoes')}
                          className="btn-base btn-sm btn-secondary"
                        >
                          Ver fatura
                        </button>
                      )}
                      {(item.kind === 'salario' || item.kind === 'ajuda') && (
                        <button
                          type="button"
                          onClick={() => {
                            setDiaSalInput(estado.folha?.diaHabitualCredito?.toString() ?? '');
                            setDiaAjudaInput(estado.ajudaMensal?.diaCredito?.toString() ?? '');
                            setMesAtualJaPagoInput(mesAtualJaPagoAtivo);
                            setModalDatasRenda(true);
                          }}
                          className="btn-base btn-sm btn-secondary"
                        >
                          Ajustar data
                        </button>
                      )}
                      {item.kind === 'categoria' && (
                        <button
                          type="button"
                          onClick={() => navegarPara('plano', 'envelopes')}
                          className="btn-base btn-sm btn-secondary"
                        >
                          Editar gasto
                        </button>
                      )}
                      {item.kind === 'provisao' && (
                        <button
                          type="button"
                          onClick={() => navegarPara('plano', 'provisoes')}
                          className="btn-base btn-sm btn-secondary"
                        >
                          Ver reserva
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                {categoriasSemDiaNoMes.length > 0 && (
                  <div
                    className="rounded-xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    style={{
                      backgroundColor: 'var(--color-surface-subtle)',
                      borderColor: 'var(--color-border)',
                    }}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm">
                        Gastos mensais fora dos cartões ({categoriasSemDiaNoMes.length}{' '}
                        {categoriasSemDiaNoMes.length === 1 ? 'item' : 'itens'} sem dia fixo)
                      </p>
                      <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--color-text-secondary)' }}>
                        {categoriasSemDiaNoMes.map((c) => c.nome).join(', ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-display font-bold text-base">
                        <MoneyText value={-totalCategoriasSemDiaNoMes} showSign colorize />
                      </span>
                      <button
                        type="button"
                        onClick={() => navegarPara('plano', 'envelopes')}
                        className="btn-base btn-sm btn-secondary"
                      >
                        Editar gastos
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Daily Prudent Running-Balance Timeline (shown when viewing current month) */}
            {visualizandoMesAtual && hojeCalc.linhaDoTempo.length > 0 && (
              <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--color-border)' }}>
                <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
                  {modoAssistente
                    ? `Saldo dia a dia até ${formatarDataBR(hojeCalc.dataFimHorizonte)}`
                    : `Evolução diária até ${formatarDataBR(hojeCalc.dataFimHorizonte)}`}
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

          {/* Right Column: Items Missing Dates + Monthly Undated Expenses for Selected Month */}
          <div className="lg:col-span-5 space-y-4">
            <Card padding="lg" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5" style={{ color: 'var(--color-warning)' }} />
                  <h2 className="font-display font-bold text-base">
                    {modoAssistente ? 'Contas sem dia definido' : 'Contas e faturas sem data'}
                  </h2>
                </div>
                <Badge variant={qtdSemDataExibida > 0 ? 'atencao' : 'positivo'}>
                  {qtdSemDataExibida} item(ns)
                </Badge>
              </div>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                {modoAssistente
                  ? 'Colocar o dia de vencimento nas contas e cartões evita sustos de faltar saldo no dia de pagar.'
                  : 'Enquanto faltarem vencimentos, o total do mês pode fechar no azul e faltar saldo no dia do pagamento.'}
              </p>

              {(visualizandoMesAtual ? hojeCalc.eventosSemData.length === 0 : faturasSemDataNoMes.length === 0) ? (
                <p className="text-sm" style={{ color: 'var(--color-success)' }}>
                  Todas as faturas e contas com lançamento deste mês têm data definida.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {visualizandoMesAtual
                    ? hojeCalc.eventosSemData.map((ev) => (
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
                      ))
                    : faturasSemDataNoMes.map((f) => (
                        <li
                          key={f.id}
                          className="surface-subtle p-3 flex items-center justify-between gap-2 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold truncate">{f.titulo}</p>
                            <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                              <MoneyText value={f.valorCentavos} /> • Vencimento a informar
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => navegarPara('cartoes')}
                            className="btn-base btn-sm btn-secondary shrink-0"
                          >
                            Informar data
                          </button>
                        </li>
                      ))}
                </ul>
              )}
            </Card>

            {categoriasSemDiaNoMes.length > 0 && (
              <Card padding="lg" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm sm:text-base">
                      Gastos mensais de {formatarCompetenciaBR(competenciaSelecionada, true)}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                      Valores da entrevista fora dos cartões (sem dia fixo).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navegarPara('plano', 'envelopes')}
                    className="btn-base btn-sm btn-secondary shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                </div>
                <ul className="space-y-2">
                  {categoriasSemDiaNoMes.map((cat) => (
                    <li
                      key={cat.id}
                      className="surface-subtle px-3 py-2 flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="truncate font-medium">
                        {cat.nome}
                        {cat.essencial && (
                          <span className="ml-1.5 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            (essencial)
                          </span>
                        )}
                      </span>
                      <strong className="font-display tabular-nums shrink-0">
                        <MoneyText value={cat.valorCentavos} />
                      </strong>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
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

      {/* Modal: Habitual Salary & Help Days + Current Month Already Paid */}
      <Modal
        open={modalDatasRenda}
        onClose={() => setModalDatasRenda(false)}
        title="Datas de salário e ciclo do mês"
        subtitle="Configure em que dia seu salário costuma cair e qual mês ele vai pagar."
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
              (atual) =>
                atualizarCicloSalarioEPrimeiroMes(atual, {
                  diaHabitualCredito: atual.folha ? dSal : undefined,
                  diaAjuda: atual.ajudaMensal ? dAjuda : undefined,
                  mesAtualJaPago:
                    mesAtualJaPagoInput !== mesAtualJaPagoAtivo
                      ? mesAtualJaPagoInput
                      : undefined,
                }),
              {
                permitirDesfazer: true,
                toast: {
                  tipo: 'sucesso',
                  titulo: 'Datas e ciclo de salário atualizados',
                },
              },
            );
            setModalDatasRenda(false);
          }}
          className="space-y-4"
        >
          {estado.folha && (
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
                placeholder="Ex.: 30 ou 5"
                className="input-field tabular-nums"
              />
            </div>
          )}

          {estado.folha && (
            <div className="space-y-2">
              <span className="block text-sm font-medium">
                Qual mês o seu próximo salário vai pagar?
              </span>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  aria-pressed={!mesAtualJaPagoInput}
                  onClick={() => setMesAtualJaPagoInput(false)}
                  className="text-left p-3 rounded-xl border transition-colors"
                  style={{
                    backgroundColor: !mesAtualJaPagoInput
                      ? 'var(--color-primary-soft)'
                      : 'var(--color-surface-subtle)',
                    borderColor: !mesAtualJaPagoInput
                      ? 'var(--color-primary)'
                      : 'var(--color-border)',
                  }}
                >
                  <strong className="block text-sm">
                    Ainda tenho contas de {formatarCompetenciaBR(compHoje, true)}
                  </strong>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Os gastos mensais de {formatarCompetenciaBR(compHoje, true)} ainda são descontados do saldo atual.
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={mesAtualJaPagoInput}
                  onClick={() => setMesAtualJaPagoInput(true)}
                  className="text-left p-3 rounded-xl border transition-colors"
                  style={{
                    backgroundColor: mesAtualJaPagoInput
                      ? 'var(--color-primary-soft)'
                      : 'var(--color-surface-subtle)',
                    borderColor: mesAtualJaPagoInput
                      ? 'var(--color-primary)'
                      : 'var(--color-border)',
                  }}
                >
                  <strong className="block text-sm">
                    {formatarCompetenciaBR(compHoje, true)} já está pago — próximo salário paga{' '}
                    {formatarCompetenciaBR(compProximoMes, true)}
                  </strong>
                  <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                    Seu saldo atual fica livre e os gastos mensais passam a valer a partir de{' '}
                    {formatarCompetenciaBR(compProximoMes, true)}.
                  </span>
                </button>
              </div>
            </div>
          )}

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
