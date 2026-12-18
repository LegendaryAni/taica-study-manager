const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
const MAX_STUDY_DAYS = 6;

function parseDate(value) {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function format(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

const DATE_PATTERNS = [
  {
    re: /(\d{4})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*[日號]?/,
    toDate: (match) => new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  },
  {
    re: /(\d{1,2})\s*[/月]\s*(\d{1,2})\s*[日號]?/,
    toDate: (match, today) => {
      const date = new Date(today.getFullYear(), Number(match[1]) - 1, Number(match[2]));
      return date < today ? new Date(today.getFullYear() + 1, Number(match[1]) - 1, Number(match[2])) : date;
    },
  },
  { re: /大後天/, toDate: (match, today) => addDays(today, 3) },
  { re: /後天/, toDate: (match, today) => addDays(today, 2) },
  { re: /明天/, toDate: (match, today) => addDays(today, 1) },
  { re: /(\d{1,3})\s*天後/, toDate: (match, today) => addDays(today, Number(match[1])) },
  {
    re: /(下下|下|這|本)?\s*(?:週|周|禮拜|星期)\s*([一二三四五六日天])/,
    toDate: (match, today) => {
      const weekOffset = match[1] === '下下' ? 2 : match[1] === '下' ? 1 : 0;
      const mondayOffset = (today.getDay() + 6) % 7;
      const monday = addDays(today, -mondayOffset);
      const target = (WEEKDAYS[match[2]] + 6) % 7;
      const date = addDays(monday, weekOffset * 7 + target);
      return date < today ? addDays(date, 7) : date;
    },
  },
];

export function findDeadline(goal, todayValue) {
  const today = parseDate(todayValue);
  for (const pattern of DATE_PATTERNS) {
    const match = goal.match(pattern.re);
    if (match) {
      const date = pattern.toDate(match, today);
      if (!Number.isNaN(date.getTime()) && date >= today) return { date: format(date), matched: match[0] };
    }
  }
  return { date: format(addDays(today, 7)), matched: '' };
}

export function findSubject(goal, matched) {
  const cleaned = goal
    .replace(matched, '')
    .split(/[，,。.;；\n]/)
    .map((part) => part.replace(/^(要|在|我|的|之前|前)+/, '').trim())
    .find((part) => part.length > 0) || '目標';
  return cleaned.slice(0, 16);
}

function pickDays(count, available) {
  if (available <= count) return Array.from({ length: available }, (_, i) => i);
  return Array.from({ length: count }, (_, i) => Math.round((i * (available - 1)) / (count - 1 || 1)));
}

export function fallbackPlan(goal, todayValue) {
  const today = parseDate(todayValue);
  const { date: deadlineValue, matched } = findDeadline(goal, todayValue);
  const deadline = parseDate(deadlineValue);
  const subject = findSubject(goal, matched);
  const daysBefore = Math.round((deadline - today) / DAY_MS);
  const tasks = [];

  const studyDays = pickDays(Math.min(MAX_STUDY_DAYS, daysBefore), daysBefore);
  studyDays.forEach((offset, index) => {
    const isLast = index === studyDays.length - 1 && studyDays.length > 1;
    tasks.push({
      title: isLast ? `${subject}：總複習與錯題整理` : `${subject}：第 ${index + 1} 部分`,
      due: format(addDays(today, offset)),
      category: 'study',
    });
  });

  tasks.push({ title: `${subject}：截止／考試日`, due: deadlineValue, category: 'exam' });

  return {
    source: 'fallback',
    summary: `把到 ${deadline.getMonth() + 1}/${deadline.getDate()} 前的時間平均分成 ${studyDays.length} 段準備。`,
    tasks,
  };
}
