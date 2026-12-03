import './styles.css';
import * as L from './logic';
import { ads } from './ads';

const KEY = 'idleclicker.save.v1';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const coinsEl = $('coins'), cpsEl = $('cps'), tapEl = $<HTMLButtonElement>('tap'), tapPowerEl = $('tap-power');
const wrap = $('tap-wrap'), upgradesEl = $('upgrades');
const boostBtn = $<HTMLButtonElement>('boost'), prestigeBtn = $<HTMLButtonElement>('prestige');
const starsBox = $('stars-box'), starsEl = $('stars'), starsBonusEl = $('stars-bonus');
const coachEl = $('coach'), helpBtn = $('help');
const modal = $('modal'), modalTitle = $('modal-title'), modalBody = $('modal-body'), modalActions = $('modal-actions');

const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };

let g: L.Game = L.deserialize(read());
let boostUntil = 0;     // ms epoch; not saved, a boost is a short reward
let busy = false;       // an ad is on screen: pause income and ignore input
let playing = false;    // portals want gameplayStart/Stop around real play

const boostOn = () => Date.now() < boostUntil;

function save() {
  g = { ...g, lastSeen: Date.now() };
  try { localStorage.setItem(KEY, L.serialize(g)); } catch { /* private mode */ }
}

function setPlaying(on: boolean) {
  if (on === playing) return;
  playing = on;
  on ? ads.gameplayStart() : ads.gameplayStop();
}

// ---- upgrades list (built once, updated in place) ---------------------------
const rows = new Map<string, { btn: HTMLButtonElement; cost: HTMLElement; count: HTMLElement }>();
for (const u of L.UPGRADES) {
  const btn = document.createElement('button');
  btn.className = 'upgrade';
  btn.innerHTML = `<span class="emoji">${u.emoji}</span>
    <span class="info"><span class="name">${u.name}</span><span class="desc">${u.kind === 'tap' ? `+${u.power} per tap` : `+${L.format(u.power)} / sec`}</span></span>
    <span><span class="cost"></span><span class="count"></span></span>`;
  btn.addEventListener('click', () => { if (busy) return; g = L.buy(g, u.id); update(); });
  upgradesEl.appendChild(btn);
  rows.set(u.id, { btn, cost: btn.querySelector('.cost') as HTMLElement, count: btn.querySelector('.count') as HTMLElement });
}

const ownedTotal = () => Object.values(g.owned).reduce((a, b) => a + b, 0);

/** One short hint for what to do next; empty once the player has the idea. */
function coachText(): string {
  const owned = ownedTotal();
  if (owned >= 3) return '';
  if (owned === 0) {
    if (g.total < 1) return '👇 Tap the coin to earn coins';
    if (L.UPGRADES.some(u => L.canBuy(g, u.id))) return '✅ You can afford an upgrade! Buy one below ⬇️';
    return `Keep tapping. ${L.format(L.nextCost(g, 'finger') as number)} coins buys your first upgrade`;
  }
  return 'Nice! Upgrades keep earning even when you stop tapping';
}

function update() {
  const boost = boostOn();
  const hint = coachText();
  coachEl.hidden = hint === '';
  coachEl.textContent = hint;
  tapEl.classList.toggle('pulse', g.total < 1 && ownedTotal() === 0);
  coinsEl.textContent = L.format(g.coins);
  cpsEl.textContent = `${L.format(L.cps(g, boost))} / sec${boost ? ' (2x)' : ''}`;
  tapPowerEl.textContent = `+${L.format(L.tapPower(g, boost))} per tap`;
  for (const u of L.UPGRADES) {
    const r = rows.get(u.id)!;
    r.cost.textContent = `🪙 ${L.format(L.nextCost(g, u.id) as number)}`;
    r.count.textContent = `owned ${L.ownedOf(g, u.id)}`;
    r.btn.disabled = busy || !L.canBuy(g, u.id);
  }
  if (boost) {
    boostBtn.textContent = `2x active ${Math.ceil((boostUntil - Date.now()) / 1000)}s`;
    boostBtn.disabled = true;
  } else {
    boostBtn.textContent = `2x coins ${L.BOOST_SECONDS}s (watch ad)`;
    boostBtn.disabled = busy;
  }
  const gain = L.prestigeGain(g);
  prestigeBtn.hidden = gain < 1;
  prestigeBtn.textContent = `Prestige +${gain} ⭐`;
  prestigeBtn.disabled = busy;
  starsBox.hidden = g.stars < 1;
  starsEl.textContent = String(g.stars);
  starsBonusEl.textContent = `+${Math.round(L.STAR_BONUS * g.stars * 100)}% income`;
}

// ---- tapping ---------------------------------------------------------------
function doTap(x: number, y: number) {
  if (busy) return;
  setPlaying(true);
  const boost = boostOn();
  g = L.tap(g, boost);
  const f = document.createElement('span');
  f.className = 'floater';
  f.textContent = `+${L.format(L.tapPower(g, boost))}`;
  f.style.left = `${x}px`; f.style.top = `${y}px`;
  wrap.appendChild(f);
  if (wrap.querySelectorAll('.floater').length > 12) wrap.querySelector('.floater')?.remove();
  setTimeout(() => f.remove(), 750);
  update();
}
tapEl.addEventListener('pointerdown', e => {
  const r = wrap.getBoundingClientRect();
  doTap(e.clientX - r.left, e.clientY - r.top);
  tapEl.classList.add('press');
});
['pointerup', 'pointerleave', 'pointercancel'].forEach(t => tapEl.addEventListener(t, () => tapEl.classList.remove('press')));
// Keyboard activation (Enter/Space) has no pointer coordinates.
tapEl.addEventListener('click', e => { if (e.detail === 0) doTap(wrap.clientWidth / 2, wrap.clientHeight / 2); });

// ---- modal -----------------------------------------------------------------
interface Action { label: string; primary?: boolean; run?: () => void | Promise<void> }
function showModal(title: string, body: string, actions: Action[]) {
  modalTitle.textContent = title;
  modalBody.textContent = body;
  modalActions.innerHTML = '';
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = `btn${a.primary ? ' primary' : ''}`;
    b.textContent = a.label;
    b.addEventListener('click', async () => { modal.hidden = true; await a.run?.(); });
    modalActions.appendChild(b);
  }
  modal.hidden = false;
}

// ---- how to play -----------------------------------------------------------
const HOW_TO = [
  '1. Tap the big coin 🪙 to earn coins.',
  '2. Spend coins on upgrades below (green outline = you can afford it).',
  '    👆 Strong Finger: more coins per tap.',
  '    🧑‍🔧 Helper, ⛏️ Mine and others: coins every second, even while you are away.',
  '3. Optional: watch an ad for 2x coins for 60 seconds.',
  '4. Got lots of coins? Prestige restarts you with ⭐ stars. Each ⭐ is +25% income forever.',
].join('\n');
const showHelp = () => showModal('How to play', HOW_TO, [{ label: 'Got it', primary: true }]);
helpBtn.addEventListener('click', showHelp);

// ---- rewarded boost --------------------------------------------------------
boostBtn.addEventListener('click', async () => {
  if (busy || boostOn()) return;
  busy = true; update();
  const ok = await ads.rewarded();
  busy = false;
  if (ok) boostUntil = Date.now() + L.BOOST_SECONDS * 1000;
  update();
});

// ---- prestige (interstitial only here: a natural break) --------------------
prestigeBtn.addEventListener('click', () => {
  const gain = L.prestigeGain(g);
  if (gain < 1 || busy) return;
  showModal('Prestige?', `Reset coins and upgrades for ${gain} ⭐. Every ⭐ gives +${Math.round(L.STAR_BONUS * 100)}% income forever.`, [
    { label: `Prestige +${gain} ⭐`, primary: true, run: async () => {
      busy = true; update();
      await ads.interstitial();
      busy = false;
      g = L.prestige(g);
      save(); update();
    } },
    { label: 'Not yet' },
  ]);
});

// ---- offline earnings ------------------------------------------------------
function checkOffline() {
  if (!modal.hidden) return;
  const now = Date.now();
  const earned = L.offlineEarnings(g, now);
  if (earned < 1 || now - g.lastSeen < 30_000) return;
  const take = (mult: number) => { g = L.earn({ ...g, lastSeen: Date.now() }, earned * mult); save(); update(); };
  showModal('Welcome back!', `You earned 🪙 ${L.format(earned)} while you were away.`, [
    { label: `Collect 🪙 ${L.format(earned)}`, run: () => take(1) },
    { label: `Collect 2x 🪙 ${L.format(earned * 2)} (watch ad)`, primary: true, run: async () => {
      busy = true; update();
      const ok = await ads.rewarded();   // if the ad fails the player still gets the base amount
      busy = false;
      take(ok ? 2 : 1);
    } },
  ]);
}

// ---- loop, saving, lifecycle -----------------------------------------------
let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 1);
  last = now;
  if (document.hidden) return;        // offline earnings handle time away
  if (!busy) g = L.tick(g, dt, boostOn());
  update();
}, 100);

setInterval(() => { if (!document.hidden) save(); }, 5000);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { setPlaying(false); save(); }
  else { last = performance.now(); checkOffline(); }
});
window.addEventListener('pagehide', save);

(async () => {
  try { await ads.init(); } catch { /* run without ads */ }
  update();
  ads.loadingFinished();
  if (read() === null) { save(); showHelp(); }   // first visit: show how to play once
  else checkOffline();
})();
