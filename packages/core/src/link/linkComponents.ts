import type { ComponentId, ComponentInfo, FileId, FileInfo, RenderEdge } from '@nextmap/shared';
import type { AnalyzeContext } from '../context.js';
import { addDiagnostic } from '../diagnostics.js';
import { aliasTarget, type ComponentFact, type FileFacts } from '../extract/Parser.js';
import { basename } from '../fs/paths.js';
import type { ExportIndex, TagTarget } from './exportIndex.js';

export interface LinkResult {
  files: Record<FileId, FileInfo>;
  components: Record<ComponentId, ComponentInfo>;
}

/**
 * Turns per-file facts into the model's files and components, connecting each JSX tag to the
 * component it stands for (see ExportIndex). A route file that only passes on a default export
 * gets a component that renders it, so that the route is not empty.
 */
export function linkComponents(
  ctx: AnalyzeContext,
  facts: ReadonlyMap<FileId, FileFacts>,
  exports: ExportIndex,
  routeFiles: ReadonlySet<FileId>,
): LinkResult {
  const result: LinkResult = { files: {}, components: {} };

  for (const [file, fileFacts] of facts) {
    const ids: ComponentId[] = [];
    for (const component of fileFacts.components) {
      const info = toComponentInfo(file, fileFacts, component);
      info.renders = linkTags(ctx, exports, result.components, file, component);
      result.components[info.id] = info;
      ids.push(info.id);
    }
    const passedOn = routeFiles.has(file) ? exports.passedOnDefault(file) : undefined;
    if (passedOn) {
      const info = passingComponent(file, fileFacts, componentId(passedOn.file, passedOn.name));
      result.components[info.id] = info;
      ids.push(info.id);
    }
    // findBoundaries() overwrites the boundary; it needs all files at once.
    result.files[file] = {
      id: file,
      boundary: 'server',
      boundaryReason: 'none',
      ...(fileFacts.directive && { directive: fileFacts.directive }),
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
  // `export default memo(Row)` exports Row under the name 'default'.
  const exported = facts.exports.filter((e) => aliasTarget(facts, e.local) === name);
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

/** Stands for a route file's `export { default } from …`. It has no code of its own. */
function passingComponent(file: FileId, facts: FileFacts, target: ComponentId): ComponentInfo {
  return {
    id: componentId(file, 'default'),
    name: basename(file).replace(/\..*$/, ''),
    file,
    kind: 'component',
    exportKind: 'default',
    startLine: 1,
    endLine: 1,
    metrics: { loc: facts.loc, functions: 0, hooks: 0, props: 0 },
    renders: [{ target, line: 1 }],
  };
}

/**
 * The component that stands for something from a package. It has no file, lines or renders of its
 * own: `file` is the package's specifier. It is added to `components` the first time it is used.
 */
function packageLeaf(
  components: Record<ComponentId, ComponentInfo>,
  { specifier, name }: Extract<TagTarget, { kind: 'package' }>,
  tag: string,
): ComponentId {
  const id = componentId(specifier, name);
  const isDefault = name === 'default' || name.startsWith('default.');
  components[id] ??= {
    id,
    // A default export has no name in the package; show what it was imported as.
    name: isDefault ? tag : name,
    file: specifier,
    kind: specifier === 'next' || specifier.startsWith('next/') ? 'framework' : 'external',
    exportKind: isDefault ? 'default' : 'named',
    startLine: 0,
    endLine: 0,
    metrics: { loc: 0, functions: 0, hooks: 0, props: 0 },
    renders: [],
  };
  return id;
}

/** One edge per JSX tag that stands for a component, of the project or of a package, in source order. */
function linkTags(
  ctx: AnalyzeContext,
  exports: ExportIndex,
  components: Record<ComponentId, ComponentInfo>,
  file: FileId,
  component: ComponentFact,
): RenderEdge[] {
  const edges: RenderEdge[] = [];
  const reported = new Set<string>();
  /**
   * For each tag linked to a project component (by its index in `component.jsx`), the index of its
   * edge in `edges`. Only those can enclose others: a package box is a leaf.
   */
  const edgeOfTag = new Map<number, number>();

  for (const [index, { tag, line, parent }] of component.jsx.entries()) {
    const target = exports.resolveTag(file, tag);
    if (target.kind === 'component' || target.kind === 'package') {
      const enclosedBy = enclosingEdge(component.jsx, edgeOfTag, parent);
      let id: ComponentId;
      if (target.kind === 'component') {
        edgeOfTag.set(index, edges.length);
        id = componentId(target.file, target.name);
      } else {
        id = packageLeaf(components, target, tag);
      }
      edges.push({ target: id, line, ...(enclosedBy !== undefined && { enclosedBy }) });
      continue;
    }
    // Say what is missing from the map, once per tag.
    if (target.kind === 'none' || reported.has(tag)) {
      continue;
    }
    reported.add(tag);
    addDiagnostic(ctx, {
      severity: 'warning',
      code: `link/${target.kind}`,
      message:
        target.kind === 'unresolved-import'
          ? `<${tag}>: the import "${target.specifier}" could not be resolved.`
          : `<${tag}>: no component found behind the import "${target.specifier}".`,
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
