import { useEffect, useRef } from 'react'

// Change the version and highlights together to announce a release.
const release = {
  version: '0.0.2',
  highlights: [
    ['Preview your move', 'Select a card to see HP changes, strike limits and which cards will stay. Fatal attacks ask for confirmation.'],
    ['Practice your way', 'Choose Learn to play for five rooms with optional hints. After a defeat, replay the last room without changing your score.'],
    ['Follow the action', 'Cards stay in place between moves. Watch your weapon block damage, the dungeon dim in danger and the Joker arrive at shop time.'],
    ['Control animations', 'Open the Settings gear to turn animations on or off, follow your device setting or adjust sound.'],
  ],
}

const seenKey = 'scoundral.releaseSeen'

export function WhatsNew() {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    try {
      if (localStorage.getItem(seenKey) === release.version) return
    } catch {
      // The version button still works when browser storage is blocked.
      return
    }
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  function markSeen() {
    try {
      localStorage.setItem(seenKey, release.version)
    } catch {
      // Storage can become unavailable after the dialog opens.
    }
  }

  return <>
    <small className="game-version">
      <button aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {release.version} · What’s new
      </button>
    </small>
    <dialog className="whats-new" ref={dialog} aria-labelledby="updates-title" onClose={markSeen}>
      <h2 id="updates-title">What’s new in {release.version}</h2>
      <dl>
        {release.highlights.map(([title, detail]) =>
          <div key={title}><dt>{title}</dt><dd>{detail}</dd></div>
        )}
      </dl>
      <button onClick={() => dialog.current?.close()}>Got it</button>
    </dialog>
  </>
}
