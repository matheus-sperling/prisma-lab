// Anima o loading fora da página: abrir a landing prende a página por centenas de milissegundos.
import { runLoader, type LoaderMessage } from './loader-renderer'

const loader = runLoader({ onFirstFrame: () => postMessage('drawn') })
onmessage = ({ data }: MessageEvent<LoaderMessage>) => loader.handleMessage(data, data.type === 'layout' ? data.canvas : undefined)
