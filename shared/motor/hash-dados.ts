import type { Candle } from '../types/lab'
/** Representação canônica em tuplas: não muda quando o JSONB do PostgreSQL reordena as chaves. */
export function conjuntoCanonico(conjuntos: Record<string, Candle[]>): string {
  return JSON.stringify(Object.keys(conjuntos).sort().map(simbolo => [simbolo, [...conjuntos[simbolo]!].sort((a, b) => a.abertoEm - b.abertoEm).map(c => [c.abertoEm, c.fechadoEm, c.abertura, c.maxima, c.minima, c.fechamento, c.volume, c.volumeCotacao])]))
}
