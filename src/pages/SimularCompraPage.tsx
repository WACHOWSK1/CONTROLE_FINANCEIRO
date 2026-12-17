import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, ExternalLink, Scale, ShoppingBag } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { simularCompraCabeComprar } from '../domain/cashflow';
import { calcularAVistaVsParcelado } from '../domain/calculators';
import { avaliarAlertasSimulacaoCompra } from '../domain/alerts';
import { registrarCompraCartao, registrarMovimentoCaixa } from '../domain/actions';
import { adicionarMeses, formatarCompetenciaBR } from '../domain/date';
import { distribuirParcelas, formatBRL, mascararTextoSePrivado, parsePercentualBR } from '../domain/money';
import type { Centavos } from '../domain/types';
import {
  AlertBanner,
  Badge,
  Card,
  MoneyInput,
  MoneyText,
} from '../components/ui/Primitives';
import { AssistantPageGuide } from '../components/ui/AssistantPageGuide';

export const SimularCompraPage: React.FC = () => {
  const { estado, competenciaSelecionada, atualizarEstado, setRota, privacidade } = useApp();
  const mask = (t: string) => mascararTextoSePrivado(t, privacidade);

  const [descricao, setDescricao] = useState('');
  const [valorStr, setValorStr] = useState('300,00');
  const [valorC, setValorC] = useState<Centavos | null>(30000);
  const [meio, setMeio] = useState<'credito' | 'pix' | 'debito' | 'dinheiro'>(
    estado.cartoes.length > 0 ? 'credito' : 'pix',
  );
  const [cartaoId, setCartaoId] = useState(estado.cartoes[0]?.id ?? '');
  const [parcelas, setParcelas] = useState(3);
  const [primeiroMes, setPrimeiroMes] = useState(competenciaSelecionada);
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

  const simulacao = useMemo(() => {
    if (!valorC || valorC <= 0) return null;
    return simularCompraCabeComprar(estado, {
      valorTotalCentavos: valorC,
      meioPagamento: meio,
      cartaoId: meio === 'credito' ? cartaoId : null,
      quantidadeParcelas: meio === 'credito' ? parcelas : 1,
      primeiroMesVencimento: primeiroMes,
      categoriaId: categoriaId || null,
    });
  }, [estado, valorC, meio, cartaoId, parcelas, primeiroMes, categoriaId]);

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

  const mesesOpcoes = useMemo(
    () => [0, 1, 2, 3, 4].map((d) => adicionarMeses(competenciaSelecionada, d)),
    [competenciaSelecionada],
  );

  const handleEfetivarCompra = async () => {
    if (!valorC || valorC <= 0) return;
    const descFinal = descricao.trim() || 'Compra simulada';

    if (meio === 'credito' && cartaoId) {
      const ok = await atualizarEstado(
        (atual) =>
          registrarCompraCartao(atual, {
            cartaoId,
            descricao: descFinal,
            categoriaId: categoriaId || null,
            dataCompra: atual.dataReferenciaHoje,
            valorTotalCentavos: valorC,
            quantidadeParcelas: parcelas,
            primeiroMesVencimento: primeiroMes,
          }).estado,
        {
          permitirDesfazer: true,
          toast: {
            tipo: 'sucesso',
            titulo: 'Compra registrada no cartão',
            descricao: `${descFinal}: ${formatBRL(valorC)} em ${parcelas}x a partir de ${formatarCompetenciaBR(primeiroMes, true)}.`,
          },
        },
      );
      if (ok) setRota('cartoes');
    } else {
      const ok = await atualizarEstado(
        (atual) =>
          registrarMovimentoCaixa(atual, {
            tipo: 'saida',
            descricao: descFinal,
            valorCentavos: valorC,
            contaId:
              atual.contas.find((c) => c.incluirNoCaixaOperacional)?.id ??
              atual.contas[0]?.id ??
              'principal',
            categoriaId: categoriaId || null,
            meioPagamento: meio === 'credito' ? 'pix' : meio,
            data: atual.dataReferenciaHoje,
            mesFinanciado: primeiroMes,
          }).estado,
        {
          permitirDesfazer: true,
          toast: {
            tipo: 'sucesso',
            titulo: 'Compra registrada no extrato',
            descricao: `${descFinal}: ${formatBRL(valorC)}.`,
          },
        },
      );
      if (ok) setRota('calendario');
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

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRota('hoje')}
              className="btn-base btn-secondary flex-1"
            >
              Cancelar (não comprar)
            </button>
            <button
              type="button"
              disabled={!valorC || valorC <= 0}
              onClick={() => void handleEfetivarCompra()}
              className="btn-base btn-primary flex-1"
            >
              <CheckCircle2 className="w-4 h-4" />
              Registrar compra
            </button>
          </div>
        </Card>

        {/* Impact Analysis Card */}
        <div className="lg:col-span-7 space-y-4">
          {simulacao && (
            <>
              <AlertBanner
                severity={simulacao.cabeSemNegativar ? 'positivo' : 'atencao'}
                title={
                  simulacao.cabeSemNegativar
                    ? 'A compra cabe nos meses simulados sem negativar o resultado'
                    : `Atenção: esta compra aperta ${simulacao.primeiroMesNegativo ? formatarCompetenciaBR(simulacao.primeiroMesNegativo) : 'o planejamento'}`
                }
                description={`Impacto acumulado na sobra/reserva ao final do horizonte: ${formatBRL(simulacao.impactoNaReservaCentavos, { mostrarSinal: true })}.`}
              />

              {simulacao.avisoMediaCartao && (
                <AlertBanner
                  severity="info"
                  title="Cartão com previsão por média mensal"
                  description={simulacao.avisoMediaCartao}
                />
              )}

              {simulacao.mesesComConferenciaNecessaria.length > 0 && (
                <AlertBanner
                  severity="atencao"
                  title="Meses que exigem conferência antes de comprar"
                  description={`Faturas ainda sem total informado em: ${simulacao.mesesComConferenciaNecessaria.map((m) => formatarCompetenciaBR(m, true)).join(', ')}.`}
                />
              )}

              {mostrarRegraPausaImpulso && (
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
                    <strong>Regra anti-impulso (Guia p. 11):</strong> esta compra passa de{' '}
                    {formatBRL(gatilhoImpulsoCentavos, { privacidade })} e aperta o planejamento.
                    Se não for essencial, experimente esperar 24 horas (ou 7 dias) antes de decidir.
                  </span>
                </div>
              )}

              {analiseAVistaVsParcelado && (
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

              {alertasSimulacaoVisiveis.map((al) => (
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
                <h3 className="font-display font-bold text-base">
                  Impacto mês a mês (Antes vs Depois)
                </h3>

                {/* Mobile per-month cards (< sm: zero horizontal scroll!) */}
                <div className="sm:hidden space-y-2.5">
                  {simulacao.mesesAfetados.map((m) => (
                    <div key={m.competencia} className="surface-subtle p-3.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-sm">{formatarCompetenciaBR(m.competencia, true)}</strong>
                        <span className="font-semibold tabular-nums">
                          Parcela: <MoneyText value={m.parcelaCentavos} />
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
                        <th className="py-2 px-2 text-right">Parcela</th>
                        <th className="py-2 px-2 text-right">Resultado antes</th>
                        <th className="py-2 px-2 text-right">Resultado depois</th>
                        <th className="py-2 pl-2 text-right">Acumulado depois</th>
                      </tr>
                    </thead>
                    <tbody>
                      {simulacao.mesesAfetados.map((m) => (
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
          )}
        </div>
      </div>
    </div>
  );
};
