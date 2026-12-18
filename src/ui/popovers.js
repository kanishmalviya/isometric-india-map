// One manager for every HUD popover (Layers, World, More, Sound): only one is open at a time, a tap outside or
// Escape closes it, triggers carry aria-expanded, and keyboard focus moves in and back out. On phones the
// popovers are styled as bottom sheets; the scrim catches the closing tap there so it does not also hit the map.
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, [tabindex]:not([tabindex="-1"])';

export function createPopovers({ scrim, onChange } = {}) {
  const items = new Map();
  let current = null,
    opener = null;

  const visible = (el) => !!el && el.getClientRects().length > 0;

  function register(id, el, triggers = [], { onOpen } = {}) {
    items.set(id, { el, triggers, onOpen });
    el.hidden = true;
    for (const t of triggers) {
      t.setAttribute('aria-expanded', 'false');
      t.setAttribute('aria-controls', el.id);
      t.addEventListener('click', (e) => {
        e.stopPropagation();
        toggle(id, t);
      });
    }
  }

  function setExpanded(id, on) {
    for (const t of items.get(id).triggers) {
      t.setAttribute('aria-expanded', String(on));
      t.classList.toggle('on', on);
    }
  }

  function open(id, trigger = null) {
    const it = items.get(id);
    if (!it) return;
    if (current && current !== id) close(false);
    current = id;
    opener = trigger;
    it.onOpen?.();
    it.el.hidden = false;
    if (visible(trigger)) {
      // Grow out of the button that opened it. Measured with the opening animation paused, then restarted.
      it.el.style.animation = 'none';
      const a = trigger.getBoundingClientRect(),
        b = it.el.getBoundingClientRect();
      it.el.style.transformOrigin = `${((a.left + a.width / 2 - b.left) / b.width) * 100}% ${((a.top + a.height / 2 - b.top) / b.height) * 100}%`;
      it.el.style.animation = '';
    }
    setExpanded(id, true);
    if (scrim) scrim.hidden = false;
    const first = it.el.querySelector(FOCUSABLE);
    first?.focus({ preventScroll: true });
    onChange?.(id);
  }

  function close(refocus = true) {
    if (!current) return;
    const it = items.get(current);
    const had = it.el.contains(document.activeElement);
    it.el.hidden = true;
    setExpanded(current, false);
    if (scrim) scrim.hidden = true;
    current = null;
    if (refocus || had) {
      const back = visible(opener) ? opener : it.triggers.find(visible);
      back?.focus({ preventScroll: true });
    }
    opener = null;
    onChange?.(null);
  }

  function toggle(id, trigger) {
    if (current === id) close(true);
    else open(id, trigger);
  }

  document.addEventListener('pointerdown', (e) => {
    if (!current) return;
    const it = items.get(current);
    if (it.el.contains(e.target) || it.triggers.some((t) => t.contains(e.target))) return;
    close(false);
  });
  scrim?.addEventListener('click', () => close(false));
  // Capture phase on document runs before the window listeners that close the info card on Escape.
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !current) return;
      e.stopPropagation();
      close(true);
    },
    true,
  );

  return { register, open, close, toggle };
}
