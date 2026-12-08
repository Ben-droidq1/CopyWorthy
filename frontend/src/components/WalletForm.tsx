import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useApp } from '../store/AppStore'
import { isValidAddress, normalizeAddress } from '../lib/format'
import { ArrowRightIcon } from './Icons'

type Variant = 'hero' | 'compact' | 'bar'

interface WalletFormProps {
  variant?: Variant
  onSubmitted?: () => void
}

export function WalletForm({ variant = 'hero', onSubmitted }: WalletFormProps) {
  const { wallet, status, error, scoreWallet } = useApp()
  const [value, setValue] = useState(wallet ?? '')
  const [localError, setLocalError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const errorId = `${id}-error`
  const loading = status === 'loading'

  useEffect(() => {
    if (wallet && document.activeElement !== inputRef.current) {
      setValue(wallet)
    }
  }, [wallet])

  const displayError =
    localError ?? (variant === 'hero' && !loading ? error : null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const address = normalizeAddress(value)
    if (!isValidAddress(address)) {
      setLocalError(
        'Enter a valid Solana address: 32–44 base58 characters.',
      )
      inputRef.current?.focus()
      return
    }
    setLocalError(null)
    onSubmitted?.()
    await scoreWallet(address, { scroll: 'smooth' })
  }

  return (
    <form
      className={`wallet-search wallet-search--${variant}`}
      onSubmit={handleSubmit}
      aria-busy={loading}
      noValidate
    >
      <div className="wallet-search__label-row">
        <label
          className={variant === 'bar' ? 'sr-only' : 'wallet-search__label'}
          htmlFor={id}
        >
          {variant === 'hero'
            ? 'Solana wallet address'
            : variant === 'compact'
              ? 'Score another wallet'
              : 'Solana wallet address'}
        </label>
        {variant === 'hero' && (
          <span className="wallet-search__hint">30-day lookback</span>
        )}
      </div>

      <div className="wallet-search__row">
        <div className="wallet-search__field">
          <span className="wallet-search__chain" aria-hidden="true">
            SOL
          </span>
          <input
            ref={inputRef}
            id={id}
            className="wallet-search__input"
            type="text"
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              if (localError) setLocalError(null)
            }}
            placeholder={
              variant === 'hero'
                ? 'Paste any Solana wallet address'
                : 'Paste a Solana address'
            }
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={Boolean(displayError)}
            aria-describedby={displayError ? errorId : undefined}
          />
        </div>

        <button
          type="submit"
          className="wallet-search__submit"
          disabled={loading}
          aria-label={variant === 'bar' ? 'Score wallet' : undefined}
        >
          {loading ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {variant !== 'bar' && (
                <span className="wallet-search__submit-label">Scoring…</span>
              )}
            </>
          ) : (
            <>
              {variant === 'bar' ? (
                <ArrowRightIcon size={17} />
              ) : (
                <>
                  <span className="wallet-search__submit-label">
                    {variant === 'hero' ? 'Score this wallet' : 'Score wallet'}
                  </span>
                  <ArrowRightIcon size={16} />
                </>
              )}
            </>
          )}
        </button>
      </div>

      {displayError && (
        <p className="wallet-search__error" id={errorId} role="alert">
          {displayError}
        </p>
      )}
    </form>
  )
}
