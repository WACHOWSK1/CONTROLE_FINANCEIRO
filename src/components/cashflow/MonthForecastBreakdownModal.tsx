import React, { useMemo } from 'react';
import { CheckCircle2, CreditCard, Info, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import {
  calcularDataCreditoSalarioCompetencia,
  calcularProspeccaoCompetencia,
  calcularQuantoCabeGastarHoje,
  calcularSaldosContas,
  type ResumoPrevisaoMensal,
} from '../../domain/cashflow';
import {
  extrairCompetencia,
  formatarCompetenciaBR,
  formatarDataBR,
} from '../../domain/date';
import { formatBRL } from '../../domain/money';
import { Badge, Modal, MoneyText } from '../ui/Primitives';

interface MonthForecastBreakdownModalProps {
  open: boolean;
  onClose: () => void;
  mes: ResumoPrevisaoMensal | null;
}

/**
 * Transparent, plain-Portuguese breakdown modal ("Entender esse valor") for the
 * monthly forecast result (Entradas − Faturas − Gastos mensais − Provisões).
 */
export const MonthForecastBreakdownModal: React.FC<MonthForecastBreakdownModalProps> = ({
  open,
  onClose,
  mes,
}) => {
  const { estado, navegarPara, setCompetenciaSelecionada, privacidade } = useApp();

  const saldos = useMemo(
    () => (open ? calcularSaldosContas(estado) : null),
    [open, estado],
  );
  const hojeCalc = useMemo(
    () => (open ? calcularQuantoCabeGastarHoje(estado) : null),
    [open, estado],
  );
  const prospeccao = useMemo(
    () => (open && mes ? calcularProspeccaoCompetencia(estado, mes.competencia) : null),
    [open, estado, mes],
  );

  if (!open || !mes || !saldos || !hojeCalc || !prospeccao) return null;

  const fmt = (c: number) => formatBRL(c, { privacidade });
  const compHoje = extrairCompetencia(estado.dataReferenciaHoje);
  const compCurta = formatarCompetenciaBR(mes.competencia, true);
  const compLonga = formatarCompetenciaBR(mes.competencia);

  const outrasEntradas =
    mes.receitasPrevistasCentavos -
    mes.salarioConsideradoCentavos -
    mes.ajudaConsideradaCentavos -
    mes.rendaExtraConsideradaCentavos;

  const totalCategoriasEfetivo = mes.categoriasDetalhe.reduce(
    (acc, c) => acc + c.efetivoProjetadoCentavos,
    0,
  );
  const saidasSemCategoria = Math.max(
    0,
    mes.despesasForaCartoesPrevistasCentavos - totalCategoriasEfetivo,
  );
  const totalSaidas =
    mes.faturasCartoesPrevistasCentavos +
    mes.despesasForaCartoesPrevistasCentavos +
    mes.provisoesMesCentavos +
    mes.extraAmortizacaoCentavos;

  const catsComValor = mes.categoriasDetalhe.filter((c) => c.efetivoProjetadoCentavos > 0);
  const catsJaPagasForaSaldo = mes.categoriasDetalhe.filter((c) => c.jaPagoSemDebito);

  const movSalarioMes = estado.movimentos.find(
    (m) => m.chaveOcorrencia === `salario:${mes.competencia}` && m.estado !== 'cancelado',
  );
  const dataSalarioMes =
    movSalarioMes?.dataPagamento ??
    movSalarioMes?.dataVencimento ??
    movSalarioMes?.dataOcorrencia ??
    (estado.folha && mes.salarioConsideradoCentavos > 0
      ? calcularDataCreditoSalarioCompetencia(estado.folha, mes.competencia)
      : null);

  const ehDiferenteDoLivreHoje =
    mes.competencia === compHoje &&
    mes.resultadoMesCentavos > 0 &&
    (hojeCalc.disponivelParaExtrasHojeCentavos === 0 ||
      hojeCalc.menorSaldoProjetadoCentavos < 0);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`De onde vem a previsão de ${compLonga}?`}
      subtitle="Esta conta mostra o resultado do mês inteiro (entradas previstas menos faturas e gastos mensais), diferente do saldo livre na conta hoje."
      maxWidth="lg"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                setCompetenciaSelecionada(mes.competencia);
                navegarPara('plano', 'envelopes');
              }}
              className="btn-base btn-sm btn-secondary"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Gerenciar gastos do mês
            </button>
            {estado.cartoes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setCompetenciaSelecionada(mes.competencia);
                  navegarPara('cartoes');
                }}
                className="btn-base btn-sm btn-ghost"
              >
                <CreditCard className="w-3.5 h-3.5" />
                Ver cartões
              </button>
            )}
          </div>
          <button type="button" onClick={onClose} className="btn-base btn-sm btn-primary">
            Entendi
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {/* Chained Account Balance Evolution Strip (Shows how previous balance + salary + outflows combine!) */}
        <div
          className="rounded-xl p-3.5 border space-y-2"
          style={{
            backgroundColor: 'var(--color-surface-subtle)',
            borderColor: 'var(--color-border)',
          }}
        >
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--color-text-muted)' }}>
            Evolução do saldo da conta em {compCurta}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-lg" style={{ backgroundColor: 'var(--color-surface)' }}>
              <p style={{ color: 'var(--color-text-muted)' }}>
                {prospeccao.saldoAberturaCentavos === saldos.saldoOperacionalRealCentavos &&
                !prospeccao.antesDoPrimeiroMesFinanciado
                  ? 'Saldo real hoje'
                  : prospeccao.competenciaAnterior
                    ? `Vem de ${formatarCompetenciaBR(prospeccao.competenciaAnterior, true)}`
                    : 'Saldo de abertura'}
              </p>
              <p className="font-display font-bold text-sm sm:text-base tabular-nums mt-0.5">
                <MoneyText value={prospeccao.saldoAberturaCentavos} colorize />
              </p>
              {prospeccao.saldoAberturaCentavos !== saldos.saldoOperacionalRealCentavos && (
                <p className="text-[10px] tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
                  Hoje na conta: {fmt(saldos.saldoOperacionalRealCentavos)}
                </p>
              )}
            </div>
            <div className="p-2.5 rounded-lg" style={{ backgroundColor: 'var(--color-surface)' }}>
              <p style={{ color: 'var(--color-text-muted)' }}>Com entradas</p>
              <p className="font-display font-bold text-sm sm:text-base tabular-nums mt-0.5">
                <MoneyText value={prospeccao.saldoComEntradasCentavos} colorize />
              </p>
              <p className="text-[11px] tabular-nums" style={{ color: 'var(--color-success)' }}>
                <MoneyText value={mes.receitasPrevistasCentavos} showSign />
              </p>
            </div>
            <div className="p-2.5 rounded-lg" style={{ backgroundColor: 'var(--color-surface)' }}>
              <p style={{ color: 'var(--color-text-muted)' }}>Saídas do mês (−)</p>
              <p className="font-display font-bold text-sm sm:text-base tabular-nums mt-0.5" style={{ color: 'var(--color-danger)' }}>
                <MoneyText value={-totalSaidas} showSign={totalSaidas > 0} />
              </p>
            </div>
            <div
              className="p-2.5 rounded-lg border"
              style={{
                backgroundColor:
                  prospeccao.saldoFinalProjetadoCentavos >= 0
                    ? 'var(--color-success-bg)'
                    : 'var(--color-danger-bg)',
                borderColor:
                  prospeccao.saldoFinalProjetadoCentavos >= 0
                    ? 'var(--color-success-border)'
                    : 'var(--color-danger-border)',
              }}
            >
              <p className="font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                Saldo ao fim (=)
              </p>
              <p className="font-display font-extrabold text-sm sm:text-base tabular-nums mt-0.5">
                <MoneyText value={prospeccao.saldoFinalProjetadoCentavos} showSign colorize />
              </p>
            </div>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
            Resultado isolado de {compCurta} (só entradas menos saídas deste mês):{' '}
            <strong className="tabular-nums">
              {formatBRL(mes.resultadoMesCentavos, { privacidade, mostrarSinal: true })}
            </strong>
            .
          </p>
        </div>

        {/* Plain explanation when month result is positive while today's free cash is R$ 0 */}
        {ehDiferenteDoLivreHoje && (
          <div
            className="rounded-xl p-3.5 border flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed"
            style={{
              backgroundColor: 'var(--color-info-bg)',
              borderColor: 'var(--color-info-border)',
              color: 'var(--color-text)',
            }}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-info)' }} />
            <div className="space-y-1">
              <p className="font-semibold">
                Por que a previsão do mês dá positivo ({fmt(mes.resultadoMesCentavos)}) enquanto &ldquo;Livre para extras hoje&rdquo; mostra {fmt(hojeCalc.disponivelParaExtrasHojeCentavos ?? 0)}?
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                A <strong>previsão de {compCurta}</strong> já conta as entradas previstas do mês ({fmt(mes.receitasPrevistasCentavos)}), enquanto <strong>Livre para extras hoje</strong> só olha o dinheiro que está na sua conta <strong>agora</strong> ({fmt(saldos.saldoOperacionalRealCentavos)}) até o próximo pagamento. Se alguma conta deste mês já foi paga antes, toque em <strong>Gerenciar gastos do mês</strong> e marque <strong>&ldquo;Já foi pago&rdquo;</strong>.
              </p>
            </div>
          </div>
        )}

        {/* Itemized Breakdown */}
        <div className="space-y-3">
          {/* 1. Inflows */}
          <div className="surface-subtle p-3.5 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-sm">1. Entradas consideradas em {compCurta}</p>
              <strong className="font-display tabular-nums" style={{ color: 'var(--color-success)' }}>
                <MoneyText value={mes.receitasPrevistasCentavos} showSign />
              </strong>
            </div>
            {mes.receitasPrevistasCentavos === 0 ? (
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Nenhuma entrada prevista para {compCurta} (ex.: salário deste ciclo entra no mês seguinte).
              </p>
            ) : (
              <dl className="space-y-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                {mes.salarioConsideradoCentavos > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>
                      Salário líquido
                      {dataSalarioMes ? ` (previsto em ${formatarDataBR(dataSalarioMes)})` : ''}
                    </dt>
                    <dd className="font-semibold tabular-nums">
                      <MoneyText value={mes.salarioConsideradoCentavos} showSign />
                    </dd>
                  </div>
                )}
                {mes.ajudaConsideradaCentavos > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Ajuda mensal / renda secundária</dt>
                    <dd className="font-semibold tabular-nums">
                      <MoneyText value={mes.ajudaConsideradaCentavos} showSign />
                    </dd>
                  </div>
                )}
                {mes.rendaExtraConsideradaCentavos > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Renda extra</dt>
                    <dd className="font-semibold tabular-nums">
                      <MoneyText value={mes.rendaExtraConsideradaCentavos} showSign />
                    </dd>
                  </div>
                )}
                {outrasEntradas !== 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Outras entradas lançadas no mês</dt>
                    <dd className="font-semibold tabular-nums">
                      <MoneyText value={outrasEntradas} showSign />
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>

          {/* 2. Credit Card Invoices */}
          <div className="surface-subtle p-3.5 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-sm">2. Faturas de cartão com vencimento em {compCurta}</p>
              <strong className="font-display tabular-nums">
                <MoneyText value={-mes.faturasCartoesPrevistasCentavos} showSign={mes.faturasCartoesPrevistasCentavos > 0} />
              </strong>
            </div>
            {mes.faturasDetalhe.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Nenhum cartão cadastrado.
              </p>
            ) : (
              <dl className="space-y-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                {mes.faturasDetalhe.map((fat) => (
                  <div key={fat.cartaoId} className="flex items-center justify-between gap-2">
                    <dt className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{fat.cartaoNome}</span>
                      <Badge
                        variant={
                          fat.status === 'paga'
                            ? 'positivo'
                            : fat.incompleta
                              ? 'atencao'
                              : 'neutro'
                        }
                      >
                        {fat.status === 'paga'
                          ? 'Já paga'
                          : fat.incompleta
                            ? 'A informar'
                            : fat.modoCalculo === 'media'
                              ? 'Média'
                              : fat.status}
                      </Badge>
                    </dt>
                    <dd className="font-semibold tabular-nums shrink-0">
                      <MoneyText value={fat.totalSelecionadoCentavos} />
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {/* 3. Monthly Categories Outside Cards */}
          <div className="surface-subtle p-3.5 rounded-xl space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="font-semibold text-sm">3. Gastos mensais fora dos cartões em {compCurta}</p>
                {estado.planejamento.metasDeCorteAtivas && (
                  <Badge variant="info">Com metas de corte</Badge>
                )}
              </div>
              <strong className="font-display tabular-nums">
                <MoneyText
                  value={-mes.despesasForaCartoesPrevistasCentavos}
                  showSign={mes.despesasForaCartoesPrevistasCentavos > 0}
                />
              </strong>
            </div>

            {catsComValor.length === 0 && saidasSemCategoria === 0 ? (
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Nenhum gasto mensal pendente fora dos cartões em {compCurta}.
              </p>
            ) : (
              <dl className="space-y-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                {catsComValor.map((cat) => (
                  <div key={cat.categoriaId} className="flex justify-between gap-2">
                    <dt className="truncate">
                      {cat.nome}
                      {cat.essencial ? ' (essencial)' : ''}
                    </dt>
                    <dd className="font-semibold tabular-nums shrink-0">
                      <MoneyText value={cat.efetivoProjetadoCentavos} />
                    </dd>
                  </div>
                ))}
                {saidasSemCategoria > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Outros gastos lançados sem categoria</dt>
                    <dd className="font-semibold tabular-nums shrink-0">
                      <MoneyText value={saidasSemCategoria} />
                    </dd>
                  </div>
                )}
              </dl>
            )}

            {catsJaPagasForaSaldo.length > 0 && (
              <p
                className="text-xs pt-2 border-t flex items-start gap-1.5"
                style={{
                  borderColor: 'var(--color-border)',
                  color: 'var(--color-success)',
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Marcados como <strong>já pagos</strong> fora do saldo atual ({catsJaPagasForaSaldo.length}):{' '}
                  {catsJaPagasForaSaldo.map((c) => c.nome).join(', ')}.
                </span>
              </p>
            )}
          </div>

          {/* 4. Provisions / Extra Amortization (only if active) */}
          {(mes.provisoesMesCentavos > 0 || mes.extraAmortizacaoCentavos > 0) && (
            <div className="surface-subtle p-3.5 rounded-xl space-y-1.5">
              <p className="font-semibold text-sm">4. Provisões e amortização extra</p>
              <dl className="space-y-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                {mes.provisoesMesCentavos > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Provisão mensal ativada no plano</dt>
                    <dd className="font-semibold tabular-nums">
                      <MoneyText value={-mes.provisoesMesCentavos} showSign />
                    </dd>
                  </div>
                )}
                {mes.extraAmortizacaoCentavos > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>Amortização extra mensal de dívidas</dt>
                    <dd className="font-semibold tabular-nums">
                      <MoneyText value={-mes.extraAmortizacaoCentavos} showSign />
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {prospeccao.possuiCartaoParcialSemMedia && (
            <div
              className="rounded-xl p-3 border flex items-start gap-2 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--color-warning-bg)',
                borderColor: 'var(--color-warning-border)',
                color: 'var(--color-text)',
              }}
            >
              <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--color-warning)' }} />
              <p>
                <strong>Projeção parcial nos cartões:</strong> em {compCurta}, cartões sem média mensal definida somam apenas as assinaturas e parcelas já cadastradas. Se quiser projetar também gastos futuros variáveis no cartão, defina a <strong>média mensal</strong> em <strong>Ver cartões</strong>.
              </p>
            </div>
          )}

          {mes.incompleto && mes.motivosIncompletos.length > 0 && !prospeccao.possuiCartaoParcialSemMedia && (
            <p className="text-xs font-medium" style={{ color: 'var(--color-warning)' }}>
              Atenção: faltam informações para fechar 100% este mês ({mes.motivosIncompletos.join(' • ')}).
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
};
