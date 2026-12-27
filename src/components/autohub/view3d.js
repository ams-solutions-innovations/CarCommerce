// Fullscreen 3D view of a listing: photos around the vehicle that change while
// dragging, and a panorama of the interior. The mobile app shows the same.
import { escHtml } from '../../utils/escHtml.js';

const TURN = 1.6; // Widths of the view for a full circle.
const WIDEST = 95 * Math.PI / 180;
const NARROWEST = 30 * Math.PI / 180;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Every fourth image first, so the vehicle can be turned before all of them arrive. */
export function loadingOrder(count) {
    const all = Array.from({ length: count }, (_, i) => i);
    return [4, 2, 1].flatMap((step, round, steps) => all.filter(i => i % step === 0 && (!round || i % steps[round - 1] !== 0)));
}

/** The loaded image closest to `place` on the circle. */
export function nearestLoaded(place, loaded) {
    const count = loaded.length;
    for (let away = 0; away <= count / 2; away++) {
        for (const index of [place - away, place + away]) {
            const at = ((index % count) + count) % count;
            if (loaded[at]) return at;
        }
    }
    return -1;
}

/** Keeps the empty top and bottom of a panorama out of sight. Angles in radians. */
export function withinPanorama(tilt, angle, width, height, lowest, highest) {
    const half = Math.atan(Math.tan(angle / 2) * height / Math.max(width, height));
    const low = lowest * Math.PI / 180 + half, high = highest * Math.PI / 180 - half;
    return low < high ? clamp(tilt, low, high) : (low + high) / 2;
}

const loadImage = async (url, cors) => {
    const image = new Image();
    if (cors) image.crossOrigin = 'anonymous';
    image.src = url;
    await image.decode();
    return image;
};

/** Fits the canvas to its box and calls `draw` with its size in pixels. */
function watchSize(canvas, draw) {
    const observer = new ResizeObserver(() => {
        const ratio = Math.min(window.devicePixelRatio || 1, 3);
        const { width, height } = canvas.getBoundingClientRect();
        canvas.width = Math.max(1, Math.round(width * ratio));
        canvas.height = Math.max(1, Math.round(height * ratio));
        draw();
    });
    observer.observe(canvas);
    return () => observer.disconnect();
}

/** Runs `step(seconds)` on every frame until it returns false. Returns how to stop it. */
function animate(step) {
    let id, before = performance.now();
    const next = now => {
        const more = step(Math.min(.05, (now - before) / 1000));
        before = now;
        if (more) id = requestAnimationFrame(next);
    };
    id = requestAnimationFrame(next);
    return () => cancelAnimationFrame(id);
}

function showSpin(stage, frames, words, { loading, failed }) {
    const canvas = stage.querySelector('canvas');
    const context = canvas.getContext('2d');
    const count = frames.length;
    const small = new Array(count), full = new Array(count);
    let place = 0, moving = false, closed = false, stop = () => {};

    const draw = () => {
        const wanted = ((Math.round(place) % count) + count) % count;
        const at = nearestLoaded(wanted, small);
        canvas.setAttribute('aria-valuenow', String(Math.round(wanted * 360 / count)));
        if (at < 0) return;
        // Full detail once the vehicle stands still.
        const image = moving ? small[at] : full[at];
        const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
        const scale = Math.min(canvas.width / width, canvas.height / height);
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, (canvas.width - width * scale) / 2, (canvas.height - height * scale) / 2, width * scale, height * scale);
        canvas.dataset.frame = String(at);
    };
    const unwatch = watchSize(canvas, draw);

    const order = loadingOrder(count);
    let done = 0;
    const load = async () => {
        while (order.length && !closed) {
            const index = order.shift();
            try {
                const image = await loadImage(frames[index]);
                const bitmap = await createImageBitmap(image, { resizeWidth: Math.min(960, image.naturalWidth), resizeQuality: 'medium' });
                if (closed) return bitmap.close();
                full[index] = image;
                small[index] = bitmap;
                if (!moving) draw();
            } catch { /* A missing image leaves a slightly larger step. */ }
            if (!closed) loading(++done / count);
        }
    };
    Promise.all(Array.from({ length: 6 }, load)).then(() => { if (!closed && !small.some(Boolean)) failed(); });

    Object.entries({ role: 'slider', tabindex: '0', 'aria-label': words.spin, 'aria-valuemin': '0', 'aria-valuemax': '359' })
        .forEach(([name, value]) => canvas.setAttribute(name, value));
    const perPixel = () => count / (canvas.clientWidth * TURN);
    let last = null, speed = 0;
    canvas.addEventListener('pointerdown', event => {
        stop();
        canvas.setPointerCapture(event.pointerId);
        last = { x: event.clientX, at: event.timeStamp };
        speed = 0;
        moving = true;
    });
    canvas.addEventListener('pointermove', event => {
        if (!last) return;
        const by = (event.clientX - last.x) * perPixel();
        const time = Math.max(1, event.timeStamp - last.at) / 1000;
        speed = speed * .4 + by / time * .6;
        place += by;
        last = { x: event.clientX, at: event.timeStamp };
        draw();
    });
    const release = event => {
        if (!last) return;
        // Held still before letting go.
        if (event.timeStamp - last.at > 80 || calm()) speed = 0;
        last = null;
        stop = animate(seconds => {
            place += speed * seconds;
            speed *= .05 ** seconds;
            moving = Math.abs(speed) > .5;
            draw();
            return moving;
        });
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('keydown', event => {
        const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!by) return;
        event.preventDefault();
        stop();
        moving = false;
        place += by;
        draw();
    });
    return () => { closed = true; stop(); unwatch(); small.forEach(bitmap => bitmap.close()); };
}

const VERTEX = 'attribute vec2 spot; void main() { gl_Position = vec4(spot, 0.0, 1.0); }';
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float heading;
uniform float tilt;
uniform float reach;
uniform sampler2D photo;
const float PI = 3.14159265359;
void main() {
  vec2 spot = (gl_FragCoord.xy / size * 2.0 - 1.0) * reach;
  spot.y *= size.y / size.x;
  vec3 look = normalize(vec3(spot, 1.0));
  float up = look.y * cos(tilt) + look.z * sin(tilt);
  float ahead = look.z * cos(tilt) - look.y * sin(tilt);
  float across = heading + atan(look.x, ahead);
  gl_FragColor = texture2D(photo, vec2(fract(across / (2.0 * PI) + 0.5), 0.5 - asin(clamp(up, -1.0, 1.0)) / PI));
}`;

function program(gl) {
    const result = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(result, shader);
    }
    gl.linkProgram(result);
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(result));
    gl.useProgram(result);
    return result;
}

/** The panorama as large as the graphics card takes it. */
function fitted(image, limit) {
    if (image.naturalWidth <= limit) return image;
    const canvas = document.createElement('canvas');
    canvas.width = limit;
    canvas.height = limit / 2;
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
}

function showPanorama(stage, { url, lowest, highest }, words, { loading, failed }) {
    const canvas = stage.querySelector('canvas');
    let heading = 0, tilt = 0, angle = 80 * Math.PI / 180, closed = false;
    let draw = () => {};
    const unwatch = watchSize(canvas, () => draw());

    (async () => {
        const image = await loadImage(url, true);
        if (closed) return;
        const gl = canvas.getContext('webgl', { antialias: false });
        const used = program(gl);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const spot = gl.getAttribLocation(used, 'spot');
        gl.enableVertexAttribArray(spot);
        gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, fitted(image, gl.getParameter(gl.MAX_TEXTURE_SIZE)));
        for (const [name, value] of [['MIN_FILTER', 'LINEAR'], ['MAG_FILTER', 'LINEAR'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) {
            gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + name], gl[value]);
        }
        const at = Object.fromEntries(['size', 'heading', 'tilt', 'reach'].map(name => [name, gl.getUniformLocation(used, name)]));
        draw = () => {
            const { width, height } = canvas;
            tilt = withinPanorama(tilt, angle, width, height, lowest, highest);
            gl.viewport(0, 0, width, height);
            gl.uniform2f(at.size, width, height);
            gl.uniform1f(at.heading, heading);
            gl.uniform1f(at.tilt, tilt);
            gl.uniform1f(at.reach, Math.tan(angle / 2) * width / Math.max(width, height));
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            canvas.dataset.heading = String(Math.round(heading * 180 / Math.PI));
        };
        draw();
        loading(1);
    })().catch(() => { if (!closed) failed(); });

    canvas.setAttribute('role', 'img');
    canvas.setAttribute('tabindex', '0');
    canvas.setAttribute('aria-label', words.look);
    const turn = (x, y) => {
        const perPixel = angle / Math.max(canvas.clientWidth, canvas.clientHeight);
        heading -= x * perPixel;
        tilt += y * perPixel;
        draw();
    };
    const zoom = by => { angle = clamp(angle / by, NARROWEST, WIDEST); draw(); };
    const pointers = new Map();
    const spread = () => {
        const [a, b] = [...pointers.values()];
        return Math.hypot(a.x - b.x, a.y - b.y);
    };
    canvas.addEventListener('pointerdown', event => {
        canvas.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    });
    canvas.addEventListener('pointermove', event => {
        const before = pointers.get(event.pointerId);
        if (!before) return;
        const apart = pointers.size === 2 ? spread() : 0;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        turn((event.clientX - before.x) / pointers.size, (event.clientY - before.y) / pointers.size);
        if (apart) zoom(spread() / apart);
    });
    for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, event => pointers.delete(event.pointerId));
    canvas.addEventListener('wheel', event => { event.preventDefault(); zoom(Math.exp(-event.deltaY / 800)); }, { passive: false });
    canvas.addEventListener('keydown', event => {
        const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[event.key];
        if (step) turn(...step);
        else if (event.key === '+') zoom(1.2);
        else if (event.key === '-') zoom(1 / 1.2);
        else return;
        event.preventDefault();
    });
    return () => { closed = true; unwatch(); canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext(); };
}

export function open3dView(view, words, title = '') {
    const box = document.createElement('dialog');
    box.className = 'ah-lightbox ah-view3d';
    box.setAttribute('aria-label', [words.open, title].filter(Boolean).join(': '));
    const parts = ['exterior', 'interior'].filter(part => view[part]);
    box.innerHTML = `
        <div class="ah-lightbox-top">
            ${parts.length > 1 ? `<div class="ah-view3d-parts" role="group" aria-label="${escHtml(words.open)}">${parts.map(part =>
        `<button type="button" data-part="${part}">${escHtml(words[part])}</button>`).join('')}</div>` : `<span>${escHtml(words[parts[0]])}</span>`}
            <button type="button" class="ah-lightbox-close" aria-label="${escHtml(words.close)}"><svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        </div>
        <div class="ah-view3d-stage"></div>
        <p class="ah-view3d-hint"></p>`;
    const stage = box.querySelector('.ah-view3d-stage');
    const hint = box.querySelector('.ah-view3d-hint');
    let leave = () => {};
    const show = part => {
        leave();
        // A canvas keeps its first kind of drawing, so every part gets its own.
        stage.innerHTML = `<canvas></canvas><progress max="1" aria-label="${escHtml(words.loading)}"></progress>`;
        hint.textContent = part === 'exterior' ? words.spinHint : words.lookHint;
        box.querySelectorAll('[data-part]').forEach(button => {
            button.classList.toggle('active', button.dataset.part === part);
            button.setAttribute('aria-pressed', String(button.dataset.part === part));
        });
        const progress = stage.querySelector('progress');
        const report = {
            loading: share => { progress.value = share; if (share >= 1) progress.remove(); },
            failed: () => {
                stage.innerHTML = `<div class="ah-view3d-failed" role="alert"><p>${escHtml(words.failed)}</p><button type="button">${escHtml(words.retry)}</button></div>`;
                stage.querySelector('button').addEventListener('click', () => show(part));
            },
        };
        leave = part === 'exterior' ? showSpin(stage, view.exterior, words, report) : showPanorama(stage, view.interior, words, report);
    };
    const close = () => box.close();
    box.addEventListener('close', () => {
        leave();
        document.removeEventListener('routeChanged', close);
        document.body.classList.remove('ah-lightbox-open');
        box.remove();
    });
    box.querySelector('.ah-lightbox-close').addEventListener('click', close);
    box.querySelectorAll('[data-part]').forEach(button => button.addEventListener('click', () => {
        if (!button.classList.contains('active')) show(button.dataset.part);
    }));
    document.addEventListener('routeChanged', close);
    document.body.classList.add('ah-lightbox-open');
    document.body.append(box);
    // Focus stays inside and returns to the button after closing.
    box.showModal();
    show(parts[0]);
}
