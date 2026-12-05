import { Alert, Box, Button, CircularProgress, Snackbar } from '@mui/material'
import { useRiverRef, useRiverWatch } from '@stball/react-river'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { LoginPage, type AuthMode } from './features/auth/LoginPage'
import { SyncNotice } from './components/SyncNotice'
import { ErrorBoundary } from './components/ErrorBoundary'
import {
  TravelWorkspacePage,
} from './features/travel/TravelWorkspacePage'
import { useExpenseWorkflow } from './features/expenses/useExpenseWorkflow'
import { useBrowserNavigation } from './hooks/useBrowserNavigation'
import { useOfflineSync } from './hooks/useOfflineSync'
import {
  DEMO_EXPENSES,
  DEMO_ITINERARIES,
  DEMO_RECEIPT_RESULT,
  DEMO_TODOS,
} from './lib/demoData'
import { saveSnapshot } from './lib/offlineStore'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import {
  appErrorProvider,
  authReadyProvider,
  expensesProvider,
  itinerariesProvider,
  selectedItineraryIdProvider,
  sessionProvider,
  todosProvider,
} from './providers'
import {
  emptyExpenseDraft,
  type Expense,
  type ExpenseDraft,
  type Itinerary,
  type TodoItem,
} from './types/database'
import type { ReceiptScanResult } from './types/receipt'

const ExpenseEditorPage = lazy(() =>
  import('./features/expenses/ExpenseEditorPage').then((module) => ({
    default: module.ExpenseEditorPage,
  })),
)
const ReceiptReviewPage = lazy(() =>
  import('./features/receipts/ReceiptReviewPage').then((module) => ({
    default: module.ReceiptReviewPage,
  })),
)
const isDev = import.meta.env.DEV
const GoogleMapsApiTestPage = isDev
  ? lazy(() => import('./features/google/GoogleMapsApiTestPage'))
  : null

const EMPTY_ITINERARIES: Itinerary[] = []
const EMPTY_EXPENSES: Expense[] = []
const EMPTY_TODOS: TodoItem[] = []

function App() {
  const { t } = useTranslation()
  const ref = useRiverRef()

  const session = useRiverWatch(sessionProvider)
  const authReady = useRiverWatch(authReadyProvider)
  const itinerariesAsync = useRiverWatch(itinerariesProvider)
  const expensesAsync = useRiverWatch(expensesProvider)
  const todosAsync = useRiverWatch(todosProvider)
  const selectedItineraryId = useRiverWatch(selectedItineraryIdProvider)
  const error = useRiverWatch(appErrorProvider)

  const [demoMode, setDemoMode] = useState(
    () =>
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('demo') === '1',
  )
  const [demoItineraries, setDemoItineraries] = useState<Itinerary[]>(DEMO_ITINERARIES)
  const [demoExpenses, setDemoExpenses] = useState<Expense[]>(DEMO_EXPENSES)
  const [demoTodos, setDemoTodos] = useState<TodoItem[]>(DEMO_TODOS)
  const [demoDraft, setDemoDraft] = useState<ExpenseDraft | null>(null)
  const [demoReceiptResult, setDemoReceiptResult] = useState<ReceiptScanResult | null>(null)

  const itineraries = demoMode ? demoItineraries : (itinerariesAsync.data ?? EMPTY_ITINERARIES)
  const expenses = demoMode ? demoExpenses : (expensesAsync.data ?? EMPTY_EXPENSES)
  const todos = demoMode ? demoTodos : (todosAsync.data ?? EMPTY_TODOS)
  const isRefreshing =
    !demoMode &&
    (itinerariesAsync.isLoading ||
      expensesAsync.isLoading ||
      todosAsync.isLoading)
  const loading =
    !demoMode &&
    ((itinerariesAsync.isLoading && itineraries.length === 0) ||
      (expensesAsync.isLoading && expenses.length === 0))

  const [authLoading, setAuthLoading] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [deletedTodoBackup, setDeletedTodoBackup] = useState<TodoItem | null>(null)
  const dataMutationVersion = useRef(0)

  const {
    getWorkspaceRoute,
    navigateView,
    registerBrowserBackHandler,
    rememberWorkspaceRoute,
    view,
    workspaceRoute,
  } = useBrowserNavigation(Boolean(session) || demoMode)

  const userId = demoMode ? null : (session?.user.id ?? null)

  const setSelectedItineraryId = useCallback(
    (value: string | null | ((current: string | null) => string | null)) => {
      ref.set(selectedItineraryIdProvider, value)
    },
    [ref],
  )

  useEffect(() => {
    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      ref.set(sessionProvider, data.session)
      ref.set(authReadyProvider, true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      ref.set(sessionProvider, nextSession)
      ref.set(authReadyProvider, true)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [ref])

  // Select initial or active itinerary once itineraries load
  useEffect(() => {
    if (itineraries.length === 0) return
    const currentRoute = getWorkspaceRoute()
    ref.set(selectedItineraryIdProvider, (current) =>
      currentRoute.itineraryId &&
      itineraries.some((itinerary) => itinerary.id === currentRoute.itineraryId)
        ? currentRoute.itineraryId
        : current && itineraries.some((itinerary) => itinerary.id === current)
          ? current
          : itineraries[0]?.id ?? null,
    )
  }, [getWorkspaceRoute, itineraries, ref])

  // Persist snapshot to offline store when settled
  useEffect(() => {
    if (!userId || itinerariesAsync.status !== 'data') return
    void saveSnapshot({ userId, itineraries, expenses, todos })
  }, [expenses, itineraries, itinerariesAsync.status, todos, userId])

  const handleRefresh = useCallback(async () => {
    await Promise.all([
      ref.read(itinerariesProvider.notifier).refresh(),
      ref.read(expensesProvider.notifier).refresh(),
      ref.read(todosProvider.notifier).refresh(),
    ])
  }, [ref])

  const {
    enqueue: enqueueOfflineMutation,
    flush: flushOfflineMutations,
    skipCurrent: skipOfflineMutation,
    pendingCount,
    syncError,
    syncState,
  } = useOfflineSync(userId, handleRefresh)

  const handleAuth = async (email: string, password: string, mode: AuthMode) => {
    setAuthLoading(true)
    ref.set(appErrorProvider, null)
    try {
      if (mode === 'signUp') {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.href.split('#')[0] },
        })
        if (signUpError) throw signUpError
        if (!data.session) setNotice(t('app.signUpVerify'))
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        })
        if (signInError) throw signInError
      }
    } catch (authError) {
      ref.set(
        appErrorProvider,
        authError instanceof Error
          ? authError.message
          : t('app.unexpectedError'),
      )
    } finally {
      setAuthLoading(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setAuthLoading(true)
    ref.set(appErrorProvider, null)
    const redirectTo = `${window.location.origin}${window.location.pathname}`
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    })
    if (oauthError) {
      ref.set(appErrorProvider, oauthError.message)
      setAuthLoading(false)
    }
  }

  const markDataMutation = useCallback(() => {
    dataMutationVersion.current += 1
  }, [])
  const showNotice = useCallback((message: string) => setNotice(message), [])
  const {
    applyReceipt,
    cancelEditor,
    cancelReview,
    draft,
    handleAdd,
    handleEdit,
    handleSave,
    handleScan,
    isSaving,
    isScanning,
    receiptResult,
    setDraft,
    storedImageUrls,
  } = useExpenseWorkflow({
    itineraries,
    selectedItineraryId,
    navigateView,
    enqueueOfflineMutation,
    markDataMutation,
    showNotice,
    queuedMessage: navigator.onLine ? t('app.queued') : t('app.savedOffline'),
    unexpectedErrorMessage: t('app.unexpectedError'),
    savedMessage: t('app.saved'),
  })

  const handleEnterDemo = useCallback(() => {
    setDemoMode(true)
    setSelectedItineraryId(DEMO_ITINERARIES[0]?.id ?? null)
    navigateView('workspace', 'replace')
    setNotice('已進入免登入預覽模式（範例行程與假資料）')
  }, [navigateView, setSelectedItineraryId])

  const signOut = async () => {
    if (demoMode) {
      setDemoMode(false)
      setDemoDraft(null)
      setDemoReceiptResult(null)
      ref.set(selectedItineraryIdProvider, null)
      navigateView('workspace', 'replace')
      return
    }
    await supabase.auth.signOut()
    ref.set(selectedItineraryIdProvider, null)
    navigateView('workspace', 'replace')
  }

  const handleSaveItinerary = async (itinerary: Itinerary) => {
    if (demoMode) {
      setDemoItineraries((prev) => {
        const exists = prev.some((item) => item.id === itinerary.id)
        return exists
          ? prev.map((item) => (item.id === itinerary.id ? itinerary : item))
          : [...prev, itinerary]
      })
      ref.set(selectedItineraryIdProvider, itinerary.id)
      setNotice('已更新 Demo 行程（僅暫存於本地記憶體）')
      return
    }
    dataMutationVersion.current += 1
    ref.set(appErrorProvider, null)
    try {
      await ref.read(itinerariesProvider.notifier).save(itinerary, enqueueOfflineMutation)
      ref.set(selectedItineraryIdProvider, itinerary.id)
      setNotice(navigator.onLine ? t('app.queued') : t('app.savedOffline'))
    } catch (saveError) {
      ref.set(
        appErrorProvider,
        saveError instanceof Error ? saveError.message : t('app.unexpectedError'),
      )
      throw saveError
    }
  }

  const handleSaveTodo = async (todo: TodoItem) => {
    if (demoMode) {
      setDemoTodos((prev) => {
        const exists = prev.some((item) => item.id === todo.id)
        return exists
          ? prev.map((item) => (item.id === todo.id ? todo : item))
          : [...prev, todo]
      })
      return
    }
    dataMutationVersion.current += 1
    ref.set(appErrorProvider, null)
    try {
      await ref.read(todosProvider.notifier).save(todo, enqueueOfflineMutation)
    } catch (saveError) {
      ref.set(
        appErrorProvider,
        saveError instanceof Error ? saveError.message : t('app.unexpectedError'),
      )
    }
  }

  const handleRestoreTodo = async () => {
    if (!deletedTodoBackup) return
    const toRestore = deletedTodoBackup
    setDeletedTodoBackup(null)
    setNotice(null)
    await handleSaveTodo(toRestore)
  }

  const handleDeleteTodo = async (id: string) => {
    const target = todos.find((item) => item.id === id)
    if (demoMode) {
      if (target) {
        setDeletedTodoBackup(target)
        setNotice(`已刪除「${target.title}」`)
      }
      setDemoTodos((prev) => prev.filter((item) => item.id !== id))
      return
    }
    ref.set(appErrorProvider, null)
    try {
      if (target) {
        setDeletedTodoBackup(target)
        setNotice(`已刪除「${target.title}」`)
      }
      await ref.read(todosProvider.notifier).delete(id, enqueueOfflineMutation)
    } catch (deleteError) {
      ref.set(
        appErrorProvider,
        deleteError instanceof Error
          ? deleteError.message
          : t('app.unexpectedError'),
      )
    }
  }

  const handleDeleteExpense = async (expense: Expense) => {
    if (!window.confirm(`確定要刪除「${expense.title}」嗎？`)) return
    if (demoMode) {
      setDemoExpenses((prev) => prev.filter((item) => item.id !== expense.id))
      setNotice('已刪除 Demo 費用')
      return
    }
    ref.set(appErrorProvider, null)
    try {
      await ref.read(expensesProvider.notifier).delete(
        expense.id,
        expense.receiptImagePaths,
        enqueueOfflineMutation,
      )
      setNotice(navigator.onLine ? t('app.queued') : t('app.savedOffline'))
    } catch (deleteError) {
      ref.set(
        appErrorProvider,
        deleteError instanceof Error
          ? deleteError.message
          : t('app.unexpectedError'),
      )
    }
  }

  const handleDeleteItinerary = async (id: string) => {
    const itinerary = itineraries.find((item) => item.id === id)
    if (!itinerary || !window.confirm(`確定要刪除「${itinerary.title}」嗎？`)) return
    if (demoMode) {
      setDemoItineraries((prev) => prev.filter((item) => item.id !== id))
      ref.set(selectedItineraryIdProvider, (current) => (current === id ? null : current))
      setNotice('已刪除 Demo 行程')
      return
    }
    ref.set(appErrorProvider, null)
    try {
      await ref.read(itinerariesProvider.notifier).delete(id, enqueueOfflineMutation)
      ref.set(selectedItineraryIdProvider, (current) => current === id ? null : current)
      setNotice(navigator.onLine ? t('app.queued') : t('app.savedOffline'))
    } catch (deleteError) {
      ref.set(
        appErrorProvider,
        deleteError instanceof Error
          ? deleteError.message
          : t('app.unexpectedError'),
      )
    }
  }

  const handleDemoAddExpense = () => {
    const targetItineraryId = selectedItineraryId ?? demoItineraries[0]?.id ?? ''
    setDemoDraft(emptyExpenseDraft(targetItineraryId))
    navigateView('editor')
  }

  const handleDemoEditExpense = (expense: Expense) => {
    setDemoDraft({
      ...expense,
      imageFiles: [],
    })
    navigateView('editor')
  }

  const handleDemoScan = async () => {
    setDemoReceiptResult(DEMO_RECEIPT_RESULT)
    navigateView('review')
  }

  const handleDemoSaveExpense = async () => {
    if (!demoDraft) return
    const savedExpense: Expense = {
      id: demoDraft.id ?? `demo-exp-${Date.now()}`,
      itineraryId: demoDraft.itineraryId,
      attractionId: demoDraft.attractionId,
      title: demoDraft.title || '未命名費用',
      amount: demoDraft.amount,
      date: demoDraft.date,
      currency: demoDraft.currency,
      note: demoDraft.note,
      imageUrl: demoDraft.imageUrl,
      receiptImagePaths: demoDraft.receiptImagePaths,
      receiptSourceLocale: demoDraft.receiptSourceLocale,
      receiptTargetLocale: demoDraft.receiptTargetLocale,
      receiptScannedAt: demoDraft.receiptScannedAt,
      items: demoDraft.items,
    }
    setDemoExpenses((prev) => {
      const exists = prev.some((item) => item.id === savedExpense.id)
      return exists
        ? prev.map((item) => (item.id === savedExpense.id ? savedExpense : item))
        : [savedExpense, ...prev]
    })
    setDemoDraft(null)
    navigateView('workspace')
    setNotice('已儲存 Demo 費用')
  }

  const handleDemoApplyReceipt = (result: ReceiptScanResult) => {
    if (!demoDraft) return
    setDemoDraft({
      ...demoDraft,
      currency: result.detectedCurrency || demoDraft.currency,
      amount: result.receiptTotal ?? result.itemsTotal,
      items: result.items,
      receiptSourceLocale: result.sourceLocale,
      receiptTargetLocale: result.targetLocale,
      receiptScannedAt: new Date().toISOString(),
    })
    setDemoReceiptResult(null)
    navigateView('editor')
  }

  const activeDraft = demoMode ? demoDraft : draft
  const activeReceiptResult = demoMode ? demoReceiptResult : receiptResult
  const activeSetDraft = demoMode ? setDemoDraft : setDraft
  const activeOnScan = demoMode ? handleDemoScan : handleScan
  const activeOnSave = demoMode ? handleDemoSaveExpense : handleSave
  const activeCancelEditor = demoMode
    ? () => {
        setDemoDraft(null)
        navigateView('workspace')
      }
    : cancelEditor
  const activeApplyReceipt = demoMode ? handleDemoApplyReceipt : applyReceipt
  const activeCancelReview = demoMode
    ? () => {
        setDemoReceiptResult(null)
        navigateView('editor')
      }
    : cancelReview

  if (!authReady && !demoMode) {
    return (
      <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
        <CircularProgress aria-label={t('app.loadingAuth')} />
      </Box>
    )
  }

  if (!session && !demoMode) {
    return (
      <>
        {!isSupabaseConfigured ? (
          <Alert severity="warning" sx={{ borderRadius: 0 }}>
            {t('app.configureSupabase')}
          </Alert>
        ) : null}
        <LoginPage
          onSubmit={handleAuth}
          onGoogleSignIn={handleGoogleSignIn}
          onEnterDemo={handleEnterDemo}
          loading={authLoading}
          error={error}
        />
        <Notice value={notice} onClose={() => setNotice(null)} />
      </>
    )
  }

  return (
    <>
      <ErrorBoundary>
        <Suspense fallback={<ScreenLoader label={t('list.loading')} />}>
          {view === 'workspace' ? (
            <TravelWorkspacePage
              itineraries={itineraries}
              expenses={expenses}
              todos={todos}
              selectedItineraryId={selectedItineraryId}
              loading={loading || isRefreshing}
              error={error}
              onSelectItinerary={setSelectedItineraryId}
              onSaveItinerary={handleSaveItinerary}
              onSaveTodo={handleSaveTodo}
              onDeleteTodo={handleDeleteTodo}
              onDeleteItinerary={handleDeleteItinerary}
              onAddExpense={demoMode ? handleDemoAddExpense : () => handleAdd()}
              onEditExpense={demoMode ? handleDemoEditExpense : handleEdit}
              onDeleteExpense={handleDeleteExpense}
              onRefresh={demoMode ? async () => {} : handleRefresh}
              onSignOut={signOut}
              onOpenGoogleMapsTest={() => navigateView('google-maps-test')}
              onRegisterBrowserBackHandler={registerBrowserBackHandler}
              initialSection={workspaceRoute.section}
              initialWorkspaceView={workspaceRoute.workspaceView}
              onWorkspaceRouteChange={rememberWorkspaceRoute}
            />
          ) : null}
          {view === 'editor' && activeDraft ? (
            <ExpenseEditorPage
              draft={activeDraft}
              itineraries={itineraries}
              attractions={itineraries.find((itinerary) => itinerary.id === activeDraft.itineraryId)?.days?.flatMap((day) => day.attractions) ?? []}
              onChange={activeSetDraft}
              onScan={activeOnScan}
              onSave={activeOnSave}
              onCancel={activeCancelEditor}
              storedImageUrls={demoMode ? [] : storedImageUrls}
              isScanning={demoMode ? false : isScanning}
              isSaving={demoMode ? false : isSaving}
              error={error}
            />
          ) : null}
          {view === 'review' && activeReceiptResult && activeDraft ? (
            <ReceiptReviewPage
              result={activeReceiptResult}
              currency={activeDraft.currency}
              onApply={activeApplyReceipt}
              onCancel={activeCancelReview}
            />
          ) : null}
          {isDev && view === 'google-maps-test' && GoogleMapsApiTestPage ? (
            <GoogleMapsApiTestPage onBack={() => navigateView('workspace')} />
          ) : null}
        </Suspense>
      </ErrorBoundary>
      <Notice
        value={notice}
        action={
          deletedTodoBackup ? (
            <Button
              color="secondary"
              size="small"
              onClick={() => void handleRestoreTodo()}
              sx={{ fontWeight: 850 }}
            >
              復原
            </Button>
          ) : undefined
        }
        onClose={() => {
          setNotice(null)
          setDeletedTodoBackup(null)
        }}
      />
      <SyncNotice
        count={pendingCount}
        state={syncState}
        error={syncError}
        onRetry={() => void flushOfflineMutations()}
        onSkip={() => void skipOfflineMutation()}
      />
    </>
  )
}

function ScreenLoader({ label }: { label: string }) {
  return (
    <Box sx={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
      <CircularProgress aria-label={label} />
    </Box>
  )
}

function Notice({
  value,
  action,
  onClose,
}: {
  value: string | null
  action?: React.ReactNode
  onClose: () => void
}) {
  return (
    <Snackbar
      open={Boolean(value)}
      autoHideDuration={4500}
      message={value}
      action={action}
      onClose={onClose}
    />
  )
}

export default App
