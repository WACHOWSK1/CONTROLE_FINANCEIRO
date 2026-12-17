import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CreditCard,
  Landmark,
  Smartphone,
} from 'lucide-react';
import type { Centavos, Competencia, TipoMeioPagamento } from '../../domain/types';
import { useApp } from '../../state/AppContext';
import { Modal, MoneyInput } from '../ui/Primitives';
import { registrarCompraCartao, registrarMovimentoCaixa } from '../../domain/actions';
import { distribuirParcelas, formatBRL } from '../../domain/money';
import {
  adicionarMeses,
  extrairCompetencia,
  formatarCompetenciaBR,
  sugerirPrimeiraFaturaCompra,
  validarDataCivil,
} from '../../domain/date';

const MEIOS: Array<{
  id: 'pix' | 'debito' | 'dinheiro' | 'credito';
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'pix', label: 'Pix', icon: Smartphone },
  { id: 'debito', label: 'Débito', icon: Landmark },
  { id: 'dinheiro', label: 'Dinheiro', icon: Banknote },
  { id: 'credito', label: 'Cartão', icon: CreditCard },
];

export const QuickEntryModal: React.FC = () => {
  const {
    estado,
    modalRegistroAberto,
    fecharRegistroRapido,
    tipoRegistroInicial,
    atualizarEstado,
    competenciaSelecionada,
    privacidade,
  } = useApp();

  const [tipo, setTipo] = useState<'saida' | 'entrada'>(tipoRegistroInicial);
  const [valorStr, setValorStr] = useState('');
  const [valorCentavos, setValorCentavos] = useState<Centavos | null>(null);
  const [categoriaId, setCategoriaId] = useState<string>(
    estado.preferencias.ultimaCategoriaId ?? estado.categorias[0]?.id ?? '',
  );
  const [meio, setMeio] = useState<'pix' | 'debito' | 'dinheiro' | 'credito'>(
    estado.preferencias.ultimoMeioPagamento === 'credito' ||
      estado.preferencias.ultimoMeioPagamento === 'debito' ||
      estado.preferencias.ultimoMeioPagamento === 'dinheiro'
      ? estado.preferencias.ultimoMeioPagamento
      : 'pix',
  );
  const [cartaoId, setCartaoId] = useState<string>(
    estado.preferencias.ultimoCartaoId ?? estado.cartoes[0]?.id ?? '',
  );
  const [contaId, setContaId] = useState<string>(
    estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ?? estado.contas[0]?.id ?? 'principal',
  );
  const [data, setData] = useState(estado.dataReferenciaHoje);
  const [descricao, setDescricao] = useState('');
  const [parcelas, setParcelas] = useState(1);
  const [primeiroMesFatura, setPrimeiroMesFatura] = useState<Competencia>(competenciaSelecionada);
  const [jaIncluidaNaRef, setJaIncluidaNaRef] = useState(false);
  const [extraordinaria, setExtraordinaria] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const idempotencyKeyRef = useRef<string>('');

  const abertoAntesRef = useRef(false);
  useEffect(() => {
    if (!modalRegistroAberto) {
      abertoAntesRef.current = false;
      return;
    }
    if (!abertoAntesRef.current) {
      idempotencyKeyRef.current = `qe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      setSalvando(false);
    }
    if (abertoAntesRef.current) return;
    abertoAntesRef.current = true;

    setTipo(tipoRegistroInicial);
    setValorStr('');
    setValorCentavos(null);
    setDescricao('');
    setParcelas(1);
    setJaIncluidaNaRef(false);
    setExtraordinaria(false);
    setData(estado.dataReferenciaHoje);
    setErro(null);
    setContaId(
      estado.contas.find((c) => c.incluirNoCaixaOperacional)?.id ?? estado.contas[0]?.id ?? 'principal',
    );
    const catPrefValida = estado.categorias.some(
      (c) => c.ativa && c.id === estado.preferencias.ultimaCategoriaId,
    );
    setCategoriaId(
      catPrefValida
        ? (estado.preferencias.ultimaCategoriaId ?? '')
        : (estado.categorias.find((c) => c.ativa)?.id ?? estado.categorias[0]?.id ?? ''),
    );
    const prefMeio = estado.preferencias.ultimoMeioPagamento;
    if (
      tipoRegistroInicial === 'saida' &&
      (prefMeio === 'pix' ||
        prefMeio === 'debito' ||
        prefMeio === 'dinheiro' ||
        (prefMeio === 'credito' && estado.cartoes.length > 0))
    ) {
      setMeio(prefMeio);
    } else {
      setMeio('pix');
    }
    const cartaoPrefValido = estado.cartoes.some(
      (c) => c.id === estado.preferencias.ultimoCartaoId,
    );
    setCartaoId(
      cartaoPrefValido
        ? (estado.preferencias.ultimoCartaoId ?? '')
        : (estado.cartoes[0]?.id ?? ''),
    );
  }, [modalRegistroAberto, tipoRegistroInicial, estado]);

  const cartaoSelecionado = estado.cartoes.find((c) => c.id === cartaoId) ?? null;

  // Suggest first invoice month automatically when closing day is known and date is valid
  useEffect(() => {
    if (meio !== 'credito' || !cartaoSelecionado) return;
    if (!validarDataCivil(data)) return;
    const sugerido = sugerirPrimeiraFaturaCompra(
      data,
      cartaoSelecionado.diaFechamento,
      cartaoSelecionado.diaVencimento,
    );
    if (sugerido) {
      setPrimeiroMesFatura(sugerido);
    } else {
      setPrimeiroMesFatura(extrairCompetencia(data));
    }
  }, [meio, cartaoSelecionado, data]);

  const previewParcelas = useMemo(() => {
    if (meio !== 'credito' || !valorCentavos || valorCentavos <= 0 || parcelas < 2) return null;
    return distribuirParcelas(valorCentavos, parcelas);
  }, [meio, valorCentavos, parcelas]);

  const mesesOpcoes = useMemo(() => {
    const dataSegura = validarDataCivil(data) ? data : estado.dataReferenciaHoje;
    const base = extrairCompetencia(dataSegura);
    const lista = [-1, 0, 1, 2, 3].map((d) => adicionarMeses(base, d));
    if (primeiroMesFatura && !lista.includes(primeiroMesFatura)) {
      lista.push(primeiroMesFatura);
      lista.sort();
    }
    return lista;
  }, [data, estado.dataReferenciaHoje, primeiroMesFatura]);

  const sugestoesRecentes = useMemo(() => {
    const descricoes = new Set<string>();
    for (const m of estado.movimentos) {
      if (m.tipo === tipo && m.estado === 'confirmado' && m.descricao && !m.faturaVinculo) {
        descricoes.add(m.descricao);
      }
      if (descricoes.size >= 4) break;
    }
    return Array.from(descricoes);
  }, [estado.movimentos, tipo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    if (!valorCentavos || valorCentavos <= 0) {
      setErro('Informe um valor maior que zero.');
      return;
    }
    if (!validarDataCivil(data)) {
      setErro('Informe uma data válida.');
      return;
    }
    if (tipo === 'saida' && meio === 'credito' && !cartaoId) {
      setErro('Selecione um cartão de crédito.');
      return;
    }

    const catNome = estado.categorias.find((c) => c.id === categoriaId)?.nome ?? 'Movimentação';
    const descFinal = descricao.trim() || (tipo === 'entrada' ? 'Receita' : catNome);
    const idemp = idempotencyKeyRef.current || `qe-${Date.now().toString(36)}`;
    setSalvando(true);
    try {
      if (tipo === 'saida' && meio === 'credito') {
        const ok = await atualizarEstado(
          (atual) =>
            registrarCompraCartao(atual, {
              cartaoId,
              descricao: descFinal,
              categoriaId: categoriaId || null,
              dataCompra: data,
              valorTotalCentavos: valorCentavos,
              quantidadeParcelas: parcelas,
              primeiroMesVencimento: primeiroMesFatura,
              incluidaNaReferencia: jaIncluidaNaRef,
              idempotencyKey: idemp,
            }).estado,
          {
            permitirDesfazer: true,
            toast: {
              tipo: 'sucesso',
              titulo: `Compra registrada no ${cartaoSelecionado?.nome ?? 'cartão'}`,
              descricao: `${formatBRL(valorCentavos)} em ${parcelas}x (1ª fatura ${formatarCompetenciaBR(primeiroMesFatura, true)}). O saldo da conta só muda no pagamento da fatura.`,
            },
          },
        );
        if (ok) fecharRegistroRapido();
        return;
      }

      const meioCaixa: Exclude<TipoMeioPagamento, 'credito' | 'transferencia'> =
        meio === 'credito' ? 'pix' : meio;

      const ok = await atualizarEstado(
        (atual) =>
          registrarMovimentoCaixa(atual, {
            tipo,
            descricao: descFinal,
            valorCentavos,
            contaId,
            categoriaId: tipo === 'saida' ? categoriaId || null : null,
            meioPagamento: meioCaixa,
            data,
            mesFinanciado: extrairCompetencia(data),
            extraordinaria: tipo === 'entrada' ? extraordinaria : false,
            idempotencyKey: idemp,
          }).estado,
        {
          permitirDesfazer: true,
          toast: {
            tipo: 'sucesso',
            titulo: tipo === 'saida' ? 'Despesa registrada' : 'Entrada registrada',
            descricao: `${descFinal} — ${formatBRL(valorCentavos)} via ${meioCaixa.toUpperCase()}.`,
          },
        },
      );
      if (ok) fecharRegistroRapido();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Modal
      open={modalRegistroAberto}
      onClose={fecharRegistroRapido}
      title="Registro rápido"
      subtitle="Valor, categoria e meio de pagamento — pronto em poucos segundos."
      maxWidth="md"
      footer={
        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            disabled={salvando}
            onClick={fecharRegistroRapido}
            className="btn-base btn-secondary"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={salvando}
            form="quick-entry-form"
            className="btn-base btn-primary"
          >
            {salvando ? 'Salvando...' : 'Salvar lançamento'}
          </button>
        </div>
      }
    >
      <form id="quick-entry-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Expense vs Income segmented control */}
        <div
          className="grid grid-cols-2 p-1 rounded-xl"
          style={{ backgroundColor: 'var(--color-surface-muted)' }}
          role="tablist"
          aria-label="Tipo de lançamento"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tipo === 'saida'}
            onClick={() => setTipo('saida')}
            className="min-h-[40px] rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            style={{
              backgroundColor: tipo === 'saida' ? 'var(--color-surface)' : 'transparent',
              color: tipo === 'saida' ? 'var(--color-danger)' : 'var(--color-text-secondary)',
              boxShadow: tipo === 'saida' ? 'var(--shadow-xs)' : 'none',
            }}
          >
            <ArrowUpRight className="w-4 h-4" /> Despesa
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tipo === 'entrada'}
            onClick={() => {
              setTipo('entrada');
              if (meio === 'credito') setMeio('pix');
            }}
            className="min-h-[40px] rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            style={{
              backgroundColor: tipo === 'entrada' ? 'var(--color-surface)' : 'transparent',
              color: tipo === 'entrada' ? 'var(--color-success)' : 'var(--color-text-secondary)',
              boxShadow: tipo === 'entrada' ? 'var(--shadow-xs)' : 'none',
            }}
          >
            <ArrowDownLeft className="w-4 h-4" /> Entrada
          </button>
        </div>

        {/* Hero Monetary Field */}
        <MoneyInput
          label="Valor"
          value={valorStr}
          onChange={(raw, c) => {
            setValorStr(raw);
            setValorCentavos(c);
            setErro(null);
          }}
          placeholder="0,00"
          size="hero"
          autoFocus
          error={erro}
        />

        {/* Quick Payment Method Selector (visible last-used choice before save!) */}
        <div className="space-y-1.5">
          <span className="block text-sm font-medium">
            Meio de pagamento{' '}
            <span className="text-xs font-normal" style={{ color: 'var(--color-text-muted)' }}>
              (lembrado do último uso)
            </span>
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {MEIOS.filter((m) => (tipo === 'entrada' ? m.id !== 'credito' : true)).map((m) => {
              const Icon = m.icon;
              const ativo = meio === m.id;
              const desabilitado = m.id === 'credito' && estado.cartoes.length === 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={desabilitado}
                  onClick={() => setMeio(m.id)}
                  aria-pressed={ativo}
                  className="min-h-[44px] px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-1.5 border transition-colors"
                  style={{
                    backgroundColor: ativo ? 'var(--color-primary-subtle)' : 'var(--color-surface)',
                    borderColor: ativo ? 'var(--color-primary)' : 'var(--color-border-strong)',
                    color: ativo ? 'var(--color-primary)' : 'var(--color-text)',
                  }}
                >
                  <Icon className="w-4 h-4" />
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Categories Pills for Expenses */}
        {tipo === 'saida' && estado.categorias.length > 0 && (
          <div className="space-y-1.5">
            <span className="block text-sm font-medium">Categoria</span>
            <div className="flex flex-wrap gap-2">
              {estado.categorias
                .filter((c) => c.ativa)
                .map((cat) => {
                  const ativo = categoriaId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoriaId(cat.id)}
                      aria-pressed={ativo}
                      className="min-h-[38px] px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium border transition-colors"
                      style={{
                        backgroundColor: ativo ? 'var(--color-brand-navy)' : 'var(--color-surface)',
                        color: ativo ? '#FFFFFF' : 'var(--color-text)',
                        borderColor: ativo ? 'var(--color-brand-navy)' : 'var(--color-border-strong)',
                      }}
                    >
                      {cat.nome}
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* Credit Card specific options */}
        {tipo === 'saida' && meio === 'credito' && estado.cartoes.length > 0 && (
          <div className="surface-subtle p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="qr-cartao" className="block text-xs font-semibold mb-1">
                  Cartão
                </label>
                <select
                  id="qr-cartao"
                  value={cartaoId}
                  onChange={(e) => setCartaoId(e.target.value)}
                  className="input-field min-h-[42px] text-sm"
                >
                  {estado.cartoes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="qr-parcelas" className="block text-xs font-semibold mb-1">
                  Parcelamento
                </label>
                <select
                  id="qr-parcelas"
                  value={parcelas}
                  onChange={(e) => setParcelas(Number(e.target.value))}
                  className="input-field min-h-[42px] text-sm"
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? 'À vista (1x)' : `${n}x sem juros`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="qr-primeira-fat" className="block text-xs font-semibold mb-1">
                Mês da 1ª fatura{' '}
                {cartaoSelecionado?.diaFechamento === null && (
                  <span style={{ color: 'var(--color-warning)' }}>(fechamento não informado — confirme o mês)</span>
                )}
              </label>
              <select
                id="qr-primeira-fat"
                value={primeiroMesFatura}
                onChange={(e) => setPrimeiroMesFatura(e.target.value)}
                className="input-field min-h-[42px] text-sm"
              >
                {mesesOpcoes.map((comp) => (
                  <option key={comp} value={comp}>
                    {formatarCompetenciaBR(comp)}
                  </option>
                ))}
              </select>
            </div>

            {previewParcelas && (
              <p className="text-xs tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
                Distribuição exata: 1ª parcela de{' '}
                <strong>{formatBRL(previewParcelas[0], { privacidade })}</strong>
                {previewParcelas[0] !== previewParcelas[previewParcelas.length - 1]
                  ? ` + demais de ${formatBRL(previewParcelas[previewParcelas.length - 1], { privacidade })}`
                  : ` (${parcelas}x iguais)`}
                .
              </p>
            )}

            <label className="flex items-start gap-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={jaIncluidaNaRef}
                onChange={(e) => setJaIncluidaNaRef(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
              />
              <span style={{ color: 'var(--color-text-secondary)' }}>
                Esta compra já consta no total de referência atual da fatura (apenas detalhar, sem somar de novo).
              </span>
            </label>
          </div>
        )}

        {tipo === 'entrada' && (
          <label className="surface-subtle p-3 flex items-start gap-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={extraordinaria}
              onChange={(e) => setExtraordinaria(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[var(--color-primary)]"
            />
            <span style={{ color: 'var(--color-text-secondary)' }}>
              <strong className="block" style={{ color: 'var(--color-text)' }}>
                Entrada extraordinária (13º salário, bônus, venda ou reembolso)
              </strong>
              Ajuda o assistente a mostrar quanto ficou livre após cobrir pendências e quais contas já têm destino.
            </span>
          </label>
        )}

        {/* Date, Account & Optional Description */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="qr-data" className="block text-xs font-semibold mb-1">
              Data
            </label>
            <input
              id="qr-data"
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="input-field min-h-[42px] text-sm"
              required
            />
          </div>

          {meio !== 'credito' && (
            <div>
              <label htmlFor="qr-conta" className="block text-xs font-semibold mb-1">
                Conta
              </label>
              <select
                id="qr-conta"
                value={contaId}
                onChange={(e) => setContaId(e.target.value)}
                className="input-field min-h-[42px] text-sm"
              >
                {estado.contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label htmlFor="qr-desc" className="block text-xs font-semibold mb-1">
            Descrição (opcional)
          </label>
          <input
            id="qr-desc"
            type="text"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Ex.: Supermercado da semana"
            className="input-field text-sm"
          />
          {sugestoesRecentes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {sugestoesRecentes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setDescricao(s)}
                  className="text-xs px-3 py-1.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--color-surface-muted)',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
};
