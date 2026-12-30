'use strict';

const flipbook = (() => {
  const dialog = byId('clip-dialog');
  const picker = byId('clip-picker');
  const video = byId('clip');
  const start = byId('clip-start');
  const end = byId('clip-end');
  const count = byId('frame-count');
  const slider = byId('frame-slider');
  const stack = byId('stack');
  const scrub = byId('scrub');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let source = null;
  let frame = 0;
  let aspect = 1;
  let timer = null;
  let reading = false;

  function geometry(width, height) {
    aspect = width / height;
    const strip = Math.min(6, width * .18);
    viewport.style.setProperty('--strip', percent(strip, width));
    const typeSize = Math.min(2.3, strip * .39, height * .22);
    viewport.style.setProperty('--strip-type', (100 * typeSize / width) + 'cqw');
    viewport.classList.toggle('binding', byId('binding').checked);
  }
  function size(width, height) {
    if (!reading) return;
    const w = Math.max(1, Math.min(width - 38, (height - 48) * aspect * .94, 640, 480 * aspect));
    stack.style.width = w + 'px';
    stack.style.height = w / aspect + 'px';
  }
  function refresh() {
    pause();
    byId('edit-clip').title = source?.file.name ?? 'Choose a local MP4';
    byId('clip-action').textContent = source ? 'Edit clip' : 'Choose MP4';
    byId('clip-name').textContent = source ? source.file.name : 'or drop a video here';
    byId('book-empty').hidden = !!photos.length;
    byId('book-hint').hidden = !!photos.length;
    byId('flip-view').disabled = !photos.length;
    scrub.max = Math.max(1, photos.length);
    if (!photos.length) view(false);
    else if (reading) jump(frame);
  }
  function view(flip) {
    pause();
    reading = flip && photos.length > 0;
    document.body.classList.toggle('reading', reading);
    byId('layout-view').setAttribute('aria-pressed', String(!reading));
    byId('flip-view').setAttribute('aria-pressed', String(reading));
    byId('flip-stage').hidden = byId('player').hidden = !reading;
    viewport.setAttribute('aria-label', reading
      ? 'Flipbook preview. Use arrow keys to turn pages, Home or End to jump, and Space to play or pause.'
      : 'Page preview. Use left and right arrows to change page.');
    stack.replaceChildren();
    if (reading) {
      const current = Math.floor(frame / capacity) === page ? frame : page * capacity;
      jump(selected ? photos.indexOf(selected) : current);
    }
    sizePreview();
  }

  // Animate duplicate cards only. The canonical cells stay on the print sheets.
  function draw(index, animate) {
    const previous = frame;
    frame = clamp(index, 0, photos.length - 1);
    const photo = photos[frame];
    const old = stack.querySelector('.top');
    const leaf = photo.cell.cloneNode(true);
    leaf.className = 'cell top';
    leaf.setAttribute('aria-hidden','true');
    stack.replaceChildren(leaf);
    if (animate && old && previous !== frame && !reduced.matches) {
      const forward = previous < frame;
      old.className = 'cell previous';
      stack.append(old);
      const turning = forward ? old : leaf;
      turning.classList.add('turn', forward ? 'forward' : 'backward');
      stack.style.setProperty('--turn-time', (timer ? Math.min(220, 530 / +byId('speed').value) : 310) + 'ms');
      turning.addEventListener('animationend', () => {
        old.remove();
        turning.classList.remove('turn','forward','backward');
      }, {once:true});
    }
    const description = `Frame ${frame+1} of ${photos.length}`;
    stack.setAttribute('aria-label', description);
    scrub.value = frame + 1;
    scrub.setAttribute('aria-valuetext',description);
    scrub.style.setProperty('--fill',percent(frame, Math.max(1,photos.length-1)));
    byId('frame-counter').textContent = description;
    byId('frame-prev').disabled = !frame;
    byId('frame-next').disabled = frame === photos.length - 1;
    byId('play-book').disabled = photos.length < 2;
    if (selected && photo !== selected) selectPhoto(null);
    if (pageOf(photo) !== page) showPage(pageOf(photo));
    if (!timer && animate) announce(description);
  }
  function jump(index, animate = false) {
    pause();
    if (reading) draw(index,animate);
  }
  function pause() {
    clearInterval(timer);
    timer = null;
    byId('play-book').classList.remove('playing');
    byId('play-book').setAttribute('aria-label','Play flipbook');
  }
  function play() {
    if (timer) return pause();
    if (!reading || photos.length < 2) return;
    if (frame === photos.length - 1) draw(0,false);
    byId('play-book').classList.add('playing');
    byId('play-book').setAttribute('aria-label','Pause flipbook');
    timer = setInterval(() => {
      draw(frame+1,true);
      if (frame === photos.length - 1) {
        pause();
        announce('End of flipbook.');
      }
    }, 1000 / +byId('speed').value);
  }
  function keydown(event) {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const to = {ArrowLeft:frame-1,ArrowRight:frame+1,Home:0,End:photos.length-1}[event.key];
    if (to !== undefined) {
      event.preventDefault();
      jump(to,true);
    } else if (event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) play();
    }
  }
  byId('flip-view').onclick = () => view(true);
  byId('layout-view').onclick = () => view(false);
  byId('frame-prev').onclick = () => jump(frame-1,true);
  byId('frame-next').onclick = () => jump(frame+1,true);
  byId('play-book').onclick = play;
  scrub.oninput = () => jump(+scrub.value-1);
  byId('speed').onchange = () => { if (timer) { pause(); play(); } };
  reduced.addEventListener('change', () => { if (reading) jump(frame); });
  window.addEventListener('beforeprint', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  byId('help').addEventListener('click',pause);

  // A draft belongs to the dialog. Replacing or cancelling it must never
  // discard an existing flipbook or leave a background decoder running.
  let draft = null;
  const invalidVideo = 'This video could not be decoded. Choose a playable MP4 with a video track. Try H.264 if your browser supports it.';
  function releaseDraft() {
    if (!draft) return;
    draft.controller.abort();
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(draft.url);
    draft = null;
  }
  function close() {
    releaseDraft();
    dialog.close();
  }
  dialog.oncancel = event => { event.preventDefault(); close(); };
  byId('close-clip').onclick = byId('cancel-clip').onclick = close;
  function error(message = '') {
    byId('clip-error').textContent = message;
    byId('clip-error').hidden = !message;
    byId('extract').disabled = !!message;
  }
  function phase(state) {
    const loading = state === 'reading' || state === 'extracting';
    video.parentElement.hidden = state === 'invalid';
    byId('clip-progress').hidden = !loading;
    byId('clip-fields').hidden = state !== 'ready';
    byId('change-clip').disabled = state === 'extracting';
    byId('extract').disabled = state !== 'ready';
    video.controls = state === 'ready';
    video.style.visibility = state === 'ready' ? 'visible' : 'hidden';
    if (state === 'reading') {
      byId('progress-label').textContent = 'Reading video…';
      byId('progress').removeAttribute('value');
    }
  }
  function waitForVideo(type, signal) {
    return new Promise((resolve,reject) => {
      signal.throwIfAborted();
      const timeout = setTimeout(() => finish(new Error('Video decoding timed out. Try a shorter clip or another MP4.')), 15000);
      const cancel = () => finish(signal.reason);
      const failed = () => finish(new Error(invalidVideo));
      const ready = () => {
        if (video.error) return failed();
        if (!video.seeking && video.readyState >= 2) finish();
      };
      function finish(problem) {
        clearTimeout(timeout);
        video.removeEventListener(type,ready);
        video.removeEventListener('loadeddata',ready);
        video.removeEventListener('error',failed);
        signal.removeEventListener('abort',cancel);
        if (problem) reject(problem);
        else resolve();
      }
      video.addEventListener(type,ready);
      video.addEventListener('loadeddata',ready);
      video.addEventListener('error',failed);
      signal.addEventListener('abort',cancel);
      ready();
    });
  }
  function validate() {
    const duration = draft.duration;
    const a = start.valueAsNumber, b = end.valueAsNumber, n = count.valueAsNumber;
    const span = b - a;
    let message = '';
    if (!(a >= 0 && b <= duration && b > a)) message = `Set a start and a later end between 0 and ${duration} seconds.`;
    else if (!Number.isInteger(n) || n < 2 || n > 120) message = 'Choose a whole number from 2 to 120 frames.';
    byId('clip-summary').textContent = message ? '' :
      `${+span.toFixed(3)} s selected · ${n} frames · ${Math.ceil(n / capacity)} print ${n <= capacity ? 'sheet' : 'sheets'}` +
      (n / span > 30 ? '. Closely spaced samples may repeat.' : '');
    const track = byId('trim-track').firstElementChild;
    track.style.left = percent(clamp(a || 0,0,duration),duration);
    track.style.width = percent(Math.max(0,Math.min(duration,b || 0)-Math.max(0,a || 0)),duration);
    if (count.validity.valid) slider.value = n;
    slider.style.setProperty('--fill', percent(+slider.value-2,118));
    error(message);
    return !message;
  }
  async function open(file, saved = null) {
    if (!bookMode) switchMode('book');
    pause();
    releaseDraft();
    if (!dialog.open) dialog.showModal();
    byId('source-name').textContent = file.name;
    byId('source-duration').textContent = '';
    byId('replace-hint').hidden = !photos.length;
    error();
    phase('reading');
    if (!file.size || !/\.mp4$/i.test(file.name)) {
      phase('invalid');
      error('Choose a non-empty MP4 video from this device.');
      return;
    }
    const controller = new AbortController();
    const signal = controller.signal;
    draft = {file,controller,url:URL.createObjectURL(file)};
    try {
      const header = await file.slice(0,12).arrayBuffer();
      signal.throwIfAborted();
      if (String.fromCharCode(...new Uint8Array(header).slice(4,8)) !== 'ftyp') throw new Error(invalidVideo);
      video.src = draft.url;
      video.load();
      await waitForVideo('canplay',signal);
      if (!Number.isFinite(video.duration) || video.duration < .001 || !video.videoWidth || !video.videoHeight) throw new Error(invalidVideo);
      const duration = Math.floor(video.duration * 1000) / 1000;
      draft.duration = duration;
      start.max = end.max = duration;
      start.value = saved?.start ?? 0;
      end.value = saved?.end ?? Math.min(4,duration);
      count.value = saved?.count ?? 24;
      byId('source-duration').textContent = duration + ' s';
      if (+start.value) video.currentTime = +start.value;
      phase('ready');
      validate();
    } catch (problem) {
      if (signal.aborted) return;
      releaseDraft();
      phase('invalid');
      error(problem.message || invalidVideo);
    }
  }
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = '';
    if (file) open(file);
  };
  byId('change-clip').onclick = () => picker.click();
  for (const button of document.querySelectorAll('[data-clip]')) {
    button.onclick = () => source ? open(source.file,source) : picker.click();
  }
  for (const field of [start,end]) {
    field.oninput = validate;
    field.onchange = () => {
      if (!field.validity.valid || !draft) return;
      video.pause();
      video.currentTime = field.valueAsNumber;
    };
    byId(field === start ? 'set-start' : 'set-end').onclick = () => {
      video.pause();
      field.value = Math.min(draft.duration,+video.currentTime.toFixed(3));
      validate();
    };
  }
  count.oninput = validate;
  slider.oninput = () => { count.value = slider.value; validate(); };


  // Sample [start, end) sequentially. At most one seek and one JPEG encode
  // are outstanding, regardless of the source video's size or duration.
  async function capture(signal, time, canvas, ctx, index) {
    signal.throwIfAborted();
    video.currentTime = time;
    await waitForVideo('seeked',signal);
    signal.throwIfAborted();
    ctx.drawImage(video,0,0,canvas.width,canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.94));
    signal.throwIfAborted();
    if (!blob) throw new Error('Could not encode this frame. Try a smaller video.');
    const name = 'Frame ' + String(index+1).padStart(3,'0') + ' · ' + time.toFixed(3) + ' s.jpg';
    const photo = await localPhoto(new File([blob],name,{type:'image/jpeg'}));
    if (!photo) throw new Error('Could not read the extracted image. Try a smaller video.');
    return photo;
  }
  byId('extract').onclick = async () => {
    if (!draft || !validate()) return;
    const {file,controller:{signal}} = draft;
    const settings = {file,start:+start.value,end:+end.value,count:+count.value};
    video.pause();
    phase('extracting');
    byId('cancel-clip').focus();
    const progress = byId('progress');
    progress.max = settings.count;
    progress.value = 0;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
    canvas.width = Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height = Math.max(1,Math.round(video.videoHeight*scale));
    const ctx = canvas.getContext('2d',{alpha:false});
    const incoming = [];
    try {
      if (!ctx) throw new Error('This browser cannot extract video frames.');
      for (let i=0; i<settings.count; i++) {
        byId('progress-label').textContent = `Creating frame ${i+1} of ${settings.count}…`;
        const t = settings.start + i*(settings.end-settings.start)/settings.count;
        incoming.push(await capture(signal,t,canvas,ctx,i));
        signal.throwIfAborted();
        progress.value = i+1;
      }
    } catch (problem) {
      incoming.forEach(release);
      if (signal.aborted) return;
      phase('ready');
      error(problem.message || invalidVideo);
      byId('extract').disabled = false;
      return;
    } finally {
      canvas.width = canvas.height = 0;
    }
    close();
    source = settings;
    selectPhoto(null);
    photos.forEach(release);
    photos = incoming;
    page = frame = 0;
    zoom = null;
    showTab('preview');
    renderLibrary();
    gallery.parentElement.scrollTop = 0;
    view(true);
    byId('play-book').focus({preventScroll:true});
    announce(`Created ${photos.length} frames on ${totalPages()} sheets. Press Play to flip through them.`);
  };

  return {
    get reading() { return reading; },
    get currentIndex() { return frame; },
    open, geometry, refresh, size, view, pause, jump, keydown,
    clear() { source = null; frame = 0; }
  };
})();
