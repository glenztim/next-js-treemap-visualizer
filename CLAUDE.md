# Next.js Map (working title)

A VS Code extension that visualizes a Next.js (App Router) project as a 2D nested treemap, so the owner can see what is contained in what, which parts run on the server vs. the client, and how big each part is.

The owner builds Next.js/React projects with Claude Code and wants to understand what is under the hood. This tool exists for that. It is also a learning project: see "Working agreements".

## MVP definition

Open the command "Show Next.js map" in a workspace containing a Next.js App Router project and get a treemap where:

- the top level is the route tree (folders, layouts, pages), and under each page the components it renders are nested;
- rectangle area reflects lines of code;
- hovering a rectangle shows its name and file, and highlights every other place the same component is used;
- clicking a rectangle opens the file at the right line in the editor;
- server vs. client components are visually distinguishable.

Everything else (function/hook metrics beyond the basics, stylesheets, zoom polish, live updates, Pages Router) comes after the MVP.

## Current focus

(Update this section as work proceeds.)

- M0 done (workspace restructure, vitest, fixture, F5).
- M1 (route tree from the filesystem only) is implemented in `packages/core`: FS, discovery, routes, CLI.
- M2 in progress, step by step: (1) route-tree treemap end to end, (2) server/client boundary, (3) components inside pages, (4) `next/dynamic` and library leaves, (5) hover, details panel, minimal zoom, (6) pass on kinokarte.
  - Step 1 done.
  - Step 3 (components) is being done before step 2, in these sub-steps: (a) direct imports, so `layout.tsx` shows `Navbar` — done; (b) layouts contain the route levels below them; (c) barrel files, `<Foo.Bar>`, `memo`/`forwardRef`, classes, several components per file, dynamic tags; (d) `next/*` and package leaves, `next/dynamic`. Then step 2.
  - (b) is done, in `buildInstanceTree`: a folder's `layout` contains its `page`, `template`, `error`, `loading`, `not-found`, `default` and every subfolder with UI. `global-error`, `route.ts`, metadata and root files, and folders holding only those (`api/`), stay outside. Known limit: such a folder can become a thin strip next to the root layout, and deeply nested files in it may be dropped (under 4px).
  - Only files reachable from a route file through rendered components are parsed.
  - Sizing: a route file is sized by its default component's own lines (`metrics.loc`); the whole file only if it has no component. A parent's own code is drawn as a labelled "own code" block (the `self` leaf, `pointer-events: none`). Padding is small (16px label strip, 1px inner, 2px outer) because it is fixed pixels per nesting level and so distorts area per line at depth. Cells under 4px are still dropped.
  - Nesting: `RenderEdge.enclosedBy` (optional, owner-approved addition, `MODEL_VERSION` unchanged) is the index of the enclosing project component's edge, so `<Providers><Navbar /></Providers>` shows Navbar inside Providers, with `InstanceNode.passedIn`. Only project components count as wrappers (npm packages and unresolved tags are skipped).
  - Step 5 partly done (owner asked for it first, the map had got hard to navigate): zoom and pan, hover highlight, click outline, marks. Rules are pure functions in `webview/src/view.ts`; `MapView.tsx` wires up the events. Owner decision: zoom like a map (wheel towards the pointer, drag to move, −/+ buttons), no double-click zoom, a single click opens the file at once. `createLayout` in `layout.ts` uses `treemapResquarify`, so zooming only makes room (same neighbours, same label size, tiny cells appear). While zoomed the layout keeps the window size it was made for; resizing moves nothing, except to keep the outlined box in view. Labels slide to stay visible. Marks belong to a component or file and are saved with `vscode.setState`, so closing the panel forgets them. The details panel is done (see below), so step 5 is complete.
  - (c) done except classes and dynamic tags. `link/exportIndex.ts` follows a tag name through imports, barrels, `memo`/`forwardRef` aliases, attached parts (`Card.Header`, `Object.assign`), modules (`import * as`), same-file components and `export default dynamic(…)` wrappers. A barrel is read as a whole, but only the files on the followed chain are in the model. A route file that only passes on a default export gets a `#default` component rendering it. Boundaries follow the used export, not the whole barrel. Known gap: a component passed as a value (`rowComponent={Row}` in kinokarte) is not an edge.
  - (d) done. A tag that leads into a package is a leaf component `specifier#export` (`framework` for `next/*`, else `external`; no contract change), also through barrels; `react`'s own tags are left out. `buildInstanceTree` gives it the fixed `LIBRARY_SIZE`, `from`, and `file`/`line` of the tag (a click opens the usage). Packages are not read, so a leaf is only marked client when client code renders it. Webview: hatched, legend entry. Package components enclose what is written inside them, like project components (owner: accuracy first; `enclosedBy` may now point at a package edge). The user chooses how to see that with the "Libraries" setting: nested (default), side by side, or hidden (contents move up, never off the map); `arrangeLibraries` in `view.ts`. Next up: step 6.
  - Step 2 (server/client) done. Per file: `link/boundary.ts` fills `FileInfo.boundary` over the imports of the parsed files (`"use server"` files always stay on the server). Per box: `buildInstanceTree` sets `InstanceNode.runsOn` along the chain of rendering components (not wrappers), starting over at every route file, plus `clientBoundary` where `"use client"` takes effect. Webview: server blue, client green and dashed, thicker dashed where it starts, with a legend. kinokarte has no passed-in server component inside a client wrapper, so that case is covered by tests only.
  - Details panel done: `webview/src/details.ts` (what it says, pure) and `DetailsPanel.tsx`. A column beside the map (below it under 760px), open by default, opened and closed with an arrow on a thin bar beside it, state saved. Later idea (owner): a small wiki explaining the terms the panel uses ("Application component" etc.). It shows the clicked box: kind, definition, server/client (also when other instances are on the other side), metrics, "passed in" by whom, and every tag in the project that writes the component (click opens that line). `InstanceNode.usedAt` says which tag a box comes from.
  - `next/dynamic` done: a top-level `const X = dynamic(() => import(…))`, also with `.then` picking a named export, is recorded as an import (`ImportFact`, internal to core), so the model is unchanged. Not covered yet: `React.lazy`, and `export default dynamic(…)` wrapper files (they give a `link/unresolved-component` diagnostic until re-exports are followed in (c)).
- Owner decisions for M2: parser is the `typescript` compiler API (no `ts-morph`); npm package components appear as small `external` leaves. Moved into M2: `next/dynamic`, several components per file, minimal zoom. `"use server"` files stop client propagation; the "client ancestor" rule resets where a layout's `{children}` begins.
- Owner decision: also follow a `pageExtensions` variable and its `.push()` calls (no evaluation). Files that count only through a conditional push get `RouteFile.conditional: true` (kinokarte's admin pages). The webview should display these differently.
- `packages/shared/src/model.ts` is a DRAFT v1 written by Claude from the Data contract section; the owner is reviewing it.
- Real test subject: `C:/Users/timgl/projects/kinokarte` (src/app, route groups, route handlers). Run with `NEXTMAP_REAL_PROJECT=<path> npm test`.

## Stack

- TypeScript (strict) everywhere. npm workspace with four packages (see Layout). `shared` and `core` are ESM (`module: nodenext`), built with `tsc -b` (project references); the extension is CommonJS and bundles them with esbuild.
- Extension: VS Code Extension API, bundled with esbuild (CommonJS, `vscode` external), packaged with `vsce`.
- Webview: React + Vite. `d3-hierarchy` for layout math only; React renders the cells.
- Parser: a TypeScript-AST library (`ts-morph` preferred) behind a `Parser` interface.
  - TypeScript 7 shipped without a programmatic compiler API (a new API is expected in 7.1). Bundle and pin `typescript@6` for analysis. Do not upgrade the analyzer to TS 7. Check which TS versions the chosen `ts-morph` release supports before installing.
  - The TS version of the analysed project is irrelevant; we always parse with our own pinned copy.
- Tests: `vitest` for `core` and `shared`. `@vscode/test-electron` later.

## Layout

```
packages/
  shared/      ProjectModel types, message types, pure helpers (buildInstanceTree). No platform-specific code.
  core/        The analyzer. Pure Node. Never imports `vscode`.
  extension/   VS Code extension host. The only package that imports `vscode`.
  webview/     React UI. Must run in a plain browser tab.
fixtures/      Tiny Next.js apps used as analyzer test inputs (files only, never installed). basic-app is the first.
```

Root files: `tsconfig.base.json` (shared/core settings), `vitest.config.mts`, `eslint.config.mjs` (shared, core, extension; webview has its own). Do not restructure silently.

## Architecture rules

1. `core` never imports `vscode`. If logic would work without `vscode`, it does not belong in `extension`.
2. The webview is a pure function of `ProjectModel` plus UI state. It runs in a normal browser against a `model.json` fixture, using a small wrapper around `acquireVsCodeApi()` that falls back to a shim (`openFile` just logs).
3. The model is plain JSON: no classes, Maps, Dates or functions. All paths are project-relative POSIX paths. Lines are 1-based. Only the extension host converts to absolute paths/Uris.
4. IDs are stable: files are their relative path, components are `path#Name` (`#default` for anonymous default exports).
5. `core` does I/O only through a `FileSystem` interface and parsing only through a `Parser` interface, so tests use an in-memory filesystem and the parser can be swapped.
6. Extraction is a pure function of one file (`FileFacts`). Linking is a separate stage and the only one that knows about more than one file.
7. Errors never abort an analysis. A file that fails to parse yields empty facts plus a `Diagnostic`. Unresolved imports and dynamic JSX tags also become diagnostics so the UI can show how approximate the map is.
8. No global state in `core`. Everything hangs off an `AnalyzeContext`; `analyzeProject` accepts an `AbortSignal`.
9. Messages between extension and webview are typed discriminated unions in `shared`. The webview sends `ready` first; the host then sends the latest model. Messages posted before the webview loads are lost.
10. Treat paths arriving from the webview as untrusted: reject anything resolving outside the project root.

## Data contract

`packages/shared/src/model.ts` is the source of truth for `ProjectModel`. Do not change its shape without asking the owner, and bump `MODEL_VERSION` on breaking changes. If the file is not in the repo yet, the owner will add it.

- Four top-level parts: `routes` (a real tree), `files` and `components` (flat records keyed by ID; components form a DAG through `renders` edges), and `diagnostics`.
- Server/client boundary lives on files, not components: `server | client | shared`, plus `boundaryReason` (`directive | inherited | none`). The per-instance answer ("is any ancestor a client boundary?") is computed in the derived view.
- A route's special file has no separate "page component" field: its component is the one with `exportKind: 'default'`.
- The unfolded tree is not stored. `buildInstanceTree(model, { sizeBy, maxDepth })` in `shared` unfolds the render DAG into `InstanceNode`s, one per usage. All instances of a component share one `defId`, which drives hover-highlighting. A layout's instance contains the next route level, because that fills its `children`. Guard against cycles and cap depth and total node count; mark cut-offs with `truncated`.

## Analyzer (`packages/core`)

Pipeline: `discover → routes → extract → link → emit`.

| Stage | Input | Output | Disk | Parser |
|---|---|---|---|---|
| discover | root path | config (aliases, source roots, file list) | yes, via FileSystem | no |
| routes | config + file list | `RouteNode` tree | no | no |
| extract | one file's text | `FileFacts` | no | yes |
| link | all facts, routes, config | resolved graph | no | no |
| emit | graph | `ProjectModel` | no | no |

Suggested layout: `fs/`, `discovery/`, `routes/`, `extract/` (with `detect/` for components, imports, jsxTags, directives, metrics), `link/` (moduleResolver, exportIndex, renderGraph, boundary, derive), `cache/`, `diagnostics.ts`, `index.ts` (`analyzeProject`), `cli.ts` (`analyze <path> > model.json`).

Order of reading: `package.json` (is it Next, versions) → `tsconfig`/`jsconfig` (`paths`, `baseUrl`; use the TS config reader, it allows comments and `extends`) → `next.config.*` (static look for literal `pageExtensions`/`basePath` only; never evaluate it) → the app directory (filesystem walk, no AST) → route files → everything else under the source roots.

Extraction per file: `"use client"`/`"use server"` directive; components (default export, other functions returning JSX, `memo`/`forwardRef` wrappers); imports (skip `import type` for graph purposes); JSX tags used (capitalized identifiers and member forms like `<Foo.Bar>`, with line numbers; lowercase tags are DOM); metrics (non-blank lines in the component's range, nested function count, hook calls matching `use[A-Z]`, destructured prop count); whether a layout places `{children}`.

Linking: resolve imports with TypeScript module resolution over our `FileSystem` using the `tsconfig` options; build an `ExportIndex` per module that follows `export * from` and `export { X } from` chains with memoization and a cycle guard (barrel files). Propagate the client boundary over the import graph: start from every `"use client"` file; everything reachable by imports is client; reachable from both sides is `shared`. Imports from `next/*` (e.g. `Link`, `Image`) are tagged as framework leaves.

Incremental: cache `FileFacts` by content hash. On a change re-extract that file and re-run `link` for the whole project. Do not build incremental linking.

Defer: `next/dynamic` and `React.lazy` (should count as render edges via the import argument), higher-order components, several components per file, Pages Router.

## Next.js conventions the analyzer encodes (App Router)

- Folders define routes; special files define behavior: `page`, `layout`, `template`, `loading`, `error`, `global-error`, `not-found`, `default`, `route` (HTTP handler, no JSX). Metadata files (`opengraph-image`, `sitemap`, `robots`, `icon`, ...) are low priority. Root-level `proxy.ts` and `instrumentation.ts` get a node, no analysis.
- Folder name patterns: `(group)` adds no URL segment; `[slug]`, `[...slug]`, `[[...slug]]` are dynamic/catch-all/optional catch-all; `@slot` is a parallel route (no URL segment); `(.)x`, `(..)x` are intercepting routes; `_private` folders are excluded from routing.
- A layout wraps the page and nested layouts below it; `loading` and `error` act as boundaries around segments.
- The app directory may be `app/` or `src/app/`. `pageExtensions` in `next.config` can change which files count.

## Webview (`packages/webview`)

- Pipeline: `model → buildInstanceTree(sizeBy) → d3.hierarchy → d3.treemap → flat list of cells → React`. Memoize layout on `[model, sizeBy, width, height]` (the size is frozen while zoomed) and cells on the zoom level; render the cells as a flat list keyed by instance `key`; wrap cells in `React.memo`.
- Parents need visible area for their own code. Before layout, add a synthetic `self` leaf for every non-leaf node whose own value is greater than zero (add `'self'` to `InstanceNode['kind']`), and make only leaves carry weight: `.sum(d => d.children.length === 0 ? Math.max(d.value, 1) : 0)`. The self leaf is drawn as the parent's body and is not hoverable.
- Layout settings: `treemapSquarify.ratio(1)` (fewer thin cells than d3's golden-ratio default), `paddingTop` about 20px for nodes with children (label strip), `paddingInner(2)`, `paddingOuter(3)`, `round(true)`.
- Render cells as absolutely positioned HTML `div`s, not SVG (CSS handles text truncation, borders, theming). Label leaves only if roughly 48x16px or larger; do not render cells under about 4px.
- Colours come from VS Code theme variables (`--vscode-editor-background`, `--vscode-foreground`, `--vscode-charts-*`), with depth tint via `color-mix`. Do not rely on colour alone: client-boundary cells also get a dashed border or badge.
- Interaction: hover outlines every instance with the same `defId` and, if there is more than one, dims the rest; a details panel shows name, `file:line`, metrics, boundary, and the list of places the component is used; click sends `openFile`; the wheel zooms towards the pointer and dragging moves the map, with −/+ and "Show all" buttons; Esc shows all. Right-click offers mark, open and "Zoom to this". Toolbar: size by (LOC, functions, hooks, props), colour by (boundary, kind, fan-in), search, hide framework leaves.
- Persist toolbar and zoom state with `vscode.getState()`/`setState()`, not `retainContextWhenHidden`. `setState` returns the state, so never return its result from an effect.
- Default to one route at a time (zoomed), not the whole project.

## Extension host (`packages/extension`)

Keep it thin. Responsibilities:

1. Activation and discovery: command `nextMap.show`; find Next.js projects (`next.config.*`, `package.json` depending on `next`), excluding `node_modules`; QuickPick if several (multi-root, monorepos). Detection only.
2. Own one `WebviewPanel` per project: reveal if it exists, hold the reference, HTML shell with CSP and nonce, `localResourceRoots` limited to the built webview folder, scripts via `asWebviewUri`, panel serializer for restore.
3. Run `analyzeProject` inside `window.withProgress`, cancelling the previous run via `AbortSignal`. In-process at first; move to a worker or child process once projects are big. Keep the latest model and the `FileFacts` cache in memory per project; send `status` messages.
4. Keep it fresh (after MVP): `FileSystemWatcher` on source roots ignoring `node_modules` and `.next`, debounce about 500 ms, coalesce bursts; changes to `tsconfig`/`next.config` trigger full re-discovery.
5. Message bridge with typed messages: webview to host `ready`, `openFile {file, line}`, `refresh`; host to webview `model`, `status`, `diagnostics`. Resend the latest model on `ready` and when the panel becomes visible again.
6. Open files: resolve `projectRoot + file` to a Uri, validate it stays inside the root, `showTextDocument` with a selection on the line, in `ViewColumn.Beside` so the map stays visible.
7. Extras: Output channel for diagnostics, refresh command, `workspaceState` to remember the last project.

It must not parse code, know Next.js conventions, compute layout, or hold UI state. Suggested files: `extension.ts`, `projectDetector.ts`, `mapPanel.ts`, `analysisService.ts`, `watcher.ts`, `openInEditor.ts`.

Later: listen to `onDidChangeActiveTextEditor` and the cursor, and send `reveal {file, line}` so the map highlights the component being edited.

## Milestones

- M0, setup: workspace, build scripts, a small Next.js fixture app plus one real project as a test subject, `vitest`, F5 launch of the extension. Verify what already exists before changing anything.
- M1, route tree (`core` only): `fs/`, `discovery/`, `routes/` with tests (table-driven classifiers for segments and files), CLI that prints the route tree as JSON. Optional: render it as a folder-level treemap in the webview from a fixture.
- M2, MVP: `extract/` and `link/` one detector at a time (start with imports and directives), `emit`, `buildInstanceTree`, the webview (layout, hover highlight, click, details panel), extension wiring (command, panel, bridge, `openFile`). Build and install the packaged `.vsix` early in M2 to catch bundling problems.
- M3, metrics and overlays: size by functions/hooks/props, colour by boundary/kind/fan-in, search, zoom.
- M4, later: non-component modules (hooks, utils, actions, route handlers), stylesheets, incremental updates and watcher, Pages Router, reveal-from-editor.

## Open decisions (current defaults, revisit with the owner)

- Size accounting for shared components: each instance counts its own full size (area reflects usage). Label it clearly in the UI.
- Scope: App Router only at first.
- Granularity: the leaf is a component, not a file; a file can hold several components.

## Working agreements

- Always communicate in English.
- Claude implements, the owner reviews. Consult the owner before important architectural decisions.
- Work in small steps: one stage or feature at a time, with tests, and run them before calling something done.
- Add a fixture and a test for every analyzer bug found on real code.
- Ask before changing the data contract, restructuring packages, or adding a non-trivial dependency.
- Keep this file current: update "Current focus", "Commands" and "Open decisions" as they change.

## Commands

npm workspaces, one lockfile at the root. Run from the repo root.

- install: `npm install`
- build all: `npm run build` (`tsc -b` for shared+core → vite build of the webview into `packages/extension/dist/webview` → extension type-check, lint, esbuild)
- build shared+core only: `npm run build:libs` (watch: `npm run watch:libs`)
- test: `npm test` (vitest, shared+core+webview); watch: `npm run test:watch`
- real-project smoke test: `NEXTMAP_REAL_PROJECT=C:/path/to/app npm test`
- extension tests (mocha in VS Code): `npm run test:extension`
- lint: `npm run lint`
- webview dev server (browser): `npm run dev:model` once (writes the git-ignored `packages/webview/src/dev/model.json` from basic-app), then `npm run dev -w @nextmap/webview`; needs `npm run build:libs` after changes in `shared`
- analyzer CLI: `npm run build:libs`, then `node packages/core/dist/cli.js analyze <path-to-next-app> [--out model.json]` (or `npm run analyze -- <path>`)
- package `.vsix`: `npm run vsix`; install: `code --install-extension packages/extension/next-js-treemap-visualizer-0.0.1.vsix`
- run the extension: F5 ("Run Extension"); the default build task builds shared+core and the webview once, then watches the extension
