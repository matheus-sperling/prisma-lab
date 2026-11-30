import type { PapelLab } from './api'

// `User`, `UserSession` e `SecureSessionData` são nomes do nuxt-auth-utils; os campos são do laboratório.
declare module '#auth-utils' {
  interface User { id: string; nome: string; papel: PapelLab; email: string; urlAvatar?: string }
  interface UserSession { entrouEm: string }
  interface SecureSessionData { sujeitoGoogle: string }
}
export {}
