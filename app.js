const DRAFT_KEY = 'calendar-batch-drafts-v1';
const HISTORY_KEY = 'calendar-batch-history-v1';
const CLIENT_KEY = 'calendar-batch-client-id-v1';
const $ = (id) => document.getElementById(id);
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } };
let drafts = read(DRAFT_KEY);
let history = read(HISTORY_KEY);
let editing = null;
let publishing = false;
let loadingCalendars = false;
let activeTab = false;
let stale = false;
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.calendars.readonly',
];
const calendarNames = new Map([['primary', 'メインカレンダー']]);
let writableCalendars = [];
let accountCalendarId = '';
const snapshot = () => JSON.stringify([DRAFT_KEY, HISTORY_KEY, CLIENT_KEY].map(key => localStorage.getItem(key)));
let storageSnapshot = snapshot();

function ensureCurrent() {
  if (!activeTab || stale || snapshot() !== storageSnapshot) {
    stale = true;
    $('tab-status').textContent = '別のタブで変更されました。再読み込みしてから操作してください。';
    render();
    throw new Error('別のタブの変更を検知したため操作を停止しました。再読み込みしてください。');
  }
}

async function changeStoredData(action) {
  try { ensureCurrent(); if (!publishing) await action(); }
  catch (error) { $('publish-status').textContent = error.message; }
}

window.addEventListener('storage', event => {
  if (event.key === null || [DRAFT_KEY, HISTORY_KEY, CLIENT_KEY].includes(event.key)) {
    stale = true;
    $('tab-status').textContent = '別のタブで変更されました。再読み込みしてください。';
    render();
  }
});
const COLORS = ['', '#7986cb', '#33b679', '#8e24aa', '#e67c73', '#f6c026', '#f5511d', '#039be5', '#616161', '#3f51b5', '#0b8043', '#d50000'];
const PALETTE = [
  ['ココア', '#ac725e', '#795548'], ['フラミンゴ', '#d06b64', '#e67c73'],
  ['トマト', '#f83a22', '#d50000'], ['ミカン', '#fa573c', '#f4511e'],
  ['カボチャ', '#ff7537', '#ef6c00'], ['マンゴー', '#ffad46', '#f09300'],
  ['ユーカリ', '#42d692', '#009688'], ['バジル', '#16a765', '#0b8043'],
  ['ピスタチオ', '#7bd148', '#7cb342'], ['アボカド', '#b3dc6c', '#c0ca33'],
  ['レモン', '#fbe983', '#e4c441'], ['バナナ', '#fad165', '#f6bf26'],
  ['セージ', '#92e1c0', '#33b679'], ['ピーコック', '#9fe1e7', '#039be5'],
  ['コバルト', '#9fc6e7', '#4285f4'], ['ブルーベリー', '#4986e7', '#3f51b5'],
  ['ラベンダー', '#9a9cff', '#7986cb'], ['ライラック', '#b99aff', '#b39ddb'],
  ['グラファイト', '#c2c2c2', '#616161'], ['シラカバ', '#cabdbf', '#a79b8e'],
  ['ワイン', '#cca6ac', '#ad1457'], ['ローズ', '#f691b2', '#d81b60'],
  ['ブドウ', '#cd74e6', '#8e24aa'], ['アメジスト', '#a47ae2', '#9e69af'],
];
const paletteColor = id => PALETTE[Number(id) - 1];
const nearColor = (a, b) => [1, 3, 5].every(index =>
  Math.abs(parseInt(a.slice(index, index + 2), 16) - parseInt(b.slice(index, index + 2), 16)) <= 3);
const pad = number => String(number).padStart(2, '0');
const localDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

for (const part of ['start', 'end']) {
  for (const [unit, count] of [['hour', 24], ['minute', 60]]) {
    const select = $(`${part}-${unit}`);
    select.replaceChildren(...Array.from({ length: count }, (_, number) => {
      const option = document.createElement('option');
      option.value = pad(number);
      option.textContent = pad(number);
      return option;
    }));
  }
  for (const id of [`${part}-day`, `${part}-hour`, `${part}-minute`]) $(id).addEventListener('change', syncTimedFields);
}
function syncTimedFields() {
  for (const part of ['start', 'end']) {
    const day = $(`${part}-day`).value;
    $(part).value = day ? `${day}T${$(`${part}-hour`).value}:${$(`${part}-minute`).value}` : '';
  }
}
function setTimedFields(part, value) {
  $(`${part}-day`).value = value?.slice(0, 10) || '';
  $(`${part}-hour`).value = value?.slice(11, 13) || '00';
  $(`${part}-minute`).value = value?.slice(14, 16) || '00';
  syncTimedFields();
}
function defaultTimes(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + (now.getMinutes() || now.getSeconds() || now.getMilliseconds() ? 1 : 0));
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), start.getHours() + 1);
  setTimedFields('start', `${localDate(start)}T${pad(start.getHours())}:00`);
  setTimedFields('end', `${localDate(end)}T${pad(end.getHours())}:00`);
  $('start-date').value = localDate(now);
  $('end-date').value = localDate(now);
}
function setColor(value = '', labelId = '', fallbackName = '', paletteId = '') {
  $('color').value = value || '';
  $('event-label-id').value = paletteId ? '' : labelId || '';
  $('palette-id').value = paletteId || '';
  document.querySelectorAll('.color-choice').forEach(button => {
    button.setAttribute('aria-pressed', paletteId ? button.dataset.palette === paletteId
      : !button.dataset.palette && !value && !labelId ? 'true' : 'false');
  });
  $('color-summary').textContent = `色：${paletteColor(paletteId)?.[0] || fallbackName || $('color').selectedOptions?.[0]?.textContent || '標準色'}`;
}
function showColorChoices() {
  $('color-choices').replaceChildren();
  for (const [index, color] of [['', ['標準色', ''] ], ...PALETTE.map((entry, offset) => [String(offset + 1), entry])]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'color-choice';
    button.dataset.palette = index;
    button.setAttribute('aria-pressed', 'false');
    const swatch = document.createElement('span');
    swatch.className = index ? 'swatch' : 'swatch default';
    if (index) swatch.style.setProperty('--swatch', color[1]);
    button.append(swatch, document.createTextNode(color[0]));
    button.addEventListener('click', () => { setColor('', '', '', index); button.closest('details').open = false; });
    $('color-choices').append(button);
  }
  setColor($('color').value, $('event-label-id').value, '', $('palette-id').value);
}
showColorChoices();

function nextDate(date) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}
console.assert(nextDate('2024-02-29') === '2024-03-01', '終日予定の終了日変換');

function toggleAllDay() {
  const allDay = $('all-day').checked;
  $('timed-fields').hidden = allDay;
  $('all-day-fields').hidden = !allDay;
  const blocked = !activeTab || stale || publishing || loadingCalendars;
  for (const id of ['start', 'end']) $(id).disabled = allDay;
  for (const part of ['start', 'end']) for (const unit of ['day', 'hour', 'minute']) $(`${part}-${unit}`).disabled = blocked || allDay;
  for (const id of ['start-date', 'end-date']) { $(id).disabled = blocked || !allDay; $(id).required = allDay; }
  if (allDay) {
    if (!$('start-date').value) $('start-date').value = $('start').value.slice(0, 10);
    if (!$('end-date').value) $('end-date').value = $('end').value.slice(0, 10);
  }
}

$('all-day').addEventListener('change', toggleAllDay);

function save() {
  ensureCurrent();
  localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts));
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  storageSnapshot = snapshot();
  render();
}

function eventId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
}

function remember(item) {
  const { title, location, description, colorId, allDay, eventLabelId, labelName, labelColor, paletteId, calendarId, accountCalendarId } = item;
  history = [{ title, location, description, colorId, allDay, eventLabelId, labelName, labelColor, paletteId, labelCalendarId: calendarId, accountCalendarId }, ...history.filter(x =>
    x.title !== title || x.location !== location || x.description !== description || x.colorId !== colorId || x.eventLabelId !== eventLabelId || x.paletteId !== paletteId || x.labelCalendarId !== calendarId || x.allDay !== allDay
  )].slice(0, 30);
}

function setCalendarSelection(id, label = '') {
  const select = $('calendar');
  const calendarId = id || 'primary';
  if (![...select.options].some(option => option.value === calendarId)) {
    const option = document.createElement('option');
    option.value = calendarId;
    option.textContent = label || '登録先を再確認してください';
    select.append(option);
  }
  select.value = calendarId;
}

function showCalendarOptions(selected = $('calendar').value || 'primary', fallbackLabel = '') {
  const entries = writableCalendars.length ? writableCalendars : [{ id: 'primary', label: 'メインカレンダー' }];
  $('calendar').replaceChildren(...entries.map(calendar => {
    const option = document.createElement('option');
    option.value = calendar.id;
    option.textContent = calendar.label;
    return option;
  }));
  setCalendarSelection(selected, fallbackLabel);
}

function line(label, value) {
  const span = document.createElement('span');
  span.textContent = `${label}${value}`;
  return span;
}

function itemNode(item, kind) {
  const article = document.createElement('article');
  article.className = 'item';
  const content = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'item-title';
  if (paletteColor(item.paletteId) || item.labelColor || item.colorId && COLORS[Number(item.colorId)]) {
    const dot = document.createElement('span');
    dot.className = 'color-dot';
    dot.style.backgroundColor = paletteColor(item.paletteId)?.[1] || item.labelColor || COLORS[Number(item.colorId)];
    title.append(dot);
  }
  title.append(document.createTextNode(item.title));
  content.append(title);
  const meta = document.createElement('div');
  meta.className = 'item-meta';
  if (kind === 'draft') {
    const format = s => new Intl.DateTimeFormat('ja-JP', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s));
    meta.append(line('', item.allDay ? `${item.startDate} 〜 ${item.endDate}（終日）` : `${format(item.start)} 〜 ${format(item.end)}`));
    const currentName = !item.accountCalendarId || item.accountCalendarId === accountCalendarId
      ? calendarNames.get(item.calendarId || 'primary') : '';
    meta.append(line('\n登録先: ', item.calendarName || currentName || '確認が必要なカレンダー'));
  }
  if (item.location) meta.append(line(meta.textContent ? '\n' : '', item.location));
  if (item.description) meta.append(line(meta.textContent ? '\n' : '', item.description));
  content.append(meta);
  const actions = document.createElement('div');
  actions.className = 'item-actions';
  const action = (label, handler, danger = false) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (danger) button.className = 'danger';
    button.disabled = publishing;
    button.addEventListener('click', handler);
    actions.append(button);
  };
  if (kind === 'draft') {
    action('編集', () => edit(item));
    action('削除', () => changeStoredData(() => { drafts = drafts.filter(x => x.id !== item.id); save(); }), true);
  } else {
    action('履歴を削除', () => changeStoredData(() => { history = history.filter(x => x !== item); save(); }), true);
    action('再利用', () => {
      editing = null;
      $('event-form').reset();
      $('title').value = item.title;
      $('location').value = item.location;
      $('description').value = item.description;
      defaultTimes();
      setCalendarSelection('primary');
      showColorChoices();
      const reusableLabel = item.labelCalendarId === 'primary' && (!accountCalendarId || item.accountCalendarId === accountCalendarId);
      setColor(item.colorId, reusableLabel ? item.eventLabelId : '', reusableLabel ? item.labelName : '', item.paletteId);
      $('all-day').checked = !!item.allDay;
      toggleAllDay();
      $('save-button').textContent = '下書きに追加';
      $('cancel-edit').hidden = true;
      $('form-error').hidden = true;
      $('history-dialog').close();
      $('title').focus();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
  article.append(content, actions);
  return article;
}

$('show-history').addEventListener('click', () => $('history-dialog').showModal());

function render() {
  $('draft-count').textContent = drafts.length;
  $('drafts').replaceChildren(...(drafts.length ? drafts.map(x => itemNode(x, 'draft')) : [empty('まだ予定がありません。上のフォームから追加してください。')]));
  $('history').replaceChildren(...(history.length ? history.map(x => itemNode(x, 'history')) : [empty('入力した予定がここに表示されます。')]));
  const blocked = !activeTab || stale || publishing || loadingCalendars;
  document.querySelectorAll('#event-form input, #event-form textarea, #event-form select, #event-form button, .item button, #client-id, #clear-data, #load-calendars').forEach(element => { element.disabled = blocked; });
  toggleAllDay();
  $('publish').disabled = !drafts.length || blocked;
}

function empty(message) {
  const p = document.createElement('p');
  p.className = 'empty';
  p.textContent = message;
  return p;
}

function edit(item) {
  editing = item.id;
  for (const key of ['title', 'location', 'description']) $(key).value = item[key] || '';
  for (const part of ['start', 'end']) setTimedFields(part, item[part]);
  $('start-date').value = item.startDate || '';
  $('end-date').value = item.endDate || '';
  setCalendarSelection(item.calendarId || 'primary', item.calendarName);
  showColorChoices();
  setColor(item.colorId, item.eventLabelId, item.labelName, item.paletteId);
  $('all-day').checked = !!item.allDay;
  toggleAllDay();
  $('save-button').textContent = '変更を保存';
  $('cancel-edit').hidden = false;
  $('form-error').hidden = true;
  $('title').focus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function resetForm() {
  editing = null;
  $('event-form').reset();
  defaultTimes();
  setCalendarSelection('primary');
  showColorChoices();
  setColor('');
  toggleAllDay();
  $('save-button').textContent = '下書きに追加';
  $('cancel-edit').hidden = true;
  $('form-error').hidden = true;
}

$('event-form').addEventListener('submit', event => {
  event.preventDefault();
  if (publishing || loadingCalendars || !activeTab || stale) return;
  try { ensureCurrent(); } catch (error) { $('publish-status').textContent = error.message; return; }
  const item = Object.fromEntries(new FormData(event.currentTarget));
  item.allDay = $('all-day').checked;
  item.title = item.title.trim();
  item.location = item.location.trim();
  item.description = item.description.trim();
  syncTimedFields();
  item.start = $('start').value;
  item.end = $('end').value;
  const previousLabel = drafts.find(x => x.id === editing);
  item.labelName = previousLabel?.eventLabelId === item.eventLabelId ? previousLabel?.labelName || '' : '';
  item.labelColor = previousLabel?.eventLabelId === item.eventLabelId ? previousLabel?.labelColor || '' : '';
  if (item.paletteId && !paletteColor(item.paletteId)) {
    $('form-error').textContent = '色を選び直してください。';
    $('form-error').hidden = false;
    return;
  }
  item.calendarId = item.calendarId || 'primary';
  item.calendarName = calendarNames.get(item.calendarId) || drafts.find(x => x.id === editing)?.calendarName || '';
  const previousDraft = drafts.find(x => x.id === editing);
  item.accountCalendarId = previousDraft && (previousDraft.calendarId || 'primary') === item.calendarId
    ? previousDraft.accountCalendarId || '' : accountCalendarId;
  const invalidDate = item.allDay
    ? !item.startDate || !item.endDate || item.endDate < item.startDate
    : !item.start || !item.end || !Number.isFinite(new Date(item.start).getTime()) || !Number.isFinite(new Date(item.end).getTime()) || new Date(item.end) <= new Date(item.start);
  if (!item.title || invalidDate) {
    $('form-error').textContent = '予定名と日時を確認してください。終了は開始より後にしてください。';
    $('form-error').hidden = false;
    return;
  }
  if (editing) {
    const previous = drafts.find(x => x.id === editing);
    if (!previous) return resetForm();
    Object.assign(previous, item);
  } else {
    drafts.push({ ...item, id: eventId() });
  }
  remember(item);
  save();
  resetForm();
});

$('cancel-edit').addEventListener('click', resetForm);
$('client-id').value = localStorage.getItem(CLIENT_KEY) || '';
$('client-id').addEventListener('change', e => changeStoredData(() => {
  localStorage.setItem(CLIENT_KEY, e.target.value.trim());
  storageSnapshot = snapshot();
}));
$('reload-tab').addEventListener('click', () => window.location.reload());
$('clear-data').addEventListener('click', () => changeStoredData(() => {
  if (!window.confirm('このブラウザの下書き・履歴・クライアント ID を消去します。Google カレンダーの予定は削除されません。よろしいですか？')) return;
  ensureCurrent();
  for (const key of [DRAFT_KEY, HISTORY_KEY, CLIENT_KEY]) localStorage.removeItem(key);
  drafts = []; history = [];
  storageSnapshot = snapshot();
  $('client-id').value = '';
  resetForm(); render();
  $('publish-status').textContent = 'このブラウザの下書き・履歴・設定を消去しました。';
}));

function accessToken(clientId) {
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES.join(' '),
      include_granted_scopes: false,
      callback: response => response.access_token && google.accounts.oauth2.hasGrantedAllScopes(response, ...SCOPES)
        ? resolve(response.access_token) : reject(new Error(response.error || 'カレンダーへのアクセス許可が必要です')),
      error_callback: error => reject(new Error(error.type || '認証画面を開けませんでした')),
    });
    client.requestAccessToken();
  });
}

async function listWritableCalendars(token) {
  const all = [];
  const usedTokens = new Set();
  let pageToken = '';
  do {
    const query = new URLSearchParams({ maxResults: '250', showHidden: 'true' });
    if (pageToken) query.set('pageToken', pageToken);
    const response = await fetch(`https://www.googleapis.com/calendar/v3/users/me/calendarList?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`カレンダー一覧を取得できませんでした（HTTP ${response.status}）。`);
    const result = await response.json();
    all.push(...(result.items || []));
    pageToken = result.nextPageToken || '';
    if (pageToken && usedTokens.has(pageToken)) throw new Error('カレンダー一覧の取得が繰り返されたため停止しました。');
    if (pageToken) usedTokens.add(pageToken);
  } while (pageToken);
  const primary = all.find(calendar => calendar.primary);
  if (!primary?.id) throw new Error('認証したアカウントのメインカレンダーを確認できませんでした。');
  const writable = all.filter(calendar => ['owner', 'writer', 'writerWithoutPrivateAccess'].includes(calendar.accessRole));
  return { accountId: primary.id, calendars: writable.map(calendar => ({
    id: calendar.primary ? 'primary' : calendar.id,
    label: calendar.summaryOverride || calendar.summary || calendar.id,
  })) };
}

async function getCalendarLabels(calendarId, token) {
  const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`登録先の色 ID を照合できませんでした（HTTP ${response.status}）。`);
  const calendar = await response.json();
  return (calendar.labelProperties?.eventLabels || []).filter(label =>
    typeof label.id === 'string' && /^#[0-9a-fA-F]{6}$/.test(label.backgroundColor));
}

$('load-calendars').addEventListener('click', async () => {
  if (!activeTab || stale || publishing || loadingCalendars) return;
  try {
    ensureCurrent();
    const clientId = $('client-id').value.trim();
    if (!clientId) throw new Error('先に「Google 連携の設定」で OAuth クライアント ID を入力してください。');
    if (!window.google?.accounts?.oauth2) throw new Error('Google の認証ライブラリを読み込めませんでした。');
    loadingCalendars = true;
    $('calendar-status').textContent = 'Google のカレンダー一覧を取得中…';
    render();
    const token = await accessToken(clientId);
    ensureCurrent();
    const result = await listWritableCalendars(token);
    ensureCurrent();
    const selected = $('calendar').value;
    writableCalendars = result.calendars;
    accountCalendarId = result.accountId;
    calendarNames.clear();
    for (const calendar of writableCalendars) calendarNames.set(calendar.id, calendar.label);
    showCalendarOptions(selected, drafts.find(item => item.calendarId === selected)?.calendarName);
    $('calendar-status').textContent = `${writableCalendars.length} 件の書き込み可能なカレンダーを読み込みました。`;
  } catch (error) {
    $('calendar-status').textContent = error.message;
  } finally {
    loadingCalendars = false;
    render();
  }
});

async function insertEvent(item, token, resolvedLabelId = '') {
  const calendarPath = encodeURIComponent(item.calendarId || 'primary');
  const labelId = item.paletteId ? resolvedLabelId : item.eventLabelId;
  if (item.paletteId && !labelId) throw new Error('選択した色の登録用 ID がありません。下書きを保持します。');
  const payload = {
    id: item.id, summary: item.title, location: item.location, description: item.description,
    ...(labelId ? { eventLabelId: labelId } : item.colorId ? { colorId: item.colorId } : {}),
    start: item.allDay ? { date: item.startDate } : { dateTime: new Date(item.start).toISOString() },
    end: item.allDay ? { date: nextDate(item.endDate) } : { dateTime: new Date(item.end).toISOString() },
  };
  const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/${calendarPath}/events`;
  const response = await fetch(`${eventUrl}${labelId ? '?eventLabelVersion=1' : ''}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  // A previous response may have been lost after Google created the event.
  if (response.ok) return;
  if (response.status === 409) {
    const existingResponse = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calendarPath}/events/${encodeURIComponent(item.id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!existingResponse.ok) throw new Error(`既存の予定を確認できませんでした（HTTP ${existingResponse.status}）。下書きを保持します。`);
    const existing = await existingResponse.json();
    const sameTime = (actual, expected) => expected.date
      ? actual?.date === expected.date && !actual.dateTime
      : !actual?.date && Date.parse(actual?.dateTime) === Date.parse(expected.dateTime);
    const sameContent = ['summary', 'location', 'description', labelId ? 'eventLabelId' : 'colorId'].every(key => (existing[key] || '') === (payload[key] || ''));
    if (existing.id === payload.id && existing.status !== 'cancelled' && sameContent && sameTime(existing.start, payload.start) && sameTime(existing.end, payload.end)) return;
    throw new Error('同じ ID の予定が Google に存在しますが、内容が異なります。Google カレンダーで内容を確認してください。下書きは保持しています。');
  }
  const body = await response.json().catch(() => ({}));
  const reason = body.error?.errors?.[0]?.reason;
  throw new Error(`HTTP ${response.status}: ${body.error?.message || response.statusText}${reason ? ` (${reason})` : ''}`);
}

$('publish').addEventListener('click', async () => {
  if (publishing || loadingCalendars || !activeTab || stale) return;
  try { ensureCurrent(); } catch (error) { $('publish-status').textContent = error.message; return; }
  const clientId = $('client-id').value.trim();
  if (!clientId) {
    $('publish-status').textContent = '先に「Google 連携の設定」で OAuth クライアント ID を入力してください。';
    $('client-id').focus();
    return;
  }
  if (!window.google?.accounts?.oauth2) {
    $('publish-status').textContent = 'Google の認証ライブラリを読み込めませんでした。通信状態を確認してください。';
    return;
  }
  localStorage.setItem(CLIENT_KEY, clientId);
  storageSnapshot = snapshot();
  publishing = true;
  render();
  const total = drafts.length;
  let completed = 0;
  let failed = 0;
  let firstError = '';
  try {
    const token = await accessToken(clientId);
    ensureCurrent();
    $('publish-status').textContent = '登録先カレンダーの権限を確認中…';
    const result = await listWritableCalendars(token);
    ensureCurrent();
    const writableIds = new Set(result.calendars.map(calendar => calendar.id));
    for (const item of drafts) {
      if (!writableIds.has(item.calendarId || 'primary')) throw new Error(`「${item.title}」の登録先に書き込み権限がありません。カレンダー一覧を読み込み、登録先を選び直してください。`);
      if (item.accountCalendarId && item.accountCalendarId !== result.accountId) throw new Error(`「${item.title}」は別の Google アカウントで作成された下書きです。元のアカウントを選んでください。`);
    }
    const labelsByCalendar = new Map();
    for (const calendarId of new Set(drafts.filter(item => item.paletteId || item.eventLabelId).map(item => item.calendarId || 'primary'))) {
      labelsByCalendar.set(calendarId, await getCalendarLabels(calendarId, token));
      ensureCurrent();
    }
    const resolvedLabels = new Map();
    for (const item of drafts) {
      const labels = labelsByCalendar.get(item.calendarId || 'primary') || [];
      if (item.paletteId) {
        const palette = paletteColor(item.paletteId);
        if (!palette) throw new Error(`「${item.title}」の色番号が不正です。色を選び直してください。`);
        const label = labels.find(entry => nearColor(entry.backgroundColor, palette[1]))
          || labels.find(entry => nearColor(entry.backgroundColor, palette[2]));
        if (!label) throw new Error(`「${item.title}」の「${palette[0]}」に対応する予定ラベルが登録先にありません。同色の予定ラベルを作成するか、別の色を選んでください。`);
        resolvedLabels.set(item.id, label.id);
      } else if (item.eventLabelId && !labels.some(label => label.id === item.eventLabelId)) {
        throw new Error(`「${item.title}」の色が登録先カレンダーにありません。色を選び直してください。`);
      }
    }
    if (drafts.some(item => !item.accountCalendarId)) {
      if (!window.confirm(`保存済みの下書きを、現在の Google アカウント（${result.accountId}）の選択したカレンダーに登録しますか？`)) {
        throw new Error('登録を中止しました。下書きは保持しています。');
      }
      for (const item of drafts) item.accountCalendarId ||= result.accountId;
      save();
    }
    writableCalendars = result.calendars;
    accountCalendarId = result.accountId;
    calendarNames.clear();
    for (const calendar of writableCalendars) calendarNames.set(calendar.id, calendar.label);
    showCalendarOptions($('calendar').value, drafts.find(item => item.calendarId === $('calendar').value)?.calendarName);
    for (const item of [...drafts]) {
      ensureCurrent();
      $('publish-status').textContent = `${completed + failed + 1} / ${total} 件を登録中…`;
      try {
        await insertEvent(item, token, resolvedLabels.get(item.id));
        drafts = drafts.filter(x => x.id !== item.id);
        completed++;
        save();
      } catch (error) {
        failed++;
        if (!firstError) firstError = error.message;
        console.error('Calendar insert failed:', error);
      }
    }
    $('publish-status').textContent = failed
      ? `${completed} 件登録しました。${failed} 件は登録できず、下書きに残しました。原因：${firstError}`
      : `${completed} 件を Google カレンダーに登録しました。`;
  } catch (error) {
    $('publish-status').textContent = `登録を開始できませんでした：${error.message}`;
  } finally {
    publishing = false;
    render();
  }
});

defaultTimes();
render();
// Keep one tab as the writer for its lifetime, including the Google consent flow.
// Other tabs must reload after the writer is closed. Browsers without Web Locks fail closed.
if (navigator.locks) {
  navigator.locks.request('calendar-batch-writer-v1', { ifAvailable: true }, async lock => {
    if (!lock) { $('tab-status').textContent = '別のタブでアプリが開いています。そのタブを閉じてから再読み込みしてください。'; return; }
    if (snapshot() !== storageSnapshot || stale) { $('tab-status').textContent = '保存データが更新されています。再読み込みしてください。'; return; }
    activeTab = true;
    $('tab-status').textContent = '';
    render();
    await new Promise(() => {});
  }).catch(() => { $('tab-status').textContent = 'タブの排他制御を開始できませんでした。再読み込みしてください。'; });
} else {
  $('tab-status').textContent = 'このブラウザでは安全な保存に必要な機能が使えません。最新版の Chrome・Edge・Safari を HTTPS または localhost で使用してください。';
}
