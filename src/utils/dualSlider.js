// Two handles on a track that follow, and fill, a pair of number inputs.
import { parseFormattedNumber } from './inputFormatters.js';

/**
 * Pointer events with capture (mouse, touch, pen); a tap on the track moves the
 * nearest handle, arrow keys nudge the value. `min`, `max` and `step` may be
 * functions (the power slider switches between kW and KM). `single` uses only the
 * first handle. A handle at the end of the track empties its input ("no limit").
 * Send the slider an `sl:sync` event after changing the inputs in code.
 * Returns a function that puts both handles back to the ends.
 */
export function setupDualSlider({ sliderId, inputFromId, inputToId, min, max, step = 1, unit = '', formatNum = false, summaryId, single = false, ticks = null }) {
    const slider = document.getElementById(sliderId);
    if (!slider) return;
    const inputFrom = inputFromId ? document.getElementById(inputFromId) : null;
    const inputTo = inputToId ? document.getElementById(inputToId) : null;
    const summary = summaryId ? document.getElementById(summaryId) : null;
    const fill = slider.querySelector('.sl-f');
    const handles = slider.querySelectorAll('.handle');
    if (!fill || handles.length < (single ? 1 : 2)) return;
    if (slider.dataset.slBound) return;
    slider.dataset.slBound = '1';

    // Tick labels sit at their true value position (not evenly spaced), so they always match the handles.
    const tickEl = ticks && slider.nextElementSibling && slider.nextElementSibling.classList.contains('tk') ? slider.nextElementSibling : null;
    if (tickEl) {
        const mn0 = typeof min === 'function' ? min() : min;
        const mx0 = typeof max === 'function' ? max() : max;
        tickEl.style.cssText += ';display:block;position:relative;height:16px';
        tickEl.innerHTML = '';
        ticks.forEach((t) => {
            const pct = ((t.v - mn0) / (mx0 - mn0)) * 100;
            const s = document.createElement('span');
            s.textContent = t.label;
            const pos = pct <= 0 ? 'left:0' : pct >= 100 ? 'right:0' : `left:${pct}%;transform:translateX(-50%)`;
            s.style.cssText = `position:absolute;top:0;white-space:nowrap;${pos}`;
            tickEl.appendChild(s);
        });
    }

    const handleMin = handles[0];
    const handleMax = single ? null : handles[1];
    if (single && handles[1]) handles[1].style.display = 'none';
    const getMin = () => (typeof min === 'function' ? min() : min);
    const getMax = () => (typeof max === 'function' ? max() : max);
    const getStep = () => (typeof step === 'function' ? step() : step);
    const fmt = (v) => (formatNum ? v.toLocaleString('sl-SI', { useGrouping: 'always' }) : String(v));
    let pMin = 0;
    let pMax = 100;

    const valToPct = (val) => {
        if (val == null || isNaN(val) || val === '') return null;
        const mn = getMin();
        const mx = getMax();
        return ((Math.max(mn, Math.min(mx, Number(val))) - mn) / (mx - mn)) * 100;
    };
    const pctToVal = (pct) => {
        const mn = getMin();
        const mx = getMax();
        const stp = getStep();
        const stepped = Math.round((mn + (pct / 100) * (mx - mn)) / stp) * stp;
        return Math.max(mn, Math.min(mx, stepped));
    };

    function render() {
        handleMin.style.left = `${pMin}%`;
        fill.style.left = `${pMin}%`;
        if (handleMax) handleMax.style.left = `${pMax}%`;
        fill.style.right = `${100 - pMax}%`;
        const setAria = (h, pct) => {
            h.setAttribute('role', 'slider');
            h.setAttribute('aria-valuemin', String(getMin()));
            h.setAttribute('aria-valuemax', String(getMax()));
            h.setAttribute('aria-valuenow', String(pctToVal(pct)));
        };
        setAria(handleMin, pMin);
        if (handleMax) setAria(handleMax, pMax);
        if (!summary) return;
        const vMin = pctToVal(pMin);
        const vMax = pctToVal(pMax);
        const u = unit ? ` ${unit}` : '';
        if (pMin <= 0 && pMax >= 100) summary.textContent = 'Vse';
        else if (pMin <= 0) summary.textContent = `do ${fmt(vMax)}${u}`;
        else if (pMax >= 100) summary.textContent = `od ${fmt(vMin)}${u}`;
        else summary.textContent = `${fmt(vMin)} – ${fmt(vMax)}${u}`;
    }

    function syncFromInputs() {
        const read = (inp) => (inp && inp.value !== '' ? (formatNum ? parseFormattedNumber(inp.value) : Number(inp.value)) : null);
        const vMin = read(inputFrom);
        const vMax = read(inputTo);
        pMin = vMin ? (valToPct(vMin) ?? 0) : 0;
        pMax = single ? 100 : (vMax ? (valToPct(vMax) ?? 100) : 100);
        if (pMin > pMax) [pMin, pMax] = [pMax, pMin];
        render();
    }

    function writeInput(inp, pct, isMin) {
        if (!inp) return;
        const atEdge = isMin ? pct <= 0 : pct >= 100;
        inp.value = atEdge ? '' : fmt(pctToVal(pct));
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function pctFromEvent(e) {
        const rect = slider.getBoundingClientRect();
        return Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    }

    function apply(which, pct) {
        if (which === 'min') {
            pMin = single ? pct : Math.min(pct, pMax);
            writeInput(inputFrom, pMin, true);
        } else {
            pMax = Math.max(pct, pMin);
            writeInput(inputTo, pMax, false);
        }
        render();
    }

    function bindHandle(h, which) {
        let dragging = false;
        let startPct = 0;
        let resolved = which; // when both handles overlap, the direction of the first move decides
        h.style.touchAction = 'none';
        h.addEventListener('pointerdown', (e) => {
            if (e.button != null && e.button > 0) return;
            e.preventDefault();
            e.stopPropagation();
            dragging = true;
            startPct = pctFromEvent(e);
            resolved = which;
            try { h.setPointerCapture(e.pointerId); } catch { /* ignore */ }
            h.classList.add('dragging');
        });
        h.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const pct = pctFromEvent(e);
            if (!single && pMin === pMax && Math.abs(pct - startPct) > 0.5) {
                resolved = pct < pMin ? 'min' : 'max';
            }
            apply(resolved, pct);
        });
        const end = (e) => {
            if (!dragging) return;
            dragging = false;
            h.classList.remove('dragging');
            try { h.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
        };
        h.addEventListener('pointerup', end);
        h.addEventListener('pointercancel', end);
        h.addEventListener('keydown', (e) => {
            const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0);
            if (!dir) return;
            e.preventDefault();
            const cur = which === 'min' ? pMin : pMax;
            const stepPct = (getStep() / (getMax() - getMin())) * 100;
            apply(which, Math.max(0, Math.min(100, cur + dir * stepPct)));
        });
    }
    bindHandle(handleMin, 'min');
    if (handleMax) bindHandle(handleMax, 'max');

    // Tap on the track → move the nearest handle (click does not fire on scroll gestures).
    slider.addEventListener('click', (e) => {
        if (e.target.closest('.handle')) return;
        const pct = pctFromEvent(e);
        const which = single || Math.abs(pct - pMin) <= Math.abs(pct - pMax) ? 'min' : 'max';
        apply(which, pct);
    });

    [inputFrom, inputTo].forEach(inp => {
        if (!inp) return;
        inp.addEventListener('change', syncFromInputs);
        inp.addEventListener('input', syncFromInputs);
    });
    slider.addEventListener('sl:sync', syncFromInputs);

    syncFromInputs();
    return () => { pMin = 0; pMax = 100; render(); };
}
