// Keep the crop in original image pixels; the preview is only a viewport.
export function frameImage(image, shape) {
  const banner = shape === 'banner', ratio = banner ? 3 : 1;
  const name = banner ? 'banner' : shape === 'avatar' ? 'portrait' : 'project cover';
  const dialog = document.createElement('dialog');
  dialog.className = 'creator-frame';
  dialog.dataset.shape = shape;
  dialog.setAttribute('aria-labelledby', 'creator-frame-title');
  dialog.innerHTML = `<h2 id="creator-frame-title">Frame your ${name}</h2>
    <canvas width="900" height="${900 / ratio}" tabindex="0" aria-label="Move image with the arrow keys" aria-describedby="creator-frame-tip"></canvas>
    <p id="creator-frame-tip">Drag or use arrow keys to move. Only the framed area will be used.</p>
    <label>Zoom <input type="range" min="1" max="5" step=".01" value="1"><output>100%</output></label>
    <div><button type="button" data-center>Recenter</button><button type="button" data-cancel>Cancel</button>
    <button type="button" data-use>Use crop</button></div>`;
  const canvas = dialog.querySelector('canvas'), zoom = dialog.querySelector('input');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('This browser cannot preview a crop.');
  const w = image.naturalWidth, h = image.naturalHeight;
  let cx = w / 2, cy = h / 2, crop, drag;
  function draw() {
    const width = Math.min(w, h * ratio) / Number(zoom.value), height = width / ratio;
    cx = Math.max(width / 2, Math.min(w - width / 2, cx));
    cy = Math.max(height / 2, Math.min(h - height / 2, cy));
    crop = { x: cx - width / 2, y: cy - height / 2, width, height };
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, crop.x, crop.y, width, height, 0, 0, canvas.width, canvas.height);
    dialog.querySelector('output').value = `${Math.round(Number(zoom.value) * 100)}%`;
  }
  zoom.oninput = draw;
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = e;
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onpointermove = e => {
    if (drag?.pointerId !== e.pointerId) return;
    cx -= (e.clientX - drag.clientX) * crop.width / canvas.clientWidth;
    cy -= (e.clientY - drag.clientY) * crop.height / canvas.clientHeight;
    drag = e;
    draw();
  };
  canvas.onkeydown = e => {
    const delta = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] }[e.key];
    if (!delta) return;
    e.preventDefault();
    cx -= delta[0] * crop.width / 30;
    cy -= delta[1] * crop.height / 30;
    draw();
  };
  dialog.querySelector('[data-center]').onclick = () => { cx = w / 2; cy = h / 2; draw(); };
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  dialog.querySelector('[data-use]').onclick = () => dialog.close('use');
  draw();
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.onclose = () => resolve(dialog.returnValue === 'use' ? crop : null);
    dialog.showModal();
  }).finally(() => dialog.remove());
}
