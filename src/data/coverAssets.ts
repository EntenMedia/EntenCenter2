import marcenteDuckMascot from '../assets/images/marcente_duck_mascot_1794527516120.jpg';
import assistantDuckAvatar from '../assets/images/assistant_duck_avatar.jpg';
import posterDarkMatter from '../assets/images/poster_dark_matter_1794527516073.jpg';
import posterNordicCrime from '../assets/images/poster_nordic_crime_1794527516622.jpg';
import posterCyberBerlin from '../assets/images/poster_cyber_berlin_1794527516776.jpg';
import posterAlpineDoc from '../assets/images/poster_alpine_doc_1794527516517.jpg';
import stillSchattenwald from '../assets/images/still_schattenwald_forest_1794572323679.jpg';
import stillNordsee from '../assets/images/still_nordsee_lighthouse_1794572324833.jpg';
import stillFrankfurt from '../assets/images/still_frankfurt_datacenter_1794572325110.jpg';
import stillGrenzgrat from '../assets/images/still_grenzgrat_glacier_1794572325959.jpg';
import stillElbe from '../assets/images/still_elbe_harbor_1794572326134.jpg';
import coverNasBilder from '../assets/images/cover_nas_bilder_1794644219299.jpg';
import coverNasMusik from '../assets/images/cover_nas_musik_1794644219223.jpg';
import coverNasVideo from '../assets/images/cover_nas_video_1794644220724.jpg';
import coverNasSonstiges from '../assets/images/cover_nas_sonstiges_1794644220792.jpg';

export const LEGACY_DEFAULT_ASSISTANT_AVATAR_URL = '/assets/aistudio/1794819246328_b3d504db.jpg';
export const DEFAULT_ASSISTANT_AVATAR_URL = assistantDuckAvatar;

export function resolveAssistantAvatarSrc(rawUrl?: string | null): string {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (
    !trimmed ||
    trimmed === LEGACY_DEFAULT_ASSISTANT_AVATAR_URL ||
    trimmed === '/assets/assistant_duck_avatar.jpg' ||
    trimmed.endsWith('/assets/aistudio/1794819246328_b3d504db.jpg')
  ) {
    return DEFAULT_ASSISTANT_AVATAR_URL;
  }
  return trimmed;
}

export const MARCENTE_ASSETS = {
  duckMascot: marcenteDuckMascot,
  assistantAvatar: DEFAULT_ASSISTANT_AVATAR_URL,
  posterDarkMatter,
  posterNordicCrime,
  posterCyberBerlin,
  posterAlpineDoc,
  stillSchattenwald,
  stillNordsee,
  stillFrankfurt,
  stillGrenzgrat,
  stillElbe,
  coverNasBilder,
  coverNasMusik,
  coverNasVideo,
  coverNasSonstiges,
} as const;
