const encoder = new TextEncoder();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

function htmlEscape(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

async function hex(buffer) {
  return [...new Uint8Array(buffer)].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function telegramUser(request, env) {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('tma ') || !env.TELEGRAM_BOT_TOKEN) return null;
  const params = new URLSearchParams(header.slice(4));
  const supplied = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  if (!supplied || !authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) return null;
  params.delete('hash');
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', keyMaterial, encoder.encode(env.TELEGRAM_BOT_TOKEN));
  const hmacKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = await hex(await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(check)));
  if (expected.length !== supplied.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  if (diff) return null;
  try { return JSON.parse(params.get('user')); } catch { return null; }
}

function configuredAdmins(env) {
  return new Set(String(env.ADMIN_IDS || '').split(/[\s,;]+/).filter(Boolean).map(Number).filter(Number.isSafeInteger));
}

async function botCall(env, method, payload) {
  if (!env.TELEGRAM_BOT_TOKEN) return { ok: false, description: 'Telegram token is not configured' };
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload)
  });
  return response.json();
}

async function sendMessage(env, chatId, text) {
  return botCall(env, 'sendMessage', { chat_id: chatId, text });
}

async function sendPhoto(env, chatId, dataUrl, caption = '') {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match) return sendMessage(env, chatId, caption || '');
  const bytes = Uint8Array.from(atob(match[2]), c => c.charCodeAt(0));
  const form = new FormData();
  form.set('chat_id', String(chatId));
  form.set('photo', new Blob([bytes], { type: `image/${match[1]}` }), `prize.${match[1]}`);
  if (caption) form.set('caption', caption);
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form });
  return response.json();
}

async function notifyUsers(env, users, text) {
  let sent = 0;
  for (let i = 0; i < users.length; i += 20) {
    const results = await Promise.all(users.slice(i, i + 20).map(x => sendMessage(env, x.telegram_id, text).catch(() => ({ ok: false }))));
    sent += results.filter(x => x.ok).length;
  }
  return sent;
}

function remainingBan(until, now) {
  if (until > 32000000000) return 'навсегда';
  const seconds = Math.max(0, until - now);
  if (seconds >= 86400) return `${Math.ceil(seconds / 86400)} дн.`;
  if (seconds >= 3600) return `${Math.ceil(seconds / 3600)} ч.`;
  return `${Math.max(1, Math.ceil(seconds / 60))} мин.`;
}

async function deliverPrize(env, userId, quest, rank) {
  const prizes = JSON.parse(quest.prizes_json || '[]');
  const prize = prizes[rank - 1];
  if (!prize) return;
  const intro = `Поздравляем! Вы выполнили условия квеста «${quest.name}» и получили приз №${rank}.`;
  if (prize.image) await sendPhoto(env, userId, prize.image, intro);
  if (prize.text) await sendMessage(env, userId, prize.text);
  else if (!prize.image) await sendMessage(env, userId, intro);
}

async function evaluateQuest(env, uid, now) {
  const quest = await env.DB.prepare('SELECT * FROM quest WHERE id=1').first();
  if (!quest) return;
  const progress = await env.DB.prepare("SELECT COUNT(*) n FROM reports WHERE telegram_id=? AND status='approved' AND created_at>? AND (?='any' OR type=?)")
    .bind(uid, quest.created_at, quest.report_type, quest.report_type).first();
  if (progress.n < quest.required_count) return;
  const existing = await env.DB.prepare('SELECT prize_rank FROM quest_claims WHERE quest_id=1 AND telegram_id=?').bind(uid).first();
  if (existing) return;
  const claimed = await env.DB.prepare('SELECT COUNT(*) n FROM quest_claims WHERE quest_id=1').first();
  let rank = Number(claimed.n) + 1;
  if (rank > quest.winners_limit) return;
  try {
    await env.DB.prepare('INSERT INTO quest_claims(quest_id,telegram_id,prize_rank,claimed_at) VALUES(1,?,?,?)').bind(uid, rank, now).run();
  } catch {
    const alreadyClaimed = await env.DB.prepare('SELECT prize_rank FROM quest_claims WHERE quest_id=1 AND telegram_id=?').bind(uid).first();
    if (alreadyClaimed) return;
    const latest = await env.DB.prepare('SELECT COUNT(*) n FROM quest_claims WHERE quest_id=1').first();
    rank = Number(latest.n) + 1;
    if (rank > quest.winners_limit) return;
    await env.DB.prepare('INSERT INTO quest_claims(quest_id,telegram_id,prize_rank,claimed_at) VALUES(1,?,?,?)').bind(uid, rank, now).run();
  }
  await deliverPrize(env, uid, quest, rank);
  if (rank >= quest.winners_limit) await env.DB.prepare('DELETE FROM quest WHERE id=1').run();
}

async function exportDatabase(env) {
  const names = ['users', 'reports', 'quest', 'quest_claims'];
  const data = {};
  for (const name of names) data[name] = (await env.DB.prepare(`SELECT * FROM ${name}`).all()).results;
  return { format: 'memgift-d1-v1', exported_at: new Date().toISOString(), data };
}

function validImage(image) {
  return image == null || (typeof image === 'string' && image.length <= 1300000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/]+={0,2}$/.test(image));
}

async function api(request, env) {
  const user = await telegramUser(request, env);
  if (!user || !Number.isSafeInteger(Number(user.id))) return json({ error: 'Откройте приложение внутри Telegram' }, 401);
  const uid = Number(user.id), name = user.first_name || 'Участник', now = Date.now() / 1000;
  const roots = configuredAdmins(env);
  await env.DB.prepare('INSERT INTO users(telegram_id,first_name,username,is_admin,created_at) VALUES(?,?,?,?,?) ON CONFLICT(telegram_id) DO UPDATE SET first_name=excluded.first_name,username=excluded.username,is_admin=MAX(users.is_admin,excluded.is_admin)')
    .bind(uid, name, user.username || null, roots.has(uid) ? 1 : 0, now).run();
  const account = await env.DB.prepare('SELECT is_admin,banned_until FROM users WHERE telegram_id=?').bind(uid).first();
  if (!roots.has(uid) && account?.banned_until && account.banned_until > now) {
    return json({ error: `Вы были забанены. Осталось: ${remainingBan(account.banned_until, now)}` }, 403);
  }
  const admin = roots.has(uid) || !!account?.is_admin;
  const url = new URL(request.url), path = url.pathname, method = request.method;

  if (path === '/api/home' && method === 'GET') {
    const quest = await env.DB.prepare('SELECT * FROM quest WHERE id=1').first();
    const reports = await env.DB.prepare('SELECT COUNT(*) n FROM reports WHERE telegram_id=?').bind(uid).first();
    let contest = null;
    if (quest) {
      const progress = await env.DB.prepare("SELECT COUNT(*) n FROM reports WHERE telegram_id=? AND status='approved' AND created_at>? AND (?='any' OR type=?)")
        .bind(uid, quest.created_at, quest.report_type, quest.report_type).first();
      const claims = await env.DB.prepare('SELECT COUNT(*) n FROM quest_claims WHERE quest_id=1').first();
      contest = { name: quest.name, type: quest.report_type, required: quest.required_count, progress: Math.min(progress.n, quest.required_count), winners: quest.winners_limit, claimed: claims.n };
    }
    return json({ user: { id: uid, name }, admin, reports: reports.n, quest: contest });
  }
  if (path === '/api/history' && method === 'GET') {
    const type = url.searchParams.get('type') || 'all';
    const query = type === 'all'
      ? env.DB.prepare('SELECT id,type,topic,description,status,created_at,admin_comment comment FROM reports WHERE telegram_id=? ORDER BY id DESC LIMIT 30').bind(uid)
      : env.DB.prepare('SELECT id,type,topic,description,status,created_at,admin_comment comment FROM reports WHERE telegram_id=? AND type=? ORDER BY id DESC LIMIT 30').bind(uid, type);
    return json({ items: (await query.all()).results });
  }
  if (path === '/api/reports' && method === 'POST') {
    const d = await request.json();
    if (!['bug', 'scam', 'idea'].includes(d.type) || typeof d.description !== 'string' || d.description.trim().length < 5 || d.description.length > 1000 || !validImage(d.image)) return json({ error: 'Проверьте тип, текст и изображение заявки' }, 400);
    const result = await env.DB.prepare('INSERT INTO reports(telegram_id,type,topic,description,image_data,created_at) VALUES(?,?,?,?,?,?)')
      .bind(uid, d.type, String(d.topic || '').slice(0, 120), d.description.trim(), d.image || null, now).run();
    const typeLabel = { bug: 'баг', scam: 'скам', idea: 'идея улучшения' }[d.type];
    const admins = (await env.DB.prepare('SELECT telegram_id FROM users WHERE is_admin=1').all()).results;
    const adminIds = [...new Set([...roots, ...admins.map(x => Number(x.telegram_id))])];
    await Promise.all(adminIds.map(id => sendMessage(env, id, `Пришла заявка на «${typeLabel}» · #${result.meta.last_row_id}`).catch(() => null)));
    return json({ ok: true, id: result.meta.last_row_id });
  }
  if (path === '/api/stats' && method === 'GET') {
    const mine = await env.DB.prepare("SELECT COUNT(*) total, COALESCE(SUM(status='approved'),0) approved, COALESCE(SUM(status='pending'),0) pending, COALESCE(SUM(status='rejected'),0) rejected, COALESCE(SUM(type='bug'),0) bug, COALESCE(SUM(type='scam'),0) scam, COALESCE(SUM(type='idea'),0) idea FROM reports WHERE telegram_id=?").bind(uid).first();
    const wins = await env.DB.prepare('SELECT COUNT(*) n FROM quest_claims WHERE telegram_id=?').bind(uid).first();
    const info = await env.DB.prepare('SELECT created_at FROM users WHERE telegram_id=?').bind(uid).first();
    const all = admin ? await env.DB.prepare("SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM reports) reports, (SELECT COUNT(*) FROM reports WHERE status='pending') pending").first() : null;
    return json({ ...mine, wins: wins.n, since: info.created_at, all });
  }
  if (!admin) return json({ error: 'Только для администраторов' }, 403);

  if (path === '/api/admin/pending' && method === 'GET') {
    const r = await env.DB.prepare("SELECT id,type,created_at FROM reports WHERE status='pending' ORDER BY id DESC").all();
    return json({ items: r.results });
  }
  let match = path.match(/^\/api\/admin\/reports\/(\d+)(?:\/(decision))?$/);
  if (match && method === 'GET' && !match[2]) {
    const r = await env.DB.prepare("SELECT r.id,r.telegram_id user_id,u.first_name user_name,u.username,r.type,r.topic,r.description,r.status,r.created_at,r.admin_comment comment,r.image_data FROM reports r LEFT JOIN users u ON u.telegram_id=r.telegram_id WHERE r.id=? AND r.status='pending'")
      .bind(Number(match[1])).first();
    return r ? json({ report: { ...r, photos: r.image_data ? [r.image_data] : [] } }) : json({ error: 'Заявка не найдена или уже обработана' }, 404);
  }
  if (match && method === 'POST' && match[2]) {
    const d = await request.json();
    if (!['approved', 'rejected'].includes(d.decision)) return json({ error: 'Некорректное решение' }, 400);
    const report = await env.DB.prepare("SELECT telegram_id,type FROM reports WHERE id=? AND status='pending'").bind(Number(match[1])).first();
    if (!report) return json({ error: 'Заявка уже обработана' }, 409);
    const comment = String(d.comment || '').trim().slice(0, 1000);
    const updated = await env.DB.prepare("UPDATE reports SET status=?,admin_comment=?,decided_at=? WHERE id=? AND status='pending'")
      .bind(d.decision, comment || null, now, Number(match[1])).run();
    if (!updated.meta.changes) return json({ error: 'Заявка уже обработана' }, 409);
    const decisionText = d.decision === 'approved' ? 'одобрена' : 'отклонена';
    await sendMessage(env, report.telegram_id, `Ваша заявка #${match[1]} (${report.type}) ${decisionText}.${comment ? `\nКомментарий команды: ${comment}` : ''}`).catch(() => {});
    if (d.decision === 'approved') await evaluateQuest(env, report.telegram_id, now);
    return json({ ok: true });
  }

  const contact = path.match(/^\/api\/admin\/reports\/(\d+)\/contact$/);
  if (contact && method === 'POST') {
    const report = await env.DB.prepare("SELECT telegram_id FROM reports WHERE id=? AND status='pending'").bind(Number(contact[1])).first();
    if (!report) return json({ error: 'Заявка уже обработана' }, 409);
    const result = await sendMessage(env, report.telegram_id, `По вашей заявке #${contact[1]} команда просит написать в личные сообщения: @nebinary`);
    if (!result.ok) return json({ error: 'Не удалось отправить сообщение' }, 502);
    return json({ ok: true });
  }

  if (path === '/api/admin/quest' && method === 'POST') {
    const d = await request.json();
    const name = String(d.name || '').trim().slice(0, 100), required = Number(d.required), winners = Number(d.winners);
    if (!name || !['bug', 'scam', 'idea', 'any'].includes(d.type) || !Number.isInteger(required) || required < 1 || required > 100 || !Number.isInteger(winners) || winners < 1 || winners > 10 || !Array.isArray(d.prizes) || d.prizes.length !== winners || d.prizes.some(x => !String(x.text || '').trim() && !x.image || !validImage(x.image))) return json({ error: 'Заполните название, условия и награды для всех победителей' }, 400);
    const existing = await env.DB.prepare('SELECT id FROM quest WHERE id=1').first();
    if (existing) return json({ error: 'Сначала удалите активный квест' }, 409);
    await env.DB.prepare('DELETE FROM quest_claims WHERE quest_id=1').run();
    const createdAt = Date.now() / 1000;
    await env.DB.prepare('INSERT INTO quest(id,name,report_type,required_count,winners_limit,prizes_json,created_at) VALUES(1,?,?,?,?,?,?)')
      .bind(name, d.type, required, winners, JSON.stringify(d.prizes.map(x => ({ text: String(x.text || '').trim().slice(0, 1000), image: x.image || null }))), createdAt).run();
    const users = (await env.DB.prepare('SELECT telegram_id FROM users').all()).results;
    const sent = await notifyUsers(env, users, `В Мемгифте появился квест «${name}». Откройте мини-приложение и загляните во вкладку «Квест».`);
    return json({ ok: true, notified: sent });
  }
  if (path === '/api/admin/quest' && method === 'DELETE') {
    await env.DB.batch([env.DB.prepare('DELETE FROM quest_claims WHERE quest_id=1'), env.DB.prepare('DELETE FROM quest WHERE id=1')]);
    return json({ ok: true });
  }
  if (path === '/api/admin/bans' && method === 'GET') {
    const r = await env.DB.prepare('SELECT telegram_id user_id,banned_until FROM users WHERE banned_until>? ORDER BY telegram_id').bind(now).all();
    return json({ items: r.results });
  }
  if (path === '/api/admin/bans' && method === 'POST') {
    const d = await request.json(), target = Number(d.user_id);
    if (!Number.isSafeInteger(target) || target <= 0 || roots.has(target) || (d.minutes !== 'forever' && (!Number.isInteger(Number(d.minutes)) || Number(d.minutes) < 1 || Number(d.minutes) > 525600))) return json({ error: 'Укажите допустимый ID и срок бана' }, 400);
    const until = d.minutes === 'forever' ? 32503680000 : now + Number(d.minutes) * 60;
    await env.DB.prepare('INSERT INTO users(telegram_id,first_name,is_admin,banned_until,created_at) VALUES(?,\'Участник\',0,?,?) ON CONFLICT(telegram_id) DO UPDATE SET banned_until=excluded.banned_until').bind(target, until, now).run();
    return json({ ok: true });
  }
  match = path.match(/^\/api\/admin\/bans\/(\d+)$/);
  if (match && method === 'DELETE') {
    await env.DB.prepare('UPDATE users SET banned_until=NULL WHERE telegram_id=?').bind(Number(match[1])).run();
    return json({ ok: true });
  }
  if (path === '/api/admin/admins' && method === 'GET') {
    const r = await env.DB.prepare('SELECT telegram_id FROM users WHERE is_admin=1 ORDER BY telegram_id').all();
    return json({ items: [...new Set([...roots, ...r.results.map(x => x.telegram_id)])] });
  }
  if (path === '/api/admin/admins' && method === 'POST') {
    const d = await request.json(), target = Number(d.user_id);
    if (!Number.isSafeInteger(target) || target <= 0 || !['add', 'remove'].includes(d.action)) return json({ error: 'Укажите корректный Telegram ID' }, 400);
    if (roots.has(target)) return json({ error: 'Основного администратора нельзя снять здесь' }, 400);
    if (d.action === 'add') await env.DB.prepare('INSERT INTO users(telegram_id,first_name,is_admin,created_at) VALUES(?,\'Участник\',1,?) ON CONFLICT(telegram_id) DO UPDATE SET is_admin=1').bind(target, now).run();
    else await env.DB.prepare('UPDATE users SET is_admin=0 WHERE telegram_id=?').bind(target).run();
    return json({ ok: true });
  }
  if (path === '/api/admin/broadcast' && method === 'POST') {
    const d = await request.json(), text = String(d.text || '').trim();
    if (!text || text.length > 4000) return json({ error: 'Введите текст рассылки до 4000 символов' }, 400);
    const users = (await env.DB.prepare('SELECT telegram_id FROM users WHERE banned_until IS NULL OR banned_until<=?').bind(now).all()).results;
    return json({ ok: true, sent: await notifyUsers(env, users, text) });
  }
  if (path === '/api/admin/export' && method === 'POST') {
    const form = new FormData();
    form.set('chat_id', String(uid));
    form.set('document', new Blob([JSON.stringify(await exportDatabase(env), null, 2)], { type: 'application/json' }), `memgift-backup-${new Date().toISOString().slice(0, 10)}.json`);
    form.set('caption', 'Резервная копия базы Memgift');
    const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`, { method: 'POST', body: form });
    const result = await response.json();
    if (!result.ok) return json({ error: 'Не удалось отправить файл. Напишите боту /start и повторите' }, 502);
    return json({ ok: true });
  }
  if (path === '/api/admin/restore' && method === 'POST') {
    const backup = await request.json(), data = backup?.data;
    if (backup?.format !== 'memgift-d1-v1' || !data || !['users', 'reports', 'quest', 'quest_claims'].every(k => Array.isArray(data[k]))) return json({ error: 'Файл резервной копии не распознан' }, 400);
    if (data.users.length > 100000 || data.reports.length > 1000000 || data.quest.length > 1 || data.quest_claims.length > 10) return json({ error: 'Слишком большой файл резервной копии' }, 413);
    const statements = [env.DB.prepare('DELETE FROM quest_claims'), env.DB.prepare('DELETE FROM reports'), env.DB.prepare('DELETE FROM quest'), env.DB.prepare('DELETE FROM users')];
    for (const u of data.users) statements.push(env.DB.prepare('INSERT INTO users(telegram_id,first_name,username,is_admin,banned_until,created_at) VALUES(?,?,?,?,?,?)').bind(u.telegram_id, u.first_name, u.username ?? null, u.is_admin ? 1 : 0, u.banned_until ?? null, u.created_at));
    for (const r of data.reports) statements.push(env.DB.prepare('INSERT INTO reports(id,telegram_id,type,topic,description,image_data,status,admin_comment,created_at,decided_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(r.id, r.telegram_id, r.type, r.topic || '', r.description, r.image_data ?? null, r.status, r.admin_comment ?? null, r.created_at, r.decided_at ?? null));
    for (const q of data.quest) statements.push(env.DB.prepare('INSERT INTO quest(id,name,report_type,required_count,winners_limit,prizes_json,created_at) VALUES(?,?,?,?,?,?,?)').bind(q.id, q.name, q.report_type, q.required_count, q.winners_limit, q.prizes_json, q.created_at));
    for (const c of data.quest_claims) statements.push(env.DB.prepare('INSERT INTO quest_claims(quest_id,telegram_id,prize_rank,claimed_at) VALUES(?,?,?,?)').bind(c.quest_id, c.telegram_id, c.prize_rank, c.claimed_at));
    for (let i = 0; i < statements.length; i += 100) await env.DB.batch(statements.slice(i, i + 100));
    return json({ ok: true });
  }
  if (path === '/api/admin/reset' && method === 'POST') {
    await env.DB.batch(['DELETE FROM quest_claims', 'DELETE FROM quest', 'DELETE FROM reports', 'DELETE FROM users'].map(q => env.DB.prepare(q)));
    return json({ ok: true });
  }
  return json({ error: 'Маршрут не найден' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return api(request, env);
    return env.ASSETS.fetch(request);
  }
};
