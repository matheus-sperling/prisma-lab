import { describe, expect, it } from 'vitest'
import { shouldPulse } from '../app/utils/live-signal'

const base = { isLive: true, price: 101, previousPrice: 100, now: 10_000, lastPulseTime: 0, minIntervalMs: 1500 }

describe('feixe do miniprisma', () => {
  it('dispara quando o preço muda, para cima ou para baixo', () => {
    expect(shouldPulse(base)).toBe(true)
    expect(shouldPulse({ ...base, price: 99 })).toBe(true)
  })
  it('não dispara no primeiro preço nem quando o preço some', () => {
    expect(shouldPulse({ ...base, previousPrice: undefined })).toBe(false)
    expect(shouldPulse({ ...base, price: undefined })).toBe(false)
  })
  it('fica parado com o mercado parado', () => {
    expect(shouldPulse({ ...base, price: 100 })).toBe(false)
  })
  it('respeita o intervalo mínimo entre dois feixes', () => {
    expect(shouldPulse({ ...base, lastPulseTime: 8_501 })).toBe(false)
    expect(shouldPulse({ ...base, lastPulseTime: 8_500 })).toBe(true)
  })
  it('não dispara sem conexão', () => {
    expect(shouldPulse({ ...base, isLive: false })).toBe(false)
  })
})
