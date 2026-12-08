import {
  COPY_ASSUMPTIONS,
  GRADE_BANDS,
  SUB_SCORES,
  gradeTone,
} from '../lib/score'

export function HowItWorks() {
  return (
    <section id="how-it-works" className="how" aria-labelledby="how-title">
      <div className="container">
        <div className="how__head">
          <div>
            <p className="eyebrow eyebrow--light">
              03 <span className="eyebrow__sep" aria-hidden="true">/</span> Method
            </p>
            <h2 id="how-title" className="section-title section-title--light">
              How the score works<span className="section-title__dot">.</span>
            </h2>
          </div>
          <p className="how__intro">
            Five signals, one weighted average, and a copy simulation over 30
            days of Solana swaps that asks the only question that matters: would
            a normal person have made the same money?
          </p>
        </div>

        <div className="how__grid">
          <article className="how__col">
            <p className="how__num">01</p>
            <h3 className="how__col-title">Five weighted signals</h3>
            <ul className="how-signals">
              {SUB_SCORES.map((signal) => (
                <li className="how-signal" key={signal.key}>
                  <div className="how-signal__top">
                    <span className="how-signal__label">{signal.label}</span>
                    <span className="how-signal__weight">{signal.weight}%</span>
                  </div>
                  <p className="how-signal__desc">{signal.description}</p>
                </li>
              ))}
            </ul>
          </article>

          <article className="how__col">
            <p className="how__num">02</p>
            <h3 className="how__col-title">Grade bands</h3>
            <p className="how__copy">
              The weighted average is rounded to a whole number, then mapped to
              a grade. Ties are broken by raw PnL on the leaderboard.
            </p>
            <div className="grade-scale" aria-label="Copyworthy grade bands">
              {GRADE_BANDS.map((band) => (
                <div
                  className={`grade-band grade-band--${gradeTone(band.grade)}`}
                  key={band.grade}
                >
                  <span className="grade-band__letter">{band.grade}</span>
                  <span className="grade-band__range">
                    {band.grade === 'A+'
                      ? `${band.min}+`
                      : `${band.min}–${band.max}`}
                  </span>
                </div>
              ))}
            </div>
            <div className="how__note-box">
              <span className="how__note-mark" aria-hidden="true">
                !
              </span>
              <p>
                A high raw PnL does not guarantee a high grade. Lucky months,
                concentrated bets, and speed-dependent edges are discounted.
              </p>
            </div>
          </article>

          <article className="how__col">
            <p className="how__num">03</p>
            <h3 className="how__col-title">Copy-ability assumptions</h3>
            <ul className="how-assumptions">
              {COPY_ASSUMPTIONS.map((assumption) => (
                <li key={assumption}>
                  <span className="how-assumptions__tick" aria-hidden="true">
                    +
                  </span>
                  {assumption}
                </li>
              ))}
            </ul>
            <p className="how__copy">
              We re-run the wallet&rsquo;s last 30 days of Solana swaps under
              those frictions. If the edge disappears, the score says so.
            </p>
            <div className="how__formula" aria-label="Scoring formula">
              <span>score</span>
              <span className="how__formula-eq">=</span>
              <span>Σ signal × weight</span>
            </div>
          </article>
        </div>

        <div className="how__disclaimer">
          <span className="how__disclaimer-mark" aria-hidden="true">*</span>
          <p>
            <strong>Not financial advice. Data may be incomplete.</strong> Scores
            are 30-day snapshots, not predictions. Wallet labels, returns, and
            trades in this demo are illustrative. Past performance does not
            guarantee future results. Copy trading carries risk, including the
            risk of losing more than you expect.
          </p>
        </div>
      </div>
    </section>
  )
}
