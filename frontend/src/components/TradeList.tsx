import { useEffect, useState } from 'react'
import type { Trade } from '../types'
import {
  formatHold,
  formatNumber,
  formatPct,
  formatPrice,
  formatSignedUsd,
  timeAgo,
} from '../lib/format'
import { formatLeverage } from '../lib/report'
import { ArrowRightIcon } from './Icons'

interface TradeListProps {
  trades: Trade[]
  totalTrades: number
  idPrefix?: string
}

const PAGE_SIZE = 6

export function TradeList({
  trades,
  totalTrades,
  idPrefix = 'report',
}: TradeListProps) {
  const [page, setPage] = useState(0)
  const pageCount = Math.max(1, Math.ceil(trades.length / PAGE_SIZE))
  const current = Math.min(page, pageCount - 1)
  const start = current * PAGE_SIZE
  const visible = trades.slice(start, start + PAGE_SIZE)
  const first = trades.length === 0 ? 0 : start + 1
  const last = Math.min(start + PAGE_SIZE, trades.length)

  useEffect(() => {
    setPage(0)
  }, [trades])

  return (
    <section className="trades" aria-labelledby={`${idPrefix}-trades-title`}>
      <div className="trades__head">
        <div>
          <h3 id={`${idPrefix}-trades-title`} className="trades__title">
            Recent trades
          </h3>
          <p className="trades__sub">
            Showing {first}–{last} of {trades.length} recent fills ·{' '}
            {formatNumber(totalTrades)} tracked swaps
          </p>
        </div>
        <span className="trades__meta">Unadjusted · raw fills · high-leverage marked</span>
      </div>

      <div className="trades__scroll">
        <table className="trades__table">
          <caption className="sr-only">
            Recent trades for this wallet, including size, entry and exit price,
            leverage, profit and loss, and holding time. Trades at 3x leverage or
            higher are marked as high leverage.
          </caption>
          <thead>
            <tr>
              <th scope="col">Asset</th>
              <th scope="col">Side</th>
              <th scope="col">Size</th>
              <th scope="col">Entry → Exit</th>
              <th scope="col">Leverage</th>
              <th scope="col">PnL</th>
              <th scope="col">Held</th>
              <th scope="col">When</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((trade) => {
              const positive = trade.pnlUsd >= 0
              const highLeverage = trade.leverage >= 3
              return (
                <tr key={trade.id}>
                  <td data-label="Asset">
                    <span className="trade-token">
                      <span className="trade-token__mark" aria-hidden="true">
                        {trade.token.slice(0, 2)}
                      </span>
                      <span className="trade-token__copy">
                        <span className="trade-token__symbol">{trade.token}</span>
                        <span className="trade-token__name">{trade.tokenName}</span>
                      </span>
                    </span>
                  </td>
                  <td data-label="Side">
                    <span
                      className={`trade-side trade-side--${trade.side.toLowerCase()}`}
                    >
                      {trade.side}
                    </span>
                  </td>
                  <td data-label="Size" className="num">
                    ${formatNumber(trade.sizeUsd)}
                  </td>
                  <td data-label="Entry → Exit" className="num trade-prices">
                    <span>${formatPrice(trade.entryPrice)}</span>
                    <span className="trade-prices__arrow" aria-hidden="true">
                      →
                    </span>
                    <span>${formatPrice(trade.exitPrice)}</span>
                  </td>
                  <td data-label="Leverage" className="num">
                    <span
                      className={`trade-lev ${highLeverage ? 'trade-lev--high' : ''}`}
                    >
                      {formatLeverage(trade.leverage)}
                      {highLeverage && (
                        <span className="trade-lev__flag">High</span>
                      )}
                    </span>
                  </td>
                  <td
                    data-label="PnL"
                    className={`num ${positive ? 'is-positive' : 'is-negative'}`}
                  >
                    <span className="trade-pnl">
                      <strong>{formatSignedUsd(trade.pnlUsd)}</strong>
                      <span>{formatPct(trade.pnlPct, true)}</span>
                    </span>
                  </td>
                  <td data-label="Held" className="num">
                    {formatHold(trade.heldHours)}
                  </td>
                  <td data-label="When" className="trade-when">
                    {timeAgo(trade.executedAt)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="trades__pager">
          <span className="trades__page" aria-live="polite">
            Page {current + 1} of {pageCount}
          </span>
          <div className="trades__pager-actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setPage(current - 1)}
              disabled={current === 0}
            >
              <ArrowRightIcon size={13} className="is-back" />
              Prev
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setPage(current + 1)}
              disabled={current >= pageCount - 1}
            >
              Next
              <ArrowRightIcon size={13} />
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
