const config = window.OLYMPIAD_CONFIG;
const root = document.querySelector('#app');
const e = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const logo = '<img class="logo" src="assets/logo.webp" alt="Креативика">';
const defaultCode = '# Напиши своё решение здесь\n';
let tracks = [], attempt, selectedTrack = 'it-start', selectedTask = 0, editor, worker, workerTimer;
let drafts = {}, saveChain = Promise.resolve(), editorModule, dbPromise;
let running = false, output = '', outputError = false, ioTab = 'input', toastTimer;
let uiGeneration = 0, teacherUnlocked = false;

function notify(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
}
function db() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('creitivika-olympiad-2026', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Браузер не разрешил сохранять черновики. Проверь настройки хранилища.'));
  });
  return dbPromise;
}
async function getDrafts(id) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('drafts');
    const request = transaction.objectStore('drafts').get(id);
    request.onsuccess = () => resolve(request.result || {});
    request.onerror = () => reject(request.error);
  });
}
function persist() {
  const data = structuredClone(drafts), id = attempt.id;
  saveChain = saveChain.catch(() => {}).then(async () => {
    const database = await db();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('drafts', 'readwrite');
      transaction.objectStore('drafts').put(data, id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error('Не удалось сохранить черновик.'));
    });
    setSaveStatus('Черновик сохранён');
  }).catch(error => { setSaveStatus('Ошибка сохранения', true); notify(error.message || 'Черновик не сохранился. Скачай резервную копию.'); throw error; });
  return saveChain;
}
function setSaveStatus(message, error = false) {
  const element = document.querySelector('#save-status');
  if (element) { element.textContent = message; element.classList.toggle('error', error); }
}
function track() { return tracks.find(item => item.id === attempt.trackId); }
function task() { return track().tasks[selectedTask]; }
function draft(taskId = task().id) {
  return drafts[taskId] ||= { code: defaultCode, input: '', link: '', files: [], revision: 0 };
}
function hasWork(d) { return !!d && (d.code?.trim() !== defaultCode.trim() && !!d.code?.trim() || !!d.link || !!d.files?.length); }
function isSent(d) { return !!d?.receipt && d.submittedRevision === d.revision; }
function status(d) { return isSent(d) ? 'Сдано' : d?.receipt ? 'Есть изменения' : hasWork(d) ? 'Черновик' : 'Не начато'; }
function touch() { draft().revision++; draft().updatedAt = new Date().toISOString(); setSaveStatus('Сохраняем…'); persist().catch(() => {}); updateProgress(); refreshSubmission(); }
function cleanScratchUrl(value) {
  if (!value.trim()) return '';
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error('Вставь полную ссылку вида https://scratch.mit.edu/projects/123456789/'); }
  if (url.protocol !== 'https:' || url.hostname !== 'scratch.mit.edu' || !/^\/projects\/\d+\/?(?:editor\/?)?$/.test(url.pathname)) throw new Error('Нужна ссылка на проект с сайта scratch.mit.edu.');
  return `https://scratch.mit.edu/projects/${url.pathname.split('/')[2]}/`;
}
function date(value) { return new Date(value).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function bytes(value) { return value < 1024 * 1024 ? `${Math.max(1, Math.round(value / 1024))} КБ` : `${(value / 1024 / 1024).toFixed(1)} МБ`; }
function header() { return `<header class="header"><a href="#" data-action="back" aria-label="На главную">${logo}</a><div class="header-right"><span class="header-label">ОЛИМПИАДА 2026/27</span><button class="text-button" data-action="teacher">Преподавателю</button></div></header>`; }

function renderLanding() {
  disposeEditor();
  document.title = 'Новогодняя олимпиада - Креативика';
  root.innerHTML = `${header()}<main id="main" class="landing"><section class="hero"><div class="hero-copy"><div class="eyebrow">Отборочный тур 2026/27</div><h1>Новогодняя<br>олимпиада</h1><p>Олимпиада проводится в соответствии с дисциплинами, которые есть в нашей школе. Вы можете попробовать свои силы в IT Start, разработке игр и Python. Выберите свой уровень и приступите к решению олимпиадных заданий.</p></div><img class="hero-image" src="assets/winter-workshop.webp" alt="Новогодняя мастерская с роботом и подарками"></section><div class="entry"><section aria-labelledby="track-title"><h2 id="track-title" class="section-title">Твоё направление <span>Выбери один вариант</span></h2><div class="track-grid">${tracks.map(item => `<button type="button" class="track-card ${item.kind} ${item.id === selectedTrack ? 'selected' : ''}" data-track="${e(item.id)}" aria-pressed="${item.id === selectedTrack}"><span class="track-icon" aria-hidden="true">${item.kind === 'python' ? 'py' : '{ }'}</span><strong>${e(item.title)}</strong><small>${e(item.subtitle)}</small><small>${item.tasks.length === 6 ? '5 задач, одна из них в двух частях' : `${item.tasks.length} заданий`} · 100 баллов</small></button>`).join('')}</div></section><form class="entry-form" id="entry-form"><h2>Приступим к регистрации</h2><p>Так мы сможем узнать, кому принадлежит данная работа.</p><label class="field"><span>Имя и фамилия</span><input name="name" autocomplete="name" placeholder="Например, Саша Иванов" required minlength="2" maxlength="100"></label><label class="field"><span>Группа</span><input name="group" autocomplete="off" placeholder="Название дисциплины, филиал, время занятий" required minlength="1" maxlength="80"></label><p class="form-error" id="entry-error" hidden></p><button class="primary-button full-width" type="submit">Открыть задания</button><p class="fine-print">Решай в удобном порядке. Черновики сохраняются в этом браузере, а после отправки работа поступит преподавателю.</p></form></div><footer class="landing-footer">${logo}<span>Новогодний отборочный тур</span></footer></main>`;
  root.querySelectorAll('[data-track]').forEach(button => button.onclick = () => {
    selectedTrack = button.dataset.track;
    root.querySelectorAll('[data-track]').forEach(item => { item.classList.toggle('selected', item === button); item.setAttribute('aria-pressed', String(item === button)); });
  });
  document.querySelector('#entry-form').onsubmit = async event => {
    event.preventDefault();
    const form = event.target, button = form.querySelector('button[type=submit]');
    const name = form.elements.name.value.trim().replace(/\s+/g, ' '), group = form.elements.group.value.trim().replace(/\s+/g, ' ');
    if (name.length < 2 || !group) return;
    button.disabled = true;
    try {
      await db();
      attempt = { id: crypto.randomUUID(), token: crypto.randomUUID() + crypto.randomUUID(), name, group, trackId: selectedTrack, createdAt: new Date().toISOString() };
      localStorage.setItem('creitivika-olympiad-attempt', JSON.stringify(attempt));
      drafts = {}; selectedTask = 0; await persist();
      location.hash = 'task/1'; renderWorkspace();
    } catch (error) { document.querySelector('#entry-error').textContent = error.message; document.querySelector('#entry-error').hidden = false; button.disabled = false; }
  };
}
function renderCondition(item) {
  return `<section class="condition" aria-label="Условие задания">${item.body.map(text => `<p>${e(text)}</p>`).join('')}${item.images.map((image, index) => `<figure class="task-figure"><button class="figure-button" data-image="${e(image)}" aria-label="Увеличить образец к заданию ${e(item.number)}"><img src="${e(image)}" alt="Образец к заданию «${e(item.title)}»${item.images.length > 1 ? `, изображение ${index + 1}` : ''}" loading="lazy"></button><figcaption>Образец. Нажми на изображение, чтобы увеличить.</figcaption></figure>`).join('')}${item.requirements.length ? `<h2>${e(item.requirementsTitle || 'Что нужно сделать')}</h2><ul>${item.requirements.map(text => `<li>${e(text)}</li>`).join('')}</ul>` : ''}${item.input ? `<h2>Входные данные</h2><p>${e(item.input)}</p>` : ''}${item.output ? `<h2>Выходные данные</h2><p>${e(item.output)}</p>` : ''}${item.examplesTable ? `<h2>Примеры</h2><div style="overflow:auto"><table class="examples-table"><thead><tr>${item.examplesTable.headers.map(text => `<th scope="col">${e(text)}</th>`).join('')}</tr></thead><tbody>${item.examplesTable.rows.map(row => `<tr>${row.map(text => `<td>${e(text)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : item.examples.map((example, index) => `<h2>${item.examples.length > 1 ? `Пример ${index + 1}` : 'Пример'}</h2><div class="example"><div class="example-grid"><div><div class="example-label">Ввод</div><pre>${e(example.input)}</pre></div><div><div class="example-label">Вывод</div><pre>${e(example.output)}</pre></div></div></div>${example.explanation ? `<p class="example-note">${e(example.explanation)}</p>` : ''}`).join('')}</section>`;
}
function renderSolution(item) {
  const d = draft();
  const python = track().kind === 'python';
  return `<aside class="solution" aria-label="Твоё решение"><div class="solution-panel"><div class="panel-heading"><h2>Твоё решение</h2><span class="file-label">${python ? `task_${e(item.number)}.py` : 'Scratch'}</span></div>${python ? `<div class="editor-toolbar"><span class="file-label" style="color:#c4c7d0">Python 3</span><label class="text-button" style="cursor:pointer">Загрузить .py<input id="python-file" type="file" accept=".py,text/x-python" hidden></label></div><div id="editor" class="editor-host"><textarea aria-label="Код Python" spellcheck="false" ${attempt.finishedAt ? 'readonly' : ''}>${e(d.code)}</textarea></div><div class="run-bar"><button class="primary-button" id="run-code" ${running ? 'disabled' : ''}>Запустить</button><button class="secondary-button" id="stop-code" hidden>Остановить</button><span class="run-shortcut">Ctrl + Enter</span></div><div class="io-tabs" role="tablist" aria-label="Ввод и вывод программы"><button role="tab" id="input-tab" class="${ioTab === 'input' ? 'active' : ''}" aria-selected="${ioTab === 'input'}" aria-controls="input-panel">Входные данные</button><button role="tab" id="output-tab" class="${ioTab === 'output' ? 'active' : ''}" aria-selected="${ioTab === 'output'}" aria-controls="output-panel">Результат</button></div><div class="io-content"><div id="input-panel" role="tabpanel" aria-labelledby="input-tab" ${ioTab !== 'input' ? 'hidden' : ''}><textarea class="input-area" id="program-input" aria-label="Входные данные программы" spellcheck="false" placeholder="Введи данные для input(), каждое значение с новой строки">${e(d.input)}</textarea><div class="small-note">${item.examples.length ? '<button class="sample-button" id="use-example">Вставить данные из примера</button>' : 'Вводи данные в том порядке, который указан в условии.'}</div></div><div id="output-panel" role="tabpanel" aria-labelledby="output-tab" ${ioTab !== 'output' ? 'hidden' : ''}><pre id="program-output" class="output-area ${outputError ? 'error' : ''}">${output ? e(output) : '<span class="output-empty">Здесь появится результат запуска.</span>'}</pre><p class="small-note" id="run-status"></p></div></div>` : `<div class="scratch-body">${item.starterUrl ? `<div class="scratch-actions"><a class="secondary-button" href="${e(item.starterUrl)}" target="_blank" rel="noopener">Открыть заготовку</a></div>` : ''}<label class="field"><span>Ссылка на твой проект</span><input id="scratch-link" type="url" inputmode="url" placeholder="https://scratch.mit.edu/projects/…" value="${e(d.link)}" ${attempt.finishedAt ? 'readonly' : ''}></label><p class="form-error" id="link-error" hidden></p><label class="upload-zone" id="upload-zone"><span class="upload-icon" aria-hidden="true">⇧</span><strong>Прикрепить проект .sb3</strong><small>Выбери файл или перетащи его сюда<br>До 8 МБ на файл</small><input type="file" id="scratch-file" accept=".sb3" hidden ${attempt.finishedAt ? 'disabled' : ''}></label><div class="file-list" id="file-list"></div><button class="secondary-button preview-button full-width" id="preview-scratch" ${d.link ? '' : 'hidden'}>Посмотреть мой проект</button><div id="scratch-preview"></div><p class="small-note">В Scratch: «Файл» - «Сохранить на свой компьютер». Для сдачи прикрепи .sb3: в нём сохранится твоя версия проекта.</p></div>`}<div class="submission-area" id="submission-area"></div></div><div class="solution-footer"><button class="text-button" id="download-task">Скачать это решение</button><span class="small-note">Черновик в этом браузере</span></div></aside>`;
}
function renderWorkspace() {
  disposeEditor();
  uiGeneration++;
  const t = track(), item = task();
  document.title = `${item.title} - ${t.title} - Креативика`;
  root.innerHTML = `<div class="workspace"><div class="menu-backdrop" data-action="close-menu"></div><aside class="sidebar" aria-label="Навигация по олимпиаде"><a href="#" data-action="resume" aria-label="Креативика">${logo}</a><div class="participant"><strong>${e(attempt.name)}</strong><small>${e(attempt.group)}</small></div><div class="track-heading">${e(t.title)}</div><nav class="task-nav" aria-label="Задания">${t.tasks.map((item, index) => `<button class="${index === selectedTask ? 'active' : ''}" data-task="${index}" ${index === selectedTask ? 'aria-current="page"' : ''}><span class="task-index">${e(item.number)}</span><span><span class="task-nav-title">${e(item.title)}</span><span class="task-nav-meta">${item.points} баллов · <span data-status="${e(item.id)}">${status(drafts[item.id])}</span></span></span></button>`).join('')}</nav><div class="sidebar-bottom"><div class="progress-top"><span>Отправлено заданий</span><strong id="progress-count"></strong></div><div class="progress-track"><div class="progress-fill" id="progress-fill"></div></div><div class="sidebar-actions"><button class="primary-button full-width" data-action="finish">${attempt.finishedAt ? 'Итоги отправки' : 'Завершить олимпиаду'}</button><button class="secondary-button full-width" data-action="backup">Скачать все решения</button></div><div class="sidebar-foot"><button class="text-button" data-action="change-person">Другой участник</button></div></div></aside><div class="workspace-main"><header class="work-topbar"><button class="mobile-menu" data-action="menu" aria-label="Открыть список заданий">☰</button><span class="breadcrumb">Новогодний отборочный тур / ${e(t.title)}</span><span class="save-status" id="save-status">Черновик сохранён</span></header><main class="work-content" id="main"><div class="task-heading"><div><div class="eyebrow">Задание ${e(item.number)} из ${t.tasks.length === 6 ? '5 (с частями)' : t.tasks.length}</div><h1>${e(item.title)}</h1></div><span class="points">${item.points} баллов</span></div><div class="task-columns">${renderCondition(item)}${renderSolution(item)}</div><nav class="task-navigation" aria-label="Переход между заданиями">${selectedTask ? '<button class="secondary-button" id="previous-task">Предыдущее задание</button>' : '<span></span>'}${selectedTask < t.tasks.length - 1 ? '<button class="secondary-button" id="next-task">Следующее задание</button>' : '<button class="secondary-button" data-action="finish">Завершить олимпиаду</button>'}</nav></main></div></div>`;
  updateProgress(); refreshSubmission(); bindTask();
  if (t.kind === 'python') mountEditor(uiGeneration);
  else renderFiles();
}
async function mountEditor(generation) {
  try {
    editorModule ||= await import('./vendor/editor.js');
    if (generation !== uiGeneration || !document.querySelector('#editor')) return;
    const host = document.querySelector('#editor');
    host.innerHTML = '';
    editor = editorModule.createEditor(host, draft().code, value => { draft().code = value; touch(); }, !!attempt.finishedAt);
  } catch {
    // Keep an accessible textarea when the enhanced editor cannot load.
    const textarea = document.querySelector('#editor textarea');
    if (textarea) textarea.oninput = () => { draft().code = textarea.value; touch(); };
  }
}
function disposeEditor() { editor?.destroy(); editor = undefined; }
function updateProgress() {
  if (!attempt) return;
  const items = track().tasks, sent = items.filter(item => isSent(drafts[item.id])).length;
  const counter = document.querySelector('#progress-count');
  if (counter) counter.textContent = `${sent} / ${items.length}`;
  const fill = document.querySelector('#progress-fill');
  if (fill) fill.style.width = `${sent / items.length * 100}%`;
  items.forEach(item => {
    const label = root.querySelector(`[data-status="${item.id}"]`);
    if (label) { label.textContent = status(drafts[item.id]); label.closest('button').classList.toggle('sent', isSent(drafts[item.id])); }
  });
}
function refreshSubmission() {
  const element = document.querySelector('#submission-area');
  if (!element) return;
  const d = draft();
  element.innerHTML = `${d.receipt ? `<div class="submitted-message">${isSent(d) ? '✓ Решение получено' : 'Есть изменения после отправки'}<br>${date(d.receipt.timestamp)} · № ${e(d.receipt.receiptId.slice(0, 8))}</div>` : ''}${!config.endpoint ? '<p class="backend-note">Приём работ ещё не открыт. Пока можно решать задания и скачивать свои работы.</p>' : ''}<button class="primary-button" id="submit-task" ${!config.endpoint || attempt.finishedAt || !hasWork(d) ? 'disabled' : ''}>${attempt.finishedAt ? 'Олимпиада завершена' : d.receipt ? 'Отправить новую версию' : 'Отправить решение'}</button><p class="submission-note">${track().kind === 'python' ? 'Преподаватель получит исходный код этой задачи.' : 'Будут отправлены прикреплённый файл и ссылка на проект.'} Отправка не показывает оценку.</p>`;
  document.querySelector('#submit-task').onclick = () => submitTask().catch(error => notify(error.message));
}
function bindTask() {
  root.querySelectorAll('[data-task]').forEach(button => button.onclick = () => navigateTask(Number(button.dataset.task)));
  document.querySelector('#previous-task')?.addEventListener('click', () => navigateTask(selectedTask - 1));
  document.querySelector('#next-task')?.addEventListener('click', () => navigateTask(selectedTask + 1));
  document.querySelector('#download-task').onclick = () => downloadTask().catch(error => notify(error.message));
  root.querySelectorAll('[data-image]').forEach(button => button.onclick = () => { const dialog = document.querySelector('#image-dialog'); dialog.querySelector('img').src = button.dataset.image; dialog.showModal(); });
  if (track().kind === 'python') {
    document.querySelector('#program-input').oninput = event => { draft().input = event.target.value; persist().catch(() => {}); };
    document.querySelector('#use-example')?.addEventListener('click', () => { draft().input = task().examples[0].input; document.querySelector('#program-input').value = draft().input; persist().catch(() => {}); });
    document.querySelector('#run-code').onclick = runPython;
    document.querySelector('#stop-code').onclick = stopPython;
    document.querySelector('#input-tab').onclick = () => setIoTab('input');
    document.querySelector('#output-tab').onclick = () => setIoTab('output');
    document.querySelector('#python-file').onchange = async event => {
      const file = event.target.files[0];
      if (!file || attempt.finishedAt) return;
      try {
        if (!/\.py$/i.test(file.name) || file.size > 500000) throw new Error('Выбери файл .py размером до 500 КБ.');
        const code = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        draft().code = code; if (editor) editor.setValue(code); else { document.querySelector('#editor textarea').value = code; touch(); }
        notify('Код загружен в редактор.');
      } catch (error) { notify(error.message); }
      event.target.value = '';
    };
  } else {
    const linkInput = document.querySelector('#scratch-link');
    linkInput.onchange = event => {
      const error = document.querySelector('#link-error');
      try { draft().link = cleanScratchUrl(event.target.value); event.target.value = draft().link; error.hidden = true; document.querySelector('#preview-scratch').hidden = !draft().link; touch(); }
      catch (message) { error.hidden = false; error.textContent = message.message; }
    };
    document.querySelector('#scratch-file').onchange = event => { const file = event.target.files[0]; if (file) attachFile(file); event.target.value = ''; };
    const zone = document.querySelector('#upload-zone');
    zone.ondragover = event => { event.preventDefault(); zone.classList.add('drag'); };
    zone.ondragleave = () => zone.classList.remove('drag');
    zone.ondrop = event => { event.preventDefault(); zone.classList.remove('drag'); if (!attempt.finishedAt && event.dataTransfer.files[0]) attachFile(event.dataTransfer.files[0]); };
    document.querySelector('#preview-scratch').onclick = () => {
      try {
        const url = cleanScratchUrl(linkInput.value);
        if (!url) return;
        document.querySelector('#scratch-preview').innerHTML = `<iframe class="scratch-player" title="Твой проект Scratch" src="${url}embed" allow="fullscreen" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>`;
      } catch (error) { notify(error.message); }
    };
  }
}
async function attachFile(file) {
  try {
    if (!/\.sb3$/i.test(file.name)) throw new Error('Для этой задачи нужен файл Scratch с расширением .sb3.');
    if (file.size > config.maxFileBytes) throw new Error('Файл больше 8 МБ. Удали лишние звуки или прикрепи ссылку на проект.');
    if (file.size < 10) throw new Error('Файл пустой. Сохрани проект в Scratch и прикрепи его снова.');
    editorModule ||= await import('./vendor/editor.js');
    editorModule.validateScratch(new Uint8Array(await file.arrayBuffer()));
    draft().files = [file]; touch(); renderFiles(); notify('Проект прикреплён к заданию.');
  } catch (error) { notify(error.message || 'Не удалось прочитать файл.'); }
}
function renderFiles() {
  const list = document.querySelector('#file-list');
  if (!list) return;
  list.innerHTML = draft().files.map((file, index) => `<div class="attached-file"><span>${e(file.name)}<br><small>${bytes(file.size)}</small></span><button class="icon-button" data-download-file="${index}" aria-label="Скачать ${e(file.name)}">⇩</button>${!attempt.finishedAt ? `<button class="icon-button" data-remove-file="${index}" aria-label="Убрать ${e(file.name)}">×</button>` : ''}</div>`).join('');
  list.querySelectorAll('[data-remove-file]').forEach(button => button.onclick = () => { draft().files.splice(Number(button.dataset.removeFile), 1); touch(); renderFiles(); });
  list.querySelectorAll('[data-download-file]').forEach(button => button.onclick = () => { const file = draft().files[Number(button.dataset.downloadFile)]; download(file, file.name); });
}
async function navigateTask(index) {
  if (index < 0 || index >= track().tasks.length || index === selectedTask) return;
  if (running) stopPython();
  await saveChain.catch(() => {});
  selectedTask = index; output = ''; outputError = false; ioTab = 'input';
  history.replaceState(null, '', `#task/${index + 1}`); renderWorkspace(); window.scrollTo(0, 0);
}
function setIoTab(value) {
  ioTab = value;
  for (const id of ['input', 'output']) {
    const selected = id === value;
    document.querySelector(`#${id}-tab`)?.classList.toggle('active', selected);
    document.querySelector(`#${id}-tab`)?.setAttribute('aria-selected', String(selected));
    if (document.querySelector(`#${id}-panel`)) document.querySelector(`#${id}-panel`).hidden = !selected;
  }
}
function showOutput() { const target = document.querySelector('#program-output'); if (target) { target.textContent = output || 'Программа завершилась без вывода.'; target.classList.toggle('error', outputError); } }
function setRunStatus(message) { const status = document.querySelector('#run-status'); if (status) status.textContent = message; }
function runningUi(value) { running = value; const run = document.querySelector('#run-code'), stop = document.querySelector('#stop-code'); if (run) run.disabled = value; if (stop) stop.hidden = !value; }
function runPython() {
  if (running || !draft().code.trim()) return;
  output = ''; outputError = false; setIoTab('output'); runningUi(true);
  const target = document.querySelector('#program-output'); if (target) { target.textContent = ''; target.classList.remove('error'); }
  setRunStatus(worker ? 'Запускаем программу…' : 'Первый запуск: загружаем Python. Следующие запуски будут быстрее.');
  if (!worker) {
    worker = new Worker(new URL('./python-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'loading') setRunStatus('Первый запуск: загружаем Python…');
      if (data.type === 'running') { setRunStatus('Программа выполняется…'); clearTimeout(workerTimer); workerTimer = setTimeout(() => stopPython('Программа выполнялась дольше 15 секунд и остановлена. Проверь циклы.'), 15000); }
      if (data.type === 'stdout' || data.type === 'stderr') { output += data.text; outputError ||= data.type === 'stderr'; showOutput(); }
      if (data.type === 'done') {
        clearTimeout(workerTimer); runningUi(false); showOutput();
        const sample = task().examples.find(example => example.input.trim() === draft().input.trim());
        setRunStatus(sample && output.trim() === sample.output.trim() ? 'Результат совпал с примером. Проверь и другие данные.' : 'Программа завершена. Сравни результат с условием.');
      }
      if (data.type === 'error') { clearTimeout(workerTimer); runningUi(false); outputError = true; output += data.text; showOutput(); setRunStatus('Проверь код и входные данные.'); }
    };
    worker.onerror = () => { clearTimeout(workerTimer); outputError = true; output = 'Не удалось загрузить Python. Проверь интернет и попробуй ещё раз. Код остаётся в черновике.'; showOutput(); worker.terminate(); worker = undefined; runningUi(false); setRunStatus('Запуск не состоялся.'); };
  }
  clearTimeout(workerTimer); workerTimer = setTimeout(() => stopPython('Загрузка заняла слишком много времени. Проверь интернет и запусти код ещё раз.'), 90000);
  worker.postMessage({ type: 'run', code: draft().code, input: draft().input });
}
function stopPython(message = 'Выполнение остановлено.') { clearTimeout(workerTimer); worker?.terminate(); worker = undefined; runningUi(false); setRunStatus(message); if (!output) { output = message; showOutput(); } }

function download(blob, filename) { const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
async function downloadTask() {
  const d = draft();
  if (track().kind === 'python') return download(new Blob([d.code], { type: 'text/x-python;charset=utf-8' }), `task_${task().number}.py`);
  if (d.files.length) return download(d.files[0], d.files[0].name);
  if (d.link) return download(new Blob([d.link + '\n'], { type: 'text/plain;charset=utf-8' }), `task_${task().number}_link.txt`);
  notify('В этом задании пока нет решения.');
}
async function backup() {
  editorModule ||= await import('./vendor/editor.js');
  const files = {}, metadata = { name: attempt.name, group: attempt.group, track: track().title, createdAt: attempt.createdAt, exportedAt: new Date().toISOString(), tasks: [] };
  for (const item of track().tasks) {
    const d = drafts[item.id]; if (!hasWork(d)) continue;
    const folder = `task_${item.number}/`;
    if (track().kind === 'python') files[folder + 'solution.py'] = editorModule.utf8(d.code);
    if (d.link) files[folder + 'project-link.txt'] = editorModule.utf8(d.link + '\n');
    for (const file of d.files || []) files[folder + file.name.replace(/[\\/]/g, '_')] = new Uint8Array(await file.arrayBuffer());
    metadata.tasks.push({ number: item.number, title: item.title, status: status(d), receipt: d.receipt || null });
  }
  files['participant.json'] = editorModule.utf8(JSON.stringify(metadata, null, 2));
  download(new Blob([editorModule.archive(files)], { type: 'application/zip' }), `olympiad_${attempt.trackId}_${attempt.name.replace(/[^\p{L}\p{N}_-]/gu, '_')}.zip`);
}
async function fileBase64(file) {
  const data = new Uint8Array(await file.arrayBuffer()); let binary = '';
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(binary);
}
function jsonp(action, extra = {}) {
  return new Promise((resolve, reject) => {
    const callback = '_olympiad_' + crypto.randomUUID().replaceAll('-', '');
    const script = document.createElement('script');
    const params = new URLSearchParams({ action, participantId: attempt.id, token: attempt.token, callback, ...extra });
    const clear = () => { clearTimeout(timer); script.remove(); delete window[callback]; };
    const timer = setTimeout(() => { clear(); reject(new Error('Сервис пока не ответил. Проверь интернет.')); }, 20000);
    window[callback] = result => { clear(); resolve(result); };
    script.onerror = () => { clear(); reject(new Error('Не удалось связаться с приёмом работ.')); };
    script.src = config.endpoint + '?' + params; document.head.append(script);
  });
}
function sendPayload(payload) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe'), form = document.createElement('form');
    frame.name = 'submit_' + payload.requestId.replaceAll('-', ''); frame.hidden = true; frame.title = 'Отправка решения';
    form.method = 'POST'; form.action = config.endpoint; form.target = frame.name; form.hidden = true;
    const input = document.createElement('input'); input.type = 'hidden'; input.name = 'payload'; input.value = JSON.stringify(payload); form.append(input);
    document.body.append(frame, form);
    let settled = false, checking = false, checkTimer;
    const cleanup = () => { clearTimeout(timer); clearInterval(checkTimer); window.removeEventListener('message', onMessage); setTimeout(() => { form.remove(); frame.remove(); }, 1000); };
    const finish = result => { if (settled) return; settled = true; cleanup(); result.success ? resolve(result) : reject(new Error(result.message || 'Не удалось отправить решение.')); };
    const onMessage = event => {
      if (!/^https:\/\/(?:[a-z0-9-]+\.)?script\.googleusercontent\.com$/.test(event.origin) && !/^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/.test(event.origin)) return;
      const result = event.data;
      if (result?.channel === 'creitivika-olympiad' && result.requestId === payload.requestId) finish(result);
    };
    window.addEventListener('message', onMessage);
    const timer = setTimeout(() => { if (!settled) { settled = true; cleanup(); reject(new Error('Подтверждение ещё не пришло. Нажми отправку повторно: сначала проверим предыдущую попытку.')); } }, 65000);
    checkTimer = setInterval(async () => {
      if (checking || settled) return;
      checking = true;
      try { const result = await jsonp('receipt', { requestId: payload.requestId }); if (result.success && result.found) finish(result); }
      catch { /* A slow receipt check must not overwrite an in-flight upload. */ }
      finally { checking = false; }
    }, 8000);
    form.submit();
  });
}
async function submitTask() {
  if (!config.endpoint || attempt.finishedAt) throw new Error('Приём работ пока недоступен.');
  if (track().kind === 'scratch') {
    draft().link = cleanScratchUrl(document.querySelector('#scratch-link')?.value || draft().link);
    if (!draft().files.length) throw new Error('Прикрепи .sb3, чтобы сохранить версию твоей работы на момент сдачи. Ссылку можно добавить вместе с файлом.');
  }
  const d = draft(), item = task(), button = document.querySelector('#submit-task');
  if (!hasWork(d)) throw new Error('Сначала добавь решение.');
  const revision = d.revision;
  button.disabled = true; button.innerHTML = '<span class="spinner" aria-hidden="true"></span> Отправляем…';
  try {
    if (d.pendingRequest) {
      const previous = await jsonp('receipt', { requestId: d.pendingRequest.id });
      if (previous.success && previous.found) { d.receipt = previous; d.submittedRevision = d.pendingRequest.revision; d.pendingRequest = null; await persist(); updateProgress(); refreshSubmission(); if (isSent(d)) { notify('Предыдущая отправка подтверждена. Решение получено.'); return; } }
    }
    d.pendingRequest ||= { id: crypto.randomUUID(), revision };
    if (d.pendingRequest.revision !== revision) d.pendingRequest = { id: crypto.randomUUID(), revision };
    const files = [];
    for (const file of d.files) files.push({ name: file.name, size: file.size, data: await fileBase64(file) });
    await persist();
    const result = await sendPayload({ action: 'submit', requestId: d.pendingRequest.id, participantId: attempt.id, token: attempt.token, name: attempt.name, group: attempt.group, trackId: attempt.trackId, taskId: item.id, code: track().kind === 'python' ? d.code : '', projectUrl: d.link, files, origin: location.origin });
    d.receipt = result; d.submittedRevision = revision; d.pendingRequest = null;
    await persist(); updateProgress(); notify('Решение получено.');
  } finally { refreshSubmission(); }
}
function dialog(html) { const element = document.querySelector('#confirm-dialog'); element.innerHTML = html; element.showModal(); element.querySelectorAll('[data-close]').forEach(button => button.onclick = () => element.close()); return element; }
async function finishOlympiad() {
  if (attempt.finishedAt) return renderCompletion();
  const t = track(), unsent = t.tasks.filter(item => hasWork(drafts[item.id]) && !isSent(drafts[item.id]));
  const sent = t.tasks.filter(item => isSent(drafts[item.id])).length;
  const element = dialog(`<h2>Завершить олимпиаду?</h2><p>Проверь, что все нужные решения отправлены. После завершения менять их будет нельзя.</p><div class="summary-list">${t.tasks.map(item => `<div class="summary-row"><span>${e(item.number)}. ${e(item.title)}</span><span>${status(drafts[item.id])}</span></div>`).join('')}</div>${unsent.length ? '<p class="form-error">Есть черновики или изменения после отправки. Отправь их из соответствующих заданий.</p>' : ''}${!sent ? '<p class="form-error">Пока ни одного решения не отправлено.</p>' : ''}<p class="form-error" id="finish-error" hidden></p><div class="dialog-actions"><button class="secondary-button" data-close>Вернуться к заданиям</button><button class="primary-button" id="confirm-finish" ${unsent.length || !sent || !config.endpoint ? 'disabled' : ''}>Завершить</button></div>`);
  element.querySelector('#confirm-finish').onclick = async event => {
    event.target.disabled = true; event.target.textContent = 'Завершаем…';
    try {
      const result = await sendPayload({ action: 'finish', requestId: crypto.randomUUID(), participantId: attempt.id, token: attempt.token, origin: location.origin });
      attempt.finishedAt = result.timestamp; localStorage.setItem('creitivika-olympiad-attempt', JSON.stringify(attempt)); element.close(); renderCompletion();
    } catch (error) { const target = element.querySelector('#finish-error'); target.hidden = false; target.textContent = error.message; event.target.disabled = false; event.target.textContent = 'Завершить'; }
  };
}
function renderCompletion() {
  disposeEditor();
  const sent = track().tasks.filter(item => isSent(drafts[item.id])).length;
  root.innerHTML = `${header()}<main id="main" class="completion"><div class="completion-mark" aria-hidden="true">✓</div><h1>Работа отправлена</h1><p>${e(attempt.name)}, твои решения получены. Преподаватель проверит их и сообщит результаты.</p><div class="summary-list"><div class="summary-row"><span>Направление</span><span>${e(track().title)}</span></div><div class="summary-row"><span>Группа</span><span>${e(attempt.group)}</span></div><div class="summary-row"><span>Получено решений</span><span>${sent} из ${track().tasks.length}</span></div><div class="summary-row"><span>Завершено</span><span>${date(attempt.finishedAt)}</span></div></div><div class="completion-actions"><button class="primary-button" data-action="backup">Скачать свои решения</button><button class="secondary-button" data-action="resume">Посмотреть задания</button></div></main>`;
}
async function checkTeacherPassword(value) {
  const access = config.teacherAccess;
  if (!access || !/^[a-f0-9]{32}$/.test(access.salt) || !/^[a-f0-9]{64}$/.test(access.hash)) throw new Error('Вход для преподавателей пока не настроен.');
  const salt = Uint8Array.from(access.salt.match(/../g), byte => parseInt(byte, 16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(value), 'PBKDF2', false, ['deriveBits']);
  const derived = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: access.iterations }, key, 256);
  return Array.from(new Uint8Array(derived), byte => byte.toString(16).padStart(2, '0')).join('') === access.hash;
}
function renderTeacherLogin() {
  document.title = 'Вход для преподавателя - Креативика';
  root.innerHTML = `${header()}<main id="main" class="teacher-page teacher-login"><div class="eyebrow">Для преподавателя</div><h1>Вход в раздел</h1><p>Введите пароль, чтобы открыть раздел для преподавателей.</p><form id="teacher-login-form"><label class="field"><span>Пароль</span><input id="teacher-password" type="password" autocomplete="current-password" required maxlength="200" aria-describedby="teacher-login-error"></label><p class="form-error" id="teacher-login-error" role="alert" hidden></p><div class="teacher-login-actions"><button class="primary-button" type="submit">Войти</button><button class="secondary-button" type="button" data-action="back">Вернуться</button></div></form></main>`;
  const form = root.querySelector('#teacher-login-form');
  form.onsubmit = async event => {
    event.preventDefault();
    const input = form.querySelector('#teacher-password'), error = form.querySelector('#teacher-login-error'), button = form.querySelector('[type="submit"]');
    const value = input.value;
    error.hidden = true; button.disabled = true; button.textContent = 'Проверяем…';
    try {
      const valid = await checkTeacherPassword(value);
      if (!form.isConnected) return;
      if (!valid) { input.value = ''; input.setAttribute('aria-invalid', 'true'); input.focus(); throw new Error('Неверный пароль. Попробуйте ещё раз.'); }
      input.value = ''; teacherUnlocked = true; renderTeacher();
    } catch (message) {
      if (form.isConnected) { error.textContent = message.message || 'Не удалось проверить пароль. Обновите страницу.'; error.hidden = false; }
    } finally { button.disabled = false; button.textContent = 'Войти'; }
  };
}
function renderTeacher() {
  disposeEditor();
  if (!teacherUnlocked) return renderTeacherLogin();
  document.title = 'Работы участников - Креативика';
  root.innerHTML = `${header()}<main id="main" class="teacher-page"><div class="eyebrow">Для преподавателя</div><h1>Работы участников</h1><p>Решения собираются по ученикам и заданиям. Папка с исходниками и таблица доступны организатору через его аккаунт Google.</p><div class="teacher-links"><a class="primary-button" href="${e(config.folderUrl)}" target="_blank" rel="noopener">Открыть папку работ</a>${config.registryUrl ? `<a class="secondary-button" href="${e(config.registryUrl)}" target="_blank" rel="noopener">Открыть реестр</a>` : ''}</div>${!config.endpoint ? '<p class="backend-note">Приём работ пока не подключён. Страницы заданий, редактор и сохранение черновиков уже доступны. До начала олимпиады необходимо завершить подключение сервиса приёма.</p>' : '<p>После каждой подтверждённой отправки в реестре появляется запись. Повторные версии сохраняются отдельными файлами. Статус «Сдано» у ребёнка появляется только после ответа сервиса.</p>'}<p>Для смены уровня ребёнок выбирает другое направление перед началом работы. Основной вариант Scratch предназначен для GameDev Start и GameDev Middle, углублённый Python - для Python Pro и Python Developer.</p><button class="secondary-button" data-action="back">${attempt ? 'Вернуться к заданиям' : 'На страницу олимпиады'}</button></main>`;
}
root.addEventListener('click', async event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  event.preventDefault();
  try {
    if (action === 'teacher') { history.replaceState(null, '', '#teacher'); renderTeacher(); }
    if (action === 'back' || action === 'resume') { teacherUnlocked = false; if (attempt) { history.replaceState(null, '', '#task/' + (selectedTask + 1)); renderWorkspace(); } else { history.replaceState(null, '', '#'); renderLanding(); } }
    if (action === 'backup') await backup();
    if (action === 'finish') await finishOlympiad();
    if (action === 'menu') root.querySelector('.workspace').classList.add('menu-open');
    if (action === 'close-menu') root.querySelector('.workspace').classList.remove('menu-open');
    if (action === 'change-person') {
      const element = dialog('<h2>Другой участник</h2><p>Перед сменой участника скачай свои решения, если они ещё не отправлены. Вернуться к текущей попытке по одному имени будет нельзя.</p><div class="dialog-actions"><button class="secondary-button" data-close>Остаться</button><button class="primary-button" id="change-confirm">Ввести другого участника</button></div>');
      element.querySelector('#change-confirm').onclick = async () => { await saveChain.catch(() => {}); if (running) stopPython(); localStorage.removeItem('creitivika-olympiad-attempt'); attempt = undefined; drafts = {}; element.close(); history.replaceState(null, '', '#'); renderLanding(); };
    }
  } catch (error) { notify(error.message || 'Не удалось выполнить действие.'); }
});
document.querySelector('#image-dialog .close-dialog').onclick = () => document.querySelector('#image-dialog').close();
document.querySelector('#image-dialog').onclick = event => { if (event.target.tagName === 'DIALOG') event.target.close(); };
document.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && attempt && track().kind === 'python' && document.querySelector('#run-code')) { event.preventDefault(); runPython(); } });
window.addEventListener('beforeunload', event => { if (document.querySelector('#submit-task .spinner')) { event.preventDefault(); event.returnValue = ''; } });
try {
  const response = await fetch('./tasks.json'); if (!response.ok) throw new Error('Не удалось открыть задания. Обнови страницу.');
  tracks = (await response.json()).tracks;
  try { attempt = JSON.parse(localStorage.getItem('creitivika-olympiad-attempt') || 'null'); } catch { attempt = null; }
  if (attempt && !tracks.some(item => item.id === attempt.trackId)) attempt = null;
  if (attempt) { drafts = await getDrafts(attempt.id); selectedTask = Math.min(Math.max(0, Number(location.hash.match(/^#task\/(\d+)/)?.[1] || 1) - 1), track().tasks.length - 1); }
  if (location.hash === '#teacher') renderTeacher();
  else if (attempt?.finishedAt) renderCompletion();
  else if (attempt) renderWorkspace();
  else renderLanding();
} catch (error) { root.innerHTML = `<main class="completion"><h1>Не удалось открыть олимпиаду</h1><p>${e(error.message)}</p><button class="primary-button" onclick="location.reload()">Обновить страницу</button></main>`; }
