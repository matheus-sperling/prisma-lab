export default defineNuxtRouteMiddleware(async to => {
  if (!to.matched.length || ['/login', '/convite'].includes(to.path)) return
  const { loggedIn, ready, fetch } = useUserSession()
  if (!ready.value) await fetch()
  if (!loggedIn.value) return navigateTo('/login')
})
