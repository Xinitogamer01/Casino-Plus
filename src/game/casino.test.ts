import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

interface CasinoEngine {
  SLOT_SYMBOLS: Array<{ id: string; label: string; payout3: number }>;
  REEL_WEIGHTS: string[];
  evaluateSlots: (
    reels: string[],
    bet: number
  ) => { win: number; multiplier: number; kind: string };
  createDeck: (rng?: () => number) => Array<{ rank: string; suit: string; isRed: boolean }>;
  getCardBlackjackValue: (card: { rank: string; suit: string; isRed: boolean }) => number;
  canSplitBlackjackHand: (
    cards: Array<{ rank: string; suit: string; isRed: boolean }>,
    currentBalance: number,
    bet: number,
    handCount: number
  ) => boolean;
  isSplitAcePair: (
    cards: Array<{ rank: string; suit: string; isRed: boolean }>
  ) => boolean;
  evaluateBlackjackHand: (
    cards: Array<{ rank: string; suit: string; isRed: boolean }>
  ) => { total: number; isBlackjack: boolean; isBust: boolean; soft: boolean };
  resolveBlackjackOutcome: (
    playerCards: Array<{ rank: string; suit: string; isRed: boolean }>,
    dealerCards: Array<{ rank: string; suit: string; isRed: boolean }>,
    bet: number,
    isSplitHand?: boolean
  ) => { result: string; payout: number; label: string };
  EURO_WHEEL_ORDER: number[];
  getRouletteColor: (num: number) => 'green' | 'red' | 'black';
  getEuropeanRouletteGridRows: () => number[][];
  evaluateRouletteBets: (
    betsByZone: Record<string, number>,
    winningNumber: number
  ) => { totalReturn: number; winningZones: string[]; color: string };
  needsRefill: (balance: number, activeBetInPlay: boolean) => boolean;
}

function loadCasinoEngineFromIndexHtml(): CasinoEngine {
  const htmlPath = path.resolve(process.cwd(), 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'index.html must contain an inline <script> block');

  const noopEl = {
    style: {},
    classList: {
      toggle: () => {},
      add: () => {},
      remove: () => {},
    },
    children: [],
    innerHTML: '',
    textContent: '',
    addEventListener: () => {},
    setAttribute: () => {},
    getContext: () => ({
      save: () => {},
      restore: () => {},
      scale: () => {},
      clearRect: () => {},
      beginPath: () => {},
      arc: () => {},
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      translate: () => {},
      rotate: () => {},
      fillText: () => {},
      createRadialGradient: () => ({ addColorStop: () => {} }),
    }),
    clientWidth: 180,
    clientHeight: 180,
    width: 180,
    height: 180,
  };

  const sandbox: Record<string, unknown> = {
    Math,
    Set,
    Object,
    Array,
    Number,
    String,
    parseInt,
    isNaN,
    URLSearchParams,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0,
    setTimeout: () => 0,
    localStorage: {
      getItem: () => null,
      setItem: () => {},
    },
    document: {
      body: { dataset: {} },
      getElementById: () => ({ ...noopEl }),
      querySelectorAll: () => [],
      querySelector: () => null,
      createElement: () => ({ ...noopEl }),
    },
  };
  sandbox.window = {
    devicePixelRatio: 1,
    location: { search: '' },
    addEventListener: () => {},
  };

  vm.runInNewContext(match[1], sandbox);
  const win = sandbox.window as { __CROWN_CASINO__?: CasinoEngine };
  assert.ok(win.__CROWN_CASINO__, 'window.__CROWN_CASINO__ must be defined');
  return win.__CROWN_CASINO__;
}

const engine = loadCasinoEngineFromIndexHtml();

const plain = <T>(val: T): T => JSON.parse(JSON.stringify(val));

test('Slots: triple symbols and pairs pay exact multipliers', () => {
  assert.deepEqual(plain(engine.evaluateSlots(['SEVEN', 'SEVEN', 'SEVEN'], 10)), {
    win: 250,
    multiplier: 25,
    kind: 'TRIPLE_SEVEN',
  });
  assert.deepEqual(plain(engine.evaluateSlots(['DIAMOND', 'DIAMOND', 'DIAMOND'], 25)), {
    win: 375,
    multiplier: 15,
    kind: 'TRIPLE_DIAMOND',
  });
  assert.deepEqual(plain(engine.evaluateSlots(['BELL', 'BELL', 'BELL'], 10)), {
    win: 100,
    multiplier: 10,
    kind: 'TRIPLE_BELL',
  });
  assert.deepEqual(plain(engine.evaluateSlots(['BAR', 'BAR', 'BAR'], 20)), {
    win: 120,
    multiplier: 6,
    kind: 'TRIPLE_BAR',
  });
  assert.deepEqual(plain(engine.evaluateSlots(['CHERRY', 'CHERRY', 'CHERRY'], 10)), {
    win: 40,
    multiplier: 4,
    kind: 'TRIPLE_CHERRY',
  });
  assert.deepEqual(plain(engine.evaluateSlots(['CHERRY', 'BAR', 'CHERRY'], 25)), {
    win: 50,
    multiplier: 2,
    kind: 'PAIR_CHERRY',
  });
  assert.deepEqual(plain(engine.evaluateSlots(['SEVEN', 'BAR', 'SEVEN'], 10)), {
    win: 20,
    multiplier: 2,
    kind: 'PAIR_SEVEN',
  });
  assert.deepEqual(plain(engine.evaluateSlots(['BAR', 'BELL', 'CHERRY'], 10)), {
    win: 0,
    multiplier: 0,
    kind: 'NONE',
  });
});

test('Blackjack: deck has 52 unique cards and hand evaluation handles soft aces & busts', () => {
  const deck = engine.createDeck();
  assert.equal(deck.length, 52);
  const unique = new Set(deck.map((c) => `${c.rank}${c.suit}`));
  assert.equal(unique.size, 52);

  const bj = engine.evaluateBlackjackHand([
    { rank: 'A', suit: '♠', isRed: false },
    { rank: 'K', suit: '♥', isRed: true },
  ]);
  assert.equal(bj.total, 21);
  assert.equal(bj.isBlackjack, true);
  assert.equal(bj.isBust, false);

  const multiAce = engine.evaluateBlackjackHand([
    { rank: 'A', suit: '♠', isRed: false },
    { rank: 'A', suit: '♦', isRed: true },
    { rank: '9', suit: '♣', isRed: false },
  ]);
  assert.equal(multiAce.total, 21);
  assert.equal(multiAce.isBlackjack, false);
  assert.equal(multiAce.soft, true);

  const busted = engine.evaluateBlackjackHand([
    { rank: '10', suit: '♠', isRed: false },
    { rank: '9', suit: '♦', isRed: true },
    { rank: '5', suit: '♣', isRed: false },
  ]);
  assert.equal(busted.total, 24);
  assert.equal(busted.isBust, true);
});

test('Blackjack: outcome payouts handle 3:2 blackjack, push, win, bust, and split 21 rules', () => {
  const ace = { rank: 'A', suit: '♠', isRed: false };
  const king = { rank: 'K', suit: '♥', isRed: true };
  const ten = { rank: '10', suit: '♣', isRed: false };
  const nine = { rank: '9', suit: '♦', isRed: true };
  const eight = { rank: '8', suit: '♠', isRed: false };

  const bjWin = engine.resolveBlackjackOutcome([ace, king], [ten, nine], 100);
  assert.equal(bjWin.result, 'BLACKJACK');
  assert.equal(bjWin.payout, 250);

  // Split hand 21 (e.g. A+K after splitting Aces) pays 1:1 (2x return), not 3:2 natural BJ
  const split21 = engine.resolveBlackjackOutcome([ace, king], [ten, nine], 100, true);
  assert.equal(split21.result, 'WIN');
  assert.equal(split21.payout, 200);

  // Split 21 loses to dealer natural Blackjack
  const splitVsNatBj = engine.resolveBlackjackOutcome([ace, king], [ace, ten], 100, true);
  assert.equal(splitVsNatBj.result, 'DEALER_BJ');
  assert.equal(splitVsNatBj.payout, 0);

  const push = engine.resolveBlackjackOutcome([ten, nine], [king, nine], 50);
  assert.equal(push.result, 'PUSH');
  assert.equal(push.payout, 50);

  const beat = engine.resolveBlackjackOutcome([ten, ten], [ten, eight], 25);
  assert.equal(beat.result, 'WIN');
  assert.equal(beat.payout, 50);

  const bust = engine.resolveBlackjackOutcome([ten, nine, eight], [ten, eight], 25);
  assert.equal(bust.result, 'BUST');
  assert.equal(bust.payout, 0);
});

test('Blackjack Split: validates matching ranks/values, Aces pair, balance, and hand limits', () => {
  const aceS = { rank: 'A', suit: '♠', isRed: false };
  const aceH = { rank: 'A', suit: '♥', isRed: true };
  const kingH = { rank: 'K', suit: '♥', isRed: true };
  const queenD = { rank: 'Q', suit: '♦', isRed: true };
  const eightS = { rank: '8', suit: '♠', isRed: false };
  const eightC = { rank: '8', suit: '♣', isRed: false };
  const sevenD = { rank: '7', suit: '♦', isRed: true };

  assert.equal(engine.canSplitBlackjackHand([eightS, eightC], 100, 25, 1), true);
  assert.equal(engine.canSplitBlackjackHand([kingH, queenD], 100, 25, 1), true);
  assert.equal(engine.canSplitBlackjackHand([aceS, aceH], 25, 25, 1), true);
  assert.equal(engine.canSplitBlackjackHand([eightS, sevenD], 100, 25, 1), false);
  assert.equal(engine.canSplitBlackjackHand([eightS, eightC], 24, 25, 1), false);
  assert.equal(engine.canSplitBlackjackHand([eightS, eightC], 100, 25, 2), false);
  assert.equal(engine.canSplitBlackjackHand([eightS, eightC, sevenD], 100, 25, 1), false);

  assert.equal(engine.isSplitAcePair([aceS, aceH]), true);
  assert.equal(engine.isSplitAcePair([aceS, kingH]), false);
});

test('Roulette: European wheel and 3x12 grid cover all 37 numbers (0-36) with accurate payouts', () => {
  assert.equal(engine.EURO_WHEEL_ORDER.length, 37);
  const nums = new Set(engine.EURO_WHEEL_ORDER);
  assert.equal(nums.size, 37);
  for (let i = 0; i <= 36; i++) {
    assert.equal(nums.has(i), true);
  }

  const rows = engine.getEuropeanRouletteGridRows();
  assert.equal(rows.length, 12);
  const gridNums = rows.flat();
  assert.equal(gridNums.length, 36);
  for (let i = 1; i <= 36; i++) {
    assert.equal(gridNums[i - 1], i);
  }

  let reds = 0;
  let blacks = 0;
  let greens = 0;
  for (let i = 0; i <= 36; i++) {
    const col = engine.getRouletteColor(i);
    if (col === 'red') reds++;
    else if (col === 'black') blacks++;
    else greens++;
  }
  assert.equal(greens, 1);
  assert.equal(reds, 18);
  assert.equal(blacks, 18);

  assert.equal(engine.getRouletteColor(0), 'green');
  assert.equal(engine.getRouletteColor(1), 'red');
  assert.equal(engine.getRouletteColor(2), 'black');
  assert.equal(engine.getRouletteColor(17), 'black');
  assert.equal(engine.getRouletteColor(36), 'red');

  // 0 wins zero bet at 36x return, loses red/black/even/odd/dozens
  const zeroSpin = engine.evaluateRouletteBets(
    { zero: 10, red: 25, even: 25, dozen1: 25 },
    0
  );
  assert.equal(zeroSpin.totalReturn, 360);
  assert.deepEqual(plain(zeroSpin.winningZones), ['zero']);

  // Straight-up bet on 17 (black, odd, dozen2) pays 36x plus outside wins
  const spin17 = engine.evaluateRouletteBets(
    { n17: 10, n36: 10, black: 25, odd: 10, dozen2: 50 },
    17
  );
  assert.equal(spin17.color, 'black');
  assert.equal(spin17.totalReturn, 10 * 36 + 25 * 2 + 10 * 2 + 50 * 3);
  assert.deepEqual(plain(spin17.winningZones), ['n17', 'black', 'odd', 'dozen2']);
});

test('Wallet: Free Refill triggers strictly when balance < 10 and no bet is active', () => {
  assert.equal(engine.needsRefill(0, false), true);
  assert.equal(engine.needsRefill(9, false), true);
  assert.equal(engine.needsRefill(10, false), false);
  assert.equal(engine.needsRefill(0, true), false);
});
