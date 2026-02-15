/**
 * Autofrickingtyper - types text into Google Docs
 * @license MIT
 */

(function () {
  'use strict';

  const SPEED_MIN = 20;
  const SPEED_MAX = 500;
  const SPEED_DEFAULT = 80;

  let isTyping = false;
  let stopRequested = false;
  let paused = false;

  const ADJACENT_KEYS = {
    q: ['w','a'], w: ['q','e','s'], e: ['w','r','d'], r: ['e','t','f'],
    t: ['r','y','g'], y: ['t','u','h'], u: ['y','i','j'], i: ['u','o','k'],
    o: ['i','p','l'], p: ['o','['], a: ['q','s','z'], s: ['w','a','d','x'],
    d: ['e','s','f','c'], f: ['r','d','g','v'], g: ['t','f','h','b'],
    h: ['y','g','j','n'], j: ['u','h','k','m'], k: ['i','j','l'],
    l: ['o','k',';'], z: ['a','x'], x: ['s','z','c'], c: ['d','x','v'],
    v: ['f','c','b'], b: ['g','v','n'], n: ['h','b','m'], m: ['j','n',','],
  };

  function delay(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  function waitIfPaused() {
    return new Promise(resolve => {
      const check = () => {
        if (!paused || stopRequested) resolve();
        else setTimeout(check, 80);
      };
      check();
    });
  }

  function getAdjacentKey(char) {
    const keys = ADJACENT_KEYS[char.toLowerCase()];
    return keys ? keys[Math.floor(Math.random() * keys.length)] : null;
  }

  function dispatchKeyEvent(win, doc, eventType, opts) {
    try {
      const e = new win.KeyboardEvent(eventType, {
        key: opts.key,
        code: opts.code,
        keyCode: opts.keyCode,
        which: opts.keyCode,
        shiftKey: opts.shiftKey || false,
        bubbles: true,
        cancelable: true,
        composed: true,
        view: win,
      });
      doc.dispatchEvent(e);
    } catch (err) {
      // Ignore if context lost (e.g. iframe navigated)
    }
  }

  async function typeChar(win, doc, char, options) {
    const { realism, typos } = options;

    if (char === '\n') {
      const o = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, shiftKey: false };
      dispatchKeyEvent(win, doc, 'keydown', o);
      await delay(20);
      dispatchKeyEvent(win, doc, 'keypress', o);
      await delay(20);
      dispatchKeyEvent(win, doc, 'keyup', o);
      return;
    }

    if (char === '\t') {
      const o = { key: 'Tab', code: 'Tab', keyCode: 9, which: 9, shiftKey: false };
      dispatchKeyEvent(win, doc, 'keydown', o);
      await delay(20);
      dispatchKeyEvent(win, doc, 'keypress', o);
      await delay(20);
      dispatchKeyEvent(win, doc, 'keyup', o);
      return;
    }

    const isUpper = char !== char.toLowerCase() && char >= 'A' && char <= 'Z';
    let charToType = char;
    if (typos && /^[a-zA-Z]$/.test(char) && Math.random() < 0.03) {
      const wrong = getAdjacentKey(char);
      if (wrong) charToType = isUpper ? wrong.toUpperCase() : wrong;
    }

    const base = {
      key: charToType,
      code: charToType.length === 1 && /^[a-zA-Z]$/.test(charToType) ? `Key${charToType.toUpperCase()}` : charToType,
      keyCode: charToType.charCodeAt(0),
      which: charToType.charCodeAt(0),
      shiftKey: charToType !== charToType.toLowerCase() && /^[a-zA-Z]$/.test(charToType),
    };

    if (base.shiftKey) {
      dispatchKeyEvent(win, doc, 'keydown', { key: 'Shift', code: 'ShiftLeft', keyCode: 16, which: 16, shiftKey: false });
    }
    dispatchKeyEvent(win, doc, 'keydown', base);
    await delay(15);
    dispatchKeyEvent(win, doc, 'keypress', base);
    await delay(15);
    dispatchKeyEvent(win, doc, 'keyup', base);
    if (base.shiftKey) {
      dispatchKeyEvent(win, doc, 'keyup', { key: 'Shift', code: 'ShiftLeft', keyCode: 16, which: 16, shiftKey: false });
    }

    if (charToType !== char) {
      await delay(realism ? 80 + Math.random() * 120 : 50);
      const bs = { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, shiftKey: false };
      dispatchKeyEvent(win, doc, 'keydown', bs);
      await delay(20);
      dispatchKeyEvent(win, doc, 'keyup', bs);
      await delay(realism ? 60 + Math.random() * 80 : 40);
      return typeChar(win, doc, char, options);
    }
  }

  function updateUI(percent, status) {
    const fill = document.getElementById('aft-progress-fill');
    const text = document.getElementById('aft-progress-text');
    const statusEl = document.getElementById('aft-status');
    if (fill) fill.style.width = String(percent) + '%';
    if (text) text.textContent = Math.round(percent) + '%';
    if (statusEl) statusEl.textContent = status || '';
  }

  function setButtons(running, isPaused) {
    const start = document.getElementById('aft-start');
    const pause = document.getElementById('aft-pause');
    const stop = document.getElementById('aft-stop');
    if (start) start.disabled = running;
    if (pause) {
      pause.disabled = !running;
      pause.textContent = isPaused ? 'Resume' : 'Pause';
    }
    if (stop) stop.disabled = !running;
  }

  function getIframe() {
    return document.querySelector('.docs-texteventtarget-iframe');
  }

  async function runTyping(text, speed, realism, typos) {
    const iframe = getIframe();
    if (!iframe || !iframe.contentDocument) {
      updateUI(0, 'Click in the doc first.');
      setButtons(false, false);
      return;
    }

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;

    try {
      if (win.focus) win.focus();
      if (doc.activeElement && doc.activeElement.focus) doc.activeElement.focus();
    } catch (_) {
      updateUI(0, 'Click in the doc first.');
      setButtons(false, false);
      return;
    }

    const total = text.length;
    let done = 0;
    updateUI(0, 'Typing...');
    setButtons(true, false);

    try {
      for (let i = 0; i < text.length; i++) {
        if (stopRequested) break;

        const iframeCheck = getIframe();
        if (!iframeCheck?.contentDocument) {
          updateUI((done / total) * 100, 'Doc closed.');
          break;
        }

        await waitIfPaused();
        await typeChar(win, doc, text[i], { realism, typos });
        done++;

        const pct = (done / total) * 100;
        updateUI(pct, 'Typing...');

        let wait = speed;
        if (realism) {
          wait += Math.random() * 50;
          if (/[.,!?;:]/.test(text[i])) wait += 200 + Math.random() * 200;
          if (text[i] === '\n') wait += 400 + Math.random() * 400;
        } else if (/[.,!?]/.test(text[i])) {
          wait += 150;
        }

        await waitIfPaused();
        await delay(Math.max(20, wait));
      }

      const pct = total > 0 ? (done / total) * 100 : 0;
      updateUI(pct, stopRequested ? 'Stopped.' : 'Done.');
    } catch (err) {
      updateUI(total > 0 ? (done / total) * 100 : 0, 'Error.');
    } finally {
      setButtons(false, false);
    }
  }

  function createSidebar() {
    if (document.getElementById('aft-sidebar')) return;

    const sidebar = document.createElement('div');
    sidebar.id = 'aft-sidebar';

    sidebar.innerHTML = `
      <div id="aft-sidebar-header">
        <span id="aft-sidebar-title">Autofrickingtyper</span>
        <button id="aft-toggle" type="button" aria-label="Collapse">−</button>
      </div>
      <div id="aft-sidebar-body">
        <textarea id="aft-text" placeholder="Paste text here" maxlength="100000" aria-label="Text to type"></textarea>
        <div id="aft-speed-row">
          <label for="aft-speed">ms/char</label>
          <input id="aft-speed" type="number" value="${SPEED_DEFAULT}" min="${SPEED_MIN}" max="${SPEED_MAX}" step="5" aria-label="Speed in milliseconds per character" />
        </div>
        <div id="aft-checkboxes">
          <label><input type="checkbox" id="aft-realism" checked /> variance + pauses</label>
          <label><input type="checkbox" id="aft-typos" /> typos</label>
        </div>
        <div id="aft-progress-wrap">
          <div id="aft-progress-bar" role="progressbar" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100">
            <div id="aft-progress-fill"></div>
          </div>
          <div id="aft-progress-text">0%</div>
        </div>
        <div id="aft-buttons">
          <button id="aft-start" type="button">Start</button>
          <button id="aft-pause" type="button" disabled>Pause</button>
          <button id="aft-stop" type="button" disabled>Stop</button>
        </div>
        <div id="aft-status"></div>
      </div>
    `;

    const tab = document.createElement('button');
    tab.id = 'aft-tab';
    tab.type = 'button';
    tab.textContent = 'AUTOTYPER';
    tab.setAttribute('aria-label', 'Open Autofrickingtyper');

    document.body.appendChild(sidebar);
    document.body.appendChild(tab);

    tab.addEventListener('click', () => {
      sidebar.classList.remove('collapsed');
    });

    document.getElementById('aft-toggle').addEventListener('click', () => {
      sidebar.classList.add('collapsed');
    });

    document.getElementById('aft-start').addEventListener('click', () => {
      const text = document.getElementById('aft-text').value.trim();
      if (!text) {
        updateUI(0, 'Paste text first.');
        return;
      }
      if (isTyping) return;

      isTyping = true;
      stopRequested = false;
      paused = false;

      let speed = Number(document.getElementById('aft-speed').value) || SPEED_DEFAULT;
      speed = Math.max(SPEED_MIN, Math.min(SPEED_MAX, speed));
      const realism = document.getElementById('aft-realism').checked;
      const typos = document.getElementById('aft-typos').checked;

      runTyping(text, speed, realism, typos).finally(() => {
        isTyping = false;
      });
    });

    document.getElementById('aft-pause').addEventListener('click', () => {
      paused = !paused;
      setButtons(true, paused);
      const statusEl = document.getElementById('aft-status');
      if (statusEl) statusEl.textContent = paused ? 'Paused.' : 'Typing...';
    });

    document.getElementById('aft-stop').addEventListener('click', () => {
      stopRequested = true;
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createSidebar);
  } else {
    createSidebar();
  }
})();
