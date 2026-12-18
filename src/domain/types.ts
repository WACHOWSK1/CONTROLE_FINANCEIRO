// Core domain types for Prumo — Personal Financial Cockpit
// All money values are signed integers in centavos (BRL).
// All rates are integer basis points (100 bp = 1.00%).
// All civil dates are YYYY-MM-DD and competences are YYYY-MM in America/Sao_Paulo.

export type Centavos = number;
export type BasisPoints = number;
export type DataCivil = string; // YYYY-MM-DD
export type Competencia = string; // YYYY-MM

export type EstadoFato = 'previsto' | 'confirmado' | 'cancelado';
export type OrigemValor = 'informado' | 'estimativa' | 'documentado';

export type TipoMeioPagamento =
  | 'pix'
  | 'debito'
  | 'dinheiro'
  | 'credito'
  | 'transferencia'
  | 'folha';

export type EstadoCobertura = 'incluida' | 'nao_incluida' | 'a_conferir';
export type CoberturaPadrao = EstadoCobertura | 'media_total';

export type SituacaoRecorrencia = 'confirmada' | 'provavel' | 'a_confirmar' | 'inativa';
export type TipoRecorrencia = 'assinatura' | 'seguro' | 'assinaturas_agrupadas' | 'outro';

export type StatusFatura = 'aberta' | 'fechada' | 'parcial' | 'paga';
export type EstadoRendaExtra = 'ideia' | 'combinado' | 'recebido' | 'cancelado';
export type TemaPreferido = 'sistema' | 'claro' | 'escuro';

// ============================================================================
// Initial Plan Import Contract (financas-pessoais/inicial)
// ============================================================================

export interface ArquivoInicialRecorrencia {
  id: string;
  nome: string;
  valorPrevistoCentavos: Centavos;
  tipo: TipoRecorrencia;
  situacao: SituacaoRecorrencia;
  observacao?: string | null;
  diaIndicativoConferencia?: number | null;
}

export interface ArquivoInicialCoberturaPorFatura {
  mesVencimento: Competencia;
  idRecorrencia: string;
  estado: EstadoCobertura;
}

export interface ConferenciaParcelaObservada {
  numeroParcela: number;
  mesVencimento: Competencia;
  estado: EstadoCobertura;
  dataLancamento?: DataCivil | null;
  valorRealCentavos?: Centavos | null;
}

export interface ArquivoInicialParcelamentoObservado {
  id: string;
  estabelecimento: string;
  dataCompra: DataCivil | null;
  mesCompra?: Competencia | null;
  quantidadeOriginal: number | null;
  valorParcelaCentavos: Centavos | null;
  valorAproximadoCentavos: Centavos | null;
  primeiroMesVencimento: Competencia | null;
  proximaParcelaNumero: number | null;
  proximoMesVencimento: Competencia | null;
  diaPrevistoLancamento: number | null;
  conferencias: ConferenciaParcelaObservada[];
  observacao?: string | null;
}

export interface ArquivoInicialFaturaPrevista {
  mesVencimento: Competencia;
  totalReferenciaCentavos: Centavos;
}

export interface ArquivoInicialCartao {
  id: string;
  nome: string;
  diaFechamento: number | null;
  diaVencimento: number | null;
  mediaMensalCentavos: Centavos | null;
  faturasPrevistas: ArquivoInicialFaturaPrevista[];
  recorrenciasMensais?: ArquivoInicialRecorrencia[];
  primeiroMesVencimentoRecorrencias?: Competencia | null;
  coberturaPadraoRecorrencias?: CoberturaPadrao;
  coberturaPorFatura?: ArquivoInicialCoberturaPorFatura[];
  parcelamentosObservados?: ArquivoInicialParcelamentoObservado[];
  origemReferencia?: string | null;
}

export interface ArquivoInicialDespesaForaCartao {
  id: string;
  nome: string;
  baseMensalCentavos: Centavos;
  metaTesteCentavos: Centavos;
  diaVencimento: number | null;
}

export interface ArquivoInicialConsignado {
  credor: string;
  contratadoEm: DataCivil | null;
  valorSemIofCentavos: Centavos | null;
  iofCentavos: Centavos | null;
  valorFinanciadoCentavos: Centavos | null;
  jurosMensaisBp: BasisPoints | null;
  cetMensalBp: BasisPoints | null;
  cetAnualBp: BasisPoints | null;
  prazoOriginalMeses: number | null;
  parcelaCentavos: Centavos;
  parcelaIndicadaEmFolha: number | null;
  proximoVencimentoExibido: DataCivil | null;
  primeiraParcelaCompensada: boolean | null;
  saldoQuitacaoCentavos: Centavos | null;
  prazoRestanteMeses: number | null;
  dataBaseDDC: DataCivil | null;
  sistemaAmortizacao: 'price' | 'sac' | 'outro' | null;
}

export interface ArquivoInicialPlano {
  formato: 'financas-pessoais/inicial';
  versao: number;
  idImportacao: string;
  moeda: 'BRL';
  fuso: 'America/Sao_Paulo';
  dataBase: DataCivil;
  revisaoPlano?: number;
  conta: {
    id: string;
    saldoSemLimiteCentavos: Centavos;
    reservaSeparadaCentavos: Centavos;
    encargosPendentesCentavos: Centavos | null;
  };
  folha: {
    competenciaReferencia: Competencia;
    liquidoCreditadoCentavos: Centavos;
    liquidoAntesConsignadoCentavos: Centavos;
    consignadoJaRetido: boolean;
    primeiroMesFinanciado: Competencia;
    dataPrimeiroCreditoPrevisto: DataCivil | null;
    diaHabitualCredito: number | null;
  };
  dezembro: {
    decimoTerceiroEstimadoCentavos: Centavos;
    dataPrevistaDoDecimo: DataCivil | null;
    despesasRestantesCentavos: Centavos;
    diaDespesasRestantes: number | null;
    contribuicaoDezembroRecebida: boolean | null;
  };
  ajudaMensal: {
    valorCentavos: Centavos;
    aPartirDe: Competencia;
    diaCredito: number | null;
  };
  despesasForaDosCartoes: ArquivoInicialDespesaForaCartao[];
  cartoes: ArquivoInicialCartao[];
  consignado: ArquivoInicialConsignado | null;
  planejamento: {
    metasDeCorteAtivas: boolean;
    provisaoTesteMensalCentavos: Centavos;
    provisaoTesteAtiva: boolean;
    metaInicialReservaCentavos: Centavos;
    mesesMetaSeguinte: number;
    extraAmortizacaoAtivo: boolean;
  };
}

// ============================================================================
// Persisted Application Domain Entities
// ============================================================================

export interface Conta {
  id: string;
  nome: string;
  tipo: 'corrente' | 'reserva' | 'carteira';
  saldoInicialSemLimiteCentavos: Centavos;
  dataBaseSaldo: DataCivil;
  incluirNoCaixaOperacional: boolean;
  encargosPendentesCentavos: Centavos | null;
  encargosPendentesData: DataCivil | null;
}

export interface ConfiguracaoFolha {
  competenciaReferencia: Competencia;
  liquidoCreditadoCentavos: Centavos;
  liquidoAntesConsignadoCentavos: Centavos;
  consignadoJaRetido: boolean;
  primeiroMesFinanciado: Competencia;
  dataPrimeiroCreditoPrevisto: DataCivil | null;
  diaHabitualCredito: number | null;
}

export interface ConfiguracaoDezembro {
  ano: number;
  decimoTerceiroEstimadoCentavos: Centavos;
  dataPrevistaDoDecimo: DataCivil | null;
  despesasRestantesCentavos: Centavos;
  diaDespesasRestantes: number | null;
  contribuicaoDezembroRecebida: boolean | null;
  contribuicaoDezembroValorCentavos: Centavos;
}

export interface ConfiguracaoAjudaMensal {
  valorCentavos: Centavos;
  aPartirDe: Competencia;
  diaCredito: number | null;
  ativa: boolean;
}

export interface CategoriaOrcamento {
  id: string;
  nome: string;
  baseMensalCentavos: Centavos;
  metaTesteCentavos: Centavos;
  diaVencimento: number | null;
  essencial: boolean;
  flexivelSemanal: boolean;
  icone: string;
  ativa: boolean;
  /** Competences (YYYY-MM) where this monthly expense was already paid outside the app (zeroes remaining obligation without debiting bank balance again). */
  mesesJaPagosSemDebito?: Competencia[];
}

export interface MovimentoCaixa {
  id: string;
  /** Deterministic key for recurring occurrences, e.g., "salario:2031-01", "decimo-terceiro:2030-12" */
  chaveOcorrencia?: string | null;
  tipo: 'entrada' | 'saida' | 'transferencia_saida' | 'transferencia_entrada' | 'ajuste_conciliacao';
  descricao: string;
  contaId: string;
  categoriaId: string | null;
  meioPagamento: TipoMeioPagamento;
  estado: EstadoFato;
  origem: OrigemValor;
  valorPrevistoCentavos: Centavos;
  valorRealizadoCentavos: Centavos | null;
  /** Deviation = realizado - previsto when confirmed */
  desvioCentavos: Centavos;
  dataOcorrencia: DataCivil | null;
  dataVencimento: DataCivil | null;
  dataPagamento: DataCivil | null;
  /** Month whose budget this item finances or belongs to (e.g., Dec 29 salary -> 2031-01) */
  mesFinanciado: Competencia;
  essencial?: boolean;
  /** True for 13th salary, bonuses, or extraordinary inflows that trigger distribution guidance */
  extraordinaria?: boolean;
  transferenciaVinculoId?: string | null;
  faturaVinculo?: { cartaoId: string; mesVencimento: Competencia; pagamentoId: string } | null;
  provisaoId?: string | null;
  rendaExtraId?: string | null;
  idempotencyKey?: string | null;
  nota?: string | null;
  criadoEm: string;
  editadoManual?: boolean;
}

export interface RecorrenciaCartao {
  id: string;
  nome: string;
  valorPrevistoCentavos: Centavos;
  tipo: TipoRecorrencia;
  situacao: SituacaoRecorrencia;
  observacao: string | null;
  diaIndicativoConferencia: number | null;
  pausadaAPartirDe: Competencia | null;
  /** When a grouped subscription is broken down into individual services */
  substituidaPorDetalhes: boolean;
  agrupamentoPaiId: string | null;
  poucoUsada?: boolean;
  sobreposicaoConfirmada?: boolean;
  /** Month-specific confirmed values or confirmation for 'a_confirmar' candidates */
  ajustesPorMes: Record<
    Competencia,
    {
      valorRealCentavos?: Centavos;
      confirmadaNoMes?: boolean;
      canceladaNoMes?: boolean;
      dataLancamento?: DataCivil | null;
    }
  >;
  editadoManual?: boolean;
}

export interface ParcelamentoObservado {
  id: string;
  estabelecimento: string;
  dataCompra: DataCivil | null;
  mesCompra: Competencia | null;
  quantidadeOriginal: number | null;
  valorParcelaCentavos: Centavos | null;
  valorAproximadoCentavos: Centavos | null;
  primeiroMesVencimento: Competencia | null;
  proximaParcelaNumero: number | null;
  proximoMesVencimento: Competencia | null;
  diaPrevistoLancamento: number | null;
  valorUltimaParcelaCentavos?: Centavos | null;
  conferencias: ConferenciaParcelaObservada[];
  canceladoAPartirDe?: Competencia | null;
  observacao: string | null;
  editadoManual?: boolean;
}

export interface ParcelaCompra {
  numeroParcela: number;
  totalParcelas: number;
  mesVencimento: Competencia;
  valorCentavos: Centavos;
  incluidaNaReferencia: boolean;
  dataLancamento: DataCivil | null;
}

export interface CompraCartao {
  id: string;
  cartaoId: string;
  descricao: string;
  categoriaId: string | null;
  dataCompra: DataCivil;
  valorTotalCentavos: Centavos;
  quantidadeParcelas: number;
  primeiroMesVencimento: Competencia;
  incluidaNaReferencia: boolean;
  /** Positive for charge, true for refund (estorno) which reduces invoice */
  ehEstorno: boolean;
  compraOriginalId: string | null;
  parcelas: ParcelaCompra[];
  nota: string | null;
  idempotencyKey?: string | null;
}

export interface FaturaCartao {
  mesVencimento: Competencia;
  totalReferenciaCentavos: Centavos | null;
  dataConferenciaReferencia: DataCivil | null;
  status: StatusFatura;
  totalFechadoCentavos: Centavos | null;
  dataFechamentoEfetiva: DataCivil | null;
  dataVencimentoEfetiva: DataCivil | null;
  encargosParcialPendentes: boolean;
  divergenciaConciliada: boolean;
  /** Confirmed active revolving credit by card issuer */
  rotativoAtivo?: boolean;
  /** Updated balance informed by card issuer for overdue/revolving payoff */
  totalAtualizadoCredorCentavos?: Centavos | null;
}

export interface PagamentoFatura {
  id: string;
  cartaoId: string;
  mesVencimento: Competencia;
  contaId: string;
  valorCentavos: Centavos;
  dataPagamento: DataCivil;
  movimentoId: string;
  idempotencyKey: string;
  cancelado?: boolean;
}

export interface CartaoCredito {
  id: string;
  nome: string;
  diaFechamento: number | null;
  diaVencimento: number | null;
  limiteTotalCentavos: Centavos | null;
  mediaMensalCentavos: Centavos | null;
  /** Default false: average covers total monthly spend including recurrences. True only if user explicitly opts in. */
  mediaCobreApenasDemaisGastos: boolean;
  origemReferencia: string | null;
  primeiroMesVencimentoRecorrencias: Competencia | null;
  coberturaPadraoRecorrencias: CoberturaPadrao;
  coberturaPorFatura: ArquivoInicialCoberturaPorFatura[];
  recorrenciasMensais: RecorrenciaCartao[];
  parcelamentosObservados: ParcelamentoObservado[];
  faturas: FaturaCartao[];
  compras: CompraCartao[];
  pagamentos: PagamentoFatura[];
  editadoManual?: boolean;
}

export interface ProvisaoAnual {
  id: string;
  nome: string;
  custoEsperadoCentavos: Centavos;
  reservadoCentavos: Centavos;
  dataVencimento: DataCivil | null;
  mesVencimento: Competencia | null;
  contaId: string;
  categoriaId: string | null;
  ativa: boolean;
  liquidada: boolean;
  movimentoLiquidacaoId: string | null;
}

export interface AporteReserva {
  id: string;
  data: DataCivil;
  tipo: 'aporte' | 'retirada';
  valorCentavos: Centavos;
  descricao: string;
  movimentoId: string | null;
}

export interface ServicoRendaExtra {
  id: string;
  descricao: string;
  valorCombinadoCentavos: Centavos;
  custoDirectoCentavos: Centavos;
  provisaoTributosCentavos: Centavos;
  taxaPlataformaCentavos: Centavos;
  horasTotais: number;
  dataPrevistaPagamento: DataCivil | null;
  dataRecebimento: DataCivil | null;
  estado: EstadoRendaExtra;
  custosJaRegistradosNoCaixa: boolean;
  movimentoRecebimentoId: string | null;
  observacao: string | null;
}

export interface HistoricoDDC {
  id: string;
  dataBase: DataCivil;
  saldoQuitacaoCentavos: Centavos;
  prazoRestanteMeses: number;
  sistemaAmortizacao: 'price' | 'sac' | 'outro';
  observacao: string | null;
  criadoEm: string;
}

export interface PropostaEmprestimo {
  id: string;
  instituicao: string;
  tipo: 'contraproposta' | 'portabilidade';
  mesmaModalidade: boolean;
  dataBase: DataCivil;
  saldoBaseCentavos: Centavos;
  prazoMeses: number;
  parcelaCentavos: Centavos;
  jurosMensaisBp: BasisPoints | null;
  cetMensalBp: BasisPoints | null;
  cetAnualBp: BasisPoints;
  custosFinanciadosCentavos: Centavos;
  custosPagosAParteCentavos: Centavos;
  totalRemanescenteCentavos: Centavos | null;
  incluiTroco: boolean;
  primeiraPrestacaoDiferida: boolean;
  cobrancaAdicional: boolean;
  validade: DataCivil | null;
  observacao: string | null;
}

export interface EmprestimoConsignado extends ArquivoInicialConsignado {
  id: string;
  pendenciaConciliacaoResolvida: boolean;
  debitoBancarioAdicionalCentavos: Centavos | null;
  ddcs: HistoricoDDC[];
  propostas: PropostaEmprestimo[];
}

export interface ParametrosAlertas {
  diasFaturaProxima: number; // default 3
  diasJanelaParcial: number; // default 7
  diasParcelaFim: number; // default 30
  diasProvisaoProxima: number; // default 90
  percentualEnvelopeAtencao: number; // default 80
  pisoHoraRendaExtraCentavos: Centavos; // default 3000 (R$ 30/h)
}

export interface PosicaoReserva {
  id: string;
  nome: string;
  tipo: 'tesouro_selic' | 'cdb_liquidez_diaria' | 'poupanca' | 'outro';
  valorCentavos: Centavos;
  /** Immediate liquidity (0 days) vs redemption settlement delay in days */
  prazoResgateDias: number;
  /** Optional lockup / maturity date before which redemption is blocked or penalized */
  carenciaAte: DataCivil | null;
  dataVencimento: DataCivil | null;
  elegivelFGC: boolean | null;
  observacao: string | null;
}

export interface MetaFinanceira {
  id: string;
  nome: string;
  valorAlvoCentavos: Centavos;
  valorAtualCentavos: Centavos;
  dataAlvo: DataCivil | null;
  posicaoVinculadaId: string | null;
  finalidade: 'emergencia' | 'curto_prazo' | 'medio_prazo' | 'longo_prazo';
}

export type FocoFinanceiroPrincipal =
  | 'fechar_mes'
  | 'quitar_dividas'
  | 'organizar_datas'
  | 'renda_irregular'
  | 'construir_reserva'
  | 'investir_patrimonio';

export type EstabilidadeRenda = 'estavel' | 'mista' | 'variavel' | 'negocio_proprio';

export type HabitoDesafioFinanceiro =
  | 'sem_destino'
  | 'estouro_categoria'
  | 'esquecimento'
  | 'impulso'
  | 'desmotivacao'
  | 'controle_ok';

export interface PerfilFinanceiroUsuario {
  focoPrincipal: FocoFinanceiroPrincipal;
  /** Multi-select goals chosen in the interview (index 0 stays synced with focoPrincipal) */
  focosSelecionados?: FocoFinanceiroPrincipal[];
  estabilidadeRenda: EstabilidadeRenda;
  /** Conservative monthly net income in a weak month (1st-quartile reference for irregular income) */
  rendaMesFracoCentavos: Centavos | null;
  possuiDependentes: boolean;
  possuiSegundaRendaCasa: boolean;
  valorSegundaRendaCentavos: Centavos | null;
  habitoDesafio: HabitoDesafioFinanceiro;
  /** Multi-select behavioral challenges chosen in the interview (index 0 stays synced with habitoDesafio) */
  habitosSelecionados?: HabitoDesafioFinanceiro[];
  /** True when housing, vehicle or indispensable service is at risk of default/repossession */
  temGarantiaEmRisco: boolean;
  usaChequeEspecialOuRotativo: boolean;
  /** True when total mandatory debt installments do not fit after essential expenses (CDC Art. 104-A) */
  parcelasNaoCabemNaRenda: boolean;
  /** Desired minimum cash floor in operational account (feeds 13-week projection) */
  pisoCaixaDesejadoCentavos: Centavos;
  /** Impulse pause threshold (e.g. R$ 150 -> wait 24h / 7 days before buying) */
  valorGatilhoImpulsoCentavos: Centavos | null;
  possuiInvestimentos: boolean;
  patrimonioInvestidoCentavos: Centavos | null;
  toleranciaQuedaPct: number | null;
  preenchidoEm: string | null;
}

export type ModalidadeDivida =
  | 'cartao_rotativo'
  | 'cheque_especial'
  | 'emprestimo_pessoal'
  | 'consignado'
  | 'financiamento_bem'
  | 'divida_ativa'
  | 'outro';

export interface DividaInventario {
  id: string;
  credor: string;
  modalidade: ModalidadeDivida;
  saldoQuitacaoCentavos: Centavos;
  taxaMensalBp: BasisPoints;
  cetAnualBp: BasisPoints | null;
  pagamentoMinimoCentavos: Centavos;
  mesesRestantes: number | null;
  diaVencimento: number | null;
  /** True when default risks losing housing, vehicle, or indispensable service */
  possuiGarantiaEssencial: boolean;
  emAtraso: boolean;
  proximaAcao: string | null;
  ativa: boolean;
}

export interface EstadoAlertaPersistido {
  chave: string;
  status: 'ativo' | 'adiado' | 'dispensado' | 'encerrado';
  adiadoAte: DataCivil | null;
  vistoEm: string | null;
  notificadoEm: string | null;
  /** Snapshot used to detect material worsening for early reactivation */
  ultimaGravidade: number;
  ultimaDataCritica: DataCivil | null;
  ultimoValorImpactoCentavos: Centavos;
}

export interface ConfiguracaoPlanejamento {
  metasDeCorteAtivas: boolean;
  provisaoTesteMensalCentavos: Centavos;
  provisaoTesteAtiva: boolean;
  metaInicialReservaCentavos: Centavos;
  mesesMetaSeguinte: number;
  extraAmortizacaoAtivo: boolean;
  valorExtraAmortizacaoCentavos: Centavos;
  modoRecuperacaoAtivo: boolean;
  hipoteseFaturaNoCalendario: 'prudente' | 'minima';
  parametrosAlertas?: ParametrosAlertas;
}

export interface RegistroRevisaoSemanal {
  id: string;
  data: DataCivil;
  saldoBancoConferidoCentavos: Centavos;
  divergenciaCentavos: Centavos;
  faturasConferidas: boolean;
  acaoEscolhida: string;
  concluida: boolean;
}

export interface PreferenciasUsuario {
  ultimoMeioPagamento: TipoMeioPagamento;
  ultimoCartaoId: string | null;
  ultimaCategoriaId: string | null;
  tema: TemaPreferido;
  modoPrivacidade: boolean;
  lembreteSemanalDia: number; // 0=Dom ... 6=Sab
  lembreteSemanalHora: string; // "09:00"
  notificacoesNavegadorAtivas?: boolean;
}

export interface MetadadosImportacao {
  idImportacao: string;
  revisaoPlano: number;
  dataBase: DataCivil;
  hashConteudo: string;
  importadoEm: string;
}

export interface EstadoApp {
  versaoEsquema: number;
  revisaoLocal: number;
  atualizadoEm: string;
  ultimoBackupEm: string | null;
  inicializado: boolean;
  /** False right after a fresh initial JSON import so the guided interview runs before showing the dashboard */
  entrevistaConcluida: boolean;
  modoDemo: boolean;
  importacao: MetadadosImportacao | null;
  moeda: 'BRL';
  fuso: 'America/Sao_Paulo';
  dataReferenciaHoje: DataCivil;
  contas: Conta[];
  folha: ConfiguracaoFolha | null;
  dezembro: ConfiguracaoDezembro | null;
  ajudaMensal: ConfiguracaoAjudaMensal | null;
  categorias: CategoriaOrcamento[];
  movimentos: MovimentoCaixa[];
  cartoes: CartaoCredito[];
  provisoes: ProvisaoAnual[];
  aportesReserva: AporteReserva[];
  rendasExtras: ServicoRendaExtra[];
  consignado: EmprestimoConsignado | null;
  planejamento: ConfiguracaoPlanejamento;
  revisoesSemanais: RegistroRevisaoSemanal[];
  preferencias: PreferenciasUsuario;
  posicoesReserva?: PosicaoReserva[];
  metasFinanceiras?: MetaFinanceira[];
  alertasEstado?: Record<string, EstadoAlertaPersistido>;
  perfilFinanceiro?: PerfilFinanceiroUsuario | null;
  dividasInventario?: DividaInventario[];
  plano90Dias?: Record<string, boolean>;
}

export interface BackupCompleto {
  formato: 'financas-pessoais/backup';
  versao: number;
  appVersao: string;
  exportadoEm: string;
  estado: EstadoApp;
}
