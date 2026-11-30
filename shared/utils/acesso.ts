import type { PapelLab } from '../types/api'

/** Administrador e orientador controlam o laboratório; o avaliador só consulta. */
export function podeGerenciarLab(papel?: PapelLab | null) {
  return papel === 'administrador' || papel === 'orientador'
}

export function rotuloPapel(papel?: PapelLab | null) {
  if (papel === 'administrador') return 'Administrador'
  return papel === 'orientador' ? 'Orientador' : 'Avaliador · leitura'
}
