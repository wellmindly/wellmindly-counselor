/**
 * Areas of expertise (C-24): a fixed list instead of free text.
 *
 * The backend owns the list (`GET /api/v1/counselors/expertise-areas`, wellmindly-backend
 * src/lib/expertiseAreas.ts) and accepts only its keys: 1 to MAX_EXPERTISE, no duplicates.
 * EXPERTISE_AREAS below is a copy used until that list arrives, or if it cannot be loaded.
 * Order matters: students see a counselor's first three areas first.
 */

export interface ExpertiseArea {
  key: string;
  label: string;
}

export const MAX_EXPERTISE = 6;
/** How many areas a student sees first on a counselor's card. */
export const SHOWN_FIRST = 3;

export const EXPERTISE_AREAS: readonly ExpertiseArea[] = [
  { key: 'academic_stress', label: 'Academic stress' },
  { key: 'exam_anxiety', label: 'Exam anxiety' },
  { key: 'anxiety', label: 'Anxiety' },
  { key: 'low_mood', label: 'Low mood & depression' },
  { key: 'burnout', label: 'Burnout' },
  { key: 'procrastination', label: 'Procrastination & focus' },
  { key: 'sleep', label: 'Sleep' },
  { key: 'self_esteem', label: 'Self-esteem & confidence' },
  { key: 'relationships', label: 'Relationships' },
  { key: 'family', label: 'Family issues' },
  { key: 'loneliness', label: 'Loneliness & homesickness' },
  { key: 'career', label: 'Career & direction' },
  { key: 'grief', label: 'Grief & loss' },
  { key: 'trauma', label: 'Trauma' },
  { key: 'self_harm', label: 'Self-harm & suicidal thoughts' },
  { key: 'lgbtq', label: 'LGBTQ+ affirmative' },
  { key: 'gender_identity', label: 'Gender & identity' },
  { key: 'mens_issues', label: "Men's issues" },
];

/**
 * The list from `GET /counselors/expertise-areas` (`{ success, data: [{key,label}] }`), or null
 * when the response is not a usable list (then the bundled copy stays in use).
 */
export function readExpertiseAreas(body: unknown): ExpertiseArea[] | null {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || data.length === 0) return null;
  const seen = new Set<string>();
  const out: ExpertiseArea[] = [];
  for (const item of data) {
    const key = (item as { key?: unknown })?.key;
    const label = (item as { label?: unknown })?.label;
    if (typeof key !== 'string' || typeof label !== 'string' || !key || !label.trim()) return null;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label });
  }
  return out;
}

/**
 * The keys a saved profile holds, in the counselor's order. Uses `expertise` ([{key,label}]) when the
 * backend sends it; otherwise matches `specializations` labels to the list. Unknown values are left
 * out: the counselor picks again rather than saving text the server would reject. Not capped: a
 * legacy profile can hold more than MAX_EXPERTISE areas, and the counselor chooses which to drop
 * (expertiseError blocks the save until then) rather than losing one silently.
 */
export function initialExpertiseKeys(
  profile: { expertise?: unknown; specializations?: unknown } | null | undefined,
  areas: readonly ExpertiseArea[] = EXPERTISE_AREAS,
): string[] {
  if (!profile) return [];
  const known = new Set(areas.map((a) => a.key));
  const byLabel = new Map(areas.map((a) => [a.label.toLowerCase().trim(), a.key]));
  const raw: string[] = [];
  if (Array.isArray(profile.expertise)) {
    for (const e of profile.expertise) {
      const key = (e as { key?: unknown })?.key;
      if (typeof key === 'string') raw.push(key);
    }
  } else if (Array.isArray(profile.specializations)) {
    for (const s of profile.specializations) {
      if (typeof s !== 'string') continue;
      raw.push(known.has(s) ? s : byLabel.get(s.toLowerCase().trim()) ?? '');
    }
  }
  const out: string[] = [];
  for (const key of raw) {
    if (known.has(key) && !out.includes(key)) out.push(key);
  }
  return out;
}

/** Choose or un-choose an area. A new one goes last; nothing is added once MAX_EXPERTISE are chosen. */
export function toggleExpertise(keys: readonly string[], key: string): string[] {
  if (keys.includes(key)) return keys.filter((k) => k !== key);
  if (keys.length >= MAX_EXPERTISE) return [...keys];
  return [...keys, key];
}

/** Move the area at `index` one place up (-1) or down (+1). Out-of-range moves change nothing. */
export function moveExpertise(keys: readonly string[], index: number, direction: -1 | 1): string[] {
  const target = index + direction;
  if (index < 0 || index >= keys.length || target < 0 || target >= keys.length) return [...keys];
  const out = [...keys];
  [out[index], out[target]] = [out[target], out[index]];
  return out;
}

/** The message shown when the chosen areas cannot be saved, or null when they can. */
export function expertiseError(keys: readonly string[]): string | null {
  if (keys.length === 0) return 'Choose at least one area of expertise.';
  if (keys.length > MAX_EXPERTISE) return `Choose at most ${MAX_EXPERTISE} areas of expertise.`;
  return null;
}
