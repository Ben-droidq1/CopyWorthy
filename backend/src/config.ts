/**
 * Every tunable number lives here. Scoring thresholds, cache lifetimes,
 * history limits, copy assumptions and flag cut-offs are all in this file.
 */

const MINUTE = 60_000

export const config = {
  server: {
    port: Number(process.env.PORT ?? 8787),
    host: process.env.HOST ?? undefined,
    /** Frontend dev server. Add deployed origins through FRONTEND_ORIGINS. */
    frontendOrigins: (process.env.FRONTEND_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  },

  velocity: {
    baseUrl: process.env.VELOCITY_BASE_URL ?? 'https://data.velocity.exchange',
    userAgent: 'copyworthy-backend/1.0',
    /** Upstream requests in flight at once. */
    concurrency: 4,
    timeoutMs: 20_000,
    /** Extra attempts after the first try. */
    retries: 3,
    retryBaseDelayMs: 300,
    /** Safety cap so a runaway cursor cannot loop forever. */
    maxPages: 100,
  },

  cache: {
    closedMonthTtlMs: Number.POSITIVE_INFINITY,
    currentMonthTtlMs: 5 * MINUTE,
    reportTtlMs: 15 * MINUTE,
    accountsTtlMs: 5 * MINUTE,
    snapshotsTtlMs: 5 * MINUTE,
    positionsTtlMs: 5 * MINUTE,
    candlesTtlMs: 5 * MINUTE,
  },

  history: {
    monthsToScan: 36,
    stopAfterEmptyMonths: 6,
    /** Latest fills kept per subaccount. */
    maxFills: 2_000,
    /** `/positions` is a 31-day cross-check only. */
    maxPositionPages: 5,
    snapshotDays: 100,
  },

  leverage: {
    /** A snapshot further than this from the open time makes leverage estimated. */
    estimatedIfSnapshotOlderThanDays: 7,
    /** Equity used when no snapshot exists. Always marked estimated. */
    fallbackEquityUsd: 10_000,
    /**
     * Daily snapshots can be stale next to an intraday deposit, which produces
     * impossible ratios. Clamp to a plausible perps maximum and mark estimated.
     */
    maxPlausibleLeverage: 100,
  },

  scoring: {
    minTrades: 20,
    weights: {
      drawdown: 25,
      consistency: 25,
      leverage: 20,
      payoff: 15,
      holding: 15,
    },
    drawdown: {
      /** 10% max drawdown scores 100. */
      best: 0.1,
      /** 60% max drawdown scores 0. */
      worst: 0.6,
      /** Points removed per liquidation. */
      liquidationPenalty: 20,
      liquidationPenaltyCap: 60,
    },
    consistency: {
      /** Best trade this share of profit scores 100. */
      bestShare: 0.2,
      /** Best trade this share of profit scores 0. */
      worstShare: 0.7,
      /** How much of the consistency score comes from profitable months. */
      monthlyWeight: 0.5,
    },
    leverage: {
      /** Average leverage at or below this scores 100. */
      best: 3,
      /** Average leverage at or above this scores 0. */
      worst: 25,
      /** Flat penalty when peak leverage reaches the threshold. */
      peakPenaltyThreshold: 50,
      peakPenalty: 15,
      /** Flat penalty when leverage rises after losses. */
      revengePenalty: 20,
    },
    payoff: {
      /** Deliberately curved anchors: [profit factor, score]. */
      anchors: [
        [0.8, 0],
        [1.0, 40],
        [1.5, 75],
        [2.5, 100],
      ] as Array<[number, number]>,
    },
    holding: {
      /** Losers held the same time as winners scores 100. */
      ratioBest: 1,
      /** Losers held three times as long scores 0. */
      ratioWorst: 3,
    },
    grades: [
      { grade: 'A' as const, min: 80, max: 100 },
      { grade: 'B' as const, min: 65, max: 79.999 },
      { grade: 'C' as const, min: 50, max: 64.999 },
      { grade: 'D' as const, min: 35, max: 49.999 },
      { grade: 'F' as const, min: 0, max: 34.999 },
    ],
  },

  flags: {
    luckyTrade: { warning: 0.5, danger: 0.7 },
    peakLeverage: { warning: 25, danger: 50 },
    liquidation: { warning: 1, danger: 3 },
    /** Under this many closed trades, add the small-sample flag. */
    smallSampleTrades: 40,
    /** No closed trade for this many days means inactive. */
    inactiveDays: 90,
    /** Funding above this share of gross profit is a warning. */
    fundingShareOfProfit: 0.1,
    /** Leverage must rise by at least this factor after losses to count as revenge. */
    revengeLeverageJump: 1.5,
  },

  copy: {
    /** Seconds after the trader on entry and exit. */
    delaySeconds: 30,
    /** Slippage per side, in basis points. */
    slippageBps: 10,
    startEquityUsd: 10_000,
    /** Candle resolution per holding length, longest first. */
    candleResolutions: [
      { maxHoldSeconds: 3_600, resolution: '1' },
      { maxHoldSeconds: 6 * 3_600, resolution: '5' },
      { maxHoldSeconds: 24 * 3_600, resolution: '15' },
      { maxHoldSeconds: 7 * 24 * 3_600, resolution: '60' },
      { maxHoldSeconds: Number.POSITIVE_INFINITY, resolution: '240' },
    ],
    candleLimit: 1_000,
  },

  report: {
    /** Number of leading/trailing characters kept in a display label. */
    labelLength: 4,
    /** Daily sparkline length on leaderboard rows. */
    sparklineDays: 14,
  },
} as const

export type AppConfig = typeof config
