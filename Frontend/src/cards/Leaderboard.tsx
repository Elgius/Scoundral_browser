import { useRef } from 'react'
import { Icon } from './Icon'

export function Leaderboard() {
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button aria-label="Leaderboard" title="Leaderboard" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      <Icon name="trophy" />
    </button>
    <dialog ref={dialog} className="leaderboard" aria-labelledby="leaderboard-title"
      closedby="any" onKeyDown={event => event.stopPropagation()}>
      <Icon name="trophy" />
      <h2 id="leaderboard-title">Leaderboard</h2>
      <p>Coming soon</p>
      <button onClick={() => dialog.current?.close()}>Close</button>
    </dialog>
  </>
}
