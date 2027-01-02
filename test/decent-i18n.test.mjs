import test from 'node:test';
import assert from 'node:assert/strict';
import { detect, register, resetLang, setLang, t } from '../scripts/decent-i18n.mjs';

const win = ({ search = '', saved = null, languages = [] } = {}) => {
  const store = new Map(saved ? [['decent.lang', saved]] : []);
  return { location: { search }, navigator: { languages },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, store };
};

test('?lang= wins and is remembered, then the saved choice, then the browser, then English', () => {
  const asked = win({ search: '?lang=pt-BR', saved: 'fr', languages: ['es-MX'] });
  assert.equal(detect(asked), 'pt');
  assert.equal(asked.store.get('decent.lang'), 'pt');
  assert.equal(detect(win({ saved: 'fr', languages: ['es-MX'] })), 'fr');
  assert.equal(detect(win({ languages: ['de-DE', 'es-MX'] })), 'es');
  assert.equal(detect(win({ languages: ['de-DE'] })), 'en');
});

test('translates with slots and plurals, falling back to English', () => {
  register({ en: { 'x.hi': 'Hi {name}', 'x.n': { one: '{n} strand', other: '{n} strands' }, 'x.only': 'English only' },
    fr: { 'x.hi': 'Salut {name}', 'x.n': { one: '{n} fil', other: '{n} fils' } } });
  resetLang('fr');
  assert.equal(t('x.hi', { name: 'Bert' }), 'Salut Bert');
  assert.equal(t('x.n', { n: 1 }), '1 fil');
  assert.equal(t('x.n', { n: 3 }), '3 fils');
  assert.equal(t('x.only'), 'English only');
  assert.equal(t('x.missing', {}, 'Fallback'), 'Fallback');
  setLang('en', win());
  assert.equal(t('x.n', { n: 2 }), '2 strands');
  resetLang();
});
