export const GERMAN_PROVIDER_GROUPS = [
  {
    label: 'Streaming & Mediatheken',
    providers: [
      'Netflix',
      'Prime Video',
      'Disney+',
      'Paramount+',
      'Apple TV+',
      'WOW',
      'Max (HBO)',
      'RTL+',
      'Joyn',
      'ARD Mediathek',
      'ZDF Mediathek',
      'ARTE Mediathek',
      'MagentaTV',
      'Crunchyroll',
      'Discovery+',
      'Freevee',
      'Pluto TV',
      'Rakuten TV',
      'MUBI',
      'MGM+',
      'Canal+',
      'DAZN',
      'YouTube',
    ],
  },
  {
    label: 'Öffentlich-Rechtlich',
    providers: [
      'Das Erste',
      'ZDF',
      'ZDFneo',
      'ZDFinfo',
      '3sat',
      'ARTE',
      'ONE',
      'KI.KA',
      'Phoenix',
      'ARD-alpha',
      'tagesschau24',
      'WDR',
      'NDR',
      'BR',
      'MDR',
      'SWR',
      'HR',
      'rbb',
      'SR',
    ],
  },
  {
    label: 'Private TV-Sender',
    providers: [
      'ProSieben',
      'Sat.1',
      'Kabel Eins',
      'Sixx',
      'ProSieben MAXX',
      'SAT.1 Gold',
      'Kabel Eins Doku',
      'RTL',
      'VOX',
      'RTLZWEI',
      'NITRO',
      'SUPER RTL',
      'RTLup',
      'VOXup',
      'DMAX',
      'TLC',
      'Tele 5',
      'Comedy Central',
      'Disney Channel',
      'Nickelodeon',
      'HGTV',
      'WELT',
      'ntv',
      'ServusTV',
      'MTV',
      'Eurosport 1',
      'Sport1',
      'Bibel TV',
    ],
  },
  {
    label: 'Pay-TV',
    providers: [
      'Sky Atlantic',
      'Sky One',
      'Sky Krimi',
      'Sky Crime',
      'Sky Documentaries',
      'Sky Showcase',
      'Sky Replay',
      'Warner TV Serie',
      'Warner TV Comedy',
      'Warner TV Film',
      '13th Street',
      'SYFY',
      'Universal TV',
      'AXN Black',
      'AXN White',
      'Crime + Investigation',
      'Romance TV',
      'Heimatkanal',
      'History',
      'National Geographic',
      'Geo Television',
      'Discovery Channel',
      'Silverline',
      'KinoweltTV',
    ],
  },
] as const;

export type StreamingProviderDE =
  | (typeof GERMAN_PROVIDER_GROUPS)[number]['providers'][number]
  | 'Streaming DE'
  | 'TV Deutschland'
  | (string & {});

export const GERMAN_ALL_PROVIDERS: readonly string[] = GERMAN_PROVIDER_GROUPS.flatMap(
  (group) => [...group.providers]
);

export function mapNetworkToGermanProvider(
  networkName?: string | null,
  isWebChannel = false
): StreamingProviderDE {
  const raw = (networkName ?? '').trim();
  const n = raw.toLowerCase();
  if (!n) return isWebChannel ? 'Streaming DE' : 'TV Deutschland';

  if (n.includes('zdf mediathek') || n.includes('zdfmediathek') || n.includes('zdf streaming')) {
    return 'ZDF Mediathek';
  }
  if (n.includes('zdfneo') || n.includes('zdf neo')) return 'ZDFneo';
  if (n.includes('zdfinfo') || n.includes('zdf info')) return 'ZDFinfo';
  if (n.includes('zdftivi')) return 'ZDF Mediathek';
  if (n === 'zdf' || n.includes('zweites deutsches fernsehen')) {
    return isWebChannel ? 'ZDF Mediathek' : 'ZDF';
  }

  if (n.includes('ard mediathek') || n.includes('ardmediathek')) return 'ARD Mediathek';
  if (n.includes('ard-alpha') || n.includes('ard alpha') || n.includes('br-alpha')) {
    return 'ARD-alpha';
  }
  if (n.includes('tagesschau24')) return 'tagesschau24';
  if (n === 'das erste' || n === 'ard') return isWebChannel ? 'ARD Mediathek' : 'Das Erste';

  if (n.includes('arte mediathek') || n.includes('arte.tv')) return 'ARTE Mediathek';
  if (n === 'arte' || n.includes('arte ')) return isWebChannel ? 'ARTE Mediathek' : 'ARTE';

  if (n.includes('prosieben maxx') || n.includes('pro7 maxx')) return 'ProSieben MAXX';
  if (n.includes('prosieben') || n.includes('pro7') || n.includes('pro 7')) return 'ProSieben';

  if (n.includes('sat.1 gold') || n.includes('sat1 gold')) return 'SAT.1 Gold';
  if (n.includes('sat.1') || n.includes('sat1') || n.includes('sat 1')) return 'Sat.1';

  if (n.includes('kabel eins doku') || n.includes('kabel 1 doku')) return 'Kabel Eins Doku';
  if (n.includes('kabel eins') || n.includes('kabel 1') || n.includes('kabel1')) {
    return 'Kabel Eins';
  }
  if (n.includes('sixx')) return 'Sixx';
  if (n.includes('joyn')) return 'Joyn';

  if (
    n.includes('rtl+') ||
    n.includes('rtl plus') ||
    n.includes('tvnow') ||
    n.includes('tv now')
  ) {
    return 'RTL+';
  }
  if (n.includes('rtlzwei') || n.includes('rtl2') || n.includes('rtl ii') || n.includes('rtl zwei')) {
    return 'RTLZWEI';
  }
  if (n.includes('super rtl') || n.includes('toggo')) return 'SUPER RTL';
  if (n.includes('nitro')) return 'NITRO';
  if (n.includes('rtlup') || n.includes('rtl up') || n.includes('rtlplus')) return 'RTLup';
  if (n.includes('voxup') || n.includes('vox up')) return 'VOXup';
  if (n === 'vox') return 'VOX';
  if (n === 'rtl' || n.includes('rtl television')) return isWebChannel ? 'RTL+' : 'RTL';

  if (n.includes('paramount')) return 'Paramount+';
  if (n.includes('netflix')) return 'Netflix';
  if (n.includes('freevee') || n.includes('imdb tv')) return 'Freevee';
  if (n.includes('amazon') || n.includes('prime')) return 'Prime Video';
  if (n.includes('disney channel')) return 'Disney Channel';
  if (n.includes('disney') || n === 'hulu') return 'Disney+';
  if (n.includes('apple')) return 'Apple TV+';
  if (n.includes('magentatv') || n.includes('magenta tv') || n.includes('telekom')) {
    return 'MagentaTV';
  }
  if (n.includes('crunchyroll') || n.includes('wakanim')) return 'Crunchyroll';
  if (n.includes('discovery+') || n.includes('discovery plus')) return 'Discovery+';
  if (n.includes('discovery channel')) return 'Discovery Channel';
  if (n.includes('pluto')) return 'Pluto TV';
  if (n.includes('rakuten')) return 'Rakuten TV';
  if (n.includes('mubi')) return 'MUBI';
  if (n.includes('mgm') || n.includes('epix')) return 'MGM+';
  if (n.includes('canal+') || n.includes('canal plus')) return 'Canal+';
  if (n.includes('dazn')) return 'DAZN';
  if (n.includes('youtube')) return 'YouTube';

  if (n.includes('sky atlantic')) return 'Sky Atlantic';
  if (n.includes('sky one') || n.includes('sky 1')) return 'Sky One';
  if (n.includes('sky krimi')) return 'Sky Krimi';
  if (n.includes('sky crime')) return 'Sky Crime';
  if (n.includes('sky documentaries')) return 'Sky Documentaries';
  if (n.includes('sky showcase')) return 'Sky Showcase';
  if (n.includes('sky replay')) return 'Sky Replay';
  if (n.includes('wow') || n.includes('sky ticket') || n.includes('sky')) return 'WOW';
  if (n.includes('hbo') || n === 'max' || n.includes('hbo max')) return 'Max (HBO)';

  if (n.includes('warner tv serie') || n.includes('tnt serie')) return 'Warner TV Serie';
  if (n.includes('warner tv comedy') || n.includes('tnt comedy')) return 'Warner TV Comedy';
  if (n.includes('warner tv film') || n.includes('tnt film')) return 'Warner TV Film';
  if (n.includes('13th street')) return '13th Street';
  if (n.includes('syfy')) return 'SYFY';
  if (n.includes('universal tv')) return 'Universal TV';
  if (n.includes('axn white') || n.includes('sony channel')) return 'AXN White';
  if (n.includes('axn')) return 'AXN Black';
  if (n.includes('crime + investigation') || n.includes('crime and investigation')) {
    return 'Crime + Investigation';
  }
  if (n.includes('romance tv')) return 'Romance TV';
  if (n.includes('heimatkanal')) return 'Heimatkanal';
  if (n.includes('history')) return 'History';
  if (n.includes('national geographic')) return 'National Geographic';
  if (n.includes('geo television')) return 'Geo Television';
  if (n.includes('silverline')) return 'Silverline';
  if (n.includes('kinowelt')) return 'KinoweltTV';

  if (n === '3sat') return '3sat';
  if (n === 'one' || n.includes('einsfestival')) return 'ONE';
  if (n === 'kika' || n === 'ki.ka') return 'KI.KA';
  if (n === 'phoenix') return 'Phoenix';
  if (n === 'wdr' || n.startsWith('wdr ')) return 'WDR';
  if (n === 'ndr' || n.startsWith('ndr ')) return 'NDR';
  if (n === 'br' || n.includes('bayerisches fernsehen')) return 'BR';
  if (n === 'mdr' || n.startsWith('mdr ')) return 'MDR';
  if (n === 'swr' || n.startsWith('swr ')) return 'SWR';
  if (n === 'hr' || n.includes('hr-fernsehen')) return 'HR';
  if (n === 'rbb' || n.startsWith('rbb ')) return 'rbb';
  if (n === 'sr' || n.startsWith('sr ')) return 'SR';

  if (n === 'dmax') return 'DMAX';
  if (n === 'tlc') return 'TLC';
  if (n.includes('tele 5') || n === 'tele5') return 'Tele 5';
  if (n.includes('comedy central')) return 'Comedy Central';
  if (n.includes('nickelodeon') || n === 'nick') return 'Nickelodeon';
  if (n.includes('hgtv')) return 'HGTV';
  if (n === 'welt' || n === 'n24') return 'WELT';
  if (n === 'n-tv' || n === 'ntv') return 'ntv';
  if (n.includes('servustv') || n.includes('servus tv')) return 'ServusTV';
  if (n === 'mtv') return 'MTV';
  if (n.includes('eurosport')) return 'Eurosport 1';
  if (n.includes('sport1')) return 'Sport1';
  if (n.includes('bibel tv')) return 'Bibel TV';

  return raw;
}
