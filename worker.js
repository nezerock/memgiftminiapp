const encoder = new TextEncoder();

async function hex(buffer) {
  return [...new Uint8Array(buffer)].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function telegramUser(request, env) {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('tma ') || !env.TELEGRAM_BOT_TOKEN) return null;
  const params = new URLSearchParams(header.slice(4));
  const supplied = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  if (!supplied || !authDate || Math.abs(Date.now()/1000-authDate) > 86400) return null;
  params.delete('hash');
  const check = [...params.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${k}=${v}`).join('\n');
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode('WebAppData'), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', keyMaterial, encoder.encode(env.TELEGRAM_BOT_TOKEN));
  const hmacKey = await crypto.subtle.importKey('raw', secret, {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const expected = await hex(await crypto.subtle.sign('HMAC', hmacKey, encoder.encode(check)));
  if (expected.length !== supplied.length) return null;
  let diff = 0; for (let i=0;i<expected.length;i++) diff |= expected.charCodeAt(i)^supplied.charCodeAt(i);
  if (diff) return null;
  try { return JSON.parse(params.get('user')); } catch { return null; }
}

const json = (data, status=200) => new Response(JSON.stringify(data), {status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});

async function api(request, env) {
  const user = await telegramUser(request, env);
  if (!user) return json({error:'Откройте приложение внутри Telegram'},401);
  const uid = Number(user.id), name = user.first_name || 'Участник', now = Math.floor(Date.now()/1000);
  await env.DB.prepare('INSERT OR IGNORE INTO users(telegram_id,first_name,username,created_at) VALUES(?,?,?,?)').bind(uid,name,user.username||null,now).run();
  const account = await env.DB.prepare('SELECT is_admin,banned_until FROM users WHERE telegram_id=?').bind(uid).first();
  if (!account?.is_admin && account?.banned_until && account.banned_until > now) return json({error:'Вы были заблокированы'},403);
  const admin = !!account?.is_admin;
  const url = new URL(request.url), path = url.pathname, method = request.method;
  if (path==='/api/home' && method==='GET') {
    const quest = await env.DB.prepare('SELECT * FROM quest WHERE id=1').first();
    const reports = await env.DB.prepare('SELECT COUNT(*) n FROM reports WHERE telegram_id=?').bind(uid).first();
    let contest = null;
    if (quest) { const progress=await env.DB.prepare("SELECT COUNT(*) n FROM reports WHERE telegram_id=? AND status='approved' AND decided_at>? AND (?='any' OR type=?)").bind(uid,quest.created_at,quest.report_type,quest.report_type).first(); const claims=await env.DB.prepare('SELECT COUNT(*) n FROM quest_claims WHERE quest_id=1').first(); contest={name:quest.name,type:quest.report_type,required:quest.required_count,progress:Math.min(progress.n,quest.required_count),winners:quest.winners_limit,claimed:claims.n}; }
    return json({user:{id:uid,name},admin,reports:reports.n,quest:contest});
  }
  if (path==='/api/history' && method==='GET') {
    const type=url.searchParams.get('type')||'all';
    const result=type==='all'?await env.DB.prepare('SELECT id,type,topic,description,status,created_at,admin_comment comment FROM reports WHERE telegram_id=? ORDER BY id DESC LIMIT 30').bind(uid).all():await env.DB.prepare('SELECT id,type,topic,description,status,created_at,admin_comment comment FROM reports WHERE telegram_id=? AND type=? ORDER BY id DESC LIMIT 30').bind(uid,type).all();
    return json({items:result.results});
  }
  if (path==='/api/reports' && method==='POST') {
    const d=await request.json(); if(!['bug','scam','idea'].includes(d.type)||typeof d.description!=='string'||d.description.trim().length<5||d.description.length>1000)return json({error:'Проверьте тип и текст заявки'},400);
    const result=await env.DB.prepare('INSERT INTO reports(telegram_id,type,topic,description,image_data,created_at) VALUES(?,?,?,?,?,?)').bind(uid,d.type,String(d.topic||''),d.description.trim(),d.image||null,now).run();
    return json({ok:true,id:result.meta.last_row_id});
  }
  if (!admin) return json({error:'Только для администраторов'},403);
  if (path==='/api/admin/pending' && method==='GET') { const r=await env.DB.prepare("SELECT id,status FROM reports WHERE status='pending' ORDER BY id DESC").all(); return json({items:r.results}); }
  const match=path.match(/^\/api\/admin\/reports\/(\d+)(?:\/(decision))?$/);
  if(match&&method==='GET'&&!match[2]) { const r=await env.DB.prepare('SELECT id,telegram_id user_id,type,topic,description,status,created_at,admin_comment comment,image_data FROM reports WHERE id=?').bind(Number(match[1])).first(); return r?json({report:{...r,user_name:'Участник',username:null,photos:r.image_data?[r.image_data]:[]}}):json({error:'Заявка не найдена'},404); }
  if(match&&method==='POST'&&match[2]) { const d=await request.json(); if(!['approved','rejected'].includes(d.decision))return json({error:'Некорректное решение'},400); const updated=await env.DB.prepare("UPDATE reports SET status=?,admin_comment=?,decided_at=? WHERE id=? AND status='pending'").bind(d.decision,d.comment||null,now,Number(match[1])).run(); if(!updated.meta.changes)return json({error:'Заявка уже обработана'},409); return json({ok:true}); }
  return json({error:'Маршрут не найден'},404);
}

export default { async fetch(request, env) { const url=new URL(request.url); if(url.pathname.startsWith('/api/')) return api(request,env); return env.ASSETS.fetch(request); } };
