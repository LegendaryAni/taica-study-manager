const CATEGORIES = ['study', 'exam', 'personal'];
const MAX_GOAL_LENGTH = 300;
const MAX_TASKS = 10;
const MAX_DAYS_AHEAD = 120;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    tasks: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          due: { type: 'STRING' },
          category: { type: 'STRING', enum: CATEGORIES },
        },
        required: ['title', 'due', 'category'],
      },
    },
  },
  required: ['summary', 'tasks'],
};

function toUtcDay(value) {
  if (!DATE_RE.test(value)) return NaN;
  const [y, m, d] = value.split('-').map(Number);
  const time = Date.UTC(y, m - 1, d);
  const check = new Date(time);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return NaN;
  return time;
}

function weekdayName(value) {
  return '日一二三四五六'[new Date(toUtcDay(value)).getUTCDay()];
}

function validateInput(body, now = Date.now()) {
  if (!body || typeof body !== 'object') return { error: '請求格式不正確。' };
  const goal = typeof body.goal === 'string' ? body.goal.trim() : '';
  const today = typeof body.today === 'string' ? body.today : '';
  if (!goal) return { error: '請先輸入你的目標。' };
  if (goal.length > MAX_GOAL_LENGTH) return { error: `目標最多 ${MAX_GOAL_LENGTH} 字。` };
  const todayTime = toUtcDay(today);
  // 使用者在不同時區，只擋掉跟伺服器日期差太多的值
  if (Number.isNaN(todayTime) || Math.abs(todayTime - now) > 2 * DAY_MS) return { error: '日期格式不正確。' };
  return { goal, today };
}

function buildPrompt(goal, today) {
  return [
    '你是大學生的讀書規劃助理，請用繁體中文（台灣用語）回答。',
    `今天是 ${today}（星期${weekdayName(today)}）。`,
    '請把使用者的目標拆成可以每天執行的待辦任務：',
    '- 先從目標判斷截止日期（考試或繳交日）。「下週三」這類說法要換算成實際日期；沒寫日期就假設 7 天後。',
    '- 產生 3 到 8 項任務，日期從今天到截止日之間，每天最多一項，最後一項是截止日當天的考試或繳交。',
    '- 每項任務名稱 20 字以內，要具體（例如「微積分第 5 章：做課本習題 1～20」），不要只寫「讀書」。',
    '- category 只能是 study（課業）、exam（考試）、personal（個人事項）。考試當天用 exam。',
    '- due 一律用 YYYY-MM-DD 格式。',
    '- summary 用一句話說明你怎麼安排（30 字以內）。',
    '- 目標內容跟學習或待辦無關時，tasks 回傳空陣列，summary 說明原因。',
    '',
    `使用者的目標：${goal}`,
  ].join('\n');
}

function sanitizePlan(raw, today) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) {
    throw new Error('AI 回傳的格式不正確');
  }
  const start = toUtcDay(today);
  const end = start + MAX_DAYS_AHEAD * DAY_MS;
  const tasks = raw.tasks
    .filter((task) => task && typeof task.title === 'string' && typeof task.due === 'string')
    .map((task) => ({
      title: task.title.trim().slice(0, 40),
      due: task.due.trim(),
      category: CATEGORIES.includes(task.category) ? task.category : 'study',
    }))
    .filter((task) => {
      const time = toUtcDay(task.due);
      return task.title && !Number.isNaN(time) && time >= start && time <= end;
    })
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
    .slice(0, MAX_TASKS);
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 80) : '';
  return { summary, tasks };
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.filter((part) => !part.thought && typeof part.text === 'string').map((part) => part.text).join('');
}

module.exports = {
  CATEGORIES,
  MAX_GOAL_LENGTH,
  RESPONSE_SCHEMA,
  validateInput,
  buildPrompt,
  sanitizePlan,
  extractText,
};
