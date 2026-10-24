// Gentle falling/rising emoji (snow, bats, flowers…) for festive themes on the customer menu.
const Decor = (() => {
  const PRESETS = {
    snow: { emojis: ['❄️', '❅', '❆', '❄️'], motion: 'fall' },
    bats: { emojis: ['🦇', '🎃', '👻', '🦇'], motion: 'fall' },
    flowers: { emojis: ['🌷', '🌸', '🌼', '🌺'], motion: 'fall' },
    lanterns: { emojis: ['🌙', '⭐', '✨', '🏮'], motion: 'rise' },
    confetti: { emojis: ['🎉', '🎊', '✨'], motion: 'fall' },
    hearts: { emojis: ['❤️', '💕', '💖'], motion: 'rise' },
  };
  let layer = null;

  function emojisFor(theme) {
    if (!theme || theme.decoration === 'none') return null;
    if (theme.decoration === 'custom') {
      const list = String(theme.decoration_emojis || '').split(/\s+/).filter(Boolean);
      return list.length ? { emojis: list, motion: 'fall' } : null;
    }
    return PRESETS[theme.decoration] || null;
  }

  function stop() {
    if (layer) layer.remove();
    layer = null;
  }

  function start(theme) {
    stop();
    const preset = emojisFor(theme);
    if (!preset || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    layer = document.createElement('div');
    layer.className = 'decor-layer';
    layer.setAttribute('aria-hidden', 'true');
    const count = window.innerWidth < 600 ? 12 : 18;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      const duration = 9 + Math.random() * 9;
      el.className = `decor ${preset.motion}`;
      el.textContent = preset.emojis[i % preset.emojis.length];
      el.style.left = `${Math.random() * 100}%`;
      el.style.fontSize = `${14 + Math.random() * 14}px`;
      el.style.animationDuration = `${duration}s`;
      // Negative delay spreads them over the screen from the first frame.
      el.style.animationDelay = `${-Math.random() * duration}s`;
      layer.appendChild(el);
    }
    document.body.appendChild(layer);
  }

  return { start, stop, PRESETS };
})();
