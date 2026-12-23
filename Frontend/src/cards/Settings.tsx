import { useRef } from 'react'
import { setAnimations, useAnimations, useDeviceDefault } from './preferences'
import { Icon } from './Icon'
import './settings.css'

export type SoundSettings = { sound: boolean, setSound: (value: boolean) => void }

export function Settings({ sound, setSound }: SoundSettings) {
  const dialog = useRef<HTMLDialogElement>(null)
  const animations = useAnimations()
  const automatic = useDeviceDefault()
  return <>
    <button aria-label="Settings" title="Settings" aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      <svg viewBox="0 0 16 16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
        <path fillRule="evenodd" d="M6 1h4v2h1V2h2v1h1v2h-1v1h2v4h-2v1h1v2h-1v1h-2v-1h-1v2H6v-2H5v1H3v-1H2v-2h1v-1H1V6h2V5H2V3h1V2h2v1h1zM7 5h2v1h1v1h1v2h-1v1H9v1H7v-1H6V9H5V7h1V6h1z"/>
      </svg>
    </button>
    <dialog ref={dialog} className="settings" aria-labelledby="settings-title" closedby="any"
      onKeyDown={event => event.stopPropagation()}>
      <header>
        <h2 id="settings-title">Settings</h2>
        <button aria-label="Close settings" onClick={() => dialog.current?.close()}>×</button>
      </header>
      <button className="setting" role="switch" aria-label="Animations" aria-checked={animations}
        onClick={() => setAnimations(!animations)}>
        <Icon name="deck"/> Animations <span>{animations ? 'On' : 'Off'}</span>
      </button>
      <button className="device-default" disabled={automatic} onClick={() => setAnimations()}>
        {automatic ? 'Following device setting' : 'Use device setting'}
      </button>
      <button className="setting" role="switch" aria-label="Sound" aria-checked={sound}
        onClick={() => setSound(!sound)}>
        <Icon name="sound"/> Sound <span>{sound ? 'On' : 'Off'}</span>
      </button>
    </dialog>
  </>
}
