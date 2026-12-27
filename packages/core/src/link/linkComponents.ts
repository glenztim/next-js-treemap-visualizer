import type { ComponentId, ComponentInfo, FileId, FileInfo, RenderEdge } from '@nextmap/shared';
import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import { importBehind, type ComponentFact, type FileFacts } from '../extract/Parser.js';
import { basename } from '../fs/paths.js';
import type { ModuleResolver } from './moduleResolver.js';

export interface LinkResult {
  files: Record<FileId, FileInfo>;
  components: Record<ComponentId, ComponentInfo>;
}

/**
 * Turns per-file facts into the model's files and components, connecting each JSX tag to the
 * component it stands for: tag → import → file → that file's export → component.
 */
export function linkComponents(
  ctx: AnalyzeContext,
  facts: ReadonlyMap<FileId, FileFacts>,
  resolver: ModuleResolver,
): LinkResult {
  const result: LinkResult = { files: {}, components: {} };

  for (const [file, fileFacts] of facts) {
    const ids: ComponentId[] = [];
    for (const component of fileFacts.components) {
      const info = toComponentInfo(file, fileFacts, component);
      info.renders = linkTags(ctx, facts, resolver, file, component);
      result.components[info.id] = info;
      ids.push(info.id);
    }
    // Boundaries are not analysed yet, so every file is reported as 'server' / 'none'.
    result.files[file] = {
      id: file,
      boundary: 'server',
      boundaryReason: 'none',
      loc: fileFacts.loc,
      components: ids,
    };
  }
  return result;
}

function componentId(file: FileId, name: string): ComponentId {
  return `${file}#${name}`;
}

function toComponentInfo(file: FileId, facts: FileFacts, component: ComponentFact): ComponentInfo {
  const { name, startLine, endLine, metrics } = component;
  const exported = facts.exports.filter((e) => e.local === name);
  const isDefault = exported.some((e) => e.exported === 'default');
  return {
    id: componentId(file, name),
    // An anonymous default export is shown under its file name.
    name: name === 'default' ? basename(file).replace(/\..*$/, '') : name,
    file,
    kind: 'component',
    exportKind: isDefault ? 'default' : exported.length > 0 ? 'named' : 'none',
    startLine,
    endLine,
    metrics,
    renders: [],
  };
}

/**
 * One edge per JSX tag, in source order. Tags that are not imported (declared in the same file,
 * or held in a variable) and npm packages are not linked yet.
 */
function linkTags(
  ctx: AnalyzeContext,
  facts: ReadonlyMap<FileId, FileFacts>,
  resolver: ModuleResolver,
  file: FileId,
  component: ComponentFact,
): RenderEdge[] {
  const edges: RenderEdge[] = [];
  const reported = new Set<string>();
  /** For each linked tag (by its index in `component.jsx`), the index of its edge in `edges`. */
  const edgeOfTag = new Map<number, number>();

  for (const [index, { tag, line, parent }] of component.jsx.entries()) {
    const binding = importBehind(facts.get(file)!, tag);
    if (!binding) {
      continue;
    }
    const { specifier, imported } = binding;
    const targetFile = resolver.resolve(specifier, file);
    const targetFacts = targetFile === undefined ? undefined : facts.get(targetFile);
    const local = targetFacts?.exports.find((e) => e.exported === imported)?.local;

    if (targetFile !== undefined && targetFacts?.components.some((c) => c.name === local)) {
      const enclosedBy = enclosingEdge(component.jsx, edgeOfTag, parent);
      edgeOfTag.set(index, edges.length);
      edges.push({ target: componentId(targetFile, local!), line, ...(enclosedBy !== undefined && { enclosedBy }) });
      continue;
    }

    // Say what is missing from the map, once per tag.
    const isMissing = targetFile === undefined;
    if ((isMissing && !resolver.isLocal(specifier)) || reported.has(tag)) {
      continue;
    }
    reported.add(tag);
    addDiagnostic(ctx, {
      severity: 'warning',
      code: isMissing ? 'link/unresolved-import' : 'link/unresolved-component',
      message: isMissing
        ? `<${tag}>: the import "${specifier}" could not be resolved.`
        : `<${tag}>: no component found behind the import "${specifier}".`,
      file,
      line,
    });
  }
  return edges;
}

/**
 * The edge of the nearest enclosing tag that became an edge itself. Tags that did not (npm
 * packages, unresolved imports) are walked past, so the answer is always a project component.
 * A parent always comes before its children in `jsx`, so its edge is already known.
 */
function enclosingEdge(
  jsx: ComponentFact['jsx'],
  edgeOfTag: ReadonlyMap<number, number>,
  parent: number | undefined,
): number | undefined {
  for (let tag = parent; tag !== undefined; tag = jsx[tag]?.parent) {
    const edge = edgeOfTag.get(tag);
    if (edge !== undefined) {
      return edge;
    }
  }
  return undefined;
}
