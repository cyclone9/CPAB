// SPDX-License-Identifier: GPL-3.0-or-later
// Presses YouTube's own Skip button once the player offers it. It never blocks or hides an ad, so an ad
// with no Skip button plays. It reads the switches itself and stops when they change.
{
  // YouTube renames these now and then; keep every selector here.
  const SKIP_BUTTONS = '.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern, button[id^="skip-button"], [id^="skip-button"] button';
  const PLAYERS = '#movie_player, .html5-video-player';
  // A button YouTube ignored, or kept for the next ad, is pressed again after this long.
  const REPEAT_MS = 1000;
  const DEBOUNCE_MS = 100;

  const labels = location.hostname.replace(/\.$/, '').split('.');
  const hosts = labels.slice(0, -1).map((_, index) => labels.slice(index).join('.'));
  const isOn = (settings) => settings?.master !== false && settings?.youtubeSkip !== false
    && !settings?.pausedSites?.some((site) => hosts.includes(site));

  const pressable = (button) => !button.disabled && button.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  // Only inside a player, so nothing else on the page is ever pressed.
  const skipButton = () => {
    for (const player of document.querySelectorAll(PLAYERS)) {
      for (const button of player.querySelectorAll(SKIP_BUTTONS)) if (pressable(button)) return button;
    }
    return null;
  };

  let observer = null;
  let timer = 0;
  let last = { button: null, at: 0 };

  const check = () => {
    timer = 0;
    if (!observer) return;
    const button = skipButton();
    if (!button || (button === last.button && performance.now() - last.at < REPEAT_MS)) return;
    last = { button, at: performance.now() };
    button.click();
  };
  const schedule = () => {
    timer ||= setTimeout(check, DEBOUNCE_MS);
  };

  const apply = (settings) => {
    if (isOn(settings) === Boolean(observer)) return;
    if (observer) {
      observer.disconnect();
      observer = null;
      return;
    }
    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'disabled'] });
    schedule();
  };

  chrome.storage.local.get('settings').then(({ settings }) => apply(settings)).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) apply(changes.settings.newValue);
  });
}
