/// <reference types="vite/client" />
interface Window {
  /** Set by the c4-3d command: 'serve' fetches files from it and follows changes; 'export' carries the files. */
  __C4__?: { mode: 'serve' } | { mode: 'export'; files: import('../core/types').InputFile[] };
}
declare module 'elkjs/lib/elk.bundled.js' { export { default } from 'elkjs/lib/elk-api' }
declare module 'elkjs/lib/elk-api' {
  export interface ElkNode { id: string; x?: number; y?: number; width?: number; height?: number; children?: ElkNode[]; edges?: { id: string; sources: string[]; targets: string[] }[]; layoutOptions?: Record<string, string> }
  export default class ELK { constructor(o?: { workerUrl?: string }); layout(g: ElkNode): Promise<ElkNode> }
}
