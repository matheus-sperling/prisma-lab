declare module '#auth-utils' {
  interface User { id: string; name: string; role: 'admin' | 'viewer'; email?: string; avatarUrl?: string; googleConnected?: boolean }
  interface UserSession { loggedInAt: string }
}
export {}
