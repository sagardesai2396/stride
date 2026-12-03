// Portal-agnostic ad/SDK layer. The game only talks to `ads`; swapping the portal
// (Poki, CrazyGames, AdMob via Capacitor later) means editing this file only.
// NOTE: SDK method names below follow each portal's public docs as I know them;
// re-check against the portal's current SDK docs before submitting.

export interface AdProvider {
  name: string;
  init(): Promise<void>;
  loadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  /** Mid-roll ad at a natural break (e.g. after game over). Always resolves. */
  interstitial(): Promise<void>;
  /** Player opts in to watch an ad for a reward. Resolves true only if reward earned. */
  rewarded(): Promise<boolean>;
}

const safe = <T>(fn: () => T): T | undefined => { try { return fn(); } catch { return undefined; } };

// ---- Poki ---------------------------------------------------------------
const poki = (): AdProvider => {
  const sdk = () => (window as any).PokiSDK;
  return {
    name: 'poki',
    init: async () => { await sdk().init(); },
    loadingFinished: () => safe(() => sdk().gameLoadingFinished()),
    gameplayStart: () => safe(() => sdk().gameplayStart()),
    gameplayStop: () => safe(() => sdk().gameplayStop()),
    interstitial: async () => { await safe(() => sdk().commercialBreak()); },
    rewarded: async () => Boolean(await safe(() => sdk().rewardedBreak())),
  };
};

// ---- CrazyGames ---------------------------------------------------------
const crazy = (): AdProvider => {
  const sdk = () => (window as any).CrazyGames.SDK;
  const requestAd = (type: 'midgame' | 'rewarded') =>
    new Promise<boolean>(resolve => {
      const done = (ok: boolean) => resolve(ok);
      try {
        sdk().ad.requestAd(type, {
          adFinished: () => done(true),
          adError: () => done(false),
          adStarted: () => {},
        });
      } catch { done(false); }
    });
  return {
    name: 'crazygames',
    init: async () => { await sdk().init(); safe(() => sdk().game.loadingStart()); },
    loadingFinished: () => safe(() => sdk().game.loadingStop()),
    gameplayStart: () => safe(() => sdk().game.gameplayStart()),
    gameplayStop: () => safe(() => sdk().game.gameplayStop()),
    interstitial: async () => { await requestAd('midgame'); },
    rewarded: () => requestAd('rewarded'),
  };
};

// ---- Local dev / own website (no ads yet) --------------------------------
const dev = (): AdProvider => ({
  name: 'dev',
  init: async () => {},
  loadingFinished: () => {},
  gameplayStart: () => {},
  gameplayStop: () => {},
  interstitial: async () => { console.info('[ads:dev] interstitial'); },
  // In dev the reward is granted immediately so the undo flow can be tested.
  rewarded: async () => { console.info('[ads:dev] rewarded'); return true; },
});

function pick(): AdProvider {
  const w = window as any;
  if (w.PokiSDK) return poki();
  if (w.CrazyGames?.SDK) return crazy();
  return dev();
}

export const ads: AdProvider = pick();
