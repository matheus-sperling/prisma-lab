import type { LabRole } from './api'

// `User`, `UserSession` e `SecureSessionData` são nomes do nuxt-auth-utils; os campos são do laboratório.
declare module '#auth-utils' {
  interface User { id: string; name: string; role: LabRole; email: string; avatarUrl?: string }
  interface UserSession { signedInAt: string }
  interface SecureSessionData { googleSubject: string }
}
export {}
