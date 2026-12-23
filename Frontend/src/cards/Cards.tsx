import { tutorialSession } from '../tutorialSave'
import { TutorialButton } from './TutorialButton'
import { lessons } from './tutorial'
import './tutorial.css'
import { Leaderboard } from './Leaderboard'
import { Results } from './Results'
import { Shop } from './Shop'
import { shopProgress } from "./economy"
import { GameError, loadGame, startGame, runSession, type Face, type Game, type Move, type Offer } from "../api"
import { jokerFace, warmShop } from "./jokerFace"
import { Rules } from "./Rules"
import { feedback } from "./feedback"
import { FLEE_LIMIT, weaponWarning } from "./combat"
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import '@fontsource/jersey-10/latin-400.css'
import { Icon } from './Icon'
import { Mist } from './Mist'
import './cards.css'

import { tiltCard, resetTilt } from './tilt'

const sheets = import.meta.glob<string>('../../art/scoundral/*.webp', { eager: true, import: 'default' })
const names = {
  hearts: 'Medicine Vial|Herbal Tonic|Healing Potion|Crimson Flask|Restoration Draught|Enchanted Elixir|Phoenix Tears|Divine Nectar|Elixir of Life',
  diamonds: "Rusty Dagger|Hunter’s Sling|Iron Hatchet|Ranger’s Bow|War Hammer|Paladin’s Greatsword|Infernal Greataxe|Artemis’ Bow|Excalibur",
  clubs: 'Green Slime|Giant Rat|Cave Bat|Venomous Spider|Goblin Rogue|Dire Wolf|Orc Warrior|Stone Golem|Mountain Troll|Minotaur|Medusa|Three-Headed Hydra|Ancient Dragon',
  spades: 'Lost Soul|Skeleton|Zombie|Ghoul|Cursed Scarecrow|Ghost|Gargoyle|Banshee|Vampire|Death Knight|Lich Queen|Demon King|Grim Reaper',
}
// Source rectangles follow the staggered rows in each illustrated sheet.
const crops = {
  hearts: [[29,353,683,998],[24,506,995,1512]],
  diamonds: [[32,358,686,993],[30,498,985,1490]],
  clubs: [[76,329,584,838,1092,1330],[132,417,708,997,1272],[74,388,708,1029,1328],[19,374,738,1101]],
  spades: [[73,330,586,840,1093,1330],[113,402,705,1001,1290],[71,380,696,1024,1334],[26,372,720,1091]],
}
const cards = (Object.keys(names) as (keyof typeof names)[]).flatMap(suit =>
  names[suit].split('|').map((name,i)=>{
    const monster = suit==='clubs'||suit==='spades'
    const row = monster ? i<5?0:i<9?1:2 : Math.floor(i/3)
    const col = monster ? i-[0,5,9][row] : i%3
    const xs = crops[suit][monster?row:0], ys = crops[suit].at(-1)!
    const x=xs[col], y=ys[row]
    const w=xs[col+1]-x-(col===xs.length-2?0:monster?18:22)
    const h=ys[row+1]-y-(row===2?0:monster?28:36)
    return {id: suit + "-" + (i+2),name,suit,monster,value:i+2,style:{
      backgroundImage:'url('+sheets['../../art/scoundral/'+suit+'.webp']+')',
      backgroundSize:(monster?1402:1024)*100/w+'% '+(monster?1122:1536)*100/h+'%',
      backgroundPosition:x*100/((monster?1402:1024)-w)+'% '+y*100/((monster?1122:1536)-h)+'%',
    }}
  }))
type Card = typeof cards[number] | ReturnType<typeof jokerFace>
function face(card: Face | Offer): Card {
  if ('index' in card) return jokerFace(card)
  return cards.find(item => item.id === card.id)!
}

export default function Cards({ initial, enter }: { initial: Game, enter: (game: Game) => void }) {
  const [snapshot, setSnapshot] = useState(initial)
  const [run] = useState(() => runSession(initial))
  useEffect(warmShop, [])
  const [pending, setPending] = useState(false)
  const locked = useRef(false)
  const [notice, setNotice] = useState('')
  const alertDialog = useRef<HTMLDialogElement>(null)
  const game = { ...snapshot.state, limit: snapshot.state.limit ?? Infinity }
  const { hp, weapon, limit, drank, turn, round, remainingCards } = game
  const room = game.room.map(face)
  const bag = game.bag.map(face)
  const [selected,select]=useState<Card>()
  const inventory = useRef<HTMLDialogElement>(null)
  const [sound,setSound]=useState(true)
  const audio=useRef<AudioContext|null>(null)
  const board = useRef<HTMLElement>(null)
  const prompt = useRef<HTMLDialogElement>(null)
  const tutorial = snapshot.tutorial
  const lesson = tutorial ? lessons[game.actions] : undefined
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
  const killer = cards.find(card => card.id === snapshot.summary?.killedBy)
  const gameOver = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (over) gameOver.current?.showModal()
  }, [over])

  useEffect(() => {
    function showHelp(event: KeyboardEvent) {
      if (event.key !== '?' || event.repeat || locked.current || document.querySelector('dialog[open]')) return
      const dialog = tutorial || over ? rules : prompt
      dialog.current?.showModal()
    }
    window.addEventListener('keydown', showHelp)
    return () => window.removeEventListener('keydown', showHelp)
  }, [tutorial, over])

  function notify(message: string) {
    setNotice(message)
    alertDialog.current?.showModal()
  }
  const [practice] = useState(() => initial.tutorial && initial.tutorialDeck ? tutorialSession(initial, error => {
    if (error instanceof GameError && error.game) {
      gameOver.current?.close()
      inventory.current?.close()
      escapeDialog.current?.close()
      downgrade.current?.close()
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
    run.reset(next)
    inventory.current?.close()
    escapeDialog.current?.close()
    downgrade.current?.close()
    setReplacement(undefined)
    clear()
    setSnapshot(next)
  }

  const synchronize = useEffectEvent(async (signal: AbortSignal) => {
    if (locked.current || over || (document.hidden && !run.dirty())) return
    locked.current = true
    setPending(true)
    try {
      const dirty = run.dirty()
      const next = dirty ? await run.flush() : await loadGame(snapshot.roomId, signal)
      if (!signal.aborted && (dirty || next.version !== snapshot.version || next.status !== snapshot.status)) applyRemote(next)
    } catch (error) {
      if (signal.aborted) return
      if (error instanceof GameError) applyRemote(run.confirmed())
      if (error instanceof GameError && error.message === 'GAME_NOT_FOUND') {
        location.replace('/?session=lost')
      } else {
        notify('Could not synchronize the room. Reload to check your saved game.')
      }
    } finally {
      locked.current = false
      setPending(false)
    }
  })

  useEffect(() => {
    if (practice) {
      const save = () => { void practice.flush() }
      window.addEventListener('pagehide', save)
      return () => window.removeEventListener('pagehide', save)
    }
    const save = () => { void run.flush().catch(() => { /* Reconcile on reload. */ }) }
    window.addEventListener('pagehide', save)
    const controller = new AbortController()
    const sync = () => void synchronize(controller.signal)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    if (!navigator.onLine) sync()
    return () => {
      window.removeEventListener('pagehide', save)
      controller.abort()
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [practice, run])

  async function restart() {
    if (locked.current) return
    locked.current = true
    setPending(true)
    try {
      const next = await startGame()
      enter(next)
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
  function clear(){select(undefined)}
  function send(move: Move) {
    if (locked.current || over) return
    if (practice) {
      const next = practice.play(move)
      if (!next) return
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
    const result = run.play(snapshot, move)
    if (!result) return
    clear()
    if (!(result instanceof Promise)) {
      setSnapshot(result)
      return result.state
    }
    return confirmRun(result).then(next => next?.state)
  }

  async function confirmRun(request: Promise<Game>) {
    locked.current = true
    setPending(true)
    try {
      const next = await request
      setSnapshot(next)
      return next
    } catch (error) {
      if (error instanceof GameError) applyRemote(run.confirmed())
      if (error instanceof GameError && error.message === 'STALE_VERSION') {
        if (error.game?.status === 'ACTIVE') notify('This run changed in another tab. The latest room is now shown.')
      } else if (error instanceof GameError && error.message === 'GAME_NOT_FOUND') {
        location.replace('/?session=lost')
      } else if (error instanceof GameError) {
        notify('The moves could not be saved. The last confirmed position is shown.')
      } else {
        notify('Could not confirm the move. Reload to check your saved game.')
      }
    } finally {
      locked.current = false
      setPending(false)
    }
  }
  async function saveBeforeLeaving() {
    return !run.dirty() || !!await confirmRun(run.flush())
  }

  async function act(action:'Flee'|'Drink'|'Store'|'Equip'|'Strike'|'Punch',card=selected, purchase=false){
    let move: Move
    if (action === 'Flee') move = { type: 'FLEE' }
    else if (!card) return
    else if (purchase) move = { type: 'PURCHASE', cardId: card.id, mode: action === 'Store' ? 'STORE' : 'USE' }
    else {
      const types = { Drink: 'DRINK', Store: 'STORE', Equip: 'EQUIP', Strike: 'STRIKE', Punch: 'PUNCH' } as const
      move = { type: types[action], cardId: card.id }
    }
    // Start local feedback before React removes the played card from the hand.
    const result = send(move)
    const next = result instanceof Promise ? await result : result
    if (!next) return
    const reward = Math.max(0, next.gold - game.gold)
    const index = card ? room.indexOf(card) : -1
    const delta = next.hp - hp
    if (board.current) {
      const show = feedback.bind(null, board.current, action === "Flee" ? -1 : index)
      switch (action) {
        case "Drink": show("heal", delta ? `+${delta} HP` : "Full HP"); break
        case "Store": show("store", "Stored!"); break
        case "Equip": show("equip", `Equipped ${next.weapon}`); break
        case "Flee": show("flee", "Escaped!"); break
        default: {
          const result = delta ? `−${-delta} HP` : 'Blocked!'
          show(delta ? 'damage' : 'block', reward ? `${result} · +${reward} Gold` : result)
        }
      }
    }
    ping(next.hp<hp?130:720)
  }
  const { interval, remaining } = shopProgress(game.actions)
  return <main ref={board} className="dungeon" data-tutorial={tutorial} aria-busy={pending} onKeyDown={e=>{if(e.key==='Escape')clear()}}>
    <Mist/>
    {pending && <div className="save-status" role="status">Saving…</div>}
    <dialog ref={alertDialog} aria-label="Game update">
      <p>{notice}</p>
      <div className="dialog-choice">
        <button onClick={() => alertDialog.current?.close()}>OK</button>
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    </dialog>
    <div className="shop-status">
      <output className="gold"><Icon name="coin"/>{game.gold} Gold</output>
      <output className="shop-countdown" data-soon={remaining <= 2}>
        Shop in {remaining} {remaining === 1 ? 'turn' : 'turns'}
        <span aria-hidden="true">
          {Array.from({length: interval}, (_, i) =>
            <i key={i} className={i < interval - remaining ? 'filled' : ''}/>)}
        </span>
      </output>
    </div>
    {!over && game.shopping && <Shop tutorial={tutorial} stock={game.offers.map(jokerFace)} pending={pending} gold={game.gold} hp={hp} drank={drank}
      onClose={() => send({ type: 'CLOSE_SHOP' })}
      onBuy={(item, store) => {
        if (item.price > game.gold) return
        if (store) {
          act('Store', item, true)
        } else if (item.suit === 'diamonds') equipCard(item, true)
        else act('Drink', item, true)
      }}/>}
    <aside className="utilities" inert={pending}>
      {tutorial ? <button className="exit-lesson" onClick={leaveTutorial}>Exit tutorial</button> :
      <button aria-label="Main menu" title="Main menu" onClick={async () => { if (await saveBeforeLeaving()) location.assign('/') }}><svg viewBox="0 0 16 16" fill="currentColor"><path d="M7 1h2v2h2v2h2v2h2v2h-2v6H9v-5H7v5H3V9H1V7h2V5h2V3h2z"/></svg></button>}
      <button aria-label="Sound" aria-pressed={sound} onClick={()=>setSound(!sound)}><Icon name="sound"/></button>
      <button aria-label="How to play" onClick={() => (tutorial || over ? rules : prompt).current?.showModal()}>?</button>
      {!tutorial && <Leaderboard />}
    </aside>
    <header className="hud" inert={pending}>
      <div className="flame"><Icon name="torch"/></div>
      <div className="health"><Icon name="heart"/><span>{Math.max(0,hp)}/20</span><div className="meter"><div style={{width:Math.max(0,hp)*5+'%'}}/></div></div>
      <div className="weapon"><Icon name="sword"/>{weapon || "Unarmed"}
        {weapon > 0 && <small className="attack-limit" aria-label={limit === Infinity ? "Any rank" : "Maximum monster rank " + limit}>
          <Icon name="lock"/>{limit === Infinity ? "Any rank" : "Wear " + limit}
        </small>}
      </div>
      <div><Icon name="deck"/>Deck {remainingCards}</div>
      <button className="escape" data-guide={lesson?.type === 'FLEE'} disabled={(tutorial && lesson?.type !== 'FLEE') || over || !remainingCards || !game.escapes}
        aria-label={`Flee, ${game.escapes} of ${FLEE_LIMIT} escapes left`}
        onClick={() => escapeDialog.current?.showModal()}>
        <Icon name="boot"/>Flee {game.escapes}/{FLEE_LIMIT}
      </button>
      <div aria-label={turn+' of 3 actions'}>{[1,2,3].map(i=><i key={i} className={turn>=i?'lit':''}/>)}</div>
      <button className="bag" aria-label={'Bag, items '+bag.length} aria-haspopup="dialog"
        data-guide={useBag} disabled={over || (!!lesson && !useBag)} onClick={()=>inventory.current?.showModal()}><Icon name="potion"/>{bag.length}</button>
      <div className="flame"><Icon name="torch"/></div>
    </header>
    <section className="encounter" inert={pending}>
      {tutorial ? <div className="lesson" role="status">
        <h1>{over ? 'Tutorial complete' : lesson ? `Tutorial · ${game.actions + 1} / ${lessons.length}` : 'Final challenge'} · Room {round}</h1>
        {lesson?.hint ?? (over ? 'Your practice is saved.' : `Finish this room on your own. ${3 - turn} ${turn === 2 ? 'action' : 'actions'} left. Choose your cards or use your bag.`)}
      </div> : <h1>Room {String(round).padStart(2,'0')}</h1>}
      <div className="hand">{room.map((c,i)=><button data-blocked={c.monster && c.value > limit} key={c.name} style={{animationDelay: i * 90 + "ms"}} aria-label={c.name+', '+c.value+' of '+c.suit} aria-pressed={selected===c} data-guide={target === c.id} disabled={over || (!!lesson && target !== c.id)}
        onPointerEnter={tiltCard} onPointerMove={tiltCard}
        onPointerLeave={resetTilt} onPointerCancel={resetTilt}
        onClick={()=>{ping();select(selected===c?undefined:c)}}><span style={c.style}/></button>)}</div>
      <footer aria-live="polite">
        {tutorial && over ? <button onClick={leaveTutorial}>{returnRoom ? 'Back to game' : 'Back to menu'}</button> :
        over?<>{snapshot.summary && <button onClick={() => gameOver.current?.showModal()}>Summary</button>} <button disabled={pending} onClick={restart}>Play again</button></>:
        selected?<><strong>{selected.name}</strong>
          {selected.monster?<>
            {weapon > 0 && <button disabled={selected.value > limit || (!!lesson && lesson.type !== 'STRIKE')} onClick={()=>act("Strike")}>
              {selected.value > limit ? "Limit " + limit + " exceeded" : "Strike −" + Math.max(0,selected.value-weapon) + " HP"}
            </button>}
            <button disabled={!!lesson && lesson.type !== 'PUNCH'} onClick={()=>act("Punch")}>Bare hands −{selected.value} HP</button></>:
          selected.suit==='diamonds'?<button onClick={()=>equipCard(selected)}>Equip</button>:<>
            <button disabled={drank || lesson?.type === 'STORE'} onClick={()=>act('Drink')}>Drink +{Math.min(20-hp,selected.value)} HP</button><button disabled={lesson?.type === 'DRINK'} onClick={()=>act('Store')}>Store</button></>}
        </>:<span>{useBag ? 'Open your bag' : lesson?.type === 'FLEE' ? 'Choose Flee' : lesson ? 'Choose the highlighted card' : 'Choose a card'}</span>}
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
      <h2 id="result-title">{tutorial ? 'Tutorial complete!' : result}</h2>
      <p id="result-detail">{tutorial ? 'You survived your practice room. Practice is unscored. In a full run, clear all 44 cards to win.' : victory
        ? <>Dungeon cleared with {hp} HP</>
        : snapshot.status === 'EXPIRED' ? 'This run reached its 14-day limit.'
        : snapshot.status === 'ABANDONED' ? 'This run has ended.'
        : <>{killer ? `Defeated by ${killer.name}` : 'You fell'} in Room {round}</>}</p>
      {snapshot.summary && snapshot.score !== null &&
        <Results score={snapshot.score} summary={snapshot.summary} actions={game.actions} />}
      <div className="buy">
        {tutorial ? <button onClick={leaveTutorial}>{returnRoom ? 'Back to game' : 'Back to menu'}</button> : <>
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
      <p id="potions-hint">{!bag.length ? 'Store hearts or Joker cards here.'
        : drank ? 'You can drink again next room.'
        : hp === 20 ? 'Full HP. Drinking still costs 1 action.'
        : 'Choose a card to use for 1 action.'}</p>
      {bag.length > 0 && <div className="potion-cards">
        {bag.map((card, i) => {
          const isWeapon = card.suit === 'diamonds'
          const heal = Math.min(20 - hp, card.value)
          return <button key={card.name+i} disabled={!isWeapon && drank}
            aria-label={isWeapon ? `Equip ${card.name}, ${card.value} attack` : `Drink ${card.name}, ${card.value} of hearts, restore ${heal} HP`}
            onClick={() => {
              inventory.current?.close()
              if (isWeapon) equipCard(card)
              else act('Drink', card)
            }}>
            <span style={card.style}/>
            {isWeapon ? card.value + " ATK" : "+" + heal + " HP"}
          </button>
        })}
      </div>}
    </dialog>
    <dialog ref={escapeDialog} aria-labelledby="escape-title" aria-describedby="escape-detail"
      onKeyDown={e => e.stopPropagation()}>
      <h2 id="escape-title">Flee this room?</h2>
      <p id="escape-detail">You can flee up to {FLEE_LIMIT} times per run. {game.escapes === 1
        ? 'This is your last escape.'
        : `You’ll have ${Math.max(0, game.escapes - 1)} left after this.`} Unplayed cards go to the bottom of the deck. Previous actions still count.</p>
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
      <p id="downgrade-detail">{replacement?.card.name} has power {replacement?.card.value}. {replacement && weaponWarning(game, replacement.card.value)} Equipping it discards your current weapon and resets wear.</p>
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
