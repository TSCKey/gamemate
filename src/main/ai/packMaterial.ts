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
    : (finding.mod?.name ?? (finding.origin ? "the pack's own files" : 'modpack'))

// The pack's files or the mods' pages say how it works, not only that it is there.
export const packExplains = (answer: PackAnswer | null): boolean =>
  answer?.status === 'ok' &&
  Boolean(
    (answer.findings[0]?.hasSteps && answer.findings[0].match !== 'near') ||
    answer.wiki.length ||
    answer.modPage
  )

export function packMaterial(
  answer: PackAnswer,
  packName: string,
  // GameMate writes "I think you mean …" before the answer itself.
  saysMeant = true
): PackMaterial | null {
  if (answer.status !== 'ok') return null
  if (!answer.findings.length && !answer.wiki.length && !answer.modPage) return null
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
        kind: finding.kind,
        ...(finding.origin ? { origin: finding.origin.from, file: finding.origin.file } : {})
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
      label: `${page.site.name}${page.general ? ' (a general modded-Minecraft wiki; its pages are often about older versions)' : ' (about the mod in general: this pack may have the player get or use it another way)'}`,
      title: source.title,
      url: source.url,
      text: `${page.lookup.text.replace(/^From the .*? page ".*?":\n\n/, '')}${
        finding?.mod?.version
          ? `\n\n(The wiki may describe another version than the installed ${versionOf(finding)}; where it disagrees with the pack's files, the pack's files are right.)`
          : ''
      }`
    })
  }
  if (answer.modPage?.source) {
    sources.push(answer.modPage.source)
    quoted.push({
      label: 'The mod’s page on Modrinth (what the mod is about, not exact for this pack)',
      title: answer.modPage.source.title,
      url: answer.modPage.source.url,
      text: answer.modPage.text
    })
  }
  const overrides = answer.overrides.length
    ? ` This pack changes some recipes with ${answer.overrides.join(', ')}.`
    : ''
  // Something the pack itself defines: a quest, a character, a place.
  const ownThing = Boolean(answer.findings[0]?.origin && !answer.findings[0].mod)
  const intro = [
    `GameMate looked this up in the player's installed modpack "${packName}" (read from the mod files and the pack's own quests, texts and configs on their PC, so it is exact for their versions).${overrides}`,
    ownThing
      ? "Answer in a few short sentences from the pack's files: what or who it is, where it is, and what it asks for or gives, as far as it is written here. Only what is written: no steps, places, links or numbers of your own, and no talk of files or data."
      : "Answer from these facts first: name the mod and its installed version, say what kind of thing it is (an item, a ritual, a multiblock, a machine), and give the steps, ingredients and numbers only as they are written here or on the wiki page (a number without a unit, like 'duration: 180', stays without one: don't call it seconds or ticks). If they don't say how to do it, say plainly that the mod does it in its code and point the player to the linked wiki or mod page; never make up steps, ingredients or amounts.",
    !answer.findings.length
      ? `The pack's own files have nothing named "${answer.topic ?? ''}"; this is from the pages below. Say so.`
      : answer.findings[0].match === 'near'
        ? `These only share some words with the question. Use them only if they fit it; if not, say you couldn't find it and name "${answer.findings[0].title}" as the closest you found.`
        : '',
    answer.meant
      ? saysMeant
        ? `The player wrote the name of "${answer.meant}" differently. GameMate has told them so: start straight with what it is or how to do it.`
        : `The player wrote the name differently. Begin the answer with "I think you mean ${answer.meant}."`
      : ''
  ]
    .filter(Boolean)
    .join('\n')
  return { text: quoteSources(intro, quoted), sources }
}

// For the modpack_search tool: the same facts, shorter.
export function packToolText(answer: PackAnswer, packName: string): string {
  if (answer.status === 'off') return 'Reading the modpack files is turned off.'
  if (answer.status === 'building') {
    return "GameMate is still reading the modpack's mod files; answer from what you know and say the pack's exact recipes aren't available yet."
  }
  if (answer.status === 'failed') {
    return "GameMate couldn't read this modpack's files. Say so; don't guess what the pack has."
  }
  const material = packMaterial(answer, packName, false)
  if (!material) {
    const close = answer.closest?.length
      ? ` Names that come close: ${answer.closest.join(', ')}.`
      : ''
    return `GameMate found nothing in the modpack's files that fits.${close} Say you couldn't find it in the pack's files, never that it doesn't exist; don't guess.`
  }
  return material.text
}
