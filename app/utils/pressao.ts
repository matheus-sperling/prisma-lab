// Animação de clique em qualquer botão do site (plugins/retorno-pressao.client.ts). Funções puras:
// testáveis sem DOM.

/** O que conta como botão: controles, links que parecem botão, opções de lista, checkboxes. */
export const SELETOR_PRESSAO = [
  'button',
  'a[href]',
  '[role=button]',
  '[role=tab]',
  '[role=option]',
  '[role=menuitem]',
  'summary',
  'input[type=checkbox]',
].join(',')

/** Quanto o botão afunda e por quanto tempo (ms). */
export const ESCALA_PRESSAO = 0.955
export const MS_AFUNDAR = 90
export const MS_VOLTAR = 380
export const MS_ONDA = 520

/** Quanto o repique passa do tamanho normal, em proporção ao quanto afundou. */
const REPIQUE = 0.55
/**
 * Encolhida máxima em pixels (somando os dois lados). Num botão estreito ESCALA_PRESSAO fica abaixo
 * disso; num largo (o campo de escolha ocupa a linha toda) a mesma escala tira dezenas de pixels
 * e o repique sacode o campo inteiro, então a escala ali é limitada a esse tanto.
 */
export const PX_MAXIMO_AFUNDAR = 10

/** Escala do afundar para um elemento com essa largura (px). */
export function escalaPressao(largura: number): number {
  if (!(largura > 0)) return ESCALA_PRESSAO
  return Math.max(ESCALA_PRESSAO, 1 - PX_MAXIMO_AFUNDAR / largura)
}

/**
 * Quadros-chave para um elemento com essa largura: `in` afunda, `out` volta com um leve repique
 * de mola e `tap` faz o ciclo inteiro (teclado: Enter/Espaço).
 */
export function quadrosPressao(largura: number): { afundar: Keyframe[]; voltar: Keyframe[]; toque: Keyframe[] } {
  const afundado = String(escalaPressao(largura))
  const pico = String(1 + (1 - escalaPressao(largura)) * REPIQUE)
  return {
    afundar: [{ scale: '1' }, { scale: afundado }],
    voltar: [{ scale: afundado }, { scale: pico, offset: 0.45 }, { scale: '1' }],
    toque: [{ scale: '1' }, { scale: afundado, offset: 0.22 }, { scale: pico, offset: 0.58 }, { scale: '1' }],
  }
}

/**
 * Tecla que aciona o elemento focado: Enter em botões e links; Espaço só em botões e checkboxes
 * (num link, Espaço rola a página).
 */
export function ehTeclaAtivacao(tecla: string, tag: string, papel?: string | null): boolean {
  const elemento = tag.toLowerCase()
  if (elemento === 'input') return tecla === ' '
  if (tecla === 'Enter') return true
  if (tecla !== ' ') return false
  return elemento === 'button' || elemento === 'summary' || (papel != null && papel !== 'link')
}

/**
 * Espera antes de soltar: num toque rápido o dedo sai antes de o botão terminar de afundar; a
 * volta só começa depois, para a animação sempre aparecer inteira.
 */
export function atrasoSoltura(apertadoEm: number, agora: number, msAfundar = MS_AFUNDAR): number {
  return Math.max(0, msAfundar - (agora - apertadoEm))
}

type Retangulo = { left: number; top: number; width: number; height: number }

/** Círculo da onda: centrado no ponto tocado e grande o bastante para cobrir o canto mais longe. */
export function geometriaOnda(retangulo: Retangulo, x: number, y: number) {
  const deslocamentoX = x - retangulo.left
  const deslocamentoY = y - retangulo.top
  const raio = Math.hypot(Math.max(deslocamentoX, retangulo.width - deslocamentoX), Math.max(deslocamentoY, retangulo.height - deslocamentoY))
  return { tamanho: raio * 2, esquerda: deslocamentoX - raio, topo: deslocamentoY - raio }
}

/**
 * Toque nos itens do menu ([data-pressao=prisma]): uma luz branca se espalha até as bordas e, ao
 * encostar nelas, um traço com as cores do prisma dá uma volta na borda. Tempos em ms.
 */
export const MS_LUZ = 300
export const MS_ATRASO_BORDA = 130
export const MS_BORDA = 600
/** Quanto o menu do celular espera, depois do toque, antes de deslizar para fora. */
export const MS_ESPERA_MENU = 320

/**
 * Ângulo (graus, sentido horário a partir das 12h, 0–360) do ponto da borda mais próximo do toque,
 * visto do centro do elemento: é onde a luz encosta primeiro e onde o traço começa.
 */
export function anguloBorda(retangulo: Retangulo, x: number, y: number): number {
  const direita = retangulo.left + retangulo.width
  const base = retangulo.top + retangulo.height
  const px = Math.min(Math.max(x, retangulo.left), direita)
  const py = Math.min(Math.max(y, retangulo.top), base)
  const bordas: [number, number, number][] = [
    [py - retangulo.top, px, retangulo.top],
    [base - py, px, base],
    [px - retangulo.left, retangulo.left, py],
    [direita - px, direita, py],
  ]
  const [, ex, ey] = bordas.reduce((melhor, borda) => (borda[0] < melhor[0] ? borda : melhor))
  const cx = retangulo.left + retangulo.width / 2
  const cy = retangulo.top + retangulo.height / 2
  const graus = (Math.atan2(ex - cx, cy - ey) * 180) / Math.PI
  return (graus + 360) % 360
}
