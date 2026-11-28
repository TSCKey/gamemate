// Common game words in GameMate's other languages, in English: game wikis are in English, so
// "Diamanten", "الألماس" and "हीरे" are looked up as "diamond". A word list rather than a model:
// it costs a few kilobytes and no time, and covers the words players use most. Names of a game's
// own things ("Letzter Richter" for "Last Judge") are only found when their words are here.
import { fold } from './text'

type Forms = Partial<Record<'de' | 'fr' | 'es' | 'pt' | 'it' | 'ar' | 'hi', string>>

// [English, forms by language]: each form list is "|"-separated, singular and plural.
const ENTRIES: [string, Forms][] = [
  [
    'diamond',
    {
      de: 'diamant|diamanten',
      fr: 'diamant|diamants',
      es: 'diamante|diamantes',
      pt: 'diamante|diamantes',
      it: 'diamante|diamanti',
      ar: 'الماس|ماس|الماسه',
      hi: 'हीरा|हीरे|हीरों'
    }
  ],
  [
    'iron',
    { de: 'eisen', fr: 'fer', es: 'hierro', pt: 'ferro', it: 'ferro', ar: 'حديد', hi: 'लोहा|लोहे' }
  ],
  ['gold', { de: 'gold', es: 'oro', pt: 'ouro', it: 'oro', ar: 'ذهب', hi: 'सोना|सोने' }],
  [
    'emerald',
    {
      de: 'smaragd|smaragde',
      fr: 'emeraude|emeraudes',
      es: 'esmeralda|esmeraldas',
      pt: 'esmeralda|esmeraldas',
      it: 'smeraldo|smeraldi',
      ar: 'زمرد',
      hi: 'पन्ना'
    }
  ],
  [
    'coal',
    {
      de: 'kohle',
      fr: 'charbon',
      es: 'carbon',
      pt: 'carvao',
      it: 'carbone',
      ar: 'فحم',
      hi: 'कोयला'
    }
  ],
  [
    'ore',
    {
      de: 'erz|erze',
      fr: 'minerai|minerais',
      es: 'mena|menas',
      pt: 'minerio|minerios',
      it: 'minerale|minerali',
      ar: 'خام',
      hi: 'अयस्क'
    }
  ],
  [
    'obsidian',
    {
      de: 'obsidian',
      fr: 'obsidienne',
      es: 'obsidiana',
      pt: 'obsidiana',
      it: 'ossidiana',
      ar: 'اوبسيديان|سبج',
      hi: 'ओब्सीडियन'
    }
  ],
  [
    'wood',
    { de: 'holz', fr: 'bois', es: 'madera', pt: 'madeira', it: 'legno', ar: 'خشب', hi: 'लकड़ी' }
  ],
  [
    'stone',
    {
      de: 'stein|steine',
      fr: 'pierre|pierres',
      es: 'piedra|piedras',
      pt: 'pedra|pedras',
      it: 'pietra|pietre',
      ar: 'حجر',
      hi: 'पत्थर'
    }
  ],
  [
    'water',
    { de: 'wasser', fr: 'eau', es: 'agua', pt: 'agua', it: 'acqua', ar: 'ماء|مويه', hi: 'पानी' }
  ],
  ['lava', { ar: 'حمم', hi: 'लावा' }],
  ['fire', { de: 'feuer', fr: 'feu', es: 'fuego', pt: 'fogo', it: 'fuoco', ar: 'نار', hi: 'आग' }],
  [
    'nether',
    {
      de: 'nether',
      fr: 'nether',
      es: 'nether',
      pt: 'nether',
      it: 'nether',
      ar: 'نذر|نيذر|نيثر',
      hi: 'नेदर'
    }
  ],
  [
    'portal',
    {
      de: 'portal|portale',
      fr: 'portail|portails',
      es: 'portal|portales',
      pt: 'portal|portais',
      it: 'portale|portali',
      ar: 'بوابه|بوابات',
      hi: 'पोर्टल'
    }
  ],
  [
    'dragon',
    {
      de: 'drache|drachen',
      fr: 'dragon|dragons',
      es: 'dragon|dragones',
      pt: 'dragao|dragoes',
      it: 'drago|draghi',
      ar: 'تنين',
      hi: 'ड्रैगन'
    }
  ],
  [
    'ender',
    {
      de: 'ender',
      fr: 'ender',
      es: 'ender',
      pt: 'ender',
      it: 'ender',
      ar: 'اندر|الاندر',
      hi: 'एंडर'
    }
  ],
  ['creeper', { ar: 'كريبر', hi: 'क्रीपर' }],
  [
    'zombie',
    {
      de: 'zombie|zombies',
      fr: 'zombie|zombies',
      es: 'zombi|zombis',
      pt: 'zumbi|zumbis',
      it: 'zombie',
      ar: 'زومبي',
      hi: 'ज़ॉम्बी|जॉम्बी'
    }
  ],
  [
    'skeleton',
    {
      de: 'skelett|skelette',
      fr: 'squelette|squelettes',
      es: 'esqueleto|esqueletos',
      pt: 'esqueleto|esqueletos',
      it: 'scheletro|scheletri',
      ar: 'هيكل عظمي|سكيلتون',
      hi: 'कंकाल'
    }
  ],
  [
    'spider',
    {
      de: 'spinne|spinnen',
      fr: 'araignee|araignees',
      es: 'arana|aranas',
      pt: 'aranha|aranhas',
      it: 'ragno|ragni',
      ar: 'عنكبوت',
      hi: 'मकड़ी'
    }
  ],
  [
    'villager',
    {
      de: 'dorfbewohner',
      fr: 'villageois',
      es: 'aldeano|aldeanos',
      pt: 'aldeao|aldeoes',
      it: 'villico|villici',
      ar: 'قروي|قرويين',
      hi: 'ग्रामीण'
    }
  ],
  [
    'village',
    {
      de: 'dorf|dorfer',
      fr: 'village|villages',
      es: 'aldea|aldeas',
      pt: 'aldeia|aldeias|vila',
      it: 'villaggio|villaggi',
      ar: 'قريه',
      hi: 'गांव|गाँव'
    }
  ],
  [
    'enchanting',
    {
      de: 'verzaubern|verzauberung|verzauberungen|zaubertisch',
      fr: 'enchantement|enchantements|enchanter',
      es: 'encantamiento|encantamientos|encantar',
      pt: 'encantamento|encantamentos|encantar',
      it: 'incantesimo|incantesimi|incantare',
      ar: 'تسحير|سحر',
      hi: 'जादू|एनचांट'
    }
  ],
  ['elytra', { de: 'elytren|elytra', fr: 'elytres|elytra', ar: 'اليترا' }],
  ['wings', { de: 'flugel', fr: 'ailes', es: 'alas', pt: 'asas', ar: 'اجنحه|جناح', hi: 'पंख' }],
  [
    'warden',
    {
      de: 'warden|wachter',
      fr: 'gardien',
      es: 'guardian',
      pt: 'guardiao',
      it: 'guardiano',
      ar: 'واردن|الحارس',
      hi: 'वार्डन'
    }
  ],
  [
    'sword',
    {
      de: 'schwert|schwerter',
      fr: 'epee|epees',
      es: 'espada|espadas',
      pt: 'espada|espadas',
      it: 'spada|spade',
      ar: 'سيف|سيوف',
      hi: 'तलवार'
    }
  ],
  [
    'pickaxe',
    {
      de: 'spitzhacke|spitzhacken',
      fr: 'pioche|pioches',
      es: 'pico|picos',
      pt: 'picareta|picaretas',
      it: 'piccone|picconi',
      ar: 'معول',
      hi: 'कुदाल'
    }
  ],
  [
    'axe',
    {
      de: 'axt|axte',
      fr: 'hache|haches',
      es: 'hacha|hachas',
      pt: 'machado|machados',
      it: 'ascia|asce',
      ar: 'فاس',
      hi: 'कुल्हाड़ी'
    }
  ],
  [
    'bow',
    {
      de: 'bogen',
      fr: 'arc|arcs',
      es: 'arco|arcos',
      pt: 'arco|arcos',
      it: 'arco|archi',
      ar: 'قوس',
      hi: 'धनुष'
    }
  ],
  [
    'armor',
    {
      de: 'rustung|rustungen',
      fr: 'armure|armures',
      es: 'armadura|armaduras',
      pt: 'armadura|armaduras',
      it: 'armatura|armature',
      ar: 'درع|دروع',
      hi: 'कवच'
    }
  ],
  [
    'shield',
    {
      de: 'schild|schilde',
      fr: 'bouclier|boucliers',
      es: 'escudo|escudos',
      pt: 'escudo|escudos',
      it: 'scudo|scudi',
      ar: 'ترس',
      hi: 'ढाल'
    }
  ],
  [
    'potion',
    {
      de: 'trank|tranke',
      fr: 'potion|potions',
      es: 'pocion|pociones',
      pt: 'pocao|pocoes',
      it: 'pozione|pozioni',
      ar: 'جرعه|جرعات',
      hi: 'पोशन'
    }
  ],
  [
    'horse',
    {
      de: 'pferd|pferde',
      fr: 'cheval|chevaux',
      es: 'caballo|caballos',
      pt: 'cavalo|cavalos',
      it: 'cavallo|cavalli',
      ar: 'حصان|خيل',
      hi: 'घोड़ा|घोड़े'
    }
  ],
  [
    'wolf',
    {
      de: 'wolf|wolfe',
      fr: 'loup|loups',
      es: 'lobo|lobos',
      pt: 'lobo|lobos',
      it: 'lupo|lupi',
      ar: 'ذئب',
      hi: 'भेड़िया'
    }
  ],
  [
    'cat',
    {
      de: 'katze|katzen',
      fr: 'chat|chats',
      es: 'gato|gatos',
      pt: 'gato|gatos',
      it: 'gatto|gatti',
      ar: 'قط|قطه',
      hi: 'बिल्ली'
    }
  ],
  [
    'bee',
    {
      de: 'biene|bienen',
      fr: 'abeille|abeilles',
      es: 'abeja|abejas',
      pt: 'abelha|abelhas',
      it: 'ape|api',
      ar: 'نحله',
      hi: 'मधुमक्खी'
    }
  ],
  [
    'saddle',
    { de: 'sattel', fr: 'selle', es: 'montura', pt: 'sela', it: 'sella', ar: 'سرج', hi: 'काठी' }
  ],
  [
    'bed',
    {
      de: 'bett|betten',
      fr: 'lit|lits',
      es: 'cama|camas',
      pt: 'cama|camas',
      it: 'letto|letti',
      ar: 'سرير',
      hi: 'बिस्तर'
    }
  ],
  [
    'chest',
    {
      de: 'truhe|truhen|kiste|kisten',
      fr: 'coffre|coffres',
      es: 'cofre|cofres',
      pt: 'bau|baus',
      it: 'baule|forziere',
      ar: 'صندوق|صناديق',
      hi: 'संदूक'
    }
  ],
  [
    'key',
    {
      de: 'schlussel',
      fr: 'cle|cles',
      es: 'llave|llaves',
      pt: 'chave|chaves',
      it: 'chiave|chiavi',
      ar: 'مفتاح',
      hi: 'चाबी'
    }
  ],
  [
    'house',
    {
      de: 'haus|hauser',
      fr: 'maison|maisons',
      es: 'casa|casas',
      pt: 'casa|casas',
      it: 'casa|case',
      ar: 'بيت|منزل',
      hi: 'घर'
    }
  ],
  [
    'farm',
    {
      de: 'farm|farmen',
      fr: 'ferme|fermes',
      es: 'granja|granjas',
      pt: 'fazenda|fazendas',
      it: 'fattoria|fattorie',
      ar: 'مزرعه',
      hi: 'खेत'
    }
  ],
  [
    'cave',
    {
      de: 'hohle|hohlen',
      fr: 'grotte|grottes|caverne',
      es: 'cueva|cuevas',
      pt: 'caverna|cavernas',
      it: 'grotta|grotte',
      ar: 'كهف|كهوف',
      hi: 'गुफा'
    }
  ],
  [
    'ship',
    {
      de: 'schiff|schiffe',
      fr: 'navire|navires|bateau',
      es: 'barco|barcos|nave',
      pt: 'navio|navios|barco',
      it: 'nave|navi',
      ar: 'سفينه',
      hi: 'जहाज'
    }
  ],
  [
    'city',
    {
      de: 'stadt|stadte',
      fr: 'ville|villes|cite',
      es: 'ciudad|ciudades',
      pt: 'cidade|cidades',
      it: 'citta',
      ar: 'مدينه',
      hi: 'शहर'
    }
  ],
  [
    'tree',
    {
      de: 'baum|baume',
      fr: 'arbre|arbres',
      es: 'arbol|arboles',
      pt: 'arvore|arvores',
      it: 'albero|alberi',
      ar: 'شجره',
      hi: 'पेड़'
    }
  ],
  [
    'fishing',
    { de: 'angeln', fr: 'peche', es: 'pesca', pt: 'pesca', it: 'pesca', ar: 'صيد', hi: 'मछली' }
  ],
  [
    'map',
    {
      de: 'karte|karten',
      fr: 'carte|cartes',
      es: 'mapa|mapas',
      pt: 'mapa|mapas',
      it: 'mappa|mappe',
      ar: 'خريطه|خرائط',
      hi: 'नक्शा'
    }
  ],
  [
    'boss',
    {
      de: 'boss|bosse|endgegner|bossgegner',
      fr: 'boss',
      es: 'jefe|jefes',
      pt: 'chefe|chefes',
      it: 'boss',
      ar: 'زعيم|بوس',
      hi: 'बॉस'
    }
  ],
  [
    'enemy',
    {
      de: 'gegner|feind|feinde',
      fr: 'ennemi|ennemis',
      es: 'enemigo|enemigos',
      pt: 'inimigo|inimigos',
      it: 'nemico|nemici',
      ar: 'عدو|اعداء',
      hi: 'दुश्मन'
    }
  ],
  [
    'monster',
    {
      de: 'monster',
      fr: 'monstre|monstres',
      es: 'monstruo|monstruos',
      pt: 'monstro|monstros',
      it: 'mostro|mostri',
      ar: 'وحش|وحوش',
      hi: 'राक्षस'
    }
  ],
  [
    'weapon',
    {
      de: 'waffe|waffen',
      fr: 'arme|armes',
      es: 'arma|armas',
      pt: 'arma|armas',
      it: 'arma|armi',
      ar: 'سلاح|اسلحه',
      hi: 'हथियार'
    }
  ],
  [
    'shotgun',
    {
      de: 'schrotflinte|schrotflinten',
      fr: 'fusil a pompe',
      es: 'escopeta|escopetas',
      pt: 'espingarda|espingardas',
      it: 'fucile a pompa',
      ar: 'شوتقن|شوتجن',
      hi: 'शॉटगन'
    }
  ],
  [
    'sniper',
    {
      de: 'scharfschutzengewehr|sniper',
      fr: 'sniper|fusil de precision',
      es: 'francotirador',
      pt: 'atirador|sniper',
      it: 'cecchino|sniper',
      ar: 'قناص|قناصه',
      hi: 'स्नाइपर'
    }
  ],
  [
    'rifle',
    {
      de: 'gewehr|gewehre',
      fr: 'fusil|fusils',
      es: 'rifle|rifles|fusil',
      pt: 'rifle|fuzil',
      it: 'fucile|fucili',
      ar: 'بندقيه|رشاش',
      hi: 'राइफल'
    }
  ],
  [
    'hero',
    {
      de: 'held|helden',
      fr: 'heros',
      es: 'heroe|heroes',
      pt: 'heroi|herois',
      it: 'eroe|eroi',
      ar: 'بطل|ابطال',
      hi: 'हीरो'
    }
  ],
  [
    'character',
    {
      de: 'charakter|charaktere|figur',
      fr: 'personnage|personnages',
      es: 'personaje|personajes',
      pt: 'personagem|personagens',
      it: 'personaggio|personaggi',
      ar: 'شخصيه|شخصيات',
      hi: 'किरदार'
    }
  ],
  [
    'agent',
    {
      de: 'agent|agenten',
      fr: 'agent|agents',
      es: 'agente|agentes',
      pt: 'agente|agentes',
      it: 'agente|agenti',
      ar: 'عميل|عملاء',
      hi: 'एजेंट'
    }
  ],
  [
    'legend',
    {
      de: 'legende|legenden',
      fr: 'legende|legendes',
      es: 'leyenda|leyendas',
      pt: 'lenda|lendas',
      it: 'leggenda|leggende',
      ar: 'اسطوره|اساطير',
      hi: 'लीजेंड'
    }
  ],
  [
    'ability',
    {
      de: 'fahigkeit|fahigkeiten',
      fr: 'competence|competences|capacite|capacites',
      es: 'habilidad|habilidades',
      pt: 'habilidade|habilidades',
      it: 'abilita',
      ar: 'قدره|قدرات|مهاره|مهارات',
      hi: 'क्षमता'
    }
  ],
  [
    'health',
    {
      de: 'leben|lebenspunkte|gesundheit',
      fr: 'vie|sante',
      es: 'vida|salud',
      pt: 'vida|saude',
      it: 'vita|salute',
      ar: 'صحه',
      hi: 'हेल्थ'
    }
  ],
  [
    'mask',
    {
      de: 'maske|masken',
      fr: 'masque|masques',
      es: 'mascara|mascaras',
      pt: 'mascara|mascaras',
      it: 'maschera|maschere',
      ar: 'قناع|اقنعه',
      hi: 'मुखौटा'
    }
  ],
  [
    'quest',
    {
      de: 'quest|quests|aufgabe',
      fr: 'quete|quetes',
      es: 'mision|misiones',
      pt: 'missao|missoes',
      it: 'missione|missioni',
      ar: 'مهمه|مهمات',
      hi: 'मिशन'
    }
  ],
  [
    'moon',
    { de: 'mond', fr: 'lune', es: 'luna', pt: 'lua', it: 'luna', ar: 'قمر', hi: 'चाँद|चांद' }
  ],
  [
    'lord',
    {
      de: 'herr|herrn|herren|lord',
      fr: 'seigneur',
      es: 'senor',
      pt: 'senhor',
      it: 'signore',
      ar: 'سيد|لورد',
      hi: 'लॉर्ड'
    }
  ],
  [
    'eye',
    {
      de: 'auge|augen',
      fr: 'oeil|yeux',
      es: 'ojo|ojos',
      pt: 'olho|olhos',
      it: 'occhio|occhi',
      ar: 'عين',
      hi: 'आँख|आंख'
    }
  ],
  [
    'judge',
    { de: 'richter', fr: 'juge', es: 'juez', pt: 'juiz', it: 'giudice', ar: 'قاضي', hi: 'जज' }
  ],
  [
    'last',
    {
      de: 'letzte|letzten|letzter|letztes',
      fr: 'dernier|derniere',
      es: 'ultimo|ultima',
      pt: 'ultimo|ultima',
      it: 'ultimo|ultima',
      ar: 'اخير|الاخير',
      hi: 'आखिरी'
    }
  ],
  ['king', { de: 'konig', fr: 'roi', es: 'rey', pt: 'rei', ar: 'ملك', hi: 'राजा' }],
  [
    'queen',
    { de: 'konigin', fr: 'reine', es: 'reina', pt: 'rainha', it: 'regina', ar: 'ملكه', hi: 'रानी' }
  ],
  [
    'knight',
    {
      de: 'ritter',
      fr: 'chevalier',
      es: 'caballero',
      pt: 'cavaleiro',
      it: 'cavaliere',
      ar: 'فارس',
      hi: 'शूरवीर'
    }
  ],
  ['mother', { de: 'mutter', fr: 'mere', es: 'madre', pt: 'mae', it: 'madre', hi: 'माँ' }],
  [
    'winter',
    {
      de: 'winter',
      fr: 'hiver',
      es: 'invierno',
      pt: 'inverno',
      it: 'inverno',
      ar: 'شتاء',
      hi: 'सर्दी'
    }
  ],
  [
    'money',
    {
      de: 'geld|wahrung',
      fr: 'argent|monnaie',
      es: 'dinero|moneda',
      pt: 'dinheiro|moeda',
      it: 'soldi|moneta',
      ar: 'فلوس|مال|عمله',
      hi: 'पैसा|पैसे'
    }
  ],
  [
    'damage',
    {
      de: 'schaden',
      fr: 'degats',
      es: 'dano',
      pt: 'dano',
      it: 'danno',
      ar: 'ضرر|ديمج',
      hi: 'नुकसान'
    }
  ],
  [
    'price',
    {
      de: 'preis|kosten',
      fr: 'prix|cout',
      es: 'precio|coste',
      pt: 'preco|custo',
      it: 'prezzo|costo',
      ar: 'سعر|ثمن',
      hi: 'कीमत'
    }
  ],
  [
    'recipe',
    {
      de: 'rezept|rezepte',
      fr: 'recette|recettes',
      es: 'receta|recetas',
      pt: 'receita|receitas',
      it: 'ricetta|ricette',
      ar: 'وصفه',
      hi: 'रेसिपी'
    }
  ],
  [
    'ranked',
    {
      de: 'rangliste|ranked',
      fr: 'classee',
      es: 'clasificatoria',
      pt: 'ranqueada',
      it: 'classificata',
      ar: 'رانكد|تصنيف',
      hi: 'रैंक्ड'
    }
  ],
  [
    'season',
    {
      de: 'saison|season',
      fr: 'saison',
      es: 'temporada',
      pt: 'temporada',
      it: 'stagione',
      ar: 'موسم',
      hi: 'सीज़न|सीजन'
    }
  ],
  [
    'event',
    {
      de: 'event',
      fr: 'evenement',
      es: 'evento',
      pt: 'evento',
      it: 'evento',
      ar: 'فعاليه',
      hi: 'इवेंट'
    }
  ]
]

// Whole phrases first ("netherportal", "بوابة النذر"), which word order alone wouldn't give.
const PHRASES: [string, Forms][] = [
  [
    'nether portal',
    {
      de: 'netherportal',
      fr: 'portail du nether',
      es: 'portal del nether',
      pt: 'portal do nether',
      it: 'portale del nether',
      ar: 'بوابه النذر|بوابه نذر',
      hi: 'नेदर पोर्टल'
    }
  ],
  [
    'end portal',
    { de: 'endportal', fr: "portail de l'end", es: 'portal del end', pt: 'portal do end' }
  ],
  [
    'ender dragon',
    {
      de: 'enderdrache|enderdrachen',
      fr: "dragon de l'ender",
      es: 'dragon del end|dragon ender',
      pt: 'dragao do end|dragao ender',
      it: "drago dell'end|ender drago",
      ar: 'تنين الاندر|تنين اندر',
      hi: 'एंडर ड्रैगन'
    }
  ],
  [
    'enchanting table',
    {
      de: 'zaubertisch',
      fr: "table d'enchantement",
      es: 'mesa de encantamientos',
      pt: 'mesa de encantamentos',
      it: 'tavolo da incantesimi',
      ar: 'طاوله السحر'
    }
  ],
  [
    'final boss',
    {
      de: 'endboss|endgegner',
      fr: 'boss final',
      es: 'jefe final',
      pt: 'chefe final',
      it: 'boss finale',
      ar: 'الزعيم الاخير'
    }
  ],
  ['shotgun', { fr: 'fusil a pompe', it: 'fucile a pompa' }],
  ['skeleton', { ar: 'هيكل عظمي' }]
]

const index = new Map<string, string>()
for (const [english, forms] of [...ENTRIES, ...PHRASES]) {
  for (const list of Object.values(forms)) {
    for (const form of list.split('|')) index.set(fold(form).replace(/'/g, ' ').trim(), english)
  }
}

// The English for a word or phrase (folded), if the list has it.
export function translate(folded: string): string | undefined {
  return index.get(folded)
}

// The longest phrase in the list, in words.
export const LONGEST_PHRASE = Math.max(...[...index.keys()].map((k) => k.split(' ').length))

// A German compound made of two listed words: "Mondherren" → "moon lord".
export function splitCompound(folded: string): string | undefined {
  for (let i = 3; i <= folded.length - 3; i++) {
    const head = index.get(folded.slice(0, i))
    const tail = index.get(folded.slice(i)) ?? index.get(folded.slice(i + 1))
    if (head && tail) return `${head} ${tail}`
  }
  return undefined
}
