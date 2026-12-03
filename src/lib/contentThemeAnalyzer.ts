import {
  type DuckRecommendationData,
  type DuckWatchedContentInsight,
  type MediaStarRating,
  getStarRatingWeightMultiplier,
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
      /polizei|kripo|lka|bka/i,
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
      /korruption|erpressung|verrat|maulwurf|schattenmacht/i,
      /kartell|syndikat|mafia|drahtzieher/i,
      /(?:^|[^a-zäöüß])(conspiracy|espionage|spy|cover-up|betrayal|syndicate|cartel)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'time_multiverse',
    label: 'Zeitreise & alternative Realitäten',
    shortLabel: 'Zeitreise & Realitäten',
    patterns: [
      /zeitreis|zeitschleife|zeitsprung|zeitportal|paradox/i,
      /parallelwelt|multiversum|dimension|alternative\s+realität/i,
      /vergangenheit\s+veränder|zukunft\s+rett/i,
      /(?:^|[^a-zäöüß])(time\s*travel|time\s*loop|multiverse|parallel\s*world|alternate\s*reality)(?:[^a-zäöüß]|$)/i,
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
      /virtual\s+reality|simulation|matrix|bewusstsein|überwachung|hacker|cyber/i,
      /(?:^|[^a-zäöüß])(artificial\s+intelligence|cyberpunk|android|simulation|surveillance)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'space_cosmos',
    label: 'Weltraum, Kosmos & Expedition',
    shortLabel: 'Weltraum & Expedition',
    patterns: [
      /weltraum|raumschiff|astronaut|kosmos|galaxie|orbit/i,
      /planet|marsmission|mondbasis|kolonie|sternensystem/i,
      /außerirdisch|alien|lichtjahr|wurmloch/i,
      /(?:^|[^a-zäöüß])(spacecraft|galaxy|astronaut|interstellar|extraterrestrial|cosmos)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'survival_crisis',
    label: 'Überleben & Ausnahmezustand',
    shortLabel: 'Überleben & Krise',
    patterns: [
      /überleb|überlebenskampf|ums\s+nackte/i,
      /katastrophe|apokalypse|endzeit|postapokalypt|zivilisation/i,
      /pandemie|seuche|quarantäne|ausbruch/i,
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
      /abstammung|erbe|erbschaft|verstoß|entfremd|rückkehr\s+in\s+die\s+heimat/i,
      /(vater|mutter|tochter|sohn|geschwister|bruder|schwester).{0,32}(geheimnis|konflikt|vergangenheit|suche|verlust)/i,
      /(?:^|[^a-zäöüß])(family\s+secret|generational|estranged|inheritance|patriarch|matriarch)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'psychology_trauma',
    label: 'Psychologische Abgründe & Trauma',
    shortLabel: 'Psyche & Abgründe',
    patterns: [
      /trauma|paranoia|wahnsinn|besessenheit|albtraum|halluzination/i,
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
      /insel|küste|nordsee|ostsee|leuchtturm|hafenstadt|fjord|meer/i,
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
      /berlin|london|new\s+york|tokyo|chicago|paris|hamburg/i,
      /nachtleben|straßengang|viertel|milieu|gangster/i,
      /(?:^|[^a-zäöüß])(underworld|metropolis|gangster|smuggl|drug\s+trade)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'power_politics_law',
    label: 'Machtkampf, Politik & Justiz',
    shortLabel: 'Macht, Politik & Justiz',
    patterns: [
      /machtkampf|politik|regierung|präsident|kanzler|senat|parlament/i,
      /gericht|anwalt|anwältin|prozess|urteil|geschworene|staatsanwalt|justiz/i,
      /skandal|dynastie|imperium|wahlkampf|konzernmacht/i,
      /(?:^|[^a-zäöüß])(courtroom|trial|politics|government|power\s+struggle|dynasty|prosecutor)(?:[^a-zäöüß]|$)/i,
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
      /jahrhundert|mittelalter|antike|viktorianisch|renaissance/i,
      /weltkrieg|nachkriegszeit|kalte[rn]?\s+krieg|mauerfall|(?:^|[^a-zäöüß])ddr(?:[^a-zäöüß]|$)/i,
      /königreich|kaiser|monarchie|revolution|historisch/i,
      /(?:^|[^a-zäöüß])(world\s+war|medieval|victorian|historical|cold\s+war|kingdom|empire)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'supernatural_mystery',
    label: 'Übernatürliche Phänomene & Rätsel',
    shortLabel: 'Mysterium & Übernatürliches',
    patterns: [
      /übernatürlich|spuk|fluch|dämon|okkult|ritual|mythos|legende/i,
      /rätselhaft|mysteriös|phänomen|prophezeiung|unheimlich|schattenwesen/i,
      /(?:^|[^a-zäöüß])(supernatural|curse|occult|haunting|myth|prophecy|paranormal)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'nature_wildlife_discovery',
    label: 'Natur, Tierwelt & Entdeckung',
    shortLabel: 'Natur & Entdeckung',
    patterns: [
      /tierwelt|wildtiere|regenwald|gletscher|tiefsee|ozean|ökosystem/i,
      /naturschutz|arktis|antarktis|wüste|gebirge|expedition|dokumentation/i,
      /(?:^|[^a-zäöüß])(wildlife|ocean|glacier|rainforest|ecosystem|expedition|wilderness)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'arts_music_passion',
    label: 'Kunst, Musik & kreative Leidenschaft',
    shortLabel: 'Kunst & Musik',
    patterns: [
      /musiker|komponist|sänger|orchester|konzert|theater|bühne/i,
      /schriftsteller|autorin|maler|gemälde|filmemacher|künstlerin|atelier/i,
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
      /satire|skurril|schräg|büroalltag|missverständnis|chaos|turbulent/i,
      /nachbar|hochzeit|urlaub|pleite|ironisch|schwarzer\s+humor|grotesk/i,
      /(?:^|[^a-zäöüß])(satire|quirky|absurd|workplace|misunderstanding|dark\s+comedy|chaos)(?:[^a-zäöüß]|$)/i,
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
    id: 'identity_new_start',
    label: 'Identität, Neuanfang & Selbstfindung',
    shortLabel: 'Identität & Neuanfang',
    patterns: [
      /neuanfang|selbstfindung|identität|auswander|zweite\s+chance|lebenskrise/i,
      /fremde\s+stadt|umzug|aussteiger|vergangenheit\s+hinter\s+sich/i,
      /(?:^|[^a-zäöüß])(fresh\s+start|self-discovery|identity|second\s+chance|reinvent)(?:[^a-zäöüß]|$)/i,
    ],
  },
  {
    id: 'romance_relationships',
    label: 'Liebe, Beziehung & emotionale Konflikte',
    shortLabel: 'Liebe & Beziehungen',
    patterns: [
      /liebesgeschichte|romanze|affäre|herzschmerz|sehnsucht|dreiecksbeziehung/i,
      /beziehungskrise|trennung|verliebt|große\s+liebe|ehekrise/i,
      /(?:^|[^a-zäöüß])(romance|affair|heartbreak|longing|love\s+triangle|relationship)(?:[^a-zäöüß]|$)/i,
    ],
  },
];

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
  'erfahren', 'erfährt', 'erhält', 'erleben', 'erlebt', 'erreicht', 'erste', 'ersten', 'erstes',
  'erzählt', 'etwas', 'euch', 'euer', 'fast', 'film', 'filme', 'findet', 'finden', 'folge',
  'folgen', 'führt', 'führen', 'für', 'ganz', 'ganze', 'ganzen', 'geben', 'gegen', 'geht',
  'gehen', 'gelingt', 'gemeinsam', 'genau', 'gerät', 'geraten', 'geschichte', 'geschichten',
  'gibt', 'glaubt', 'gleichzeitig', 'groß', 'große', 'großen', 'großer', 'großes', 'habe',
  'haben', 'hält', 'halten', 'handelt', 'hatte', 'hatten', 'heute', 'hier', 'hilft', 'helfen',
  'hinter', 'hinweg', 'hoch', 'ihm', 'ihn', 'ihnen', 'ihr', 'ihre', 'ihrem', 'ihren', 'ihrer',
  'ihres', 'immer', 'indem', 'innerhalb', 'inzwischen', 'irgendwann', 'jahre', 'jahren',
  'jahr', 'jeder', 'jedes', 'jedoch', 'jemand', 'jenseits', 'jetzt', 'junge', 'jungen',
  'junger', 'junges', 'kämpft', 'kämpfen', 'kann', 'kaum', 'kein', 'keine', 'keinen', 'keiner',
  'kleine', 'kleinen', 'kleiner', 'kommt', 'kommen', 'können', 'konnte', 'konnten', 'kurz',
  'kurze', 'lang', 'lange', 'langen', 'längst', 'lässt', 'lassen', 'leben', 'lebt', 'lebte',
  'letzte', 'letzten', 'letzter', 'leute', 'liegt', 'machen', 'macht', 'machte', 'mann',
  'männer', 'frau', 'frauen', 'mehr', 'mehrere', 'mein', 'meine', 'meisten', 'mensch',
  'menschen', 'mitten', 'möglich', 'moment', 'muss', 'müssen', 'musste', 'nach', 'nachdem',
  'nächste', 'nächsten', 'nämlich', 'natürlich', 'nehmen', 'nimmt', 'neue', 'neuen', 'neuer',
  'neues', 'nicht', 'nichts', 'nie', 'niemals', 'niemand', 'noch', 'nun', 'nur', 'obwohl',
  'oder', 'ohne', 'personen', 'plötzlich', 'punkt', 'recht', 'richtig', 'rolle', 'rund',
  'sagen', 'sagt', 'schafft', 'schaffen', 'scheint', 'scheinen', 'schließlich', 'schnell',
  'schon', 'sehr', 'sein', 'seine', 'seinem', 'seinen', 'seiner', 'seines', 'seit', 'seite',
  'selbst', 'serie', 'serien', 'sich', 'sicher', 'sieht', 'sehen', 'sind', 'sobald', 'sodass',
  'sofort', 'sogar', 'soll', 'sollen', 'sollte', 'sollten', 'somit', 'sondern', 'sonst',
  'sowie', 'später', 'spielt', 'spielen', 'spur', 'spuren', 'staffel', 'staffeln', 'stark',
  'starke', 'stehen', 'steht', 'stellt', 'stellen', 'stößt', 'stoßen', 'sucht', 'suchen',
  'tage', 'tagen', 'tatsächlich', 'teil', 'tief', 'tiefe', 'trifft', 'treffen', 'trotz',
  'trotzdem', 'über', 'überall', 'überraschend', 'umso', 'unbekannt', 'unbekannte', 'unter',
  'unterwegs', 'verändert', 'verändern', 'verbindet', 'verfolgt', 'verfolgen', 'vergangen',
  'verliert', 'verlieren', 'versucht', 'versuchen', 'viele', 'vielen', 'vieles', 'völlig',
  'vom', 'von', 'vor', 'vorbei', 'während', 'wahrheit', 'wann', 'waren', 'warum', 'weder',
  'wege', 'wegen', 'weil', 'weise', 'weit', 'weiter', 'weitere', 'weiteren', 'weiterhin',
  'welche', 'welcher', 'welches', 'welt', 'welten', 'wenig', 'wenige', 'weniger', 'wenn',
  'werden', 'wichtig', 'wichtige', 'wieder', 'will', 'wird', 'wirklich', 'wissen', 'wobei',
  'wohl', 'wollen', 'wollte', 'wollten', 'wurde', 'wurden', 'zahlreiche', 'zeigt', 'zeigen',
  'zeit', 'ziehen', 'zieht', 'ziel', 'ziemlich', 'zuerst', 'zugleich', 'zukunft', 'zunächst',
  'zurück', 'zusammen', 'zwar', 'zwei', 'zwischen',
  // English stopwords
  'that', 'with', 'this', 'from', 'into', 'when', 'where', 'their', 'about', 'after',
  'before', 'series', 'story', 'movie', 'season', 'episode', 'while', 'which', 'would',
  'could', 'should', 'there', 'these', 'those', 'through', 'between', 'under', 'over',
  'being', 'other', 'every', 'must', 'finds', 'discover', 'discovers', 'forced', 'begins',
  'becomes', 'tries', 'young', 'world', 'life', 'lives', 'back', 'must', 'only', 'also',
  'more', 'most', 'some', 'such', 'than', 'them', 'then', 'they', 'very', 'what', 'will',
  'your', 'have', 'been', 'were',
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

  // Versuche bis zum Ende des ersten Satzes zu schneiden, falls sinnvoll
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
  lastWatchedAt?: string | null;
  watchedWithoutDate?: boolean;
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
}

export interface ContentRecommendationInput {
  watchedItems: ContentWatchedItemInput[];
  catalogItems: ContentCatalogItemInput[];
  watchlistItems?: ContentCatalogItemInput[];
  collectionItems?: ContentCatalogItemInput[];
  recentSearchQueries?: string[];
  activityHours?: number[];
  savedCollectionsCount?: number;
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

export function buildContentAwareRecommendations(
  input: ContentRecommendationInput
): ContentRecommendationBuildResult {
  const {
    watchedItems,
    catalogItems,
    watchlistItems = [],
    collectionItems = [],
    recentSearchQueries = [],
    activityHours = [],
    savedCollectionsCount = 0,
  } = input;

  const genreWeights = new Map<string, number>();
  const genreSourceTitle = new Map<string, string>();
  const moodWeights = new Map<string, number>();
  const moodSourceTitle = new Map<string, string>();
  const creatorCastWeights = new Map<string, number>();
  const creatorCastSourceTitle = new Map<string, string>();
  const originWeights = new Map<string, number>();
  const originSourceTitle = new Map<string, string>();

  // Inhaltliche Gewichte: Themen-Cluster + feingranulare Handlungs-Stämme
  const clusterWeights = new Map<string, number>();
  const clusterLabelById = new Map<string, string>();
  const clusterShortLabelById = new Map<string, string>();
  const clusterSourceTitles = new Map<string, Array<{ title: string; weight: number; starRating: MediaStarRating | null }>>();

  const synopsisTokenWeights = new Map<string, number>();
  const synopsisTokenLabel = new Map<string, string>();
  const synopsisTokenDocFreq = new Map<string, number>();
  const synopsisTokenSourceTitle = new Map<string, string>();

  const dislikedClusterHits = new Map<string, number>();
  const dislikedGenreHits = new Map<string, number>();
  const dislikedMoodHits = new Map<string, number>();
  const dislikedSynopsisTokens = new Set<string>();
  const zeroStarMediaIds = new Set<string>();
  const zeroStarExcluded: string[] = [];
  const threeStarFavorites: string[] = [];
  let ratedTitlesCount = 0;

  let totalWatchMinutes = 0;
  let completedTitlesCount = 0;
  let inProgressSeriesCount = 0;
  let seriesWatchScore = 0;
  let movieWatchScore = 0;

  const watchedItemClustersById = new Map<string, string[]>();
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

    totalWatchMinutes += w.engagementMinutes;
    const baseWeight = w.engagementMinutes * w.recencyMultiplier * w.completionFactor;
    const weight = Math.round(baseWeight * ratingMultiplier);

    const combinedContentText = [
      w.title,
      w.synopsis,
      ...(w.episodeTexts ?? []),
    ]
      .filter(Boolean)
      .join(' ');
    const synopsisOnlyText = [w.synopsis, ...(w.episodeTexts ?? [])]
      .filter(Boolean)
      .join(' ');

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
      continue;
    }

    if (w.kind === 'series') seriesWatchScore += weight;
    else movieWatchScore += weight;

    for (const c of itemClusters) {
      const cWeight = Math.round(weight * (1 + Math.min(2, c.hits - 1) * 0.25));
      clusterWeights.set(c.id, (clusterWeights.get(c.id) ?? 0) + cWeight);
      clusterLabelById.set(c.id, c.label);
      clusterShortLabelById.set(c.id, c.shortLabel);
      const list = clusterSourceTitles.get(c.id) ?? [];
      if (!list.some((entry) => entry.title === w.title)) {
        list.push({ title: w.title, weight: cWeight, starRating: w.starRating });
        clusterSourceTitles.set(c.id, list);
      }
    }

    for (const { stem, displayLabel } of itemTokens) {
      const tokWeight = Math.round(weight * 0.65);
      synopsisTokenWeights.set(stem, (synopsisTokenWeights.get(stem) ?? 0) + tokWeight);
      synopsisTokenDocFreq.set(stem, (synopsisTokenDocFreq.get(stem) ?? 0) + 1);
      if (!synopsisTokenLabel.has(stem)) {
        synopsisTokenLabel.set(stem, displayLabel);
      }
      if (w.starRating === 3 || !synopsisTokenSourceTitle.has(stem)) {
        synopsisTokenSourceTitle.set(stem, w.title);
      }
    }

    if (originSignal) {
      originWeights.set(originSignal, (originWeights.get(originSignal) ?? 0) + Math.round(weight * 0.5));
      if (w.starRating === 3 || !originSourceTitle.has(originSignal)) {
        originSourceTitle.set(originSignal, w.title);
      }
    }

    for (const token of splitGenres(w.genre)) {
      genreWeights.set(token, (genreWeights.get(token) ?? 0) + Math.round(weight * 0.65));
      if (w.starRating === 3 || !genreSourceTitle.has(token)) {
        genreSourceTitle.set(token, w.title);
      }
    }

    for (const mood of w.moodTags ?? []) {
      moodWeights.set(mood, (moodWeights.get(mood) ?? 0) + Math.round(weight * 0.75));
      if (w.starRating === 3 || !moodSourceTitle.has(mood)) {
        moodSourceTitle.set(mood, w.title);
      }
    }

    const people = [
      ...(w.cast ?? []),
      ...(w.director ? [w.director] : []),
      ...(w.studio ? [w.studio] : []),
    ];
    for (const p of people) {
      creatorCastWeights.set(p, (creatorCastWeights.get(p) ?? 0) + Math.round(weight * 0.65));
      if (w.starRating === 3 || !creatorCastSourceTitle.has(p)) {
        creatorCastSourceTitle.set(p, w.title);
      }
    }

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
        sortWeight: weight + (w.starRating === 3 ? 400 : 0) + (itemClusters.length > 0 ? 120 : 0),
      });
    }
  }

  // Merkliste & Sammlungen inhaltlich leicht einfließen lassen
  for (const wl of watchlistItems) {
    if (zeroStarMediaIds.has(wl.id)) continue;
    const combinedText = `${wl.title} ${wl.synopsis}`;
    for (const c of extractNarrativeClusters(combinedText)) {
      clusterWeights.set(c.id, (clusterWeights.get(c.id) ?? 0) + 55);
      clusterLabelById.set(c.id, c.label);
      clusterShortLabelById.set(c.id, c.shortLabel);
    }
    for (const { stem, displayLabel } of extractContentTokensWithLabels(combinedText)) {
      synopsisTokenWeights.set(stem, (synopsisTokenWeights.get(stem) ?? 0) + 30);
      if (!synopsisTokenLabel.has(stem)) synopsisTokenLabel.set(stem, displayLabel);
    }
    for (const token of splitGenres(wl.genre)) {
      genreWeights.set(token, (genreWeights.get(token) ?? 0) + 40);
      if (!genreSourceTitle.has(token)) genreSourceTitle.set(token, `${wl.title} (Merkliste)`);
    }
    for (const mood of wl.moodTags ?? []) {
      moodWeights.set(mood, (moodWeights.get(mood) ?? 0) + 45);
      if (!moodSourceTitle.has(mood)) moodSourceTitle.set(mood, wl.title);
    }
    for (const p of [...(wl.cast ?? []), ...(wl.director ? [wl.director] : []), ...(wl.studio ? [wl.studio] : [])]) {
      creatorCastWeights.set(p, (creatorCastWeights.get(p) ?? 0) + 35);
      if (!creatorCastSourceTitle.has(p)) creatorCastSourceTitle.set(p, wl.title);
    }
  }

  for (const colItem of collectionItems) {
    if (zeroStarMediaIds.has(colItem.id)) continue;
    for (const c of extractNarrativeClusters(`${colItem.title} ${colItem.synopsis}`)) {
      clusterWeights.set(c.id, (clusterWeights.get(c.id) ?? 0) + 40);
      clusterLabelById.set(c.id, c.label);
      clusterShortLabelById.set(c.id, c.shortLabel);
    }
    for (const token of splitGenres(colItem.genre)) {
      genreWeights.set(token, (genreWeights.get(token) ?? 0) + 28);
    }
    for (const mood of colItem.moodTags ?? []) {
      moodWeights.set(mood, (moodWeights.get(mood) ?? 0) + 30);
    }
  }

  // Dokumentfrequenz für Katalog berechnen (seltene Inhaltsbegriffe stärker gewichten)
  const catalogTokenDocFreq = new Map<string, number>();
  for (const cItem of catalogItems) {
    const tokens = extractContentTokensWithLabels(cItem.synopsis);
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

  const sortedClusters = Array.from(clusterWeights.entries())
    .sort((a, b) => b[1] - a[1]);

  const topNarrativeClusterLabels = sortedClusters
    .slice(0, 4)
    .map(([id]) => clusterLabelById.get(id) ?? id);

  const fallbackTokenThemes = Array.from(synopsisTokenWeights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([stem]) => synopsisTokenLabel.get(stem) ?? stem);

  // Kombiniere übergeordnete Erzählmotive mit markanten spezifischen Inhaltsmotiven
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

  const recentWatchedTitles = watchedItems.slice(0, 4).map((w) => w.title);
  const preferredTimeWindow = describePreferredTimeWindow(
    activityHours,
    watchedItems.some((w) => Boolean(w.watchedWithoutDate))
  );

  let viewingPattern = 'Ausgewogener Film- & Serien-Mix';
  if (watchedItems.length === 0 && watchlistItems.length === 0) {
    viewingPattern = 'Einstiegsprofil · Katalog-Entdeckung';
  } else if (seriesWatchScore > movieWatchScore * 1.45) {
    viewingPattern =
      inProgressSeriesCount >= 2
        ? 'Serien-Marathon mit aktiven Staffeln'
        : 'Klarer Serien-Fokus';
  } else if (movieWatchScore > seriesWatchScore * 1.35) {
    viewingPattern = 'Spielfilm- & Doku-Fokus';
  }

  const totalWatchHours = Math.round((totalWatchMinutes / 60) * 10) / 10;
  const analysisHeadline =
    watchedItems.length > 0
      ? `${watchedItems.length} geschaute Titel (${totalWatchHours} Std.)${
          ratedTitlesCount > 0 ? ` · ${ratedTitlesCount} bewertet` : ''
        } · ${viewingPattern}`
      : `Merkliste (${watchlistItems.length}) & Aktivität ausgewertet`;

  // Kandidaten inhalts- und themenzentriert bewerten
  const allScored: ContentScoredEntry[] = catalogItems
    .filter((item) => item.kind === 'movie' || item.kind === 'series')
    .map((item) => {
      let score = 0;
      const matchedSignals: string[] = [];
      const matchedThemes: string[] = [];
      const matchedReferenceTitlesSet = new Set<string>();
      let primaryReferenceTitle: string | null = null;
      let primaryReferenceClusterLabel: string | null = null;

      const candidateText = [
        item.title,
        item.synopsis,
        ...(item.episodeTexts ?? []),
      ]
        .filter(Boolean)
        .join(' ');
      const candidateSynopsisOnly = [item.synopsis, ...(item.episodeTexts ?? [])]
        .filter(Boolean)
        .join(' ');
      const candidateClusters = extractNarrativeClusters(candidateText);
      const candidateTokens = extractContentTokensWithLabels(candidateSynopsisOnly);

      // 1. Höchste Priorität: Inhaltliche Themen-Cluster (Handlungsmotive, Konflikte, Setting)
      let clusterScore = 0;
      let dislikedClusterOverlap = 0;
      for (const c of candidateClusters) {
        const cw = clusterWeights.get(c.id) ?? 0;
        if (cw > 0) {
          clusterScore += Math.min(58, Math.round(cw / 14) + 18 + (c.hits > 1 ? 8 : 0));
          matchedThemes.push(c.label);
          const sources = (clusterSourceTitles.get(c.id) ?? [])
            .filter((s) => s.title !== item.title)
            .sort((a, b) => b.weight - a.weight);
          for (const src of sources.slice(0, 2)) {
            matchedReferenceTitlesSet.add(src.title);
            if (!primaryReferenceTitle) {
              primaryReferenceTitle = src.title;
              primaryReferenceClusterLabel = c.shortLabel;
            }
          }
        } else if ((dislikedClusterHits.get(c.id) ?? 0) > 0) {
          dislikedClusterOverlap += 1;
        }
      }
      const cappedClusterScore = Math.min(138, clusterScore);
      score += cappedClusterScore;
      if (matchedThemes.length > 0) {
        matchedSignals.push(`Inhaltsthema: ${matchedThemes.slice(0, 2).join(' & ')}`);
      }
      if (dislikedClusterOverlap > 0 && matchedThemes.length === 0) {
        score -= Math.min(48, dislikedClusterOverlap * 24);
      }

      // 2. Spezifische Handlungsbegriffe / Inhalts-Stämme mit Seltenheits-Gewichtung (TF-IDF-nah)
      const matchedTokens = candidateTokens
        .map(({ stem, displayLabel }) => {
          const baseW = synopsisTokenWeights.get(stem) ?? 0;
          if (baseW <= 0) return null;
          const catFreq = Math.max(1, catalogTokenDocFreq.get(stem) ?? 1);
          const rarityBoost = catFreq <= 2 ? 1.45 : catFreq <= 5 ? 1.15 : 0.8;
          return {
            stem,
            label: synopsisTokenLabel.get(stem) ?? displayLabel,
            w: baseW * rarityBoost,
          };
        })
        .filter((e): e is { stem: string; label: string; w: number } => e !== null)
        .sort((a, b) => b.w - a.w);

      if (matchedTokens.length > 0) {
        const tokSum = matchedTokens.reduce((sum, e) => sum + e.w, 0);
        score += Math.min(82, Math.round(tokSum / 14) + matchedTokens.length * 7);
        const topTokRef = synopsisTokenSourceTitle.get(matchedTokens[0].stem);
        if (topTokRef && topTokRef !== item.title) {
          matchedReferenceTitlesSet.add(topTokRef);
          if (!primaryReferenceTitle) primaryReferenceTitle = topTokRef;
        }
        if (matchedThemes.length === 0) {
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
      if (dislikedTokCount >= 2 && matchedTokens.length === 0 && matchedThemes.length === 0) {
        score -= Math.min(42, dislikedTokCount * 11);
      }

      // 3. Kultureller / regionaler Erzählraum & Setting
      const itemOrigin = inferOriginRegionSignal(item.productionCountry, candidateText);
      if (itemOrigin && (originWeights.get(itemOrigin) ?? 0) > 0) {
        score += 18;
        const originRef = originSourceTitle.get(itemOrigin);
        if (originRef && originRef !== item.title) {
          matchedReferenceTitlesSet.add(originRef);
        }
      }

      // 4. Stimmung & Erzählton
      let moodHitCount = 0;
      const matchedMoodLabels: string[] = [];
      for (const mood of item.moodTags ?? []) {
        const mw = moodWeights.get(mood) ?? 0;
        if (mw > 0) {
          moodHitCount += 1;
          matchedMoodLabels.push(mood);
          const moodSrc = moodSourceTitle.get(mood);
          if (moodSrc && moodSrc !== item.title) {
            matchedReferenceTitlesSet.add(moodSrc);
            if (!primaryReferenceTitle) primaryReferenceTitle = moodSrc;
          }
        } else if ((dislikedMoodHits.get(mood) ?? 0) > 0) {
          score -= 12;
        }
      }
      if (moodHitCount > 0) {
        score += Math.min(44, moodHitCount * 15);
        matchedSignals.push(`Erzählton: ${matchedMoodLabels.slice(0, 2).join(', ')}`);
      }

      // 5. Besetzung, Regie & Studio
      const itemPeople = [
        ...(item.cast ?? []),
        ...(item.director ? [item.director] : []),
        ...(item.studio ? [item.studio] : []),
      ];
      const matchedPeople = itemPeople.filter((p) => (creatorCastWeights.get(p) ?? 0) > 0);
      if (matchedPeople.length > 0) {
        score += Math.min(48, matchedPeople.length * 20);
        const refFromPerson = creatorCastSourceTitle.get(matchedPeople[0]);
        if (refFromPerson && refFromPerson !== item.title) {
          matchedReferenceTitlesSet.add(refFromPerson);
          if (!primaryReferenceTitle) primaryReferenceTitle = refFromPerson;
          matchedSignals.push(`Bekannt aus „${refFromPerson}“`);
        } else {
          matchedSignals.push(`Besetzung/Studio: ${matchedPeople[0]}`);
        }
      }

      // 6. Genre-Unterstützung (bewusst gedeckelt, damit Inhalt & Themen führend bleiben)
      const matchedGenreTokens: string[] = [];
      let genreScore = 0;
      for (const token of splitGenres(item.genre)) {
        const gw = genreWeights.get(token) ?? 0;
        if (gw > 0) {
          genreScore += Math.min(28, Math.round(gw / 16));
          matchedGenreTokens.push(token);
          const srcTitle = genreSourceTitle.get(token);
          if (!primaryReferenceTitle && srcTitle && srcTitle !== item.title) {
            primaryReferenceTitle = srcTitle;
          }
        } else if ((dislikedGenreHits.get(token) ?? 0) > 0) {
          score -= 14;
        }
      }
      score += Math.min(52, genreScore);
      if (matchedGenreTokens.length > 0 && matchedSignals.length < 2) {
        matchedSignals.push(`Genre: ${matchedGenreTokens.slice(0, 2).join(' & ')}`);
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
        score += Math.min(42, matchedQueryTokens.length * 16);
        matchedSignals.push(`Suchinteresse: „${matchedQueryTokens[0]}“`);
      }

      // 8. Sehstatus, Bewertung & Entdeckungspriorität
      if (item.starRating === 0) {
        score -= 350;
      } else if (!item.isWatched) {
        score += 72;
      } else if (item.kind === 'series' && item.totalEpisodes > item.watchedEpisodes) {
        const ongoingBonus = item.starRating === 3 ? 54 : item.starRating === 2 ? 38 : 26;
        score += ongoingBonus;
        matchedSignals.unshift(`Offene Folgen (${item.watchedEpisodes}/${item.totalEpisodes})`);
      } else if (item.isCompleted) {
        score -= item.starRating === 3 ? 95 : 145;
      } else {
        score -= 15;
      }

      if (item.inWatchlist) {
        score += 24;
        matchedSignals.push('Auf deiner Merkliste');
      }
      if (item.isFavorite) {
        score += 18;
      }
      if (item.isMuted) {
        score -= 80;
      }
      if (item.year >= 2024) {
        score += 6;
      }

      const premise = extractContentPremise(item.synopsis, 130);
      const uniqueMatchedThemes = Array.from(new Set(matchedThemes));
      const matchedRefTitles = Array.from(matchedReferenceTitlesSet).slice(0, 2);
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
        ? `Passt inhaltlich zu deinem Katalogprofil (${item.genre}): ${premise}`
        : `Empfehlung aus deinem NAS-Katalog (${item.genre}).`;

      if (item.isWatched && item.kind === 'series' && item.totalEpisodes > item.watchedEpisodes) {
        const ratingPart =
          item.starRating !== null ? `, ${item.starRating}/3★` : '';
        const themePart = themePhrase ? ` · greift ${themePhrase} weiter auf` : '';
        reason = `Weiterschauen (${item.watchedEpisodes}/${item.totalEpisodes} Folgen${ratingPart})${themePart}: ${
          premise || `setzt deinen Serienverlauf passend fort.`
        }`;
      } else if (!item.isWatched && themePhrase && matchedRefTitles.length > 0) {
        const refText = formatGermanTitleList(matchedRefTitles);
        reason = `Thematisch eng verbunden mit ${refText} (${themePhrase}): ${
          premise || `greift genau diese Konflikte und Erzählmotive auf.`
        }`;
      } else if (!item.isWatched && themePhrase) {
        reason = `Greift deine bevorzugten Handlungsthemen (${themePhrase}) auf: ${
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
        reason = `Knüpft an dein Seherlebnis bei „${primaryReferenceTitle}“ an (${
          primaryReferenceClusterLabel ?? matchedGenreTokens.join(' & ')
        }): ${premise || item.genre}`;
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
      };
    })
    .sort((a, b) => b.score - a.score);

  const nonDisliked = allScored.filter((s) => s.starRating !== 0);
  const scoringPool = nonDisliked.length >= 6 ? nonDisliked : allScored;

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

  // Breiter, thematisch vielfältiger Kandidatenpool für KI-Auswahl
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
      : watchedContentInsights.length > 0
        ? watchedContentInsights.slice(0, 2).map((i) => i.title)
        : recentWatchedTitles.slice(0, 2);

  const anchorText =
    anchorTitles.length > 0
      ? formatGermanTitleList(anchorTitles)
      : 'deinem Sehverlauf';

  const topThemesText =
    narrativeThemes.length > 0
      ? narrativeThemes.slice(0, 3).join(', ')
      : topGenres.length > 0
        ? topGenres.join(', ')
        : 'vielseitige Erzählwelten';

  const contentProfileSummary =
    watchedItems.length > 0
      ? narrativeThemes.length > 0
        ? `In deinen geschauten Filmen und Serien – insbesondere bei ${anchorText} – stehen wiederkehrend Themen wie ${topThemesText} im Mittelpunkt${
            topMoods.length > 0 ? `, geprägt von einer ${topMoods.slice(0, 2).join(' und ').toLowerCase()}en Atmosphäre` : ''
          }.`
        : `Deine bisher geschauten Inhalte (${anchorText}) zeigen eine klare Vorliebe für ${
            topGenres.length > 0 ? topGenres.join(', ') : 'abwechslungsreiche Geschichten'
          }${topMoods.length > 0 ? ` mit Fokus auf ${topMoods.slice(0, 2).join(' & ')}` : ''}.`
      : `Noch wenige Wiedergaben im Verlauf – Basis sind deine Merkliste und dein aktueller NAS-Bestand.`;

  const behaviorHumorLine =
    inProgressSeriesCount >= 2 || seriesWatchScore > movieWatchScore * 1.45
      ? 'Serien lässt du offenbar erst wieder los, wenn wirklich das letzte Geheimnis entwirrt ist.'
      : movieWatchScore > seriesWatchScore * 1.35
        ? 'Statt endloser Staffeln bevorzugst du am liebsten kompakte Spielfilm-Eskalationen mit klarem Ende.'
        : 'Du wechselst souverän zwischen süchtig machenden Serien-Schleifen und gezielten Filmabenden.';

  const zeroStarJoke =
    zeroStarExcluded.length > 0
      ? ` (${formatGermanTitleList(zeroStarExcluded.slice(0, 1))} habe ich übrigens diskret verdrängt – versprochen.)`
      : '';

  const leadClusterId = sortedClusters[0]?.[0] ?? '';
  let duckSummary: string;

  if (watchedItems.length === 0) {
    duckSummary =
      'Quak! Dein Sehverlauf glänzt noch durch verdächtige Unschuld – aber deine Merkliste und dein NAS-Katalog geben schon genug Hinweise her. Hier sind meine ersten thematisch passenden Treffer zum Reinschnuppern.';
  } else if (
    ['investigation_crime', 'conspiracy_espionage', 'psychology_trauma', 'revenge_vigilante', 'survival_crisis', 'supernatural_mystery', 'war_military_mission'].includes(
      leadClusterId
    )
  ) {
    duckSummary = `Quak! Nach einem gründlichen Blick in deinen Sehverlauf steht fest: Friedliche Wohlfühlwelt war gestern – bei ${anchorText} zieht es dich magisch zu ${topThemesText}. ${behaviorHumorLine} Meine Empfehlungen liefern dir genau den nächsten Schub an Abgründen, Geheimnissen und ausgesprochen schlechten Entscheidungen anderer Leute.${zeroStarJoke}`;
  } else if (['time_multiverse', 'ai_cyber_tech', 'space_cosmos'].includes(leadClusterId)) {
    duckSummary = `Quak! Dein Sehverlauf verrät eine leichte Allergie gegen die simple Gegenwart – bei ${anchorText} dreht sich alles um ${topThemesText}. ${behaviorHumorLine} Bevor du selbst das Raum-Zeit-Kontinuum verbiegst, habe ich dir passenden Nachschub voller Paradoxien und ferner Welten herausgesucht.${zeroStarJoke}`;
  } else if (
    ['family_generations', 'romance_relationships', 'history_era', 'identity_new_start', 'power_politics_law', 'friendship_coming_of_age'].includes(
      leadClusterId
    )
  ) {
    duckSummary = `Quak! Ich habe deinen Sehverlauf seziert und stelle fest: Je verstrickter die Lage bei ${anchorText}, desto besser – vor allem ${topThemesText} haben es dir angetan. ${behaviorHumorLine} Hier kommt dein nächster Vorrat an großen Konflikten und Dramen, bei denen man froh ist, nicht selbst mit am Tisch zu sitzen.${zeroStarJoke}`;
  } else if (['satire_everyday_comedy', 'heist_con', 'sports_ambition', 'arts_music_passion', 'nature_wildlife_discovery'].includes(leadClusterId)) {
    duckSummary = `Quak! Die Analyse deines Sehverlaufs zeigt eine bemerkenswerte Schwäche für ${topThemesText} – genau wie bei ${anchorText}. ${behaviorHumorLine} Damit auf der Couch keine falsche Seriosität ausbricht, greifen meine Empfehlungen genau diesen Erzählton und Wortwitz direkt auf.${zeroStarJoke}`;
  } else {
    duckSummary = `Quak! Ich habe dein Sehverhalten einmal komplett unter die Lupe genommen: Bei ${anchorText} hängen deine Vorlieben deutlich an ${topThemesText}. ${behaviorHumorLine} Passend dazu warten hier Empfehlungen auf dich, die genau diese Handlungsfäden und Schauplätze weiterspinnen.${zeroStarJoke}`;
  }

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
  };
}
