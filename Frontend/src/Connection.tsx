import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { currentRecovery, subscribe, type Recovery } from './recovery'

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  return <>{Math.max(1, Math.ceil((until - now) / 1000))}s</>
}

function RecoveryDialog({ state }: { state: Recovery }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  const limited = state.phase === 'limited'
  const syncing = state.phase === 'syncing'
  return <dialog className="connection" ref={dialog} aria-labelledby="connection-title"
    onCancel={event => event.preventDefault()}>
    <h2 id="connection-title">{limited ? 'Too many requests' : syncing ? 'Synchronizing…' :
      state.phase === 'offline' ? 'You’re offline' : 'Connection lost'}</h2>
    {state.move && <p>Checking your last move…</p>}
    {!syncing && <p>Retrying in <Countdown key={state.until} until={state.until} /></p>}
    {state.retry && <button onClick={state.retry}>Retry now</button>}
    <a href="/">Main menu</a>
  </dialog>
}

export function Connection() {
  const state = useSyncExternalStore(subscribe, currentRecovery)
  return state ? <RecoveryDialog state={state} /> : null
}
