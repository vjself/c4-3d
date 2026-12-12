export type Kind = 'person' | 'system' | 'container' | 'component' | 'boundary';
export type Shape = 'default' | 'db' | 'queue';
export interface SourceRef { file: string; line: number; diagramId: string }
export interface Diagnostic { severity: 'error' | 'warning' | 'info'; message: string; file: string; line: number }
export interface InputFile { name: string; text: string }

/** One element exactly as one diagram declares it. */
export interface RawElement {
  key: string; alias: string; name: string; kind: Kind; shape: Shape; external: boolean;
  isBoundary: boolean; technology: string; description: string; parentKey?: string; source: SourceRef;
}
export interface RawRel {
  from: string; to: string; label: string; technology: string; bidirectional: boolean; source: SourceRef;
}
export interface RawDiagram { id: string; title: string; file: string; line: number; type: string; elements: RawElement[]; rels: RawRel[] }

export interface C4Element {
  id: string; alias: string; name: string; kind: Kind; shape: Shape; external: boolean;
  technology: string; description: string; parentId?: string; group?: string; sources: SourceRef[];
  /** Only ever drawn as a boundary, so it has no description or technology of its own. */
  boundaryOnly: boolean;
}
export interface Relationship {
  id: string; from: string; to: string; label: string; technology: string; bidirectional: boolean; sources: SourceRef[];
}
export interface Diagram { id: string; title: string; file: string; type: string; elementIds: string[]; relationshipIds: string[]; steps?: string[] }
/** aWhere and bWhere are "file:line", so two elements with the same name can be told apart. */
export interface Suggestion { key: string; a: string; b: string; reason: string; aLabel: string; bLabel: string; aWhere: string; bWhere: string }
export type Decisions = Record<string, 'accept' | 'reject'>;
export interface Note { file: string; text: string }
export interface Workspace {
  elements: Map<string, C4Element>; children: Map<string, string[]>; relationships: Relationship[];
  diagrams: Diagram[]; diagnostics: Diagnostic[]; suggestions: Suggestion[]; notes: Note[];
}
