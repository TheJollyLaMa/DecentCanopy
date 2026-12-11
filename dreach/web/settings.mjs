import { lineup, characters } from '../voice-lineup.mjs';
import { icon } from './icons.mjs';
import { infoButton } from './info.mjs';
import {audioType,loadMedia,saveMedia,speechVerdict,takeLevels,SPEECH_GATE} from './drafts.mjs';
import {studioFetch} from './studio-url.mjs';

const urls = new Map();
let active = true, recorder, timer, generation = 0, pending = false, sample, sampleKey = '', recordedBlob, mic, status = '';
const $ = s => document.querySelector(s);
const message = text => { status = text; if ($('#voice-status')) $('#voice-status').textContent = text; };
export function readingUrl(id,script) {
  const item = lineup.find(r => r.key === id && r.script === script);
  return active && item ? urls.get(id) : undefined;
}
function releaseSample() {
  if (sample) URL.revokeObjectURL(sample);
  sample = null;
  recordedBlob = null;
  sampleKey = '';
}
/** The reviewed take for this project: the one in memory, else its private browser draft. */
export async function localSample(key) {
  if (recordedBlob && sampleKey === JSON.stringify(key)) return recordedBlob;
  return key ? loadMedia(key) : null;
}
export function forgetSample(key) { if (sampleKey === JSON.stringify(key)) releaseSample(); }
export function isRecording() { return recorder?.state === 'recording'; }
function stopMic() {
  if (!mic) return;
  cancelAnimationFrame(mic.raf);
  mic.stream.getTracks().forEach(t => t.stop());
  mic.ctx?.close().catch(() => {});
  mic = null;
}
export function leaveSettings() {
  generation++;
  clearInterval(timer);
  if (recorder?.state === 'recording') recorder.stop();
  stopMic();
  const prep = document.getElementById('voice-prep');
  if (prep?.open) prep.close();
  releaseSample();
  if (!pending) status = '';
}
function previews() {
  return lineup.map((r,i) => `<article class="voice-row"><div><small>${String(i+1).padStart(2,'0')} / EXAMPLE</small><h3>${r.title}</h3>
    <p>${r.script}</p></div>${urls.has(r.key) ? `<audio controls preload="metadata" aria-label="${r.title}" src="${urls.get(r.key)}"></audio>` : ''}</article>`).join('');
}
const tips = [
  ['🤫','Quiet room','No music, fans or other voices.'],
  ['✋','A handspan away','Keep the same distance throughout.'],
  ['☕','Like a voicemail to a friend','Your clone copies how you read.'],
  ['🌬️','Breathe at each paragraph','Short pauses, no long silences.'],
  ['🎚️','Steady volume','Keep the meter green.'],
];
const passage = [
  ['😌','calm, unhurried','Before the day got busy, I took my cup outside and listened for a minute. A bicycle rolled past the gate. Somewhere down the street, a spoon tapped the side of a glass. Neither sound was especially loud, but in that quiet moment I could hear them both quite clearly.'],
  ['🤔','curious · lift the question','Have you ever tried to describe a familiar place to someone who has never been there? I might start with the narrow blue door, then mention the warm patch of light on the floor. You might remember the smell of fresh bread instead. We would both be telling the truth.'],
  ['🎯','crisp · every consonant','At half past nine, three friends arrived with a sketch, two pencils, and a question. We moved the chairs closer. First we listened. Then we tried a small change, stepped back, and looked again. It was different from what any of us had pictured, and I liked that.'],
  ['😊','warm · smile as you speak','When you have a moment, pull up a chair. I would love to hear how the same morning sounded from where you stood.'],
];
const takeWords = {
  quiet:'Too quiet for a close clone · move closer or raise your input gain, then record again.',
  good:'Good level for cloning ✓',
  loud:'Too loud · lean back or lower your input gain, then record again.',
  idle:'No speech found in this take.',
};
function takeNote(t) {
  const s = Math.round(t.seconds), time = `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  return [`${time} · speaking level ${t.speech} dB (aim −24 to −14) · peak ${t.peak} dB.`, takeWords[t.level],
    t.seconds < 60 ? 'Under a minute · aim for 1–2 minutes.' : '',
    t.silentChannel ? 'One channel of this file is silent, so your voice may be heard at half volume. Takes recorded here keep only the mic channel.' : ''].filter(Boolean).join(' ');
}
async function measureTake(blob) {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Context) return null;
  const ctx = new Context();
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    return takeLevels(Array.from({length:audio.numberOfChannels}, (_,i) => audio.getChannelData(i)), audio.sampleRate);
  } catch { return null; }
  finally { ctx.close().catch(() => {}); }
}
const step = (n,id,glyph,title,body) => `<li class="road-step"${id ? ` id="${id}"` : ''}><span class="road-dot" aria-hidden="true"><b>${n}</b>${icon('check')}</span><div class="road-body"><h3>${icon(glyph)} ${title}</h3>${body}</div></li>`;
function sampleMarkup() {
  if (!sample || !recordedBlob) return '';
  const type=recordedBlob.type.split(';')[0],ext=type==='audio/mp4'?'m4a':type==='audio/mpeg'?'mp3':type.split('/')[1];
  return `<audio controls aria-label="My reading" src="${sample}"></audio>
    <p class="take-check" id="prep-check" role="status"></p>
    <div class="chips"><a class="btn" download="my-voice-reading.${ext}" href="${sample}">${icon('book')}Download my reading</a><button type="button" class="mini" id="prep-discard">Discard</button></div>`;
}
function prepMarkup() {
  return `<div class="editor-bar"><h2 id="prep-title">${icon('mic')} Prepare your voice</h2><form method="dialog"><button class="iconbtn" aria-label="Close" title="Close">${icon('close')}</button></form></div>
  <div class="prep-body"><ol class="roadmap">
    ${step(1,'prep-connect','mic','Connect your mic',`<div class="mic-row"><button type="button" id="prep-mic" class="btn">${icon('mic')}Connect microphone</button>
      <select id="prep-device" aria-label="Microphone" hidden></select></div>
      <div class="level-meter" id="prep-level" data-level="off" aria-hidden="true"><i></i></div>
      <p class="mic-state" id="prep-level-state" role="status">Headset or USB mic? Plug it in first.</p>`)}
    ${step(2,'prep-how','info','How to read',`<ul class="prep-tips">${tips.map(([e,t,d])=>`<li><span class="tip-icon" aria-hidden="true">${e}</span><span><strong>${t}</strong><small>${d}</small></span></li>`).join('')}</ul>`)}
    ${step(3,'prep-read','book',`Read aloud · 1–2 minutes ${infoButton('voice-improve','How to sound more like you')}`,`<div class="calibration-copy">${passage.map(([e,cue,text])=>`<p><span class="cue">${e} ${cue}</span>${text}</p>`).join('')}</div>
      <label class="solo"><input id="prep-solo" type="checkbox"> Only my voice will be recorded.</label>
      <button type="button" id="prep-record" class="btn primary">${icon('mic')}Record</button>`)}
    ${step(4,'prep-listen','play','Listen back',`<div id="prep-sample"></div>
      <label class="btn file-pick">${icon('upload')}Upload a past reading<input id="prep-upload" type="file" accept="audio/webm,audio/ogg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/mpeg,.webm,.ogg,.opus,.wav,.m4a,.mp3"></label>
      <small>Got your reading by email? Upload it here. Takes stay private in this browser for seven days.</small>`)}
  </ol></div>
  <div class="prep-foot"><p id="prep-status" role="status"></p>
  <form method="dialog" class="modal-actions"><button class="btn finalize">${icon('check')}Done</button></form></div>`;
}
export function settingsView() {
  return `<details class="panel voice-library"><summary>Original fixed demo · use an already-enrolled voice</summary>
  <section><h2>Use my own voice</h2>
    <form id="personal-form"><label class="field">My enrolled ElevenLabs voice ID<input name="voice" autocomplete="off" pattern="[A-Za-z0-9]{10,64}"></label>
    <label class="field">Local pairing code<input name="code" type="password" autocomplete="off" required></label>
    <small>In your terminal: <code>cat ~/.decent-supporter-studio/voice-v1/pairing-code</code>. Not your API key.</small>
    <label class="solo"><input type="checkbox" name="own"> This is my voice. I approve these eight scripts and the ElevenLabs usage.</label>
    <div class="chips"><button class="btn primary" value="generate">Generate 8 previews</button><button class="btn" value="read" formnovalidate>Load saved clips</button></div>
    </form><p id="voice-status" role="status"></p><small>Mock recipients only. No calls or messages are sent.</small></section>
  <section class="panel voice-library"><div class="section-title"><div><span class="eyebrow">03 / READINGS</span><h2>Demo reel</h2></div><span class="tiny">${characters} CHARACTERS</span></div>
    <label><input id="personal-play" type="checkbox" ${active ? 'checked' : ''}> Use loaded personal clips in campaign previews</label><div id="readings">${previews()}</div></section></details>`;
}
/** Opens the body-level Prepare voice dialog for one project's private take. */
export function openVoicePrep(key, changed = () => {}) {
  let dialog = document.getElementById('voice-prep');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'voice-prep'; dialog.setAttribute('aria-labelledby','prep-title');
    document.body.append(dialog);
  }
  if (dialog.open) return;
  const mounted = ++generation, keyText = JSON.stringify(key);
  dialog.innerHTML = prepMarkup();
  const q = s => dialog.querySelector(s), current = () => mounted === generation;
  const recordButton = q('#prep-record'), sampleArea = q('#prep-sample'), upload = q('#prep-upload'), device = q('#prep-device'), connectButton = q('#prep-mic');
  const say = text => { q('#prep-status').textContent = text; };
  let touched = false;
  // A take completes the guide however it arrived, so a recorded and an uploaded reading look the same.
  function marks() {
    const taken = !!recordedBlob && sampleKey === keyText;
    q('#prep-connect').classList.toggle('done', taken || !!mic);
    for (const id of ['#prep-how','#prep-read','#prep-listen']) q(id).classList.toggle('done', taken);
    if (recorder?.state !== 'recording') recordButton.innerHTML = `${icon('mic')}${taken ? 'Record again' : 'Record'}`;
  }
  function show(blob, reason) {
    releaseSample();
    if (blob) { recordedBlob = blob; sample = URL.createObjectURL(blob); sampleKey = keyText; }
    sampleArea.innerHTML = sampleMarkup();
    marks();
    const taken = recordedBlob;
    if (taken) measureTake(taken).then(t => {
      const note = q('#prep-check');
      if (t && note && current() && recordedBlob === taken) { note.textContent = takeNote(t); note.dataset.level = t.level; }
    });
    const discard = q('#prep-discard');
    if (discard) discard.onclick = async () => {
      try { await saveMedia(key,null); if (current()) { show(null, 'discard'); say('Take removed from this browser.'); } } catch (e) { say(e.message); }
    };
    changed(reason);
  }
  /** Recording and uploading both finish here. */
  async function keep(blob, saved) {
    show(blob);
    sampleArea.scrollIntoView({block:'nearest'});
    try { await saved; if (current()) say('Reading ready · saved privately. Nothing goes to ElevenLabs until you approve it.'); }
    catch (e) { if (current()) say(e.message); }
  }
  const reopen = blob => { show(blob); say('Reading ready · listen back in step 4.'); };
  if (recordedBlob && sampleKey === keyText) reopen(recordedBlob);
  else loadMedia(key).then(blob => { if (blob && current() && !touched) reopen(blob); }).catch(e => { if (current()) say(e.message); });

  async function listDevices() {
    if (!navigator.mediaDevices?.enumerateDevices || !mic) return;
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId);
    if (!current() || !mic) return;
    const using = mic.stream.getAudioTracks()[0]?.getSettings().deviceId;
    device.replaceChildren(...inputs.map((d,i) => new Option(d.label || `Microphone ${i+1}`, d.deviceId)));
    if (inputs.some(d => d.deviceId === using)) device.value = using;
    device.hidden = !inputs.length;
  }
  // Some USB interfaces deliver the mic on one side of a silent stereo pair, so meter each side and record only the live one.
  function meter() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext, bar = q('#prep-level'), label = q('#prep-level-state'), own = mic;
    if (!Context) { label.textContent = 'Mic connected.'; return; }
    const ctx = new Context(), split = ctx.createChannelSplitter(2), voice = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(own.stream).connect(split);
    voice.channelCount = 1;
    const sides = [0,1].map(i => {
      const analyser = ctx.createAnalyser(), gain = ctx.createGain();
      analyser.fftSize = 2048; gain.gain.value = i ? 0 : 1;
      split.connect(analyser, i); split.connect(gain, i); gain.connect(voice);
      return {analyser, gain, energy:0};
    });
    Object.assign(own, {ctx, voice:voice.stream, live:0}); ctx.resume().catch(() => {});
    const data = new Float32Array(2048), words = {idle:'Listening… say a few words.',quiet:'Too quiet for a close clone · move closer or raise your input gain.',good:'Good level ✓',loud:'Too loud · lean back or lower your input gain.'};
    let shown = -100, heard = [], peak = 0, since = performance.now();
    const tick = now => {
      if (mic !== own) return;
      let db = -100;
      for (const side of sides) {
        side.analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (const v of data) { sum += v*v; peak = Math.max(peak, Math.abs(v)); }
        side.energy += sum; db = Math.max(db, 10 * Math.log10(sum / data.length || 1e-10));
      }
      // Switch only on a clear 3 dB lead, so a true stereo mic doesn't flip sides.
      const other = 1 - own.live;
      if (sides[other].energy > 2 * sides[own.live].energy) { sides[other].gain.gain.value = 1; sides[own.live].gain.gain.value = 0; own.live = other; }
      shown = Math.max(db, shown - .8);
      if (db > SPEECH_GATE) heard.push([now, 10 ** (db/10)]);
      while (heard.length && now - heard[0][0] > 1500) heard.shift();
      bar.style.setProperty('--level', Math.min(1, Math.max(0, (shown + 60) / 60)).toFixed(3));
      if (now - since > 500) {
        const speech = heard.length ? 10 * Math.log10(heard.reduce((s,[,p]) => s + p, 0) / heard.length) : -100;
        const level = speechVerdict(speech, 20 * Math.log10(peak || 1e-5));
        bar.dataset.level = level; label.textContent = level === 'idle' ? words.idle : `${words[level]} · ${Math.round(speech)} dB`;
        peak = 0; since = now;
      }
      own.raf = requestAnimationFrame(tick);
    };
    own.raf = requestAnimationFrame(tick);
  }
  // Raw, unprocessed audio gives the voice clone the most faithful sample.
  async function connect(deviceId) {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('This browser can’t reach a microphone. Upload a past reading instead.');
    const audio = {channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false,...(deviceId ? {deviceId:{exact:deviceId}} : {})};
    const stream = await navigator.mediaDevices.getUserMedia({audio});
    if (!current() || !dialog.open) { stream.getTracks().forEach(t => t.stop()); return false; }
    stopMic(); mic = {stream}; meter();
    connectButton.hidden = true; q('#prep-connect').classList.add('done');
    await listDevices();
    return true;
  }
  const micError = e => ({
    NotAllowedError:'Microphone permission was blocked. Allow it in the browser’s site settings, or upload a past reading.',
    NotFoundError:'No microphone found. Plug one in and try again, or upload a past reading.',
    NotReadableError:'Another app is using the microphone. Close it and try again.',
    OverconstrainedError:'That microphone is no longer available. Choose another.',
    NotSupportedError:'This browser can’t reach a microphone. Upload a past reading instead.'
  })[e.name] || e.message;
  connectButton.onclick = async () => {
    connectButton.disabled = true;
    try { await connect(); say(''); } catch (e) { say(micError(e)); }
    finally { connectButton.disabled = false; }
  };
  device.onchange = async () => { try { await connect(device.value); } catch (e) { say(micError(e)); } };
  const refreshDevices = () => { listDevices().catch(() => {}); };
  navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
  upload.onchange = async () => {
    const file = upload.files[0]; upload.value = '';
    if (!file) return;
    touched = true;
    try {
      if (!file.size) throw Error('That file is empty.');
      if (file.size > 12*1024*1024) throw Error('That reading is over 12 MB. Choose a shorter take.');
      const bytes = new Uint8Array(await file.arrayBuffer()), type = audioType(bytes);
      if (!type) throw Error(`“${file.name}” isn’t a WebM, Ogg, M4A, WAV or MP3 reading.`);
      if (!current()) return;
      const blob = new Blob([bytes], {type});
      await keep(blob, saveMedia(key, blob));
    } catch (e) { if (current()) say(e.message); }
  };
  recordButton.onclick = async () => {
    if (recorder?.state === 'recording') { recorder.stop(); return; }
    if (!q('#prep-solo').checked) { say('Confirm that only you will be recorded.'); q('#prep-solo').focus(); return; }
    touched = true; recordButton.disabled = true;
    try {
      if (!globalThis.MediaRecorder) throw Error('Recording is unavailable in this browser. Upload a past reading instead.');
      if (!mic && !await connect(device.value)) return;
      await mic.ctx?.resume();
      const rec = new MediaRecorder(mic.voice || mic.stream);
      recorder = rec;
      releaseSample(); sampleArea.replaceChildren(); marks();
      upload.disabled = device.disabled = true;
      const chunks = [], start = Date.now();
      let write = Promise.resolve();
      rec.ondataavailable = e => { if (!e.data.size) return; chunks.push(e.data);
        write = saveMedia(key, new Blob(chunks,{type:rec.mimeType || chunks[0].type})); write.catch(err => { if (current()) say(err.message); });
      };
      rec.onstop = async () => {
        clearInterval(timer); dialog.classList.remove('recording');
        upload.disabled = device.disabled = false;
        if (!current()) return;
        if (!chunks.length) { marks(); say('No audio captured. Check the microphone.'); return; }
        await keep(new Blob(chunks,{type:rec.mimeType || chunks[0].type}), write);
      };
      rec.start(2000); dialog.classList.add('recording');
      const elapsed = () => Math.floor((Date.now() - start) / 1000);
      recordButton.innerHTML = `${icon('close')}Stop · 0 s`;
      timer = setInterval(() => {
        if (elapsed() >= 120 && rec.state === 'recording') rec.stop();
        else if (rec.state === 'recording') recordButton.innerHTML = `${icon('close')}Stop · ${elapsed()} s`;
      }, 250);
      say('Recording · read at your natural pace.');
    } catch (e) { say(e.message); upload.disabled = device.disabled = false; }
    finally { recordButton.disabled = false; }
  };
  dialog.onclose = () => {
    if (recorder?.state === 'recording') recorder.stop();
    stopMic();
    navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
    dialog.querySelectorAll('audio').forEach(a => a.pause());
    changed();
  };
  dialog.showModal();
}
export function mountSettings() {
  const form = $('#personal-form');
  $('#personal-play').onchange = e => { active = e.target.checked; };
  form.onsubmit = async e => {
    e.preventDefault();
    if (pending) { message('Batch in progress.'); return; }
    const intent = e.submitter?.value, data = new FormData(form), own = data.get('own') === 'on';
    const voice = data.get('voice').trim(), code = data.get('code').trim();
    if (!code || intent === 'generate' && (!own || !/^[A-Za-z0-9]{10,64}$/.test(voice))) {
      message('Enter your pairing code. Generation also requires your enrolled voice ID and your approval.'); return;
    }
    pending = true;
    const controls = [...form.elements];
    controls.forEach(el => { el.disabled = true; });
    try {
      for (const [i,r] of lineup.entries()) {
        if (!form.isConnected) break;
        message(`${intent === 'read' ? 'Loading' : 'Preparing'} ${i+1} of 8 · ${r.title}`);
        const reply = await studioFetch('/api/personal-voice',{method:'POST',
          headers:{'Content-Type':'application/json','x-studio-code':code},
          body:JSON.stringify({intent,item:r.key,voice,ownVoice:own,approvedCharacters:characters,script:r.script})});
        if (!reply.ok) throw Error(await reply.text());
        if (reply.status === 204) continue;
        const blob = await reply.blob();
        if (blob.type !== 'audio/mpeg') throw Error('Expected a private audio preview.');
        if (urls.has(r.key)) URL.revokeObjectURL(urls.get(r.key));
        urls.set(r.key,URL.createObjectURL(blob));
        if ($('#readings')) $('#readings').innerHTML = previews();
      }
      message(`${urls.size} of 8 personal previews loaded. Playback uses no credits.`);
    } catch (err) { message(`${err.message} (${urls.size}/8 loaded.)`); }
    finally { pending = false; controls.forEach(el => { el.disabled = false; }); }
  };
}
document.addEventListener('visibilitychange',() => {
  if (document.hidden && recorder?.state === 'recording') recorder.stop();
});
window.addEventListener('pagehide',leaveSettings);
