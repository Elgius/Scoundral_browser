import { useState } from 'react'
import { startTutorial, type Game } from '../api'

export function TutorialButton({ enter }: { enter: (game: Game) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function open() {
    setBusy(true)
    setError(false)
    try {
      enter(await startTutorial())
    } catch {
      setError(true)
      setBusy(false)
    }
  }
  return <>
    <button className="learn" disabled={busy} onClick={open}>{busy ? 'Opening…' : 'Play tutorial'}</button>
    {error && <p role="alert">Couldn’t open the tutorial. Please try again.</p>}
  </>
}
