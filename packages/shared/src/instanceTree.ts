// The unfolded tree the treemap is drawn from. It is derived from a ProjectModel on demand and
// never stored (CLAUDE.md, "Data contract").
import type { ComponentId, FileId, ProjectModel, RouteFile, RouteNode } from './model.js';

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
  /** Project-relative path to open on click. */
  file?: FileId;
  line?: number;
  /** Where this instance runs. Filled from step 2 on. */
  runsOn?: 'server' | 'client';
  /** See RouteFile.conditional. */
  conditional?: boolean;
  /** true if children were cut off by a cycle or a cap. Filled from step 3 on. */
  truncated?: boolean;
}

export interface BuildOptions {
  sizeBy?: 'loc' | 'functions' | 'hooks' | 'props';
  maxDepth?: number;
}

/**
 * Turns the model into the tree that gets drawn. Pure: does not change `model`.
 *
 * Step 1 (routes only; see instanceTree.test.ts for the exact cases):
 * - Every RouteNode becomes a node of kind 'route' with value 0. Its name is the folder name;
 *   the app directory has segment "", so use its id ("app" or "src/app") there.
 * - Its children are: first one leaf per RouteFile (in model order), then one node per child
 *   route (in model order).
 * - A file leaf has kind 'component', the file name ("page.tsx") as name, `file`, line 1 and the
 *   file's `loc` as value (0 if the file is not in model.files). Copy `conditional` if set.
 * - Keys must be unique in the whole tree. Paths already are.
 *
 * Steps 3 and 4 replace the file leaves with components and what they render.
 */

function fileLeaf(model: ProjectModel, routeFile: RouteFile): InstanceNode {
  // key: the path        name: the part after the last "/"
  // file: the path       line: 1
  // value: the file's loc, or 0     children: []
  // conditional: only if set
  return {
    key: routeFile.id,
    kind: 'component',
    name: routeFile.id.split('/').pop() || '',
    value: routeFile.loc || 0,
    children: [],
    file: routeFile.id,
    line: 1,
    conditional: routeFile.conditional,
  };
}

function routeToNode(model: ProjectModel, route: RouteNode): InstanceNode {
  // 1. leaves    = route.files    → fileLeaf each
  // 2. subRoutes = route.children → routeToNode each
  // 3. return a 'route' node with children [...leaves, ...subRoutes]
  const leaves = route.files.map((file) => fileLeaf(model, file));
  const subRoutes = route.children.map((child) => routeToNode(model, child));
  return {
    key: route.id,
    kind: 'route',
    name: route.id.split('/').pop() || '',
    value: 0,
    children: [...leaves, ...subRoutes],
  };
}

export function buildInstanceTree(model: ProjectModel, options: BuildOptions = {}): InstanceNode {
  // TODO(you): implement. `options` is not needed until step 3.
  void model;
  void options;
  throw new Error('buildInstanceTree is not implemented yet');
}
