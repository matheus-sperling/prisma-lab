import { describe, expect, it } from 'vitest'
import { canManageLab } from '../shared/utils/access'

describe('permissões do laboratório', () => {
  it('dá controle total ao administrador e ao orientador', () => {
    expect(canManageLab('admin')).toBe(true)
    expect(canManageLab('advisor')).toBe(true)
  })

  it('mantém o avaliador e sessões sem papel só com leitura', () => {
    expect(canManageLab('reviewer')).toBe(false)
    expect(canManageLab(undefined)).toBe(false)
    expect(canManageLab(null)).toBe(false)
  })
})
