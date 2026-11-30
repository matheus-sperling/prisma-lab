import { pgTable, text, uuid, integer, boolean, timestamp, numeric, jsonb, bigint, primaryKey, uniqueIndex, index } from 'drizzle-orm/pg-core'
import type { DefinicaoEstrategia, OpcoesBacktest, ResultadoBacktest, Candle, Decisao } from '../../shared/types/lab'
import type { PapelConvite } from '../../shared/types/api'

// Espelha server/banco/migracoes/0001_estrutura.sql.
const dinheiro = (nome: string) => numeric(nome, { precision: 38, scale: 18 }).notNull().default('0')
const criado = () => timestamp('criado_em', { withTimezone: true }).notNull().defaultNow()
const momento = (nome: string) => timestamp(nome, { withTimezone: true })
export const PAPEIS_CONVITE = ['orientador', 'avaliador'] as const satisfies readonly PapelConvite[]

export const estrategias = pgTable('estrategias', { id: uuid('id').primaryKey(), nome: text('nome').notNull(), descricao: text('descricao').notNull(), versaoAtual: integer('versao_atual').notNull().default(1), criadoEm: criado() })
export const versoesEstrategia = pgTable('versoes_estrategia', { id: uuid('id').primaryKey(), idEstrategia: uuid('id_estrategia').notNull().references(() => estrategias.id), versao: integer('versao').notNull(), definicao: jsonb('definicao').$type<DefinicaoEstrategia>().notNull(), criadoEm: criado() }, t => [uniqueIndex('versoes_estrategia_unica').on(t.idEstrategia, t.versao)])
export const experimentos = pgTable('experimentos', { id: uuid('id').primaryKey(), nome: text('nome').notNull(), idVersaoEstrategia: uuid('id_versao_estrategia').notNull().references(() => versoesEstrategia.id), orcamento: dinheiro('orcamento'), status: text('status').notNull().default('ativo'), motivo: text('motivo'), intervencoesManuais: integer('intervencoes_manuais').notNull().default(0), criadoEm: criado(), processadoEm: momento('processado_em'), encerradoEm: momento('encerrado_em') })
export const posicoes = pgTable('posicoes', { idExperimento: uuid('id_experimento').notNull().references(() => experimentos.id), simbolo: text('simbolo').notNull(), caixaInicial: dinheiro('caixa_inicial'), caixa: dinheiro('caixa'), quantidade: dinheiro('quantidade'), custoBase: dinheiro('custo_base'), resultadoRealizado: dinheiro('resultado_realizado'), precoMarcacao: dinheiro('preco_marcacao'), ultimoCandleEm: bigint('ultimo_candle_em', { mode: 'number' }).notNull().default(0) }, t => [primaryKey({ columns: [t.idExperimento, t.simbolo] })])
export const ordens = pgTable('ordens', { id: uuid('id').primaryKey(), idExperimento: uuid('id_experimento').notNull().references(() => experimentos.id), simbolo: text('simbolo').notNull(), lado: text('lado').$type<'BUY' | 'SELL'>().notNull(), idOrdemCliente: text('id_ordem_cliente').notNull().unique(), chaveDeduplicacao: text('chave_deduplicacao').notNull().unique(), status: text('status').notNull().default('CRIADA'), quantidade: dinheiro('quantidade'), valorCotacao: dinheiro('valor_cotacao'), quantidadeExecutada: dinheiro('quantidade_executada'), valorExecutado: dinheiro('valor_executado'), idOrdemBinance: text('id_ordem_binance'), motivo: text('motivo').notNull(), origem: text('origem').notNull().default('ESTRATEGIA'), ultimoErro: text('ultimo_erro'), criadoEm: criado(), atualizadoEm: momento('atualizado_em').notNull().defaultNow() }, t => [index('ordens_status_idx').on(t.status), index('ordens_experimento_idx').on(t.idExperimento, t.criadoEm.desc())])
export const execucoes = pgTable('execucoes', { id: text('id').primaryKey(), idOrdem: uuid('id_ordem').notNull().references(() => ordens.id), simbolo: text('simbolo').notNull(), lado: text('lado').$type<'BUY' | 'SELL'>().notNull(), tempo: bigint('tempo', { mode: 'number' }).notNull(), preco: dinheiro('preco'), quantidade: dinheiro('quantidade'), valor: dinheiro('valor'), comissao: dinheiro('comissao'), ativoComissao: text('ativo_comissao').notNull(), resultado: numeric('resultado', { precision: 38, scale: 18 }), criadoEm: criado() }, t => [index('execucoes_tempo_idx').on(t.tempo.desc())])
export const sinais = pgTable('sinais', { id: uuid('id').primaryKey(), idExperimento: uuid('id_experimento').notNull().references(() => experimentos.id), simbolo: text('simbolo').notNull(), candleEm: bigint('candle_em', { mode: 'number' }).notNull(), decisao: text('decisao').$type<Decisao>().notNull(), motivo: text('motivo').notNull(), valores: jsonb('valores').$type<Record<string, number | null>>().notNull(), criadoEm: criado() }, t => [uniqueIndex('sinais_candle_unico').on(t.idExperimento, t.simbolo, t.candleEm), index('sinais_criado_idx').on(t.criadoEm.desc())])
export const backtests = pgTable('backtests', { id: uuid('id').primaryKey(), idVersaoEstrategia: uuid('id_versao_estrategia').notNull().references(() => versoesEstrategia.id), definicao: jsonb('definicao').$type<DefinicaoEstrategia>().notNull(), opcoes: jsonb('opcoes').$type<OpcoesBacktest>().notNull(), status: text('status').notNull().default('na_fila'), progresso: integer('progresso').notNull().default(0), resultado: jsonb('resultado').$type<ResultadoBacktest>(), erro: text('erro'), criadoEm: criado(), concluidoEm: momento('concluido_em') })
export const cacheMercado = pgTable('cache_mercado', { chave: text('chave').primaryKey(), simbolo: text('simbolo').notNull(), candles: jsonb('candles').$type<Candle[]>().notNull(), criadoEm: criado() }, t => [index('cache_mercado_criado_idx').on(t.criadoEm)])
export const instantaneos = pgTable('instantaneos', { idExperimento: uuid('id_experimento').notNull().references(() => experimentos.id), tempo: bigint('tempo', { mode: 'number' }).notNull(), patrimonio: dinheiro('patrimonio'), caixa: dinheiro('caixa'), resultadoRealizado: dinheiro('resultado_realizado') }, t => [primaryKey({ columns: [t.idExperimento, t.tempo] })])
export const configuracoes = pgTable('configuracoes', { id: text('id').primaryKey(), envioHabilitado: boolean('envio_habilitado').notNull().default(false), impressaoConta: text('impressao_conta'), trabalhadorEm: momento('trabalhador_em'), erroTrabalhador: text('erro_trabalhador'), criadoEm: criado() })
export const convites = pgTable('convites', {
  id: uuid('id').primaryKey(),
  nome: text('nome'),
  email: text('email'),
  papel: text('papel', { enum: PAPEIS_CONVITE }).notNull().default('avaliador'),
  sujeitoGoogle: text('sujeito_google'),
  hashCodigo: text('hash_codigo').notNull().unique(),
  expiraEm: momento('expira_em').notNull(),
  resgatadoEm: momento('resgatado_em'),
  revogadoEm: momento('revogado_em'),
  criadoEm: criado(),
})
export const concessoes = pgTable('concessoes', { chave: text('chave').primaryKey(), dono: uuid('dono').notNull(), expiraEm: momento('expira_em').notNull() })
export const perfisUsuario = pgTable('perfis_usuario', { id: text('id').primaryKey(), sujeitoGoogle: text('sujeito_google').notNull(), nome: text('nome').notNull(), email: text('email').notNull(), urlAvatar: text('url_avatar'), atualizadoEm: momento('atualizado_em').notNull().defaultNow() })
export const registroAuditoria = pgTable('registro_auditoria', { id: uuid('id').primaryKey(), nivel: text('nivel').$type<'info' | 'aviso'>().notNull(), tipo: text('tipo').notNull(), mensagem: text('mensagem').notNull(), criadoEm: criado() })
