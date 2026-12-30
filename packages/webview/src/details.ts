// What the details panel says about the clicked box. Plain functions, no React.
import type { FileId, InstanceNode, ProjectModel, RouteFile, RouteNode } from '@nextmap/shared';
import { isLibrary, type TreeIndex } from './view';

/** A line in a file that can be opened. */
export interface FileLink {
  label: string;
  file: FileId;
  line: number;
  /** In a list of places: the tag this very box comes from. */
  current?: boolean;
}

export interface Details {
  title: string;
  /** What kind of thing it is, e.g. "Application component". */
  kind: string;
  /** Where it is defined. Absent for folders and for what comes from a package. */
  location?: FileLink;
  /** A folder's path, which cannot be opened. */
  path?: string;
  facts: [label: string, text: string][];
  list?: { heading: string; links: FileLink[] };
}

/** The first folder or route file that `found` returns something for, searching the whole tree. */
function findRoute<T>(route: RouteNode, found: (route: RouteNode) => T | undefined): T | undefined {
  const here = found(route);
  if (here !== undefined) {
    return here;
  }
  for (const child of route.children) {
    const below = findRoute(child, found);
    if (below !== undefined) {
      return below;
    }
  }
  return undefined;
}

const fileName = (file: FileId) => file.split('/').pop() ?? file;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const count = (amount: number, what: string) => `${amount} ${what}${amount === 1 ? '' : 's'}`;

function describeFolder(model: ProjectModel, node: InstanceNode): Details {
  const route = findRoute(model.routes, (r) => (r.id === node.key ? r : undefined));
  const links = (route?.files ?? []).map(({ file }: RouteFile) => ({ label: fileName(file), file, line: 1 }));
  return {
    title: node.name,
    kind: 'Folder',
    path: node.key,
    facts: route ? [['URL', route.urlPath]] : [],
    ...(links.length > 0 && { list: { heading: 'Special files', links } }),
  };
}

/** "Page file for /blog", for the boxes that stand for a route file. */
function routeRole(model: ProjectModel, file: FileId): string | undefined {
  return findRoute(model.routes, (route) => {
    const found = route.files.find((f) => f.file === file);
    return found && `${capitalize(found.kind)} file for ${route.urlPath}`;
  });
}

function runsOn(index: TreeIndex, node: InstanceNode): string | undefined {
  if (!node.runsOn) {
    return isLibrary(node) ? 'Not known: packages are not read.' : undefined;
  }
  if (node.clientBoundary) {
    return 'Client code: sent to the browser. "use client" starts here.';
  }
  const here = node.runsOn === 'client' ? 'Client code: sent to the browser.' : 'The server.';
  const elsewhere =
    node.defId &&
    [...index.nodes.values()].some(
      ({ node: other }) => other.defId === node.defId && other.runsOn && other.runsOn !== node.runsOn,
    );
  if (!elsewhere) {
    return here;
  }
  return `${here} Elsewhere on the map it is ${node.runsOn === 'client' ? 'server' : 'also client'} code.`;
}

/** Every tag in the project that stands for this component, whether or not it is on the map. */
function places(model: ProjectModel, node: InstanceNode): FileLink[] {
  const found: FileLink[] = [];
  for (const component of Object.values(model.components)) {
    component.renders.forEach((edge, i) => {
      if (edge.target === node.defId) {
        const current = node.usedAt?.by === component.id && node.usedAt.edge === i;
        found.push({ label: component.name, file: component.file, line: edge.line, current });
      }
    });
  }
  return found.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

/** Undefined if there is no box with this key, for example because libraries have been hidden. */
export function describeBox(model: ProjectModel, index: TreeIndex, key: string | undefined): Details | undefined {
  const entry = index.nodes.get(key ?? '');
  if (!entry) {
    return undefined;
  }
  const { node } = entry;
  if (node.kind === 'route') {
    return describeFolder(model, node);
  }

  const library = isLibrary(node);
  const component = node.defId ? model.components[node.defId] : undefined;
  // Only a box that stands for a route file has no tag it comes from.
  const role = !node.usedAt && node.file ? routeRole(model, node.file) : undefined;
  const origin = node.kind === 'framework' ? 'Next.js component' : 'Package component';

  const facts: Details['facts'] = [];
  const side = runsOn(index, node);
  if (side) {
    facts.push(['Runs on', side]);
  }
  if (component && !library) {
    const { loc, hooks, functions, props } = component.metrics;
    const inside = `${count(functions, 'function')} inside`;
    facts.push(['Size', [count(loc, 'line'), count(hooks, 'hook'), inside, count(props, 'prop')].join(' · ')]);
  } else {
    const info = node.file && !library ? model.files[node.file] : undefined;
    if (info) {
      facts.push(['Size', count(info.loc, 'line')]);
    }
  }
  if (node.passedIn) {
    const writer = node.usedAt && model.components[node.usedAt.by]?.name;
    const wrapper = index.nodes.get(entry.parent ?? '')?.node.name;
    facts.push(['Passed in', `Written by ${writer}. ${wrapper} only places it.`]);
  }
  const uses = node.defId ? (index.uses.get(node.defId) ?? 0) : 0;
  if (uses > 1) {
    facts.push(['On the map', `${uses} times`]);
  }

  const links = node.defId ? places(model, node) : [];
  return {
    title: node.name,
    kind: library ? `${origin} from ${node.from}` : (role ?? 'Application component'),
    ...(!library && node.file && { location: { label: `${node.file}:${node.line}`, file: node.file, line: node.line ?? 1 } }),
    facts,
    ...(links.length > 0 && { list: { heading: `Written in ${count(links.length, 'place')}`, links } }),
  };
}
