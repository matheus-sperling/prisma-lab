export interface PulseInput {
  isLive: boolean
  price: number | undefined
  previousPrice: number | undefined
  now: number
  lastPulseTime: number
  minIntervalMs: number
}

/** O feixe do miniprisma só passa quando o preço muda de fato, e nunca antes do intervalo mínimo. */
export const shouldPulse = ({ isLive, price, previousPrice, now, lastPulseTime, minIntervalMs }: PulseInput): boolean =>
  isLive && !!price && !!previousPrice && price !== previousPrice && now - lastPulseTime >= minIntervalMs
