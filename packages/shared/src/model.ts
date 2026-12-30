// ProjectModel: the data contract between the analyzer (core), the extension host and the webview.
//
// Rules (see CLAUDE.md, "Architecture rules" and "Data contract"):
// - Plain JSON only: no classes, Maps, Dates or functions.
// - All paths are project-relative POSIX paths ("src/app/blog/[slug]/page.tsx"). Lines are 1-based.
// - IDs are stable: a file's ID is its path; a component's ID is "path#Name" ("#default" for
//   anonymous default exports).
// - Bump MODEL_VERSION on every breaking change.
//
// DRAFT v1, written for M1. Only `routes` and `diagnostics` are filled in M1;
// `files` and `components` are sketched for M2 and may still change.

export const MODEL_VERSION = 1;

export type FileId = string;
export type ComponentId = string;

export interface ProjectModel {
  version: typeof MODEL_VERSION;
  /** Display name of the project (package.json "name" or folder name). */
  name: string;
  routes: RouteNode;
  files: Record<FileId, FileInfo>;
  components: Record<ComponentId, ComponentInfo>;
  diagnostics: Diagnostic[];
}

// ---------------------------------------------------------------------------
// Routes (M1)
// ---------------------------------------------------------------------------

/**
 * What a folder name inside the app directory means.
 * - static:           `blog`            → adds "blog" to the URL
 * - group:            `(marketing)`     → adds nothing
 * - dynamic:          `[slug]`          → one URL segment, passed as params.slug
 * - catchAll:         `[...slug]`       → one or more segments
 * - optionalCatchAll: `[[...slug]]`     → zero or more segments
 * - parallel:         `@modal`          → named slot of the parent layout, adds nothing
 * - private:          `_components`     → not a route at all (folder and everything below)
 * - invalid:          something Next.js would reject (e.g. `[[slug]]`, `[]`)
 */
export type SegmentKind =
  | 'static'
  | 'group'
  | 'dynamic'
  | 'catchAll'
  | 'optionalCatchAll'
  | 'parallel'
  | 'private'
  | 'invalid';

/** Prefix of an intercepting route folder: `(.)photo`, `(..)photo`, `(..)(..)photo`, `(...)photo`. */
export type InterceptMarker = '(.)' | '(..)' | '(..)(..)' | '(...)';

export interface SegmentInfo {
  /** Kind of the folder name after an intercept marker (if any) has been stripped. */
  kind: SegmentKind;
  intercept?: InterceptMarker;
  /** Param name for dynamic kinds: "slug" for `[slug]`, `[...slug]`, `[[...slug]]`. */
  param?: string;
  /** What this folder adds to the URL path, or null if nothing (group, parallel, private, invalid). */
  urlPart: string | null;
}

/** Special files that define route behaviour. */
export type SpecialFileKind =
  | 'page'
  | 'layout'
  | 'template'
  | 'loading'
  | 'error'
  | 'global-error'
  | 'not-found'
  | 'default'
  | 'route'
  | 'forbidden'
  | 'unauthorized';

/** Metadata file conventions (low priority: shown, not analysed). */
export type MetadataFileKind =
  | 'favicon'
  | 'icon'
  | 'apple-icon'
  | 'opengraph-image'
  | 'twitter-image'
  | 'sitemap'
  | 'robots'
  | 'manifest';

/** Files that live next to the app directory, not inside it. `middleware` is the pre-Next-16 name of `proxy`. */
export type RootFileKind = 'proxy' | 'instrumentation' | 'instrumentation-client';

export type RouteFileKind = SpecialFileKind | MetadataFileKind | RootFileKind;

export interface RouteFile {
  kind: RouteFileKind;
  file: FileId;
  /**
   * Set when the file is only a route under a condition in next.config (a `pageExtensions` entry
   * pushed inside an `if`), so it may be missing from some builds, e.g. the public deployment.
   */
  conditional?: boolean;
}

export interface RouteNode {
  /** Project-relative path of the folder ("src/app", "src/app/blog/[slug]"). */
  id: string;
  /** Folder name; "" for the app directory itself. */
  segment: string;
  info: SegmentInfo;
  /** Full URL pattern up to this folder ("/", "/blog/[slug]"), without basePath. */
  urlPath: string;
  /** Special, metadata and (on the root node only) root files of this folder. */
  files: RouteFile[];
  children: RouteNode[];
}

// ---------------------------------------------------------------------------
// Files and components (M2 sketch)
// ---------------------------------------------------------------------------

export type Boundary = 'server' | 'client' | 'shared';
export type BoundaryReason = 'directive' | 'inherited' | 'none';

export interface FileInfo {
  id: FileId;
  boundary: Boundary;
  boundaryReason: BoundaryReason;
  directive?: 'use client' | 'use server';
  /** Non-blank lines in the file. */
  loc: number;
  components: ComponentId[];
}

export interface ComponentMetrics {
  loc: number;
  functions: number;
  hooks: number;
  props: number;
}

export interface RenderEdge {
  target: ComponentId;
  /** Line of the JSX tag in the rendering component's file. */
  line: number;
  /**
   * Set when the tag stands inside the JSX element of another project component, as its children
   * or in one of its props: `Navbar` in `<Providers><Navbar /></Providers>`. The value is the index,
   * in the SAME `renders` array, of the edge to that enclosing component (always a smaller index).
   *
   * The target is then passed in: the rendering component creates it and the wrapper only places it,
   * the wrapper does not render it itself. The wrapper may be a project component or one from a
   * package. DOM elements, fragments and tags without an edge of their own (React's own, unresolved
   * imports) are skipped when looking for the enclosing edge.
   * Absent for a tag that stands directly in the component's own output.
   */
  enclosedBy?: number;
}

export interface ComponentInfo {
  id: ComponentId;
  name: string;
  /** For framework and external leaves this is the module specifier, not a project path. */
  file: FileId;
  /** 'framework' is from next/*, 'external' from any other npm package. Both are leaves. */
  kind: 'component' | 'framework' | 'external';
  exportKind: 'default' | 'named' | 'none';
  startLine: number;
  endLine: number;
  metrics: ComponentMetrics;
  renders: RenderEdge[];
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  severity: DiagnosticSeverity;
  /** Stable machine-readable code, e.g. "route/invalid-segment", "discovery/no-app-dir". */
  code: string;
  message: string;
  file?: FileId;
  line?: number;
}
