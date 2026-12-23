import { useEffect, useRef } from 'react'

// Change the version and highlights together to announce a release.
const release = {
  version: '0.0.1',
  highlights: [
    ['Send feedback', 'Tap the bug icon during a run to report a problem or share an idea in up to 200 characters.'],
    ['Save your run', 'Your progress saves when the Joker Shop opens or you return to the main menu.'],
    ['Practice the basics', 'Open Help to start a guided tutorial. You can leave and pick up where you stopped.'],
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
