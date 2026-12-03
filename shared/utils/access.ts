import type { LabRole } from '../types/api'

/** Administrador e orientador controlam o laboratório; o avaliador só consulta. */
export function canManageLab(role?: LabRole | null) {
  return role === 'admin' || role === 'advisor'
}

export function getRoleLabel(role?: LabRole | null) {
  if (role === 'admin') return 'Administrador'
  return role === 'advisor' ? 'Orientador' : 'Avaliador · leitura'
}
