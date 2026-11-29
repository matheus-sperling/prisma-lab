import { describe, expect, it } from 'vitest'
import { canManageLab, roleLabel } from '../shared/utils/access'

describe('permissões do laboratório', () => {
  it('dá controle total ao administrador e ao orientador', () => {
    expect(canManageLab('admin')).toBe(true)
    expect(canManageLab('advisor')).toBe(true)
  })

  it('mantém o avaliador e sessões sem papel só com leitura', () => {
    expect(canManageLab('viewer')).toBe(false)
    expect(canManageLab(undefined)).toBe(false)
    expect(canManageLab(null)).toBe(false)
  })

  it('identifica cada papel', () => {
    expect(roleLabel('admin')).toBe('Administrador')
    expect(roleLabel('advisor')).toBe('Orientador')
    expect(roleLabel('viewer')).toBe('Avaliador · leitura')
  })
})
