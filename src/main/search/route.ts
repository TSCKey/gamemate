// Which sources a question goes to, which counts most, and how long each may take. Questions about
// what is current go to the game's official posts first and its wiki second; questions about how
// things work and lore go to the wiki first, and official posts then count only when they are
// about the thing asked. Either way both are read at the same time.
import { TIME_SENSITIVE, type SearchIntent } from './intent'

export type SourceKind = 'official' | 'wiki'

export interface SourcePlan {
  // The sources, the one that counts most first.
  order: SourceKind[]
  // How long each may hold up the answer; past that search goes on without it.
  waitMs: Record<SourceKind, number>
  // Official posts only count when they are about the topic.
  officialAboutTopic: boolean
}

export function planSources(intent: SearchIntent): SourcePlan {
  if (TIME_SENSITIVE.has(intent)) {
    return {
      order: ['official', 'wiki'],
      waitMs: { official: 6_000, wiki: 2_500 },
      officialAboutTopic: false
    }
  }
  return {
    order: ['wiki', 'official'],
    waitMs: { wiki: 4_000, official: 2_500 },
    officialAboutTopic: true
  }
}
