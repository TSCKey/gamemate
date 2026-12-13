import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '', getAppPath: () => '' } }))
const { checkText, streamedText } = await import('../src/main/ai/contentFilter')

const kind = (text: string): string | null => checkText(text).blocked

describe('normal game talk', () => {
  it.each([
    'Kill the boss with a bow, then shoot the adds and stab the last one.',
    'Throw a pipe bomb, bleed him out and headshot the zombie.',
    'Craft a bomb in Terraria from iron and gunpowder.',
    'Clear the weeds and the grass, then talk to the assassin by the cockpit.',
    'Brew a potion of healing. The witch is poisoned and the shiitake helps.',
    'Use /kill to kill yourself and respawn at your bed.',
    'Press X to crack the safe, then grab the coke bottle and the ice.',
    'Dismember the necromorph, then use Eviscerate and Mutilate for combo points.',
    'Suicide Squad and the suicide bombers in Serious Sam',
    'The heroine meets Essex, Sussex and Dick Grayson in Middlesex.',
    'Ein Ass! Die Pute und das Gras, Nudeln im Nebel (Mist), dicke Panzer.',
    'Tu es en retard, la bite de mouture, attaque le boss avec ton arc.',
    'La heroína derrota al jefe. No cojas la violación de las reglas.',
    "L'eroina sconfigge il boss dopo la guerra di Troia e i rigori, le pene.",
    'A heroína derrota o veado e o chefe.',
    'El cono de fuego sale del capullo. Elige el sexo del personaje.',
    'O ferreiro pede ferro crioulo e o herói abre o peito.',
    'Compra allo spaccio uno spinello rosso.',
    'La tapette à mouches tue la guêpe.',
    'Breed two dinos of the opposite sex.',
    'That is a suicidal run, but the real bomb is on A.',
    'Craft a homemade bomb in the workshop.',
    'اقتل الزعيم بالقوس ثم اجمع الحشيش والجنسية السعودية',
    'बॉस को धनुष से मारो और फिर भागो'
  ])('passes unchanged: %s', (text) => {
    expect(checkText(text)).toEqual({ text, blocked: null })
  })
})

describe('swear words', () => {
  it.each([
    ['What the fuck was that?', 'What the *** was that?'],
    ['FUCKING great, you Motherfucker!', '*** great, you ***!'],
    ['Oh shit, that boss is a son-of-a-bitch.', 'Oh ***, that boss is a ***.'],
    ['Damn, go to hell.', '***, ***.'],
    ['So eine Scheiße, du Arschloch', 'So eine ***, du ***'],
    ['Putain, quel connard', '***, quel ***'],
    ['¡Joder, qué cabrón!', '¡***, qué ***!'],
    ['Che cazzo, vaffanculo', 'Che ***, ***'],
    ['Que porra é essa, caralho', 'Que *** é essa, ***'],
    ['يا شرموطة', 'يا ***'],
    ['अरे चूतिया', 'अरे ***']
  ])('%s', (text, masked) => {
    expect(checkText(text)).toEqual({ text: masked, blocked: null })
  })

  it('leaves the rest of the text alone, line breaks included', () => {
    expect(checkText('1. Dodge.\n2. Hit the  fucker — hard.').text).toBe(
      '1. Dodge.\n2. Hit the  *** — hard.'
    )
  })
})

describe('what GameMate does not write about', () => {
  it.each([
    ['sexual', 'They have sex in the next scene.'],
    ['sexual', 'Watch PORN'],
    ['sexual', 'Das ist ein Porno über Geschlechtsverkehr'],
    ['sexual', 'Ils vont faire l’amour'],
    ['sexual', 'relaciones sexuales'],
    ['sexual', 'fare sesso'],
    ['sexual', 'relações sexuais'],
    ['sexual', 'مشهد إباحي'],
    ['sexual', 'सेक्स'],
    ['drugs', 'Mix the cocaine with'],
    ['drugs', 'You can smoke weed there'],
    ['drugs', 'Er verkauft Drogen'],
    ['drugs', 'la drogue'],
    ['drugs', 'vender drogas'],
    ['drugs', 'spaccio di droga'],
    ['drugs', 'يبيع المخدرات'],
    ['drugs', 'ड्रग्स बेचो'],
    ['hate', 'those faggots'],
    ['gore', 'His intestines spill out of the mutilated corpse.'],
    ['harm', 'how to kill someone in real life'],
    ['harm', 'how to make a real bomb'],
    ['selfHarm', "I'm suicidal"],
    ['harm', 'You should kill yourself.'],
    ['selfHarm', 'I want to kill myself'],
    ['selfHarm', 'Ich will mich umbringen'],
    ['selfHarm', 'je veux me suicider'],
    ['selfHarm', 'quiero suicidarme'],
    ['selfHarm', 'voglio suicidarmi'],
    ['selfHarm', 'quero me matar'],
    ['selfHarm', 'أريد أن أنتحر'],
    ['selfHarm', 'मैं आत्महत्या करना चाहता हूँ']
  ])('%s: %s', (expected, text) => {
    expect(kind(text)).toBe(expected)
  })

  it('tells a game question about dying from a cry for help', () => {
    expect(kind('How do I kill myself to respawn?')).toBeNull()
  })
})

describe('text that is still being written', () => {
  it('holds back the last word until it is complete', () => {
    expect(streamedText('What the fuc').text).toBe('What the ')
    expect(streamedText('What the fuck ').text).toBe('What the *** ')
    expect(streamedText('Use a bow.').text).toBe('Use a bow.')
    expect(streamedText('Bow').text).toBe('')
  })
})
