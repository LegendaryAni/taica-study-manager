export const CATEGORY_LABELS = {
  study: '課業',
  exam: '考試',
  personal: '個人事項',
};

const STORAGE_KEY = 'study-manager.tasks.v1';
const DAY_MS = 24 * 60 * 60 * 1000;

let tasks = loadTasks();
let filter = 'all';
let editingId = null;
let lastDeleted = null;
let toastTimer = null;

const els = {
  form: document.getElementById('task-form'),
  title: document.getElementById('task-title'),
  due: document.getElementById('task-due'),
  category: document.getElementById('task-category'),
  list: document.getElementById('task-list'),
  empty: document.getElementById('empty-state'),
  filters: document.querySelectorAll('.chip[data-filter]'),
  percent: document.getElementById('progress-percent'),
  bar: document.getElementById('progress-bar'),
  fill: document.getElementById('progress-fill'),
  detail: document.getElementById('progress-detail'),
  stats: document.getElementById('category-stats'),
  toast: document.getElementById('toast'),
  toastText: document.getElementById('toast-text'),
  toastUndo: document.getElementById('toast-undo'),
};

export function todayString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDate(value) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function daysUntil(due, today = todayString()) {
  return Math.round((parseDate(due) - parseDate(today)) / DAY_MS);
}

export function describeDue(due) {
  const days = daysUntil(due);
  const [, m, d] = due.split('-').map(Number);
  const date = `${m}/${d}`;
  if (days < 0) return { text: `${date}・已逾期 ${-days} 天`, level: 'overdue' };
  if (days === 0) return { text: `${date}・今天截止`, level: 'soon' };
  if (days <= 2) return { text: `${date}・剩 ${days} 天`, level: 'soon' };
  return { text: `${date}・剩 ${days} 天`, level: 'normal' };
}

function loadTasks() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(data) ? data.filter(isValidTask) : [];
  } catch {
    return [];
  }
}

function isValidTask(task) {
  return task && typeof task.id === 'string' && typeof task.title === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(task.due) && task.category in CATEGORY_LABELS;
}

function saveTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function addTasks(list) {
  const created = list.map((item) => ({
    id: newId(),
    title: item.title.trim().slice(0, 80),
    due: item.due,
    category: item.category in CATEGORY_LABELS ? item.category : 'study',
    done: false,
    createdAt: Date.now(),
  })).filter((task) => task.title && isValidTask(task));
  tasks.push(...created);
  saveTasks();
  render();
  return created.length;
}

function updateTask(id, changes) {
  tasks = tasks.map((task) => (task.id === id ? { ...task, ...changes } : task));
  saveTasks();
  render();
}

function deleteTask(id) {
  const index = tasks.findIndex((task) => task.id === id);
  if (index === -1) return;
  lastDeleted = { task: tasks[index], index };
  tasks.splice(index, 1);
  if (editingId === id) editingId = null;
  saveTasks();
  render();
  showToast(`已刪除「${lastDeleted.task.title}」`, true);
}

function undoDelete() {
  if (!lastDeleted) return;
  tasks.splice(lastDeleted.index, 0, lastDeleted.task);
  lastDeleted = null;
  saveTasks();
  render();
  hideToast();
}

export function showToast(text, withUndo = false) {
  clearTimeout(toastTimer);
  els.toastText.textContent = text;
  els.toastUndo.hidden = !withUndo;
  els.toast.hidden = false;
  toastTimer = setTimeout(hideToast, 5000);
}

function hideToast() {
  els.toast.hidden = true;
}

function sortTasks(list) {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.due !== b.due) return a.due < b.due ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function categorySelect(value) {
  const select = el('select');
  select.setAttribute('aria-label', '分類');
  for (const [key, label] of Object.entries(CATEGORY_LABELS)) {
    const option = el('option', null, label);
    option.value = key;
    option.selected = key === value;
    select.append(option);
  }
  return select;
}

function renderEditRow(task) {
  const item = el('li', 'task');
  const form = el('form', 'task-edit');
  const title = el('input');
  title.type = 'text';
  title.required = true;
  title.maxLength = 80;
  title.value = task.title;
  title.setAttribute('aria-label', '任務名稱');
  const due = el('input');
  due.type = 'date';
  due.required = true;
  due.value = task.due;
  due.setAttribute('aria-label', '截止日期');
  const category = categorySelect(task.category);
  const save = el('button', 'btn btn-primary', '儲存');
  save.type = 'submit';
  const cancel = el('button', 'btn btn-ghost', '取消');
  cancel.type = 'button';
  cancel.addEventListener('click', () => {
    editingId = null;
    render();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const newTitle = title.value.trim();
    if (!newTitle || !due.value) return;
    editingId = null;
    updateTask(task.id, { title: newTitle, due: due.value, category: category.value });
  });
  form.append(title, due, category, save, cancel);
  item.append(form);
  queueMicrotask(() => title.focus());
  return item;
}

function renderTaskRow(task) {
  const item = el('li', task.done ? 'task is-done' : 'task');

  const check = el('input', 'task-check');
  check.type = 'checkbox';
  check.checked = task.done;
  check.setAttribute('aria-label', `${task.done ? '標記為未完成' : '標記為已完成'}：${task.title}`);
  check.addEventListener('change', () => updateTask(task.id, { done: check.checked }));

  const body = el('div', 'task-body');
  body.append(el('p', 'task-title', task.title));
  const meta = el('div', 'task-meta');
  meta.append(el('span', `tag tag-${task.category}`, CATEGORY_LABELS[task.category]));
  const due = describeDue(task.due);
  const dueClass = task.done ? '' : due.level === 'overdue' ? 'due-overdue' : due.level === 'soon' ? 'due-soon' : '';
  meta.append(el('span', dueClass, task.done ? `${due.text.split('・')[0]}・已完成` : due.text));
  body.append(meta);

  const actions = el('div', 'task-actions');
  const edit = el('button', 'icon-btn', '編輯');
  edit.type = 'button';
  edit.setAttribute('aria-label', `編輯：${task.title}`);
  edit.addEventListener('click', () => {
    editingId = task.id;
    render();
  });
  const remove = el('button', 'icon-btn danger', '刪除');
  remove.type = 'button';
  remove.setAttribute('aria-label', `刪除：${task.title}`);
  remove.addEventListener('click', () => deleteTask(task.id));
  actions.append(edit, remove);

  item.append(check, body, actions);
  return item;
}

function renderProgress() {
  const total = tasks.length;
  const done = tasks.filter((task) => task.done).length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  els.percent.textContent = String(percent);
  els.fill.style.width = `${percent}%`;
  els.bar.setAttribute('aria-valuenow', String(percent));
  els.detail.textContent = total ? `已完成 ${done} / ${total} 項任務` : '還沒有任務';

  els.stats.replaceChildren(...Object.entries(CATEGORY_LABELS).map(([key, label]) => {
    const inCategory = tasks.filter((task) => task.category === key);
    const li = el('li');
    li.append(el('span', `tag tag-${key}`, label));
    li.append(el('span', null, `${inCategory.filter((task) => task.done).length} / ${inCategory.length}`));
    return li;
  }));
}

function render() {
  const visible = sortTasks(filter === 'all' ? tasks : tasks.filter((task) => task.category === filter));
  els.list.replaceChildren(...visible.map((task) => (task.id === editingId ? renderEditRow(task) : renderTaskRow(task))));

  if (visible.length === 0) {
    els.empty.textContent = tasks.length === 0
      ? '還沒有任務。用上面的表單新增，或試試左邊的 AI 讀書拆解。'
      : `「${CATEGORY_LABELS[filter]}」目前沒有任務。`;
    els.empty.hidden = false;
  } else {
    els.empty.hidden = true;
  }

  for (const chip of els.filters) {
    const active = chip.dataset.filter === filter;
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-pressed', String(active));
  }

  renderProgress();
}

els.due.value = todayString();
els.due.min = todayString();

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = els.title.value.trim();
  if (!title || !els.due.value) return;
  addTasks([{ title, due: els.due.value, category: els.category.value }]);
  els.title.value = '';
  els.title.focus();
});

for (const chip of els.filters) {
  chip.addEventListener('click', () => {
    filter = chip.dataset.filter;
    render();
  });
}

els.toastUndo.addEventListener('click', undoDelete);

window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY) {
    tasks = loadTasks();
    render();
  }
});

render();
