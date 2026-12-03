/* Loaded only when a pupil first runs Python. The editor itself stays lightweight. */
let runtime;
let outputSize = 0;
const MAX_OUTPUT = 100000;
function output(type, text) {
  outputSize += text.length;
  if (outputSize > MAX_OUTPUT) throw new Error('Слишком много текста. Останови цикл или сократи вывод.');
  self.postMessage({ type, text });
}
self.onmessage = async ({ data }) => {
  if (data.type !== 'run') return;
  try {
    outputSize = 0;
    if (!runtime) {
      self.postMessage({ type: 'loading' });
      const indexURL = new URL('./vendor/python/', self.location.href).href;
      const { loadPyodide } = await import(indexURL + 'pyodide.mjs');
      runtime = await loadPyodide({ indexURL });
    }
    const lines = data.input.replace(/\r\n/g, '\n').split('\n');
    if (lines.at(-1) === '') lines.pop();
    let position = 0;
    runtime.setStdin({ stdin: () => lines[position++] ?? null });
    runtime.setStdout({ batched: text => output('stdout', text + '\n') });
    runtime.setStderr({ batched: text => output('stderr', text + '\n') });
    self.postMessage({ type: 'running' });
    const globals = runtime.toPy({ __name__: '__main__' });
    try { await runtime.runPythonAsync(data.code, { globals }); }
    finally { globals.destroy(); }
    self.postMessage({ type: 'done' });
  } catch (error) {
    console.error('Python runtime:', error);
    self.postMessage({ type: 'error', text: runtime ? String(error.message || error) : 'Не удалось загрузить Python. Проверь интернет и попробуй ещё раз. Код остаётся в черновике.' + (self.location.hostname === '127.0.0.1' ? '\n' + String(error.stack || error) : '') });
  }
};
