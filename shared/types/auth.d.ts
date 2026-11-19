import type { LabRole } from './api'

declare module '#auth-utils' {
  interface User { id: string; name: string; role: LabRole; email: string; avatarUrl?: string }
  interface UserSession { loggedInAt: string }
  interface SecureSessionData { googleSubject: string }
}
export {}
