export default defineNuxtRouteMiddleware(async to => {
  if (!to.matched.length || ['/', '/entrar', '/convite'].includes(to.path)) return
  const { loggedIn, ready, fetch: fetchSession } = useUserSession()
  if (!ready.value) await fetchSession()
  if (!loggedIn.value) return navigateTo('/entrar')
})
