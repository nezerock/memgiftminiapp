(() => {
  const D = {"С нами с":"Member since","Всего заявок":"Total requests","Одобрено":"Approved","Ожидают":"Pending","Отклонено":"Rejected","Побед в квестах":"Quest wins","Всё приложение":"Whole app","Участников":"Members","Закрыть":"Close","Файл отправлен вам в личные сообщения":"File sent to your DM","Главная": "Home", "Новая заявка": "New request", "Квест": "Quest", "Мои заявки": "My requests", "Панель управления": "Control panel", "Не удалось выполнить действие": "Action failed", "Загружаем": "Loading", "Откройте мини-приложение из Telegram.": "Open the mini app from Telegram.", "Откройте приложение внутри Telegram": "Open the app inside Telegram", "Рады видеть тебя снова": "Good to see you again", "Привет,": "Hi,", "Делаем Memgift лучше вместе": "Making Memgift better together", "Сообщи о проблеме или предложи идею. Каждое обращение помогает сообществу.": "Report a problem or suggest an idea. Every message helps the community.", "Отправить заявку": "Send request", "Текущий квест": "Current quest", "Все детали": "Details", "Квесты": "Quests", "Пока нет активного квеста": "No active quest yet", "Новые события появятся здесь.": "New events will appear here.", "Новые события появятся здесь. Загляни позже.": "New events will appear here. Check back later.", "Что хочешь сделать?": "What would you like to do?", "Сообщить о баге": "Report a bug", "Расскажи, что работает не так": "Tell us what is broken", "Сообщить о скаме": "Report a scam", "Помоги предупредить других": "Help warn others", "Предложить идею": "Suggest an idea", "Поделись мыслями об обновлении": "Share your update ideas", "Твои обращения": "Your requests", "Статусы и ответы команды": "Statuses and team replies", "Панель администратора": "Admin panel", "Очередь заявок и настройки квеста": "Request queue and quest settings", "Открыть →": "Open →", "Опишите ситуацию — команда разберётся.": "Describe it and the team will look into it.", "Где возникла проблема?": "Where is the problem?", "Баг в маркете": "Market bug", "Баг с покупкой подарка": "Gift purchase bug", "Баг с профилем": "Profile bug", "Баг с интерфейсом": "Interface bug", "Другое": "Other", "Подробности": "Details", "Что произошло? Как повторить?": "What happened? How to reproduce?", "Скриншот · один файл, необязательно": "Screenshot · one file, optional", "＋ Выбрать изображение": "＋ Choose image", "На главную": "Home", "АКТИВНЫЙ КВЕСТ": "ACTIVE QUEST", "Участвуй и получи награду за вклад в развитие Memgift.": "Join and get a reward for improving Memgift.", "Твой прогресс": "Your progress", "Отлично! Ты выполнил условие квеста.": "Great! You completed the quest.", "Каждая одобренная заявка приближает тебя к награде.": "Each approved request brings you closer to the reward.", "Условия участия": "Rules", "Заявки проходят проверку командой Memgift.": "Requests are reviewed by the Memgift team.", "Баг": "Bug", "Скам": "Scam", "Идея": "Idea", "На рассмотрении": "Under review", "Одобрена": "Approved", "Отклонена": "Rejected", "Все": "All", "Баги": "Bugs", "Идеи": "Ideas", "Заявок пока нет": "No requests yet", "Отправленные обращения будут здесь.": "Sent requests will appear here.", "Инструменты": "Tools", "Заявки": "Requests", "Проверить и ответить": "Review and reply", "Создать квест": "Create quest", "Условия и награды": "Rules and rewards", "Удалить квест": "Delete quest", "Завершить активный": "End the active one", "Рассылка": "Broadcast", "Написать участникам": "Message members", "Баны": "Bans", "Ограничить или снять": "Restrict or lift", "Администраторы": "Admins", "Назначить по ID": "Add by ID", "Выгрузить базу": "Export database", "Восстановить базу": "Restore database", "Удалить все данные": "Delete all data", "Не рассмотрены": "Pending", "Открыть на проверку": "Open for review", "Новых заявок нет.": "No new requests.", "Комментарий участнику (необязательно)": "Comment for the user (optional)", "Отклонить": "Reject", "Одобрить": "Approve", "💬 Попросить написать в ЛС": "💬 Ask to DM", "Просьба отправлена": "Message sent", "Решение сохранено": "Decision saved", "Добавьте немного подробностей": "Add a few more details", "Заявка отправлена": "Request sent", "Квест опубликован": "Quest published", "Админ": "Admin", "История": "History", "Заявка": "Request", "НАСТРОЙКИ": "SETTINGS", "Внешний вид": "Appearance", "Выбери комфортную тему и акцент для приложения.": "Pick a theme and accent color.", "Режим": "Mode", "Светлая или тёмная тема": "Light or dark theme", "☀️ Светлая": "☀️ Light", "☾ Тёмная": "☾ Dark", "Акцентный цвет": "Accent color", "Для кнопок и выделений": "For buttons and highlights", "Язык": "Language", "Готово": "Done"};
  const P = [[/^(\d+) заявок$/, '$1 requests'], [/^Твой прогресс · (\d+) из (\d+)$/, 'Your progress · $1 of $2'], [/^(\d+) призов осталось$/, '$1 prizes left'], [/^Заявка #(\d+)$/, 'Request #$1'], [/^Ответ: /, 'Reply: ']];
  let lang = 'ru';
  try { lang = localStorage.getItem('memgift-lang') || 'ru'; } catch {}
  document.querySelectorAll('[data-lang]').forEach(b => {
    b.classList.toggle('active', b.dataset.lang === lang);
    b.onclick = () => {
      try { localStorage.setItem('memgift-lang', b.dataset.lang); } catch {}
      location.reload();
    };
  });
  document.addEventListener('click', e => {
    const img = e.target.closest('img.preview');
    if (!img) return;
    const v = document.createElement('div');
    v.className = 'viewer';
    v.innerHTML = '<img alt=""><button aria-label="×">×</button>';
    v.firstChild.src = img.src;
    v.onclick = ev => ev.target.tagName === 'IMG' ? v.classList.toggle('zoom') : v.remove();
    document.body.append(v);
  });
  if (lang !== 'en') return;
  document.documentElement.lang = 'en';
  const tr = s => {
    const t = s.trim();
    if (!t) return s;
    let r = D[t];
    if (!r) for (const [a, b] of P) if (a.test(t)) { r = t.replace(a, b); break; }
    return r ? s.replace(t, () => r) : s;
  };
  function run() {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walk.nextNode())) {
      const el = n.parentElement;
      // тексты пользователей не переводим
      if (el.closest('textarea, .item p, #admin-detail .card p, .quest-main b, .quest-hero h2')) continue;
      if (el.tagName === 'OPTION' && !el.hasAttribute('value')) el.value = el.textContent;
      const v = tr(n.nodeValue);
      if (v !== n.nodeValue) n.nodeValue = v;
    }
    document.querySelectorAll('[placeholder]').forEach(x => { const v = tr(x.placeholder); if (v !== x.placeholder) x.placeholder = v; });
  }
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true, characterData: true });
  run();
})();
