import { addTasks, CATEGORY_LABELS, todayString, describeDue, showToast } from './app.js';
import { fallbackPlan } from './fallback.js';

const els = {
  form: document.getElementById('ai-form'),
  goal: document.getElementById('ai-goal'),
  count: document.getElementById('ai-count'),
  submit: document.getElementById('ai-submit'),
  status: document.getElementById('ai-status'),
  result: document.getElementById('ai-result'),
  source: document.getElementById('ai-source'),
  list: document.getElementById('ai-list'),
  add: document.getElementById('ai-add'),
  cancel: document.getElementById('ai-cancel'),
};

let proposal = [];

function setStatus(text, isError = false) {
  els.status.textContent = text;
  els.status.classList.toggle('is-error', isError);
}

async function requestPlan(goal, today) {
  let response;
  try {
    response = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal, today }),
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    return { fallbackReason: '連不上 AI 服務' };
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok && Array.isArray(data.tasks)) return { plan: data };
  if (response.status === 400) return { inputError: data.error || '輸入內容有問題。' };
  return { fallbackReason: data.error || 'AI 服務暫時沒有回應' };
}

function renderProposal(plan, note) {
  proposal = plan.tasks;
  const isAi = plan.source === 'ai';
  els.source.className = `ai-source ${isAi ? 'is-ai' : 'is-fallback'}`;
  els.source.textContent = isAi
    ? `由 Gemini 產生：${plan.summary || '已拆成每日任務'}`
    : `備用模式（非 AI）：${note.replace(/[。.]$/, '')}，先用規則平均分配。${plan.summary}`;

  els.list.replaceChildren(...proposal.map((task, index) => {
    const li = document.createElement('li');
    li.className = 'ai-item';
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = true;
    check.dataset.index = String(index);
    const text = document.createElement('span');
    text.textContent = task.title;
    const meta = document.createElement('span');
    meta.className = 'ai-item-meta';
    meta.textContent = `${CATEGORY_LABELS[task.category]}・${describeDue(task.due).text}`;
    text.append(meta);
    label.append(check, text);
    li.append(label);
    return li;
  }));

  els.add.disabled = proposal.length === 0;
  els.result.hidden = false;
  if (proposal.length === 0) setStatus(plan.summary || 'AI 沒有拆出任務，換個說法試試看。', true);
}

els.goal.addEventListener('input', () => {
  els.count.textContent = `${els.goal.value.length} / 300`;
});

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const goal = els.goal.value.trim();
  if (!goal) return;
  const today = todayString();

  els.submit.disabled = true;
  els.result.hidden = true;
  setStatus('AI 正在拆解中，通常需要幾秒…');

  const outcome = await requestPlan(goal, today);
  els.submit.disabled = false;

  if (outcome.inputError) {
    setStatus(outcome.inputError, true);
    return;
  }
  setStatus('');
  if (outcome.plan) {
    renderProposal(outcome.plan);
  } else {
    renderProposal(fallbackPlan(goal, today), outcome.fallbackReason);
  }
});

els.add.addEventListener('click', () => {
  const chosen = [...els.list.querySelectorAll('input[type="checkbox"]:checked')]
    .map((check) => proposal[Number(check.dataset.index)]);
  if (chosen.length === 0) {
    setStatus('至少勾選一項任務。', true);
    return;
  }
  const added = addTasks(chosen);
  els.result.hidden = true;
  els.goal.value = '';
  els.count.textContent = '0 / 300';
  setStatus('');
  showToast(`已加入 ${added} 項任務`);
});

els.cancel.addEventListener('click', () => {
  els.result.hidden = true;
  setStatus('');
});
