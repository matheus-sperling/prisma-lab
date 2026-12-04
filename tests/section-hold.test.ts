import { describe, expect, it } from 'vitest'
import { createSectionHold } from '../app/utils/section-hold'

describe('destaque do índice "Nesta página"', () => {
  it('durante a rolagem até a seção clicada, o destaque fica nela', () => {
    const sectionHold = createSectionHold()
    sectionHold.start('backtests')
    expect(sectionHold.getHeldSection(0)).toBe('backtests')
    expect(sectionHold.getHeldSection(400)).toBe('backtests')
  })

  it('ao chegar, continua na seção clicada até a pessoa rolar de novo', () => {
    const sectionHold = createSectionHold()
    sectionHold.start('execution')
    sectionHold.settle(1800)
    expect(sectionHold.getHeldSection(1800)).toBe('execution')
    expect(sectionHold.getHeldSection(1801)).toBe('execution')
    expect(sectionHold.getHeldSection(1700)).toBeNull()
    expect(sectionHold.getHeldSection(1800)).toBeNull()
  })

  it('sem clique ou com a rolagem interrompida pela pessoa, o destaque segue a rolagem', () => {
    const sectionHold = createSectionHold()
    expect(sectionHold.getHeldSection(0)).toBeNull()
    sectionHold.start('signals')
    sectionHold.release()
    expect(sectionHold.getHeldSection(300)).toBeNull()
  })
})
