import { useEffect, useRef } from 'react'
import notes from '../WHATS_NEW.md?raw'

const [heading, ...sections] = notes.trim().split(/^##[ \t]+/m)
const version = heading.replace(/^#\s+/, '').trim()
const highlights = sections.map(section => {
  const [title, ...body] = section.trim().split(/\r?\n/)
  return { title: title.trim(), detail: body.join('\n').trim() }
})

const seenKey = 'scoundral.releaseSeen'

export function WhatsNew() {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    try {
      if (localStorage.getItem(seenKey) === version) return
    } catch {
      // The version button still works when browser storage is blocked.
      return
    }
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  function markSeen() {
    try {
      localStorage.setItem(seenKey, version)
    } catch {
      // Storage can become unavailable after the dialog opens.
    }
  }

  return <>
    <small className="game-version">
      <button aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        {version} · What’s new
      </button>
    </small>
    <dialog className="whats-new" ref={dialog} aria-labelledby="updates-title" onClose={markSeen}>
      <h2 id="updates-title">What’s new in {version}</h2>
      <dl>
        {highlights.map(({ title, detail }) =>
          <div key={title}><dt>{title}</dt><dd>{detail}</dd></div>
        )}
      </dl>
      <button onClick={() => dialog.current?.close()}>Got it</button>
    </dialog>
  </>
}
