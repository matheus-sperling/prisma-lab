import { z } from '../../shared/validacao'

const esquemaPerfilGoogle = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().max(320),
  email_verified: z.literal(true),
  hd: z.string().min(1).optional(),
  name: z.string().trim().max(200).optional(),
  picture: z.string().max(2048).optional(),
})

export function lerPerfilGoogle(valor: unknown, nomeAlternativo: string) {
  const perfil = esquemaPerfilGoogle.parse(valor)
  let urlAvatar: string | null = null
  if (perfil.picture) {
    try {
      const url = new URL(perfil.picture)
      if (url.protocol === 'https:' && !url.username && !url.password && !url.port
        && (url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com'))) urlAvatar = url.href
    } catch { /* Sem foto válida do Google, a interface mostra as iniciais. */ }
  }
  const email = perfil.email.toLowerCase()
  return {
    sujeitoGoogle: perfil.sub,
    nome: perfil.name || nomeAlternativo,
    email,
    urlAvatar,
    emailConfiavel: email.endsWith('@gmail.com') || Boolean(perfil.hd),
  }
}

export type PerfilGoogle = ReturnType<typeof lerPerfilGoogle>
