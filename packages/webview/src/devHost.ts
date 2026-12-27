// Plays the extension host's part in a browser tab: answers `ready` with src/dev/model.json.
// Create that file with `npm run dev:model` (it is git-ignored).
import type { HostMessage, ProjectModel, WebviewMessage } from '@nextmap/shared';

export function answerAsHost(message: WebviewMessage): void {
  // Vite replaces import.meta.env.DEV with `false` in production, so none of this ships.
  if (!import.meta.env.DEV || (message.type !== 'ready' && message.type !== 'refresh')) {
    return;
  }
  // A glob (unlike a plain import) is not an error when the file does not exist.
  const load = import.meta.glob<ProjectModel>('./dev/model.json', { import: 'default' })['./dev/model.json'];
  const send = (reply: HostMessage) => window.postMessage(reply, '*');
  if (load === undefined) {
    send({ type: 'status', state: 'error', message: 'No dev model. Run "npm run dev:model" and reload.' });
    return;
  }
  void load().then((model) => send({ type: 'model', model }));
}
