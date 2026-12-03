import { basicSetup, EditorView } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { python } from '@codemirror/lang-python';
import { oneDark } from '@codemirror/theme-one-dark';
import { zipSync, strToU8, unzipSync } from 'fflate';

export function archive(files) { return zipSync(files, { level: 6 }); }
export function utf8(text) { return strToU8(text); }
export function validateScratch(bytes) {
  const files = unzipSync(bytes, { filter: file => file.name === 'project.json' && file.originalSize < 2 * 1024 * 1024 });
  if (!files['project.json']) throw new Error('В файле нет проекта Scratch. Прикрепи файл .sb3, сохранённый из Scratch.');
  const project = JSON.parse(new TextDecoder().decode(files['project.json']));
  if (!Array.isArray(project.targets) || !project.targets.some(target => target.isStage)) throw new Error('Не удалось прочитать проект Scratch. Сохрани его заново в формате .sb3.');
}

export function createEditor(parent, value, onChange, readOnly = false) {
  const view = new EditorView({
    state: EditorState.create({ doc: value, extensions: [
      basicSetup, python(), oneDark,
      EditorView.contentAttributes.of({ 'aria-label': 'Код Python', spellcheck: 'false' }),
      EditorState.tabSize.of(4),
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
      EditorView.theme({ '&': { minHeight: '280px', fontSize: '15px' }, '.cm-scroller': { overflow: 'auto', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace' }, '.cm-content': { minHeight: '280px', padding: '16px 0' }, '.cm-gutters': { border: 'none' } }),
      EditorView.updateListener.of(update => { if (update.docChanged) onChange(update.state.doc.toString()); })
    ] }), parent
  });
  return { getValue: () => view.state.doc.toString(), setValue: value => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } }), destroy: () => view.destroy() };
}
