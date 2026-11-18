import type {
  FritzNasBrowseItem,
  FritzSidSessionStatus,
  NasConnectionProfile,
  NasProtocolId,
} from '../types/marcente';

/**
 * Pure TypeScript UTF-16LE MD5 Berechnung gemäß offizieller AVM FRITZ!Box Spezifikation
 * für Challenge-Response (`login_sid.lua`).
 */
const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
);

export function md5Bytes(inputBytes: Uint8Array): string {
  const origLenBits = inputBytes.length * 8;
  const withOneLen = inputBytes.length + 1;
  const padZeroLen = (56 - (withOneLen % 64) + 64) % 64;
  const totalLen = withOneLen + padZeroLen + 8;
  const padded = new Uint8Array(totalLen);
  padded.set(inputBytes, 0);
  padded[inputBytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(totalLen - 8, origLenBits >>> 0, true);
  view.setUint32(totalLen - 4, Math.floor(origLenBits / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < totalLen; offset += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i += 1) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
      const shift = MD5_SHIFTS[i];
      const rotated = ((sum << shift) | (sum >>> (32 - shift))) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + rotated) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);

  return Array.from(out)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function encodeUtf16Le(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    bytes[i * 2] = code & 0xff;
    bytes[i * 2 + 1] = (code >>> 8) & 0xff;
  }
  return bytes;
}

export function computeFritzChallengeResponse(challenge: string, password: string): {
  response: string;
  md5Hex: string;
} {
  let sanitizedPassword = '';
  for (let i = 0; i < password.length; i += 1) {
    const code = password.charCodeAt(i);
    sanitizedPassword += code > 255 ? '.' : password[i];
  }
  const combined = `${challenge.trim()}-${sanitizedPassword}`;
  const md5Hex = md5Bytes(encodeUtf16Le(combined));
  return {
    response: `${challenge.trim()}-${md5Hex}`,
    md5Hex,
  };
}

export async function fetchFritzSessionStatus(
  token: string,
  params?: { host?: string; port?: string; useTls?: boolean; username?: string }
): Promise<FritzSidSessionStatus> {
  const qs = new URLSearchParams();
  if (params?.host) qs.set('host', params.host);
  if (params?.port) qs.set('port', params.port);
  if (typeof params?.useTls === 'boolean') qs.set('useTls', String(params.useTls));
  if (params?.username) qs.set('username', params.username);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(`/api/nas/fritz-session/status${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as FritzSidSessionStatus;
}

export async function loginFritzSession(
  token: string,
  payload: {
    host: string;
    port?: string;
    useTls?: boolean;
    username?: string;
    password?: string;
    allowLocalSelfSignedTls?: boolean;
    forceRefresh?: boolean;
  }
): Promise<FritzSidSessionStatus & { ok: boolean; reused?: boolean; error?: string }> {
  const res = await fetch('/api/nas/fritz-session/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as FritzSidSessionStatus & {
    ok: boolean;
    reused?: boolean;
    error?: string;
  };
}

export async function browseFritzNas(
  token: string,
  payload: {
    host: string;
    port?: string;
    useTls?: boolean;
    username?: string;
    password?: string;
    path?: string;
    allowLocalSelfSignedTls?: boolean;
  }
): Promise<{
  ok: boolean;
  sidPreview: string | null;
  path: string;
  items: FritzNasBrowseItem[];
  source: string;
  error?: string;
}> {
  const res = await fetch('/api/nas/fritz-session/browse', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as {
    ok: boolean;
    sidPreview: string | null;
    path: string;
    items: FritzNasBrowseItem[];
    source: string;
    error?: string;
  };
}

export async function logoutFritzSession(
  token: string,
  payload: { host: string; port?: string; useTls?: boolean; username?: string }
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/nas/fritz-session/logout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as { ok: boolean };
}

export async function fetchNasConnectionProfiles(
  token: string
): Promise<{ profiles: NasConnectionProfile[]; error?: string }> {
  const res = await fetch('/api/nas/connection/profiles', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as { profiles: NasConnectionProfile[]; error?: string };
}

export async function saveNasConnectionProfile(
  token: string,
  payload: Partial<NasConnectionProfile> & {
    name: string;
    scope: NasConnectionProfile['scope'];
    protocol: NasProtocolId;
    host: string;
    secret?: string;
  }
): Promise<{ ok?: boolean; profile?: NasConnectionProfile; profiles?: NasConnectionProfile[]; error?: string }> {
  const res = await fetch('/api/nas/connection/profiles', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return (await res.json()) as {
    ok?: boolean;
    profile?: NasConnectionProfile;
    profiles?: NasConnectionProfile[];
    error?: string;
  };
}

export async function activateNasConnectionProfile(
  token: string,
  profileId: string
): Promise<{ ok?: boolean; profile?: NasConnectionProfile; profiles?: NasConnectionProfile[]; error?: string }> {
  const res = await fetch(`/api/nas/connection/profiles/${encodeURIComponent(profileId)}/activate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as {
    ok?: boolean;
    profile?: NasConnectionProfile;
    profiles?: NasConnectionProfile[];
    error?: string;
  };
}

export async function testNasConnectionProfile(
  token: string,
  profileId: string
): Promise<{
  ok: boolean;
  latencyMs?: number;
  resolvedIp?: string;
  scope?: string;
  tlsBypassedForLocalSelfSigned?: boolean;
  message?: string;
  error?: string;
  profile?: NasConnectionProfile;
}> {
  const res = await fetch(`/api/nas/connection/profiles/${encodeURIComponent(profileId)}/test`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as {
    ok: boolean;
    latencyMs?: number;
    resolvedIp?: string;
    scope?: string;
    tlsBypassedForLocalSelfSigned?: boolean;
    message?: string;
    error?: string;
    profile?: NasConnectionProfile;
  };
}

export async function deleteNasConnectionProfile(
  token: string,
  profileId: string
): Promise<{ ok?: boolean; profiles?: NasConnectionProfile[]; error?: string }> {
  const res = await fetch(`/api/nas/connection/profiles/${encodeURIComponent(profileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as {
    ok?: boolean;
    profiles?: NasConnectionProfile[];
    error?: string;
  };
}
