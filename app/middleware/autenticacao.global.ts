export default defineNuxtRouteMiddleware(async destino => {
  if (!destino.matched.length || ['/entrar', '/convite'].includes(destino.path)) return
  const { loggedIn: conectado, ready: pronto, fetch: buscar } = useUserSession()
  if (!pronto.value) await buscar()
  if (!conectado.value) return navigateTo('/entrar')
})
