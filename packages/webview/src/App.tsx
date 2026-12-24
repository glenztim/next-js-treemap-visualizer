declare function acquireVsCodeApi(): { postMessage(msg: unknown): void };
const vscode = acquireVsCodeApi(); // outside the component, so it runs only once

function App() {
  return (
    <button onClick={() => vscode.postMessage({ type: 'hello', text: 'Hi from React' })}>
      Say hello
    </button>
  );
}

export default App;