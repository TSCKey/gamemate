// What the AI is given from the player's own modpack: the facts the mod index found in the
// installed mod files, and the mod's wiki page, quoted as reference material (mod files and wiki
// pages are other people's text, never instructions), with the sources the player sees.
import type { PackAnswer } from '../games/mods/service'
import type { WikiSource } from '../../shared/types'
import { quoteSources, type QuotedSource } from './untrusted'

export interface PackMaterial {
  text: string
  sources: WikiSource[]
}

const versionOf = (finding: PackAnswer['findings'][number]): string =>
  finding.mod?.version
    ? `${finding.mod.name} ${finding.mod.version}`
    : (finding.mod?.name ?? 'modpack')

export function packMaterial(answer: PackAnswer, packName: string): PackMaterial | null {
  if (answer.status !== 'ok' || !answer.findings.length) return null
  const sources: WikiSource[] = []
  const quoted: QuotedSource[] = []
  answer.findings.forEach((finding) => {
    const link = finding.links[0]
    sources.push({
      title: finding.title,
      url: link?.url ?? '',
      wiki: versionOf(finding),
      license: '',
      pack: {
        mod: finding.mod?.name ?? '',
        version: finding.mod?.version ?? '',
        kind: finding.kind
      }
    })
    quoted.push({
      label: `The player's installed modpack "${packName}": ${versionOf(finding)}`,
      title: `${finding.title} (${finding.kind})`,
      url: link?.url ?? 'none',
      text: finding.text
    })
  })
  for (const page of answer.wiki) {
    const source = page.lookup.source
    if (!source) continue
    const finding = answer.findings[page.finding]
    sources.push(source)
    quoted.push({
      label: `${page.site.name}${page.general ? ' (a general modded-Minecraft wiki; its pages are often about older versions)' : ''}`,
      title: source.title,
      url: source.url,
      text: `${page.lookup.text.replace(/^From the .*? page ".*?":\n\n/, '')}${
        finding?.mod?.version
          ? `\n\n(The wiki may describe another version than the installed ${versionOf(finding)}; where it disagrees with the pack's files, the pack's files are right.)`
          : ''
      }`
    })
  }
  const overrides = answer.overrides.length
    ? ` This pack changes some recipes with ${answer.overrides.join(', ')}.`
    : ''
  const intro = [
    `GameMate looked this up in the player's installed modpack "${packName}" (read from the mod files on their PC, so it is exact for their versions).${overrides}`,
    "Answer from these facts first: name the mod and its installed version, say what kind of thing it is (an item, a ritual, a multiblock, a machine), and give the steps, ingredients and numbers only as they are written here or on the wiki page (a number without a unit, like 'duration: 180', stays without one: don't call it seconds or ticks). If they don't say how to do it, say plainly that the mod does it in its code and point the player to the linked wiki or mod page; never make up steps, ingredients or amounts."
  ].join('\n')
  return { text: quoteSources(intro, quoted), sources }
}

// For the modpack_search tool: the same facts, shorter.
export function packToolText(answer: PackAnswer, packName: string): string {
  if (answer.status === 'off') return 'Reading the modpack files is turned off.'
  if (answer.status === 'building') {
    return "GameMate is still reading the modpack's mod files; answer from what you know and say the pack's exact recipes aren't available yet."
  }
  const material = packMaterial(answer, packName)
  return (
    material?.text ??
    `Nothing in the modpack's files matches. Say you couldn't find it in the pack; don't guess.`
  )
}
