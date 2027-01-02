import { editionRain } from './edition-rain.mjs';

const GLYPHS = ['🌱', '⚸', '📡', '🎁', '🌳', '✨', '🪴', '🌐'];
const FALLBACK_ART = 'assets/ens-projects/decentcanopy-avatar.webp';

// Resolves when the moment has played, so the caller can fly the map to the new blip.
// host: an open modal <dialog> keeps the moment above its backdrop (the top layer hides body children).
export function publicationCelebration({ title, image = '', note = '', caption = '🌱 Published · flying to your blip…',
  glyphs = GLYPHS, clearing = '🌲 🌱 ⚸ 📡 🎁 🌳 🌲', host = null }, doc = document) {
  const still = doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // A note (e.g. a draft warning) needs reading time whatever the motion setting.
  const hold = note ? 4200 : still ? 900 : 2400;
  const stage = doc.createElement('div');
  stage.className = 'publish-celebration';
  stage.setAttribute('role', 'status');
  stage.style.setProperty('--hold', `${hold}ms`);
  stage.innerHTML = '<video class="publish-celebration-sprite" src="assets/blue-sprite.mp4" muted playsinline aria-hidden="true" disablepictureinpicture></video>'
    + '<div class="publish-celebration-card"><img alt="" referrerpolicy="no-referrer" /><strong></strong>'
    + '<small data-caption></small><small data-note hidden></small></div>';
  const art = stage.querySelector('img');
  art.onerror = () => { art.onerror = null; art.src = FALLBACK_ART; };
  art.src = image || FALLBACK_ART;
  stage.querySelector('strong').textContent = title;
  stage.querySelector('[data-caption]').textContent = caption;
  if (note) Object.assign(stage.querySelector('[data-note]'), { hidden: false, textContent: note });
  (host || doc.body).append(stage);
  if (!still) {
    stage.querySelector('video').play().catch(error => {
      if (error.name !== 'AbortError') console.warn('[Canopy publish celebration]', error);
    });
    editionRain(stage, '', { glyphs, clearing });
  }
  return new Promise(resolve => setTimeout(() => { stage.remove(); resolve(); }, hold));
}
