import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EXPERTISE_AREAS,
  MAX_EXPERTISE,
  expertiseError,
  initialExpertiseKeys,
  moveExpertise,
  readExpertiseAreas,
  toggleExpertise,
} from '../src/utils/expertise.ts';

test('the bundled list matches the backend: 18 unique keys, max 6', () => {
  assert.equal(EXPERTISE_AREAS.length, 18);
  assert.equal(new Set(EXPERTISE_AREAS.map((a) => a.key)).size, 18);
  assert.equal(MAX_EXPERTISE, 6);
  assert.deepEqual(EXPERTISE_AREAS[0], { key: 'academic_stress', label: 'Academic stress' });
  assert.deepEqual(EXPERTISE_AREAS[17], { key: 'mens_issues', label: "Men's issues" });
});

test('no area label uses banned product words', () => {
  const banned = /journey|wellness|mental health|resilience|transform|empower|coach/i;
  for (const a of EXPERTISE_AREAS) assert.doesNotMatch(a.label, banned, a.label);
});

test('readExpertiseAreas accepts the server list and drops repeated keys', () => {
  const list = readExpertiseAreas({ success: true, data: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'a', label: 'A2' }], meta: { max: 6 } });
  assert.deepEqual(list, [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]);
});

test('readExpertiseAreas returns null for anything unusable', () => {
  for (const body of [null, undefined, {}, { data: [] }, { data: 'x' }, { data: [{ key: 'a' }] }, { data: [{ key: 1, label: 'A' }] }, { data: [{ key: 'a', label: '  ' }] }, { error: 'not mocked' }]) {
    assert.equal(readExpertiseAreas(body), null, JSON.stringify(body));
  }
});

test('initial keys come from expertise in the saved order', () => {
  const profile = { expertise: [{ key: 'sleep', label: 'Sleep' }, { key: 'anxiety', label: 'Anxiety' }], specializations: ['Sleep', 'Anxiety'] };
  assert.deepEqual(initialExpertiseKeys(profile), ['sleep', 'anxiety']);
});

test('without expertise, labels and keys in specializations are matched; free text is left out', () => {
  const profile = { specializations: ['Anxiety', 'burnout', 'Stress Management', ' academic STRESS ', 'Anxiety', 42] };
  assert.deepEqual(initialExpertiseKeys(profile), ['anxiety', 'burnout', 'academic_stress']);
});

test('initial keys drop unknown keys but keep every known one, even past 6', () => {
  const keys = ['grief', 'nope', 'sleep', 'trauma', 'family', 'career', 'burnout', 'anxiety', 'sleep'];
  const initial = initialExpertiseKeys({ expertise: keys.map((key) => ({ key })) });
  assert.deepEqual(initial, ['grief', 'sleep', 'trauma', 'family', 'career', 'burnout', 'anxiety']);
  // Seven cannot be saved until the counselor removes one; nothing is dropped for them.
  assert.equal(expertiseError(initial), 'Choose at most 6 areas of expertise.');
  assert.equal(expertiseError(toggleExpertise(initial, 'career')), null);
  assert.deepEqual(initialExpertiseKeys(null), []);
  assert.deepEqual(initialExpertiseKeys({}), []);
});

test('toggle adds at the end, removes, and adds nothing past 6', () => {
  assert.deepEqual(toggleExpertise([], 'sleep'), ['sleep']);
  assert.deepEqual(toggleExpertise(['sleep', 'grief'], 'anxiety'), ['sleep', 'grief', 'anxiety']);
  assert.deepEqual(toggleExpertise(['sleep', 'grief', 'anxiety'], 'grief'), ['sleep', 'anxiety']);
  const six = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.deepEqual(toggleExpertise(six, 'g'), six);
  assert.deepEqual(toggleExpertise(six, 'c'), ['a', 'b', 'd', 'e', 'f']);
});

test('move swaps neighbours and ignores moves off either end', () => {
  assert.deepEqual(moveExpertise(['a', 'b', 'c'], 2, -1), ['a', 'c', 'b']);
  assert.deepEqual(moveExpertise(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moveExpertise(['a', 'b', 'c'], 0, -1), ['a', 'b', 'c']);
  assert.deepEqual(moveExpertise(['a', 'b', 'c'], 2, 1), ['a', 'b', 'c']);
  assert.deepEqual(moveExpertise(['a'], 5, -1), ['a']);
});

test('expertiseError requires 1 to 6', () => {
  assert.equal(expertiseError([]), 'Choose at least one area of expertise.');
  assert.equal(expertiseError(['a']), null);
  assert.equal(expertiseError(['a', 'b', 'c', 'd', 'e', 'f']), null);
  assert.equal(expertiseError(['a', 'b', 'c', 'd', 'e', 'f', 'g']), 'Choose at most 6 areas of expertise.');
});
