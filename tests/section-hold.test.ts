import { describe, expect, it } from 'vitest'
import { createSectionHold } from '../app/utils/section-hold'

describe('destaque do índice "Nesta página"', () => {
  it('sem clique, o destaque segue a rolagem', () => {
    const hold = createSectionHold()
    expect(hold.heldAt(0)).toBeNull()
  })

  it('durante a rolagem até a seção clicada, o destaque fica nela', () => {
    const hold = createSectionHold()
    hold.start('backtests')
    expect(hold.heldAt(0)).toBe('backtests')
    expect(hold.heldAt(400)).toBe('backtests')
  })

  it('ao chegar, continua na seção clicada até a pessoa rolar de novo', () => {
    const hold = createSectionHold()
    hold.start('execucao')
    hold.settle(1800)
    expect(hold.heldAt(1800)).toBe('execucao')
    expect(hold.heldAt(1801)).toBe('execucao')
    expect(hold.heldAt(1700)).toBeNull()
    expect(hold.heldAt(1800)).toBeNull()
  })

  it('rolagem interrompida pela pessoa devolve o destaque à rolagem', () => {
    const hold = createSectionHold()
    hold.start('sinais')
    hold.release()
    expect(hold.heldAt(300)).toBeNull()
  })
})
