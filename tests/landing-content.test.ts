import { describe, expect, it } from 'vitest'
import { AUTHORSHIP, LANDING_STOPS, getLandingStart, getMissingAuthorship } from '../app/utils/landing-content'
import { STOP_COUNT } from '../app/utils/prism-scene/model'

describe('conteúdo da landing', () => {
  it('tem uma parada de texto para cada parada da câmera, com âncoras únicas', () => {
    expect(LANDING_STOPS).toHaveLength(STOP_COUNT)
    expect(new Set(LANDING_STOPS.map(stop => stop.id)).size).toBe(STOP_COUNT)
  })

  it('não mostra números de resultado: o único número nos textos é o tamanho da carteira', () => {
    for (const stop of LANDING_STOPS) {
      const numbers = `${stop.title} ${stop.text}`.match(/\d+|%/g) ?? []
      expect(numbers.filter(value => value !== '40'), stop.id).toEqual([])
    }
  })

  it('aponta os campos de autoria que ainda não foram preenchidos', () => {
    expect(getMissingAuthorship({ ...AUTHORSHIP, author: 'Fulano', advisor: '[PREENCHER: orientador]' })).toContain('advisor')
    expect(getMissingAuthorship({ ...AUTHORSHIP, author: 'Fulano' })).not.toContain('author')
  })

  it('publica a autoria completa, sem texto provisório', () => {
    expect(getMissingAuthorship(AUTHORSHIP)).toEqual([])
  })
})

describe('onde a landing começa', () => {
  const doorId = 'porta'

  it('recarregar volta ao topo, mesmo parado na porta ou numa parada do meio', () => {
    expect(getLandingStart({ hash: '#porta', doorId, isReload: true })).toBe('top')
    expect(getLandingStart({ hash: '#luz', doorId, isReload: true })).toBe('top')
  })

  it('chegar pedindo a porta (ao sair do laboratório ou por link) abre no login', () => {
    expect(getLandingStart({ hash: '#porta', doorId, isReload: false })).toBe('door')
  })

  it('sem âncora começa no topo; com outra âncora vai até ela', () => {
    expect(getLandingStart({ hash: '', doorId, isReload: false })).toBe('top')
    expect(getLandingStart({ hash: '#luz', doorId, isReload: false })).toBe('anchor')
  })
})
