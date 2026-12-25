import { Settings } from './cards/Settings'
import { useAnimations } from './cards/preferences'
import { WhatsNew } from './WhatsNew'
import { Leaderboard } from './cards/Leaderboard'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { activeGame, GameError, loadGame, startGame, type Game } from './api'
import type { PlayingDeck } from './cards/engine'
import { DeckPicker } from './cards/DeckPicker'
import Cards from './cards/Cards'
import { PoisonIntro } from './cards/PoisonIntro'
import { JokerIntro } from './cards/JokerIntro'
import { TutorialButton } from './cards/TutorialButton'
import { Rules } from './cards/Rules'
import { Mist } from './cards/Mist'
import './App.css'

const JokerTest = import.meta.env.TEST_ROUTE ? lazy(() => import('./cards/JokerTest')) : null

export default function App() {
  if (JokerTest && /^\/test\/?$/.test(location.pathname)) {
    return <Suspense fallback={<main className="dungeon">Loading cards…</main>}><JokerTest /></Suspense>
  }
  return <GameApp />
}

function GameApp() {
  const animations = useAnimations()
  const [sound, setSound] = useState(true)
  const roomId = location.pathname === '/tutorial' ? 'tutorial' : /^\/play\/room:([a-zA-Z0-9_-]+)\/?$/.exec(location.pathname)?.[1]
  const [game, setGame] = useState<Game>()
  const [showPoison, setShowPoison] = useState(false)
  const [enteredRoom, setEnteredRoom] = useState<string>()
  const [existing, setExisting] = useState<Game>()
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(() => location.search === '?session=lost'
    ? 'Your guest session is no longer available. Start a new game to play again.' : '')
  const confirmNew = useRef<HTMLDialogElement>(null)
  const help = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    if (roomId && !game) {
      loadGame(roomId, controller.signal)
        .then(setGame).catch(err => {
          if (!controller.signal.aborted) setError(err instanceof GameError && err.message === 'GAME_NOT_FOUND'
            ? 'This game is unavailable in this browser.' : 'Could not load your game.')
        })
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload()
    }
    function navigateHistory() {
      location.reload()
    }
    window.addEventListener('popstate', navigateHistory)
    window.addEventListener('pageshow', restore)
    return () => {
      controller.abort()
      window.removeEventListener('popstate', navigateHistory)
      window.removeEventListener('pageshow', restore)
    }
  }, [roomId, game])

  function enter(next: Game, fresh = false) {
    setShowPoison(fresh && next.playingDeck === 'green' && next.state.actions === 0)
    const origin = next.tutorial && game && !game.tutorial ? '?room=' + encodeURIComponent(game.roomId) : ''
    history.pushState(null, '', next.path + origin)
    setGame(next)
  }

  useEffect(() => {
    if (roomId || location.pathname !== '/') return
    let cancelled = false
    activeGame().then(active => {
      if (!cancelled && active) setExisting(active)
    }).catch(() => {
      // Starting without a replacement ID can only resume an existing run.
    }).finally(() => { if (!cancelled) setChecking(false) })
    return () => { cancelled = true }
  }, [roomId])

  async function play(deck: PlayingDeck) {
    if (busy || checking) return
    setBusy(true)
    setError('')
    try {
      const next = await startGame(existing?.roomId, deck)
      enter(next, true)
    } catch {
      confirmNew.current?.close()
      setBusy(false)
      setError('Could not start your game. Please try again.')
    }
  }

  if (game && !game.tutorial && game.status === 'ACTIVE' && enteredRoom !== game.roomId) {
    if (showPoison) return <PoisonIntro onContinue={() => setShowPoison(false)} />
    return <JokerIntro onContinue={() => setEnteredRoom(game.roomId)} />
  }
  if (game) return <Cards sound={sound} setSound={setSound} key={game.roomId} initial={game} enter={enter} />
  return <main data-animations={animations} className="dungeon menu">
    <Mist />
    <aside className="utilities"><Settings sound={sound} setSound={setSound} /><Leaderboard /></aside>
    <img src="/sr-logo.png" alt="" />
    <h1>Scoudral <span>Reworked</span></h1>
    {error && <p role="alert">{error}</p>}
    {roomId || location.pathname !== '/' ? <>
      {!roomId ? <p>Room not found</p> : error
        ? <button onClick={() => location.reload()}>Retry</button>
        : <p role="status">Loading room…</p>}
      <a href="/">Main menu</a>
    </> : <>
      {existing && <>
        <p>{existing.playingDeck === 'green' ? 'Green Series' : 'Original'} · Room {existing.state.round} · {existing.state.hp} HP · {existing.state.gold} Gold</p>
        <button disabled={busy} onClick={() => enter(existing)}>Continue game</button>
      </>}
      <button disabled={busy} onClick={() => confirmNew.current?.showModal()}>New Game</button>
      <DeckPicker dialog={confirmNew} replacing={!!existing} busy={busy || checking} onStart={play}/>
      <TutorialButton enter={enter} />
      <button disabled={busy} onClick={() => help.current?.showModal()}>Help</button>
      <WhatsNew />
    </>}
    <Rules enter={enter} dialog={help} back="Back to menu" />
  </main>
}
