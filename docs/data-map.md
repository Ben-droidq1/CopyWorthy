# Velocity data map

What the Velocity API actually gives us, verified against the live service on
2026-12-08. The OpenAPI document we read is saved at
[`docs/velocity-openapi.json`](./velocity-openapi.json) (OpenAPI 3.0.0, version
1.0.0, 101 paths).

Base URL: `https://data.velocity.exchange` — no API key, no auth headers.

---

## TL;DR

| Question | Answer |
| --- | --- |
| Where do I get a wallet's subaccounts? | `GET /authority/{wallet}/accounts` |
| Where do I get closed trades? | **Nowhere, directly, for history.** Reconstruct from fills in `/user/{accountId}/trades/{year}/{month}`. `/user/{accountId}/positions` is a rolling 31-day view only. |
| Does history go back to 2022? | **No.** All data starts **2026-07-06**. Earlier years are accepted by the path but return `{ records: [] }`. |
| Do old Drift-era trades (pre-April 2026) show up? | **No.** See [Data availability](#data-availability). |
| Do I divide base by 1e9 and quote by 1e6? | **No.** Every monetary field is already a human-readable decimal string. Dividing would be wrong by 1e9 / 1e6. |
| How do I page? | `meta.nextPage`. Its type is not stable: opaque cursor string on rolling endpoints, integer/null on dated endpoints, and dated endpoints often return the entire month in one response. |
| Where is equity for leverage? | `/user/{accountId}/snapshots/trading?days=1..100`, daily, **max 100 days back**. Older trades need the estimated-leverage fallback. |
| Where are prices for the follower model? | `/market/{symbol}/candles/{resolution}`. `startTs` must be **newer** than `endTs`; results come back newest-first. |

---

## 1. Identity: wallet ≠ account

Velocity separates the signing wallet (the **authority**) from the trading
accounts (subaccounts). Every per-trade endpoint takes an `accountId`, never the
wallet.

```
wallet (authority, base58)
  └── /authority/{wallet}/accounts
        └── accounts[] { accountId, subAccountId, name }
```

Example from the probe:

```json
{
  "success": true,
  "builderRevenueShareAccount": { "accountId": "CEmA...", "totalBuilderRewards": "0" },
  "revenueShareEscrow": { "accountId": "JB4v...", "approvedBuilders": [] },
  "accounts": [
    {
      "accountId": "48bCa1vEDeeGnBHi6FS1T9ZnMCy1AbV7J66QmdAqB3ct",
      "subAccountId": 0,
      "name": "Main Account"
    }
  ]
}
```

Notes:

- The response also contains `builderRevenueShareAccount` and
  `revenueShareEscrow`. **These are not trading subaccounts** — ignore them when
  building a report.
- A wallet can have several entries in `accounts[]` (subAccountId 0, 1, 2…).
  Trades must be fetched per `accountId` and merged.
- `subAccountId` is only an index; `accountId` is the value used in every other
  endpoint.
- This endpoint is marked **BETA** in the spec. It is the only way to map a
  wallet to its accounts, and there is no reverse lookup.
- A wallet with zero entries has never traded on Velocity.

## 2. Endpoint map

Everything Copyworthy needs, and where it comes from.

| Need | Endpoint | Window / behaviour |
| --- | --- | --- |
| Wallet → subaccounts | `GET /authority/{authorityId}/accounts` | Current state. BETA. |
| Fills, rolling | `GET /user/{accountId}/trades` | Last 31 days, 20 per page, cursor in `meta.nextPage`. |
| Fills, historical | `GET /user/{accountId}/trades/{year}/{month}` | Whole month; usually one response. Year ≥ 2022 accepted, **data only from 2026-07**. |
| Fills, one market | `GET /user/{accountId}/trades/{symbol}` | Last 31 days. |
| Closed positions | `GET /user/{accountId}/positions` | **Last 31 days only.** 20 orders per page, cursor. No dated variant exists. |
| Funding | `GET /user/{accountId}/fundingPayments/{year}/{month}` | Whole month in one response (1,047 records observed). |
| Funding, rolling | `GET /user/{accountId}/fundingPayments` | Last 31 days. |
| Liquidations | `GET /user/{accountId}/liquidations/{year}/{month}` | Whole month. |
| Liquidations, rolling | `GET /user/{accountId}/liquidations` | Last 31 days. |
| Equity snapshots | `GET /user/{accountId}/snapshots/trading?days=N` | Daily, `N` = 1…100. **Max 100 days.** |
| Equity, all subaccounts | `GET /authority/{authorityId}/snapshots/trading?days=N` | Same cap; groups by `accountId`. |
| Settled PnL | `GET /user/{accountId}/settlePnl/{year}/{month}` | Whole month. Useful as a cross-check, not required. |
| Prices for copy model | `GET /market/{symbol}/candles/{resolution}` | `resolution` ∈ `1,5,15,60,240,D,W,M`. `limit` 1…1000. |
| Market-wide fills | `GET /market/{symbol}/trades/{year}/{month}/{day}` | 20 per page. Used by `scripts/probe.ts` for the era check. |
| Current account state | `GET /user/{accountId}` | Balance, collateral, open positions/orders. |
| Discovery | `GET /stats/leaderboard?start=&end=&sort=pnl\|volume` | Current-period leaderboard. Historical ranges return empty. |
| Dated discovery | `GET /stats/taker-leaderboard/{year}/{month}`, `/stats/maker-leaderboard/{year}/{month}` | Returns `authority` + `accounts[]`. Empty before 2026-07. |

## 3. Record shapes

### 3.1 Fills — `/user/{accountId}/trades[...]`

One record = one fill. This is the raw material for historical trades.

```jsonc
{
  "ts": 1796653501,              // unix seconds
  "txSig": "3jQE...", "txSigIndex": 0, "slot": 478619672,
  "action": "fill", "actionExplanation": "orderFilledWithAmm",
  "marketIndex": 0, "marketType": "perp", "marketFilter": "perp",
  "symbol": "SOL-PERP",
  "baseAssetAmountFilled": "10.000000000",   // SOL, already human units
  "quoteAssetAmountFilled": "608.860632",    // USD, already human units
  "oraclePrice": "60.847826",
  "takerFee": "0.115685", "makerRebate": "0.000000",
  "fillerReward": "0.011568", "referrerReward": "0.024354",
  "user": "48bC...", "taker": "48bC...", "maker": "",
  "takerOrderDirection": "long", "makerOrderDirection": "",
  "takerExistingQuoteEntryAmount": "702.472778",
  "takerExistingBaseAssetAmount": "",
  "makerExistingQuoteEntryAmount": "", "makerExistingBaseAssetAmount": ""
}
```

**The maker/taker trap.** The wallet is not always the taker. In the probe
wallet, 213 of 642 fills were maker fills. On those rows:

- Direction is `makerOrderDirection`, not `takerOrderDirection`
  (`takerOrderDirection` is the counterparty's and is sometimes `""`).
- Entry notional is `makerExistingQuoteEntryAmount` / `makerExistingBaseAssetAmount`.
- Fee is `makerRebate`, which is **negative** (a rebate). `takerFee` on that row
  belongs to the counterparty.

Rule: `role = taker === accountId ? "taker" : maker === accountId ? "maker" : "other"`
and only then read the matching `*Direction` / `*Existing*` / fee fields.

`baseExisting*` is often an empty string even when `quoteExisting*` is
populated. Treat empty as unknown, not zero, and track position size from the
fills themselves.

### 3.2 Closed positions — `/user/{accountId}/positions`

A closing fill aggregated by order, with the position's entry notional attached.

```jsonc
{
  "ts": 1796653501,
  "symbol": "SOL-PERP",
  "baseClosedForPnl": "10.000000000",
  "baseAssetAmountFilled": "10.000000000",
  "quoteAssetAmountFilled": "608.860632",
  "userFee": "0.115685",
  "takerOrderDirection": "long",          // the closing order's direction
  "takerExistingQuoteEntryAmount": "702.472778",
  "userExistingQuoteEntryAmount": "702.472778",
  "userExistingBaseAssetAmount": "",
  "bitFlags": 0
}
```

This is the cleanest source for recent trades: `baseClosedForPnl` is the size
that was actually closed, `quoteAssetAmountFilled` is the exit notional, and
`*ExistingQuoteEntryAmount` is the entry notional of the position at that
moment. **But there is no `/positions/{year}/{month}`**, so anything older than
31 days has to be rebuilt from fills.

Two useful consequences:

- These records are **closing** fills by definition, so the position side is the
  **opposite** of the closing order's direction. `takerOrderDirection: "long"`
  on a position record means a short was bought back.
- Realised PnL for the record is
  `short ? entryNotional − exitNotional : exitNotional − entryNotional`, minus
  `userFee` (and plus any funding allocated to the window). No price pairing is
  needed for the recent window.


### 3.3 Funding — `/user/{accountId}/fundingPayments/{year}/{month}`

```jsonc
{
  "ts": 1796079660,
  "userAuthority": "D339...",     // the only place a wallet appears in trade-adjacent data
  "user": "48bC...",
  "marketIndex": 0,
  "fundingPayment": "1.189590",   // USD, positive = paid, negative = received
  "baseAssetAmount": "-1333.000000000",
  "userLastCumulativeFunding": "5.549514332",
  "ammCumulativeFundingLong": "5.550406748",
  "ammCumulativeFundingShort": "5.550406748"
}
```

Allocate funding to a trade by market and by time inside the position's
open→close window. `fundingPayment > 0` is a cost.

### 3.4 Liquidations — `/user/{accountId}/liquidations/{year}/{month}`

A wide record; the useful fields are:

```jsonc
{
  "ts": 1796…,
  "liquidationType": "liquidatePerp",
  "user": "48bC…", "liquidator": "…",
  "bankrupt": false,
  "liquidatePerp_marketIndex": 0,
  "liquidatePerp_baseAssetAmount": "…",
  "liquidatePerp_quoteAssetAmount": "…",
  "liquidatePerp_liquidatorFee": "…",
  "liquidatePerp_ifFee": "…"
}
```

Many `liquidateSpot_*`, `perpBankruptcy_*` etc. fields are present and null /
zero depending on `liquidationType`. Count records per market for the drawdown
penalty and the liquidation flags.

### 3.5 Snapshots — `/user/{accountId}/snapshots/trading?days=N`

Daily points, **newest first**, max 100 days.

```jsonc
{
  "ts": 1796601600,                 // midnight UTC
  "accountBalance": "13941.063088", // equity, USD
  "unrealizedPnl": "2051.058127",
  "cumulativeRealizedPnl": "17554.230034",
  "unsettledPnl": "325.665764",
  "cumulativeSettledPnl": "19492.045516",
  "cumulativeFunding": "285.946705",
  "cumulativeFeePaid": "80.991338",
  "cumulativeFeeRebate": "3.017426",
  "cumulativeTakerVolume": "426268.216061",
  "cumulativeMakerVolume": "120701.356190"
}
```

`accountBalance` at a trade's open time is the equity denominator for
leverage. Because only 100 days are available, leverage for older trades must
be estimated and labelled as such.

### 3.6 Candles — `/market/{symbol}/candles/{resolution}`

```jsonc
{
  "ts": 1796684400,
  "fillOpen": 59.1425, "fillHigh": 59.1425, "fillLow": 59.1425, "fillClose": 59.1425,
  "oracleOpen": 59.156824, "oracleHigh": 59.157243,
  "oracleLow": 59.09135, "oracleClose": 59.092452,
  "quoteVolume": 0, "baseVolume": 0
}
```

- Query: `?startTs=<newer>&endTs=<older>&limit=<1..1000>`.
  `startTs` **must be greater than** `endTs`, otherwise HTTP 400
  `"Start timestamp must be after end timestamp"`.
- Results are **newest-first** and start at the bucket containing `startTs`.
- Use `fillClose`/`fillOpen` for the follower's execution price; `oracle*` is an
  alternative reference. The probe saves 1-minute candles for the day around
  the newest fill.

## 4. Units: do not scale

The brief says to divide base amounts by `1e9` and quote amounts by `1e6`. The
live API already does this. Verified with the probe:

```
symbol                SOL-PERP
baseAssetAmountFilled 10.000000000      → 10 SOL, not 10e9
quoteAssetAmountFilled 608.860632       → $608.86, not $608,860,632
oraclePrice           60.847826         → $60.85
accountBalance        13941.063088      → $13,941.06
fundingPayment        1.189590          → $1.19
```

`10 × 60.847826 = 608.48 ≈ 608.86`, so base and quote are in the same units as
the oracle price. Applying `/1e9` and `/1e6` would make every trade and balance
one billion / one million times too small.

Decision: keep **one** parsing function (`toNumber`) for every monetary string.
It parses the decimal, validates `Number.isFinite`, and does **not** apply a
scale factor. If a future endpoint turns out to be raw, the scale constant lives
in that one module.

## 5. Pagination

`meta.nextPage` is the paging token, but its shape depends on the endpoint:

| Endpoint family | `nextPage` | Observed behaviour |
| --- | --- | --- |
| `/trades`, `/positions`, `/fundingPayments`, `/liquidations` (rolling) | base64 **string** cursor | 20 records per page; pass as `?page=<cursor>` |
| `/{year}/{month}` dated endpoints | **number** or `null` | Usually `null` on page 1 because the whole month is returned |
| `positions` | base64 string | 20 orders per page, cursor works |

Evidence: `/user/.../trades/2026/11` returned **473 records with
`nextPage: null`** in one response, even though the spec advertises
`maxItems: 20`. `/user/.../fundingPayments/2026/11` returned 1,047 records in one
page. Do not assume a page size; loop while `nextPage` is non-null and stop
after a sane cap.

## 6. Data availability

The dated paths accept any year ≥ 2022, but the store behind them starts on
**2026-07-06**. Probed SOL-PERP, BTC-PERP and ETH-PERP by day:

| Date | SOL-PERP fills |
| --- | --- |
| 2026-12-01 | 19 (first page) |
| 2026-10-01 | 23 |
| 2026-08-01 | 4 |
| 2026-07-10 | 26 |
| **2026-07-06** | **13** |
| 2026-07-05 | 0 |
| 2026-07-01 | 0 |
| 2026-06-01 | 0 |
| 2026-04-01 | 0 |
| 2026-01-01 | 0 |
| 2025-06-01 | 0 |
| 2024-03-01 | 0 |
| 2023-06-01 | 0 |
| 2022-06-01 | 0 |

Every pre-2026-07-06 request returns **HTTP 200** with an empty `records`
array — it is not an error, so absence has to be detected explicitly.

Candles agree: 1-minute SOL-PERP candles exist for 2026-07-06 and return zero
for 2026-07-05. `/stats/taker-leaderboard/2024/3` also returns an empty
`leaderboard` with `lastUpdated: null`.

### Answer to the Step 0 question

**Old Drift-era trades (anything before April 2026) do not show up.** Velocity's
public history begins 2026-07-06 across market fills, candles and leaderboards.
A wallet's report can therefore only cover roughly July 2026 onward, and any
design that assumes a multi-year track record will not work with this source.

The probe wallet confirms it at the account level: 642 fills, earliest
**2026-10-04T17:19:15Z**, latest **2026-12-07T14:25:01Z**.

## 7. Deviations from the brief

1. **Amounts are already decimalised.** No `1e9` / `1e6` division. (Section 4.)
2. **There is no dated closed-positions endpoint.** `/positions` is a rolling
   31-day view. Historical trades must be derived from monthly fills.
3. **History does not go back to 2022.** It starts 2026-07-06. (Section 6.)
4. **`meta.nextPage` is not uniform.** Cursor string on rolling endpoints,
   number/null on dated ones; dated endpoints often return a full month in one
   page despite the spec's `maxItems: 20`.
5. **Snapshots stop at 100 days.** Leverage for older trades cannot use a real
   snapshot and must be estimated and flagged.
6. **Candle time window is reversed.** `startTs` must be newer than `endTs`;
   records are newest-first.
7. **Historical leaderboards are empty.** `/stats/leaderboard?start=&end=`
   returns nothing for past windows; only current-period and recent monthly
   taker/maker leaderboards have data.
8. **Trade rows are fills, not positions.** 213/642 probe fills were maker
   fills where direction, entry and fee live in the `maker*` fields.
9. **Wallet ↔ account mapping is one-way and BETA.** `/authority/{wallet}/accounts`
   is the only route; records do not carry the authority except funding's
   `userAuthority`.
10. **`/user/{accountId}/positions` records are closing fills.** `baseClosedForPnl`
    is the closed size, not the position's lifetime size; a partial close
    produces its own record.

## 8. Implications for the build

- **Trade construction:** page monthly fills per subaccount, split by role
  (taker/maker), track signed position size per `marketIndex`, pair opening and
  closing fills FIFO, and attach funding by market within the holding window.
  Use `/positions` for the recent 31 days as a cross-check, not as the primary
  source.
- **Leverage:** `size / accountBalance` at open, using the nearest daily
  snapshot within 100 days; otherwise estimate from account state and mark
  `leverageEstimated: true`. Never silently invent it.
- **Copy-ability:** candles are available per symbol from 2026-07-06, so every
  trade in a report is coverable. Fetch one candle window per trade
  (`startTs = exit + 30s`, `endTs = entry - 30s`) at a resolution that keeps
  the request count sane (1m for ≤ 1 day, 5m/60m for longer holds), and cache by
  `symbol + resolution + day` because trades cluster.
- **Caching:** month endpoints are immutable once the month closes, so cache
  past months forever; the current month for 5 minutes (as specified).
- **Rate limit:** 4 concurrent is comfortable; 429s are rare but the client
  still retries with backoff.

## 9. Probe tool

```bash
node scripts/probe.ts <wallet> [--months 36] [--stop-after-empty 6] [--out fixtures]
# or
npm run probe -- <wallet>
```

It writes:

```
fixtures/<wallet>/
  accounts.json
  era-probe.json                  # market-wide coverage by date
  summary.json                    # machine-readable summary
  <accountId>/
    positions-1.json …            # up to 3 pages (60 recent closed positions)
    snapshots.json                # 100 days of daily equity
    trades-YYYY-MM.json           # every month scanned
    funding-YYYY-MM.json
    liquidations-YYYY-MM.json
    candles-SOL-PERP-1m-YYYY-MM-DD.json
    summary.json
```

Run against `D339PUapa7kxBLArE1YNsJ3APKt3HGANXpbZBTvJ5jHL` on 2026-12-08:

```
1 subaccount · 642 trades · 2,231 funding records · 0 liquidations
earliest trade 2026-10-04T17:19:15Z · latest 2026-12-07T14:25:01Z
months with trades: 2026-10, 2026-11, 2026-12
```

The saved fixtures are the input for the Step 3 calculation tests.
