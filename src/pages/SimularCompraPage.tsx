import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Clock, ExternalLink, Plus, Scale, ShoppingBag, Trash2 } from 'lucide-react';
import { useApp } from '../state/AppContext';
import {
  calcularQuantoCabeGastarHoje,
  simularCompraCabeComprar,
  simularPlanoGastosFuturos,
  type ItemGastoFuturoSimulado,
} from '../domain/cashflow';
import { calcularAVistaVsParcelado } from '../domain/calculators';
import { avaliarAlertasSimulacaoCompra } from '../domain/alerts';
import { registrarCompraCartao, registrarMovimentoCaixa } from '../domain/actions';
import {
  adicionarDias,
  adicionarMeses,
  compararCompetencias,
  compararDatas,
  extrairCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
  resolverDiaNoMes,
  ultimoDiaDoMes,
} from '../domain/date';
import { distribuirParcelas, formatBRL, mascararTextoSePrivado, parsePercentualBR } from '../domain/money';
import type { Centavos, DataCivil } from '../domain/types';
import {
  AlertBanner,
  Badge,
  Card,
  MoneyInput,
  MoneyText,
} from '../components/ui/Primitives';
import { AssistantPageGuide } from '../components/ui/AssistantPageGuide';

export const SimularCompraPage: React.FC = () => {
  const { estado, competenciaSelecionada, atualizarEstado, setRota, navegarPara, privacidade } = useApp();
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);
  const compHoje = extrairCompetencia(estado.dataReferenciaHoje);

  const [descricao, setDescricao] = useState('');
  const [valorStr, setValorStr] = useState('300,00');
  const [valorC, setValorC] = useState<Centavos | null>(30000);
  const [meio, setMeio] = useState<'credito' | 'pix' | 'debito' | 'dinheiro'>(
    estado.cartoes.length > 0 ? 'credito' : 'pix',
  );
  const [cartaoId, setCartaoId] = useState(estado.cartoes[0]?.id ?? '');
  const [parcelas, setParcelas] = useState(3);
  const [primeiroMes, setPrimeiroMes] = useState(competenciaSelecionada);
  const [gastarAntesSalario, setGastarAntesSalario] = useState(true);
  const [cestaGastos, setCestaGastos] = useState<ItemGastoFuturoSimulado[]>([]);
  const [horizonteTabela, setHorizonteTabela] = useState<'6meses' | 'parcelas'>('6meses');
  const [categoriaId, setCategoriaId] = useState(
    estado.categorias.find((c) => c.id === 'outros')?.id ?? estado.categorias[0]?.id ?? '',
  );
  const [ofertaAVistaStr, setOfertaAVistaStr] = useState('');
  const [ofertaAVistaC, setOfertaAVistaC] = useState<Centavos | null>(null);
  const [encargosParteStr, setEncargosParteStr] = useState('');
  const [encargosParteC, setEncargosParteC] = useState<Centavos | null>(null);
  const [taxaRendimentoMensalPct, setTaxaRendimentoMensalPct] = useState('0,85');
  const [primeiraNoAto, setPrimeiraNoAto] = useState(false);

  // Keep selected card and first month synchronized if cards or top month selector change
  useEffect(() => {
    setPrimeiroMes(competenciaSelecionada);
  }, [competenciaSelecionada]);

  useEffect(() => {
    if (estado.cartoes.length === 0) {
      if (meio === 'credito') setMeio('pix');
      setCartaoId('');
    } else if (!estado.cartoes.some((c) => c.id === cartaoId)) {
      setCartaoId(estado.cartoes[0].id);
    }
  }, [estado.cartoes, cartaoId, meio]);

  const proxSalRef = useMemo(
    () => calcularQuantoCabeGastarHoje(estado).proximaEntradaSalarialData,
    [estado],
  );
  const temFolha = estado.folha !== null;

  const simulacao = useMemo(() => {
    if (!valorC || valorC <= 0) return null;
    return simularCompraCabeComprar(estado, {
      valorTotalCentavos: valorC,
      meioPagamento: meio,
      cartaoId: meio === 'credito' ? cartaoId : null,
      quantidadeParcelas: meio === 'credito' ? parcelas : 1,
      primeiroMesVencimento: primeiroMes,
      categoriaId: categoriaId || null,
      gastarAntesDoProximoSalario: gastoAntesSalarioEfetivo(
        meio,
        primeiroMes,
        compHoje,
        gastarAntesSalario,
        temFolha,
        proxSalRef,
      ),
    });
  }, [estado, valorC, meio, cartaoId, parcelas, primeiroMes, categoriaId, compHoje, gastarAntesSalario, temFolha, proxSalRef]);

  const planoCesta = useMemo(() => {
    if (cestaGastos.length === 0) return null;
    const itensCombinados: ItemGastoFuturoSimulado[] = [...cestaGastos];
    if (valorC && valorC > 0) {
      itensCombinados.push({
        id: 'item-em-edicao',
        descricao: descricao.trim() || 'Gasto atual em teste',
        valorTotalCentavos: valorC,
        meioPagamento: meio,
        cartaoId: meio === 'credito' ? cartaoId : null,
        categoriaId: categoriaId || null,
        quantidadeParcelas: meio === 'credito' ? parcelas : 1,
        primeiroMesVencimento: primeiroMes,
        gastarAntesDoProximoSalario: gastoAntesSalarioEfetivo(
          meio,
          primeiroMes,
          compHoje,
          gastarAntesSalario,
          temFolha,
          proxSalRef,
        ),
      });
    }
    return simularPlanoGastosFuturos(estado, itensCombinados, {}, 6);
  }, [
    cestaGastos,
    estado,
    valorC,
    descricao,
    meio,
    cartaoId,
    categoriaId,
    parcelas,
    primeiroMes,
    compHoje,
    gastarAntesSalario,
    temFolha,
    proxSalRef,
  ]);

  const adicionarGastoNaCesta = () => {
    if (!valorC || valorC <= 0) return;
    const novo: ItemGastoFuturoSimulado = {
      id: `fut-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      descricao: descricao.trim() || `Gasto futuro ${cestaGastos.length + 1}`,
      valorTotalCentavos: valorC,
      meioPagamento: meio,
      cartaoId: meio === 'credito' ? cartaoId : null,
      categoriaId: categoriaId || null,
      quantidadeParcelas: meio === 'credito' ? parcelas : 1,
      primeiroMesVencimento: primeiroMes,
      gastarAntesDoProximoSalario: gastoAntesSalarioEfetivo(
        meio,
        primeiroMes,
        compHoje,
        gastarAntesSalario,
        temFolha,
        proxSalRef,
      ),
    };
    setCestaGastos((prev) => [...prev, novo]);
    setDescricao('');
    setValorStr('');
    setValorC(null);
  };

  const alertasSimulacao = useMemo(() => {
    if (!simulacao) return [];
    return avaliarAlertasSimulacaoCompra(simulacao, {
      ofertaAVistaCentavos: meio === 'credito' ? ofertaAVistaC : null,
      encargosAParteCentavos: meio === 'credito' ? Math.max(0, encargosParteC ?? 0) : 0,
    });
  }, [simulacao, meio, ofertaAVistaC, encargosParteC]);

  // Exact Present Value & Equilibrium Monthly Yield analysis (PDF p. 57)
  const analiseAVistaVsParcelado = useMemo(() => {
    if (meio !== 'credito' || !valorC || valorC <= 0 || !ofertaAVistaC || ofertaAVistaC <= 0 || parcelas < 2) {
      return null;
    }
    const taxaNum = Math.max(0, parsePercentualBR(taxaRendimentoMensalPct) ?? 0);
    const parcelasExatas = distribuirParcelas(valorC, parcelas);
    return calcularAVistaVsParcelado(
      ofertaAVistaC,
      parcelasExatas[0] ?? 0,
      parcelas,
      Math.round(taxaNum * 100),
      primeiraNoAto,
      {
        encargosNoAtoCentavos: Math.max(0, encargosParteC ?? 0),
        parcelasExatasCentavos: parcelasExatas,
      },
    );
  }, [meio, valorC, ofertaAVistaC, encargosParteC, parcelas, taxaRendimentoMensalPct, primeiraNoAto]);

  const alertasSimulacaoVisiveis = useMemo(
    () =>
      analiseAVistaVsParcelado
        ? alertasSimulacao.filter((al) => al.regra !== 'avista_ou_parcelado')
        : alertasSimulacao,
    [alertasSimulacao, analiseAVistaVsParcelado],
  );

  const gatilhoImpulsoCentavos = estado.perfilFinanceiro?.valorGatilhoImpulsoCentavos ?? 15000;
  const mostrarRegraPausaImpulso =
    valorC !== null && valorC >= gatilhoImpulsoCentavos && !simulacao?.cabeSemNegativar;

  const mesesOpcoes = useMemo(() => {
    const lista = [0, 1, 2, 3, 4, 5].map((d) => adicionarMeses(compHoje, d));
    if (primeiroMes && !lista.includes(primeiroMes)) {
      lista.push(primeiroMes);
      lista.sort();
    }
    return lista;
  }, [compHoje, primeiroMes]);

  const itensParaEfetivar = useMemo<ItemGastoFuturoSimulado[]>(() => {
    const lista: ItemGastoFuturoSimulado[] = [...cestaGastos];
    if (valorC && valorC > 0) {
      lista.push({
        id: 'item-atual-efetivar',
        descricao: descricao.trim() || 'Compra simulada',
        valorTotalCentavos: valorC,
        meioPagamento: meio,
        cartaoId: meio === 'credito' ? cartaoId : null,
        categoriaId: categoriaId || null,
        quantidadeParcelas: meio === 'credito' ? parcelas : 1,
        primeiroMesVencimento: primeiroMes,
        gastarAntesDoProximoSalario: gastoAntesSalarioEfetivo(
          meio,
          primeiroMes,
          compHoje,
          gastarAntesSalario,
          temFolha,
          proxSalRef,
        ),
      });
    }
    return lista;
  }, [cestaGastos, valorC, descricao, meio, cartaoId, categoriaId, parcelas, primeiroMes, compHoje, gastarAntesSalario, temFolha, proxSalRef]);

  const handleEfetivarCompra = async () => {
    if (itensParaEfetivar.length === 0) return;

    const temCartao = itensParaEfetivar.some((i) => i.meioPagamento === 'credito' && i.cartaoId);
    const temCaixa = itensParaEfetivar.some((i) => i.meioPagamento !== 'credito' || !i.cartaoId);

    const ok = await atualizarEstado(
      (atual) => {
        let prox = atual;
        const compHojeAtual = extrairCompetencia(atual.dataReferenciaHoje);
        const contaPadrao =
          atual.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
          atual.contas[0]?.id ??
          'principal';

        for (const item of itensParaEfetivar) {
          if (item.meioPagamento === 'credito' && item.cartaoId) {
            prox = registrarCompraCartao(prox, {
              cartaoId: item.cartaoId,
              descricao: item.descricao,
              categoriaId: item.categoriaId ?? null,
              dataCompra: atual.dataReferenciaHoje,
              valorTotalCentavos: item.valorTotalCentavos,
              quantidadeParcelas: item.quantidadeParcelas,
              primeiroMesVencimento: item.primeiroMesVencimento,
            }).estado;
          } else {
            const ehFuturoOuPosSalario =
              compararCompetencias(item.primeiroMesVencimento, compHojeAtual) > 0 ||
              item.gastarAntesDoProximoSalario === false;
            let dataPrevista = atual.dataReferenciaHoje;
            if (ehFuturoOuPosSalario) {
              if (item.primeiroMesVencimento === compHojeAtual) {
                dataPrevista =
                  proxSalRef && extrairCompetencia(proxSalRef) === compHojeAtual
                    ? adicionarDias(proxSalRef, 1)
                    : ultimoDiaDoMes(compHojeAtual);
              } else if (compararCompetencias(item.primeiroMesVencimento, compHojeAtual) > 0) {
                dataPrevista =
                  atual.folha?.diaHabitualCredito != null
                    ? adicionarDias(
                        resolverDiaNoMes(
                          item.primeiroMesVencimento,
                          atual.folha.diaHabitualCredito,
                        ),
                        1,
                      )
                    : `${item.primeiroMesVencimento}-05`;
              }
              if (compararDatas(dataPrevista, atual.dataReferenciaHoje) < 0) {
                dataPrevista = atual.dataReferenciaHoje;
              }
            }

            prox = registrarMovimentoCaixa(prox, {
              tipo: 'saida',
              descricao: item.descricao,
              valorCentavos: item.valorTotalCentavos,
              contaId: contaPadrao,
              categoriaId: item.categoriaId ?? null,
              meioPagamento: item.meioPagamento === 'credito' ? 'pix' : item.meioPagamento,
              data: dataPrevista,
              mesFinanciado: item.primeiroMesVencimento,
              estadoInicial: ehFuturoOuPosSalario ? 'previsto' : 'confirmado',
            }).estado;
          }
        }
        return prox;
      },
      {
        permitirDesfazer: true,
        toast:
          itensParaEfetivar.length > 1
            ? {
                tipo: 'sucesso',
                titulo: `${itensParaEfetivar.length} gastos registrados`,
                descricao:
                  'Gastos futuros ou pós-salário foram agendados como previstos sem descontar do saldo de hoje.',
              }
            : itensParaEfetivar[0].meioPagamento === 'credito'
              ? {
                  tipo: 'sucesso',
                  titulo: 'Compra registrada no cartão',
                  descricao: `${itensParaEfetivar[0].descricao}: ${formatBRL(itensParaEfetivar[0].valorTotalCentavos, { privacidade })} em ${itensParaEfetivar[0].quantidadeParcelas}x a partir de ${formatarCompetenciaBR(itensParaEfetivar[0].primeiroMesVencimento, true)}.`,
                }
              : {
                  tipo: 'sucesso',
                  titulo:
                    compararCompetencias(itensParaEfetivar[0].primeiroMesVencimento, compHoje) > 0 ||
                    itensParaEfetivar[0].gastarAntesDoProximoSalario === false
                      ? 'Gasto futuro agendado no calendário'
                      : 'Compra registrada no extrato',
                  descricao: `${itensParaEfetivar[0].descricao}: ${formatBRL(itensParaEfetivar[0].valorTotalCentavos, { privacidade })}.`,
                },
      },
    );
    if (ok) {
      setCestaGastos([]);
      setRota(temCartao && !temCaixa ? 'cartoes' : 'calendario');
    }
  };

  return (
    <div className="space-y-5">
      <AssistantPageGuide
        selo="Assistente • Posso Comprar?"
        tom="padrao"
        titulo="Teste qualquer compra aqui antes de passar o cartão ou o Pix."
        resumo="Digite o valor e escolha se vai pagar à vista ou parcelado. Eu mostro na hora se cabe com tranquilidade ou em qual mês vai faltar dinheiro — nada é gravado até você clicar em 'Registrar compra'."
        dicaEvitar="Não compre por impulso sem ver como ficam os próximos meses quando a parcela se junta às outras faturas."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Form Card */}
        <Card padding="lg" className="lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
            <div>
              <h2 className="font-display font-bold text-lg">Cabe comprar?</h2>
              <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                Veja quais meses ficam apertados antes de decidir. Só "Registrar compra" efetiva a operação.
              </p>
            </div>
          </div>

          <MoneyInput
            label="Valor total da compra"
            value={valorStr}
            onChange={(raw, c) => {
              setValorStr(raw);
              setValorC(c);
            }}
            size="hero"
          />

          <div>
            <label htmlFor="cc-desc" className="block text-sm font-medium mb-1">
              O que você pretende comprar? (opcional)
            </label>
            <input
              id="cc-desc"
              type="text"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: Pneu novo, eletrodoméstico, curso"
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cc-meio" className="block text-xs font-semibold mb-1">
                Meio de pagamento
              </label>
              <select
                id="cc-meio"
                value={meio}
                onChange={(e) => setMeio(e.target.value as 'credito' | 'pix' | 'debito' | 'dinheiro')}
                className="input-field"
              >
                {estado.cartoes.length > 0 && <option value="credito">Cartão de crédito</option>}
                <option value="pix">Pix</option>
                <option value="debito">Débito</option>
                <option value="dinheiro">Dinheiro</option>
              </select>
            </div>
            <div>
              <label htmlFor="cc-cat" className="block text-xs font-semibold mb-1">
                Categoria
              </label>
              <select
                id="cc-cat"
                value={categoriaId}
                onChange={(e) => setCategoriaId(e.target.value)}
                className="input-field"
              >
                {estado.categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {meio !== 'credito' && (
            <div className="surface-subtle p-3 space-y-2.5">
              <div>
                <label htmlFor="cc-mes-avista" className="block text-xs font-semibold mb-1">
                  Em qual mês você pretende fazer este gasto?
                </label>
                <select
                  id="cc-mes-avista"
                  value={primeiroMes}
                  onChange={(e) => setPrimeiroMes(e.target.value)}
                  className="input-field text-sm"
                >
                  {mesesOpcoes.map((comp) => (
                    <option key={comp} value={comp}>
                      {formatarCompetenciaBR(comp)}
                    </option>
                  ))}
                </select>
              </div>
              {primeiroMes === compHoje && (() => {
                if (!temFolha) return null;
                const proxSal = proxSalRef;
                const proxSalMes = proxSal ? extrairCompetencia(proxSal) : null;
                const salarioCaiNesteMes = proxSalMes === compHoje;

                if (proxSal && !salarioCaiNesteMes && proxSalMes) {
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                      <span style={{ color: 'var(--color-text-secondary)' }}>
                        Seu próximo salário cai em <strong>{formatarDataBR(proxSal)}</strong> (mês seguinte).
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPrimeiroMes(proxSalMes);
                        }}
                        className="btn-base btn-sm btn-secondary text-xs"
                      >
                        Simular em {formatarCompetenciaBR(proxSalMes, true)}
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold">
                      Quando dentro deste mês?
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        {
                          id: true,
                          label: 'Hoje (antes do salário)',
                          sub: 'Usa o saldo atual da conta',
                        },
                        {
                          id: false,
                          label: 'Depois que o salário cair',
                          sub: proxSal
                            ? `A partir de ${formatarDataBR(proxSal)}`
                            : 'Conta com a renda deste mês',
                        },
                      ].map((opt) => {
                        const ativo = gastarAntesSalario === opt.id;
                        return (
                          <button
                            key={String(opt.id)}
                            type="button"
                            aria-pressed={ativo}
                            onClick={() => setGastarAntesSalario(opt.id)}
                            className="p-2 rounded-xl text-left border text-xs transition-colors"
                            style={{
                              backgroundColor: ativo
                                ? 'var(--color-primary-subtle)'
                                : 'var(--color-surface)',
                              borderColor: ativo
                                ? 'var(--color-primary)'
                                : 'var(--color-border-strong)',
                            }}
                          >
                            <strong
                              className="block leading-tight"
                              style={{ color: ativo ? 'var(--color-primary)' : 'var(--color-text)' }}
                            >
                              {opt.label}
                            </strong>
                            <span
                              className="block text-[11px] mt-0.5"
                              style={{ color: 'var(--color-text-secondary)' }}
                            >
                              {opt.sub}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {meio === 'credito' && estado.cartoes.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="cc-card" className="block text-xs font-semibold mb-1">
                  Cartão
                </label>
                <select
                  id="cc-card"
                  value={cartaoId}
                  onChange={(e) => setCartaoId(e.target.value)}
                  className="input-field text-sm"
                >
                  {estado.cartoes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cc-parc" className="block text-xs font-semibold mb-1">
                  Parcelas
                </label>
                <select
                  id="cc-parc"
                  value={parcelas}
                  onChange={(e) => setParcelas(Number(e.target.value))}
                  className="input-field text-sm"
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n}x
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cc-mes" className="block text-xs font-semibold mb-1">
                  1ª fatura
                </label>
                <select
                  id="cc-mes"
                  value={primeiroMes}
                  onChange={(e) => setPrimeiroMes(e.target.value)}
                  className="input-field text-sm"
                >
                  {mesesOpcoes.map((comp) => (
                    <option key={comp} value={comp}>
                      {formatarCompetenciaBR(comp, true)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {meio === 'credito' && estado.cartoes.length > 0 && (
            <div className="surface-subtle p-3.5 space-y-2.5">
              <p className="text-xs font-semibold">
                Comparar com preço à vista (opcional)
              </p>
              <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                Se a loja der desconto no Pix/dinheiro, informe abaixo para ver a diferença real sem mexer no seu saldo.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <MoneyInput
                  label="Preço à vista (com desconto)"
                  value={ofertaAVistaStr}
                  onChange={(raw, c) => {
                    setOfertaAVistaStr(raw);
                    setOfertaAVistaC(c);
                  }}
                />
                <MoneyInput
                  label="Encargos pagos à parte"
                  value={encargosParteStr}
                  onChange={(raw, c) => {
                    setEncargosParteStr(raw);
                    setEncargosParteC(c);
                  }}
                />
              </div>

              {ofertaAVistaC !== null && ofertaAVistaC > 0 && parcelas >= 2 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t" style={{ borderColor: 'var(--color-border)' }}>
                  <div>
                    <label htmlFor="cc-rend" className="block text-[11px] font-semibold mb-1">
                      Seu rendimento líquido (% a.m.)
                    </label>
                    <input
                      id="cc-rend"
                      type="text"
                      inputMode="decimal"
                      value={taxaRendimentoMensalPct}
                      onChange={(e) => setTaxaRendimentoMensalPct(e.target.value)}
                      className="input-field min-h-[40px] text-xs tabular-nums"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs cursor-pointer pt-1 sm:pt-5">
                    <input
                      type="checkbox"
                      checked={primeiraNoAto}
                      onChange={(e) => setPrimeiraNoAto(e.target.checked)}
                      className="w-4 h-4 accent-[var(--color-primary)]"
                    />
                    <span>1ª parcela paga no ato</span>
                  </label>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2 pt-2">
            <button
              type="button"
              disabled={!valorC || valorC <= 0}
              onClick={adicionarGastoNaCesta}
              className="btn-base btn-secondary w-full"
            >
              <Plus className="w-4 h-4" />
              Somar à lista de gastos futuros ({cestaGastos.length})
            </button>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRota('hoje')}
                className="btn-base btn-secondary flex-1"
              >
                Cancelar (não comprar)
              </button>
              <button
                type="button"
                disabled={itensParaEfetivar.length === 0}
                onClick={() => void handleEfetivarCompra()}
                className="btn-base btn-primary flex-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                {itensParaEfetivar.length > 1
                  ? `Registrar lista (${itensParaEfetivar.length})`
                  : 'Registrar compra'}
              </button>
            </div>
          </div>

          {cestaGastos.length > 0 && (
            <div className="surface-subtle p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">
                  Prospecção acumulada ({cestaGastos.length}{' '}
                  {cestaGastos.length === 1 ? 'gasto' : 'gastos'} na lista)
                </span>
                <button
                  type="button"
                  onClick={() => setCestaGastos([])}
                  className="text-xs font-semibold underline"
                  style={{ color: 'var(--color-danger)' }}
                >
                  Limpar lista
                </button>
              </div>
              <div className="space-y-1.5">
                {cestaGastos.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg"
                    style={{ backgroundColor: 'var(--color-surface)' }}
                  >
                    <div className="min-w-0">
                      <strong className="block truncate">{item.descricao}</strong>
                      <span style={{ color: 'var(--color-text-muted)' }}>
                        {formatarCompetenciaBR(item.primeiroMesVencimento, true)} •{' '}
                        {item.meioPagamento === 'credito'
                          ? `${item.quantidadeParcelas}x cartão`
                          : item.primeiroMesVencimento === compHoje &&
                              item.gastarAntesDoProximoSalario === false
                            ? `${item.meioPagamento.toUpperCase()} (pós-salário)`
                            : item.meioPagamento.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <strong className="tabular-nums">
                        <MoneyText value={item.valorTotalCentavos} />
                      </strong>
                      <button
                        type="button"
                        aria-label={`Remover ${item.descricao} da lista`}
                        onClick={() =>
                          setCestaGastos((prev) => prev.filter((x) => x.id !== item.id))
                        }
                        className="p-1.5 rounded-lg"
                        style={{ color: 'var(--color-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Impact Analysis Card */}
        <div className="lg:col-span-7 space-y-4">
          {(() => {
            const ativoPlano = planoCesta !== null;
            const avaliacaoCaixa = ativoPlano
              ? planoCesta.avaliacaoCaixaHoje
              : simulacao?.avaliacaoCaixaHoje ?? null;
            const cabeTudo = ativoPlano
              ? planoCesta.cabeSemNegativar
              : simulacao?.cabeSemNegativar ?? false;
            const primeiroNeg = ativoPlano
              ? planoCesta.primeiroMesNegativo
              : simulacao?.primeiroMesNegativo ?? null;
            const impactoRes = ativoPlano
              ? planoCesta.impactoNaReservaCentavos
              : simulacao?.impactoNaReservaCentavos ?? 0;
            const mesesConferir = ativoPlano
              ? planoCesta.mesesComConferenciaNecessaria
              : simulacao?.mesesComConferenciaNecessaria ?? [];
            const mesesExibidos = ativoPlano
              ? planoCesta.meses
              : simulacao
                ? horizonteTabela === '6meses'
                  ? simulacao.projecaoCompletaMeses
                  : simulacao.mesesAfetados
                : [];

            if (!ativoPlano && !simulacao) return null;

            const inconclusivoHoje =
              avaliacaoCaixa !== null &&
              avaliacaoCaixa.aplicavel &&
              avaliacaoCaixa.inconclusivoHoje;

            const faltaHojeMasCabeDepois =
              avaliacaoCaixa !== null &&
              avaliacaoCaixa.aplicavel &&
              !avaliacaoCaixa.inconclusivoHoje &&
              !avaliacaoCaixa.cabeHojeAntesSalario &&
              avaliacaoCaixa.cabeAposProximoSalario;

            const dtProximoSalario = avaliacaoCaixa?.proximaEntradaSalarialData
              ? formatarDataBR(avaliacaoCaixa.proximaEntradaSalarialData)
              : null;

            const menorAcumuladoDepois = ativoPlano
              ? planoCesta.menorAcumuladoDepoisCentavos
              : simulacao && simulacao.projecaoCompletaMeses.length > 0
                ? Math.min(...simulacao.projecaoCompletaMeses.map((m) => m.acumuladoDepoisCentavos))
                : 0;

            const avisoMediaExibir = ativoPlano
              ? planoCesta.avisoMediaCartao
              : simulacao?.avisoMediaCartao ?? null;

            const mostrarPausaImpulsoAtiva = ativoPlano
              ? planoCesta.totalPlanejadoCentavos >= gatilhoImpulsoCentavos && !planoCesta.cabeSemNegativar
              : mostrarRegraPausaImpulso;

            return (
              <>
                <AlertBanner
                  severity={cabeTudo ? 'positivo' : 'atencao'}
                  title={
                    inconclusivoHoje
                      ? 'Falta confirmar datas ou valores pendentes antes de gastar hoje'
                      : faltaHojeMasCabeDepois
                        ? `Hoje ainda não cabe — mas cabe depois que o salário cair${dtProximoSalario ? ` em ${dtProximoSalario}` : ''}`
                        : cabeTudo
                          ? ativoPlano
                            ? `Todos os gastos planejados (${formatBRL(planoCesta.totalPlanejadoCentavos, { privacidade })}) cabem sem negativar`
                            : 'A compra cabe nos meses simulados sem negativar o resultado'
                          : `Atenção: ${ativoPlano ? 'esta lista de gastos' : 'esta compra'} aperta ${primeiroNeg ? formatarCompetenciaBR(primeiroNeg) : 'o planejamento'}`
                  }
                  description={
                    inconclusivoHoje
                      ? 'Há faturas, vencimentos ou encargos em aberto sem confirmação no horizonte atual. Confirme essas pendências em Início/Cartões para liberar um valor seguro hoje.'
                      : faltaHojeMasCabeDepois && avaliacaoCaixa
                        ? `Hoje faltam ${formatBRL(avaliacaoCaixa.faltaHojeCentavos, { privacidade })} para segurar até ${dtProximoSalario ?? 'o próximo salário'} sem entrar no negativo. Esperando o salário cair, os próximos meses fecham no azul (impacto final: ${formatBRL(impactoRes, { privacidade, mostrarSinal: true })}).`
                        : `Impacto acumulado na sobra/reserva ao final do horizonte: ${formatBRL(impactoRes, { privacidade, mostrarSinal: true })}.`
                  }
                />

                {/* Snapshot strip: Today's Balance -> Free until Salary -> Lowest 6-month Accumulated Balance */}
                {avaliacaoCaixa && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <Card padding="sm">
                      <span className="block text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        Saldo real hoje
                      </span>
                      <strong className="font-display text-base tabular-nums">
                        <MoneyText value={avaliacaoCaixa.saldoAtualContaCentavos} colorize />
                      </strong>
                    </Card>
                    <Card padding="sm">
                      <span className="block text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        Livre até o salário{dtProximoSalario ? ` (${dtProximoSalario})` : ''}
                      </span>
                      <strong className="font-display text-base tabular-nums">
                        {avaliacaoCaixa.inconclusivoHoje ? (
                          <span style={{ color: 'var(--color-warning)' }}>A confirmar</span>
                        ) : (
                          <MoneyText value={avaliacaoCaixa.saldoLivreAntesSalarioCentavos} colorize />
                        )}
                      </strong>
                    </Card>
                    <Card padding="sm">
                      <span className="block text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        Menor acumulado (após gasto)
                      </span>
                      <strong className="font-display text-base tabular-nums">
                        <MoneyText value={menorAcumuladoDepois} colorize />
                      </strong>
                    </Card>
                  </div>
                )}

                {avisoMediaExibir && (
                  <AlertBanner
                    severity="info"
                    title="Cartão com previsão por média mensal"
                    description={avisoMediaExibir}
                  />
                )}

                {mesesConferir.length > 0 && (
                  <AlertBanner
                    severity="atencao"
                    title="Meses que exigem conferência antes de comprar"
                    description={`Faturas ainda sem total informado em: ${mesesConferir.map((m) => formatarCompetenciaBR(m, true)).join(', ')}.`}
                  />
                )}

                {mostrarPausaImpulsoAtiva && (
                  <div
                    className="rounded-2xl p-3.5 border flex items-start gap-2.5 text-xs leading-relaxed"
                    style={{
                      backgroundColor: 'var(--color-warning-bg)',
                      borderColor: 'var(--color-warning-border)',
                      color: 'var(--color-text)',
                    }}
                  >
                    <Clock className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-warning)' }} />
                    <span>
                      <strong>Regra anti-impulso (Guia p. 11):</strong>{' '}
                      {ativoPlano ? 'esta lista de gastos' : 'esta compra'} passa de{' '}
                      {formatBRL(gatilhoImpulsoCentavos, { privacidade })} e aperta o planejamento.
                      Se não for essencial, experimente esperar 24 horas (ou 7 dias) antes de decidir.
                    </span>
                  </div>
                )}

                {!ativoPlano && analiseAVistaVsParcelado && (
                  <Card padding="md" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm">
                        <Scale className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                        Desconto à vista ou parcelamento? (Valor Presente — p. 57)
                      </span>
                      <Badge
                        variant={
                          analiseAVistaVsParcelado.melhorEscolha === 'a_vista'
                            ? 'positivo'
                            : analiseAVistaVsParcelado.melhorEscolha === 'parcelado'
                              ? 'info'
                              : 'neutro'
                        }
                      >
                        {analiseAVistaVsParcelado.melhorEscolha === 'a_vista'
                          ? 'À vista compensa mais'
                          : analiseAVistaVsParcelado.melhorEscolha === 'parcelado'
                            ? 'Parcelado compensa mais'
                            : 'Empate econômico'}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="surface-subtle p-2.5">
                        <span className="block" style={{ color: 'var(--color-text-muted)' }}>
                          Preço à vista
                        </span>
                        <strong className="text-sm tabular-nums">
                          <MoneyText value={analiseAVistaVsParcelado.precoAVistaCentavos} />
                        </strong>
                      </div>
                      <div className="surface-subtle p-2.5">
                        <span className="block" style={{ color: 'var(--color-text-muted)' }}>
                          Valor hoje das {parcelas}x
                        </span>
                        <strong className="text-sm tabular-nums">
                          <MoneyText value={analiseAVistaVsParcelado.valorPresenteParcelasCentavos} />
                        </strong>
                      </div>
                      <div className="surface-subtle p-2.5">
                        <span className="block" style={{ color: 'var(--color-text-muted)' }}>
                          Taxa de equilíbrio
                        </span>
                        <strong className="text-sm tabular-nums" style={{ color: 'var(--color-primary)' }}>
                          {analiseAVistaVsParcelado.taxaEquilibrioMensalPct !== null
                            ? `${analiseAVistaVsParcelado.taxaEquilibrioMensalPct.toLocaleString('pt-BR')}% a.m.`
                            : 'Imbatível à vista'}
                        </strong>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                      Diferença econômica a valor presente:{' '}
                      <strong>
                        <MoneyText value={analiseAVistaVsParcelado.economiaValorPresenteCentavos} />
                      </strong>
                      {analiseAVistaVsParcelado.descontoNominalCentavos <= 0 ? (
                        <>
                          . Como não há desconto real no preço à vista, parcelar sem juros tende a ser mais vantajoso — desde que as parcelas caibam no orçamento dos próximos meses.
                        </>
                      ) : analiseAVistaVsParcelado.taxaEquilibrioMensalPct === null ? (
                        <>
                          . O desconto à vista supera o valor já devido no ato: nenhuma aplicação financeira empata com esse desconto (desde que pagar à vista não te jogue no cheque especial).
                        </>
                      ) : analiseAVistaVsParcelado.melhorEscolha === 'parcelado' ? (
                        <>
                          . Com o rendimento informado, parcelar vence porque seu dinheiro rende acima da taxa de equilíbrio de{' '}
                          <strong>
                            {analiseAVistaVsParcelado.taxaEquilibrioMensalPct.toLocaleString('pt-BR')}% líquidos ao mês
                          </strong>{' '}
                          (mantenha o valor reservado para quitar as parcelas).
                        </>
                      ) : (
                        <>
                          . O parcelamento só venceria o desconto se o seu dinheiro rendesse mais de{' '}
                          <strong>
                            {analiseAVistaVsParcelado.taxaEquilibrioMensalPct.toLocaleString('pt-BR')}% líquidos ao mês
                          </strong>{' '}
                          (e desde que pagar à vista não te jogue no cheque especial).
                        </>
                      )}
                    </p>
                  </Card>
                )}

                {!ativoPlano &&
                  alertasSimulacaoVisiveis.map((al) => (
                    <Card key={al.chave} padding="md" className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={
                              al.severidade === 'critico'
                                ? 'critico'
                                : al.severidade === 'atencao'
                                  ? 'atencao'
                                  : al.severidade === 'positivo'
                                    ? 'positivo'
                                    : 'info'
                            }
                          >
                            Simulação
                          </Badge>
                          <strong className="text-sm">{mask(al.titulo)}</strong>
                        </div>
                      </div>
                      <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                        {mask(al.mensagem)}
                      </p>
                      {al.evidencias.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                          {al.evidencias.map((ev, i) => (
                            <div key={i} className="surface-subtle px-2.5 py-2 text-xs">
                              <span className="block" style={{ color: 'var(--color-text-muted)' }}>
                                {ev.rotulo}
                              </span>
                              <strong className="tabular-nums">{mask(ev.valor)}</strong>
                            </div>
                          ))}
                        </div>
                      )}
                      {al.fontes.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {al.fontes.map((f) => (
                            <a
                              key={f.url}
                              href={f.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs underline"
                              style={{ color: 'var(--color-info)' }}
                            >
                              Saiba mais: {f.titulo} ({f.orgao})
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                        </div>
                      )}
                    </Card>
                  ))}

                <Card padding="lg" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-base">
                      Impacto mês a mês (Antes vs Depois)
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!ativoPlano && (
                        <div className="inline-flex rounded-lg border p-0.5 text-xs" style={{ borderColor: 'var(--color-border-strong)' }}>
                          <button
                            type="button"
                            onClick={() => setHorizonteTabela('6meses')}
                            className="px-2.5 py-1 rounded-md font-semibold"
                            style={{
                              backgroundColor:
                                horizonteTabela === '6meses' ? 'var(--color-primary-subtle)' : 'transparent',
                              color:
                                horizonteTabela === '6meses' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                            }}
                          >
                            Próximos meses
                          </button>
                          <button
                            type="button"
                            onClick={() => setHorizonteTabela('parcelas')}
                            className="px-2.5 py-1 rounded-md font-semibold"
                            style={{
                              backgroundColor:
                                horizonteTabela === 'parcelas' ? 'var(--color-primary-subtle)' : 'transparent',
                              color:
                                horizonteTabela === 'parcelas' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                            }}
                          >
                            {meio === 'credito' && parcelas >= 2 ? 'Só parcelas' : 'Só mês do gasto'}
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => navegarPara('calendario', 'semanas13')}
                        className="btn-base btn-sm btn-ghost text-xs"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        Ver 13 semanas
                      </button>
                    </div>
                  </div>

                  {/* Mobile per-month cards (< sm: zero horizontal scroll!) */}
                  <div className="sm:hidden space-y-2.5">
                    {mesesExibidos.map((m) => (
                      <div key={m.competencia} className="surface-subtle p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-sm">{formatarCompetenciaBR(m.competencia, true)}</strong>
                          <span className="font-semibold tabular-nums">
                            Gasto: <MoneyText value={m.parcelaCentavos} />
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1.5 border-t" style={{ borderColor: 'var(--color-border)' }}>
                          <div className="min-w-0">
                            <span className="block" style={{ color: 'var(--color-text-muted)' }}>Antes</span>
                            <strong className="tabular-nums block truncate">
                              <MoneyText value={m.resultadoAntesCentavos} showSign colorize />
                            </strong>
                          </div>
                          <div className="min-w-0">
                            <span className="block" style={{ color: 'var(--color-text-muted)' }}>Depois</span>
                            <strong className="tabular-nums block truncate">
                              <MoneyText value={m.resultadoDepoisCentavos} showSign colorize />
                            </strong>
                          </div>
                          <div className="min-w-0 text-right">
                            <span className="block" style={{ color: 'var(--color-text-muted)' }}>Acumulado</span>
                            <strong className="tabular-nums block truncate">
                              <MoneyText value={m.acumuladoDepoisCentavos} colorize />
                            </strong>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table (sm+) */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr
                          className="border-b text-left text-xs uppercase"
                          style={{ borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                        >
                          <th className="py-2 pr-3">Mês</th>
                          <th className="py-2 px-2 text-right">Gasto simulado</th>
                          <th className="py-2 px-2 text-right">Resultado antes</th>
                          <th className="py-2 px-2 text-right">Resultado depois</th>
                          <th className="py-2 pl-2 text-right">Acumulado depois</th>
                        </tr>
                      </thead>
                      <tbody>
                        {mesesExibidos.map((m) => (
                          <tr key={m.competencia} className="border-b" style={{ borderColor: 'var(--color-border)' }}>
                            <td className="py-2.5 pr-3 font-medium">
                              {formatarCompetenciaBR(m.competencia, true)}
                              {m.incompleto && (
                                <Badge variant="atencao" className="ml-1.5">
                                  Conferir
                                </Badge>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              <MoneyText value={m.parcelaCentavos} />
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              <MoneyText value={m.resultadoAntesCentavos} showSign colorize />
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-semibold">
                              <MoneyText value={m.resultadoDepoisCentavos} showSign colorize />
                            </td>
                            <td className="py-2.5 pl-2 text-right tabular-nums font-semibold">
                              <MoneyText value={m.acumuladoDepoisCentavos} colorize />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
};

function gastoAntesSalarioEfetivo(
  meio: 'credito' | 'pix' | 'debito' | 'dinheiro',
  primeiroMes: string,
  compHoje: string,
  gastarAntesSalario: boolean,
  temFolha: boolean,
  proxSalRef: DataCivil | null,
): boolean {
  if (meio === 'credito' || compararCompetencias(primeiroMes, compHoje) > 0) {
    return false;
  }
  if (!temFolha || (proxSalRef !== null && extrairCompetencia(proxSalRef) !== compHoje)) {
    return true;
  }
  return gastarAntesSalario;
}
