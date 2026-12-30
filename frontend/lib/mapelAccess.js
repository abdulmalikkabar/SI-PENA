const ROMAN_GRADE = { I: '1', II: '2', III: '3', IV: '4', V: '5', VI: '6' };

export function normalizeKelasAccess(raw) {
  if (raw === null || raw === undefined) return '';
  const orig = String(raw).trim();
  if (!orig || orig === '-') return '';

  const upper = orig.toUpperCase().replace(/\s+/g, ' ');
  if (upper === 'SEMUA' || upper === 'SEMUA KELAS' || upper === 'ALL') return 'SEMUA';

  let s = upper.replace(/^(KELAS|KLS)\.?\s*/i, '');
  s = s.replace(/[-_.]+/g, ' ').replace(/\s+/g, ' ').trim();

  const m = s.match(/^(VI|IV|V|III|II|I|[1-6])(?:\s*([A-Z])(?![A-Z]))?(?:\b|$)/);
  if (!m) return orig.replace(/\s+/g, ' ');

  const grade = ROMAN_GRADE[m[1]] || m[1];
  const rombel = m[2] || '';
  return rombel ? `Kelas ${grade} ${rombel}` : `Kelas ${grade}`;
}

export function expandKelasList(raw) {
  const tokens = Array.isArray(raw)
    ? raw.map(v => String(v ?? '').trim()).filter(Boolean)
    : String(raw || '').split(/[\n,;/|]+/).map(s => s.trim()).filter(Boolean);

  const out = [];
  for (const token of tokens) {
    if (!token || token === '-') continue;
    const upper = token.toUpperCase().replace(/\s+/g, ' ').trim();
    if (upper === 'SEMUA' || upper === 'SEMUA KELAS' || upper === 'ALL') {
      out.push('SEMUA');
      continue;
    }

    const rangeMatch = upper.match(
      /^(?:(?:KELAS|KLS)\.?\s*)?(VI|IV|V|III|II|I|[1-6])\s*([A-Z])?\s*(?:-|S\/D|SD|SAMPAI|HINGGA)\s*(?:(?:KELAS|KLS)\.?\s*)?(VI|IV|V|III|II|I|[1-6])\s*([A-Z])?$/
    );
    if (rangeMatch) {
      const start = Number(ROMAN_GRADE[rangeMatch[1]] || rangeMatch[1]);
      const end = Number(ROMAN_GRADE[rangeMatch[3]] || rangeMatch[3]);
      const rombel = rangeMatch[2] && (!rangeMatch[4] || rangeMatch[2] === rangeMatch[4])
        ? rangeMatch[2]
        : '';
      if (start >= 1 && end <= 6 && start <= end) {
        for (let g = start; g <= end; g += 1) {
          out.push(rombel ? `Kelas ${g} ${rombel}` : `Kelas ${g}`);
        }
        continue;
      }
    }

    const norm = normalizeKelasAccess(token);
    if (norm) out.push(norm);
  }
  return Array.from(new Set(out));
}

export function matchesUserKelas(user, kelasRaw) {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'KEPSEK') return true;
  const target = normalizeKelasAccess(kelasRaw);
  if (!target) return false;

  const list = [
    ...expandKelasList(user.kelasList || []),
    ...(user.waliKelasOf ? [normalizeKelasAccess(user.waliKelasOf)] : [])
  ];

  return list.some(k => {
    if (!k) return false;
    if (k === 'SEMUA' || k === target) return true;
    // "Kelas 1" (tanpa huruf rombel) cocok dengan "Kelas 1 A", "Kelas 1 B", dst.
    if (/^Kelas [1-6]$/.test(k) && target.startsWith(`${k} `)) return true;
    return false;
  });
}

export function cleanMapelText(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[’`']/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CANONICAL_RULES = [
  ['PJOK', /\bPJOK\b|\bPENJAS\w*\b|PENDIDIKAN JASMANI|\bJASMANI\b|\bOLAHRAGA\b/],
  ['PQ', /\bPQ\b|AL\s*QURAN|\bBTQ\b|\bBTA\b/],
  ['AGAMA', /\bPAIBP\b|\bPABP\b|\bPAI\b|PENDIDIKAN AGAMA|\bAGAMA ISLAM\b|^AGAMA$/],
  ['PKN', /\bPPKN\b|\bPKN\b|PANCASILA|KEWARGANEGARAAN/],
  ['B_INDO', /\bB\s*INDO(?:NESIA)?\b|\bBINDO\b|BAHASA INDONESIA/],
  ['MM', /\bMTK\b|\bMM\b|MATEMATIKA/],
  ['IPAS', /\bIPAS\b|ILMU PENGETAHUAN ALAM/],
  ['SBDP', /\bSBDP\b|\bSBD\b|\bSENI\b/],
  ['B_INGG', /\bB\s*INGG?(?:RIS)?\b|\bBING\b|BAHASA INGGRIS|\bENGLISH\b/],
  ['BAM', /\bBAM\b|BUDAYA ALAM MINANGKABAU|MINANGKABAU/],
  ['KKA', /\bKKA\b|\bKODING\b|KECERDASAN ARTIFISIAL/]
];

export function canonicalMapelCode(raw) {
  const cleaned = cleanMapelText(raw);
  if (!cleaned) return '';
  for (const [code, rx] of CANONICAL_RULES) {
    if (rx.test(cleaned)) return code;
  }
  return '';
}

export function inferMapelFromRoleText(text) {
  const cleaned = cleanMapelText(text);
  if (!cleaned) return [];
  const found = [];
  for (const [code, rx] of CANONICAL_RULES) {
    if (rx.test(cleaned)) found.push(code);
  }
  return found;
}

export function isGenericHomeroomMapel(raw) {
  const k = cleanMapelText(raw);
  return (
    !k ||
    k === 'GURU KELAS' ||
    k === 'WALI KELAS' ||
    k === 'TEMATIK' ||
    k === 'PGSD' ||
    k === 'SEKOLAH DASAR' ||
    k === 'GURU MAPEL' ||
    k === 'GURU MATA PELAJARAN' ||
    k.includes('GURU KELAS') ||
    k.includes('WALI KELAS') ||
    k.includes('PGSD')
  );
}

function metaTokens(meta) {
  if (!meta) return [];
  return [
    meta.id_mapel,
    meta.mapel_db_gtk,
    meta.nama_cetak_pts,
    meta.kode_nilai_akademik
  ].filter(Boolean);
}

function findMatchingMeta(value, mapelMeta = []) {
  const cleanVal = cleanMapelText(value);
  const canonVal = canonicalMapelCode(value);
  if (!cleanVal) return null;

  for (const m of mapelMeta || []) {
    const tokens = metaTokens(m);
    if (tokens.some(t => cleanMapelText(t) === cleanVal)) return m;
  }
  if (canonVal) {
    for (const m of mapelMeta || []) {
      const tokens = metaTokens(m);
      if (tokens.some(t => canonicalMapelCode(t) === canonVal)) return m;
    }
  }
  return null;
}

export function isSameMapelAccess(a, b, mapelMeta = []) {
  const ca = cleanMapelText(a);
  const cb = cleanMapelText(b);
  if (!ca || !cb) return false;
  if (ca === cb) return true;

  const canA = canonicalMapelCode(a);
  const canB = canonicalMapelCode(b);
  if (canA && canB && canA === canB) return true;

  const metaA = findMatchingMeta(a, mapelMeta);
  const metaB = findMatchingMeta(b, mapelMeta);
  if (metaA && metaB && metaA === metaB) return true;
  if (metaB) {
    const tokens = metaTokens(metaB);
    if (tokens.some(t => cleanMapelText(t) === ca || (canA && canonicalMapelCode(t) === canA))) {
      return true;
    }
  }
  if (metaA) {
    const tokens = metaTokens(metaA);
    if (tokens.some(t => cleanMapelText(t) === cb || (canB && canonicalMapelCode(t) === canB))) {
      return true;
    }
  }
  return false;
}

export function getEffectiveUserMapels(user) {
  if (!user) return [];
  const explicit = (user.mapelList || []).filter(m => !isGenericHomeroomMapel(m));
  if (explicit.length > 0) return explicit;
  if (user.role === 'GURU_MAPEL') {
    return inferMapelFromRoleText(`${user.jabatan || ''} ${user.tugas || ''}`);
  }
  return [];
}

export function getSpecialistsForKelas(guruMapelByKelas, kelasRaw) {
  if (!guruMapelByKelas || typeof guruMapelByKelas !== 'object') return [];
  const target = normalizeKelasAccess(kelasRaw);
  if (!target) return [];
  const list = [];
  for (const [klsKey, entries] of Object.entries(guruMapelByKelas)) {
    if (!Array.isArray(entries) || entries.length === 0) continue;
    if (matchesUserKelas({ role: 'GURU_MAPEL', kelasList: [klsKey] }, target)) {
      list.push(...entries);
    }
  }
  return list;
}

export function isMapelHandledByOtherSpecialist(user, kelasRaw, mapelRaw, mapelMeta = [], guruMapelByKelas = null) {
  if (!user || !guruMapelByKelas) return false;
  const specialists = getSpecialistsForKelas(guruMapelByKelas, kelasRaw);
  return specialists.some(sp =>
    sp &&
    sp.idGtk !== user.idGtk &&
    isSameMapelAccess(sp.mapel, mapelRaw, mapelMeta)
  );
}

export function canEditMapelForUser(user, kelasRaw, mapelRaw, mapelMeta = [], guruMapelByKelas = null) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (user.role === 'KEPSEK') return false;
  if (!matchesUserKelas(user, kelasRaw)) return false;

  if (user.role === 'WALI') {
    if (isMapelHandledByOtherSpecialist(user, kelasRaw, mapelRaw, mapelMeta, guruMapelByKelas)) {
      return false;
    }
    return true;
  }

  const userMapels = getEffectiveUserMapels(user);
  return userMapels.some(um => isSameMapelAccess(um, mapelRaw, mapelMeta));
}
