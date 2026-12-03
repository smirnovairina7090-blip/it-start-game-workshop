/**
 * Креативика. Приём олимпиадных работ с GitHub Pages.
 * Веб-приложение выполняется от имени организатора. Папки и таблица остаются закрытыми.
 * Разрешён только приём работ в заданную папку; чтения чужих работ и удаления здесь нет.
 */
const SETTINGS = Object.freeze({
  folderId: '1S-bUbDKcV40K5cjZzij1vUexwa4Tnqoz',
  spreadsheetId: '16ulgp4Wjg6NH2il1YXVLzAe9urhOmSd0j-00_CSQam8',
  allowedOrigin: 'https://smirnovairina7090-blip.github.io',
  maxFileBytes: 8 * 1024 * 1024,
  maxCodeLength: 500000
});
const TRACKS = {
  'it-start': { title: 'IT Start', kind: 'scratch', tasks: {
    'it-start-1': ['1', 'Снежинка для окна'], 'it-start-2': ['2', 'Флажки для ярмарки'],
    'it-start-3': ['3', 'Звезда просыпается'], 'it-start-4': ['4', 'Морозный цветок'],
    'it-start-5': ['5', 'Серпантин для праздника']
  } },
  'scratch': { title: 'GameDev Start / Middle', kind: 'scratch', tasks: {
    'scratch-1': ['1', 'Когда загорается площадь'], 'scratch-2': ['2', 'Пульт для главной ёлки'],
    'scratch-3': ['3', 'Гирлянда с секретом'], 'scratch-4': ['4', 'Морозное дерево для открытки'],
    'scratch-5': ['5', 'Ёлка из бантиков']
  } },
  'python-start': { title: 'Python Start', kind: 'python', tasks: {
    'python-start-1': ['1', 'Сани для гостей'], 'python-start-2': ['2', 'Цветные секции гирлянды'],
    'python-start-3': ['3', 'Когда привезут звезду'], 'python-start-4': ['4', 'Яркий кадр'],
    'python-start-5': ['5', 'Покупки по новогоднему списку']
  } },
  'python-pro': { title: 'Python Pro / Developer', kind: 'python', tasks: {
    'python-pro-1': ['1', 'Сладкие новогодние наборы'], 'python-pro-2': ['2', 'Перепутанные бирки'],
    'python-pro-3': ['3', 'Запас подарков для курьера'], 'python-pro-4-1': ['4.1', 'Разноцветная гирлянда'],
    'python-pro-4-2': ['4.2', 'Гирлянда для праздничного фото'], 'python-pro-5': ['5', 'Украшения для общей ёлки']
  } }
};

/** Запустить один раз из редактора, чтобы проверить подключения. */
function setup() {
  const folder = DriveApp.getFolderById(SETTINGS.folderId);
  const book = SpreadsheetApp.openById(SETTINGS.spreadsheetId);
  if (!book.getSheetByName('Работы') || !book.getSheetByName('Участники')) throw new Error('В реестре должны быть вкладки «Работы» и «Участники».');
  console.log('Готово. Папка: ' + folder.getName() + '. Реестр: ' + book.getName());
}

function doGet(event) {
  const params = event.parameter || {};
  let result;
  try {
    if (params.action === 'health') result = { success: true, service: 'creitivika-olympiad', version: 1 };
    else if (params.action === 'receipt') {
      validateId_(params.participantId); validateToken_(params.token); validateId_(params.requestId);
      const participant = readParticipant_(params.participantId);
      if (!participant || participant.tokenHash !== hash_(params.token)) result = { success: true, found: false };
      else {
        const receipt = (participant.receipts || []).find(item => item.receiptId === params.requestId);
        result = receipt ? Object.assign({ success: true, found: true, requestId: params.requestId }, receipt) : { success: true, found: false };
      }
    } else result = { success: false, message: 'Неизвестный запрос.' };
  } catch (error) { result = { success: false, message: publicError_(error) }; }
  const json = JSON.stringify(result);
  if (params.callback && /^_olympiad_[a-f0-9]{32}$/.test(params.callback)) return ContentService.createTextOutput(params.callback + '(' + json + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function doPost(event) {
  let payload = {}, result;
  const lock = LockService.getScriptLock();
  try {
    if (!event.parameter || typeof event.parameter.payload !== 'string' || event.parameter.payload.length > 12 * 1024 * 1024) fail_('Некорректный размер отправки.');
    payload = JSON.parse(event.parameter.payload);
    if (payload.origin !== SETTINGS.allowedOrigin) fail_('Отправка доступна только со страницы олимпиады.');
    validateId_(payload.participantId); validateId_(payload.requestId); validateToken_(payload.token);
    if (payload.action !== 'submit' && payload.action !== 'finish') fail_('Неизвестное действие.');
    if (!lock.tryLock(25000)) fail_('Сейчас поступает много работ. Подожди немного и повтори отправку.');
    let participant = readParticipant_(payload.participantId);
    if (participant && participant.tokenHash !== hash_(payload.token)) fail_('Эта попытка принадлежит другому участнику.');
    const previous = participant && (participant.receipts || []).find(item => item.receiptId === payload.requestId);
    if (previous) result = Object.assign({ success: true }, previous);
    else if (payload.action === 'finish') result = finish_(payload, participant);
    else {
      const track = TRACKS[payload.trackId];
      if (!track || !Object.prototype.hasOwnProperty.call(track.tasks, payload.taskId)) fail_('Не удалось определить задание.');
      const name = text_(payload.name, 2, 100, 'имя'), group = text_(payload.group, 1, 80, 'группу');
      if (participant && (participant.trackId !== payload.trackId || participant.name !== name || participant.group !== group)) fail_('Данные участника не совпадают с началом попытки.');
      if (participant && participant.finishedAt) fail_('Олимпиада уже завершена.');
      const validated = validateSolution_(payload, track);
      if (!participant) {
        const trackFolder = childFolder_(DriveApp.getFolderById(SETTINGS.folderId), track.title);
        const groupFolder = childFolder_(trackFolder, safeName_(group));
        const folder = childFolder_(groupFolder, safeName_(name) + ' [' + payload.participantId.slice(0, 8) + ']');
        const book = SpreadsheetApp.openById(SETTINGS.spreadsheetId);
        const sheet = book.getSheetByName('Участники');
        participant = { id: payload.participantId, tokenHash: hash_(payload.token), name, group, trackId: payload.trackId, folderId: folder.getId(), createdAt: new Date().toISOString(), row: sheet.getLastRow() + 1, receipts: [], tasks: {} };
        sheet.appendRow([participant.id, cell_(name), cell_(group), track.title, new Date(participant.createdAt), '', folder.getUrl()]);
        sheet.getRange(participant.row, 5).setNumberFormat('dd.MM.yyyy HH:mm:ss');
        saveParticipant_(participant);
      }
      result = storeSolution_(payload, participant, track, validated);
    }
  } catch (error) {
    console.error(String(error && error.message || error));
    result = { success: false, message: publicError_(error) };
  } finally { if (lock.hasLock()) lock.releaseLock(); }
  result.channel = 'creitivika-olympiad'; result.requestId = payload.requestId || '';
  const json = JSON.stringify(result).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return HtmlService.createHtmlOutput('<!doctype html><meta charset="utf-8"><p>' + (result.success ? 'Работа получена. Можно вернуться к заданию.' : 'Отправка не завершена. Вернись к заданию.') + '</p><script>window.top.postMessage(' + json + ',' + JSON.stringify(SETTINGS.allowedOrigin) + ');</script>').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function validateSolution_(payload, track) {
  let link = '';
  if (payload.projectUrl) {
    if (typeof payload.projectUrl !== 'string' || !/^https:\/\/scratch\.mit\.edu\/projects\/\d+\/?$/.test(payload.projectUrl)) fail_('Некорректная ссылка Scratch.');
    link = payload.projectUrl;
  }
  if (track.kind === 'python') {
    if (typeof payload.code !== 'string' || payload.code.trim().length < 1 || payload.code.length > SETTINGS.maxCodeLength || payload.code.includes('\0')) fail_('Прикрепи исходный код Python размером до 500 КБ.');
    return { code: payload.code, link: '', files: [] };
  }
  if (!Array.isArray(payload.files) || payload.files.length !== 1) fail_('Прикрепи один файл .sb3 с решением.');
  const file = payload.files[0];
  if (!file || typeof file.name !== 'string' || !/\.sb3$/i.test(file.name) || typeof file.data !== 'string' || file.data.length > Math.ceil(SETTINGS.maxFileBytes * 4 / 3) + 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(file.data)) fail_('Нужен файл .sb3 размером до 8 МБ.');
  const bytes = Utilities.base64Decode(file.data);
  if (bytes.length < 10 || bytes.length > SETTINGS.maxFileBytes || bytes[0] !== 80 || bytes[1] !== 75) fail_('Файл не похож на проект Scratch. Сохрани .sb3 заново.');
  return { link, files: [{ name: safeName_(file.name).slice(0, 120), bytes }] };
}

function storeSolution_(payload, participant, track, solution) {
  const task = track.tasks[payload.taskId], now = new Date();
  const folder = childFolder_(DriveApp.getFolderById(participant.folderId), 'Задание ' + task[0]);
  const suffix = payload.requestId.slice(0, 8), saved = [];
  if (track.kind === 'python') saved.push(createFileOnce_(folder, 'task_' + task[0] + '_' + suffix + '.py', solution.code, 'text/x-python'));
  for (const file of solution.files) saved.push(createFileOnce_(folder, 'task_' + task[0] + '_' + suffix + '.sb3', file.bytes, 'application/octet-stream'));
  if (solution.link) createFileOnce_(folder, 'link_' + suffix + '.txt', solution.link + '\n', 'text/plain');
  const sheet = SpreadsheetApp.openById(SETTINGS.spreadsheetId).getSheetByName('Работы');
  const duplicate = sheet.getLastRow() > 1 && sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).createTextFinder(payload.requestId).matchEntireCell(true).findNext();
  if (!duplicate) {
    sheet.appendRow([payload.requestId, now, cell_(participant.name), cell_(participant.group), track.title, task[0], task[1], saved.map(file => file.getUrl()).join('\n'), solution.link, 'Получено', '', '']);
    sheet.getRange(sheet.getLastRow(), 2).setNumberFormat('dd.MM.yyyy HH:mm:ss');
  }
  const receipt = { receiptId: payload.requestId, timestamp: now.toISOString(), taskId: payload.taskId };
  participant.tasks[payload.taskId] = receipt;
  addReceipt_(participant, receipt); saveParticipant_(participant);
  return Object.assign({ success: true }, receipt);
}

function finish_(payload, participant) {
  if (!participant || !Object.keys(participant.tasks || {}).length) fail_('Сначала отправь хотя бы одно решение.');
  const now = participant.finishedAt || new Date().toISOString();
  participant.finishedAt = now;
  const sheet = SpreadsheetApp.openById(SETTINGS.spreadsheetId).getSheetByName('Участники');
  const match = sheet.getLastRow() > 1 && sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).createTextFinder(participant.id).matchEntireCell(true).findNext();
  if (!match) fail_('Не найдена запись участника. Сообщи преподавателю.');
  sheet.getRange(match.getRow(), 6).setValue(new Date(now)).setNumberFormat('dd.MM.yyyy HH:mm:ss');
  const receipt = { receiptId: payload.requestId, timestamp: now, finished: true };
  addReceipt_(participant, receipt); saveParticipant_(participant);
  return Object.assign({ success: true }, receipt);
}
function addReceipt_(participant, receipt) { participant.receipts = (participant.receipts || []).concat([receipt]).slice(-20); }
function createFileOnce_(folder, name, data, mime) {
  const existing = folder.getFilesByName(name);
  return existing.hasNext() ? existing.next() : folder.createFile(Utilities.newBlob(data, mime, name));
}
function childFolder_(parent, name) { const folders = parent.getFoldersByName(name); return folders.hasNext() ? folders.next() : parent.createFolder(name); }
function readParticipant_(id) { const value = PropertiesService.getScriptProperties().getProperty('participant:' + id); return value ? JSON.parse(value) : null; }
function saveParticipant_(participant) { PropertiesService.getScriptProperties().setProperty('participant:' + participant.id, JSON.stringify(participant)); }
function hash_(token) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8)); }
function validateId_(id) { if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) fail_('Некорректный номер попытки.'); }
function validateToken_(token) { if (typeof token !== 'string' || !/^[a-f0-9-]{72}$/.test(token)) fail_('Не удалось подтвердить попытку.'); }
function text_(value, minimum, maximum, label) { if (typeof value !== 'string') fail_('Укажи ' + label + '.'); const clean = value.trim().replace(/\s+/g, ' '); if (clean.length < minimum || clean.length > maximum || /[\x00-\x1f]/.test(clean)) fail_('Проверь ' + label + '.'); return clean; }
function cell_(value) { return /^[=+\-@]/.test(value) ? "'" + value : value; }
function safeName_(value) { return String(value).replace(/[\\/\x00-\x1f]/g, '_').slice(0, 100); }
function fail_(message) { const error = new Error(message); error.isPublic = true; throw error; }
function publicError_(error) { return error && error.isPublic ? error.message : 'Не удалось сохранить работу. Попробуй ещё раз: черновик остаётся в браузере.'; }
