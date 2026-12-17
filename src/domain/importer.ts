import type {
  ArquivoInicialCartao,
  ArquivoInicialPlano,
  BackupCompleto,
  CartaoCredito,
  CategoriaOrcamento,
  CoberturaPadrao,
  EstadoApp,
  EstadoCobertura,
  FaturaCartao,
  MovimentoCaixa,
  ParcelamentoObservado,
  RecorrenciaCartao,
  SituacaoRecorrencia,
  TipoRecorrencia,
} from './types';
import { APP_VERSAO, VERSAO_ESQUEMA_ATUAL, criarEstadoVazio } from './demoData';
import { isSafeCentavos } from './money';
import {
  extrairCompetencia,
  parsearCompetencia,
  validarCompetencia,
  validarDataCivil,
} from './date';

export interface ErroValidacao {
  campo: string;
  mensagem: string;
}

export type ResultadoValidacao<T> =
  | { valido: true; dados: T }
  | { valido: false; erros: ErroValidacao[] };

const COBERTURAS_VALIDAS: EstadoCobertura[] = ['incluida', 'nao_incluida', 'a_conferir'];
const COBERTURAS_PADRAO_VALIDAS: CoberturaPadrao[] = [
  'incluida',
  'nao_incluida',
  'a_conferir',
  'media_total',
];
const SITUACOES_RECORRENCIA: SituacaoRecorrencia[] = [
  'confirmada',
  'provavel',
  'a_confirmar',
  'inativa',
];
const TIPOS_RECORRENCIA: TipoRecorrencia[] = [
  'assinatura',
  'seguro',
  'assinaturas_agrupadas',
  'outro',
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isDiaValidoOuNull(v: unknown): v is number | null {
  return v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 31);
}

function isInteiroPositivoOuNull(v: unknown): v is number | null {
  return v === null || (typeof v === 'number' && Number.isSafeInteger(v) && v >= 1);
}

function isInteiroNaoNegativoOuNull(v: unknown): v is number | null {
  return v === null || (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0);
}

function isCentavosOuNull(v: unknown): v is number | null {
  return v === null || isSafeCentavos(v);
}

function isDataOuNull(v: unknown): v is string | null {
  return v === null || validarDataCivil(v);
}

function isCompetenciaOuNull(v: unknown): v is string | null {
  return v === null || validarCompetencia(v);
}

/** Deterministic FNV-1a 64-bit-like string hash over canonical JSON for idempotency checks. */
export function calcularHashCanonico(obj: unknown): string {
  const canonical = JSON.stringify(canonicalize(obj));
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort()) {
      out[k] = canonicalize(value[k]);
    }
    return out;
  }
  return value;
}

export function validarArquivoInicial(raw: unknown): ResultadoValidacao<ArquivoInicialPlano> {
  const erros: ErroValidacao[] = [];

  if (!isRecord(raw)) {
    return {
      valido: false,
      erros: [{ campo: 'raiz', mensagem: 'O arquivo JSON deve conter um objeto válido.' }],
    };
  }

  if (raw.formato !== 'financas-pessoais/inicial') {
    erros.push({
      campo: 'formato',
      mensagem: `Formato inesperado "${String(raw.formato)}". Esperado "financas-pessoais/inicial".`,
    });
  }

  if (typeof raw.versao !== 'number' || !Number.isInteger(raw.versao) || raw.versao !== 1) {
    erros.push({
      campo: 'versao',
      mensagem: `Versão não suportada (${String(raw.versao)}). Este aplicativo aceita a versão 1.`,
    });
  }

  if (typeof raw.idImportacao !== 'string' || raw.idImportacao.trim().length === 0) {
    erros.push({ campo: 'idImportacao', mensagem: 'idImportacao obrigatório e não vazio.' });
  }

  if (raw.moeda !== 'BRL') {
    erros.push({ campo: 'moeda', mensagem: 'Apenas moeda "BRL" é suportada.' });
  }

  if (raw.fuso !== 'America/Sao_Paulo') {
    erros.push({ campo: 'fuso', mensagem: 'Fuso horário esperado: "America/Sao_Paulo".' });
  }

  if (!validarDataCivil(raw.dataBase)) {
    erros.push({
      campo: 'dataBase',
      mensagem: 'dataBase deve ser uma data civil real no formato AAAA-MM-DD.',
    });
  }

  if (
    raw.revisaoPlano !== undefined &&
    (typeof raw.revisaoPlano !== 'number' ||
      !Number.isInteger(raw.revisaoPlano) ||
      raw.revisaoPlano < 1)
  ) {
    erros.push({
      campo: 'revisaoPlano',
      mensagem: 'revisaoPlano deve ser um número inteiro positivo.',
    });
  }

  // conta
  if (!isRecord(raw.conta)) {
    erros.push({ campo: 'conta', mensagem: 'Bloco "conta" obrigatório.' });
  } else {
    if (typeof raw.conta.id !== 'string' || !raw.conta.id.trim()) {
      erros.push({ campo: 'conta.id', mensagem: 'Identificador da conta obrigatório.' });
    }
    if (!isSafeCentavos(raw.conta.saldoSemLimiteCentavos)) {
      erros.push({
        campo: 'conta.saldoSemLimiteCentavos',
        mensagem: 'saldoSemLimiteCentavos deve ser inteiro seguro em centavos.',
      });
    }
    if (
      !isSafeCentavos(raw.conta.reservaSeparadaCentavos) ||
      raw.conta.reservaSeparadaCentavos < 0
    ) {
      erros.push({
        campo: 'conta.reservaSeparadaCentavos',
        mensagem: 'reservaSeparadaCentavos deve ser inteiro não negativo em centavos.',
      });
    }
    if (!isCentavosOuNull(raw.conta.encargosPendentesCentavos)) {
      erros.push({
        campo: 'conta.encargosPendentesCentavos',
        mensagem: 'encargosPendentesCentavos deve ser inteiro em centavos ou null.',
      });
    }
  }

  // folha
  if (!isRecord(raw.folha)) {
    erros.push({ campo: 'folha', mensagem: 'Bloco "folha" obrigatório.' });
  } else {
    if (!validarCompetencia(raw.folha.competenciaReferencia)) {
      erros.push({
        campo: 'folha.competenciaReferencia',
        mensagem: 'Competência de referência inválida (AAAA-MM).',
      });
    }
    if (!isSafeCentavos(raw.folha.liquidoCreditadoCentavos) || raw.folha.liquidoCreditadoCentavos < 0) {
      erros.push({
        campo: 'folha.liquidoCreditadoCentavos',
        mensagem: 'liquidoCreditadoCentavos deve ser inteiro não negativo em centavos.',
      });
    }
    if (
      !isSafeCentavos(raw.folha.liquidoAntesConsignadoCentavos) ||
      raw.folha.liquidoAntesConsignadoCentavos < 0
    ) {
      erros.push({
        campo: 'folha.liquidoAntesConsignadoCentavos',
        mensagem: 'liquidoAntesConsignadoCentavos deve ser inteiro não negativo em centavos.',
      });
    }
    if (typeof raw.folha.consignadoJaRetido !== 'boolean') {
      erros.push({ campo: 'folha.consignadoJaRetido', mensagem: 'consignadoJaRetido deve ser booleano.' });
    }
    if (!validarCompetencia(raw.folha.primeiroMesFinanciado)) {
      erros.push({
        campo: 'folha.primeiroMesFinanciado',
        mensagem: 'primeiroMesFinanciado inválido (AAAA-MM).',
      });
    }
    if (!isDataOuNull(raw.folha.dataPrimeiroCreditoPrevisto)) {
      erros.push({
        campo: 'folha.dataPrimeiroCreditoPrevisto',
        mensagem: 'dataPrimeiroCreditoPrevisto deve ser data civil válida ou null.',
      });
    }
    if (!isDiaValidoOuNull(raw.folha.diaHabitualCredito)) {
      erros.push({
        campo: 'folha.diaHabitualCredito',
        mensagem: 'diaHabitualCredito deve estar entre 1 e 31 ou ser null.',
      });
    }
  }

  // dezembro
  if (!isRecord(raw.dezembro)) {
    erros.push({ campo: 'dezembro', mensagem: 'Bloco "dezembro" obrigatório.' });
  } else {
    if (
      !isSafeCentavos(raw.dezembro.decimoTerceiroEstimadoCentavos) ||
      raw.dezembro.decimoTerceiroEstimadoCentavos < 0
    ) {
      erros.push({
        campo: 'dezembro.decimoTerceiroEstimadoCentavos',
        mensagem: 'decimoTerceiroEstimadoCentavos deve ser inteiro não negativo em centavos.',
      });
    }
    if (!isDataOuNull(raw.dezembro.dataPrevistaDoDecimo)) {
      erros.push({
        campo: 'dezembro.dataPrevistaDoDecimo',
        mensagem: 'dataPrevistaDoDecimo deve ser data civil válida ou null.',
      });
    }
    if (
      !isSafeCentavos(raw.dezembro.despesasRestantesCentavos) ||
      raw.dezembro.despesasRestantesCentavos < 0
    ) {
      erros.push({
        campo: 'dezembro.despesasRestantesCentavos',
        mensagem: 'despesasRestantesCentavos deve ser inteiro não negativo em centavos.',
      });
    }
    if (!isDiaValidoOuNull(raw.dezembro.diaDespesasRestantes)) {
      erros.push({
        campo: 'dezembro.diaDespesasRestantes',
        mensagem: 'diaDespesasRestantes deve ser entre 1 e 31 ou null.',
      });
    }
    if (
      raw.dezembro.contribuicaoDezembroRecebida !== null &&
      typeof raw.dezembro.contribuicaoDezembroRecebida !== 'boolean'
    ) {
      erros.push({
        campo: 'dezembro.contribuicaoDezembroRecebida',
        mensagem: 'contribuicaoDezembroRecebida deve ser booleano ou null.',
      });
    }
  }

  // ajudaMensal
  if (!isRecord(raw.ajudaMensal)) {
    erros.push({ campo: 'ajudaMensal', mensagem: 'Bloco "ajudaMensal" obrigatório.' });
  } else {
    if (!isSafeCentavos(raw.ajudaMensal.valorCentavos) || raw.ajudaMensal.valorCentavos < 0) {
      erros.push({
        campo: 'ajudaMensal.valorCentavos',
        mensagem: 'valorCentavos deve ser inteiro não negativo em centavos.',
      });
    }
    if (!validarCompetencia(raw.ajudaMensal.aPartirDe)) {
      erros.push({ campo: 'ajudaMensal.aPartirDe', mensagem: 'aPartirDe inválido (AAAA-MM).' });
    }
    if (!isDiaValidoOuNull(raw.ajudaMensal.diaCredito)) {
      erros.push({ campo: 'ajudaMensal.diaCredito', mensagem: 'diaCredito inválido.' });
    }
  }

  // despesasForaDosCartoes
  if (!Array.isArray(raw.despesasForaDosCartoes)) {
    erros.push({ campo: 'despesasForaDosCartoes', mensagem: 'Lista de despesas fora dos cartões obrigatória.' });
  } else {
    const ids = new Set<string>();
    raw.despesasForaDosCartoes.forEach((item, idx) => {
      if (!isRecord(item)) {
        erros.push({ campo: `despesasForaDosCartoes[${idx}]`, mensagem: 'Item inválido.' });
        return;
      }
      if (typeof item.id !== 'string' || !item.id.trim()) {
        erros.push({ campo: `despesasForaDosCartoes[${idx}].id`, mensagem: 'ID obrigatório.' });
      } else if (ids.has(item.id)) {
        erros.push({ campo: `despesasForaDosCartoes[${idx}].id`, mensagem: `ID duplicado "${item.id}".` });
      } else {
        ids.add(item.id);
      }
      if (typeof item.nome !== 'string' || !item.nome.trim()) {
        erros.push({ campo: `despesasForaDosCartoes[${idx}].nome`, mensagem: 'Nome obrigatório.' });
      }
      if (!isSafeCentavos(item.baseMensalCentavos) || item.baseMensalCentavos < 0) {
        erros.push({
          campo: `despesasForaDosCartoes[${idx}].baseMensalCentavos`,
          mensagem: 'baseMensalCentavos deve ser inteiro não negativo em centavos.',
        });
      }
      if (!isSafeCentavos(item.metaTesteCentavos) || item.metaTesteCentavos < 0) {
        erros.push({
          campo: `despesasForaDosCartoes[${idx}].metaTesteCentavos`,
          mensagem: 'metaTesteCentavos deve ser inteiro não negativo em centavos.',
        });
      }
      if (!isDiaValidoOuNull(item.diaVencimento)) {
        erros.push({ campo: `despesasForaDosCartoes[${idx}].diaVencimento`, mensagem: 'Dia inválido.' });
      }
    });
  }

  // cartoes
  if (!Array.isArray(raw.cartoes)) {
    erros.push({ campo: 'cartoes', mensagem: 'Lista de cartões obrigatória.' });
  } else {
    const cardIds = new Set<string>();
    raw.cartoes.forEach((c, ci) => {
      if (!isRecord(c)) {
        erros.push({ campo: `cartoes[${ci}]`, mensagem: 'Cartão inválido.' });
        return;
      }
      if (typeof c.id !== 'string' || !c.id.trim()) {
        erros.push({ campo: `cartoes[${ci}].id`, mensagem: 'ID do cartão obrigatório.' });
      } else if (cardIds.has(c.id)) {
        erros.push({ campo: `cartoes[${ci}].id`, mensagem: `Cartão duplicado "${c.id}".` });
      } else {
        cardIds.add(c.id);
      }
      if (typeof c.nome !== 'string' || !c.nome.trim()) {
        erros.push({ campo: `cartoes[${ci}].nome`, mensagem: 'Nome do cartão obrigatório.' });
      }
      if (!isDiaValidoOuNull(c.diaFechamento)) {
        erros.push({ campo: `cartoes[${ci}].diaFechamento`, mensagem: 'diaFechamento inválido.' });
      }
      if (!isDiaValidoOuNull(c.diaVencimento)) {
        erros.push({ campo: `cartoes[${ci}].diaVencimento`, mensagem: 'diaVencimento inválido.' });
      }
      if (!isCentavosOuNull(c.mediaMensalCentavos) || (c.mediaMensalCentavos !== null && c.mediaMensalCentavos < 0)) {
        erros.push({
          campo: `cartoes[${ci}].mediaMensalCentavos`,
          mensagem: 'mediaMensalCentavos deve ser inteiro não negativo em centavos ou null.',
        });
      }
      if (!Array.isArray(c.faturasPrevistas)) {
        erros.push({ campo: `cartoes[${ci}].faturasPrevistas`, mensagem: 'faturasPrevistas deve ser lista.' });
      } else {
        c.faturasPrevistas.forEach((f, fi) => {
          if (!isRecord(f) || !validarCompetencia(f.mesVencimento) || !isSafeCentavos(f.totalReferenciaCentavos)) {
            erros.push({
              campo: `cartoes[${ci}].faturasPrevistas[${fi}]`,
              mensagem: 'Fatura prevista deve conter mesVencimento válido e totalReferenciaCentavos inteiro.',
            });
          }
        });
      }

      const recIds = new Set<string>();
      if (c.recorrenciasMensais !== undefined) {
        if (!Array.isArray(c.recorrenciasMensais)) {
          erros.push({ campo: `cartoes[${ci}].recorrenciasMensais`, mensagem: 'recorrenciasMensais deve ser lista.' });
        } else {
          c.recorrenciasMensais.forEach((r, ri) => {
            if (!isRecord(r)) {
              erros.push({ campo: `cartoes[${ci}].recorrenciasMensais[${ri}]`, mensagem: 'Recorrência inválida.' });
              return;
            }
            if (typeof r.id !== 'string' || !r.id.trim()) {
              erros.push({ campo: `cartoes[${ci}].recorrenciasMensais[${ri}].id`, mensagem: 'ID obrigatório.' });
            } else {
              recIds.add(r.id);
            }
            if (!isSafeCentavos(r.valorPrevistoCentavos) || r.valorPrevistoCentavos < 0) {
              erros.push({
                campo: `cartoes[${ci}].recorrenciasMensais[${ri}].valorPrevistoCentavos`,
                mensagem: 'valorPrevistoCentavos deve ser inteiro não negativo.',
              });
            }
            if (!TIPOS_RECORRENCIA.includes(r.tipo as TipoRecorrencia)) {
              erros.push({
                campo: `cartoes[${ci}].recorrenciasMensais[${ri}].tipo`,
                mensagem: `Tipo de recorrência inválido: ${String(r.tipo)}.`,
              });
            }
            if (!SITUACOES_RECORRENCIA.includes(r.situacao as SituacaoRecorrencia)) {
              erros.push({
                campo: `cartoes[${ci}].recorrenciasMensais[${ri}].situacao`,
                mensagem: `Situação inválida: ${String(r.situacao)}.`,
              });
            }
            if (
              r.diaIndicativoConferencia !== undefined &&
              !isDiaValidoOuNull(r.diaIndicativoConferencia)
            ) {
              erros.push({
                campo: `cartoes[${ci}].recorrenciasMensais[${ri}].diaIndicativoConferencia`,
                mensagem: 'diaIndicativoConferencia deve ser entre 1 e 31 ou null.',
              });
            }
          });
        }
      }

      if (
        c.coberturaPadraoRecorrencias !== undefined &&
        !COBERTURAS_PADRAO_VALIDAS.includes(c.coberturaPadraoRecorrencias as CoberturaPadrao)
      ) {
        erros.push({
          campo: `cartoes[${ci}].coberturaPadraoRecorrencias`,
          mensagem: 'coberturaPadraoRecorrencias inválida.',
        });
      }

      if (c.coberturaPorFatura !== undefined) {
        if (!Array.isArray(c.coberturaPorFatura)) {
          erros.push({ campo: `cartoes[${ci}].coberturaPorFatura`, mensagem: 'coberturaPorFatura deve ser lista.' });
        } else {
          c.coberturaPorFatura.forEach((cf, cfi) => {
            if (
              !isRecord(cf) ||
              !validarCompetencia(cf.mesVencimento) ||
              typeof cf.idRecorrencia !== 'string' ||
              !COBERTURAS_VALIDAS.includes(cf.estado as EstadoCobertura)
            ) {
              erros.push({
                campo: `cartoes[${ci}].coberturaPorFatura[${cfi}]`,
                mensagem: 'Entrada de coberturaPorFatura inválida.',
              });
            } else if (recIds.size > 0 && !recIds.has(cf.idRecorrencia)) {
              erros.push({
                campo: `cartoes[${ci}].coberturaPorFatura[${cfi}].idRecorrencia`,
                mensagem: `Referência inexistente "${cf.idRecorrencia}" em coberturaPorFatura.`,
              });
            }
          });
        }
      }

      if (c.parcelamentosObservados !== undefined) {
        if (!Array.isArray(c.parcelamentosObservados)) {
          erros.push({
            campo: `cartoes[${ci}].parcelamentosObservados`,
            mensagem: 'parcelamentosObservados deve ser lista.',
          });
        } else {
          c.parcelamentosObservados.forEach((p, pi) => {
            if (!isRecord(p)) {
              erros.push({ campo: `cartoes[${ci}].parcelamentosObservados[${pi}]`, mensagem: 'Parcelamento inválido.' });
              return;
            }
            if (typeof p.id !== 'string' || !p.id.trim()) {
              erros.push({ campo: `cartoes[${ci}].parcelamentosObservados[${pi}].id`, mensagem: 'ID obrigatório.' });
            }
            if (!isDataOuNull(p.dataCompra)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].dataCompra`,
                mensagem: 'dataCompra inválida.',
              });
            }
            if (p.mesCompra !== undefined && !isCompetenciaOuNull(p.mesCompra)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].mesCompra`,
                mensagem: 'mesCompra inválida.',
              });
            }
            if (!isInteiroPositivoOuNull(p.quantidadeOriginal)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].quantidadeOriginal`,
                mensagem: 'quantidadeOriginal deve ser inteiro positivo ou null.',
              });
            }
            if (!isCentavosOuNull(p.valorParcelaCentavos) || (p.valorParcelaCentavos !== null && p.valorParcelaCentavos < 0)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].valorParcelaCentavos`,
                mensagem: 'valorParcelaCentavos deve ser inteiro não negativo em centavos ou null.',
              });
            }
            if (!isCentavosOuNull(p.valorAproximadoCentavos) || (p.valorAproximadoCentavos !== null && p.valorAproximadoCentavos < 0)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].valorAproximadoCentavos`,
                mensagem: 'valorAproximadoCentavos deve ser inteiro não negativo em centavos ou null.',
              });
            }
            if (!isCompetenciaOuNull(p.primeiroMesVencimento)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].primeiroMesVencimento`,
                mensagem: 'primeiroMesVencimento inválida.',
              });
            }
            if (!isInteiroPositivoOuNull(p.proximaParcelaNumero)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].proximaParcelaNumero`,
                mensagem: 'proximaParcelaNumero deve ser inteiro positivo ou null.',
              });
            }
            if (!isCompetenciaOuNull(p.proximoMesVencimento)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].proximoMesVencimento`,
                mensagem: 'proximoMesVencimento inválida.',
              });
            }
            if (!isDiaValidoOuNull(p.diaPrevistoLancamento)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].diaPrevistoLancamento`,
                mensagem: 'diaPrevistoLancamento inválido.',
              });
            }
            if (p.conferencias !== undefined && !Array.isArray(p.conferencias)) {
              erros.push({
                campo: `cartoes[${ci}].parcelamentosObservados[${pi}].conferencias`,
                mensagem: 'conferencias deve ser lista.',
              });
            }
          });
        }
      }
    });
  }

  // consignado (optional or object)
  if (raw.consignado !== null && raw.consignado !== undefined) {
    if (!isRecord(raw.consignado)) {
      erros.push({ campo: 'consignado', mensagem: 'Bloco "consignado" inválido.' });
    } else {
      const cs = raw.consignado;
      if (!isDataOuNull(cs.contratadoEm)) {
        erros.push({ campo: 'consignado.contratadoEm', mensagem: 'Data de contratação inválida.' });
      }
      if (!isSafeCentavos(cs.parcelaCentavos) || cs.parcelaCentavos < 0) {
        erros.push({ campo: 'consignado.parcelaCentavos', mensagem: 'parcelaCentavos deve ser inteiro não negativo.' });
      }
      if (!isCentavosOuNull(cs.saldoQuitacaoCentavos)) {
        erros.push({ campo: 'consignado.saldoQuitacaoCentavos', mensagem: 'saldoQuitacaoCentavos inválido.' });
      }
      if (!isInteiroNaoNegativoOuNull(cs.jurosMensaisBp)) {
        erros.push({ campo: 'consignado.jurosMensaisBp', mensagem: 'jurosMensaisBp deve ser inteiro em pontos-base ou null.' });
      }
      if (!isInteiroNaoNegativoOuNull(cs.cetMensalBp)) {
        erros.push({ campo: 'consignado.cetMensalBp', mensagem: 'cetMensalBp deve ser inteiro em pontos-base ou null.' });
      }
      if (!isInteiroNaoNegativoOuNull(cs.cetAnualBp)) {
        erros.push({ campo: 'consignado.cetAnualBp', mensagem: 'cetAnualBp deve ser inteiro em pontos-base ou null.' });
      }
      if (!isInteiroPositivoOuNull(cs.prazoOriginalMeses)) {
        erros.push({ campo: 'consignado.prazoOriginalMeses', mensagem: 'prazoOriginalMeses deve ser inteiro positivo ou null.' });
      }
      if (!isInteiroPositivoOuNull(cs.prazoRestanteMeses)) {
        erros.push({ campo: 'consignado.prazoRestanteMeses', mensagem: 'prazoRestanteMeses deve ser inteiro positivo ou null.' });
      }
      if (!isDataOuNull(cs.proximoVencimentoExibido)) {
        erros.push({ campo: 'consignado.proximoVencimentoExibido', mensagem: 'proximoVencimentoExibido inválida.' });
      }
      if (!isDataOuNull(cs.dataBaseDDC)) {
        erros.push({ campo: 'consignado.dataBaseDDC', mensagem: 'dataBaseDDC inválida.' });
      }
    }
  }

  // planejamento
  if (!isRecord(raw.planejamento)) {
    erros.push({ campo: 'planejamento', mensagem: 'Bloco "planejamento" obrigatório.' });
  } else {
    const pl = raw.planejamento;
    if (typeof pl.metasDeCorteAtivas !== 'boolean') {
      erros.push({ campo: 'planejamento.metasDeCorteAtivas', mensagem: 'Deve ser booleano.' });
    }
    if (!isSafeCentavos(pl.provisaoTesteMensalCentavos) || pl.provisaoTesteMensalCentavos < 0) {
      erros.push({ campo: 'planejamento.provisaoTesteMensalCentavos', mensagem: 'Deve ser inteiro não negativo.' });
    }
    if (typeof pl.provisaoTesteAtiva !== 'boolean') {
      erros.push({ campo: 'planejamento.provisaoTesteAtiva', mensagem: 'Deve ser booleano.' });
    }
    if (!isSafeCentavos(pl.metaInicialReservaCentavos) || pl.metaInicialReservaCentavos < 0) {
      erros.push({ campo: 'planejamento.metaInicialReservaCentavos', mensagem: 'Deve ser inteiro não negativo.' });
    }
    if (
      typeof pl.mesesMetaSeguinte !== 'number' ||
      !Number.isInteger(pl.mesesMetaSeguinte) ||
      pl.mesesMetaSeguinte < 1
    ) {
      erros.push({ campo: 'planejamento.mesesMetaSeguinte', mensagem: 'Deve ser inteiro positivo.' });
    }
    if (typeof pl.extraAmortizacaoAtivo !== 'boolean') {
      erros.push({ campo: 'planejamento.extraAmortizacaoAtivo', mensagem: 'Deve ser booleano.' });
    }
  }

  if (erros.length > 0) {
    return { valido: false, erros };
  }

  return { valido: true, dados: raw as unknown as ArquivoInicialPlano };
}

export function validarBackupCompleto(raw: unknown): ResultadoValidacao<BackupCompleto> {
  const erros: ErroValidacao[] = [];
  if (!isRecord(raw)) {
    return { valido: false, erros: [{ campo: 'raiz', mensagem: 'Arquivo de backup inválido.' }] };
  }
  if (raw.formato !== 'financas-pessoais/backup') {
    erros.push({
      campo: 'formato',
      mensagem: `Formato inesperado "${String(raw.formato)}". Esperado "financas-pessoais/backup".`,
    });
  }
  if (typeof raw.versao !== 'number' || !Number.isInteger(raw.versao) || raw.versao > VERSAO_ESQUEMA_ATUAL || raw.versao < 1) {
    erros.push({
      campo: 'versao',
      mensagem: `Versão de backup não suportada (${String(raw.versao)}).`,
    });
  }
  if (typeof raw.exportadoEm !== 'string' || !raw.exportadoEm.trim()) {
    erros.push({
      campo: 'exportadoEm',
      mensagem: 'Data de exportação ausente ou inválida no backup.',
    });
  }
  if (!isRecord(raw.estado)) {
    erros.push({ campo: 'estado', mensagem: 'Objeto "estado" ausente no backup.' });
    return { valido: false, erros };
  }

  const st = raw.estado;
  if (
    typeof st.versaoEsquema === 'number' &&
    (!Number.isInteger(st.versaoEsquema) || st.versaoEsquema < 1 || st.versaoEsquema > VERSAO_ESQUEMA_ATUAL)
  ) {
    erros.push({
      campo: 'estado.versaoEsquema',
      mensagem: `Esquema do backup (${String(st.versaoEsquema)}) não suportado.`,
    });
  }
  if (st.moeda !== 'BRL') {
    erros.push({ campo: 'estado.moeda', mensagem: 'Moeda deve ser BRL.' });
  }
  if (!validarDataCivil(st.dataReferenciaHoje)) {
    erros.push({ campo: 'estado.dataReferenciaHoje', mensagem: 'Data de referência inválida.' });
  }
  if (st.categorias !== undefined && !Array.isArray(st.categorias)) {
    erros.push({ campo: 'estado.categorias', mensagem: 'Lista de categorias inválida.' });
  }
  if (st.provisoes !== undefined && !Array.isArray(st.provisoes)) {
    erros.push({ campo: 'estado.provisoes', mensagem: 'Lista de provisões inválida.' });
  }
  if (st.revisoesSemanais !== undefined && !Array.isArray(st.revisoesSemanais)) {
    erros.push({ campo: 'estado.revisoesSemanais', mensagem: 'Lista de revisões semanais inválida.' });
  }
  if (st.dividasInventario !== undefined && !Array.isArray(st.dividasInventario)) {
    erros.push({ campo: 'estado.dividasInventario', mensagem: 'Inventário de dívidas deve ser lista.' });
  }
  if (
    st.perfilFinanceiro !== undefined &&
    st.perfilFinanceiro !== null &&
    !isRecord(st.perfilFinanceiro)
  ) {
    erros.push({ campo: 'estado.perfilFinanceiro', mensagem: 'Perfil financeiro inválido.' });
  }
  if (st.plano90Dias !== undefined && st.plano90Dias !== null && !isRecord(st.plano90Dias)) {
    erros.push({ campo: 'estado.plano90Dias', mensagem: 'Progresso do plano de 90 dias inválido.' });
  }
  if (!Array.isArray(st.contas) || !Array.isArray(st.movimentos) || !Array.isArray(st.cartoes)) {
    erros.push({ campo: 'estado', mensagem: 'Estruturas obrigatórias (contas, movimentos, cartoes) inválidas.' });
  } else {
    const contaIds = new Set<string>();
    st.contas.forEach((c, idx) => {
      if (!isRecord(c) || typeof c.id !== 'string' || !isSafeCentavos(c.saldoInicialSemLimiteCentavos)) {
        erros.push({ campo: `estado.contas[${idx}]`, mensagem: 'Conta corrompida ou centavos inválidos.' });
      } else {
        contaIds.add(c.id);
      }
    });
    st.cartoes.forEach((c, idx) => {
      if (!isRecord(c) || typeof c.id !== 'string' || typeof c.nome !== 'string') {
        erros.push({ campo: `estado.cartoes[${idx}]`, mensagem: 'Cartão corrompido no backup.' });
      }
    });
    st.movimentos.forEach((m, idx) => {
      if (!isRecord(m) || typeof m.id !== 'string' || !isSafeCentavos(m.valorPrevistoCentavos)) {
        erros.push({ campo: `estado.movimentos[${idx}]`, mensagem: 'Movimento inválido.' });
        return;
      }
      if (m.valorRealizadoCentavos !== null && !isSafeCentavos(m.valorRealizadoCentavos)) {
        erros.push({ campo: `estado.movimentos[${idx}].valorRealizadoCentavos`, mensagem: 'Centavos inválidos.' });
      }
      if (!isDataOuNull(m.dataOcorrencia) || !isDataOuNull(m.dataVencimento) || !isDataOuNull(m.dataPagamento)) {
        erros.push({ campo: `estado.movimentos[${idx}]`, mensagem: 'Data inválida no movimento.' });
      }
      if (typeof m.contaId === 'string' && contaIds.size > 0 && !contaIds.has(m.contaId)) {
        erros.push({
          campo: `estado.movimentos[${idx}].contaId`,
          mensagem: `Conta referenciada "${m.contaId}" não existe.`,
        });
      }
    });
  }

  if (erros.length > 0) return { valido: false, erros };
  return { valido: true, dados: raw as unknown as BackupCompleto };
}

export function criarBackupCompleto(estado: EstadoApp): BackupCompleto {
  return {
    formato: 'financas-pessoais/backup',
    versao: VERSAO_ESQUEMA_ATUAL,
    appVersao: APP_VERSAO,
    exportadoEm: new Date().toISOString(),
    estado: {
      ...estado,
      modoDemo: false,
    },
  };
}

export type TipoAnaliseImportacao =
  | 'nova_base'
  | 'identica_idempotente'
  | 'revisao_posterior'
  | 'conflito_conteudo'
  | 'outro_plano';

export interface DiferencaRevisao {
  entidade: string;
  id: string;
  descricao: string;
  conflitoComEdicaoManual: boolean;
}

export interface AnaliseImportacaoInicial {
  tipo: TipoAnaliseImportacao;
  revisaoNova: number;
  revisaoAtual: number | null;
  hashNovo: string;
  resumoPrevia: {
    saldoInicialCentavos: number;
    salarioLiquidoCentavos: number;
    despesasForaCartoesCentavos: number;
    quantidadeCartoes: number;
    quantidadeRecorrencias: number;
    quantidadeParcelamentosObservados: number;
    temConsignado: boolean;
    pendenciasIdentificadas: string[];
  };
  diferencas: DiferencaRevisao[];
}

function sugerirIconeCategoria(id: string): string {
  const mapa: Record<string, string> = {
    moradia: 'Home',
    condominio: 'Building2',
    contas: 'Zap',
    alimentacao: 'ShoppingCart',
    transporte: 'Car',
    saude: 'HeartPulse',
    outros: 'Package',
  };
  return mapa[id] ?? 'Tag';
}

function converterCartaoInicial(c: ArquivoInicialCartao, dataBase: string): CartaoCredito {
  const faturas: FaturaCartao[] = c.faturasPrevistas.map((f) => ({
    mesVencimento: f.mesVencimento,
    totalReferenciaCentavos: f.totalReferenciaCentavos,
    dataConferenciaReferencia: dataBase,
    status: 'aberta',
    totalFechadoCentavos: null,
    dataFechamentoEfetiva: null,
    dataVencimentoEfetiva: null,
    encargosParcialPendentes: false,
    divergenciaConciliada: false,
  }));

  const recorrenciasMensais: RecorrenciaCartao[] = (c.recorrenciasMensais ?? []).map((r) => ({
    id: r.id,
    nome: r.nome,
    valorPrevistoCentavos: r.valorPrevistoCentavos,
    tipo: r.tipo,
    situacao: r.situacao,
    observacao: r.observacao ?? null,
    diaIndicativoConferencia: r.diaIndicativoConferencia ?? null,
    pausadaAPartirDe: null,
    substituidaPorDetalhes: false,
    agrupamentoPaiId: null,
    ajustesPorMes: {},
  }));

  const parcelamentosObservados: ParcelamentoObservado[] = (c.parcelamentosObservados ?? []).map(
    (p) => ({
      id: p.id,
      estabelecimento: p.estabelecimento,
      dataCompra: p.dataCompra,
      mesCompra: p.mesCompra ?? null,
      quantidadeOriginal: p.quantidadeOriginal,
      valorParcelaCentavos: p.valorParcelaCentavos,
      valorAproximadoCentavos: p.valorAproximadoCentavos,
      primeiroMesVencimento: p.primeiroMesVencimento,
      proximaParcelaNumero: p.proximaParcelaNumero,
      proximoMesVencimento: p.proximoMesVencimento,
      diaPrevistoLancamento: p.diaPrevistoLancamento,
      valorUltimaParcelaCentavos: null,
      conferencias: (p.conferencias ?? []).map((cf) => ({ ...cf })),
      canceladoAPartirDe: null,
      observacao: p.observacao ?? null,
    }),
  );

  return {
    id: c.id,
    nome: c.nome,
    diaFechamento: c.diaFechamento,
    diaVencimento: c.diaVencimento,
    limiteTotalCentavos: null,
    mediaMensalCentavos: c.mediaMensalCentavos,
    mediaCobreApenasDemaisGastos: false,
    origemReferencia: c.origemReferencia ?? null,
    primeiroMesVencimentoRecorrencias: c.primeiroMesVencimentoRecorrencias ?? null,
    coberturaPadraoRecorrencias:
      c.coberturaPadraoRecorrencias ?? (c.mediaMensalCentavos !== null ? 'media_total' : 'a_conferir'),
    coberturaPorFatura: (c.coberturaPorFatura ?? []).map((cf) => ({ ...cf })),
    recorrenciasMensais,
    parcelamentosObservados,
    faturas,
    compras: [],
    pagamentos: [],
  };
}

export function analisarImportacaoInicial(
  estadoAtual: EstadoApp,
  arquivo: ArquivoInicialPlano,
): AnaliseImportacaoInicial {
  const revisaoNova = arquivo.revisaoPlano ?? 1;
  const hashNovo = calcularHashCanonico(arquivo);

  const pendencias: string[] = [];
  if (arquivo.conta.encargosPendentesCentavos === null) {
    pendencias.push('Confirmar juros e IOF pendentes da conta corrente.');
  }
  if (arquivo.dezembro.contribuicaoDezembroRecebida === null) {
    pendencias.push('Confirmar se a ajuda de dezembro já estava no saldo inicial ou se ainda entrará.');
  }
  if (arquivo.folha.diaHabitualCredito === null) {
    pendencias.push('Informar o dia habitual de crédito do salário para os próximos meses.');
  }
  for (const c of arquivo.cartoes) {
    if (c.diaVencimento === null) {
      pendencias.push(`Informar dia de vencimento do ${c.nome}.`);
    }
    if (c.diaFechamento === null) {
      pendencias.push(`Informar dia de fechamento do ${c.nome}.`);
    }
    const aConfirmar = (c.recorrenciasMensais ?? []).filter((r) => r.situacao === 'a_confirmar');
    if (aConfirmar.length > 0) {
      pendencias.push(
        `${c.nome}: ${aConfirmar.length} cobrança(s) recorrente(s) aguardando confirmação.`,
      );
    }
    const parcsPendentes = (c.parcelamentosObservados ?? []).filter(
      (p) =>
        p.primeiroMesVencimento === null &&
        (p.proximaParcelaNumero === null || p.proximoMesVencimento === null),
    );
    if (parcsPendentes.length > 0) {
      pendencias.push(
        `${c.nome}: ${parcsPendentes.length} compra(s) parcelada(s) sem mês de vencimento confirmado.`,
      );
    }
  }
  if (arquivo.consignado && arquivo.consignado.saldoQuitacaoCentavos === null) {
    pendencias.push('Solicitar Documento Descritivo do Crédito (DDC) do consignado.');
  }

  const resumoPrevia = {
    saldoInicialCentavos: arquivo.conta.saldoSemLimiteCentavos,
    salarioLiquidoCentavos: arquivo.folha.liquidoCreditadoCentavos,
    despesasForaCartoesCentavos: arquivo.despesasForaDosCartoes.reduce(
      (acc, d) => acc + d.baseMensalCentavos,
      0,
    ),
    quantidadeCartoes: arquivo.cartoes.length,
    quantidadeRecorrencias: arquivo.cartoes.reduce(
      (acc, c) => acc + (c.recorrenciasMensais?.length ?? 0),
      0,
    ),
    quantidadeParcelamentosObservados: arquivo.cartoes.reduce(
      (acc, c) => acc + (c.parcelamentosObservados?.length ?? 0),
      0,
    ),
    temConsignado: arquivo.consignado !== null,
    pendenciasIdentificadas: pendencias,
  };

  if (!estadoAtual.inicializado || !estadoAtual.importacao) {
    return {
      tipo: 'nova_base',
      revisaoNova,
      revisaoAtual: null,
      hashNovo,
      resumoPrevia,
      diferencas: [],
    };
  }

  const imp = estadoAtual.importacao;
  if (imp.idImportacao !== arquivo.idImportacao) {
    return {
      tipo: 'outro_plano',
      revisaoNova,
      revisaoAtual: imp.revisaoPlano,
      hashNovo,
      resumoPrevia,
      diferencas: [],
    };
  }

  if (imp.hashConteudo === hashNovo && imp.revisaoPlano === revisaoNova) {
    return {
      tipo: 'identica_idempotente',
      revisaoNova,
      revisaoAtual: imp.revisaoPlano,
      hashNovo,
      resumoPrevia,
      diferencas: [],
    };
  }

  if (revisaoNova > imp.revisaoPlano) {
    const diferencas = calcularDiferencasRevisao(estadoAtual, arquivo);
    return {
      tipo: 'revisao_posterior',
      revisaoNova,
      revisaoAtual: imp.revisaoPlano,
      hashNovo,
      resumoPrevia,
      diferencas,
    };
  }

  return {
    tipo: 'conflito_conteudo',
    revisaoNova,
    revisaoAtual: imp.revisaoPlano,
    hashNovo,
    resumoPrevia,
    diferencas: calcularDiferencasRevisao(estadoAtual, arquivo),
  };
}

function calcularDiferencasRevisao(
  estadoAtual: EstadoApp,
  arquivo: ArquivoInicialPlano,
): DiferencaRevisao[] {
  const diffs: DiferencaRevisao[] = [];
  for (const cNovo of arquivo.cartoes) {
    const cAtual = estadoAtual.cartoes.find((c) => c.id === cNovo.id);
    if (!cAtual) {
      diffs.push({
        entidade: 'cartao',
        id: cNovo.id,
        descricao: `Novo cartão: ${cNovo.nome}`,
        conflitoComEdicaoManual: false,
      });
      continue;
    }
    for (const rNova of cNovo.recorrenciasMensais ?? []) {
      const rAtual = cAtual.recorrenciasMensais.find((r) => r.id === rNova.id);
      if (!rAtual) {
        diffs.push({
          entidade: 'recorrencia',
          id: `${cNovo.id}:${rNova.id}`,
          descricao: `${cNovo.nome}: nova cobrança recorrente "${rNova.nome}"`,
          conflitoComEdicaoManual: false,
        });
      } else if (
        rAtual.valorPrevistoCentavos !== rNova.valorPrevistoCentavos ||
        rAtual.situacao !== rNova.situacao
      ) {
        diffs.push({
          entidade: 'recorrencia',
          id: `${cNovo.id}:${rNova.id}`,
          descricao: `${cNovo.nome}: atualização em "${rNova.nome}"`,
          conflitoComEdicaoManual: Boolean(rAtual.editadoManual),
        });
      }
    }
    for (const pNovo of cNovo.parcelamentosObservados ?? []) {
      const pAtual = cAtual.parcelamentosObservados.find((p) => p.id === pNovo.id);
      if (!pAtual) {
        diffs.push({
          entidade: 'parcelamento',
          id: `${cNovo.id}:${pNovo.id}`,
          descricao: `${cNovo.nome}: novo parcelamento observado "${pNovo.estabelecimento}"`,
          conflitoComEdicaoManual: false,
        });
      } else if (
        pAtual.valorParcelaCentavos !== pNovo.valorParcelaCentavos ||
        pAtual.quantidadeOriginal !== pNovo.quantidadeOriginal
      ) {
        diffs.push({
          entidade: 'parcelamento',
          id: `${cNovo.id}:${pNovo.id}`,
          descricao: `${cNovo.nome}: atualização em "${pNovo.estabelecimento}"`,
          conflitoComEdicaoManual: Boolean(pAtual.editadoManual),
        });
      }
    }
  }
  return diffs;
}

export interface OpcoesAplicacaoImportacao {
  modoDemo?: boolean;
  /** Skip the post-import guided interview (e.g. demo mode or explicit bypass) */
  pularEntrevista?: boolean;
  /** For conflicting manually edited fields during a revision merge: 'manter_local' | 'usar_arquivo' */
  resolucaoConflitos?: Record<string, 'manter_local' | 'usar_arquivo'>;
  forcarSubstituicao?: boolean;
}

/**
 * Applies a validated initial plan file onto the state.
 * Pure function — never mutates inputs.
 * - Identical re-import is strictly idempotent (Acceptance Test 1).
 * - Never marks predictions as paid/received; reference payroll does not create a statement credit.
 * - Unknown December contribution (null) is excluded from base cash predictions.
 */
export function aplicarImportacaoInicial(
  estadoAtual: EstadoApp,
  arquivo: ArquivoInicialPlano,
  opcoes: OpcoesAplicacaoImportacao = {},
): { estado: EstadoApp; analise: AnaliseImportacaoInicial } {
  const analise = analisarImportacaoInicial(estadoAtual, arquivo);

  if (analise.tipo === 'identica_idempotente' && !opcoes.forcarSubstituicao) {
    return { estado: estadoAtual, analise };
  }

  if (analise.tipo === 'revisao_posterior' && !opcoes.forcarSubstituicao) {
    return {
      estado: mesclarRevisaoPosterior(estadoAtual, arquivo, analise.hashNovo, opcoes.resolucaoConflitos ?? {}),
      analise,
    };
  }

  const base = criarEstadoVazio(opcoes.modoDemo ?? estadoAtual.modoDemo);
  const agora = new Date().toISOString();
  const revisaoPlano = arquivo.revisaoPlano ?? 1;
  const compDataBase = extrairCompetencia(arquivo.dataBase);
  const { ano: anoBase } = parsearCompetencia(compDataBase);

  const contas = [
    {
      id: arquivo.conta.id,
      nome: 'Conta principal',
      tipo: 'corrente' as const,
      saldoInicialSemLimiteCentavos: arquivo.conta.saldoSemLimiteCentavos,
      dataBaseSaldo: arquivo.dataBase,
      incluirNoCaixaOperacional: true,
      encargosPendentesCentavos: arquivo.conta.encargosPendentesCentavos,
      encargosPendentesData: null,
    },
    {
      id: 'reserva',
      nome: 'Reserva separada',
      tipo: 'reserva' as const,
      saldoInicialSemLimiteCentavos: arquivo.conta.reservaSeparadaCentavos,
      dataBaseSaldo: arquivo.dataBase,
      incluirNoCaixaOperacional: false,
      encargosPendentesCentavos: 0,
      encargosPendentesData: null,
    },
  ];

  const categorias: CategoriaOrcamento[] = arquivo.despesasForaDosCartoes.map((d) => ({
    id: d.id,
    nome: d.nome,
    baseMensalCentavos: d.baseMensalCentavos,
    metaTesteCentavos: d.metaTesteCentavos,
    diaVencimento: d.diaVencimento,
    essencial: ['moradia', 'condominio', 'contas', 'alimentacao', 'transporte', 'saude'].includes(d.id),
    flexivelSemanal: ['alimentacao', 'transporte', 'outros'].includes(d.id),
    icone: sugerirIconeCategoria(d.id),
    ativa: true,
  }));

  const movimentos: MovimentoCaixa[] = [];

  // 1. 13th salary prediction in December (NEVER marked as confirmed on import)
  if (arquivo.dezembro.decimoTerceiroEstimadoCentavos > 0) {
    movimentos.push({
      id: `mov-decimo-${anoBase}-12`,
      chaveOcorrencia: `decimo-terceiro:${anoBase}-12`,
      tipo: 'entrada',
      descricao: `13º salário estimado (${anoBase})`,
      contaId: arquivo.conta.id,
      categoriaId: null,
      meioPagamento: 'folha',
      estado: 'previsto',
      origem: 'estimativa',
      valorPrevistoCentavos: arquivo.dezembro.decimoTerceiroEstimadoCentavos,
      valorRealizadoCentavos: null,
      desvioCentavos: 0,
      dataOcorrencia: arquivo.dezembro.dataPrevistaDoDecimo,
      dataVencimento: arquivo.dezembro.dataPrevistaDoDecimo,
      dataPagamento: null,
      mesFinanciado: `${anoBase}-12`,
      essencial: false,
      extraordinaria: true,
      nota: 'Estimativa inicial do 13º. Confirmar valor líquido real ao cair em conta.',
      criadoEm: agora,
    });
  }

  // 2. Remaining December expenses prediction
  if (arquivo.dezembro.despesasRestantesCentavos > 0) {
    const dataDesp =
      arquivo.dezembro.diaDespesasRestantes !== null
        ? `${anoBase}-12-${String(arquivo.dezembro.diaDespesasRestantes).padStart(2, '0')}`
        : null;
    movimentos.push({
      id: `mov-desp-restantes-${anoBase}-12`,
      chaveOcorrencia: `despesas-restantes:${anoBase}-12`,
      tipo: 'saida',
      descricao: `Despesas restantes de dezembro/${anoBase}`,
      contaId: arquivo.conta.id,
      categoriaId: null,
      meioPagamento: 'pix',
      estado: 'previsto',
      origem: 'informado',
      valorPrevistoCentavos: arquivo.dezembro.despesasRestantesCentavos,
      valorRealizadoCentavos: null,
      desvioCentavos: 0,
      dataOcorrencia: dataDesp,
      dataVencimento: dataDesp,
      dataPagamento: null,
      mesFinanciado: `${anoBase}-12`,
      essencial: true,
      nota: 'Despesas previstas até o fim de dezembro fora das faturas de janeiro.',
      criadoEm: agora,
    });
  }

  // 3. First future salary credit financing primeiroMesFinanciado (e.g., Dec 29 salary -> finances 2031-01)
  // Note: folha.competenciaReferencia is historical reference only — NEVER creates a statement credit!
  if (arquivo.folha.liquidoCreditadoCentavos > 0) {
    movimentos.push({
      id: `mov-salario-${arquivo.folha.primeiroMesFinanciado}`,
      chaveOcorrencia: `salario:${arquivo.folha.primeiroMesFinanciado}`,
      tipo: 'entrada',
      descricao: `Salário líquido (financia ${arquivo.folha.primeiroMesFinanciado})`,
      contaId: arquivo.conta.id,
      categoriaId: null,
      meioPagamento: 'folha',
      estado: 'previsto',
      origem: 'estimativa',
      valorPrevistoCentavos: arquivo.folha.liquidoCreditadoCentavos,
      valorRealizadoCentavos: null,
      desvioCentavos: 0,
      dataOcorrencia: arquivo.folha.dataPrimeiroCreditoPrevisto,
      dataVencimento: arquivo.folha.dataPrimeiroCreditoPrevisto,
      dataPagamento: null,
      mesFinanciado: arquivo.folha.primeiroMesFinanciado,
      essencial: false,
      nota: 'Crédito de folha reservado para o orçamento do mês financiado (regra de virada).',
      criadoEm: agora,
    });
  }

  // Note on ajuda de dezembro: when contribuicaoDezembroRecebida === null,
  // it is EXCLUDED from base predictions until the user clarifies whether it is already in initial balance.

  const cartoes = arquivo.cartoes.map((c) => converterCartaoInicial(c, arquivo.dataBase));

  const consignado = arquivo.consignado
    ? {
        ...arquivo.consignado,
        id: 'consignado-principal',
        pendenciaConciliacaoResolvida:
          arquivo.consignado.primeiraParcelaCompensada === true,
        debitoBancarioAdicionalCentavos: null,
        ddcs:
          arquivo.consignado.saldoQuitacaoCentavos !== null &&
          arquivo.consignado.prazoRestanteMeses !== null &&
          arquivo.consignado.dataBaseDDC !== null
            ? [
                {
                  id: 'ddc-inicial',
                  dataBase: arquivo.consignado.dataBaseDDC,
                  saldoQuitacaoCentavos: arquivo.consignado.saldoQuitacaoCentavos,
                  prazoRestanteMeses: arquivo.consignado.prazoRestanteMeses,
                  sistemaAmortizacao: arquivo.consignado.sistemaAmortizacao ?? 'price',
                  observacao: 'Informado no arquivo inicial.',
                  criadoEm: agora,
                },
              ]
            : [],
        propostas: [],
      }
    : null;

  const ehModoDemo = opcoes.modoDemo ?? estadoAtual.modoDemo;

  const estado: EstadoApp = {
    ...base,
    inicializado: true,
    entrevistaConcluida: Boolean(ehModoDemo || opcoes.pularEntrevista),
    revisaoLocal: estadoAtual.revisaoLocal + 1,
    atualizadoEm: agora,
    dataReferenciaHoje: arquivo.dataBase,
    importacao: {
      idImportacao: arquivo.idImportacao,
      revisaoPlano,
      dataBase: arquivo.dataBase,
      hashConteudo: analise.hashNovo,
      importadoEm: agora,
    },
    contas,
    folha: { ...arquivo.folha },
    dezembro: {
      ano: anoBase,
      decimoTerceiroEstimadoCentavos: arquivo.dezembro.decimoTerceiroEstimadoCentavos,
      dataPrevistaDoDecimo: arquivo.dezembro.dataPrevistaDoDecimo,
      despesasRestantesCentavos: arquivo.dezembro.despesasRestantesCentavos,
      diaDespesasRestantes: arquivo.dezembro.diaDespesasRestantes,
      contribuicaoDezembroRecebida: arquivo.dezembro.contribuicaoDezembroRecebida,
      contribuicaoDezembroValorCentavos: arquivo.ajudaMensal.valorCentavos,
    },
    ajudaMensal: {
      ...arquivo.ajudaMensal,
      ativa: arquivo.ajudaMensal.valorCentavos > 0,
    },
    categorias,
    movimentos,
    cartoes,
    consignado,
    planejamento: {
      ...base.planejamento,
      metasDeCorteAtivas: arquivo.planejamento.metasDeCorteAtivas,
      provisaoTesteMensalCentavos: arquivo.planejamento.provisaoTesteMensalCentavos,
      provisaoTesteAtiva: arquivo.planejamento.provisaoTesteAtiva,
      metaInicialReservaCentavos: arquivo.planejamento.metaInicialReservaCentavos,
      mesesMetaSeguinte: arquivo.planejamento.mesesMetaSeguinte,
      extraAmortizacaoAtivo: arquivo.planejamento.extraAmortizacaoAtivo,
      // Fresh personal plans default to Modo Assistente (beginner-friendly); Demo keeps balance-based default
      modoRecuperacaoAtivo: !ehModoDemo ? true : arquivo.conta.saldoSemLimiteCentavos < 0,
    },
    preferencias: {
      ...estadoAtual.preferencias,
      ultimoCartaoId: cartoes[0]?.id ?? null,
      ultimaCategoriaId: categorias.find((c) => c.id === 'alimentacao')?.id ?? categorias[0]?.id ?? null,
    },
  };

  return { estado, analise };
}

/**
 * Merges a higher revisaoPlano by ID without touching realized movements, closed invoices,
 * reconciliations, or personal edits unless explicitly chosen in resolucaoConflitos.
 */
function mesclarRevisaoPosterior(
  estadoAtual: EstadoApp,
  arquivo: ArquivoInicialPlano,
  hashNovo: string,
  resolucaoConflitos: Record<string, 'manter_local' | 'usar_arquivo'>,
): EstadoApp {
  const agora = new Date().toISOString();
  const cartoesAtualizados = estadoAtual.cartoes.map((cAtual) => {
    const cNovo = arquivo.cartoes.find((c) => c.id === cAtual.id);
    if (!cNovo) return cAtual;

    // Merge recurrences by ID
    const recMap = new Map(cAtual.recorrenciasMensais.map((r) => [r.id, r]));
    for (const rNova of cNovo.recorrenciasMensais ?? []) {
      const existente = recMap.get(rNova.id);
      const conflictKey = `${cNovo.id}:${rNova.id}`;
      if (!existente) {
        recMap.set(rNova.id, {
          id: rNova.id,
          nome: rNova.nome,
          valorPrevistoCentavos: rNova.valorPrevistoCentavos,
          tipo: rNova.tipo,
          situacao: rNova.situacao,
          observacao: rNova.observacao ?? null,
          diaIndicativoConferencia: rNova.diaIndicativoConferencia ?? null,
          pausadaAPartirDe: null,
          substituidaPorDetalhes: false,
          agrupamentoPaiId: null,
          ajustesPorMes: {},
        });
      } else if (!existente.editadoManual || resolucaoConflitos[conflictKey] === 'usar_arquivo') {
        recMap.set(rNova.id, {
          ...existente,
          nome: rNova.nome,
          valorPrevistoCentavos: rNova.valorPrevistoCentavos,
          tipo: rNova.tipo,
          situacao: rNova.situacao,
          observacao: rNova.observacao ?? existente.observacao,
          diaIndicativoConferencia: rNova.diaIndicativoConferencia ?? existente.diaIndicativoConferencia,
        });
      }
    }

    // Merge observed installments by ID (preserving user anchors & conferences)
    const parcMap = new Map(cAtual.parcelamentosObservados.map((p) => [p.id, p]));
    for (const pNovo of cNovo.parcelamentosObservados ?? []) {
      const existente = parcMap.get(pNovo.id);
      const conflictKey = `${cNovo.id}:${pNovo.id}`;
      if (!existente) {
        parcMap.set(pNovo.id, {
          id: pNovo.id,
          estabelecimento: pNovo.estabelecimento,
          dataCompra: pNovo.dataCompra,
          mesCompra: pNovo.mesCompra ?? null,
          quantidadeOriginal: pNovo.quantidadeOriginal,
          valorParcelaCentavos: pNovo.valorParcelaCentavos,
          valorAproximadoCentavos: pNovo.valorAproximadoCentavos,
          primeiroMesVencimento: pNovo.primeiroMesVencimento,
          proximaParcelaNumero: pNovo.proximaParcelaNumero,
          proximoMesVencimento: pNovo.proximoMesVencimento,
          diaPrevistoLancamento: pNovo.diaPrevistoLancamento,
          valorUltimaParcelaCentavos: null,
          conferencias: (pNovo.conferencias ?? []).map((cf) => ({ ...cf })),
          canceladoAPartirDe: null,
          observacao: pNovo.observacao ?? null,
        });
      } else if (!existente.editadoManual || resolucaoConflitos[conflictKey] === 'usar_arquivo') {
        parcMap.set(pNovo.id, {
          ...existente,
          estabelecimento: pNovo.estabelecimento,
          valorParcelaCentavos: pNovo.valorParcelaCentavos ?? existente.valorParcelaCentavos,
          valorAproximadoCentavos: pNovo.valorAproximadoCentavos ?? existente.valorAproximadoCentavos,
          quantidadeOriginal: pNovo.quantidadeOriginal ?? existente.quantidadeOriginal,
          observacao: pNovo.observacao ?? existente.observacao,
        });
      }
    }

    // Merge coberturaPorFatura without duplicating keys (preserve existing user reconciliations)
    const cobMap = new Map(
      cAtual.coberturaPorFatura.map((cf) => [`${cf.mesVencimento}:${cf.idRecorrencia}`, cf]),
    );
    for (const cf of cNovo.coberturaPorFatura ?? []) {
      const key = `${cf.mesVencimento}:${cf.idRecorrencia}`;
      if (!cobMap.has(key)) {
        cobMap.set(key, { ...cf });
      }
    }

    // Merge open invoice references only if not closed/paid and not manually edited
    const fatMap = new Map(cAtual.faturas.map((f) => [f.mesVencimento, f]));
    for (const fp of cNovo.faturasPrevistas) {
      const fatAtual = fatMap.get(fp.mesVencimento);
      if (!fatAtual) {
        fatMap.set(fp.mesVencimento, {
          mesVencimento: fp.mesVencimento,
          totalReferenciaCentavos: fp.totalReferenciaCentavos,
          dataConferenciaReferencia: arquivo.dataBase,
          status: 'aberta',
          totalFechadoCentavos: null,
          dataFechamentoEfetiva: null,
          dataVencimentoEfetiva: null,
          encargosParcialPendentes: false,
          divergenciaConciliada: false,
        });
      }
    }

    return {
      ...cAtual,
      recorrenciasMensais: Array.from(recMap.values()),
      parcelamentosObservados: Array.from(parcMap.values()),
      coberturaPorFatura: Array.from(cobMap.values()),
      faturas: Array.from(fatMap.values()),
      origemReferencia: cNovo.origemReferencia ?? cAtual.origemReferencia,
    };
  });

  // Add brand-new cards from the newer revision
  for (const cNovo of arquivo.cartoes) {
    if (!cartoesAtualizados.some((c) => c.id === cNovo.id)) {
      cartoesAtualizados.push(converterCartaoInicial(cNovo, arquivo.dataBase));
    }
  }

  return {
    ...estadoAtual,
    revisaoLocal: estadoAtual.revisaoLocal + 1,
    atualizadoEm: agora,
    importacao: {
      idImportacao: arquivo.idImportacao,
      revisaoPlano: arquivo.revisaoPlano ?? 1,
      dataBase: arquivo.dataBase,
      hashConteudo: hashNovo,
      importadoEm: agora,
    },
    cartoes: cartoesAtualizados,
  };
}
