// Dropping an image on a [data-image-drop] zone works exactly like choosing it in that zone's file picker:
// the file goes into the input and `change` fires, so each flow keeps its own crop, GIF and upload rules.
// A zone uses its own file input, or the input matched by its attribute value within the surrounding dialog.
const ZONE = '[data-image-drop]';
const carriesFiles = event => [...(event.dataTransfer?.types || [])].includes('Files');

function accepts(input, file) {
  const rules = (input.accept || '').toLowerCase().split(',').map(rule => rule.trim()).filter(Boolean);
  const type = (file.type || '').toLowerCase(), name = (file.name || '').toLowerCase();
  return !rules.length || rules.some(rule => rule.startsWith('.') ? name.endsWith(rule)
    : rule.endsWith('/*') ? type.startsWith(rule.slice(0, -1)) : type === rule);
}

export function dropTarget(node) {
  const zone = node?.closest?.(ZONE);
  if (!zone) return null;
  const selector = zone.dataset.imageDrop;
  const input = selector ? (zone.closest('dialog') || zone.ownerDocument).querySelector(selector) : zone.querySelector('input[type="file"]');
  if (!input || input.disabled || zone.closest('[data-state="busy"], [aria-busy="true"]')) return null;
  return { zone, input };
}

export function useDroppedFile(input, files) {
  const list = [...(files || [])], file = list.find(item => accepts(input, item)) || list[0];
  if (!file) return false;
  try {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
  } catch {
    if (list.length !== 1) return false;
    input.files = files;
  }
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

export function installImageDrop(doc = document) {
  const root = doc.documentElement;
  let lit = null, idle = 0;
  const clear = () => {
    clearTimeout(idle);
    lit?.classList.remove('is-image-drop');
    lit = null;
    root.classList.remove('is-image-dragging');
  };
  doc.addEventListener('dragover', event => {
    if (!carriesFiles(event) || event.defaultPrevented) return;
    event.preventDefault();
    const zone = dropTarget(event.target)?.zone || null;
    event.dataTransfer.dropEffect = zone ? 'copy' : 'none';
    if (lit !== zone) { lit?.classList.remove('is-image-drop'); zone?.classList.add('is-image-drop'); lit = zone; }
    root.classList.add('is-image-dragging');
    // Files dragged in from outside never fire dragend, so the highlight fades once dragover stops.
    clearTimeout(idle); idle = setTimeout(clear, 900);
  });
  doc.addEventListener('drop', event => {
    if (!carriesFiles(event) || event.defaultPrevented) { clear(); return; }
    // Left alone, a stray drop opens the file in this tab and loses the draft in progress.
    event.preventDefault();
    const target = dropTarget(event.target);
    clear();
    if (target) useDroppedFile(target.input, event.dataTransfer.files);
  });
}

if (typeof document !== 'undefined') installImageDrop();
