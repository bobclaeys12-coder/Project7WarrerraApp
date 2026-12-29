import { useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../api/client'
import { findPlayer } from '../api/load'
import type { Player } from '../api/load'
import { batch } from '../useSnapshot'

export default function PlayerForm({
  player,
  onChange,
}: {
  player: Player | null
  onChange: (player: Player | null) => void
}) {
  const [editing, setEditing] = useState(player === null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const found = await findPlayer(batch, name)
      if (found) {
        onChange(found)
        setEditing(false)
      } else setError(`No player called "${name.trim()}" was found.`)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Searching for a username failed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!editing && player) {
    return (
      <span className="player">
        <strong>{player.name}</strong>
        <button type="button" className="link" onClick={() => setEditing(true)}>
          Change
        </button>
      </span>
    )
  }
  return (
    <form className="player-form" onSubmit={submit}>
      <label htmlFor="username">Your Warera username</label>
      <div className="row">
        <input
          id="username"
          value={name}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={busy || !name.trim()}>
          {busy ? 'Checking…' : 'Save'}
        </button>
        {player && (
          <button type="button" className="link" onClick={() => setEditing(false)}>
            Cancel
          </button>
        )}
      </div>
      {error && <p className="warn" role="alert">{error}</p>}
      <p className="small muted">Saved on this device only. No password or login needed.</p>
    </form>
  )
}
