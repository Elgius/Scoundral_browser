import { Settings, type SoundSettings } from './Settings'
import { useAnimations } from './preferences'
import { tutorialSession } from '../tutorialSave'
import { TutorialButton } from './TutorialButton'
import { challenges, explainAttempt, suggestMove } from './tutorial'
import './tutorial.css'
import { ReportButton } from './ReportButton'
import { Leaderboard } from './Leaderboard'
import { Results } from './Results'
import { JokerArrival } from './JokerArrival'
import { lighting } from './lighting'
import './lighting.css'
import { Shop } from './Shop'
import { JokerDialog, OracleDialog } from './JokerDialog'
import { actionLimit, afterPoison } from './engine'
import { abilities, shopProgress, type Effect } from "./economy"
import { GameError, startGame, runSession, type Face, type Game, type Move, type Offer } from "../api"
import { jokerFace, warmShop } from "./jokerFace"
import { Rules } from "./Rules"
import { coaching, rehearse } from './review'
import { flushSync } from 'react-dom'
import { slots } from './positions'
import { feedback, jokerFeedback, motionEnabled, revealShop, type Action } from "./feedback"
import { FLEE_LIMIT, weaponWarning } from "./combat"
import { useEffect, useRef, useState } from 'react'
import '@fontsource/jersey-10/latin-400.css'
import { Icon } from './Icon'
import { PoisonBurst, PoisonIndicator } from './PoisonIndicator'
import { Mist } from './Mist'
import './cards.css'
import './guide.css'
import './motion.css'
import { attackPreview, cardBadge, guide } from './guide'

import { tiltCard, resetTilt } from './tilt'

import { antidotes, cards, greenCards, greenRoomFace, roomFace } from './cardFaces'

import { CardArt, type Card } from './CardArt'

const potionIcons = {
  Health: greenCards.find(card => card.id === 'hearts-5')!.style,
  Antidote: antidotes[0].style,
}

function PotionUse({ kind, used }: { kind: keyof typeof potionIcons, used: boolean }) {
  return <span className="potion-use" data-used={used} title={kind + (used ? ' used this room' : ' available this room')}>
    <span role="img" aria-label={kind} style={potionIcons[kind]} />
    {used ? 'Used' : '1/1'}
  </span>
}

export default function Cards({ initial, enter, sound, setSound }: SoundSettings & { initial: Game, enter: (game: Game, fresh?: boolean) => void }) {
  const [record, setSnapshot] = useState(initial)
  const [replay, setReplay] = useState<Game>()
  const [stage, setStage] = useState<Game>()
  const [cue, setCue] = useState('')
  const [movement, setMovement] = useState<'purchase' | 'action'>()
  const moving = movement !== undefined
  const motion = useRef<AbortController | undefined>(undefined)
  const [order, setOrder] = useState(() => initial.state.room.map(c => c.id))
  const snapshot = stage ?? replay ?? record
  useEffect(() => () => motion.current?.abort(), [])
  function resetBoard(next: Game['state']) {
    motion.current?.abort()
    setStage(undefined)
    setOrder(next.room.map(c => c.id))
  }
  const [run] = useState(() => runSession(initial, handleRunError))
  useEffect(warmShop, [])
  const [pending, setPending] = useState(false)
  const locked = useRef(false)
  const [notice, setNotice] = useState('')
  const alertDialog = useRef<HTMLDialogElement>(null)
  const game = { ...snapshot.state, limit: snapshot.state.limit ?? Infinity }
  const { hp, weapon, limit, poison = 0, drankAntidote, drank, turn, round, remainingCards } = game
  const green = initial.playingDeck === 'green'
  const faces = green ? greenCards : cards
  function face(card: Face | Offer): Card {
    if ('index' in card) return jokerFace(card)
    return green ? greenRoomFace(card) : roomFace(card)
  }
  const room = game.room.map(green ? greenRoomFace : roomFace)
  const bag = game.bag.map(face)
  const [selected,select]=useState<Card>()
  const [preview, setPreview] = useState<'Punch' | 'Store'>()
  const [special, setSpecial] = useState<Effect>()
  const [oracle, setOracle] = useState(initial.state.reveal)
  const inventory = useRef<HTMLDialogElement>(null)
  const animations = useAnimations()
  const [burst, setBurst] = useState(0)
  const audio=useRef<AudioContext|null>(null)
  const board = useRef<HTMLElement>(null)
  const prompt = useRef<HTMLDialogElement>(null)
  const tutorial = snapshot.tutorial
  const practiceState = tutorial && snapshot.tutorialDeck ? { ...snapshot.state, deck: snapshot.tutorialDeck } : undefined
  const [showHint, setShowHint] = useState(false)
  const lesson = showHint && practiceState ? suggestMove(practiceState) : undefined
  const retry = useRef<HTMLDialogElement>(null)
  const fatal = useRef<HTMLDialogElement>(null)
  const [risk, setRisk] = useState<'Strike' | 'Punch'>('Punch')
  const target = lesson && 'cardId' in lesson ? lesson.cardId : undefined
  const useBag = !!target && bag.some(card => card.id === target)
  const origin = new URLSearchParams(location.search).get('room')
  const returnRoom = origin && /^[a-zA-Z0-9_-]+$/.test(origin) ? origin : null
  const rules=useRef<HTMLDialogElement>(null)
  const escapeDialog = useRef<HTMLDialogElement>(null)
  const downgrade = useRef<HTMLDialogElement>(null)
  const victory = snapshot.status === 'WON'
  const over = snapshot.status !== 'ACTIVE'
  const result = victory ? 'Victory!' : snapshot.status === 'LOST' ? 'Game Over'
    : snapshot.status === 'EXPIRED' ? 'Game expired' : 'Run ended'
  const killer = faces.find(card => card.id === snapshot.summary?.killedBy)
  const gameOver = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (over) gameOver.current?.showModal()
  }, [over, replay])

  useEffect(() => {
    function showHelp(event: KeyboardEvent) {
      if (event.key !== '?' || event.repeat || motion.current || locked.current || document.querySelector('dialog[open]')) return
      const dialog = tutorial || replay || over ? rules : prompt
      dialog.current?.showModal()
    }
    window.addEventListener('keydown', showHelp)
    return () => window.removeEventListener('keydown', showHelp)
  }, [tutorial, replay, over])

  function notify(message: string) {
    setNotice(message)
    alertDialog.current?.showModal()
  }
  const [practice] = useState(() => initial.tutorial && initial.tutorialDeck ? tutorialSession(initial, error => {
    if (error instanceof GameError && error.game) {
      retry.current?.close()
      gameOver.current?.close()
      inventory.current?.close()
      escapeDialog.current?.close()
      downgrade.current?.close()
      resetBoard(error.game.state)
      setSnapshot(error.game)
      clear()
      notify('This tutorial changed. The last saved checkpoint is now shown.')
    } else if (error instanceof GameError && error.message === 'GAME_NOT_FOUND') {
      location.replace('/?session=lost')
    } else {
      notify('Could not save practice. Reload to check the last checkpoint.')
    }
  }) : undefined)
  async function confirmPracticeSave() {
    if (!practice || locked.current) return false
    locked.current = true
    setPending(true)
    const saved = await practice.flush()
    locked.current = false
    setPending(false)
    return saved
  }
  async function leaveTutorial() {
    if (!await confirmPracticeSave()) return
    location.replace(returnRoom ? '/play/room:' + returnRoom : '/')
  }
  function applyRemote(next: Game) {
    resetBoard(next.state)
    setSpecial(undefined)
    setOracle(next.state.reveal)
    inventory.current?.close()
    escapeDialog.current?.close()
    downgrade.current?.close()
    fatal.current?.close()
    setReplacement(undefined)
    clear()
    setSnapshot(next)
  }

  useEffect(() => {
    if (!practice) return
    const save = () => { void practice.flush() }
    window.addEventListener('pagehide', save)
    return () => window.removeEventListener('pagehide', save)
  }, [practice])

  async function restart() {
    if (locked.current) return
    locked.current = true
    setPending(true)
    try {
      const next = await startGame(undefined, initial.playingDeck)
      enter(next, true)
    } catch {
      locked.current = false
      setPending(false)
      notify('Could not open a game. Try again.')
    }
  }
  const [replacement, setReplacement] = useState<{card: Card, purchase: boolean}>()
  function equipCard(card: Card, purchase = false) {
    if (weaponWarning(game, card.value)) {
      setReplacement({card, purchase})
      downgrade.current?.showModal()
    } else act('Equip', card, purchase)
  }
  useEffect(()=>{
    return ()=>{void audio.current?.close(); audio.current=null}
  },[])
  function ping(freq=480){
    if(!sound || !window.AudioContext)return
    const ctx=audio.current??=new AudioContext()
    const osc=ctx.createOscillator(),gain=ctx.createGain()
    osc.type='triangle'
    osc.frequency.value=freq
    gain.gain.value=.09
    gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.14)
    osc.connect(gain).connect(ctx.destination)
    osc.start();osc.stop(ctx.currentTime+.15)
  }
  function clear(){select(undefined); setPreview(undefined)}
  function replayRoom() {
    if (!record.review) return
    gameOver.current?.close()
    clear()
    resetBoard(record.review.start)
    setReplay({ ...record, status: 'ACTIVE', state: record.review.start, score: null, summary: null })
  }

  function backToResults() {
    gameOver.current?.close()
    clear()
    resetBoard(record.state)
    setReplay(undefined)
  }

  function send(move: Move) {
    if (locked.current || over) return
    if (replay) {
      if (!record.review) return
      const next = rehearse(replay.state, move, record.review.stock)
      if (!next) return
      clear()
      setReplay({ ...replay, ...next })
      return next.state
    }
    if (practice) {
      const next = practice.play(move)
      if (!next) {
        if (practiceState) {
          setNotice(explainAttempt(practiceState, move))
          retry.current?.showModal()
        }
        return
      }
      setShowHint(false)
      clear()
      if (next.status === 'WON') {
        return confirmPracticeSave().then(saved => {
          if (!saved) return
          setSnapshot(next)
          return next.state
        })
      }
      setSnapshot(next)
      return next.state
    }
    const result = run.play(move)
    if (!result) return
    clear()
    if (!(result instanceof Promise)) {
      setSnapshot(result)
      return result.state
    }
    return confirmRun(result).then(next => next?.state)
  }

  function handleRunError(error: unknown) {
    applyRemote(run.confirmed())
    if (error instanceof GameError && error.message === 'STALE_VERSION') {
      notify('This run changed in another tab. The latest room is now shown.')
    } else if (error instanceof GameError && error.message === 'GAME_NOT_FOUND') {
      location.replace('/?session=lost')
    } else {
      notify('The moves could not be saved. The last confirmed position is shown.')
    }
  }

  async function confirmRun(request: Promise<Game | undefined>) {
    locked.current = true
    setPending(true)
    try {
      const next = await request
      if (next) setSnapshot(next)
      return next
    } catch (error) {
      handleRunError(error)
    } finally {
      locked.current = false
      setPending(false)
    }
  }
  async function saveBeforeLeaving() {
    return !run.dirty() || !!await confirmRun(run.flush())
  }

  async function useSpecial(targets: string[]) {
    if (!special || locked.current || motion.current || over) return
    const controller = new AbortController()
    motion.current = controller
    inventory.current?.close()
    setSpecial(undefined)
    setCue(abilities[special][0])
    setMovement('purchase')
    setStage({ ...snapshot, state: { ...snapshot.state, shopping: false } })
    try {
      const next = await send(tutorial && special === 'REAP' ? { type: 'REAP', cardId: targets[0] }
        : { type: 'JOKER', effect: special, targets })
      if (!next || controller.signal.aborted) return
      if (board.current && motionEnabled()) {
        await jokerFeedback(board.current, controller.signal, special, targets)
          .catch(error => console.warn('Skipped Joker animation', error))
      }
      if (controller.signal.aborted) return
      if (next.round !== round) setOrder(next.room.map(c => c.id))
      else if (special === 'TRICKSTER' || special === 'IMPOSTOR') {
        const replacement = next.room[room.findIndex(c => c.id === targets[0])]
        setOrder(order.map(id => id === targets[0] ? replacement.id : id))
      }
      if (special === 'ORACLE') setOracle(next.reveal)
      ping(720)
    } finally {
      motion.current = undefined
      setMovement(undefined)
      setStage(undefined)
    }
  }

  async function act(action: Action,card=selected, purchase=false){
    let move: Move
    if (action === 'Flee') move = { type: 'FLEE' }
    else if (!card) return
    else if (purchase) move = { type: 'PURCHASE', cardId: card.id, mode: action === 'Store' ? 'STORE' : 'USE' }
    else {
      const types = { Drink: 'DRINK', Store: 'STORE', Equip: 'EQUIP', Strike: 'STRIKE', Punch: 'PUNCH' } as const
      move = { type: types[action], cardId: card.id }
    }
    if (motion.current || locked.current || over) return
    const controller = new AbortController()
    motion.current = controller
    const animate = motionEnabled()
    // Apply the real move once. Only presentation waits for the effect.
    if (animate) {
      setStage(snapshot)
      setCue('')
      setMovement(purchase ? 'purchase' : 'action')
    }
    try {
      const result = send(move)
      const next = result instanceof Promise ? await result : result
      if (!next || controller.signal.aborted) return
      function reveal() {
        if (next?.poison && next.poison > poison && animate && motionEnabled()) setBurst(next.poison)
        if (next && next.round !== round) setOrder(next.room.map(c => c.id))
        setStage(undefined)
      }
      ping(next.hp < hp ? 130 : 720)
      if (!animate || !board.current || !motionEnabled()) {
        reveal()
        return
      }
      const lost = hp - next.hp
      const reward = next.gold - game.gold
      const combat = action === 'Strike' || action === 'Punch'
      setCue(combat
        ? [action === 'Strike' && card && `${Math.min(weapon, card.value)} blocked`,
            lost > 0 && `−${lost} HP`, (next.poison ?? 0) > poison && `Poisoned ☠ ${next.poison}`, reward > 0 && `+${reward} gold`].filter(Boolean).join(' · ')
        : action === 'Flee' ? 'Returning cards to the deck'
        : action === 'Store' ? 'Stored in your bag'
        : action === 'Equip' ? `Blocks ${next.weapon} damage · Strike any rank`
        : card?.potionType === 'antidote' ? 'Poison cleared'
        : poison ? `${next.hp} HP after poison` : lost ? `+${-lost} HP` : 'Full health')
      try {
        await feedback(board.current, controller.signal, action, card, snapshot.state, next,
          () => flushSync(reveal))
        if (next.shopping && !snapshot.state.shopping && board.current) {
          await revealShop(board.current, controller.signal)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          reveal()
          console.warn('Skipped move animation', error)
        }
      }
    } finally {
      motion.current = undefined
      setStage(undefined)
      setMovement(undefined)
    }
  }
  const busy = pending || moving
  const arriving = movement === 'action' && game.shopping
  const { interval, remaining } = shopProgress(arriving ? game.actions - 1 : game.actions)
  const hint = !tutorial && !over ? guide(snapshot.state) : undefined
  const light = lighting(snapshot.state, snapshot.status, hint?.flee)
  const nearShop = !over && !game.shopping && remaining <= 2
  const canFlee = !over && !game.shopping && !(tutorial && round > 4) &&
    remainingCards > 0 && room.length > 0 && game.escapes > 0
  const strike = selected?.monster ? attackPreview(snapshot.state, selected.value, 'Strike') : null
  const punch = selected?.monster ? attackPreview(snapshot.state, selected.value, 'Punch') : null
  const antidote = selected?.potionType === 'antidote'
  const blockedDrink = antidote ? drankAntidote || !poison : drank
  const idleHP = afterPoison(hp, poison)
  const drinkHP = !selected || blockedDrink ? hp : antidote ? hp : afterPoison(Math.min(20, hp + selected.value), poison)
  const projected = !selected ? hp : selected.monster ? (preview === 'Punch' ? punch : strike ?? punch)?.hp ?? hp
    : selected.suit === 'hearts' && preview !== 'Store' ? drinkHP : idleHP
  const healing = Math.max(0, projected - hp)
  const damage = Math.max(0, hp - projected)
  const poisonCost = poison ? idleHP ? `${idleHP} HP left` : 'Fatal' : ''
  const actionsLeft = actionLimit(game) - turn
  function attack(action: 'Strike' | 'Punch') {
    if (!tutorial && !replay && (action === 'Strike' ? strike : punch)?.hp === 0) {
      setRisk(action)
      fatal.current?.showModal()
    } else void act(action)
  }
  const instruction = lesson && {
    STRIKE: 'Strike', PUNCH: 'Use bare hands against', EQUIP: 'Equip', STORE: 'Store', DRINK: 'Drink',
    FLEE: 'Flee', JOKER: 'Use Joker', REAP: 'Remove', PURCHASE: 'Buy', CLOSE_SHOP: 'Leave the shop', ABANDON: '',
  }[lesson.type]
  return <main data-animations={animations} data-danger={light.danger} data-health={light.health} data-final={light.final} data-outcome={light.outcome}
    data-moving={moving} data-selection={selected?.monster ? 'monster' : selected?.suit} ref={board} className="dungeon" data-tutorial={tutorial} aria-busy={busy} onKeyDown={e=>{if(e.key==='Escape')clear()}}>
    <Mist/>
    {animations && !over && burst > 0 && burst === poison &&
      <PoisonBurst key={burst} damage={burst} onFinish={() => setBurst(0)}/>}
    <div className="atmosphere" aria-hidden="true" />
    {arriving && <JokerArrival />}
    {pending && tutorial && <div className="save-status" role="status">Saving…</div>}
    <dialog ref={alertDialog} aria-label="Game update">
      <p>{notice}</p>
      <div className="dialog-choice">
        <button onClick={() => alertDialog.current?.close()}>OK</button>
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    </dialog>
    <div className="shop-status" data-near={nearShop || arriving}>
      {nearShop && <div aria-hidden="true" className="shop-sparks">
        {Array.from({length: 9}, (_, i) => <i key={i} style={{left: (i * 37 % 96) + '%', animationDelay: (-i * .39) + 's'}} />)}
      </div>}
      <output className="gold"><Icon name="coin"/><span className="gold-value">{game.gold}</span> Gold</output>
      <output className="shop-countdown" data-soon={remaining <= 2}>
        {arriving ? 'Shop open!' : `Shop in ${remaining} ${remaining === 1 ? 'action' : 'actions'}`}
        <span aria-hidden="true">
          {Array.from({length: interval}, (_, i) =>
            <i key={i} className={arriving || i < interval - remaining ? 'filled' : ''}/>)}
        </span>
      </output>
    </div>
    {!over && game.shopping && !arriving && <Shop tutorial={tutorial} stock={game.offers.map(jokerFace)} pending={busy} gold={game.gold} hp={hp} poison={poison} drank={drank}
      onSpecial={setSpecial}
      onClose={() => send({ type: 'CLOSE_SHOP' })}
      onBuy={(item, store) => {
        if (item.price > game.gold) return
        if (store) {
          act('Store', item, true)
        } else if (item.suit === 'diamonds') equipCard(item, true)
        else act('Drink', item, true)
      }}/>}
    {special && <JokerDialog green={green} effect={special} board={snapshot.state} onCancel={() => setSpecial(undefined)} onUse={useSpecial}/>}
    {oracle && <OracleDialog green={green} cards={oracle} close={() => setOracle(undefined)}/>}
    <aside className="utilities">
      <div className="utility-group" inert={busy}>
        {replay ? <button className="exit-lesson" onClick={backToResults}>Exit replay</button> :
        tutorial ? <button className="exit-lesson" onClick={leaveTutorial}>Exit tutorial</button> :
        <button aria-label="Main menu" title="Main menu" onClick={async () => { if (await saveBeforeLeaving()) location.assign('/') }}><svg viewBox="0 0 16 16" fill="currentColor"><path d="M7 1h2v2h2v2h2v2h2v2h-2v6H9v-5H7v5H3V9H1V7h2V5h2V3h2z"/></svg></button>}
      </div>
      <Settings sound={sound} setSound={setSound} />
      <div className="utility-group" inert={busy}>
        <button aria-label="How to play" onClick={() => (tutorial || replay || over ? rules : prompt).current?.showModal()}>?</button>
        <ReportButton />
        {!tutorial && !replay && <Leaderboard />}
      </div>
    </aside>
    <header className="hud" inert={busy}>
      <div className="flame"><Icon name="torch"/></div>
      <div className="health"><Icon name="heart"/><span>{Math.max(0,hp)}/20</span><div className="meter"><div style={{width:Math.max(0,hp)*5+'%'}}/>{damage > 0 && <span className="damage-preview" style={{left:(hp-damage)*5+'%', width:damage*5+'%'}}/>}{healing > 0 && preview !== 'Store' && <span className="heal-preview" style={{left:hp*5+'%', width:healing*5+'%'}}/>}</div></div>
      <div className="weapon"><Icon name="sword"/>{weapon ? "Blocks " + weapon : "Unarmed"}
        {weapon > 0 && <small className="attack-limit" aria-label={limit === Infinity ? "Any rank" : "Maximum monster rank " + limit}>
          {limit === Infinity ? "Strike any rank" : "Strike up to " + limit}
        </small>}
      </div>
      <div className="deck"><Icon name="deck"/>Deck {remainingCards}</div>
      <button className="escape" data-guide={lesson?.type === 'FLEE' || hint?.flee} disabled={!canFlee}
        aria-label={`Flee, ${game.escapes} of ${FLEE_LIMIT} escapes left`}
        onClick={() => escapeDialog.current?.showModal()}>
        <Icon name="boot"/>Flee {game.escapes}/{FLEE_LIMIT}
      </button>
      <div className="actions" aria-hidden="true">{Array.from({length: actionLimit(game)}, (_, i) => i + 1).map(i=><i key={i} data-next={!!selected && i===turn+1} className={turn>=i?'lit':''}/>)}</div>
      <button className="bag" aria-label={'Bag, items '+bag.length} aria-haspopup="dialog"
        data-guide={useBag} disabled={over} onClick={()=>inventory.current?.showModal()}><Icon name="potion"/>{bag.length}</button>
      <div className="flame"><Icon name="torch"/></div>
    </header>
    {green && !over && <div className="poison-status" role="status">
      <strong><PoisonIndicator damage={poison}/></strong>
      <PotionUse kind="Health" used={drank}/>
      <PotionUse kind="Antidote" used={!!drankAntidote}/>
    </div>}
    <section className="encounter" inert={busy}>
      {tutorial ? <div className="lesson" role="status">
        <h1>{over ? 'Tutorial complete' : `Room ${round}/5 · ${actionsLeft} ${actionsLeft === 1 ? 'action' : 'actions'} left`}</h1>
        {over ? 'Your practice is saved.' : challenges[round - 1]}
        {!over && round <= 4 && <button className="ask-hint" onClick={() => setShowHint(!showHint)}>{showHint ? 'Hide hint' : 'Hint'}</button>}
        {lesson && <div className="answer">{useBag && 'Open your bag. '}{instruction} {cards.find(c => c.id === target)?.name}</div>}
      </div> : <h1 className="room-title">{replay ? 'Practice' : 'Room'} {String(round).padStart(2,'0')}
        {!over && <small role="status">{actionsLeft} {actionsLeft === 1 ? 'action' : 'actions'} left</small>}
      </h1>}
      <div className="hand">{slots(order, room).map((c,i)=>{
        if (!c) return <div key={'empty-' + i} className="empty-slot" aria-hidden="true" />
        const stays = !over && actionsLeft === 1 && !!selected && selected.id !== c.id
        const prediction = !over ? cardBadge(snapshot.state, c, preview === 'Punch' ? undefined : selected) : undefined
        const badge = stays && !(selected?.suit === 'diamonds' && c.monster) ? 'Stays' : prediction
        const lockedRank = c.monster && c.value > limit
        return <button data-card={c.id} data-stays={stays} data-badge={badge} data-blocked={c.monster && c.value > limit} key={c.id} aria-label={c.name+', '+c.value+' of '+c.suit+(badge ? ', '+badge : '')} aria-pressed={selected?.id===c.id} data-guide={target === c.id} disabled={over}
        onPointerEnter={tiltCard} onPointerMove={tiltCard}
        onPointerLeave={resetTilt} onPointerCancel={resetTilt}
        onClick={()=>{ping();setPreview(undefined);select(selected?.id===c.id?undefined:c)}}><CardArt card={c}/>
          {badge && <b>{badge}</b>}
          {(lockedRank || prediction === 'Locks on strike') && <i className="rank-lock" data-preview={!lockedRank}><Icon name="lock"/></i>}</button>})}</div>
      <footer aria-live="polite">
        {replay && over ? <><button onClick={replayRoom}>Retry room</button><button onClick={backToResults}>Back to results</button></> :
        tutorial && over ? <button onClick={leaveTutorial}>{returnRoom ? 'Back to game' : 'Back to menu'}</button> :
        over?<>{snapshot.summary && <button onClick={() => gameOver.current?.showModal()}>Summary</button>} <button disabled={pending} onClick={restart}>Play again</button></>:
        selected?<div className="decision">
          <div><strong>{selected.name}</strong>
            {selected.monster ? (strike?.gold || punch?.gold ? ` · +${selected.value} gold` : ' · Fatal')
              : selected.suit === 'diamonds' ? ` · Blocks ${selected.value} damage`
              : antidote ? drankAntidote ? ' · Already used this room' : poison ? ' · Clears poison immediately' : ' · No poison to cure'
              : drank ? ' · Already drank this room' : ` · HP ${hp} → ${drinkHP}`}
          </div>
          <div className="choices">
            {selected.monster && punch ? <>
              {weapon > 0 && <button disabled={!strike}
                data-fatal={strike?.hp === 0} onClick={()=>attack("Strike")}>
                {strike ? <>{strike.damage ? `Strike −${strike.damage} HP` : 'Strike safely'}
                  <small>{strike.hp ? `${strike.hp} HP · Next up to ${strike.limit}` : 'Fatal'}</small></>
                  : <>Can’t strike<small>Rank {limit} or lower</small></>}
              </button>}
              <button onPointerEnter={() => setPreview('Punch')} onPointerLeave={() => setPreview(undefined)}
                onFocus={() => setPreview('Punch')} onBlur={() => setPreview(undefined)} data-fatal={!punch.hp} onClick={()=>attack("Punch")}>
                Bare hands −{punch.damage} HP
                <small>{punch.hp ? `${punch.hp} HP left${weapon ? ' · Same limit' : ''}` : 'Fatal'}</small>
              </button></> :
            selected.suit==='diamonds' ? <button data-fatal={!idleHP} onClick={()=>equipCard(selected)}>Equip<small>{poisonCost || 'Strike any rank'}</small></button> : <>
              <button disabled={blockedDrink} data-fatal={!drinkHP} onClick={()=>act('Drink')}>
                {antidote ? 'Cure poison' : drank ? 'Already drank' : poison ? `Drink → ${drinkHP} HP` : `Drink +${drinkHP - hp} HP`}
                <small>{!drinkHP ? 'Fatal' : 'Once per room'}</small></button>
              <button onPointerEnter={() => setPreview('Store')} onPointerLeave={() => setPreview(undefined)}
                onFocus={() => setPreview('Store')} onBlur={() => setPreview(undefined)} data-fatal={!idleHP} onClick={()=>act('Store')}>Store<small>{poisonCost || `Bag ${bag.length} → ${bag.length + 1}`}</small></button></>}
          </div>
        </div>:<span className="guide">{stage ? cue : useBag ? 'Open your bag' : lesson?.type === 'FLEE' ? 'Choose Flee' : lesson ? 'Choose the highlighted card' : <>{!replay && game.actions === 0 && !hint?.flee && <strong>Survive all 44 cards. </strong>}{hint?.text ?? 'Select a card to see your options.'}</>}</span>}
      </footer>
    </section>
    <dialog ref={gameOver} className={victory ? 'game-over victory' : 'game-over'}
      aria-labelledby="result-title" aria-describedby="result-detail">
      {victory ?
      <Icon name="trophy" /> :
      <svg aria-hidden="true" viewBox="0 0 16 16" shapeRendering="crispEdges">
        <path fill="#c389bb" d="M4 2h8v1h2v2h1v6h-2v1h-1v3H4v-3H3v-1H1V5h1V3h2z"/>
        <path fill="#fff0cd" d="M4 1h8v1h2v2h1v5h-2v2h-1v2H4v-2H3V9H1V4h1V2h2z"/>
        <path fill="#310e2e" d="M3 5h3v1h1v3H3zm10 0h-3v1H9v3h4zM7 10h2v1H7zm-1 2h1v3H6zm3 0h1v3H9z"/>
        <path fill="#ff3659" d="M5 7h1v1H5zm5 0h1v1h-1z"/>
      </svg>}
      <h2 id="result-title">{replay ? (victory ? 'Room survived!' : 'Try again?') : tutorial ? 'Tutorial complete!' : result}</h2>
      <p id="result-detail">{replay ? `Practice only. Your original score of ${record.score ?? 0} is unchanged.` : tutorial ? 'You survived your practice room. Practice is unscored. In a full run, clear all 44 cards to win.' : victory
        ? <>Dungeon cleared with {hp} HP</>
        : snapshot.status === 'EXPIRED' ? 'This run reached its 14-day limit.'
        : snapshot.status === 'ABANDONED' ? 'This run has ended.'
        : <>{game.poisonDeath ? 'Poisoned' : killer ? `Defeated by ${killer.name}` : 'You fell'} in Room {round}</>}</p>
      {!replay && snapshot.status === 'LOST' && !record.review && killer &&
        <p>{game.escapes && remainingCards ? 'You still had an escape. Fleeing sends the remaining cards to the bottom of the deck.' : `A rank ${killer.value} monster deals ${killer.value} damage barehanded. Try saving a weapon for it.`}</p>}
      {!replay && snapshot.status === 'LOST' && record.review &&
        <section className="review">
          <p>{coaching(record.review)}</p>
          <button onClick={replayRoom}>{record.review.start.turn ? 'Retry from checkpoint' : 'Replay last room'} · Unscored</button>
        </section>}
      {snapshot.summary && snapshot.score !== null &&
        <Results score={snapshot.score} summary={snapshot.summary} actions={game.actions} />}
      <div className="buy">
        {replay ? <><button onClick={replayRoom}>Retry room</button><button onClick={backToResults}>Back to results</button></> :
        tutorial ? <button onClick={leaveTutorial}>{returnRoom ? 'Back to game' : 'Back to menu'}</button> : <>
        <button disabled={pending} onClick={restart}>{victory ? 'Play again' : 'Restart'}</button>
        <button onClick={() => gameOver.current?.close()}>Close</button></>}
      </div>
    </dialog>
    <dialog ref={inventory} className="potions" closedby="any" aria-labelledby="potions-title"
      aria-describedby="potions-hint" onKeyDown={e => e.stopPropagation()}>
      <header>
        <h2 id="potions-title">Item bag</h2>
        <button aria-label="Close bag" onClick={() => inventory.current?.close()}>×</button>
      </header>
      <p id="potions-hint">{bag.some(card => 'effect' in card && card.effect) ? 'Special Jokers cost 0 actions. Other items cost 1 action.'
        : !bag.length ? 'Store hearts or Joker cards here.'
        : green ? 'One health potion and one antidote per room.'
        : drank ? 'You can drink again next room.'
        : hp === 20 ? 'Full HP. Drinking still costs 1 action.'
        : 'Choose a card to use for 1 action.'}</p>
      {bag.length > 0 && <div className="potion-cards">
        {bag.map((card, i) => {
          if ('effect' in card && card.effect) return <button key={card.id}
            disabled={busy} aria-label={`Use ${card.name}, ${abilities[card.effect][1]}`} onClick={() => setSpecial(card.effect)}>
            <span style={card.style}/>
            {card.name}
          </button>
          const isWeapon = card.suit === 'diamonds'
          const heal = Math.min(20 - hp, card.value)
          const cure = card.potionType === 'antidote'
          const left = cure ? hp : afterPoison(hp + (isWeapon ? 0 : heal), poison)
          const outcome = poison && !cure ? left ? ` · ${left} HP left` : ' · Fatal' : ''
          return <button key={card.name+i} disabled={cure ? !poison || drankAntidote : !isWeapon && drank}
            aria-label={cure ? 'Drink antidote to clear poison' : (isWeapon ? `Equip ${card.name}, ${card.value} damage blocked` : `Drink ${card.name}, restore ${heal} HP`) + outcome}
            onClick={() => {
              inventory.current?.close()
              if (isWeapon) equipCard(card)
              else act('Drink', card)
            }}>
            <CardArt card={card}/>
            {cure ? drankAntidote ? 'Used' : poison ? 'Cure poison' : 'No poison' : isWeapon ? "Blocks " + card.value : "+" + heal + " HP"}{outcome}
          </button>
        })}
      </div>}
    </dialog>
    <dialog ref={retry} aria-labelledby="retry-title">
      <h2 id="retry-title">Try another move</h2>
      <p>{notice}</p>
      <p>Your action is still available.</p>
      <div className="dialog-choice">
        <button onClick={() => { retry.current?.close(); clear() }}>Try again</button>
        <button onClick={() => { retry.current?.close(); clear(); setShowHint(true) }}>Show hint</button>
      </div>
    </dialog>
    <dialog ref={fatal} className="fatal-attack" aria-labelledby="fatal-title" aria-describedby="fatal-detail" onKeyDown={e => e.stopPropagation()}>
      <h2 id="fatal-title">This attack ends your run</h2>
      <p id="fatal-detail">You have {hp} HP. This action costs {(risk === 'Strike' ? strike : punch)?.damage} HP.
        {poison > 0 && ' Active poison applies after the hit if you survive it.'}
        {strike?.hp ? ' Strike with your weapon to survive instead.' : !canFlee && ' Check your other cards and bag before committing.'}</p>
      {canFlee && idleHP > 0 && <button className="fatal-flee" disabled={busy} onClick={() => {
        fatal.current?.close()
        void act('Flee')
      }}>Flee room · {poison > 0 && `${idleHP} HP left · `}{game.escapes} {game.escapes === 1 ? 'escape' : 'escapes'} left</button>}
      <div className="dialog-choice">
        <button onClick={() => fatal.current?.close()}>Go back</button>
        <button onClick={() => { fatal.current?.close(); act(risk) }}>Attack anyway</button>
      </div>
    </dialog>
    <dialog ref={escapeDialog} aria-labelledby="escape-title" aria-describedby="escape-detail"
      onKeyDown={e => e.stopPropagation()}>
      <h2 id="escape-title">Flee this room?</h2>
      {!!poison && <p>Fleeing keeps poison active. {idleHP ? `You’ll have ${idleHP} HP left.` : 'You will die from poison.'}</p>}
      <p id="escape-detail">You can flee up to {FLEE_LIMIT} times per run. {game.escapes === 1
        ? 'This is your last escape.'
        : `You’ll have ${Math.max(0, game.escapes - 1)} left after this.`} {replay ? 'Fleeing ends this practice room. Your score stays the same.' : <>Unplayed cards go to the bottom of the deck. You keep previous results. Fleeing counts as one action and {remaining === 1 ? "opens the shop" : "starts a new room"}.</>}</p>
      <div className="dialog-choice">
        <button onClick={() => escapeDialog.current?.close()}>Stay</button>
        <button onClick={() => {
          escapeDialog.current?.close()
          act('Flee')
        }}>Flee</button>
      </div>
    </dialog>
    <dialog ref={downgrade} aria-labelledby="downgrade-title" aria-describedby="downgrade-detail"
      onKeyDown={e => e.stopPropagation()}>
      <h2 id="downgrade-title">Replace your weapon?</h2>
      <p id="downgrade-detail">{replacement?.card.name} blocks up to {replacement?.card.value} damage. {replacement && weaponWarning(game, replacement.card.value)} Replacing it lets you strike any rank again.</p>
      <div className="dialog-choice">
        <button onClick={() => downgrade.current?.close()}>No</button>
        <button onClick={() => {
          downgrade.current?.close()
          if (replacement) act('Equip', replacement.card, replacement.purchase)
        }}>Yes</button>
      </div>
    </dialog>
    <dialog ref={prompt} aria-labelledby="practice-title">
      <h2 id="practice-title">Try the tutorial?</h2>
      <p>Practice in a separate room. Your game stays saved, and you can pick up the tutorial where you left off.</p>
      <div className="practice-options">
        <TutorialButton enter={enter} beforeStart={saveBeforeLeaving} />
        <button onClick={() => { prompt.current?.close(); rules.current?.showModal() }}>Read rules</button>
        <button onClick={() => prompt.current?.close()}>Back to game</button>
      </div>
    </dialog>
    <Rules dialog={rules} back="Back to room" />
  </main>
}
