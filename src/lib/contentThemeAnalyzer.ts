import { buildRecentActionSignals } from './localLearning.ts';
import {
  type DuckAssistantToneStyle,
  type DuckRecommendationData,
  type DuckWatchedContentInsight,
  type MediaStarRating,
  getStarRatingWeightMultiplier,
  normalizeDuckAssistantOpeningWord,
  normalizeDuckAssistantToneStyle,
} from '../types/marcente';

export interface NarrativeMotifCluster {
  id: string;
  label: string;
  shortLabel: string;
  patterns: RegExp[];
}

// Kuratierte Erzählmotive, Konflikte, Settings & Themen (DE + EN)
export const NARRATIVE_MOTIF_CLUSTERS: NarrativeMotifCluster[] = [
  {
    id: 'investigation_crime',
    label: 'Ermittlung & Kriminalfall',
    shortLabel: 'Ermittlung & Krimi',
    patterns: [
      /ermittl/i,
      /kommissar/i,
      /detektiv/i,
      /kriminal/i,
      /polizei|kripo|lka|bka|fbi|cia/i,
      /mordfall|mörder|serienmörder|tötung|leiche/i,
      /tatort|spurensuche|forensik|verhör|indiz/i,
      /entführ|vermisst|cold\s*case|verbrechen|raubmord/i,
      /(?:^|[^a-zäöüß])(murder|detective|investigat|forensic|homicide|killer|suspect)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'conspiracy_espionage',
    label: 'Verschwörung & verdeckte Intrigen',
    shortLabel: 'Verschwörung & Intrigen',
    patterns: [
      /verschwör|konspiration|vertusch/i,
      /geheimdienst|spion|agent(?:en|in)?|undercover|verdeckt/i,
      /korruption|erpressung|verrat|maulwurf|schattenmacht|intrige/i,
      /kartell|syndikat|mafia|drahtzieher/i,
      /(?:^|[^a-zäöüß])(conspiracy|espionage|spy|cover-up|betrayal|syndicate|cartel|intrigue)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'time_multiverse',
    label: 'Zeitreise & alternative Realitäten',
    shortLabel: 'Zeitreise & Realitäten',
    patterns: [
      /zeitreis|zeitschleife|zeitsprung|zeitportal|zeitparadox/i,
      /parallelwelt|multiversum|paralleldimension|alternative[rn]?\s+realität/i,
      /vergangenheit\s+veränder|zukunft\s+rett|zeitlinie/i,
      /(?:^|[^a-zäöüß])(time\s*travel|time\s*loop|multiverse|parallel\s*world|alternate\s+reality|timeline)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'ai_cyber_tech',
    label: 'Künstliche Intelligenz & digitale Zukunft',
    shortLabel: 'KI & Tech-Zukunft',
    patterns: [
      /künstliche\s+intelligenz|ki-system|ki-modell/i,
      /(?:^|[^a-zäöüß])ki(?:[^a-zäöüß]|$)/i,
      /algorithmus|roboter|androide|cyborg|humanoid/i,
      /virtual\s+reality|simulation|matrix|bewusstseinstransfer|cyberpunk|hackerangriff/i,
      /(?:^|[^a-zäöüß])(artificial\s+intelligence|cyberpunk|android|virtual\s+reality|robotics)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'space_cosmos',
    label: 'Weltraum, Kosmos & Expedition',
    shortLabel: 'Weltraum & Expedition',
    patterns: [
      /weltraum|raumschiff|raumstation|astronaut|kosmos|galaxie|orbit/i,
      /marsmission|mondbasis|marskolonie|exoplanet|sternensystem|fremde[rn]?\s+planet/i,
      /außerirdisch|alien|lichtjahr|wurmloch|interstellar/i,
      /(?:^|[^a-zäöüß])(spacecraft|galaxy|astronaut|interstellar|extraterrestrial|cosmos|spaceship)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'survival_crisis',
    label: 'Überleben & Ausnahmezustand',
    shortLabel: 'Überleben & Krise',
    patterns: [
      /überlebenskampf|ums\s+nackte\s+überleben/i,
      /katastrophe|apokalypse|endzeit|postapokalypt|zivilisationskollaps/i,
      /pandemie|seuche|quarantäne|virusausbruch/i,
      /gestrandet|bunker|notlage|eingeschlossen|evakuier/i,
      /(?:^|[^a-zäöüß])(survival|apocalypse|outbreak|stranded|disaster|quarantine)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'family_generations',
    label: 'Familiengeheimnisse & Generationenkonflikt',
    shortLabel: 'Familie & Generationen',
    patterns: [
      /familiengeheim|familiendrama|familiengeschichte|generationen/i,
      /abstammung|erbschaft|verstoß|entfremd|rückkehr\s+in\s+die\s+heimat/i,
      /(vater|mutter|tochter|sohn|geschwister|bruder|schwester).{0,32}(geheimnis|konflikt|vergangenheit|verlust|erbe)/i,
      /(?:^|[^a-zäöüß])(family\s+secret|generational|estranged|inheritance|patriarch|matriarch)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'psychology_trauma',
    label: 'Psychologische Abgründe & Trauma',
    shortLabel: 'Psyche & Abgründe',
    patterns: [
      /trauma|paranoia|wahnsinn|besessenheit|halluzination/i,
      /gedächtnisverlust|amnesie|verdräng|schuldgefühl|doppelleben|doppelgänger/i,
      /psycholog|abgründ|manipulation|misstrauen|identitätskrise/i,
      /(?:^|[^a-zäöüß])(psychological|trauma|amnesia|obsession|paranoia|hallucination|guilt)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'coastal_isolated_setting',
    label: 'Küste, Insel & abgelegene Orte',
    shortLabel: 'Insel & Abgeschiedenheit',
    patterns: [
      /insel|küste|nordsee|ostsee|leuchtturm|hafenstadt|fjord/i,
      /kleinstadt|bergdorf|provinz|einöde|abgelegen|abgeschieden|schneesturm|alpen/i,
      /(?:^|[^a-zäöüß])(island|coastal|remote\s+village|isolated\s+town|lighthouse|fjord)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'urban_underworld',
    label: 'Großstadt-Milieu & Unterwelt',
    shortLabel: 'Großstadt & Unterwelt',
    patterns: [
      /unterwelt|großstadt|metropole|schattenwelt|drogenring|schmuggel/i,
      /nachtleben|straßengang|kriminelle[ns]?\s+milieu|gangster/i,
      /(?:^|[^a-zäöüß])(underworld|metropolis|gangster|smuggl|drug\s+trade)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'power_politics_law',
    label: 'Machtkampf, Politik & Justiz',
    shortLabel: 'Macht, Politik & Justiz',
    patterns: [
      /machtkampf|politik|regierung|präsident|kanzler|senat|parlament|diplomat|minister/i,
      /gericht|anwalt|anwältin|prozess|urteil|geschworene|staatsanwalt|justiz/i,
      /skandal|dynastie|wahlkampf|konzernmacht|hofstaat|thronfolge/i,
      /(?:^|[^a-zäöüß])(courtroom|trial|politics|government|power\s+struggle|dynasty|prosecutor|diplomat)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'friendship_coming_of_age',
    label: 'Freundschaft, Zusammenhalt & Erwachsenwerden',
    shortLabel: 'Freundschaft & Jugend',
    patterns: [
      /freundschaft|clique|zusammenhalt|außenseiter|erwachsenwerden/i,
      /jugendliche|schüler|internat|college|universität|abschluss|erste\s+liebe/i,
      /(?:^|[^a-zäöüß])(coming\s+of\s+age|friendship|teenager|high\s+school|outsider|brotherhood)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'revenge_vigilante',
    label: 'Rache, Vergeltung & Selbstjustiz',
    shortLabel: 'Rache & Vergeltung',
    patterns: [
      /rache|vergeltung|rächen|selbstjustiz|sühne|kopfgeld/i,
      /auftragskiller|attentat|gnadenlos|jagd\s+auf/i,
      /(?:^|[^a-zäöüß])(revenge|vengeance|vigilante|assassin|payback)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'history_era',
    label: 'Historische Epochen & Zeitgeschichte',
    shortLabel: 'Geschichte & Epochen',
    patterns: [
      /jahrhundert|mittelalter|antike|viktorianisch|renaissance|barock|rokoko/i,
      /napoleon|französische\s+revolution|talleyrand|kaiserreich|preußen|tudor|hofstaat|aristokrat/i,
      /weltkrieg|weimarer|nachkriegszeit|kalte[rn]?\s+krieg|mauerfall|(?:^|[^a-zäöüß])ddr(?:[^a-zäöüß]|$)|stasi/i,
      /königreich|kaiser|monarchie|kronprinz|thronfolge|historisch|historiendrama|kostümdrama|ritter/i,
      /(?:^|[^a-zäöüß])(world\s+war|medieval|victorian|historical|cold\s+war|kingdom|period\s+drama|napoleon|18th\s+century|19th\s+century)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'culinary_craft_ambition',
    label: 'Kulinarik, Handwerk & Ehrgeiz',
    shortLabel: 'Kulinarik & Handwerk',
    patterns: [
      /koch|köchin|chefkoch|küche|restaurant|gastronomie|kulinar|patissier|bäckerei|tafel|bankett/i,
      /handwerkskunst|meisterwerk|perfektionismus|atelier|manufaktur/i,
      /(?:^|[^a-zäöüß])(chef|culinary|kitchen|gastronomy|pastry|artisan|restaurant)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'supernatural_mystery',
    label: 'Übernatürliche Phänomene & Rätsel',
    shortLabel: 'Mysterium & Übernatürliches',
    patterns: [
      /übernatürlich|spuk|fluch|dämon|okkult|ritual|mythos|legende/i,
      /phänomen|prophezeiung|unheimlich|schattenwesen|magisch/i,
      /(?:^|[^a-zäöüß])(supernatural|curse|occult|haunting|myth|prophecy|paranormal)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'horror_terror_survival',
    label: 'Horror, Grauen & dunkler Schrecken',
    shortLabel: 'Horror & Grauen',
    patterns: [
      /horror|slasher|splatter|blutrünstig|blutbad|verstümmel|grauenhaft/i,
      /exorzismus|exorzist|besessenheit|spukhaus|geisterhaus|poltergeist|zombie|untote|vampir|werwolf/i,
      /albtraumhaft|serienkiller\s+jagt|schrecken\s+aus/i,
      /(?:^|[^a-zäöüß])(horror|slasher|gore|exorcism|haunted\s+house|nightmare|zombie|macabre)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'nature_wildlife_discovery',
    label: 'Natur, Tierwelt & Entdeckung',
    shortLabel: 'Natur & Entdeckung',
    patterns: [
      /tierwelt|wildtiere|regenwald|gletscher|tiefsee|ozean|ökosystem/i,
      /naturschutz|arktis|antarktis|wüste|gebirge|naturdokumentation/i,
      /(?:^|[^a-zäöüß])(wildlife|ocean|glacier|rainforest|ecosystem|wilderness)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'arts_music_passion',
    label: 'Kunst, Musik & kreative Leidenschaft',
    shortLabel: 'Kunst & Musik',
    patterns: [
      /musiker|komponist|sänger|orchester|konzert|theater|bühne|oper/i,
      /schriftsteller|autorin|maler|gemälde|filmemacher|künstlerin/i,
      /(?:^|[^a-zäöüß])(musician|composer|orchestra|painter|novelist|theater|backstage)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'sports_ambition',
    label: 'Sport, Wettkampf & Ehrgeiz',
    shortLabel: 'Sport & Wettkampf',
    patterns: [
      /meisterschaft|turnier|rennen|boxer|fußball|mannschaft|trainer|olympia/i,
      /wettkampf|comeback|rekord|stadion|formel|athlet/i,
      /(?:^|[^a-zäöüß])(championship|tournament|racing|athlete|coach|underdog|boxing)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'satire_everyday_comedy',
    label: 'Alltagskomik, Satire & schräge Figuren',
    shortLabel: 'Satire & Alltagskomik',
    patterns: [
      /komödie|comedy|sitcom|satire|parodie|persiflage|slapstick/i,
      /humorvoll|witzig|skurril|schräg|büroalltag|schwarzer\s+humor|schwarze\s+komödie/i,
      /verwechslungskomödie|liebeskomödie|romcom|chaotische[rn]?\s+(familie|alltag|wg|hochzeit|urlaub)/i,
      /(?:^|[^a-zäöüß])(satire|quirky|sitcom|workplace\s+comedy|dark\s+comedy|slapstick|romcom|hilarious)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'heist_con',
    label: 'Raubzug, Betrug & geniale Pläne',
    shortLabel: 'Heist & Täuschung',
    patterns: [
      /banküberfall|raubzug|tresor|beute|meisterdieb|kunstraub|einbruch/i,
      /hochstapler|trickbetrüg|täuschung|schwindel|falschgeld/i,
      /(?:^|[^a-zäöüß])(heist|robbery|vault|con\s+artist|scam|mastermind|burglary)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'medical_rescue',
    label: 'Medizin, Rettung & Klinikalltag',
    shortLabel: 'Medizin & Rettung',
    patterns: [
      /krankenhaus|klinik|notaufnahme|chirurg|ärztin|arzt|patient|rettungsdienst/i,
      /feuerwehr|notarzt|diagnose|intensivstation|organspende/i,
      /(?:^|[^a-zäöüß])(hospital|emergency\s+room|surgeon|paramedic|medical|rescue)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'war_military_mission',
    label: 'Krieg, Militär & Kriseneinsatz',
    shortLabel: 'Militär & Kriseneinsatz',
    patterns: [
      /militär|soldat|spezialeinheit|geheimoperation|einsatzkommando|u-boot/i,
      /frontlinie|gefecht|schlachtfeld|krisengebiet|geiselbefreiung|veteran/i,
      /(?:^|[^a-zäöüß])(military|soldier|special\s+forces|submarine|combat|hostage\s+rescue|veteran)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'journalism_truth_scandal',
    label: 'Journalismus, Enthüllung & Skandale',
    shortLabel: 'Journalismus & Enthüllung',
    patterns: [
      /journalist|reporter|redaktion|enthüllung|whistleblower|investigativ|pressefreiheit/i,
      /(?:^|[^a-zäöüß])(journalist|newsroom|whistleblower|investigative|expose)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'identity_new_start',
    label: 'Identität, Neuanfang & Selbstfindung',
    shortLabel: 'Identität & Neuanfang',
    patterns: [
      /neuanfang|selbstfindung|auswander|zweite\s+chance|lebenskrise/i,
      /fremde\s+stadt|umzug|aussteiger|vergangenheit\s+hinter\s+sich/i,
      /(?:^|[^a-zäöüß])(fresh\s+start|self-discovery|second\s+chance|reinvent)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'romance_relationships',
    label: 'Liebe, Beziehung & emotionale Konflikte',
    shortLabel: 'Liebe & Beziehungen',
    patterns: [
      /liebesgeschichte|romanze|affäre|herzschmerz|sehnsucht|dreiecksbeziehung/i,
      /beziehungskrise|trennung|verliebt|große\s+liebe|ehekrise/i,
      /(?:^|[^a-zäöüß])(romance|affair|heartbreak|longing|love\s+triangle)(?:[^a-zäöüß]|$)/i,
    ],
  },
];

// Epochen/Welten und Erzählton-Domänen für strikte Widerspruchsprüfung
export type WorldDomainId =
  | 'history_period'
  | 'sci_fi_futuristic'
  | 'fantasy_mythic'
  | 'contemporary_realworld'
  | 'documentary_factual'
  | 'animation_family';

export type ToneDomainId =
  | 'comedy_light'
  | 'horror_gruesome'
  | 'dark_thriller_crime'
  | 'serious_drama'
  | 'adventure_action'
  | 'warm_romance';

export interface ContentDomainToneProfile {
  worlds: WorldDomainId[];
  tones: ToneDomainId[];
  worldScores: Record<WorldDomainId, number>;
  toneScores: Record<ToneDomainId, number>;
  primaryWorld: WorldDomainId | null;
  primaryTone: ToneDomainId | null;
  worldLabel: string;
  toneLabel: string;
}

const WORLD_LABELS: Record<WorldDomainId, string> = {
  history_period: 'Historie & Epoche',
  sci_fi_futuristic: 'Science-Fiction & Zukunft',
  fantasy_mythic: 'Fantasy & Magie',
  contemporary_realworld: 'Gegenwart & Realwelt',
  documentary_factual: 'Dokumentation & Fakten',
  animation_family: 'Animation & Familie',
};

const TONE_LABELS: Record<ToneDomainId, string> = {
  comedy_light: 'Komödie & Humor',
  horror_gruesome: 'Horror & Grauen',
  dark_thriller_crime: 'Krimi & Thriller',
  serious_drama: 'Drama & Anspruch',
  adventure_action: 'Action & Abenteuer',
  warm_romance: 'Romantik & Gefühl',
};

function createEmptyWorldScores(): Record<WorldDomainId, number> {
  return {
    history_period: 0,
    sci_fi_futuristic: 0,
    fantasy_mythic: 0,
    contemporary_realworld: 0,
    documentary_factual: 0,
    animation_family: 0,
  };
}

function createEmptyToneScores(): Record<ToneDomainId, number> {
  return {
    comedy_light: 0,
    horror_gruesome: 0,
    dark_thriller_crime: 0,
    serious_drama: 0,
    adventure_action: 0,
    warm_romance: 0,
  };
}

function countPatternMatches(text: string, patterns: RegExp[]): number {
  let count = 0;
  for (const pat of patterns) {
    if (pat.test(text)) count += 1;
  }
  return count;
}

export function extractDomainToneProfile(input: {
  title?: string;
  genre?: string;
  moodTags?: string[];
  synopsis?: string;
  episodeTexts?: string[];
}): ContentDomainToneProfile {
  const genreMoodText = [input.genre ?? '', ...(input.moodTags ?? [])].join(' ').trim();
  const narrativeText = [
    input.title ?? '',
    input.synopsis ?? '',
    ...(input.episodeTexts ?? []),
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  const worldScores = createEmptyWorldScores();
  const toneScores = createEmptyToneScores();

  // 1) Welt / Epoche aus Genre & Moods (hohe Sicherheit) + Handlungstext
  const historyGenreHits = countPatternMatches(genreMoodText, [
    /\b(historie|historisch|historiendrama|historienfilm|historienserie|kostümdrama|period\s*drama|historical|western|kriegsdrama|antikfilm|epoche)\b/i,
    /\b(mittelalter|viktorianisch|kalter\s+krieg|weltkrieg|renaissance)\b/i,
  ]);
  const historyStoryHits = countPatternMatches(narrativeText, [
    /(?:\b1[0-9]\.\s*jahrhundert|\b20\.\s*jahrhundert|mittelalter|antike|viktorianisch|renaissance|barock|rokoko|napoleon|talleyrand|französische\s+revolution|kaiserreich|preußen|tudor|römer|römische[ns]?|wikinger|samurai)/i,
    /(?:erster\s+weltkrieg|zweiter\s+weltkrieg|ns-zeit|weimarer\s+republik|kalte[rn]?\s+krieg|mauerfall|(?:^|[^a-zäöüß])ddr(?:[^a-zäöüß]|$)|stasi|besatzungszeit|nachkriegszeit|kolonialzeit|wilder\s+westen|goldrausch|pionierzeit)/i,
    /(?:kostümdrama|historiendrama|hofstaat|kronprinz|thronfolge|monarchie|aristokrat|königshaus|kaiserin|anno\s+\d{3,4}|\b1[4-8]\d{2}\b|\b19[0-7]\d\b)/i,
    /(?:period\s+drama|victorian|medieval|ancient\s+rome|world\s+war|cold\s+war|18th\s+century|19th\s+century|napoleonic)/i,
  ]);
  worldScores.history_period += historyGenreHits * 5 + historyStoryHits * 2.5;

  const sciFiGenreHits = countPatternMatches(genreMoodText, [
    /\b(science[\s-]*fiction|sci[\s-]*fi|scifi|space\s*opera|cyberpunk|dystopie|dystopian|zeitreise|time\s*travel|multiversum|weltraum)\b/i,
  ]);
  const sciFiStoryHits = countPatternMatches(narrativeText, [
    /(?:weltraum|raumschiff|raumstation|astronaut|kosmos|galaxie|sternensystem|lichtjahr|wurmloch|marsmission|mondbasis|marskolonie|exoplanet|fremde[rn]?\s+planet|außerirdisch|alien)/i,
    /(?:zeitreise|zeitschleife|zeitsprung|zeitportal|zeitlinie|parallelwelt|multiversum|paralleldimension|alternative[rn]?\s+realität)/i,
    /(?:künstliche\s+intelligenz|ki-system|roboter|androide|cyborg|humanoid|cyberpunk|hologramm|teleport|klonen|genmanipul|virtual\s+reality|zukunftsstadt|jahr\s+2[1-9]\d{2})/i,
    /(?:spacecraft|interstellar|extraterrestrial|time\s*loop|time\s*travel|parallel\s*world|alternate\s+reality|artificial\s+intelligence|android|post[\s-]*apocalyptic)/i,
  ]);
  worldScores.sci_fi_futuristic += sciFiGenreHits * 5.5 + sciFiStoryHits * 2.5;

  const fantasyGenreHits = countPatternMatches(genreMoodText, [
    /\b(fantasy|high\s*fantasy|dark\s*fantasy|urban\s*fantasy|märchen|mythologie)\b/i,
  ]);
  const fantasyStoryHits = countPatternMatches(narrativeText, [
    /(?:zauberer|zauberin|hexe|hexer|drache|drachen|elfen|zwerge|ork|fabelwesen|zauberstab|zauberspruch|magische[rn]?\s+(?:kräfte|welt|schwert|portal|fluch|reich)|götterwelt|schwert\s+und\s+magie)/i,
    /(?:wizard|sorcerer|dragon|elves|dwarves|magic\s+realm|enchanted|dark\s+fantasy|high\s+fantasy)/i,
  ]);
  worldScores.fantasy_mythic += fantasyGenreHits * 5 + fantasyStoryHits * 2.5;

  const docGenreHits = countPatternMatches(genreMoodText, [
    /\b(dokumentation|doku|dokureihe|dokuserie|reportage|naturdoku|tierdoku|documentary|docuseries)\b/i,
  ]);
  const docStoryHits = countPatternMatches(narrativeText, [
    /(?:dokumentarfilm|dokumentation|dokureihe|dokumentiert|begleitet\s+echte|archivaufnahmen|zeitzeugen|reale\s+aufnahmen|documentary|archive\s+footage)/i,
  ]);
  worldScores.documentary_factual += docGenreHits * 5.5 + docStoryHits * 3;

  const animGenreHits = countPatternMatches(genreMoodText, [
    /\b(animation|trickfilm|zeichentrick|kinderfilm|kinder|familienfilm|familienfreundlich)\b/i,
  ]);
  worldScores.animation_family += animGenreHits * 4.5;

  // Gegenwarts-/Realwelt-Erkennung (wenn reale Institutionen/Städte/Alltag vorliegen und keine reine Fantastik dominiert)
  const contemporaryGenreHits = countPatternMatches(genreMoodText, [
    /\b(krimi|polizei|justiz|medizin|krankenhaus|wirtschaftsthriller|politik|sport|komödie|comedy|sitcom|liebesfilm|romantik|alltag|sozialdrama|realistisch|gegenwart)\b/i,
  ]);
  const contemporaryStoryHits = countPatternMatches(narrativeText, [
    /(?:polizei|kommissar|staatsanwalt|gerichtssaal|krankenhaus|notaufnahme|chirurg|büro|startup|smartphone|internet|social\s+media|wahlkampf|bundeskanzler|finanzwelt|aktien|flughafen|autobahn)/i,
  ]);
  if (
    worldScores.sci_fi_futuristic < 4 &&
    worldScores.fantasy_mythic < 4 &&
    worldScores.history_period < 4 &&
    worldScores.documentary_factual < 4
  ) {
    worldScores.contemporary_realworld += Math.max(2, contemporaryGenreHits * 3 + contemporaryStoryHits * 2);
  } else if (contemporaryGenreHits > 0 && worldScores.history_period === 0 && worldScores.sci_fi_futuristic === 0) {
    worldScores.contemporary_realworld += contemporaryGenreHits * 2.5 + contemporaryStoryHits * 1.5;
  }

  // 2) Ton / Emotionales Register
  const comedyGenreHits = countPatternMatches(genreMoodText, [
    /\b(komödie|comedy|sitcom|romcom|liebeskomödie|tragikomödie|slapstick|parodie|satire|humor|humorvoll|lustig|komisch|heiter|schmunzeln|leicht)\b/i,
  ]);
  const comedyStoryHits = countPatternMatches(narrativeText, [
    /(?:komödie|komisch|humorvoll|witzig|skurril|schräg|tolpatsch|chaoskomik|verwechslung|sitcom|parodie|persiflage|satirisch|schwarzer\s+humor|schwarze\s+komödie|liebeskomödie|romcom|büroalltag|chaotische[rn]?\s+(?:familie|hochzeit|urlaub|wg))/i,
    /(?:hilarious|slapstick|quirky\s+comedy|workplace\s+comedy|dark\s+comedy|sitcom|romantic\s+comedy)/i,
  ]);
  toneScores.comedy_light += comedyGenreHits * 5 + comedyStoryHits * 2.5;

  const horrorGenreHits = countPatternMatches(genreMoodText, [
    /\b(horror|slasher|splatter|grusel|okkulthorror|body\s*horror|zombie|vampir|found\s*footage|psychological\s*horror|folk\s*horror)\b/i,
  ]);
  const horrorStoryHits = countPatternMatches(narrativeText, [
    /(?:horror|slasher|splatter|blutrünstig|blutbad|verstümmel|grauenhaft|dämon|dämonen|exorzismus|exorzist|besessenheit|teufel|satanisch|spukhaus|geisterhaus|poltergeist|zombie|untote|kannibale|alptraumhaft|fluch\s+auf\s+dem\s+haus|übernatürliches\s+grauen|serienkiller\s+jagt)/i,
    /(?:haunted\s+house|possession|exorcism|bloodbath|gore|nightmare|slaughter|terrifying\s+creature)/i,
  ]);
  toneScores.horror_gruesome += horrorGenreHits * 5.5 + horrorStoryHits * 2.5;

  const crimeThrillerGenreHits = countPatternMatches(genreMoodText, [
    /\b(krimi|thriller|mystery|neo[\s-]*noir|nordic\s*noir|psychothriller|politthriller|spionage|wirtschaftsthriller|crime|detective|noir|ermittlung)\b/i,
  ]);
  const crimeThrillerStoryHits = countPatternMatches(narrativeText, [
    /(?:ermittl|kommissar|detektiv|kriminal|polizei|mordfall|tatort|spurensuche|forensik|verschwör|geheimdienst|spion|agent|kartell|mafia|geisel|erpressung|intrige|verhör|undercover|mörder)/i,
  ]);
  toneScores.dark_thriller_crime += crimeThrillerGenreHits * 4 + crimeThrillerStoryHits * 2;

  const dramaGenreHits = countPatternMatches(genreMoodText, [
    /\b(drama|melodram|historiendrama|familiendrama|justizdrama|gesellschaftsdrama|kriegsdrama|tragödie|nachdenklich|bewegend|emotional)\b/i,
  ]);
  const dramaStoryHits = countPatternMatches(narrativeText, [
    /(?:schicksal|familiendrama|verlust|trauer|ehre|verrat|gewissen|moral|justiz|prozess|lebenskrise|aufstieg\s+und\s+fall|hofstaat|schuld|generationen)/i,
  ]);
  toneScores.serious_drama += dramaGenreHits * 4 + dramaStoryHits * 1.5;

  const actionGenreHits = countPatternMatches(genreMoodText, [
    /\b(action|abenteuer|adventure|heist|martial\s*arts|katastrophenfilm)\b/i,
  ]);
  const actionStoryHits = countPatternMatches(narrativeText, [
    /(?:verfolgungsjagd|schießerei|explosion|kampfkunst|spezialeinheit|überfall|raubzug|mission|rettungsaktion|schatzsuche)/i,
  ]);
  toneScores.adventure_action += actionGenreHits * 4 + actionStoryHits * 1.8;

  const romanceGenreHits = countPatternMatches(genreMoodText, [
    /\b(romantik|liebesfilm|romance|gefühlvoll|herzerwärmend|wohlfühl)\b/i,
  ]);
  const romanceStoryHits = countPatternMatches(narrativeText, [
    /(?:liebesgeschichte|große\s+liebe|romanze|herzschmerz|dreiecksbeziehung|verliebt)/i,
  ]);
  toneScores.warm_romance += romanceGenreHits * 4 + romanceStoryHits * 2;

  const worlds = (Object.entries(worldScores) as Array<[WorldDomainId, number]>)
    .filter(([, score]) => score >= 2.5)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  // Wenn z. B. "Drama" ohne explizite Epochen-/SciFi-Marker vorliegt, Standard Realwelt-Fallback
  if (worlds.length === 0) {
    worldScores.contemporary_realworld = 1;
    worlds.push('contemporary_realworld');
  }

  const tones = (Object.entries(toneScores) as Array<[ToneDomainId, number]>)
    .filter(([, score]) => score >= 2.5)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);

  if (tones.length === 0) {
    toneScores.serious_drama = 1;
    tones.push('serious_drama');
  }

  const primaryWorld = worlds[0] ?? null;
  const primaryTone = tones[0] ?? null;

  return {
    worlds,
    tones,
    worldScores,
    toneScores,
    primaryWorld,
    primaryTone,
    worldLabel: primaryWorld ? WORLD_LABELS[primaryWorld] : 'Realwelt',
    toneLabel: primaryTone ? TONE_LABELS[primaryTone] : 'Drama',
  };
}

export interface PairCompatibilityResult {
  compatible: boolean;
  weightMultiplier: number;
  contradictionReason?: string;
}

export function evaluatePairCompatibility(
  watchedProfile: ContentDomainToneProfile,
  candidateProfile: ContentDomainToneProfile
): PairCompatibilityResult {
  const wWorlds = new Set(watchedProfile.worlds);
  const cWorlds = new Set(candidateProfile.worlds);
  const wTones = new Set(watchedProfile.tones);
  const cTones = new Set(candidateProfile.tones);

  const wIsHistory = wWorlds.has('history_period');
  const wIsSciFi = wWorlds.has('sci_fi_futuristic');
  const wIsFantasy = wWorlds.has('fantasy_mythic');
  const wIsDoc = wWorlds.has('documentary_factual');
  const wIsFamilyAnim = wWorlds.has('animation_family');

  const cIsHistory = cWorlds.has('history_period');
  const cIsSciFi = cWorlds.has('sci_fi_futuristic');
  const cIsFantasy = cWorlds.has('fantasy_mythic');
  const cIsDoc = cWorlds.has('documentary_factual');
  const cIsFamilyAnim = cWorlds.has('animation_family');

  const wIsComedy = wTones.has('comedy_light');
  const wIsHorror = wTones.has('horror_gruesome');
  const wIsDarkCrime = wTones.has('dark_thriller_crime');
  const wIsSeriousDrama = wTones.has('serious_drama');

  const cIsComedy = cTones.has('comedy_light');
  const cIsHorror = cTones.has('horror_gruesome');
  const cIsDarkCrime = cTones.has('dark_thriller_crime');
  const cIsSeriousDrama = cTones.has('serious_drama');

  // 1. Strenger Epochen-/Welt-Widerspruch: Historie <-> Science-Fiction (sofern kein expliziter Hybrid auf beiden Seiten)
  if ((wIsHistory && !wIsSciFi && cIsSciFi && !cIsHistory) || (wIsSciFi && !wIsHistory && cIsHistory && !cIsSciFi)) {
    return {
      compatible: false,
      weightMultiplier: 0,
      contradictionReason: 'Epochen-Widerspruch (Historie vs. Science-Fiction)',
    };
  }

  // 2. Strenger Tonalitäts-Widerspruch: Komödie <-> Horror (sofern keine Horrorkomödie)
  if ((wIsComedy && !wIsHorror && cIsHorror && !cIsComedy) || (wIsHorror && !wIsComedy && cIsComedy && !cIsHorror)) {
    return {
      compatible: false,
      weightMultiplier: 0,
      contradictionReason: 'Tonalitäts-Widerspruch (Komödie vs. Horror)',
    };
  }

  // 3. Dokumentation <-> Fiktion-SciFi / Fantasy / Horror (außer echte Doku auf beiden Seiten)
  if (
    (wIsDoc && !wIsSciFi && !wIsFantasy && !wIsHorror && (cIsSciFi || cIsFantasy || cIsHorror) && !cIsDoc) ||
    (cIsDoc && !cIsSciFi && !cIsFantasy && !cIsHorror && (wIsSciFi || wIsFantasy || wIsHorror) && !wIsDoc)
  ) {
    return {
      compatible: false,
      weightMultiplier: 0,
      contradictionReason: 'Format-Widerspruch (Dokumentation vs. fiktionale Fantastik/Horror)',
    };
  }

  // 4. Reine Historie vs. reine High-Fantasy (Magie/Drachen)
  if ((wIsHistory && !wIsFantasy && cIsFantasy && !cIsHistory) || (wIsFantasy && !wIsHistory && cIsHistory && !cIsFantasy)) {
    return {
      compatible: false,
      weightMultiplier: 0,
      contradictionReason: 'Welt-Widerspruch (Historie vs. Fantasy)',
    };
  }

  // 5. Familien-/Kinder-Animation <-> Horror oder harter Krimi/Thriller
  if (
    (wIsFamilyAnim && !wIsHorror && !wIsDarkCrime && (cIsHorror || (cIsDarkCrime && !cIsFamilyAnim))) ||
    (cIsFamilyAnim && !cIsHorror && !cIsDarkCrime && (wIsHorror || (wIsDarkCrime && !wIsFamilyAnim)))
  ) {
    return {
      compatible: false,
      weightMultiplier: 0,
      contradictionReason: 'Alters-/Ton-Widerspruch (Familienprogramm vs. Horror/Krimi)',
    };
  }

  // 6. Reine leichte Komödie (ohne Krimi/Thriller/Drama) <-> harter düsterer Krimi/Thriller (ohne Komödie)
  const wPureLightComedy = wIsComedy && !wIsDarkCrime && !wIsSeriousDrama;
  const cPureLightComedy = cIsComedy && !cIsDarkCrime && !cIsSeriousDrama;
  const wPureDarkThriller = wIsDarkCrime && !wIsComedy;
  const cPureDarkThriller = cIsDarkCrime && !cIsComedy;
  if ((wPureLightComedy && cPureDarkThriller) || (cPureLightComedy && wPureDarkThriller)) {
    return {
      compatible: false,
      weightMultiplier: 0,
      contradictionReason: 'Tonalitäts-Widerspruch (leichte Komödie vs. düsterer Thriller)',
    };
  }

  // 7. Ernstes Historien-Drama oder ernste Science-Fiction vs. moderne Action-Komödie
  const wPeriodSerious = wIsHistory && !wIsComedy;
  const cPeriodSerious = cIsHistory && !cIsComedy;
  const wSciFiSerious = wIsSciFi && !wIsComedy;
  const cSciFiSerious = cIsSciFi && !cIsComedy;
  const wModernComedyAction = !wIsHistory && !wIsSciFi && wIsComedy && (wWorlds.has('contemporary_realworld') || wTones.has('adventure_action'));
  const cModernComedyAction = !cIsHistory && !cIsSciFi && cIsComedy && (cWorlds.has('contemporary_realworld') || cTones.has('adventure_action'));
  if (
    (wPeriodSerious && cModernComedyAction) ||
    (cPeriodSerious && wModernComedyAction) ||
    (wSciFiSerious && cModernComedyAction) ||
    (cSciFiSerious && wModernComedyAction)
  ) {
    return {
      compatible: false,
      weightMultiplier: 0,
      contradictionReason: 'Epochen-/Welt- und Ton-Widerspruch (ernstes Genre vs. moderne Action-Komödie)',
    };
  }

  // Kompatibel — jetzt Synergie berechnen
  let weightMultiplier = 1.0;

  if (wIsHistory && cIsHistory) weightMultiplier *= 1.38;
  else if (wIsSciFi && cIsSciFi) weightMultiplier *= 1.38;
  else if (wIsFantasy && cIsFantasy) weightMultiplier *= 1.32;
  else if (wIsDoc && cIsDoc) weightMultiplier *= 1.35;
  else if (wIsHistory !== cIsHistory || wIsSciFi !== cIsSciFi) {
    // Unterschiedliche Grundwelten (z. B. Realwelt vs. Historie/Sci-Fi) stark dämpfen
    weightMultiplier *= 0.4;
  } else if (watchedProfile.primaryWorld && watchedProfile.primaryWorld === candidateProfile.primaryWorld) {
    weightMultiplier *= 1.18;
  }

  if (wIsHorror && cIsHorror) weightMultiplier *= 1.32;
  else if (wIsComedy && cIsComedy) weightMultiplier *= 1.28;
  else if (watchedProfile.primaryTone && watchedProfile.primaryTone === candidateProfile.primaryTone) {
    weightMultiplier *= 1.15;
  }

  return {
    compatible: true,
    weightMultiplier,
  };
}

// Umfangreiche Stopword-Liste für deutsche & englische Inhaltsangaben (keine generischen Füllwörter als Themen)
const CONTENT_STOPWORDS = new Set([
  'aber', 'alle', 'allem', 'allen', 'aller', 'alles', 'allerdings', 'also', 'alten', 'alter',
  'altes', 'andere', 'anderen', 'anderer', 'anderes', 'anfang', 'anfänglich', 'anschließend',
  'auch', 'aufgrund', 'außerdem', 'aus', 'bald', 'basiert', 'beginnt', 'beginnen', 'beide',
  'beiden', 'beim', 'bekommt', 'bekommen', 'bereits', 'besonders', 'besteht', 'bevor',
  'bisher', 'bleibt', 'bleiben', 'blick', 'bringt', 'bringen', 'dabei', 'dadurch', 'dafür',
  'dagegen', 'daher', 'damals', 'damit', 'danach', 'dann', 'daran', 'darauf', 'daraufhin',
  'daraus', 'darin', 'darüber', 'darum', 'dass', 'davor', 'dazu', 'dein', 'deine', 'deinen',
  'dem', 'denen', 'denn', 'deren', 'derzeit', 'deshalb', 'dessen', 'dich', 'dies', 'diese',
  'diesem', 'diesen', 'dieser', 'dieses', 'doch', 'dort', 'droht', 'drohen', 'durch', 'eben',
  'ebenfalls', 'eigentlich', 'eine', 'einem', 'einen', 'einer', 'eines', 'einige', 'einigen',
  'einmal', 'einzelne', 'endlich', 'entdeckt', 'entdecken', 'entscheidet', 'entschließt',
  'entscheidung', 'erfahren', 'erfährt', 'erhält', 'erleben', 'erlebt', 'erreicht', 'erste',
  'ersten', 'erstes', 'erzählt', 'etwas', 'euch', 'euer', 'fast', 'film', 'filme', 'findet',
  'finden', 'folge', 'folgen', 'führt', 'führen', 'für', 'ganz', 'ganze', 'ganzen', 'geben',
  'gegen', 'gefahr', 'gefährlich', 'gefährliche', 'gefährlichen', 'geht', 'gehen', 'gelingt',
  'gemeinsam', 'genau', 'gerät', 'geraten', 'geschichte', 'geschichten', 'gibt', 'glaubt',
  'gleichzeitig', 'groß', 'große', 'großen', 'großer', 'großes', 'habe', 'haben', 'hält',
  'halten', 'handelt', 'hatte', 'hatten', 'heute', 'hier', 'hilft', 'helfen', 'hinter',
  'hinweg', 'hoch', 'ihm', 'ihn', 'ihnen', 'ihr', 'ihre', 'ihrem', 'ihren', 'ihrer', 'ihres',
  'immer', 'indem', 'innerhalb', 'inzwischen', 'irgendwann', 'jahre', 'jahren', 'jahr',
  'jeder', 'jedes', 'jedoch', 'jemand', 'jenseits', 'jetzt', 'junge', 'jungen', 'junger',
  'junges', 'kämpft', 'kämpfen', 'kampf', 'kann', 'kaum', 'kein', 'keine', 'keinen', 'keiner',
  'kleine', 'kleinen', 'kleiner', 'kommt', 'kommen', 'können', 'konnte', 'konnten', 'kurz',
  'kurze', 'land', 'lang', 'lange', 'langen', 'längst', 'lässt', 'lassen', 'leben', 'lebt',
  'lebte', 'letzte', 'letzten', 'letzter', 'leute', 'liegt', 'machen', 'macht', 'machte',
  'mann', 'männer', 'frau', 'frauen', 'mehr', 'mehrere', 'mein', 'meine', 'meisten', 'mensch',
  'menschen', 'mitten', 'möglich', 'moment', 'muss', 'müssen', 'musste', 'nach', 'nachdem',
  'nächste', 'nächsten', 'nacht', 'nämlich', 'natürlich', 'nehmen', 'nimmt', 'neue', 'neuen',
  'neuer', 'neues', 'nicht', 'nichts', 'nie', 'niemals', 'niemand', 'noch', 'nun', 'nur',
  'obwohl', 'oder', 'ohne', 'personen', 'plötzlich', 'punkt', 'recht', 'richtig', 'rolle',
  'rund', 'sagen', 'sagt', 'schafft', 'schaffen', 'scheint', 'scheinen', 'schicksal',
  'schließlich', 'schnell', 'schon', 'sehr', 'sein', 'seine', 'seinem', 'seinen', 'seiner',
  'seines', 'seit', 'seite', 'selbst', 'serie', 'serien', 'sich', 'sicher', 'sicherheit',
  'sieht', 'sehen', 'sind', 'sobald', 'sodass', 'sofort', 'sogar', 'soll', 'sollen', 'sollte',
  'sollten', 'somit', 'sondern', 'sonst', 'sowie', 'spannend', 'spannende', 'später',
  'spielt', 'spielen', 'spur', 'spuren', 'stadt', 'staffel', 'staffeln', 'stark', 'starke',
  'stehen', 'steht', 'stellt', 'stellen', 'stößt', 'stoßen', 'sucht', 'suchen', 'tage',
  'tagen', 'tatsächlich', 'teil', 'tief', 'tiefe', 'trifft', 'treffen', 'trotz', 'trotzdem',
  'über', 'überall', 'überraschend', 'umso', 'unbekannt', 'unbekannte', 'unter', 'unterwegs',
  'verändert', 'verändern', 'verbindet', 'verfolgt', 'verfolgen', 'vergangen', 'vergangenheit',
  'verliert', 'verlieren', 'versucht', 'versuchen', 'viele', 'vielen', 'vieles', 'völlig',
  'vom', 'von', 'vor', 'vorbei', 'während', 'wahrheit', 'wann', 'waren', 'warum', 'weder',
  'wege', 'wegen', 'weil', 'weise', 'weit', 'weiter', 'weitere', 'weiteren', 'weiterhin',
  'welche', 'welcher', 'welches', 'welt', 'welten', 'wenig', 'wenige', 'weniger', 'wenn',
  'werden', 'wichtig', 'wichtige', 'wieder', 'will', 'wird', 'wirklich', 'wissen', 'wobei',
  'wohl', 'wollen', 'wollte', 'wollten', 'wurde', 'wurden', 'zahlreiche', 'zeigt', 'zeigen',
  'zeit', 'ziehen', 'zieht', 'ziel', 'ziemlich', 'zuerst', 'zugleich', 'zukunft', 'zunächst',
  'zurück', 'zusammen', 'zwar', 'zwei', 'zwischen', 'geheimnis', 'geheimnisse', 'dunkel',
  'dunkle', 'dunklen', 'dunkler', 'dramatisch', 'dramatische', 'mysteriös', 'mysteriöse',
  'rätselhaft', 'rätselhafte', 'abenteuer', 'mission', 'herausforderung', 'feind', 'feinde',
  'freund', 'freunde', 'haus', 'kind', 'kinder', 'mutter', 'vater',
  // English stopwords
  'that', 'with', 'this', 'from', 'into', 'when', 'where', 'their', 'about', 'after',
  'before', 'series', 'story', 'movie', 'season', 'episode', 'while', 'which', 'would',
  'could', 'should', 'there', 'these', 'those', 'through', 'between', 'under', 'over',
  'being', 'other', 'every', 'must', 'finds', 'discover', 'discovers', 'forced', 'begins',
  'becomes', 'tries', 'young', 'world', 'life', 'lives', 'back', 'only', 'also',
  'more', 'most', 'some', 'such', 'than', 'them', 'then', 'they', 'very', 'what', 'will',
  'your', 'have', 'been', 'were', 'secret', 'secrets', 'dark', 'dangerous', 'mission',
]);

// Einfache Wortstamm-Normalisierung für deutsche/englische Inhaltsbegriffe
export function normalizeContentStem(rawToken: string): string {
  const clean = rawToken.toLowerCase().trim();
  if (clean.length <= 5) return clean;
  const suffixes = ['ungen', 'heiten', 'keiten', 'ischen', 'ischer', 'isches', 'enden', 'ender', 'endes', 'ung', 'heit', 'keit', 'ern', 'erm', 'ers', 'ing', 'ers', 'ies', 'es', 'en', 'er', 'em', 'e', 's'];
  for (const suffix of suffixes) {
    if (clean.endsWith(suffix) && clean.length - suffix.length >= 5) {
      return clean.slice(0, clean.length - suffix.length);
    }
  }
  return clean;
}

export function extractNarrativeClusters(text: string | undefined): Array<{
  id: string;
  label: string;
  shortLabel: string;
  hits: number;
}> {
  if (!text) return [];
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const results: Array<{ id: string; label: string; shortLabel: string; hits: number }> = [];
  for (const cluster of NARRATIVE_MOTIF_CLUSTERS) {
    let hits = 0;
    for (const pat of cluster.patterns) {
      if (pat.test(normalized)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      results.push({
        id: cluster.id,
        label: cluster.label,
        shortLabel: cluster.shortLabel,
        hits,
      });
    }
  }
  return results.sort((a, b) => b.hits - a.hits);
}

export function extractContentTokensWithLabels(text: string | undefined): Array<{
  stem: string;
  displayLabel: string;
}> {
  if (!text) return [];
  const words = text
    .replace(/[^\p{L}\p{N}-]+/gu, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w));

  const seenStems = new Map<string, string>();
  for (const word of words) {
    const lower = word.toLowerCase();
    if (CONTENT_STOPWORDS.has(lower)) continue;
    const stem = normalizeContentStem(lower);
    if (stem.length < 4 || CONTENT_STOPWORDS.has(stem)) continue;

    if (!seenStems.has(stem)) {
      const display = word.charAt(0).toUpperCase() + word.slice(1);
      seenStems.set(stem, display);
    }
    if (seenStems.size >= 36) break;
  }

  return Array.from(seenStems.entries()).map(([stem, displayLabel]) => ({
    stem,
    displayLabel,
  }));
}

export function extractSynopsisThemeTokens(text: string | undefined): string[] {
  return extractContentTokensWithLabels(text).map((item) => item.stem);
}

export function extractContentPremise(synopsis: string | undefined, maxLen = 135): string {
  const clean = (synopsis || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;

  const firstSentenceMatch = clean.match(/^.{35,}?[.!?](?=\s|$)/);
  if (firstSentenceMatch && firstSentenceMatch[0].length <= maxLen + 20) {
    return firstSentenceMatch[0].trim();
  }

  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace >= Math.floor(maxLen * 0.65) ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,;:\s]+$/, '')}…`;
}

export function inferOriginRegionSignal(productionCountry?: string, text?: string): string | null {
  const hay = `${productionCountry ?? ''} ${text ?? ''}`.toLowerCase();
  if (!hay.trim()) return null;
  if (/(schweden|dänemark|norwegen|island|finnland|nordic|skandinav|sweden|denmark|norway)/i.test(hay)) {
    return 'Skandinavisches / Nordic-Noir-Erzählkino';
  }
  if (/(deutschland|österreich|schweiz|germany|austria|switzerland|\bde\b|\bat\b|\bch\b)/i.test(hay)) {
    return 'Deutschsprachige Produktion';
  }
  if (/(japan|anime|tokyo|kyoto|osaka|\bjp\b)/i.test(hay)) {
    return 'Japanisches Storytelling';
  }
  if (/(südkorea|korea|seoul|\bkr\b)/i.test(hay)) {
    return 'Koreanisches Erzählkino';
  }
  if (/(großbritannien|vereinigtes königreich|england|schottland|london|\buk\b|\bgb\b)/i.test(hay)) {
    return 'Britisches Erzählkino';
  }
  if (/(frankreich|paris|france|\bfr\b)/i.test(hay)) {
    return 'Französisches Erzählkino';
  }
  return null;
}

export interface ContentWatchedItemInput {
  id: string;
  title: string;
  kind: 'movie' | 'series';
  genre: string;
  synopsis: string;
  episodeTexts?: string[];
  moodTags?: string[];
  cast?: string[];
  director?: string;
  studio?: string;
  productionCountry?: string;
  year: number;
  starRating: MediaStarRating | null;
  engagementMinutes: number;
  recencyMultiplier: number;
  completionFactor: number;
  isCompleted: boolean;
  isInProgressSeries: boolean;
  totalEpisodes: number;
  watchedEpisodes: number;
  playSessionCount?: number;
  lastWatchedAt?: string | null;
  watchedWithoutDate?: boolean;
  isAbandonedEarly?: boolean;
  isBingeOrRewatch?: boolean;
  completionRatio?: number;
}

export interface ContentCatalogItemInput {
  id: string;
  title: string;
  kind: 'movie' | 'series';
  genre: string;
  synopsis: string;
  episodeTexts?: string[];
  moodTags?: string[];
  cast?: string[];
  director?: string;
  studio?: string;
  productionCountry?: string;
  year: number;
  starRating: MediaStarRating | null;
  isWatched: boolean;
  watchedEpisodes: number;
  totalEpisodes: number;
  isCompleted: boolean;
  inWatchlist: boolean;
  isFavorite: boolean;
  isMuted: boolean;
  collectionMembershipCount?: number;
}

export interface ContentRecentActionInput {
  type: 'play' | 'progress' | 'mark_watched' | 'watchlist_add' | 'collection_save';
  mediaId?: string;
  mediaKind?: string;
  title?: string;
  genre?: string;
  timestamp?: string;
}

export interface ContentCollectionMetaInput {
  title: string;
  criteriaSummary?: string;
  mediaIds: string[];
}

export interface ContentScoredEntry {
  item: ContentCatalogItemInput;
  score: number;
  reason: string;
  matchedSignals: string[];
  matchedThemes: string[];
  matchedReferenceTitles: string[];
  starRating: MediaStarRating | null;
  candidateClusters: string[];
  hasProfileContradiction: boolean;
  worldLabel: string;
  toneLabel: string;
}

export function selectRecommendationScoringPool<T extends Pick<ContentScoredEntry, 'starRating' | 'hasProfileContradiction'>>(
  allScored: T[]
): T[] {
  // 0-Sterne-Titel bleiben immer ausgeschlossen – auch wenn der gesamte Katalog
  // nur aus abgelehnten Titeln besteht.
  const nonDisliked = allScored.filter((entry) => entry.starRating !== 0);
  const nonContradictory = nonDisliked.filter((entry) => !entry.hasProfileContradiction);
  // Bei mindestens zwei passenden Titeln keine widersprüchlichen Kandidaten auffüllen.
  // Gibt es weniger, dürfen weitere nicht abgelehnte Titel als Fallback dienen.
  return nonContradictory.length >= 2 ? nonContradictory : nonDisliked;
}

export interface ContentRecommendationInput {
  watchedItems: ContentWatchedItemInput[];
  catalogItems: ContentCatalogItemInput[];
  watchlistItems?: ContentCatalogItemInput[];
  collectionItems?: ContentCatalogItemInput[];
  collectionsMeta?: ContentCollectionMetaInput[];
  recentActions?: ContentRecentActionInput[];
  recentSearchQueries?: string[];
  activityHours?: number[];
  savedCollectionsCount?: number;
  assistantToneStyle?: DuckAssistantToneStyle;
  assistantOpeningWord?: string;
}

export function applyDuckSummaryOpeningWord(
  summaryBody: string,
  rawOpeningWord?: unknown
): string {
  const openingWord = normalizeDuckAssistantOpeningWord(rawOpeningWord);
  let body = summaryBody.trim();
  if (!body) return openingWord;

  const isQuakOpening = /^quak\b/i.test(openingWord);
  if (!isQuakOpening) {
    body = body.replace(/^quak[!.,:\s–-]+/i, '').trim();
  }
  if (!openingWord) {
    return body;
  }

  const lowerBody = body.toLowerCase();
  const lowerOpen = openingWord.toLowerCase();
  if (lowerBody.startsWith(lowerOpen)) {
    const nextChar = body.charAt(openingWord.length);
    if (!nextChar || /[\s!.,:?;–-]/.test(nextChar)) {
      return body;
    }
  }
  return `${openingWord} ${body}`.trim();
}

export interface ContentRecommendationBuildResult {
  recommendation: DuckRecommendationData;
  allScored: ContentScoredEntry[];
  candidatePool: ContentScoredEntry[];
  topMoods: string[];
  topCreatorsOrCast: string[];
  preferredTimeWindow: string;
  viewingPattern: string;
  analysisHeadline: string;
  totalWatchHours: number;
  completedTitlesCount: number;
  inProgressSeriesCount: number;
  ratedTitlesCount: number;
  threeStarFavorites: string[];
  zeroStarExcluded: string[];
  zeroStarMediaIds: Set<string>;
  narrativeThemes: string[];
  contentProfileSummary: string;
  watchedContentInsights: DuckWatchedContentInsight[];
  watchedItemClustersById: Map<string, string[]>;
  watchedProfilesByTitle: Map<string, ContentDomainToneProfile>;
  candidateProfileById: Map<string, ContentDomainToneProfile>;
  abandonedTitles: string[];
  bingedTitles: string[];
}

const DEFAULT_ASK_DUCK_SEARCH_STOPWORDS = new Set([
  'der', 'die', 'das', 'ein', 'eine', 'und', 'oder', 'mit', 'ohne', 'für', 'von', 'auf', 'über',
  'mir', 'mich', 'bitte', 'zeig', 'zeige', 'suche', 'finde', 'erstelle', 'film', 'filme', 'serie',
  'serien', 'etwas', 'ähnlich', 'wie', 'nach',
]);

function splitGenres(raw: string | undefined): string[] {
  return (raw || '')
    .split(/[&,\/]+/)
    .map((g) => g.trim())
    .filter((g) => Boolean(g) && g.toLowerCase() !== 'allgemein' && g.toLowerCase() !== 'medien');
}

function describePreferredTimeWindow(hours: number[], hasWatchedWithoutDate: boolean): string {
  if (hours.length === 0 && hasWatchedWithoutDate) {
    return 'Individueller Sehverlauf';
  }
  if (hours.length === 0) return 'Abend & Wochenende';
  let evening = 0;
  let lateNight = 0;
  let daytime = 0;
  for (const h of hours) {
    if (h >= 18 && h <= 22) evening += 1;
    else if (h >= 23 || h <= 4) lateNight += 1;
    else daytime += 1;
  }
  if (evening >= lateNight && evening >= daytime) return 'Abend & Prime-Time (18–23 Uhr)';
  if (lateNight >= evening && lateNight >= daytime) return 'Spätabend & Nacht';
  return 'Tagsüber & Nachmittag';
}

function formatGermanTitleList(titles: string[]): string {
  const unique = Array.from(new Set(titles.filter(Boolean)));
  if (unique.length === 0) return '';
  if (unique.length === 1) return `„${unique[0]}“`;
  if (unique.length === 2) return `„${unique[0]}“ und „${unique[1]}“`;
  return `${unique.slice(0, -1).map((t) => `„${t}“`).join(', ')} und „${unique[unique.length - 1]}“`;
}

function computeActionAgeMultiplier(isoDate?: string): number {
  if (!isoDate) return 0.9;
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return 0.9;
  const ageDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
  if (ageDays <= 7) return 1.4;
  if (ageDays <= 21) return 1.15;
  if (ageDays <= 60) return 0.85;
  return 0.6;
}

interface ExtractedWatchedFeature {
  item: ContentWatchedItemInput;
  weight: number;
  profile: ContentDomainToneProfile;
  clusters: Array<{ id: string; label: string; shortLabel: string; hits: number }>;
  clusterMap: Map<string, { label: string; shortLabel: string; hits: number }>;
  tokens: Array<{ stem: string; displayLabel: string }>;
  tokenSet: Set<string>;
  originSignal: string | null;
  genres: Set<string>;
  moods: Set<string>;
  people: Set<string>;
}

export function buildContentAwareRecommendations(
  input: ContentRecommendationInput
): ContentRecommendationBuildResult {
  const {
    watchedItems,
    catalogItems,
    watchlistItems = [],
    collectionItems = [],
    collectionsMeta = [],
    recentActions = [],
    recentSearchQueries = [],
    activityHours = [],
    savedCollectionsCount = 0,
  } = input;

  // Aktions-Boosts aus Taten ("play", "progress", "watchlist_add", "collection_save", "mark_watched")
  const recentActionSignals = buildRecentActionSignals(recentActions);
  const recentActionBoostById = recentActionSignals.boostByMediaId;
  const recentPlayActionsCount = recentActionSignals.uniquePlayMediaCount;
  const recentWatchlistActionsCount = recentActionSignals.uniqueWatchlistMediaCount;

  const genreWeights = new Map<string, number>();
  const moodWeights = new Map<string, number>();
  const creatorCastWeights = new Map<string, number>();
  const clusterWeights = new Map<string, number>();
  const clusterLabelById = new Map<string, string>();
  const synopsisTokenWeights = new Map<string, number>();
  const synopsisTokenLabel = new Map<string, string>();

  // Domänen-/Ton-Unterstützung aus dem positiven Nutzerverhalten
  const userWorldSupport = createEmptyWorldScores();
  const userToneSupport = createEmptyToneScores();
  const avoidedWorldHits = createEmptyWorldScores();
  const avoidedToneHits = createEmptyToneScores();

  const dislikedClusterHits = new Map<string, number>();
  const dislikedGenreHits = new Map<string, number>();
  const dislikedMoodHits = new Map<string, number>();
  const dislikedSynopsisTokens = new Set<string>();
  const zeroStarMediaIds = new Set<string>();
  const zeroStarExcluded: string[] = [];
  const threeStarFavorites: string[] = [];
  const abandonedTitles: string[] = [];
  const bingedTitles: string[] = [];
  let ratedTitlesCount = 0;

  let totalWatchMinutes = 0;
  let completedTitlesCount = 0;
  let inProgressSeriesCount = 0;
  let seriesWatchScore = 0;
  let movieWatchScore = 0;

  const watchedItemClustersById = new Map<string, string[]>();
  const watchedProfilesByTitle = new Map<string, ContentDomainToneProfile>();
  const positiveWatchedFeatures: ExtractedWatchedFeature[] = [];
  const watchedInsightCandidates: Array<{
    insight: DuckWatchedContentInsight;
    sortWeight: number;
  }> = [];

  for (const w of watchedItems) {
    const ratingMultiplier = getStarRatingWeightMultiplier(w.starRating);
    if (w.starRating !== null) {
      ratedTitlesCount += 1;
      if (w.starRating === 3) {
        threeStarFavorites.push(w.title);
      } else if (w.starRating === 0) {
        zeroStarExcluded.push(w.title);
        zeroStarMediaIds.add(w.id);
      }
    }

    if (w.isCompleted) {
      completedTitlesCount += 1;
    } else if (w.isInProgressSeries) {
      inProgressSeriesCount += 1;
    }

    const isBingeOrRewatch =
      Boolean(w.isBingeOrRewatch) ||
      (w.kind === 'series' && w.watchedEpisodes >= 5) ||
      (w.isCompleted && (w.starRating ?? 0) >= 2) ||
      ((w.playSessionCount ?? 0) >= 2 && w.starRating !== 0);
    if (isBingeOrRewatch && w.starRating !== 0) {
      bingedTitles.push(w.title);
    }

    const isAbandonedEarly =
      Boolean(w.isAbandonedEarly) ||
      (w.starRating === null &&
        !w.isCompleted &&
        !w.watchedWithoutDate &&
        ((w.kind === 'movie' && w.engagementMinutes < 18 && w.completionFactor <= 0.6) ||
          (w.kind === 'series' &&
            w.watchedEpisodes <= 1 &&
            w.totalEpisodes >= 4 &&
            w.engagementMinutes < 25 &&
            w.recencyMultiplier <= 0.95)));

    totalWatchMinutes += w.engagementMinutes;
    const behaviorMultiplier = isBingeOrRewatch ? 1.32 : isAbandonedEarly ? 0.12 : 1.0;
    const actionBoostMult = recentActionBoostById.has(w.id) ? 1.12 : 1.0;
    const baseWeight =
      w.engagementMinutes * w.recencyMultiplier * w.completionFactor * behaviorMultiplier * actionBoostMult;
    const weight = Math.round(baseWeight * ratingMultiplier);

    const combinedContentText = [w.title, w.synopsis, ...(w.episodeTexts ?? [])]
      .filter(Boolean)
      .join(' ');
    const synopsisOnlyText = [w.synopsis, ...(w.episodeTexts ?? [])]
      .filter(Boolean)
      .join(' ');

    const itemProfile = extractDomainToneProfile({
      title: w.title,
      genre: w.genre,
      moodTags: w.moodTags,
      synopsis: w.synopsis,
      episodeTexts: w.episodeTexts,
    });
    watchedProfilesByTitle.set(w.title.toLowerCase(), itemProfile);

    const itemClusters = extractNarrativeClusters(combinedContentText);
    const itemTokens = extractContentTokensWithLabels(synopsisOnlyText);
    const originSignal = inferOriginRegionSignal(w.productionCountry, combinedContentText);
    watchedItemClustersById.set(
      w.id,
      itemClusters.map((c) => c.label)
    );

    if (w.starRating === 0) {
      for (const c of itemClusters) {
        dislikedClusterHits.set(c.id, (dislikedClusterHits.get(c.id) ?? 0) + 1);
      }
      for (const token of splitGenres(w.genre)) {
        dislikedGenreHits.set(token, (dislikedGenreHits.get(token) ?? 0) + 1);
      }
      for (const mood of w.moodTags ?? []) {
        dislikedMoodHits.set(mood, (dislikedMoodHits.get(mood) ?? 0) + 1);
      }
      for (const t of itemTokens.slice(0, 14)) {
        dislikedSynopsisTokens.add(t.stem);
      }
      for (const wd of itemProfile.worlds) {
        avoidedWorldHits[wd] += 2;
      }
      for (const td of itemProfile.tones) {
        avoidedToneHits[td] += 2;
      }
      continue;
    }

    // Früh abgebrochene, unbewertete Titel zählen NICHT als positives Geschmacksvorbild
    if (isAbandonedEarly) {
      abandonedTitles.push(w.title);
      for (const c of itemClusters) {
        dislikedClusterHits.set(c.id, (dislikedClusterHits.get(c.id) ?? 0) + 0.45);
      }
      for (const t of itemTokens.slice(0, 8)) {
        dislikedSynopsisTokens.add(t.stem);
      }
      continue;
    }

    if (w.kind === 'series') seriesWatchScore += weight;
    else movieWatchScore += weight;

    for (const wd of itemProfile.worlds) {
      userWorldSupport[wd] += Math.max(1, Math.round(weight * 0.25));
    }
    for (const td of itemProfile.tones) {
      userToneSupport[td] += Math.max(1, Math.round(weight * 0.25));
    }

    const clusterMap = new Map<string, { label: string; shortLabel: string; hits: number }>();
    for (const c of itemClusters) {
      clusterMap.set(c.id, { label: c.label, shortLabel: c.shortLabel, hits: c.hits });
      const cWeight = Math.round(weight * (1 + Math.min(2, c.hits - 1) * 0.25));
      clusterWeights.set(c.id, (clusterWeights.get(c.id) ?? 0) + cWeight);
      clusterLabelById.set(c.id, c.label);
    }

    const tokenSet = new Set<string>();
    for (const { stem, displayLabel } of itemTokens) {
      tokenSet.add(stem);
      const tokWeight = Math.round(weight * 0.65);
      synopsisTokenWeights.set(stem, (synopsisTokenWeights.get(stem) ?? 0) + tokWeight);
      if (!synopsisTokenLabel.has(stem)) {
        synopsisTokenLabel.set(stem, displayLabel);
      }
    }

    const genresSet = new Set(splitGenres(w.genre));
    for (const token of genresSet) {
      genreWeights.set(token, (genreWeights.get(token) ?? 0) + Math.round(weight * 0.6));
    }

    const moodsSet = new Set(w.moodTags ?? []);
    for (const mood of moodsSet) {
      moodWeights.set(mood, (moodWeights.get(mood) ?? 0) + Math.round(weight * 0.75));
    }

    const peopleList = [
      ...(w.cast ?? []),
      ...(w.director ? [w.director] : []),
      ...(w.studio ? [w.studio] : []),
    ];
    const peopleSet = new Set(peopleList);
    for (const p of peopleSet) {
      creatorCastWeights.set(p, (creatorCastWeights.get(p) ?? 0) + Math.round(weight * 0.65));
    }

    positiveWatchedFeatures.push({
      item: w,
      weight,
      profile: itemProfile,
      clusters: itemClusters,
      clusterMap,
      tokens: itemTokens,
      tokenSet,
      originSignal,
      genres: genresSet,
      moods: moodsSet,
      people: peopleSet,
    });

    const insightThemes =
      itemClusters.length > 0
        ? itemClusters.slice(0, 3).map((c) => c.shortLabel)
        : itemTokens.slice(0, 3).map((t) => t.displayLabel);
    const contentFocus = extractContentPremise(w.synopsis, 110);
    if (insightThemes.length > 0 || contentFocus) {
      watchedInsightCandidates.push({
        insight: {
          title: w.title,
          kind: w.kind,
          rating: w.starRating,
          themes: insightThemes.length > 0 ? insightThemes : splitGenres(w.genre).slice(0, 2),
          ...(contentFocus ? { contentFocus } : {}),
        },
        sortWeight:
          weight +
          (w.starRating === 3 ? 400 : 0) +
          (isBingeOrRewatch ? 160 : 0) +
          (itemClusters.length > 0 ? 120 : 0),
      });
    }
  }

  // Merkliste & Sammlungen als explizite Interessens-Taten einfließen lassen
  const curatedIntentFeatures: ExtractedWatchedFeature[] = [];
  for (const wl of watchlistItems) {
    if (zeroStarMediaIds.has(wl.id)) continue;
    const combinedText = [wl.title, wl.synopsis, ...(wl.episodeTexts ?? [])].filter(Boolean).join(' ');
    const synopsisOnly = [wl.synopsis, ...(wl.episodeTexts ?? [])].filter(Boolean).join(' ');
    const wlProfile = extractDomainToneProfile({
      title: wl.title,
      genre: wl.genre,
      moodTags: wl.moodTags,
      synopsis: wl.synopsis,
      episodeTexts: wl.episodeTexts,
    });
    for (const wd of wlProfile.worlds) {
      userWorldSupport[wd] += 22;
    }
    for (const td of wlProfile.tones) {
      userToneSupport[td] += 22;
    }

    const clusters = extractNarrativeClusters(combinedText);
    const clusterMap = new Map<string, { label: string; shortLabel: string; hits: number }>();
    for (const c of clusters) {
      clusterMap.set(c.id, { label: c.label, shortLabel: c.shortLabel, hits: c.hits });
      clusterWeights.set(c.id, (clusterWeights.get(c.id) ?? 0) + 55);
      clusterLabelById.set(c.id, c.label);
    }
    const tokens = extractContentTokensWithLabels(synopsisOnly);
    const tokenSet = new Set<string>();
    for (const { stem, displayLabel } of tokens) {
      tokenSet.add(stem);
      synopsisTokenWeights.set(stem, (synopsisTokenWeights.get(stem) ?? 0) + 30);
      if (!synopsisTokenLabel.has(stem)) synopsisTokenLabel.set(stem, displayLabel);
    }
    const genresSet = new Set(splitGenres(wl.genre));
    for (const token of genresSet) {
      genreWeights.set(token, (genreWeights.get(token) ?? 0) + 40);
    }
    const moodsSet = new Set(wl.moodTags ?? []);
    for (const mood of moodsSet) {
      moodWeights.set(mood, (moodWeights.get(mood) ?? 0) + 45);
    }
    const peopleSet = new Set([
      ...(wl.cast ?? []),
      ...(wl.director ? [wl.director] : []),
      ...(wl.studio ? [wl.studio] : []),
    ]);
    for (const p of peopleSet) {
      creatorCastWeights.set(p, (creatorCastWeights.get(p) ?? 0) + 35);
    }

    if (!wl.isWatched) {
      curatedIntentFeatures.push({
        item: {
          id: wl.id,
          title: wl.title,
          kind: wl.kind,
          genre: wl.genre,
          synopsis: wl.synopsis,
          episodeTexts: wl.episodeTexts,
          moodTags: wl.moodTags,
          cast: wl.cast,
          director: wl.director,
          studio: wl.studio,
          productionCountry: wl.productionCountry,
          year: wl.year,
          starRating: wl.starRating,
          engagementMinutes: 45,
          recencyMultiplier: 1.15,
          completionFactor: 1.0,
          isCompleted: false,
          isInProgressSeries: false,
          totalEpisodes: wl.totalEpisodes,
          watchedEpisodes: wl.watchedEpisodes,
        },
        weight: 48,
        profile: wlProfile,
        clusters,
        clusterMap,
        tokens,
        tokenSet,
        originSignal: inferOriginRegionSignal(wl.productionCountry, combinedText),
        genres: genresSet,
        moods: moodsSet,
        people: peopleSet,
      });
    }
  }

  for (const colItem of collectionItems) {
    if (zeroStarMediaIds.has(colItem.id)) continue;
    const colProfile = extractDomainToneProfile({
      title: colItem.title,
      genre: colItem.genre,
      moodTags: colItem.moodTags,
      synopsis: colItem.synopsis,
      episodeTexts: colItem.episodeTexts,
    });
    for (const wd of colProfile.worlds) {
      userWorldSupport[wd] += 15;
    }
    for (const td of colProfile.tones) {
      userToneSupport[td] += 15;
    }
    for (const c of extractNarrativeClusters(`${colItem.title} ${colItem.synopsis}`)) {
      clusterWeights.set(c.id, (clusterWeights.get(c.id) ?? 0) + 40);
      clusterLabelById.set(c.id, c.label);
    }
    for (const token of splitGenres(colItem.genre)) {
      genreWeights.set(token, (genreWeights.get(token) ?? 0) + 28);
    }
    for (const mood of colItem.moodTags ?? []) {
      moodWeights.set(mood, (moodWeights.get(mood) ?? 0) + 30);
    }
  }

  // Suchanfragen & gespeicherte Sammlungs-Kriterien als explizite Themenwünsche werten
  const explicitIntentText = [
    ...recentSearchQueries.slice(0, 6),
    ...collectionsMeta.map((c) => `${c.title} ${c.criteriaSummary ?? ''}`),
  ]
    .join(' ')
    .trim();
  if (explicitIntentText) {
    const intentProfile = extractDomainToneProfile({
      genre: explicitIntentText,
      synopsis: explicitIntentText,
    });
    for (const wd of intentProfile.worlds) {
      if (intentProfile.worldScores[wd] >= 2.5) {
        userWorldSupport[wd] += 30;
      }
    }
    for (const td of intentProfile.tones) {
      if (intentProfile.toneScores[td] >= 2.5) {
        userToneSupport[td] += 30;
      }
    }
  }

  // Dokumentfrequenz für Katalog berechnen (seltene Inhaltsbegriffe stärker gewichten)
  const catalogTokenDocFreq = new Map<string, number>();
  for (const cItem of catalogItems) {
    const tokens = extractContentTokensWithLabels(
      [cItem.synopsis, ...(cItem.episodeTexts ?? [])].filter(Boolean).join(' ')
    );
    for (const { stem } of tokens) {
      catalogTokenDocFreq.set(stem, (catalogTokenDocFreq.get(stem) ?? 0) + 1);
    }
  }

  const searchInterestTokens = Array.from(
    new Set(
      recentSearchQueries
        .slice(0, 5)
        .join(' ')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}-]+/gu, ' ')
        .split(/\s+/)
        .filter((tok) => tok.length >= 3 && !DEFAULT_ASK_DUCK_SEARCH_STOPWORDS.has(tok))
    )
  ).slice(0, 12);

  const topGenres = Array.from(genreWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([g]) => g);

  const topMoods = Array.from(moodWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => m);

  const topCreatorsOrCast = Array.from(creatorCastWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([c]) => c);

  const sortedClusters = Array.from(clusterWeights.entries()).sort((a, b) => b[1] - a[1]);

  const topNarrativeClusterLabels = sortedClusters
    .slice(0, 4)
    .map(([id]) => clusterLabelById.get(id) ?? id);

  const fallbackTokenThemes = Array.from(synopsisTokenWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([stem]) => synopsisTokenLabel.get(stem) ?? stem);

  const narrativeThemes = Array.from(
    new Set([
      ...topNarrativeClusterLabels,
      ...fallbackTokenThemes.slice(0, Math.max(0, 5 - topNarrativeClusterLabels.length)),
    ])
  ).slice(0, 5);

  const watchedContentInsights = watchedInsightCandidates
    .sort((a, b) => b.sortWeight - a.sortWeight)
    .slice(0, 4)
    .map((entry) => entry.insight);

  const recentWatchedTitles = watchedItems
    .filter((w) => !abandonedTitles.includes(w.title) && w.starRating !== 0)
    .slice(0, 4)
    .map((w) => w.title);
  const preferredTimeWindow = describePreferredTimeWindow(
    activityHours,
    watchedItems.some((w) => Boolean(w.watchedWithoutDate))
  );

  let viewingPattern = 'Ausgewogener Film- & Serien-Mix';
  if (watchedItems.length === 0 && watchlistItems.length === 0) {
    viewingPattern = 'Einstiegsprofil · Katalog-Entdeckung';
  } else if (seriesWatchScore > movieWatchScore * 1.45) {
    viewingPattern =
      bingedTitles.length >= 2 || inProgressSeriesCount >= 2
        ? 'Serien-Dranbleiber mit aktivem Fokus'
        : 'Klarer Serien-Fokus';
  } else if (movieWatchScore > seriesWatchScore * 1.35) {
    viewingPattern =
      recentWatchlistActionsCount >= 3
        ? 'Spielfilm-Fokus & gezielte Merkliste'
        : 'Spielfilm- & Doku-Fokus';
  } else if (abandonedTitles.length >= 2 && completedTitlesCount >= 2) {
    viewingPattern = 'Wählerischer Film- & Serien-Kurator';
  }

  const totalWatchHours = Math.round((totalWatchMinutes / 60) * 10) / 10;
  const analysisHeadline =
    watchedItems.length > 0
      ? `${watchedItems.length} geschaute Titel (${totalWatchHours} Std.)${
          ratedTitlesCount > 0 ? ` · ${ratedTitlesCount} bewertet` : ''
        } · ${viewingPattern}`
      : `Merkliste (${watchlistItems.length}) & Aktivität ausgewertet`;

  const hasPositiveHistoryProfile =
    positiveWatchedFeatures.length > 0 || curatedIntentFeatures.length > 0;
  const matchingTasteSources = [...positiveWatchedFeatures, ...curatedIntentFeatures];

  const candidateProfileById = new Map<string, ContentDomainToneProfile>();

  // Kandidaten paarweise welt-, ton-, inhalts- und verhaltenszentriert bewerten
  const allScored: ContentScoredEntry[] = catalogItems
    .filter((item) => item.kind === 'movie' || item.kind === 'series')
    .map((item) => {
      let score = 0;
      const matchedSignals: string[] = [];
      const matchedThemesSet = new Set<string>();
      const referenceScoreByTitle = new Map<string, number>();

      const candidateText = [item.title, item.synopsis, ...(item.episodeTexts ?? [])]
        .filter(Boolean)
        .join(' ');
      const candidateSynopsisOnly = [item.synopsis, ...(item.episodeTexts ?? [])]
        .filter(Boolean)
        .join(' ');

      const candidateProfile = extractDomainToneProfile({
        title: item.title,
        genre: item.genre,
        moodTags: item.moodTags,
        synopsis: item.synopsis,
        episodeTexts: item.episodeTexts,
      });
      candidateProfileById.set(item.id, candidateProfile);

      const candidateClusters = extractNarrativeClusters(candidateText);
      const candidateTokens = extractContentTokensWithLabels(candidateSynopsisOnly);
      const candidateOrigin = inferOriginRegionSignal(item.productionCountry, candidateText);
      const candidateGenres = splitGenres(item.genre);
      const candidateMoods = item.moodTags ?? [];
      const candidatePeople = [
        ...(item.cast ?? []),
        ...(item.director ? [item.director] : []),
        ...(item.studio ? [item.studio] : []),
      ];

      // 0. Profil-Widerspruchsprüfung auf Epoche/Welt & Erzählton
      let hasProfileContradiction = false;
      const cIsHistory = candidateProfile.worlds.includes('history_period');
      const cIsSciFi = candidateProfile.worlds.includes('sci_fi_futuristic');
      const cIsFantasy = candidateProfile.worlds.includes('fantasy_mythic');
      const cIsHorror = candidateProfile.tones.includes('horror_gruesome');
      const cIsComedy = candidateProfile.tones.includes('comedy_light');
      const cIsDarkThriller = candidateProfile.tones.includes('dark_thriller_crime');
      const cIsSeriousDrama = candidateProfile.tones.includes('serious_drama');

      if (hasPositiveHistoryProfile) {
        // Historie vs. Science-Fiction Schutz
        if (cIsSciFi && !cIsHistory && userWorldSupport.sci_fi_futuristic === 0) {
          hasProfileContradiction = true;
          score -= 260;
        }
        if (
          cIsHistory &&
          !cIsSciFi &&
          userWorldSupport.history_period === 0 &&
          userToneSupport.serious_drama === 0 &&
          userWorldSupport.documentary_factual === 0 &&
          userWorldSupport.sci_fi_futuristic > 0
        ) {
          hasProfileContradiction = true;
          score -= 220;
        }

        // Fantasy ohne Unterstützung bei realistischem / historischem Profil dämpfen
        if (
          cIsFantasy &&
          !cIsHistory &&
          userWorldSupport.fantasy_mythic === 0 &&
          userWorldSupport.sci_fi_futuristic === 0
        ) {
          hasProfileContradiction = true;
          score -= 180;
        }

        // Comedy vs. Horror Schutz
        if (cIsHorror && !cIsComedy && userToneSupport.horror_gruesome === 0) {
          hasProfileContradiction = true;
          score -= 260;
        }

        // Reine leichte Comedy nicht aufzwingen, wenn Nutzer nur Horror/düsteren Krimi schaut
        if (
          cIsComedy &&
          !cIsDarkThriller &&
          !cIsSeriousDrama &&
          userToneSupport.comedy_light === 0 &&
          userToneSupport.warm_romance === 0 &&
          (userToneSupport.horror_gruesome > 0 || userToneSupport.dark_thriller_crime > 0)
        ) {
          hasProfileContradiction = true;
          score -= 190;
        }
      }

      // Paarweise kompatible Beiträge berechnen (KEINE Cross-Kontamination zwischen inkompatiblen Welten/Tönen!)
      let clusterScore = 0;
      const clusterContribution = new Map<string, number>();
      const matchedTokensAgg = new Map<string, { stem: string; label: string; w: number; refTitle?: string }>();
      let originScoreAdded = 0;
      let moodScoreAdded = 0;
      const matchedMoodLabelsSet = new Set<string>();
      const matchedPeopleSet = new Set<string>();
      let peopleScoreAdded = 0;
      const matchedGenreTokensSet = new Set<string>();
      let genreScoreAdded = 0;
      let compatibleSourceCount = 0;

      for (const src of matchingTasteSources) {
        if (src.item.id === item.id || src.item.title === item.title) continue;

        const compat = evaluatePairCompatibility(src.profile, candidateProfile);
        if (!compat.compatible) {
          // Strikte Isolation: inkompatible Titel liefern 0 Punkte & 0 Referenzen
          continue;
        }
        compatibleSourceCount += 1;

        const effWeight = src.weight * compat.weightMultiplier;
        let pairTotalScore = 0;

        // 1. Inhaltliche Themen-Cluster
        for (const c of candidateClusters) {
          const srcHit = src.clusterMap.get(c.id);
          if (srcHit) {
            const pts = Math.round(
              Math.min(44, effWeight / 16 + 14 + (c.hits > 1 || srcHit.hits > 1 ? 6 : 0))
            );
            clusterContribution.set(c.label, (clusterContribution.get(c.label) ?? 0) + pts);
            matchedThemesSet.add(c.label);
            pairTotalScore += pts;
          }
        }

        // 2. Spezifische Handlungsbegriffe (TF-IDF-nah)
        for (const { stem, displayLabel } of candidateTokens) {
          if (!src.tokenSet.has(stem)) continue;
          const catFreq = Math.max(1, catalogTokenDocFreq.get(stem) ?? 1);
          const rarityBoost = catFreq <= 2 ? 1.45 : catFreq <= 5 ? 1.15 : 0.75;
          const tokPts = (effWeight * 0.55 * rarityBoost) / 15;
          const prev = matchedTokensAgg.get(stem);
          if (!prev || tokPts > prev.w) {
            matchedTokensAgg.set(stem, {
              stem,
              label: synopsisTokenLabel.get(stem) ?? displayLabel,
              w: (prev?.w ?? 0) + tokPts,
              refTitle: src.item.starRating === 3 || !prev?.refTitle ? src.item.title : prev.refTitle,
            });
          }
          pairTotalScore += tokPts;
        }

        // 3. Kultureller Erzählraum
        if (candidateOrigin && src.originSignal === candidateOrigin) {
          originScoreAdded = Math.max(originScoreAdded, Math.round(18 * Math.min(1.3, compat.weightMultiplier)));
          pairTotalScore += 16;
        }

        // 4. Stimmung & Erzählton
        for (const mood of candidateMoods) {
          if (src.moods.has(mood)) {
            matchedMoodLabelsSet.add(mood);
            const pts = Math.round(14 * Math.min(1.3, compat.weightMultiplier));
            moodScoreAdded += pts;
            pairTotalScore += pts;
          }
        }

        // 5. Besetzung, Regie & Studio
        for (const person of candidatePeople) {
          if (src.people.has(person)) {
            matchedPeopleSet.add(person);
            peopleScoreAdded += 18;
            pairTotalScore += 22;
          }
        }

        // 6. Genre-Unterstützung (nur kompatibel & gedeckelt)
        for (const g of candidateGenres) {
          if (src.genres.has(g)) {
            matchedGenreTokensSet.add(g);
            const pts = Math.round(Math.min(20, (effWeight / 24) * 1.0));
            genreScoreAdded += pts;
            pairTotalScore += pts * 0.45;
          }
        }

        // Referenz-Relevanz pro kompatiblem Vergleichstitel sammeln (gleiche Grundwelt stark bevorzugen)
        if (pairTotalScore >= 18) {
          const samePrimaryWorld =
            src.profile.primaryWorld &&
            candidateProfile.primaryWorld &&
            src.profile.primaryWorld === candidateProfile.primaryWorld;
          const ratingBonus = src.item.starRating === 3 ? 1.35 : src.item.starRating === 2 ? 1.15 : 1.0;
          const worldBonus = samePrimaryWorld ? 1.85 : 0.65;
          referenceScoreByTitle.set(
            src.item.title,
            (referenceScoreByTitle.get(src.item.title) ?? 0) + pairTotalScore * ratingBonus * worldBonus
          );
        }
      }

      // Welt-/Ton-Synergiebonus, wenn bereits aktive positive Nutzerunterstützung für exakt diese Welt/Ton vorliegt
      if (!hasProfileContradiction && candidateProfile.primaryWorld) {
        const wSup = userWorldSupport[candidateProfile.primaryWorld] ?? 0;
        if (wSup > 0) {
          score += Math.min(28, Math.round(wSup / 12));
        }
      }
      if (!hasProfileContradiction && candidateProfile.primaryTone) {
        const tSup = userToneSupport[candidateProfile.primaryTone] ?? 0;
        if (tSup > 0) {
          score += Math.min(24, Math.round(tSup / 14));
        }
      }

      if (hasPositiveHistoryProfile && compatibleSourceCount === 0) {
        hasProfileContradiction = true;
        score -= 140;
      }

      for (const pts of clusterContribution.values()) {
        clusterScore += Math.min(54, pts);
      }
      score += Math.min(140, clusterScore);

      // Negativ-Signale (0-Sterne & früh abgebrochene Themen/Welten)
      let dislikedClusterOverlap = 0;
      for (const c of candidateClusters) {
        const hitVal = dislikedClusterHits.get(c.id) ?? 0;
        if (hitVal > 0 && !matchedThemesSet.has(c.label)) {
          dislikedClusterOverlap += hitVal;
        }
      }
      if (dislikedClusterOverlap > 0) {
        score -= Math.min(54, Math.round(dislikedClusterOverlap * 22));
      }

      for (const wd of candidateProfile.worlds) {
        if ((avoidedWorldHits[wd] ?? 0) >= 2 && (userWorldSupport[wd] ?? 0) === 0) {
          score -= 48;
        }
      }
      for (const td of candidateProfile.tones) {
        if ((avoidedToneHits[td] ?? 0) >= 2 && (userToneSupport[td] ?? 0) === 0) {
          score -= 48;
        }
      }

      const uniqueMatchedThemes = Array.from(matchedThemesSet);
      if (uniqueMatchedThemes.length > 0) {
        matchedSignals.push(`Inhaltsthema: ${uniqueMatchedThemes.slice(0, 2).join(' & ')}`);
      }

      const matchedTokens = Array.from(matchedTokensAgg.values()).sort((a, b) => b.w - a.w);
      if (matchedTokens.length > 0) {
        const tokSum = matchedTokens.reduce((sum, e) => sum + e.w, 0);
        score += Math.min(82, Math.round(tokSum) + matchedTokens.length * 6);
        if (uniqueMatchedThemes.length === 0) {
          matchedSignals.push(
            `Handlungsmotiv: ${matchedTokens
              .slice(0, 2)
              .map((t) => t.label)
              .join(', ')}`
          );
        }
      }

      const dislikedTokCount = candidateTokens.filter((t) =>
        dislikedSynopsisTokens.has(t.stem)
      ).length;
      if (dislikedTokCount >= 2 && matchedTokens.length === 0 && uniqueMatchedThemes.length === 0) {
        score -= Math.min(42, dislikedTokCount * 11);
      }

      score += originScoreAdded;
      score += Math.min(46, moodScoreAdded);
      const matchedMoodLabels = Array.from(matchedMoodLabelsSet);
      if (matchedMoodLabels.length > 0) {
        matchedSignals.push(`Erzählton: ${matchedMoodLabels.slice(0, 2).join(', ')}`);
      }

      for (const mood of candidateMoods) {
        if ((dislikedMoodHits.get(mood) ?? 0) > 0 && !matchedMoodLabelsSet.has(mood)) {
          score -= 12;
        }
      }

      const matchedPeople = Array.from(matchedPeopleSet);
      score += Math.min(48, peopleScoreAdded);
      if (matchedPeople.length > 0) {
        matchedSignals.push(`Besetzung/Studio: ${matchedPeople[0]}`);
      }

      score += Math.min(44, genreScoreAdded);
      const matchedGenreTokens = Array.from(matchedGenreTokensSet);
      if (matchedGenreTokens.length > 0 && matchedSignals.length < 2) {
        matchedSignals.push(`Genre: ${matchedGenreTokens.slice(0, 2).join(' & ')}`);
      }
      for (const token of candidateGenres) {
        if ((dislikedGenreHits.get(token) ?? 0) > 0 && !matchedGenreTokensSet.has(token)) {
          score -= 14;
        }
      }

      // 7. Suchverhalten ("Frag die Ente")
      const searchHay = [
        item.title,
        item.genre,
        item.synopsis,
        ...(item.moodTags ?? []),
        ...(item.cast ?? []),
        item.studio ?? '',
        item.director ?? '',
      ]
        .join(' ')
        .toLowerCase();
      const matchedQueryTokens = searchInterestTokens.filter((tok) => searchHay.includes(tok));
      if (matchedQueryTokens.length > 0) {
        score += Math.min(46, matchedQueryTokens.length * 16);
        matchedSignals.push(`Suchinteresse: „${matchedQueryTokens[0]}“`);
      }

      // 8. Sehstatus, Bewertung & Verhaltenspriorität
      const itemActionBoost = recentActionBoostById.get(item.id) ?? 0;
      if (item.starRating === 0) {
        score -= 380;
      } else if (!item.isWatched) {
        score += hasProfileContradiction ? 18 : 74;
      } else if (item.kind === 'series' && item.totalEpisodes > item.watchedEpisodes) {
        const isAbandonedCandidate = abandonedTitles.includes(item.title);
        if (isAbandonedCandidate) {
          score -= 45;
        } else {
          const ongoingBonus = item.starRating === 3 ? 58 : item.starRating === 2 ? 42 : 28;
          score += ongoingBonus + Math.min(18, Math.round(itemActionBoost / 2));
          matchedSignals.unshift(`Offene Folgen (${item.watchedEpisodes}/${item.totalEpisodes})`);
        }
      } else if (item.isCompleted) {
        score -= item.starRating === 3 ? 95 : 150;
      } else {
        score -= 20;
      }

      if (item.inWatchlist && !hasProfileContradiction) {
        score += 28 + Math.min(14, Math.round(itemActionBoost / 3));
        matchedSignals.push('Auf deiner Merkliste');
      }
      if (item.isFavorite && !hasProfileContradiction) {
        score += 18;
      }
      if (item.collectionMembershipCount && item.starRating !== 0 && !hasProfileContradiction) {
        const collectionBoost = Math.min(24, item.collectionMembershipCount * 6);
        score += collectionBoost;
        matchedSignals.push(`In ${item.collectionMembershipCount} gespeicherten Sammlung(en)`);
      }
      if (item.isMuted) {
        score -= 90;
      }
      if (item.year >= 2024 && !hasProfileContradiction) {
        score += 6;
      }

      const matchedRefTitles = Array.from(referenceScoreByTitle.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([title]) => title);
      const primaryReferenceTitle = matchedRefTitles[0] ?? null;

      const premise = extractContentPremise(item.synopsis, 130);
      const themePhrase =
        uniqueMatchedThemes.length > 0
          ? uniqueMatchedThemes.slice(0, 2).join(' & ')
          : matchedTokens.length > 0
            ? matchedTokens
                .slice(0, 2)
                .map((t) => t.label)
                .join(' & ')
            : '';

      let reason = premise
        ? `Passt inhaltlich zu deinem Katalogprofil (${candidateProfile.worldLabel}, ${item.genre}): ${premise}`
        : `Empfehlung aus deinem NAS-Katalog (${item.genre}).`;

      if (item.isWatched && item.kind === 'series' && item.totalEpisodes > item.watchedEpisodes && !abandonedTitles.includes(item.title)) {
        const ratingPart = item.starRating !== null ? `, ${item.starRating}/3★` : '';
        const themePart = themePhrase ? ` · greift ${themePhrase} weiter auf` : '';
        reason = `Weiterschauen (${item.watchedEpisodes}/${item.totalEpisodes} Folgen${ratingPart})${themePart}: ${
          premise || `setzt deinen Serienverlauf passend fort.`
        }`;
      } else if (!item.isWatched && themePhrase && matchedRefTitles.length > 0) {
        const refText = formatGermanTitleList(matchedRefTitles);
        reason = `Thematisch eng verbunden mit ${refText} (${themePhrase}): ${
          premise || `greift genau diese Konflikte und Erzählwelt auf.`
        }`;
      } else if (!item.isWatched && themePhrase) {
        reason = `Greift deine bevorzugten Handlungsthemen (${themePhrase}) in passender Erzählwelt (${candidateProfile.worldLabel}) auf: ${
          premise || item.genre
        }`;
      } else if (!item.isWatched && matchedQueryTokens.length > 0) {
        reason = `Passt direkt zu deiner Suche nach „${matchedQueryTokens.slice(0, 2).join(', ')}“: ${
          premise || item.genre
        }`;
      } else if (!item.isWatched && matchedPeople.length > 0 && primaryReferenceTitle) {
        reason = `Teilt ${matchedPeople[0]} mit deinem geschauten „${primaryReferenceTitle}“${
          premise ? `: ${premise}` : ` und bietet passenden Erzählton.`
        }`;
      } else if (!item.isWatched && primaryReferenceTitle && matchedGenreTokens.length > 0) {
        reason = `Knüpft an dein Seherlebnis bei „${primaryReferenceTitle}“ an (${matchedGenreTokens.join(' & ')}): ${
          premise || item.genre
        }`;
      } else if (!item.isWatched && item.inWatchlist) {
        reason = `Auf deiner Merkliste vorgemerkt – ${
          matchedMoodLabels.length > 0
            ? `trifft deine Stimmung (${matchedMoodLabels.slice(0, 2).join(' & ')})`
            : `passt zu deinem Sehprofil`
        }: ${premise || item.genre}`;
      } else if (!item.isWatched && matchedMoodLabels.length > 0) {
        reason = `Trifft deinen bevorzugten Erzählton (${matchedMoodLabels.slice(0, 2).join(' & ')}): ${
          premise || item.genre
        }`;
      } else if (item.isCompleted) {
        reason = `Rewatch-Tipp${
          item.starRating === 3 ? ' (dein 3-Sterne-Favorit)' : ''
        }${themePhrase ? ` zu ${themePhrase}` : ''}: ${premise || item.genre}`;
      }

      return {
        item,
        score,
        reason,
        matchedSignals: matchedSignals.slice(0, 3),
        matchedThemes: uniqueMatchedThemes.slice(0, 3),
        matchedReferenceTitles: matchedRefTitles,
        starRating: item.starRating,
        candidateClusters: candidateClusters.map((c) => c.label),
        hasProfileContradiction,
        worldLabel: candidateProfile.worldLabel,
        toneLabel: candidateProfile.toneLabel,
      };
    })
    .sort((a, b) => b.score - a.score);

  const scoringPool = selectRecommendationScoringPool(allScored);

  const topSeries = scoringPool.filter((s) => s.item.kind === 'series').slice(0, 3);
  const topMovies = scoringPool.filter((s) => s.item.kind === 'movie').slice(0, 3);
  const pickedIds = new Set([...topSeries, ...topMovies].map((s) => s.item.id));
  const backfill = scoringPool.filter((s) => !pickedIds.has(s.item.id));

  const combined: ContentScoredEntry[] = [];
  for (let i = 0; i < 3; i++) {
    if (topSeries[i]) combined.push(topSeries[i]);
    if (topMovies[i]) combined.push(topMovies[i]);
  }
  while (combined.length < 6 && backfill.length > 0) {
    const next = backfill.shift();
    if (next) combined.push(next);
  }
  const scored = combined.slice(0, 6);

  // Breiter, thematisch vielfältiger & widerspruchsfreier Kandidatenpool für KI-Auswahl
  const candidateSeriesPool = scoringPool.filter((s) => s.item.kind === 'series').slice(0, 11);
  const candidateMoviePool = scoringPool.filter((s) => s.item.kind === 'movie').slice(0, 11);
  const candidatePoolIds = new Set([
    ...candidateSeriesPool.map((c) => c.item.id),
    ...candidateMoviePool.map((c) => c.item.id),
  ]);
  const candidatePool = [
    ...candidateSeriesPool,
    ...candidateMoviePool,
    ...scoringPool.filter((s) => !candidatePoolIds.has(s.item.id)).slice(0, 4),
  ].slice(0, 22);

  const anchorTitles =
    threeStarFavorites.length > 0
      ? threeStarFavorites.slice(0, 2)
      : bingedTitles.length > 0
        ? bingedTitles.slice(0, 2)
        : watchedContentInsights.length > 0
          ? watchedContentInsights.slice(0, 2).map((i) => i.title)
          : recentWatchedTitles.slice(0, 2);

  const anchorText = anchorTitles.length > 0 ? formatGermanTitleList(anchorTitles) : 'deinem Sehverlauf';

  const topThemesText =
    narrativeThemes.length > 0
      ? narrativeThemes.slice(0, 3).join(', ')
      : topGenres.length > 0
        ? topGenres.join(', ')
        : 'vielseitige Erzählwelten';

  const contentProfileSummary =
    watchedItems.length > 0
      ? narrativeThemes.length > 0
        ? `In deinen konsequent geschauten Filmen und Serien – insbesondere bei ${anchorText} – stehen Themen wie ${topThemesText} im Mittelpunkt${
            topMoods.length > 0 ? `, geprägt von einer ${topMoods.slice(0, 2).join(' und ').toLowerCase()}en Atmosphäre` : ''
          }.`
        : `Deine bisher konsequent geschauten Inhalte (${anchorText}) zeigen eine klare Vorliebe für ${
            topGenres.length > 0 ? topGenres.join(', ') : 'abwechslungsreiche Geschichten'
          }${topMoods.length > 0 ? ` mit Fokus auf ${topMoods.slice(0, 2).join(' & ')}` : ''}.`
      : `Noch wenige Wiedergaben im Verlauf – Basis sind deine Merkliste und dein aktueller NAS-Bestand.`;

  const behaviorHumorLine =
    abandonedTitles.length >= 2 && (bingedTitles.length >= 1 || inProgressSeriesCount >= 1)
      ? 'Was dich nicht direkt packt, brichst du gnadenlos ab – aber wenn der Funke überspringt, bleibst du konsequent dran.'
      : inProgressSeriesCount >= 2 || seriesWatchScore > movieWatchScore * 1.45
        ? 'Serien lässt du offenbar erst wieder los, wenn wirklich das letzte Geheimnis entwirrt ist.'
        : movieWatchScore > seriesWatchScore * 1.35
          ? 'Statt endloser Staffeln bevorzugst du am liebsten kompakte Spielfilm-Eskalationen mit klarem Ende.'
          : recentPlayActionsCount + recentWatchlistActionsCount >= 3
            ? 'Deine jüngsten Wiedergaben und Merklisten-Treffer zeichnen eine sehr klare Linie.'
            : 'Du wechselst souverän zwischen süchtig machenden Serien-Schleifen und gezielten Filmabenden.';

  const zeroStarJoke =
    zeroStarExcluded.length > 0
      ? ` (${formatGermanTitleList(zeroStarExcluded.slice(0, 1))} habe ich übrigens diskret verdrängt – versprochen.)`
      : '';

  const leadClusterId = sortedClusters[0]?.[0] ?? '';
  const toneStyle = normalizeDuckAssistantToneStyle(input.assistantToneStyle);
  const openingWord = normalizeDuckAssistantOpeningWord(input.assistantOpeningWord);
  let duckSummaryBody: string;

  if (toneStyle === 'factual') {
    const factualBehaviorLine =
      abandonedTitles.length >= 2 && (bingedTitles.length >= 1 || inProgressSeriesCount >= 1)
        ? `Das Nutzungsverhalten weist ${abandonedTitles.length} frühe Abbrüche bei gleichzeitig hoher Verweildauer auf passenden Inhalten auf.`
        : inProgressSeriesCount >= 2 || seriesWatchScore > movieWatchScore * 1.45
          ? `Im Sehverlauf liegt der Schwerpunkt auf fortlaufenden Serienformaten (${inProgressSeriesCount} aktiv verfolgt).`
          : movieWatchScore > seriesWatchScore * 1.35
            ? 'Die Nutzungsdaten zeigen einen deutlichen Überhang abgeschlossener Spielfilme gegenüber Serien.'
            : recentPlayActionsCount + recentWatchlistActionsCount >= 3
              ? 'Jüngste Wiedergabe- und Merklisten-Signale bestätigen dieses Themenprofil konsistent.'
              : `Das Verhältnis zwischen Serien- und Filmwiedergaben ist ausgewogen (${completedTitlesCount} abgeschlossen).`;

    const factualZeroStarNote =
      zeroStarExcluded.length > 0
        ? ` ${zeroStarExcluded.length} Titel mit 0-Sterne-Bewertung wurden aus dem Profil ausgeschlossen.`
        : '';

    if (watchedItems.length === 0) {
      duckSummaryBody = `Im Sehverlauf liegen noch keine Wiedergaben vor; die Auswertung stützt sich auf ${
        watchlistItems.length > 0 ? `${watchlistItems.length} Merklisten-Einträge und ` : ''
      }den verfügbaren Medienbestand (${topThemesText}). Die ausgewählten Empfehlungen bilden diese priorisierten Themenfelder und Genres ab.`;
    } else {
      const dataScopeParts = [
        `${watchedItems.length} erfasste Titel`,
        totalWatchHours > 0 ? `ca. ${totalWatchHours} Std. Wiedergabe` : '',
        ratedTitlesCount > 0 ? `${ratedTitlesCount} bewertet` : '',
      ].filter(Boolean);
      const moodSuffix =
        topMoods.length > 0
          ? ` sowie eine ${topMoods.slice(0, 2).join(' und ').toLowerCase()}e Tonalität`
          : '';
      duckSummaryBody = `Auswertung deiner Seh- und Nutzungsdaten (${dataScopeParts.join(', ')}): Bei ${anchorText} dominieren ${topThemesText}${moodSuffix}. ${factualBehaviorLine} Die Empfehlungen decken diese gemessenen Inhalts- und Verhaltenssignale direkt ab.${factualZeroStarNote}`;
    }
  } else if (toneStyle === 'empathetic') {
    const empatheticBehaviorLine =
      abandonedTitles.length >= 2 && (bingedTitles.length >= 1 || inProgressSeriesCount >= 1)
        ? 'Man spürt gut, dass du dir die Freiheit nimmst aufzuhören, wenn dich eine Geschichte nicht trägt – und genau dann dranbleibst, wenn es für dich passt.'
        : inProgressSeriesCount >= 2 || seriesWatchScore > movieWatchScore * 1.45
          ? 'Du lässt dich gerne in Ruhe von längeren Serienwelten begleiten und gibst den Figuren Zeit, dir ans Herz zu wachsen.'
          : movieWatchScore > seriesWatchScore * 1.35
            ? 'Abgeschlossene Filmabende mit einer runden, in sich stimmigen Geschichte tun dir offenbar besonders gut.'
            : recentPlayActionsCount + recentWatchlistActionsCount >= 3
              ? 'Deine jüngsten Auswahlen und Merklisten-Impulse zeigen sehr einfühlsam, wonach dir gerade der Sinn steht.'
              : 'Du findest eine angenehme Balance zwischen intensiven Serien-Momenten und ruhigen Filmabenden ganz nach deiner Stimmung.';

    const empatheticZeroStarNote =
      zeroStarExcluded.length > 0
        ? ` Titel wie ${formatGermanTitleList(zeroStarExcluded.slice(0, 1))}, die sich für dich nicht stimmig angefühlt haben, lasse ich dabei selbstverständlich außen vor.`
        : '';

    if (watchedItems.length === 0) {
      duckSummaryBody =
        'Auch wenn dein Sehverlauf noch ganz am Anfang steht, geben deine Merkliste und deine Auswahl schon ein schönes Gefühl dafür, worauf du Lust hast. Hier ist eine behutsam zusammengestellte Auswahl zum entspannten Entdecken.';
    } else {
      duckSummaryBody = `Wenn ich auf deinen Sehverlauf rund um ${anchorText} schaue, spürt man deutlich, wie sehr dich ${topThemesText} berühren und begleiten. ${empatheticBehaviorLine} Ich habe dir Geschichten herausgesucht, die genau diese Stimmung aufgreifen und dich passend weitertragen.${empatheticZeroStarNote}`;
    }
  } else {
    if (watchedItems.length === 0) {
      duckSummaryBody =
        'Dein Sehverlauf glänzt noch durch verdächtige Unschuld – aber deine Merkliste und dein NAS-Katalog geben schon genug Hinweise her. Hier sind meine ersten thematisch passenden Treffer zum Reinschnuppern.';
    } else if (
      ['investigation_crime', 'conspiracy_espionage', 'psychology_trauma', 'revenge_vigilante', 'survival_crisis', 'supernatural_mystery', 'war_military_mission', 'horror_terror_survival'].includes(
        leadClusterId
      )
    ) {
      duckSummaryBody = `Nach einem gründlichen Blick in deinen Sehverlauf steht fest: Friedliche Wohlfühlwelt war gestern – bei ${anchorText} zieht es dich magisch zu ${topThemesText}. ${behaviorHumorLine} Meine Empfehlungen bleiben exakt in dieser Erzählwelt und liefern dir passenden Nachschub ohne Stilbruch.${zeroStarJoke}`;
    } else if (['time_multiverse', 'ai_cyber_tech', 'space_cosmos'].includes(leadClusterId)) {
      duckSummaryBody = `Dein Sehverlauf verrät eine leichte Allergie gegen die simple Gegenwart – bei ${anchorText} dreht sich alles um ${topThemesText}. ${behaviorHumorLine} Bevor du selbst das Raum-Zeit-Kontinuum verbiegst, habe ich dir stimmigen Nachschub voller Paradoxien und ferner Welten herausgesucht.${zeroStarJoke}`;
    } else if (
      ['family_generations', 'romance_relationships', 'history_era', 'identity_new_start', 'power_politics_law', 'friendship_coming_of_age', 'culinary_craft_ambition'].includes(
        leadClusterId
      )
    ) {
      duckSummaryBody = `Ich habe deinen Sehverlauf seziert und stelle fest: Je verstrickter die Lage bei ${anchorText}, desto besser – vor allem ${topThemesText} haben es dir angetan. ${behaviorHumorLine} Hier kommt dein nächster Vorrat an stimmigen Geschichten in genau dieser Epoche und Tonalität.${zeroStarJoke}`;
    } else if (['satire_everyday_comedy', 'heist_con', 'sports_ambition', 'arts_music_passion', 'nature_wildlife_discovery'].includes(leadClusterId)) {
      duckSummaryBody = `Die Analyse deines Sehverlaufs zeigt eine bemerkenswerte Schwäche für ${topThemesText} – genau wie bei ${anchorText}. ${behaviorHumorLine} Damit auf der Couch kein falscher Stilbruch einzieht, greifen meine Empfehlungen genau diesen Erzählton direkt auf.${zeroStarJoke}`;
    } else {
      duckSummaryBody = `Ich habe dein Sehverhalten einmal komplett unter die Lupe genommen: Bei ${anchorText} hängen deine Vorlieben deutlich an ${topThemesText}. ${behaviorHumorLine} Passend dazu warten hier Empfehlungen auf dich, die genau diese Handlungsfäden und Erzählwelten stimmig weiterspinnen.${zeroStarJoke}`;
    }
  }

  const duckSummary = applyDuckSummaryOpeningWord(duckSummaryBody, openingWord);

  return {
    recommendation: {
      duckSummary,
      topGenres,
      source: 'nas-analyzer',
      generatedAt: new Date().toISOString(),
      analysis: {
        watchedTitlesCount: watchedItems.length,
        completedTitlesCount,
        inProgressSeriesCount,
        totalWatchHours,
        watchlistCount: watchlistItems.length,
        savedCollectionsCount,
        recentWatchedTitles,
        topMoods,
        topCreatorsOrCast,
        recentSearchInterests: recentSearchQueries.slice(0, 3),
        viewingPattern,
        preferredTimeWindow,
        analysisHeadline,
        ratedTitlesCount,
        threeStarFavorites: threeStarFavorites.slice(0, 5),
        zeroStarExcluded: zeroStarExcluded.slice(0, 5),
        narrativeThemes,
        contentProfileSummary,
        watchedContentInsights,
      },
      items: scored.map((s) => ({
        mediaId: s.item.id,
        reason: s.reason,
        score: s.score,
        matchedSignals: s.matchedSignals,
        ...(s.matchedThemes.length > 0 ? { matchedThemes: s.matchedThemes } : {}),
        ...(s.matchedReferenceTitles.length > 0
          ? { matchedReferenceTitles: s.matchedReferenceTitles }
          : {}),
      })),
    },
    allScored,
    candidatePool,
    topMoods,
    topCreatorsOrCast,
    preferredTimeWindow,
    viewingPattern,
    analysisHeadline,
    totalWatchHours,
    completedTitlesCount,
    inProgressSeriesCount,
    ratedTitlesCount,
    threeStarFavorites,
    zeroStarExcluded,
    zeroStarMediaIds,
    narrativeThemes,
    contentProfileSummary,
    watchedContentInsights,
    watchedItemClustersById,
    watchedProfilesByTitle,
    candidateProfileById,
    abandonedTitles,
    bingedTitles,
  };
}
