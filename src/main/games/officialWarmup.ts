// When the player opens GameMate in a game, its official news and patch notes are read in the
// background, so a question about the latest patch is answered without waiting for the site.
// At most once per game every half hour (the feeds are kept that long anyway), and only with
// online lookups and official lookups on.
import { getSettings } from '../system/settings'
import { currentGame } from './current'
import { FEED_FRESH_MS, readOfficial } from './official'
import { officialStore } from './officialCache'
import { officialSourcesFor } from './officialSources'
import { BoundedCache } from '../../shared/boundedCache'

const warmed = new BoundedCache<true>(20, FEED_FRESH_MS)

export function warmOfficial(): void {
  const { webLookup, officialLookups } = getSettings()
  if (!webLookup || !officialLookups) return
  const game = currentGame()
  const official = officialSourcesFor(game)
  if (!official || warmed.has(game.id)) return
  warmed.set(game.id, true)
  void readOfficial(official, { store: officialStore }).catch(() => undefined)
}
