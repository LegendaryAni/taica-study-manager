async page => {
  const base = 'http://127.0.0.1:4173/';
  const log = [];
  const errors = [];
  const check = (name, ok, detail = '') => { log.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (400|502)/.test(m.text())) errors.push(m.text()); });

  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  const items = () => page.locator('#task-list > li');
  check('空狀態顯示', await page.locator('#empty-state').isVisible());
  check('提示訊息一開始是隱藏的', await page.locator('#toast').isHidden());

  await page.fill('#task-title', '資料結構作業 3');
  await page.selectOption('#task-category', 'study');
  await page.click('#task-form button[type=submit]');
  await page.fill('#task-title', '英文單字小考');
  await page.selectOption('#task-category', 'exam');
  await page.click('#task-form button[type=submit]');
  await page.fill('#task-title', '<img src=x onerror=alert(1)> 繳房租');
  await page.selectOption('#task-category', 'personal');
  await page.press('#task-title', 'Enter');
  check('新增三項', (await items().count()) === 3);
  check('HTML 不會被執行', (await page.locator('#task-list img').count()) === 0);
  check('進度 0%', (await page.textContent('#progress-percent')) === '0');

  await items().filter({ hasText: '資料結構作業 3' }).locator('.task-check').check();
  check('完成一項後 33%', (await page.textContent('#progress-percent')) === '33');
  check('完成項排到最後', (await items().last().textContent()).includes('資料結構作業 3'));
  check('aria-valuenow 同步', (await page.getAttribute('#progress-bar', 'aria-valuenow')) === '33');

  await page.click('.chip[data-filter=exam]');
  check('分類篩選：考試只剩一項', (await items().count()) === 1);
  await page.click('.chip[data-filter=study]');
  check('分類篩選：課業一項', (await items().count()) === 1);
  await page.click('.chip[data-filter=all]');

  await items().filter({ hasText: '英文單字小考' }).getByRole('button', { name: /^編輯/ }).click();
  const editInput = page.locator('.task-edit input[type=text]');
  await editInput.fill('英文單字小考 Unit 5');
  await page.click('.task-edit button[type=submit]');
  check('編輯後名稱更新', (await page.locator('#task-list').textContent()).includes('英文單字小考 Unit 5'));

  await items().filter({ hasText: '繳房租' }).getByRole('button', { name: /^刪除/ }).click();
  check('刪除後剩兩項', (await items().count()) === 2);
  check('刪除提示出現', await page.locator('#toast').isVisible());
  await page.click('#toast-undo');
  check('復原後回到三項', (await items().count()) === 3);

  await page.reload();
  check('重新整理後資料還在', (await items().count()) === 3);
  check('重新整理後沒有殘留提示', await page.locator('#toast').isHidden());
  check('重新整理後進度還在', (await page.textContent('#progress-percent')) === '33');

  await page.fill('#ai-goal', '12/24 考微積分期末，範圍第 5～7 章');
  await page.click('#ai-submit');
  await page.waitForSelector('#ai-result:not([hidden])');
  check('AI 預覽顯示', (await page.locator('#ai-list li').count()) === 4);
  check('標示由 Gemini 產生', (await page.textContent('#ai-source')).includes('Gemini'));
  await page.locator('#ai-list input').nth(1).uncheck();
  await page.click('#ai-add');
  check('加入勾選的 3 項', (await items().count()) === 6);
  check('AI 區塊收起', await page.locator('#ai-result').isHidden());

  await page.route('**/api/plan', (route) => route.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"AI 服務暫時沒有回應。"}' }));
  await page.fill('#ai-goal', '下週三考統計');
  await page.click('#ai-submit');
  await page.waitForSelector('#ai-result:not([hidden])');
  const source = await page.textContent('#ai-source');
  check('AI 失敗時進入備用模式', source.includes('備用模式'), source);
  await page.click('#ai-cancel');

  await page.route('**/api/plan', (route) => route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"目標最多 300 字。"}' }));
  await page.fill('#ai-goal', 'x');
  await page.click('#ai-submit');
  await page.waitForFunction(() => document.querySelector('#ai-status').textContent.includes('300'));
  check('輸入錯誤顯示訊息不進備用', (await page.textContent('#ai-status')).includes('300') && await page.locator('#ai-result').isHidden());
  await page.unroute('**/api/plan');

  check('沒有 Console／頁面錯誤', errors.length === 0, errors.join(' | '));
  return log.join('\n');
}
