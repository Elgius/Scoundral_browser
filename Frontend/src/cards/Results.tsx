import type { RunSummary } from '../api'

type Props = { score: number, summary: RunSummary, actions: number }

export function Results({ score, summary, actions }: Props) {
  const { points } = summary
  return <section className="run-summary" aria-label="Run summary">
    <div className="final-score">Score <strong>{score.toLocaleString('en-US')}</strong></div>
    <details>
      <summary>Score breakdown</summary>
      <dl>
        <div><dt>Monster ranks × 10</dt><dd>{points.monsters}</dd></div>
        {points.victory > 0 && <>
          <div><dt>Victory</dt><dd>+{points.victory}</dd></div>
          <div><dt>HP left × 10</dt><dd>+{points.health}</dd></div>
          <div><dt>Escapes left × 25</dt><dd>+{points.escapes}</dd></div>
        </>}
      </dl>
    </details>
    <dl className="run-stats">
      <div><dt>Monsters slain</dt><dd>{summary.monstersDefeated}</dd></div>
      <div><dt>Rooms cleared</dt><dd>{summary.roomsCleared}</dd></div>
      <div><dt>Damage taken</dt><dd>{summary.damageTaken}</dd></div>
      <div><dt>HP restored</dt><dd>{summary.healthRestored}</dd></div>
      <div><dt>Gold earned</dt><dd>{summary.goldEarned}</dd></div>
      <div><dt>Gold spent</dt><dd>{summary.goldSpent}</dd></div>
      <div><dt>Actions</dt><dd>{actions}</dd></div>
      <div><dt>Escapes used</dt><dd>{summary.escapesUsed}</dd></div>
    </dl>
  </section>
}
