import { useRef, useState } from 'react'

const limit = 200
const title = 'Report a bug or share feedback'

export function ReportButton() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const sending = status === 'sending'

  async function send(form: HTMLFormElement) {
    if (sending || !message.trim()) return
    setStatus('sending')
    try {
      const type = new FormData(form).get('type')
      const response = await fetch('/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, message }),
        signal: AbortSignal.timeout(15000),
      })
      if (response.status !== 204) throw new Error()
      setMessage('')
      setStatus('sent')
    } catch {
      setStatus('error')
    }
  }

  return <>
    <button aria-label={title} title={title} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
        <path d="M4 1h2v2h4V1h2v2h-2v2H6V3H4zM4 6h3v9H5v-2H3v-2H1V9h2V8H1V5h2v2h1zm8 0H9v9h2v-2h2v-2h2V9h-2V8h2V5h-2v2h-1zM1 13h2v2H1zm12 0h2v2h-2z"/>
      </svg>
    </button>
    <dialog ref={dialog} className="report" aria-labelledby="report-title"
      onClose={() => setStatus('idle')} onCancel={event => { if (sending) event.preventDefault() }}>
      <h2 id="report-title">{status === 'sent' ? 'Message sent' : title}</h2>
      {status === 'sent' ? <>
        <p role="status">Thanks for helping improve the game!</p>
        <button onClick={() => dialog.current?.close()}>Back to game</button>
      </> : <form onSubmit={event => { event.preventDefault(); void send(event.currentTarget) }}>
        <div className="report-types">
          <label><input type="radio" name="type" value="BUG" defaultChecked disabled={sending}/> Bug report</label>
          <label><input type="radio" name="type" value="FEEDBACK" disabled={sending}/> Feedback</label>
        </div>
        <label htmlFor="report-message">Message</label>
        <textarea id="report-message" rows={4} required readOnly={sending} value={message}
          aria-describedby="report-count"
          onChange={event => setMessage(Array.from(event.target.value).slice(0, limit).join(''))}/>
        <small id="report-count">{Array.from(message).length}/{limit}</small>
        {status === 'error' && <p role="alert">Couldn’t send your message. Please try again.</p>}
        <div className="dialog-choice">
          <button type="button" disabled={sending} onClick={() => dialog.current?.close()}>Cancel</button>
          <button disabled={sending || !message.trim()}>{sending ? 'Sending…' : 'Send'}</button>
        </div>
      </form>}
    </dialog>
  </>
}
