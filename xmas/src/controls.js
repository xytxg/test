// The buttons sit inside <xmas-tree> so that fullscreen works on the same element.
// Nothing here requests a camera, uploads photos or starts audio automatically.
(() => {
  const tree = document.querySelector('xmas-tree');
  const get = selector => tree.querySelector(selector);
  const toolbar = get('.toolbar');
  const settings = get('#xmas-settings');
  const play = get('[data-project]');
  const hud = get('.noel-hud');
  const touch = matchMedia('(pointer: coarse)').matches;
  const pref = (key, fallback) => {
    try { return (localStorage.getItem('noel:device:' + key) ?? String(fallback)) === 'true'; }
    catch { return fallback; }
  };
  function toggle(key, initial, update) {
    const button = get('[data-switch="' + key + '"]');
    function apply(on) {
      button.setAttribute('aria-pressed', String(on));
      update(on);
    }
    button.addEventListener('click', () => {
      const on = button.getAttribute('aria-pressed') !== 'true';
      try { localStorage.setItem('noel:device:' + key, String(on)); } catch {}
      apply(on);
    });
    apply(pref(key, initial));
  }
  function closeMenu() {
    if (settings.matches(':popover-open')) settings.hidePopover();
  }
  function notify(message) {
    get('[data-toast]').textContent = message;
    tree.dataset.notice = '';
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => delete tree.dataset.notice, 2900);
  }
  // Consumer pages can re-export a present. Avoid device-specific choices
  // in the generated file by installing controls after the source is captured.
  customElements.whenDefined('xmas-tree').then(() => {
    toggle('veil', true, on => tree.noelGoal = Number(on));
    toggle('eco', false, on => {
      tree.noelEco = on;
      tree.noelResize();
    });
  });

  const bare = get('[data-bare]');
  function cards(hidden) {
    tree.noelBare = hidden;
    bare.setAttribute('aria-pressed', String(hidden));
    if (hidden && tree.dataset.focus) tree.noelRelease();
  }
  bare.onclick = () => { cards(!tree.noelBare); closeMenu(); };
  // Always show the newly imported photos and keep the album untouched.
  const onFiles = files => {
    if (Array.from(files || []).some(file => /^(image|video)\//.test(file.type))) cards(false);
  };
  get('[data-upload-input]').addEventListener('change', event => onFiles(event.target.files), true);
  tree.addEventListener('drop', event => onFiles(event.dataTransfer?.files), true);

  get('[data-save]').onclick = async () => {
    closeMenu();
    try {
      const image = await tree.noelSnap();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(image);
      a.download = 'Noel-' + Date.now() + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      notify('已生成无界面的 PNG 图片');
    } catch { notify('保存失败，请在系统浏览器里重试'); }
  };

  // The source also works after Christmas, with the next December as the target.
  const now = new Date();
  const y = now.getFullYear() + Number(now.getMonth() === 11 && now.getDate() > 25);
  const days = Math.round((Date.UTC(y, 11, 25) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
  get('.badge time').textContent = y;
  get('[data-countdown]').textContent = days === 0 ? '圣诞快乐' : '还有 ' + days + ' 天';
  if (!document.fullscreenEnabled) get('[data-action="fullscreen"]').remove();
  const setAudio = () => get('[popovertarget="xmas-sound"]').toggleAttribute(
    'data-sounding', get('[data-action="music"]').getAttribute('aria-pressed') === 'true');
  new MutationObserver(setAudio).observe(get('[data-action="music"]'), { attributes: true, attributeFilter: ['aria-pressed'] });

  let show, idle, before, loading = false;
  const pause = get('[data-project-pause]');
  const counter = get('[data-project-counter]');
  const prev = get('[data-prev]'), next = get('[data-next]');
  const labels = { tree: '星光', sky: '星河', gap: '星河', return: '归树' };
  const two = n => String(n).padStart(2, '0');
  function sync({ phase, index, count, paused }) {
    pause.setAttribute('aria-label', paused ? '继续放映' : '暂停放映');
    pause.setAttribute('aria-pressed', String(paused));
    counter.textContent = phase === 'print' ? two(index + 1) + ' / ' + two(count) : labels[phase];
    hud.toggleAttribute('data-paused', paused);
  }
  function wake() {
    if (!show) return;
    hud.removeAttribute('data-asleep');
    clearTimeout(idle);
    if (!hud.hasAttribute('data-paused'))
      idle = setTimeout(() => hud.setAttribute('data-asleep', ''), 2300);
  }
  async function start() {
    if (loading || show) return;
    if (tree.dataset.hand === 'loading') return notify('请等手势识别加载完成');
    if (tree.hasAttribute('data-writing')) get('[data-action="greeting-done"]').click();
    if (tree.hasAttribute('data-hand')) get('[data-action="gesture"]').click();
    loading = true;
    play.setAttribute('aria-busy', 'true');
    try {
      const count = await tree.noelCount();
      if (tree.hasAttribute('data-focus')) tree.noelRelease();
      before = tree.dataset.mode;
      delete tree.dataset.notice;
      tree.dataset.projecting = '';
      toolbar.inert = true;
      hud.hidden = false;
      show = createShow(tree.noelBare ? 0 : count, tree, sync);
      tree.noelAdvance = show.advance;
      pause.focus({ preventScroll: true });
      wake();
    } finally {
      loading = false;
      play.removeAttribute('aria-busy');
    }
  }
  function stop() {
    if (!show) return;
    clearTimeout(idle);
    tree.noelAdvance = null;
    show.close(before);
    show = null;
    delete tree.dataset.projecting;
    hud.hidden = true;
    toolbar.inert = false;
    play.focus({ preventScroll: true });
  }
  play.addEventListener('click', start);
  get('[data-stop]').onclick = stop;
  pause.onclick = () => { show?.pause(); wake(); };
  prev.onclick = () => { show?.step(-1); wake(); };
  next.onclick = () => { show?.step(1); wake(); };
  // A clean, uninterrupted frame for screen recording. Tap anywhere to restore controls.
  tree.addEventListener('pointerdown', wake, true);
  if (!touch) tree.addEventListener('pointermove', wake, true);
  hud.addEventListener('focusin', wake);
  tree.addEventListener('drop', stop, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  window.addEventListener('keydown', event => {
    if (!show || event.metaKey || event.altKey || event.ctrlKey) return;
    wake();
    if (event.key === 'Tab') return;
    if (event.key === 'Escape') stop();
    else if (event.key === 'ArrowRight') next.click();
    else if (event.key === 'ArrowLeft') prev.click();
    else if (event.key === ' ') pause.click();
    else if (event.key === 'Enter') return;
    else { event.stopImmediatePropagation(); return; }
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  // Leave the native gallery and shooting controls available outside the projector.
  get('[data-action="clean"]').addEventListener('click', () => {
    if (tree.hasAttribute('data-writing')) get('[data-action="greeting-done"]').click();
  });
  get('[data-tree-canvas]').addEventListener('dblclick', () => {
    if (tree.hasAttribute('data-clean')) get('.reveal').click();
  });
})();
