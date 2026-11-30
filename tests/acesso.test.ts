import { describe, expect, it } from 'vitest'
import { podeGerenciarLab, rotuloPapel } from '../shared/utils/acesso'

describe('permissões do laboratório', () => {
  it('dá controle total ao administrador e ao orientador', () => {
    expect(podeGerenciarLab('administrador')).toBe(true)
    expect(podeGerenciarLab('orientador')).toBe(true)
  })

  it('mantém o avaliador e sessões sem papel só com leitura', () => {
    expect(podeGerenciarLab('avaliador')).toBe(false)
    expect(podeGerenciarLab(undefined)).toBe(false)
    expect(podeGerenciarLab(null)).toBe(false)
  })

  it('identifica cada papel', () => {
    expect(rotuloPapel('administrador')).toBe('Administrador')
    expect(rotuloPapel('orientador')).toBe('Orientador')
    expect(rotuloPapel('avaliador')).toBe('Avaliador · leitura')
  })
})
