(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm) return;
  for (let i = 0; i < 16; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    s.style.cssText = `left:${Math.random() * 100}%;animation-duration:${8 + Math.random() * 10}s;animation-delay:${-Math.random() * 12}s`;
    document.body.append(s);
  }
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('.primary,.choice,.tile');
    if (!b) return;
    const r = b.getBoundingClientRect(), d = document.createElement('span');
    d.className = 'ripple';
    d.style.left = `${e.clientX - r.left}px`;
    d.style.top = `${e.clientY - r.top}px`;
    b.append(d);
    setTimeout(() => d.remove(), 600);
  });
  function confetti() {
    const colors = ['#ffc52e', '#b49aff', '#75dfc1', '#ff8b78', '#5ac8fa'];
    for (let i = 0; i < 60; i++) {
      const c = document.createElement('i');
      c.className = 'confetti';
      c.style.background = colors[i % 5];
      document.body.append(c);
      const x = (Math.random() - .5) * 360, y = -80 - Math.random() * 230;
      c.animate([
        { transform: 'translate(0,0)' },
        { transform: `translate(${x}px,${y}px) rotate(${x * 2}deg)`, offset: .4 },
        { transform: `translate(${x * 1.2}px,${y + 500}px) rotate(${x * 5}deg)`, opacity: 0 }
      ], { duration: 1600 + Math.random() * 600, easing: 'ease-out' }).onfinish = () => c.remove();
    }
  }
  const toast = document.querySelector('#toast');
  new MutationObserver(() => {
    if (/Заявка отправлена|Квест опубликован|Request sent|Quest published/.test(toast.textContent)) confetti();
  }).observe(toast, { childList: true });
})();
