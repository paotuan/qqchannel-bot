declare module '@paotuan/syncserver' {
  import WebSocket from 'ws'
  import { Doc } from 'yjs'
  import { LeveldbPersistence } from 'y-leveldb'

  export interface ICreateWssOptions {
    persistenceDir?: string
  }

  export function createWss(options?: ICreateWssOptions): WebSocket.Server<WebSocket>
  export function getYDoc(docName: string, onload?: () => void, gc?: boolean, onError?: (error: unknown) => void): Doc
  export function getPersistence(): { provider: LeveldbPersistence } | null
  export { Doc }
}
