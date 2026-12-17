import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  Flame,
  Landmark,
  Plus,
  Scale,
  ShieldAlert,
  Snowflake,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../state/AppContext';
import {
  calcularAmortizarOuInvestir,
  montarInventarioUnificadoDividas,
  simularAvalancheVsBolaDeNeve,
  simularPriceVsSac,
} from '../../domain/calculators';
import { interpretarRealidadeFinanceira } from '../../domain/advisor';
import {
  adicionarOuEditarDividaInventario,
  excluirDividaInventario,
} from '../../domain/actions';
import {
  centavosParaInput,
  formatBRL,
  mascararTextoSePrivado,
  parsePercentualBR,
} from '../../domain/money';
import type { Centavos, DividaInventario, ModalidadeDivida } from '../../domain/types';
import { Badge, Card, Modal, MoneyInput, MoneyText } from '../ui/Primitives';

const MODALIDADE_LABELS: Record<ModalidadeDivida, string> = {
  cartao_rotativo: 'Rotativo / parcelamento cartão',
  cheque_especial: 'Cheque especial',
  emprestimo_pessoal: 'Empréstimo pessoal',
  consignado: 'Consignado',
  financiamento_bem: 'Financiamento (imóvel/veículo)',
  divida_ativa: 'Dívida ativa / tributos',
  outro: 'Outra dívida',
};

/**
 * PDF Ch. 2 Toolkit integrated into Dívidas:
 * 1) Multi-Debt Inventory + Avalanche (Maior Taxa) vs Snowball (Menor Saldo) simulator (p. 12, Ficha p. 53)
 * 2) Amortize vs Invest Break-Even & Price vs SAC comparator (pp. 15, 21)
 * 3) Negotiation Ceiling, 1-click Copyable Scripts & Consumer Rights (pp. 13, 18–20)
 */
export const DebtGuidanceToolkit: React.FC = () => {
  const { estado, atualizarEstado, notificar, privacidade } = useApp();
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);
  const fmt = (c: Centavos) => formatBRL(c, { privacidade });

  const analise = useMemo(() => interpretarRealidadeFinanceira(estado), [estado]);
  const dividasUnificadas = useMemo(() => montarInventarioUnificadoDividas(estado), [estado]);

  // Add/Edit debt modal state
  const [modalNovaDiv, setModalNovaDiv] = useState(false);
  const [editandoDividaId, setEditandoDividaId] = useState<string | null>(null);
  const [dCredor, setDCredor] = useState('');
  const [dMod, setDMod] = useState<ModalidadeDivida>('cartao_rotativo');
  const [dSaldoStr, setDSaldoStr] = useState('');
  const [dSaldoC, setDSaldoC] = useState<Centavos | null>(null);
  const [dTaxaPct, setDTaxaPct] = useState('7,80');
  const [dMinStr, setDMinStr] = useState('');
  const [dMinC, setDMinC] = useState<Centavos | null>(null);
  const [dGarantia, setDGarantia] = useState(false);
  const [dAtraso, setDAtraso] = useState(false);
  const [erroDivida, setErroDivida] = useState<string | null>(null);

  // Avalanche vs Snowball budget input
  const somaMinimos = useMemo(
    () => dividasUnificadas.reduce((acc, d) => acc + d.pagamentoMinimoCentavos, 0),
    [dividasUnificadas],
  );
  const [verbaStr, setVerbaStr] = useState(() =>
    centavosParaInput(Math.max(somaMinimos + 20000, 100000)),
  );
  const [verbaC, setVerbaC] = useState<Centavos | null>(() =>
    Math.max(somaMinimos + 20000, 100000),
  );
  const [verbaEditadaManual, setVerbaEditadaManual] = useState(false);

  useEffect(() => {
    if (!verbaEditadaManual && somaMinimos > 0) {
      const sugerida = Math.max(somaMinimos + 20000, 100000);
      setVerbaC(sugerida);
      setVerbaStr(centavosParaInput(sugerida));
    }
  }, [somaMinimos, verbaEditadaManual]);

  // Amortize vs Invest inputs (PDF p. 21)
  const taxaConsigStr = estado.consignado?.jurosMensaisBp
    ? (estado.consignado.jurosMensaisBp / 100).toFixed(2).replace('.', ',')
    : '2,00';
  const [taxaDivMensalPct, setTaxaDivMensalPct] = useState(() => taxaConsigStr);
  const [prazoAppDias, setPrazoAppDias] = useState(365);
  const [taxaAppAnualPct, setTaxaAppAnualPct] = useState('12,00');

  // Price vs SAC inputs (PDF p. 15 — independent rate input synced with DDC!)
  const [psSaldoStr, setPsSaldoStr] = useState(() =>
    centavosParaInput(estado.consignado?.saldoQuitacaoCentavos ?? 2400000),
  );
  const [psSaldoC, setPsSaldoC] = useState<Centavos | null>(
    estado.consignado?.saldoQuitacaoCentavos ?? 2400000,
  );
  const [psPrazo, setPsPrazo] = useState(() =>
    String(estado.consignado?.prazoRestanteMeses ?? 36),
  );
  const [psTaxaPct, setPsTaxaPct] = useState(() => taxaConsigStr);

  useEffect(() => {
    if (estado.consignado?.saldoQuitacaoCentavos) {
      setPsSaldoC(estado.consignado.saldoQuitacaoCentavos);
      setPsSaldoStr(centavosParaInput(estado.consignado.saldoQuitacaoCentavos));
    }
    if (estado.consignado?.prazoRestanteMeses) {
      setPsPrazo(String(estado.consignado.prazoRestanteMeses));
    }
    if (estado.consignado?.jurosMensaisBp) {
      const fmtTaxa = (estado.consignado.jurosMensaisBp / 100).toFixed(2).replace('.', ',');
      setTaxaDivMensalPct(fmtTaxa);
      setPsTaxaPct(fmtTaxa);
    }
  }, [
    estado.consignado?.saldoQuitacaoCentavos,
    estado.consignado?.prazoRestanteMeses,
    estado.consignado?.jurosMensaisBp,
  ]);

  const [copiadoId, setCopiadoId] = useState<string | null>(null);

  const simulacaoEstrategia = useMemo(() => {
    if (dividasUnificadas.length === 0) return null;
    const itens = dividasUnificadas.map((d) => ({
      id: d.id,
      nome: d.credor,
      saldoCentavos: d.saldoQuitacaoCentavos,
      taxaMensalBp: d.taxaMensalBp,
      pagamentoMinimoCentavos: d.pagamentoMinimoCentavos,
      possuiGarantiaEssencial: d.possuiGarantiaEssencial,
    }));
    return simularAvalancheVsBolaDeNeve(itens, Math.max(0, verbaC ?? somaMinimos));
  }, [dividasUnificadas, verbaC, somaMinimos]);

  const amortVsInvest = useMemo(() => {
    const tDiv = Math.max(0, Math.min(100, parsePercentualBR(taxaDivMensalPct) ?? 0));
    const tApp = Math.max(0, Math.min(500, parsePercentualBR(taxaAppAnualPct) ?? 0));
    return calcularAmortizarOuInvestir(
      Math.round(tDiv * 100),
      prazoAppDias,
      Math.round(tApp * 100),
    );
  }, [taxaDivMensalPct, prazoAppDias, taxaAppAnualPct]);

  const priceVsSac = useMemo(() => {
    const tDiv = Math.max(0, Math.min(100, parsePercentualBR(psTaxaPct) ?? 0));
    return simularPriceVsSac(
      Math.max(0, psSaldoC ?? 0),
      Math.round(tDiv * 100),
      Math.max(1, Math.min(360, Number(psPrazo) || 1)),
    );
  }, [psSaldoC, psTaxaPct, psPrazo]);

  const copiarTexto = async (id: string, textoBruto: string) => {
    const textoParaCopiar = privacidade ? mask(textoBruto) : textoBruto;
    try {
      let copiado = false;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textoParaCopiar);
        copiado = true;
      } else if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = textoParaCopiar;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copiado = document.execCommand('copy');
        ta.remove();
      }
      if (!copiado) throw new Error('clipboard_unavailable');

      setCopiadoId(id);
      setTimeout(() => setCopiadoId(null), 2200);
      notificar({
        tipo: 'sucesso',
        titulo: privacidade ? 'Roteiro copiado (valores ocultados)' : 'Roteiro copiado',
        descricao: privacidade
          ? 'O Modo Privacidade está ativo: desative-o se quiser copiar o valor exato do seu teto.'
          : 'Cole no atendimento oficial do banco ou credor e guarde o protocolo.',
      });
    } catch {
      notificar({
        tipo: 'atencao',
        titulo: 'Não foi possível copiar automaticamente',
        descricao: 'Selecione o texto do roteiro acima e copie manualmente.',
      });
    }
  };

  const abrirModalNovaDivida = () => {
    setEditandoDividaId(null);
    setDCredor('');
    setDMod('cartao_rotativo');
    setDSaldoStr('');
    setDSaldoC(null);
    setDTaxaPct('7,80');
    setDMinStr('');
    setDMinC(null);
    setDGarantia(false);
    setDAtraso(false);
    setErroDivida(null);
    setModalNovaDiv(true);
  };

  const abrirModalEditarDivida = (div: DividaInventario) => {
    setEditandoDividaId(div.id);
    setDCredor(div.credor);
    setDMod(div.modalidade);
    setDSaldoStr(centavosParaInput(div.saldoQuitacaoCentavos));
    setDSaldoC(div.saldoQuitacaoCentavos);
    setDTaxaPct((div.taxaMensalBp / 100).toFixed(2).replace('.', ','));
    setDMinStr(centavosParaInput(div.pagamentoMinimoCentavos));
    setDMinC(div.pagamentoMinimoCentavos);
    setDGarantia(div.possuiGarantiaEssencial);
    setDAtraso(div.emAtraso);
    setErroDivida(null);
    setModalNovaDiv(true);
  };

  const handleSalvarNovaDivida = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dCredor.trim()) {
      setErroDivida('Informe o nome da dívida ou credor.');
      return;
    }
    if (!dSaldoC || dSaldoC <= 0) {
      setErroDivida('Informe um saldo de quitação maior que zero.');
      return;
    }
    if (dMinC === null || dMinC <= 0) {
      setErroDivida('Informe o pagamento mínimo mensal maior que zero.');
      return;
    }
    const taxaParsed = parsePercentualBR(dTaxaPct);
    if (dTaxaPct.trim() && (taxaParsed === null || taxaParsed < 0 || taxaParsed > 100)) {
      setErroDivida('Informe uma taxa mensal válida entre 0% e 100% ao mês.');
      return;
    }
    setErroDivida(null);
    const taxaNum = Math.max(0, Math.min(100, taxaParsed ?? 0));
    const taxaBp = Math.round(taxaNum * 100);
    const cetRaw = Math.round((Math.pow(1 + taxaNum / 100, 12) - 1) * 10000);
    const cetAnualBp = Number.isFinite(cetRaw) ? Math.min(1000000, cetRaw) : null;
    const ok = await atualizarEstado(
      (atual) =>
        adicionarOuEditarDividaInventario(atual, {
          id: editandoDividaId ?? undefined,
          credor: dCredor.trim(),
          modalidade: dMod,
          saldoQuitacaoCentavos: dSaldoC,
          taxaMensalBp: taxaBp,
          cetAnualBp,
          pagamentoMinimoCentavos: dMinC,
          mesesRestantes: null,
          diaVencimento: null,
          possuiGarantiaEssencial: dGarantia,
          emAtraso: dAtraso,
          proximaAcao: dGarantia ? 'Priorizar proteção do bem' : 'Cotar redução de taxa',
          ativa: true,
        }),
      {
        permitirDesfazer: true,
        toast: {
          tipo: 'sucesso',
          titulo: editandoDividaId ? 'Dívida atualizada' : 'Dívida incluída no inventário',
          descricao: `${dCredor.trim()} atualizada no comparador Avalanche vs. Bola de Neve.`,
        },
      },
    );
    if (ok) {
      setModalNovaDiv(false);
      setEditandoDividaId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Multi-Debt Inventory + Avalanche vs Snowball (PDF p. 12 & Ficha p. 53) */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display font-bold text-lg">
                Qual dívida pagar primeiro? (Avalanche vs. Bola de Neve)
              </h2>
              <Badge variant="info">Ficha p. 53</Badge>
            </div>
            <p className="text-xs sm:text-sm mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
              Liste todas as dívidas (cartão, cheque especial, empréstimos e financiamentos) para
              medir em reais a diferença entre atacar a <strong>maior taxa</strong> ou o{' '}
              <strong>menor saldo</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={abrirModalNovaDivida}
            className="btn-base btn-sm btn-primary"
          >
            <Plus className="w-4 h-4" />
            Adicionar dívida ao inventário
          </button>
        </div>

        {dividasUnificadas.length === 0 ? (
          <div className="surface-subtle p-4 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
            Nenhuma dívida extra no inventário. Se você tiver rotativo de cartão, cheque especial ou
            outros parcelamentos, adicione acima para calcular a melhor ordem de quitação.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Debt list */}
            <div className="space-y-2">
              {dividasUnificadas.map((d) => {
                const ehConsignadoPrincipal = d.id === 'consignado-contrato-principal';
                const ehRotativoAuto = d.id.startsWith('rotativo-');
                const ehSintetica = ehConsignadoPrincipal || ehRotativoAuto;
                const saldoEstimadoSemDDC =
                  ehConsignadoPrincipal && estado.consignado?.saldoQuitacaoCentavos === null;
                return (
                  <div
                    key={d.id}
                    className="surface-subtle p-3.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm">{d.credor}</strong>
                        <Badge variant="neutro">{MODALIDADE_LABELS[d.modalidade]}</Badge>
                        {saldoEstimadoSemDDC && (
                          <Badge variant="estimativa">Estimativa (sem DDC)</Badge>
                        )}
                        {ehRotativoAuto && (
                          <Badge variant="atencao">Detectado da fatura</Badge>
                        )}
                        {d.possuiGarantiaEssencial && (
                          <Badge variant="critico">Garantia essencial</Badge>
                        )}
                      </div>
                      <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
                        Saldo: <strong>{fmt(d.saldoQuitacaoCentavos)}</strong> • Juros:{' '}
                        <strong>{(d.taxaMensalBp / 100).toFixed(2).replace('.', ',')}% a.m.</strong> •
                        Mínimo: <strong>{fmt(d.pagamentoMinimoCentavos)}/mês</strong>
                      </p>
                    </div>
                    {!ehSintetica && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => abrirModalEditarDivida(d)}
                          aria-label={`Editar ${d.credor}`}
                          className="btn-base btn-sm btn-ghost"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void atualizarEstado((atual) => excluirDividaInventario(atual, d.id), {
                              permitirDesfazer: true,
                            })
                          }
                          aria-label={`Remover ${d.credor}`}
                          className="btn-base btn-sm btn-ghost"
                          style={{ color: 'var(--color-danger)' }}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Monthly debt budget input */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <MoneyInput
                label="Verba mensal total para pagar dívidas (mínimos + extra)"
                value={verbaStr}
                onChange={(raw, c) => {
                  setVerbaEditadaManual(true);
                  setVerbaStr(raw);
                  setVerbaC(c);
                }}
                helperText={`Soma dos mínimos atuais: ${fmt(somaMinimos)}/mês.`}
              />
              {simulacaoEstrategia?.verbaInsuficienteParaMinimos && (
                <div
                  className="rounded-xl p-3 text-xs border"
                  style={{
                    backgroundColor: 'var(--color-danger-bg)',
                    borderColor: 'var(--color-danger-border)',
                    color: 'var(--color-danger)',
                  }}
                >
                  <strong>Os mínimos não cabem nessa verba:</strong> antes de acelerar uma dívida
                  isolada, negocie a estrutura inteira com os credores (Guia p. 12 e p. 19).
                </div>
              )}
            </div>

            {simulacaoEstrategia && simulacaoEstrategia.alertaGarantiaEssencial.length > 0 && (
              <div
                className="rounded-xl p-3.5 border flex items-start gap-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--color-warning-bg)',
                  borderColor: 'var(--color-warning-border)',
                }}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-warning)' }} />
                <span>
                  <strong>Atenção à ordem por consequência:</strong>{' '}
                  {simulacaoEstrategia.alertaGarantiaEssencial.join(', ')} envolve bem/serviço
                  essencial. Proteger moradia ou veículo vem antes de qualquer escolha por taxa.
                </span>
              </div>
            )}

            {/* Non-amortizing / runaway interest warning */}
            {simulacaoEstrategia &&
              !simulacaoEstrategia.verbaInsuficienteParaMinimos &&
              (!simulacaoEstrategia.avalanche.quitouTudo ||
                !simulacaoEstrategia.bolaDeNeve.quitouTudo) && (
                <div
                  className="rounded-xl p-3.5 text-xs border flex items-start gap-2"
                  style={{
                    backgroundColor: 'var(--color-danger-bg)',
                    borderColor: 'var(--color-danger-border)',
                    color: 'var(--color-danger)',
                  }}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>Atenção: com essa verba, a dívida não quita.</strong> Os juros mensais
                    superam ou empatam com o valor pago. Antes de tentar pagar isoladamente,
                    negocie redução de taxa/CET ou amplie a verba mensal.
                  </span>
                </div>
              )}

            {/* Side-by-side Strategy Comparison */}
            {simulacaoEstrategia && !simulacaoEstrategia.verbaInsuficienteParaMinimos && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div
                  className="rounded-2xl p-4 border-2 space-y-2"
                  style={{
                    backgroundColor: 'var(--color-primary-soft)',
                    borderColor: 'var(--color-primary)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm">
                      <Flame className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                      Avalanche (Maior taxa)
                    </span>
                    {simulacaoEstrategia.avalanche.quitouTudo &&
                      simulacaoEstrategia.bolaDeNeve.quitouTudo &&
                      simulacaoEstrategia.economiaJurosAvalancheCentavos > 0 && (
                        <Badge variant="positivo">
                          Economiza {fmt(simulacaoEstrategia.economiaJurosAvalancheCentavos)}
                        </Badge>
                      )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-[11px] sm:text-xs pt-1">
                    <div className="min-w-0">
                      <p style={{ color: 'var(--color-text-muted)' }}>1ª quitação</p>
                      <strong className="text-xs sm:text-sm tabular-nums block truncate">
                        {simulacaoEstrategia.avalanche.primeiraQuitacaoMes
                          ? `Mês ${simulacaoEstrategia.avalanche.primeiraQuitacaoMes}`
                          : '—'}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <p style={{ color: 'var(--color-text-muted)' }}>Prazo total</p>
                      <strong className="text-xs sm:text-sm tabular-nums block truncate">
                        {simulacaoEstrategia.avalanche.quitouTudo
                          ? `${simulacaoEstrategia.avalanche.prazoTotalMeses} meses`
                          : 'Não quita'}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <p style={{ color: 'var(--color-text-muted)' }}>Juros totais</p>
                      <strong className="text-xs sm:text-sm tabular-nums block truncate">
                        {simulacaoEstrategia.avalanche.quitouTudo
                          ? fmt(simulacaoEstrategia.avalanche.totalJurosCentavos)
                          : 'Crescente'}
                      </strong>
                    </div>
                  </div>
                </div>

                <div
                  className="rounded-2xl p-4 border space-y-2"
                  style={{
                    backgroundColor: 'var(--color-surface-subtle)',
                    borderColor: 'var(--color-border-strong)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm">
                      <Snowflake className="w-4 h-4" style={{ color: 'var(--color-info)' }} />
                      Bola de Neve (Menor saldo)
                    </span>
                    {simulacaoEstrategia.mesesMaisRapidoPrimeiraQuitacaoBolaDeNeve > 0 && (
                      <Badge variant="info">
                        1ª quitação {simulacaoEstrategia.mesesMaisRapidoPrimeiraQuitacaoBolaDeNeve}m
                        antes
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2 text-[11px] sm:text-xs pt-1">
                    <div className="min-w-0">
                      <p style={{ color: 'var(--color-text-muted)' }}>1ª quitação</p>
                      <strong className="text-xs sm:text-sm tabular-nums block truncate">
                        {simulacaoEstrategia.bolaDeNeve.primeiraQuitacaoMes
                          ? `Mês ${simulacaoEstrategia.bolaDeNeve.primeiraQuitacaoMes}`
                          : '—'}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <p style={{ color: 'var(--color-text-muted)' }}>Prazo total</p>
                      <strong className="text-xs sm:text-sm tabular-nums block truncate">
                        {simulacaoEstrategia.bolaDeNeve.quitouTudo
                          ? `${simulacaoEstrategia.bolaDeNeve.prazoTotalMeses} meses`
                          : 'Não quita'}
                      </strong>
                    </div>
                    <div className="min-w-0">
                      <p style={{ color: 'var(--color-text-muted)' }}>Juros totais</p>
                      <strong className="text-xs sm:text-sm tabular-nums block truncate">
                        {simulacaoEstrategia.bolaDeNeve.quitouTudo
                          ? fmt(simulacaoEstrategia.bolaDeNeve.totalJurosCentavos)
                          : 'Crescente'}
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 2. Amortizar ou Investir? + Price vs SAC (PDF pp. 15, 21) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center gap-2">
            <Scale className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
            <div>
              <h3 className="font-display font-bold text-base">Amortizar ou investir?</h3>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Compare juros evitados com o retorno líquido após IR no mesmo prazo (Guia p. 21).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="ai-taxa-div" className="block text-xs font-semibold mb-1">
                Juros da dívida (% a.m.)
              </label>
              <input
                id="ai-taxa-div"
                type="text"
                inputMode="decimal"
                value={taxaDivMensalPct}
                onChange={(e) => setTaxaDivMensalPct(e.target.value)}
                className="input-field text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ai-prazo" className="block text-xs font-semibold mb-1">
                Prazo aplicação
              </label>
              <select
                id="ai-prazo"
                value={prazoAppDias}
                onChange={(e) => setPrazoAppDias(Number(e.target.value))}
                className="input-field text-sm"
              >
                <option value={180}>Até 180d (IR 22,5%)</option>
                <option value={360}>181–360d (IR 20%)</option>
                <option value={365}>361–720d (IR 17,5%)</option>
                <option value={730}>Acima 720d (IR 15%)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-taxa-app" className="block text-xs font-semibold mb-1">
                Aplicação bruta (% a.a.)
              </label>
              <input
                id="ai-taxa-app"
                type="text"
                inputMode="decimal"
                value={taxaAppAnualPct}
                onChange={(e) => setTaxaAppAnualPct(e.target.value)}
                className="input-field text-sm tabular-nums"
              />
            </div>
          </div>

          <div
            className="rounded-xl p-3.5 border space-y-1.5"
            style={{
              backgroundColor:
                amortVsInvest.vantagem === 'amortizar'
                  ? 'var(--color-primary-soft)'
                  : 'var(--color-surface-subtle)',
              borderColor:
                amortVsInvest.vantagem === 'amortizar'
                  ? 'var(--color-primary-subtle)'
                  : 'var(--color-border)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase" style={{ color: 'var(--color-primary)' }}>
                Retorno bruto de equilíbrio exigido
              </span>
              <Badge variant={amortVsInvest.vantagem === 'amortizar' ? 'positivo' : 'info'}>
                {amortVsInvest.retornoBrutoEquilibrioAnualPct.toLocaleString('pt-BR')}% brutos a.a.
              </Badge>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {amortVsInvest.explicacao}
            </p>
            <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
              Lembrete: preserve antes a liquidez para imprevistos para não voltar a um crédito mais
              caro.
            </p>
          </div>
        </Card>

        {/* Price vs SAC Quick Comparator (PDF p. 15) */}
        <Card padding="lg" className="space-y-4">
          <div className="flex items-center gap-2">
            <Landmark className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
            <div>
              <h3 className="font-display font-bold text-base">Price vs. SAC (Mesmo prazo e taxa)</h3>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Entenda a diferença entre prestação fixa (Price) e amortização constante (SAC, p. 15).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <MoneyInput
              label="Capital financiado"
              value={psSaldoStr}
              onChange={(raw, c) => {
                setPsSaldoStr(raw);
                setPsSaldoC(c);
              }}
            />
            <div>
              <label htmlFor="ps-taxa" className="block text-sm font-medium mb-1.5">
                Juros (% a.m.)
              </label>
              <input
                id="ps-taxa"
                type="text"
                inputMode="decimal"
                value={psTaxaPct}
                onChange={(e) => setPsTaxaPct(e.target.value)}
                className="input-field tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ps-prazo" className="block text-sm font-medium mb-1.5">
                Prazo (meses)
              </label>
              <input
                id="ps-prazo"
                type="text"
                inputMode="numeric"
                value={psPrazo}
                onChange={(e) => setPsPrazo(e.target.value.replace(/\D/g, '').slice(0, 3))}
                className="input-field tabular-nums"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse">
              <thead>
                <tr
                  className="border-b text-left text-[11px] uppercase"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                >
                  <th className="py-1.5">Sistema</th>
                  <th className="py-1.5 text-right">1ª parcela</th>
                  <th className="py-1.5 text-right">Última</th>
                  <th className="py-1.5 text-right">Juros totais</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <tr className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                  <td className="py-2 font-semibold">Price</td>
                  <td className="py-2 text-right">{fmt(priceVsSac.price.primeiraPrestacaoCentavos)}</td>
                  <td className="py-2 text-right">{fmt(priceVsSac.price.ultimaPrestacaoCentavos)}</td>
                  <td className="py-2 text-right font-semibold">{fmt(priceVsSac.price.totalJurosCentavos)}</td>
                </tr>
                <tr>
                  <td className="py-2 font-semibold">SAC</td>
                  <td className="py-2 text-right">{fmt(priceVsSac.sac.primeiraPrestacaoCentavos)}</td>
                  <td className="py-2 text-right">{fmt(priceVsSac.sac.ultimaPrestacaoCentavos)}</td>
                  <td className="py-2 text-right font-semibold" style={{ color: 'var(--color-success)' }}>
                    {fmt(priceVsSac.sac.totalJurosCentavos)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            O SAC economiza{' '}
            <strong style={{ color: 'var(--color-success)' }}>
              {fmt(priceVsSac.economiaJurosSacCentavos)}
            </strong>{' '}
            em juros, exigindo{' '}
            <strong>{fmt(priceVsSac.diferencaPrimeiraPrestacaoSacCentavos)}</strong> a mais de caixa
            na 1ª prestação.
          </p>
        </Card>
      </div>

      {/* 3. Negotiation Ceiling, Copyable Scripts & Rights (PDF pp. 13, 18–20) */}
      <Card padding="lg" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-lg">
              Roteiro de negociação, limite realista e seus direitos
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              Antes de ligar ou aceitar um acordo, calcule o máximo que cabe em um mês fraco e peça
              todas as condições por escrito (Guia pp. 13, 18–20).
            </p>
          </div>
          <Badge variant={analise.negociacao.superendividamentoSinal ? 'critico' : 'positivo'}>
            Teto seguro: <MoneyText value={analise.negociacao.limiteMensalRealistaCentavos} />/mês
          </Badge>
        </div>

        {/* Calculation breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="surface-subtle p-3">
            <p style={{ color: 'var(--color-text-muted)' }}>Renda conservadora</p>
            <p className="font-bold text-sm mt-0.5 tabular-nums">
              {fmt(analise.negociacao.rendaConservadoraCentavos)}
            </p>
          </div>
          <div className="surface-subtle p-3">
            <p style={{ color: 'var(--color-text-muted)' }}>Essenciais</p>
            <p className="font-bold text-sm mt-0.5 tabular-nums">
              −{fmt(analise.negociacao.essenciaisCentavos)}
            </p>
          </div>
          <div className="surface-subtle p-3">
            <p style={{ color: 'var(--color-text-muted)' }}>Faturas + margem</p>
            <p className="font-bold text-sm mt-0.5 tabular-nums">
              −{fmt(analise.negociacao.outrasObrigacoesCentavos + analise.negociacao.margemSegurancaCentavos)}
            </p>
          </div>
          <div
            className="p-3 rounded-xl border"
            style={{
              backgroundColor: 'var(--color-primary-soft)',
              borderColor: 'var(--color-primary-subtle)',
            }}
          >
            <p style={{ color: 'var(--color-primary)' }}>Máximo p/ acordo</p>
            <p className="font-display font-extrabold text-base mt-0.5 tabular-nums">
              {fmt(analise.negociacao.limiteMensalRealistaCentavos)}
            </p>
          </div>
        </div>

        {/* Copyable scripts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            {
              id: 'inicio',
              titulo: 'Mensagem para iniciar a negociação',
              texto: analise.negociacao.roteiroInicio,
            },
            {
              id: 'contra',
              titulo: 'Contraproposta com seu limite realista',
              texto: analise.negociacao.roteiroContraproposta,
            },
          ].map((rot) => (
            <div key={rot.id} className="surface-subtle p-3.5 space-y-2.5 flex flex-col justify-between">
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-primary)' }}>
                  {rot.titulo}
                </p>
                <p className="text-xs leading-relaxed italic" style={{ color: 'var(--color-text-secondary)' }}>
                  &ldquo;{mask(rot.texto)}&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copiarTexto(rot.id, rot.texto)}
                className="btn-base btn-sm btn-secondary w-full"
              >
                {copiadoId === rot.id ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copiar roteiro
                  </>
                )}
              </button>
            </div>
          ))}
        </div>

        {/* Key Legal Safeguards (PDF pp. 13, 19, 20) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="surface-subtle p-3 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
              Limites legais de juros (Cartão e Cheque Especial)
            </p>
            <p style={{ color: 'var(--color-text-secondary)' }}>
              Cheque especial PF tem teto de <strong>8% ao mês</strong>. Para dívidas do rotativo e
              parcelamento da fatura originadas a partir de 03/01/2024, juros e encargos são
              limitados a <strong>100% da dívida original</strong>.
            </p>
          </div>
          <div className="surface-subtle p-3 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
              Liquidação antecipada & Superendividamento (CDC)
            </p>
            <p style={{ color: 'var(--color-text-secondary)' }}>
              O <strong>art. 52, §2º do CDC</strong> garante redução proporcional de juros na
              quitação antecipada. Se as dívidas não couberem preservando o mínimo existencial, o{' '}
              <strong>art. 104-A</strong> prevê conciliação conjunta (Procon / Defensoria) de até 5
              anos.
            </p>
          </div>
        </div>
      </Card>

      {/* Modal: Add Debt to Inventory */}
      <Modal
        open={modalNovaDiv}
        onClose={() => setModalNovaDiv(false)}
        title="Adicionar dívida ao inventário"
        subtitle="Use a mesma data-base sempre que possível (Ficha p. 53)."
      >
        <form onSubmit={handleSalvarNovaDivida} className="space-y-3.5">
          <div>
            <label htmlFor="div-credor" className="block text-sm font-medium mb-1">
              Credor / descrição
            </label>
            <input
              id="div-credor"
              type="text"
              required
              value={dCredor}
              onChange={(e) => setDCredor(e.target.value)}
              placeholder="Ex.: Rotativo Cartão A, Cheque Especial, Financiamento"
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="div-mod" className="block text-sm font-medium mb-1">
              Modalidade
            </label>
            <select
              id="div-mod"
              value={dMod}
              onChange={(e) => setDMod(e.target.value as ModalidadeDivida)}
              className="input-field"
            >
              {(Object.keys(MODALIDADE_LABELS) as ModalidadeDivida[]).map((k) => (
                <option key={k} value={k}>
                  {MODALIDADE_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <MoneyInput
              label="Saldo para quitação hoje"
              value={dSaldoStr}
              onChange={(raw, c) => {
                setDSaldoStr(raw);
                setDSaldoC(c);
              }}
              placeholder="Ex.: 3.000,00"
            />
            <MoneyInput
              label="Pagamento mínimo / parcela"
              value={dMinStr}
              onChange={(raw, c) => {
                setDMinStr(raw);
                setDMinC(c);
              }}
              placeholder="Ex.: 255,00"
            />
          </div>

          <div>
            <label htmlFor="div-taxa" className="block text-sm font-medium mb-1">
              Taxa de juros mensal (% a.m.)
            </label>
            <input
              id="div-taxa"
              type="text"
              inputMode="decimal"
              value={dTaxaPct}
              onChange={(e) => setDTaxaPct(e.target.value)}
              placeholder="Ex.: 7,80"
              className="input-field tabular-nums"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={dGarantia}
                onChange={(e) => setDGarantia(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
              />
              <span>
                Envolve garantia de moradia, veículo ou serviço indispensável (prioridade por
                consequência)
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-xs sm:text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={dAtraso}
                onChange={(e) => setDAtraso(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
              />
              <span>Está em atraso ou com notificação de vencimento crítico</span>
            </label>
          </div>

          {erroDivida && (
            <p className="text-xs font-medium" role="alert" style={{ color: 'var(--color-danger)' }}>
              {erroDivida}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalNovaDiv(false)}
              className="btn-base btn-secondary"
            >
              Cancelar
            </button>
            <button type="submit" className="btn-base btn-primary">
              {editandoDividaId ? 'Salvar alterações' : 'Salvar no inventário'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
