// When to draw: 60 pictures a second on every screen, however fast it is.
const PICTURE = 1000 / 60, SHARP = [1, .9, .8, .7, .6, .5];

/** least: the lowest sharpness allowed. sharpen(v) is called with a new sharpness, 1 being full. */
export function createPace(least, sharpen) {
  const LEVELS = SHARP.filter(v => v >= least);
  let beat = 0, every = 1, due = 0, other = 0, level = 0, before = 0, steady = 0, raw = [], drawn = 0, late = 0, rest = 1000, good = 0, wait = 3, tried = false, from = null, deaf = 0, calm = 120, most = .12, shown = 0, parts = [];
  function go(n) { n = Math.max(0, Math.min(LEVELS.length - 1, n)); if (n === level) return; level = n; rest = 600; parts = []; sharpen(LEVELS[n]); }
  // The time between two refreshes of the screen: the one that all gaps are most nearly multiples of, as drawing may skip
  // some. The clock we are given wobbles by a few ms, but not over a whole second, so then take the average.
  function rhythm(gaps) {
    const mid = [...gaps].sort((p, q) => p - q)[gaps.length >> 1], total = gaps.reduce((p, q) => p + q, 0), times = (g, b) => Math.max(1, Math.round(g / b));
    const miss = b => gaps.reduce((n, g) => n + Math.abs(g / b - times(g, b)), 0) / gaps.length, all = total / gaps.reduce((n, g) => n + times(g, PICTURE), 0);
    if (miss(PICTURE) < .13 && Math.abs(all / PICTURE - 1) < .05) return all; // every gap a 60th: whatever the screen could do, this is how it comes to us
    let best = beat && miss(beat) < .24 ? beat : 0; // the one we know, as long as it fits
    if (!best) for (const b of [mid, ...[60, 75, 90, 100, 120, 144, 165, 240].map(hz => 1000 / hz)]) if (b > 3 && b < 17.5 && (!best || miss(b) < miss(best) * .6)) best = b; // no screen is slower than 60 a second; a fast one fits many gaps by chance
    best ||= 16.7; for (let i = 0; i < 2; i++) best = total / gaps.reduce((n, g) => n + times(g, best), 0);
    return best > 13.6 && best < 14.3 ? best / 2 : Math.min(17.5, best); // 72 a second is a 144 Hz screen with every second one missed
  }
  // How many refreshes until the next picture. Always the same number where 60 a second goes into the screen's own rate (60,
  // 120, 240 Hz). Elsewhere it takes turns, such as 2, 2, 3, 2, 3 at 144 Hz, always the refresh nearest to when it is due.
  function next() {
    const k = Math.max(1, Math.round(PICTURE / beat)); if (Math.abs(k * beat / PICTURE - 1) < .06) { every = k; return; }
    due += PICTURE; if (Math.abs(due - steady - PICTURE) > PICTURE) due = steady + PICTURE; // too far behind to catch up
    every = Math.max(1, Math.round((due - steady) / beat));
  }
  /** Call this first every time the screen is ready, with its time in ms. Returns the seconds to move everything on by, or 0 to leave this
   * refresh out. They are whole refreshes of the screen: moving by the wobbling clock itself makes everything that runs shake. */
  function pace(ms, hidden) {
    const gap = ms - before, was = steady; before = ms;
    if (gap > 90 || hidden) { steady = due = ms; rest = 600; raw = []; drawn = late = shown = 0; if (beat) next(); return Math.min(.1, gap / 1000); }
    raw.push(gap); const e = beat && (ms - steady) / beat; if (every > 1 && beat && e < every - .5) return 0;
    const n = Math.abs(e - every) < Math.min(.8, .5 + 2 / beat) ? every : Math.max(1, Math.round(e));
    if (beat) { steady += n * beat; const off = ms - steady; if (Math.abs(off) > Math.max(12, beat * 1.5)) steady = ms; else { steady += off * .05; beat += off * .0006 / n; } } else steady = ms; // always early or always late: the rhythm itself is a little off
    const step = Math.max(1, steady - was); drawn += step; shown++; if (beat && n > every) late += step; if (beat) next(); if (drawn >= 700) judge();
    return step / 1000;
  }
  // Each second or so: is the screen still the same one, and is the chip quick enough? If pictures come late, give up a little sharpness.
  // Going back up is a guess: try it now and then, and less often each time it turns out wrong.
  function judge() {
    let now = rhythm(raw); let part = late / drawn; const rate = shown / drawn, busy = (rest -= drawn) > 0; raw = []; drawn = late = shown = 0;
    const skips = Math.round(now / beat); if (skips > 1 && Math.abs(now / skips / beat - 1) < .05 && Math.abs(now / PICTURE - 1) > .05) now /= skips; // the same screen, with drawing too slow for it
    if (!beat || Math.abs(now / beat - 1) > .15) { if (!beat || ++other > 1) { beat = now; other = 0; calm = 120; deaf = 0; from = null; parts = []; due = steady; next(); } return; } // twice in a row: the window went to another screen
    other = 0; beat += (now - beat) * .05; if (busy) return;
    deaf--; parts = [...parts.slice(-5), part]; if (part < .35) { if (parts.length < 6) return; part = parts.reduce((p, q) => p + q, 0) / 6; } // a few late ones say little within one second, so take six
    if (part > (deaf > 0 ? most : .12)) {
      if (tried) wait = Math.min(240, wait * 2); good = 0; tried = false;
      // Did it help at all? If not, something else holds the pictures up, such as the way to a second monitor, so rather stay sharp.
      if (from && level > from.level && (part < .35 ? part > from.part * .6 : level === LEVELS.length - 1 && rate < from.rate * 1.15)) { go(from.level); from = null; deaf = calm; calm = Math.min(960, calm * 2); most = Math.max(.35, part * 1.3); }
      else { if (!from || level <= from.level) from = { level, part, rate }; go(level + (part > .6 ? 2 : 1)); }
    } else if (++good >= wait) { good = 0; tried = level > 0; go(level - 1); } else if (good > 2) { if (tried) wait = Math.max(3, wait / 2); tried = false; from = null; }
  }
  return { pace, get now() { return steady; }, get beat() { return beat; }, get sharp() { return LEVELS[level]; } };
}
