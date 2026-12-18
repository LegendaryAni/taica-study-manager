import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fallbackPlan, findDeadline, findSubject } from '../fallback.js';

const require = createRequire(import.meta.url);
const { validateInput, sanitizePlan, extractText, buildPrompt } = require('../api/_plan-core.js');

const NOW = Date.UTC(2026, 11, 18, 10);

test('validateInput 接受正常輸入', () => {
  assert.deepEqual(validateInput({ goal: ' 考微積分 ', today: '2026-12-18' }, NOW), { goal: '考微積分', today: '2026-12-18' });
});

test('validateInput 擋掉空目標、過長目標與錯誤日期', () => {
  assert.ok(validateInput({ goal: '', today: '2026-12-18' }, NOW).error);
  assert.ok(validateInput({ goal: 'a'.repeat(301), today: '2026-12-18' }, NOW).error);
  assert.ok(validateInput({ goal: '考試', today: '2026-02-30' }, NOW).error);
  assert.ok(validateInput({ goal: '考試', today: '2025-01-01' }, NOW).error);
  assert.ok(validateInput(null, NOW).error);
});

test('buildPrompt 帶入今天日期與星期', () => {
  assert.match(buildPrompt('考試', '2026-12-18'), /2026-12-18（星期五）/);
});

test('sanitizePlan 過濾無效日期、修正分類並排序', () => {
  const plan = sanitizePlan({
    summary: '安排',
    tasks: [
      { title: 'B', due: '2026-12-20', category: 'exam' },
      { title: 'A', due: '2026-12-19', category: 'weird' },
      { title: '過去', due: '2026-12-01', category: 'study' },
      { title: '壞日期', due: '12/20', category: 'study' },
      { title: '  ', due: '2026-12-21', category: 'study' },
    ],
  }, '2026-12-18');
  assert.deepEqual(plan.tasks, [
    { title: 'A', due: '2026-12-19', category: 'study' },
    { title: 'B', due: '2026-12-20', category: 'exam' },
  ]);
});

test('sanitizePlan 格式錯誤時丟出錯誤', () => {
  assert.throws(() => sanitizePlan({ tasks: 'nope' }, '2026-12-18'));
});

test('extractText 略過思考內容', () => {
  const data = { candidates: [{ content: { parts: [{ text: 'x', thought: true }, { text: '{"tasks":[]}' }] } }] };
  assert.equal(extractText(data), '{"tasks":[]}');
});

test('findDeadline 解析各種日期寫法（今天 2026-12-18 星期五）', () => {
  assert.equal(findDeadline('12/24 考微積分', '2026-12-18').date, '2026-12-24');
  assert.equal(findDeadline('1月5日交報告', '2026-12-18').date, '2027-01-05');
  assert.equal(findDeadline('明天小考', '2026-12-18').date, '2026-12-19');
  assert.equal(findDeadline('後天報告', '2026-12-18').date, '2026-12-20');
  assert.equal(findDeadline('10天後期末', '2026-12-18').date, '2026-12-28');
  assert.equal(findDeadline('下週三考統計', '2026-12-18').date, '2026-12-23');
  assert.equal(findDeadline('沒有日期', '2026-12-18').date, '2026-12-25');
});

test('findSubject 去掉日期並取第一段', () => {
  assert.equal(findSubject('12/24 考微積分期末，範圍第 5～7 章', '12/24'), '考微積分期末');
});

test('fallbackPlan 產生讀書任務並以考試日結尾', () => {
  const plan = fallbackPlan('12/24 考微積分期末，範圍第 5～7 章', '2026-12-18');
  assert.equal(plan.source, 'fallback');
  const last = plan.tasks.at(-1);
  assert.deepEqual(last, { title: '考微積分期末：截止／考試日', due: '2026-12-24', category: 'exam' });
  assert.equal(plan.tasks.length, 7);
  assert.ok(plan.tasks.every((task) => task.due >= '2026-12-18' && task.due <= '2026-12-24'));
});

test('fallbackPlan 截止日是今天時只有一項', () => {
  const plan = fallbackPlan('12/18 交作業', '2026-12-18');
  assert.equal(plan.tasks.length, 1);
});
