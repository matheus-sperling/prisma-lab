declare module '#auth-utils' {
  interface User { id: string; name: string; role: 'admin' | 'viewer' }
  interface UserSession { loggedInAt: string }
}
export {}
