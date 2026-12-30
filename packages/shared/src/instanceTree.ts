// The unfolded tree the treemap is drawn from. It is derived from a ProjectModel on demand and
// never stored (CLAUDE.md, "Data contract").
import type {
  ComponentId,
  ComponentInfo,
  FileId,
  ProjectModel,
  RouteFile,
  RouteFileKind,
  RouteNode,
} from './model.js';

/** `self` is the synthetic leaf the webview adds for a parent's own code. */
export type InstanceKind = 'route' | 'component' | 'framework' | 'external' | 'self';

export interface InstanceNode {
  /** Unique within one tree. Used as the React key. */
  key: string;
  kind: InstanceKind;
  name: string;
  /** This node's OWN size (lines of code). Children are not included. */
  value: number;
  children: InstanceNode[];
  /** The component behind this instance. All instances of one component share it. */
  defId?: ComponentId;
  /**
   * Project-relative path to open on click. For a package leaf there is no such file, so it is where
   * the tag is written.
   */
  file?: FileId;
  line?: number;
  /**
   * The tag this instance comes from: the component that writes it and the index of the edge in its
   * `renders`. Absent for folders and route files.
   */
  usedAt?: { by: ComponentId; edge: number };
  /** For a 'framework' or 'external' leaf: the package it comes from, e.g. "next/link". */
  from?: string;
  /**
   * Where this instance's code runs: 'client' if its own file says "use client" or the component that
   * renders it is already client code. Absent for folders and for files that are not code.
   */
  runsOn?: 'server' | 'client';
  /** true where "use client" takes effect: a client instance rendered by server code. */
  clientBoundary?: boolean;
  /** See RouteFile.conditional. */
  conditional?: boolean;
  /** true if children were cut off by a cycle or a cap. */
  truncated?: boolean;
  /**
   * true if this instance is shown inside a wrapper that does not render it itself: the wrapper
   * only places it, as `children` or in a prop (see RenderEdge.enclosedBy).
   */
  passedIn?: boolean;
}

export interface BuildOptions {
  sizeBy?: 'loc' | 'functions' | 'hooks' | 'props';
  maxDepth?: number;
}

/**
 * The size of a package leaf. It has no lines in the project, so this is only what makes it big
 * enough to see and click.
 */
export const LIBRARY_SIZE = 5;

const MAX_DEPTH = 20;
const MAX_NODES = 5000;

/** What one unfolding run carries along. */
interface Unfold {
  model: ProjectModel;
  maxDepth: number;
  /** Component instances that may still be created. */
  nodesLeft: number;
}

/**
 * Turns the model into the tree that gets drawn. Pure: does not change `model`.
 *
 * - Every RouteNode becomes a node of kind 'route' with value 0, named after its folder (the app
 *   directory has segment "", so its id is used). Its file nodes come first, then its child routes.
 * - A folder's `layout` contains what Next.js renders into its `{children}`: the files in
 *   WRAPPED_BY_LAYOUT and every child route with UI, after what the layout renders itself.
 * - A file node is named after the file and contains what the file's default export renders. It is
 *   sized by that component's own lines, so imports, `metadata` and other exports do not count. A file
 *   without a component (route.ts, an image) is sized by the whole file.
 * - Every JSX usage becomes its own instance, sized by the component's own lines. All instances of
 *   one component share a `defId`.
 * - A component from a package renders nothing that is known, and has a fixed small size
 *   (LIBRARY_SIZE). It only has children if usages are written inside it (`enclosedBy`).
 * - A usage with `enclosedBy` goes inside the instance of that enclosing component, marked
 *   `passedIn`. Its own subtree is still unfolded from the component that renders it.
 * - Server or client is decided per instance, along the chain of RENDERING components, so a
 *   passed-in usage takes its side from the component that writes the tag, not from the wrapper.
 *   Every route file starts its own chain: what fills a layout's `{children}` is not rendered by it.
 * - A component that is already among its own ancestors, or is beyond a cap, is left out and its
 *   parent is marked `truncated`.
 */
export function buildInstanceTree(model: ProjectModel, options: BuildOptions = {}): InstanceNode {
  const state: Unfold = { model, maxDepth: options.maxDepth ?? MAX_DEPTH, nodesLeft: MAX_NODES };
  return routeToNode(state, model.routes);
}

/**
 * The special files Next.js renders into the `{children}` of the layout in the same folder. Not in
 * here: `global-error` replaces the root layout, a `route` handler never passes through a layout, and
 * metadata and root files are not rendered at all.
 */
const WRAPPED_BY_LAYOUT: ReadonlySet<RouteFileKind> = new Set<RouteFileKind>([
  'template',
  'error',
  'loading',
  'not-found',
  'forbidden',
  'unauthorized',
  'page',
  'default',
]);

/** true if anything in this folder or below is rendered into a layout above it. */
function rendersUI(route: RouteNode): boolean {
  return (
    route.files.some((file) => file.kind === 'layout' || WRAPPED_BY_LAYOUT.has(file.kind)) ||
    route.children.some(rendersUI)
  );
}

function routeToNode(state: Unfold, route: RouteNode): InstanceNode {
  const layout = route.files.find((file) => file.kind === 'layout');
  const layoutNode = layout && fileNode(state, layout);
  /** What stands in the folder itself, and what goes into its layout (the same list without one). */
  const own: InstanceNode[] = [];
  const wrapped = layoutNode ? layoutNode.children : own;

  for (const file of route.files) {
    if (layoutNode && file === layout) {
      own.push(layoutNode);
    } else {
      (WRAPPED_BY_LAYOUT.has(file.kind) ? wrapped : own).push(fileNode(state, file));
    }
  }
  for (const child of route.children) {
    (rendersUI(child) ? wrapped : own).push(routeToNode(state, child));
  }

  return {
    key: route.id,
    kind: 'route',
    name: route.segment || route.id,
    value: 0,
    children: own,
  };
}

function fileNode(state: Unfold, routeFile: RouteFile): InstanceNode {
  const path = routeFile.file;
  const info = state.model.files[path]; // missing for images and unreadable files
  const component = info?.components
    .map((id) => state.model.components[id])
    .find((candidate) => candidate?.exportKind === 'default');

  // No `info` means an image or an unreadable file: it has no side.
  const clientBoundary = info?.directive === 'use client';
  const isClient = clientBoundary || routeFile.kind === 'instrumentation-client';

  return {
    key: path,
    kind: 'component',
    name: path.split('/').pop() ?? path,
    value: component?.metrics.loc ?? info?.loc ?? 0,
    file: path,
    line: 1,
    ...(routeFile.conditional && { conditional: true }),
    ...(info && { runsOn: isClient ? 'client' : 'server' }),
    ...(clientBoundary && { clientBoundary }),
    ...(component
      ? { defId: component.id, ...rendered(state, component, path, new Set(), isClient) }
      : { children: [] }),
  };
}

/**
 * The instances `component` renders. `ancestors` are the components above it, `inClient` says
 * whether this instance of it is client code.
 */
function rendered(
  state: Unfold,
  component: ComponentInfo,
  parentKey: string,
  ancestors: ReadonlySet<ComponentId>,
  inClient: boolean,
): Pick<InstanceNode, 'children' | 'truncated'> {
  const chain = new Set(ancestors).add(component.id);
  const children: InstanceNode[] = [];
  /** The instance made for each edge (by edge index), so a passed-in usage can be put inside it. */
  const nodeOfEdge = new Map<number, InstanceNode>();
  let truncated = false;

  component.renders.forEach((edge, index) => {
    const target = state.model.components[edge.target];
    if (!target) {
      return;
    }
    if (chain.has(target.id) || chain.size > state.maxDepth || state.nodesLeft <= 0) {
      truncated = true;
      return;
    }
    state.nodesLeft--;
    // The index keeps two usages of the same component apart.
    const key = `${parentKey}>${index}:${target.id}`;
    const isLibrary = target.kind !== 'component';
    const directive = state.model.files[target.file]?.directive === 'use client';
    const isClient = inClient || directive;
    // The subtree is unfolded with the chain of the RENDERING component: the wrapper that holds a
    // passed-in usage is not its ancestor in the render graph.
    const node: InstanceNode = {
      key,
      kind: target.kind,
      name: target.name,
      value: isLibrary ? LIBRARY_SIZE : target.metrics.loc,
      defId: target.id,
      usedAt: { by: component.id, edge: index },
      file: isLibrary ? component.file : target.file,
      line: isLibrary ? edge.line : target.startLine,
      ...(isLibrary && { from: target.file }),
      // Packages are not read, so a leaf rendered by server code may still be client code inside.
      ...(isClient ? { runsOn: 'client' } : !isLibrary && { runsOn: 'server' }),
      ...(directive && !inClient && { clientBoundary: true }),
      ...rendered(state, target, key, chain, isClient),
    };
    nodeOfEdge.set(index, node);

    const wrapper = enclosingNode(component, nodeOfEdge, edge.enclosedBy);
    if (wrapper) {
      node.passedIn = true;
      // After what the wrapper renders itself.
      wrapper.children.push(node);
    } else {
      children.push(node);
    }
  });

  return truncated ? { children, truncated } : { children };
}

/**
 * The instance an edge goes inside. If the enclosing edge was left out (a cycle or a cap), the next
 * one up is tried; undefined means the usage stands at the top of the component's output.
 */
function enclosingNode(
  component: ComponentInfo,
  nodeOfEdge: ReadonlyMap<number, InstanceNode>,
  enclosedBy: number | undefined,
): InstanceNode | undefined {
  for (let edge = enclosedBy; edge !== undefined; edge = component.renders[edge]?.enclosedBy) {
    const node = nodeOfEdge.get(edge);
    if (node) {
      return node;
    }
  }
  return undefined;
}
