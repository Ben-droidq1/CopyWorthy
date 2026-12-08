import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react'
import type {
  ExampleWallet,
  LeaderboardEntry,
  Report,
  SortKey,
  ScoredReport,
} from '../types'
import { getExamples, getLeaderboard, getReport } from '../api/client'
import { isValidAddress, normalizeAddress } from '../lib/format'
import { readWalletFromUrl, writeWalletToUrl } from '../lib/url'

type Status = 'idle' | 'loading' | 'success' | 'error'
type LeaderboardStatus = 'loading' | 'ready' | 'error'
type ExamplesStatus = 'loading' | 'ready' | 'error'
type ScrollMode = 'smooth' | 'auto' | false

interface ScrollRequest {
  id: number
  behavior: 'smooth' | 'auto'
}

interface ScoreOptions {
  scroll?: ScrollMode
  keepHash?: boolean
}

interface AppState {
  wallet: string | null
  report: Report | null
  status: Status
  error: string | null
  leaderboard: LeaderboardEntry[]
  leaderboardStatus: LeaderboardStatus
  examples: ExampleWallet[]
  examplesStatus: ExamplesStatus
  sort: SortKey
  compareSelection: string[]
  compareOpen: boolean
  comparePair: [string, string] | null
  shareOpen: boolean
  scrollRequest: ScrollRequest | null
}

type Action =
  | {
      type: 'SCORE_START'
      address: string
      scrollRequest: ScrollRequest | null
    }
  | { type: 'SCORE_SUCCESS'; report: Report }
  | { type: 'SCORE_ERROR'; message: string }
  | { type: 'VALIDATION_ERROR'; message: string }
  | { type: 'LEADERBOARD_SUCCESS'; entries: LeaderboardEntry[] }
  | { type: 'LEADERBOARD_ERROR' }
  | { type: 'EXAMPLES_SUCCESS'; examples: ExampleWallet[] }
  | { type: 'EXAMPLES_ERROR' }
  | { type: 'SET_SORT'; sort: SortKey }
  | { type: 'TOGGLE_COMPARE'; address: string }
  | { type: 'CLEAR_COMPARE' }
  | { type: 'OPEN_COMPARE'; pair: [string, string] }
  | { type: 'CLOSE_COMPARE' }
  | { type: 'SET_SHARE'; open: boolean }

const initialState: AppState = {
  wallet: null,
  report: null,
  status: 'idle',
  error: null,
  leaderboard: [],
  leaderboardStatus: 'loading',
  examples: [],
  examplesStatus: 'loading',
  sort: 'score',
  compareSelection: [],
  compareOpen: false,
  comparePair: null,
  shareOpen: false,
  scrollRequest: null,
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'SCORE_START':
      return {
        ...state,
        wallet: action.address,
        report: null,
        status: 'loading',
        error: null,
        scrollRequest: action.scrollRequest,
      }
    case 'SCORE_SUCCESS':
      return {
        ...state,
        wallet: action.report.address,
        report: action.report,
        status: 'success',
        error: null,
      }
    case 'SCORE_ERROR':
      return {
        ...state,
        report: null,
        status: 'error',
        error: action.message,
      }
    case 'VALIDATION_ERROR':
      return {
        ...state,
        error: action.message,
      }
    case 'LEADERBOARD_SUCCESS':
      return {
        ...state,
        leaderboard: action.entries,
        leaderboardStatus: 'ready',
      }
    case 'LEADERBOARD_ERROR':
      return {
        ...state,
        leaderboardStatus: 'error',
      }
    case 'EXAMPLES_SUCCESS':
      return {
        ...state,
        examples: action.examples,
        examplesStatus: 'ready',
      }
    case 'EXAMPLES_ERROR':
      return {
        ...state,
        examplesStatus: 'error',
      }
    case 'SET_SORT':
      return { ...state, sort: action.sort }
    case 'TOGGLE_COMPARE': {
      const selected = state.compareSelection
      if (selected.includes(action.address)) {
        return {
          ...state,
          compareSelection: selected.filter((item) => item !== action.address),
        }
      }
      if (selected.length >= 2) return state
      return { ...state, compareSelection: [...selected, action.address] }
    }
    case 'CLEAR_COMPARE':
      return { ...state, compareSelection: [] }
    case 'OPEN_COMPARE':
      return {
        ...state,
        comparePair: action.pair,
        compareOpen: true,
      }
    case 'CLOSE_COMPARE':
      return { ...state, compareOpen: false }
    case 'SET_SHARE':
      return { ...state, shareOpen: action.open }
    default:
      return state
  }
}

export function comparePairFor(
  selection: string[],
  report: Report | null,
): [string, string] | null {
  if (selection.length === 2) {
    return [selection[0], selection[1]]
  }
  if (selection.length === 1 && report?.status === 'scored') {
    const current = report.address
    if (current !== selection[0]) {
      return [current, selection[0]]
    }
  }
  return null
}

interface AppContextValue extends AppState {
  isCompactHero: boolean
  currentReport: ScoredReport | null
  activeComparePair: [string, string] | null
  scoreWallet: (address: string, options?: ScoreOptions) => Promise<boolean>
  retryScore: () => Promise<boolean>
  reloadLeaderboard: () => void
  setSort: (sort: SortKey) => void
  toggleCompare: (address: string) => void
  clearCompare: () => void
  openCompare: (pair: [string, string]) => void
  closeCompare: () => void
  setShareOpen: (open: boolean) => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  const requestIdRef = useRef(0)
  const scrollIdRef = useRef(0)
  const lastAttemptRef = useRef<string | null>(null)
  const initialisedRef = useRef(false)

  const scoreWallet = useCallback(
    async (rawAddress: string, options: ScoreOptions = {}) => {
      const address = normalizeAddress(rawAddress)
      if (!isValidAddress(address)) {
        dispatch({
          type: 'VALIDATION_ERROR',
          message:
            'That does not look like a Solana wallet address. Use a base58 address of 32–44 characters.',
        })
        return false
      }

      const scrollMode: ScrollMode = options.scroll ?? 'smooth'
      const clearHash =
        options.keepHash !== undefined ? !options.keepHash : scrollMode !== false
      const requestId = requestIdRef.current + 1
      requestIdRef.current = requestId
      lastAttemptRef.current = address

      const scrollRequest: ScrollRequest | null = scrollMode
        ? { id: (scrollIdRef.current += 1), behavior: scrollMode }
        : null

      dispatch({ type: 'SCORE_START', address, scrollRequest })
      writeWalletToUrl(address, { clearHash })

      try {
        const report = await getReport(address)
        if (requestId !== requestIdRef.current) return false
        dispatch({ type: 'SCORE_SUCCESS', report })
        writeWalletToUrl(report.address, { clearHash })
        return true
      } catch (error) {
        if (requestId !== requestIdRef.current) return false
        dispatch({
          type: 'SCORE_ERROR',
          message:
            error instanceof Error && error.message
              ? error.message
              : 'The wallet could not be scored right now. Please try again.',
        })
        return false
      }
    },
    [],
  )

  const retryScore = useCallback(() => {
    const address = lastAttemptRef.current
    if (!address) return Promise.resolve(false)
    return scoreWallet(address, { scroll: 'smooth' })
  }, [scoreWallet])

  const reloadLeaderboard = useCallback(() => {
    void getLeaderboard()
      .then((entries) => dispatch({ type: 'LEADERBOARD_SUCCESS', entries }))
      .catch(() => dispatch({ type: 'LEADERBOARD_ERROR' }))
  }, [])

  const reloadExamples = useCallback(() => {
    void getExamples()
      .then((examples) => dispatch({ type: 'EXAMPLES_SUCCESS', examples }))
      .catch(() => dispatch({ type: 'EXAMPLES_ERROR' }))
  }, [])

  useEffect(() => {
    reloadLeaderboard()
    reloadExamples()
  }, [reloadLeaderboard, reloadExamples])

  useEffect(() => {
    if (initialisedRef.current) return
    initialisedRef.current = true

    const fromUrl = readWalletFromUrl()
    if (!fromUrl) return

    if (!isValidAddress(fromUrl)) {
      dispatch({
        type: 'VALIDATION_ERROR',
        message:
          'The shared wallet address is not valid. Enter a Solana address (32–44 base58 characters).',
      })
      return
    }

    const hasHash = Boolean(window.location.hash)
    void scoreWallet(fromUrl, {
      scroll: hasHash ? false : 'auto',
      keepHash: hasHash,
    })
  }, [scoreWallet])

  const setSort = useCallback((sort: SortKey) => {
    dispatch({ type: 'SET_SORT', sort })
  }, [])

  const toggleCompare = useCallback((address: string) => {
    dispatch({ type: 'TOGGLE_COMPARE', address })
  }, [])

  const clearCompare = useCallback(() => {
    dispatch({ type: 'CLEAR_COMPARE' })
  }, [])

  const openCompare = useCallback((pair: [string, string]) => {
    dispatch({ type: 'OPEN_COMPARE', pair })
  }, [])

  const closeCompare = useCallback(() => {
    dispatch({ type: 'CLOSE_COMPARE' })
  }, [])

  const setShareOpen = useCallback((open: boolean) => {
    dispatch({ type: 'SET_SHARE', open })
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      ...state,
      isCompactHero: state.status === 'loading' || state.status === 'success',
      currentReport:
        state.report?.status === 'scored' ? state.report : null,
      activeComparePair: comparePairFor(state.compareSelection, state.report),
      scoreWallet,
      retryScore,
      reloadLeaderboard,
      setSort,
      toggleCompare,
      clearCompare,
      openCompare,
      closeCompare,
      setShareOpen,
    }),
    [
      state,
      scoreWallet,
      retryScore,
      reloadLeaderboard,
      setSort,
      toggleCompare,
      clearCompare,
      openCompare,
      closeCompare,
      setShareOpen,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error('useApp must be used inside AppProvider')
  }
  return context
}
