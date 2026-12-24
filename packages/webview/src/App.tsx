import { vscode } from './vscodeApi';

function App() {
  return (
    <button onClick={() => vscode.postMessage({ type: 'hello', text: 'Hi from React' })}>
      Say hello
    </button>
  );
}

export default App;
