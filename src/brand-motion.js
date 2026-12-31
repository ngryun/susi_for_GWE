(() => {
  const player = document.currentScript.parentElement;
  const lockup = player.parentElement;
  const hero = lockup.closest('header');
  const video = player.querySelector('video');
  const toggle = player.querySelector('button');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!CSS.supports('clip-path', 'inset(0 0 0 38%)') || !video.canPlayType('video/mp4') || video.error) {
    player.remove();
    return;
  }

  let wantsPlay = !reduced.matches;
  let inView = true;
  let failed = false;
  const canShow = () => !failed && !hero.hidden && inView && !document.hidden;
  function label() {
    const paused = video.paused;
    toggle.dataset.paused = String(paused);
    toggle.title = paused ? '로고 애니메이션 재생' : '로고 애니메이션 일시정지';
    toggle.setAttribute('aria-label', toggle.title);
  }
  function ready() {
    if (failed) return;
    lockup.classList.add('has-film');
    toggle.hidden = false;
    label();
  }
  function update() {
    if (wantsPlay && canShow()) {
      video.play().catch((err) => {
        if (err.name === 'AbortError' || !canShow()) return;
        wantsPlay = false;
        label();
      });
    } else {
      video.pause();
    }
  }
  video.muted = true;
  video.addEventListener('loadeddata', ready);
  video.addEventListener('playing', ready);
  video.addEventListener('pause', label);
  video.addEventListener('error', () => {
    failed = true;
    lockup.classList.remove('has-film');
    player.remove();
  });
  toggle.addEventListener('click', () => {
    wantsPlay = video.paused;
    update();
  });
  reduced.addEventListener('change', () => {
    wantsPlay = !reduced.matches;
    update();
    if (!wantsPlay) video.currentTime = 0;
  });
  document.addEventListener('visibilitychange', update);
  new MutationObserver(update).observe(hero, { attributes: true, attributeFilter: ['hidden'] });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    }).observe(lockup);
  }
  if (video.readyState >= 2) ready();
  update();
})();
