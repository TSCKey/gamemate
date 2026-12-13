// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import type { Settings } from '../src/shared/types'
import {
  capabilitiesOf,
  CLOUD_PROVIDERS,
  type CloudModel,
  type CloudProvider
} from '../src/shared/providers'

const { setupI18n } = await import('../src/renderer/src/i18n')
const { default: AiPanel } = await import('../src/renderer/src/components/AiPanel')
const { default: ChatBubble } = await import('../src/renderer/src/components/ChatBubble')
const { answering } = await import('../src/renderer/src/hooks/answering')
const { ABOUT, pickDefaultModel } = await import('../src/renderer/src/cloudProviders')
setupI18n()
vi.mock('electron', () => ({ app: { getPath: () => '' } }))
vi.mock('../src/main/games/current', () => ({ allGames: () => [] }))
const { allowedLink } = await import('../src/main/system/links')

const on = (model: string, more = {}): Settings['providers'][CloudProvider] => ({
  consent: true,
  enabled: true,
  model,
  capabilities: capabilitiesOf('openai', 'gpt-6'),
  ...more
})
const OFF = { ...on(''), consent: false, enabled: false }
const settings = (
  providers: Partial<Settings['providers']> = {},
  more: Partial<Settings> = {}
): Settings =>
  ({
    answersEngine: 'local',
    commentaryEngine: 'local',
    providers: { gemini: OFF, openai: OFF, openrouter: OFF, ...providers },
    providerOrder: [...CLOUD_PROVIDERS],
    ...more
  }) as Settings
const render = (s: Settings): string =>
  renderToString(createElement(AiPanel, { settings: s, update: () => {}, localName: 'Qwen' }))
const options = (html: string, label: string): string =>
  new RegExp(`<select[^>]*aria-label="${label}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1] ?? ''

describe('the online AIs in Settings', () => {
  it('are listed with a Set up button until the player agreed', () => {
    const html = render(settings())
    for (const name of ['Google Gemini', 'OpenAI', 'OpenRouter']) {
      expect(html).toContain(`<h3>${name}</h3>`)
    }
    expect(html).toContain('aria-label="Set up OpenRouter"')
    expect(html).not.toContain('Turn off OpenAI')
    expect(html).not.toContain('Order of the online AIs')
  })

  it('can be chosen for a job only once they are set up', () => {
    const choices = options(render(settings({ openai: on('gpt-6-luna') })), 'AI for questions')
    expect(choices).toMatch(/<option value="openai">OpenAI<\/option>/)
    expect(choices).toMatch(/<option[^>]*disabled=""[^>]*>OpenRouter \(set it up first\)/)
    expect(choices).toMatch(/<option value="auto">/)
    expect(options(render(settings()), 'AI for questions')).toMatch(
      /<option value="auto" disabled="">/
    )
  })

  it('show their order, the AI on this PC last, once there are two', () => {
    const html = render(
      settings(
        { gemini: on('gemini-flash'), openrouter: on('a/b') },
        { providerOrder: ['openrouter', 'openai', 'gemini'] }
      )
    )
    const order = /<ol class="provider-order">([\s\S]*?)<\/ol>/.exec(html)?.[1] ?? ''
    const names = [...order.matchAll(/<li><span>(.+?)<\/span>/g)].map((m) =>
      m[1].replaceAll('<!-- -->', '')
    )
    expect(names).toEqual(['1. OpenRouter', '2. Google Gemini', '3. On this PC (Qwen)'])
    expect(order).toMatch(/disabled=""[^>]*aria-label="Move OpenRouter up"/)
    expect(order).toMatch(/disabled=""[^>]*aria-label="Move Gemini down"/)
  })

  it('say when the companion’s model can’t see the game', () => {
    const blind = on('a/text', { capabilities: capabilitiesOf('openrouter', 'a/text') })
    expect(render(settings({ openrouter: blind }, { commentaryEngine: 'openrouter' }))).toMatch(
      /can(&#x27;|')t see screenshots, so the companion/
    )
  })

  it('link only to pages GameMate may open', () => {
    for (const id of CLOUD_PROVIDERS) {
      const { keyLink, terms, privacy } = ABOUT[id]
      for (const link of [keyLink, terms, privacy]) expect(allowedLink(link), link).toBe(true)
    }
  })
})

describe('the model to start with', () => {
  const models = (...ids: string[]): CloudModel[] =>
    ids.map((id) => ({ id, capabilities: capabilitiesOf('openai', id) }))

  it('is a fast and cheap one, and the player’s pick on OpenRouter', () => {
    expect(pickDefaultModel('openai', models('gpt-6', 'gpt-6-luna', 'gpt-5-mini'))?.id).toBe(
      'gpt-6-luna'
    )
    expect(
      pickDefaultModel('gemini', models('gemini-pro', 'gemini-flash-lite', 'gemini-flash'))?.id
    ).toBe('gemini-flash')
    expect(pickDefaultModel('openrouter', models('a/b'))).toBeNull()
    expect(pickDefaultModel('openai', [])).toBeNull()
  })
})

describe('what the windows know about the AI that answers', () => {
  const local = { ready: true, name: 'Qwen', vision: true }
  const none = { ready: false, name: 'Qwen', vision: true }
  const blind = on('a/text', { capabilities: capabilitiesOf('openrouter', 'a/text') })

  it('is the chosen online AI, its model and what it can see', () => {
    const s = settings({ openrouter: blind }, { answersEngine: 'openrouter' })
    expect(answering(s, none)).toEqual({ ready: true, vision: false, name: 'a/text' })
    // The AI on this PC takes over the questions with a screenshot.
    expect(answering(s, local).vision).toBe(true)
  })

  it('keeps “On this PC” on this PC', () => {
    expect(answering(settings({ openai: on('gpt-6') }), none)).toEqual(none)
  })

  it('is ready in Auto with any of them', () => {
    const auto = { answersEngine: 'auto' } as const
    expect(answering(settings({ openai: on('gpt-6') }, auto), none).ready).toBe(true)
    expect(answering(settings({}, auto), none).ready).toBe(false)
    expect(answering(settings({ openai: on('gpt-6', { enabled: false }) }, auto), none).ready).toBe(
      false
    )
  })
})

describe('the note under an answer', () => {
  const bubble = (answeredBy: object, onAuto = false): string =>
    renderToString(
      createElement(ChatBubble, {
        message: { role: 'assistant', content: 'Hi', answeredBy } as never,
        onAuto
      })
    )

  it('names the AI in Auto, and when another one had to answer', () => {
    expect(bubble({ provider: 'openrouter', model: 'a/b' }, true)).toContain('☁ OpenRouter')
    expect(bubble({ provider: 'openai', model: 'x', reason: 'Gemini is busy' })).toContain(
      'Gemini is busy'
    )
    expect(bubble({ provider: 'openai', model: 'x' })).not.toContain('answered-by')
  })
})
