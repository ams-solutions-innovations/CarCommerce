// Dynamic paintwork pill styling for Advanced Search — Carcommerce
// Adapts "Vrsta barve" (Metallic, Navadna, Biserna, Mat) pills to the currently selected exterior color.
// If 0 or >1 colors are selected, pills fall back to the default descriptive automotive finish palette.

export const PAINTWORK_PALETTES = {
    default: {
        Metallic: {
            bg: 'linear-gradient(135deg, #475569 0%, #94a3b8 20%, #f8fafc 42%, #e2e8f0 55%, #64748b 78%, #334155 100%)',
            border: '1px solid #64748b',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.9)',
            shadow: '0 3px 8px rgba(71, 85, 105, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.8)',
            activeRing: '#2563eb',
        },
        Navadna: {
            bg: '#ffffff',
            border: '1px solid #cbd5e1',
            color: '#0f172a',
            textShadow: 'none',
            shadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
            activeRing: '#2563eb',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #fdf4ff 0%, #ede9fe 25%, #ccfbf1 50%, #fef3c7 75%, #fae8ff 100%)',
            border: '1px solid #c084fc',
            color: '#3b0764',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.8)',
            shadow: '0 2px 8px rgba(192, 132, 252, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.9)',
            activeRing: '#a855f7',
        },
        Mat: {
            bg: '#27272a',
            border: '1px solid #3f3f46',
            color: '#f4f4f5',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.4)',
            activeRing: '#ffffff',
        },
    },
    crna: {
        Metallic: {
            bg: 'linear-gradient(135deg, #09090b 0%, #27272a 35%, #71717a 50%, #18181b 68%, #09090b 100%)',
            border: '1px solid #71717a',
            color: '#ffffff',
            textShadow: '0 1px 3px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(0, 0, 0, 0.5), inset 0 1px 1px rgba(255, 255, 255, 0.5)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#09090b',
            border: '1px solid #27272a',
            color: '#ffffff',
            textShadow: '0 1px 3px rgba(0, 0, 0, 0.9)',
            shadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #09090b 0%, #1e1b4b 35%, #4338ca 55%, #1e1b4b 75%, #09090b 100%)',
            border: '1px solid #6366f1',
            color: '#ffffff',
            textShadow: '0 1px 3px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(30, 27, 75, 0.45), inset 0 1px 1px rgba(255, 255, 255, 0.4)',
            activeRing: '#818cf8',
        },
        Mat: {
            bg: '#18181b',
            border: '1px solid #27272a',
            color: '#f4f4f5',
            textShadow: '0 1px 3px rgba(0, 0, 0, 0.9)',
            shadow: 'inset 0 2px 5px rgba(0, 0, 0, 0.6)',
            activeRing: '#ffffff',
        },
    },
    bela: {
        Metallic: {
            bg: 'linear-gradient(135deg, #e2e8f0 0%, #ffffff 35%, #cbd5e1 52%, #f8fafc 70%, #94a3b8 100%)',
            border: '1px solid #94a3b8',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.9)',
            shadow: '0 3px 8px rgba(148, 163, 184, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.9)',
            activeRing: '#2563eb',
        },
        Navadna: {
            bg: '#ffffff',
            border: '1.5px solid #cbd5e1',
            color: '#0f172a',
            textShadow: 'none',
            shadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
            activeRing: '#2563eb',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #ffffff 0%, #fdf2f8 25%, #ede9fe 50%, #e0f2fe 75%, #ffffff 100%)',
            border: '1px solid #cbd5e1',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.9)',
            shadow: '0 3px 8px rgba(244, 114, 182, 0.2), inset 0 1px 1px rgba(255, 255, 255, 0.9)',
            activeRing: '#ec4899',
        },
        Mat: {
            bg: '#f1f5f9',
            border: '1.5px solid #cbd5e1',
            color: '#0f172a',
            textShadow: 'none',
            shadow: 'inset 0 1px 3px rgba(0, 0, 0, 0.12)',
            activeRing: '#2563eb',
        },
    },
    siva: {
        Metallic: {
            bg: 'linear-gradient(135deg, #1e293b 0%, #475569 35%, #cbd5e1 50%, #334155 68%, #0f172a 100%)',
            border: '1px solid #64748b',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(30, 41, 59, 0.4), inset 0 1px 1px rgba(255, 255, 255, 0.6)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#64748b',
            border: '1px solid #475569',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 2px 6px rgba(51, 65, 85, 0.3)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #334155 0%, #4f46e5 35%, #a5b4fc 52%, #334155 75%, #1e293b 100%)',
            border: '1px solid #6366f1',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 3px 10px rgba(79, 70, 229, 0.35)',
            activeRing: '#ffffff',
        },
        Mat: {
            bg: '#374151',
            border: '1px solid #4b5563',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.35)',
            activeRing: '#ffffff',
        },
    },
    srebrna: {
        Metallic: {
            bg: 'linear-gradient(135deg, #64748b 0%, #cbd5e1 28%, #ffffff 48%, #94a3b8 68%, #e2e8f0 100%)',
            border: '1px solid #94a3b8',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.9)',
            shadow: '0 3px 8px rgba(100, 116, 139, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.8)',
            activeRing: '#2563eb',
        },
        Navadna: {
            bg: '#cbd5e1',
            border: '1px solid #94a3b8',
            color: '#0f172a',
            textShadow: 'none',
            shadow: '0 1px 3px rgba(0, 0, 0, 0.08)',
            activeRing: '#2563eb',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #cbd5e1 0%, #ede9fe 35%, #e0f2fe 65%, #f1f5f9 100%)',
            border: '1px solid #a5b4fc',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.8)',
            shadow: '0 2px 8px rgba(165, 180, 252, 0.25)',
            activeRing: '#6366f1',
        },
        Mat: {
            bg: '#94a3b8',
            border: '1px solid #64748b',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.5)',
            shadow: 'inset 0 1px 3px rgba(0, 0, 0, 0.2)',
            activeRing: '#2563eb',
        },
    },
    rdeca: {
        Metallic: {
            bg: 'linear-gradient(135deg, #450a0a 0%, #991b1b 22%, #dc2626 40%, #fca5a5 52%, #ef4444 65%, #7f1d1d 85%, #450a0a 100%)',
            border: '1px solid #f87171',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(220, 38, 38, 0.45), inset 0 1px 1px rgba(255, 255, 255, 0.7)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#dc2626',
            border: '1px solid #b91c1c',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 2px 6px rgba(220, 38, 38, 0.35)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #4c0519 0%, #be123c 35%, #fb7185 52%, #f59e0b 72%, #4c0519 100%)',
            border: '1px solid #fb7185',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(225, 29, 72, 0.4)',
            activeRing: '#ffffff',
        },
        Mat: {
            bg: '#991b1b',
            border: '1px solid #7f1d1d',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.4)',
            activeRing: '#ffffff',
        },
    },
    modra: {
        Metallic: {
            bg: 'linear-gradient(135deg, #0c1b30 0%, #1e3a8a 18%, #2563eb 38%, #93c5fd 50%, #3b82f6 64%, #1d4ed8 82%, #0c1b30 100%)',
            border: '1px solid #60a5fa',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(37, 99, 235, 0.45), inset 0 1px 1px rgba(255, 255, 255, 0.7)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#2563eb',
            border: '1px solid #1d4ed8',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 2px 6px rgba(37, 99, 235, 0.35)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #1e1b4b 0%, #2563eb 30%, #38bdf8 52%, #818cf8 72%, #1e1b4b 100%)',
            border: '1px solid #818cf8',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 3px 10px rgba(99, 102, 241, 0.35)',
            activeRing: '#ffffff',
        },
        Mat: {
            bg: '#1e3a8a',
            border: '1px solid #172554',
            color: '#f8fafc',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.7)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.45)',
            activeRing: '#ffffff',
        },
    },
    zelena: {
        Metallic: {
            bg: 'linear-gradient(135deg, #022c22 0%, #065f46 22%, #059669 40%, #a7f3d0 52%, #10b981 65%, #047857 85%, #022c22 100%)',
            border: '1px solid #34d399',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(5, 150, 105, 0.4), inset 0 1px 1px rgba(255, 255, 255, 0.7)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#16a34a',
            border: '1px solid #15803d',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 2px 6px rgba(22, 163, 74, 0.35)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #022c22 0%, #059669 35%, #facc15 52%, #047857 75%, #022c22 100%)',
            border: '1px solid #34d399',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 3px 10px rgba(5, 150, 105, 0.35)',
            activeRing: '#ffffff',
        },
        Mat: {
            bg: '#166534',
            border: '1px solid #14532d',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.4)',
            activeRing: '#ffffff',
        },
    },
    rjava: {
        Metallic: {
            bg: 'linear-gradient(135deg, #1c0a00 0%, #78350f 25%, #d97706 42%, #fed7aa 52%, #b45309 68%, #1c0a00 100%)',
            border: '1px solid #d97706',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(120, 53, 15, 0.4), inset 0 1px 1px rgba(255, 255, 255, 0.7)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#7c4a2d',
            border: '1px solid #542507',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 2px 6px rgba(124, 74, 45, 0.35)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #1c0a00 0%, #9a3412 35%, #f59e0b 52%, #78350f 75%, #1c0a00 100%)',
            border: '1px solid #ea580c',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 3px 10px rgba(154, 52, 18, 0.35)',
            activeRing: '#ffffff',
        },
        Mat: {
            bg: '#542507',
            border: '1px solid #381a07',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.4)',
            activeRing: '#ffffff',
        },
    },
    rumena: {
        Metallic: {
            bg: 'linear-gradient(135deg, #713f12 0%, #ca8a04 22%, #facc15 40%, #fef9c3 52%, #eab308 65%, #a16207 85%, #713f12 100%)',
            border: '1px solid #facc15',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.8)',
            shadow: '0 3px 8px rgba(202, 138, 4, 0.3), inset 0 1px 1px rgba(255, 255, 255, 0.8)',
            activeRing: '#ca8a04',
        },
        Navadna: {
            bg: '#facc15',
            border: '1px solid #eab308',
            color: '#0f172a',
            textShadow: 'none',
            shadow: '0 1px 4px rgba(0, 0, 0, 0.12)',
            activeRing: '#ca8a04',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #ca8a04 0%, #fde047 35%, #ffffff 52%, #facc15 75%, #854d0e 100%)',
            border: '1px solid #facc15',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.8)',
            shadow: '0 3px 8px rgba(234, 179, 8, 0.3)',
            activeRing: '#ca8a04',
        },
        Mat: {
            bg: '#eab308',
            border: '1px solid #ca8a04',
            color: '#0f172a',
            textShadow: '0 1px 0 rgba(255, 255, 255, 0.5)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.2)',
            activeRing: '#ca8a04',
        },
    },
    oranzna: {
        Metallic: {
            bg: 'linear-gradient(135deg, #431407 0%, #9a3412 22%, #ea580c 40%, #ffedd5 52%, #f97316 65%, #c2410c 85%, #431407 100%)',
            border: '1px solid #fb923c',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(234, 88, 12, 0.4), inset 0 1px 1px rgba(255, 255, 255, 0.7)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#f97316',
            border: '1px solid #ea580c',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 2px 6px rgba(249, 115, 22, 0.35)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #431407 0%, #f97316 35%, #fef08a 52%, #ea580c 75%, #431407 100%)',
            border: '1px solid #fb923c',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 3px 10px rgba(249, 115, 22, 0.35)',
            activeRing: '#ffffff',
        },
        Mat: {
            bg: '#c2410c',
            border: '1px solid #9a3412',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.35)',
            activeRing: '#ffffff',
        },
    },
    vijolicna: {
        Metallic: {
            bg: 'linear-gradient(135deg, #2e1065 0%, #581c87 22%, #7c3aed 40%, #f3e8ff 52%, #9333ea 65%, #6b21a8 85%, #2e1065 100%)',
            border: '1px solid #a855f7',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
            shadow: '0 3px 10px rgba(124, 58, 237, 0.4), inset 0 1px 1px rgba(255, 255, 255, 0.7)',
            activeRing: '#ffffff',
        },
        Navadna: {
            bg: '#7c3aed',
            border: '1px solid #6d28d9',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 2px 6px rgba(124, 58, 237, 0.35)',
            activeRing: '#ffffff',
        },
        Pearl: {
            bg: 'linear-gradient(135deg, #1e1b4b 0%, #7c3aed 35%, #f472b6 52%, #9333ea 72%, #1e1b4b 100%)',
            border: '1px solid #c084fc',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: '0 3px 10px rgba(147, 51, 234, 0.35)',
            activeRing: '#ffffff',
        },
        Mat: {
            bg: '#6d28d9',
            border: '1px solid #581c87',
            color: '#ffffff',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.8)',
            shadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.35)',
            activeRing: '#ffffff',
        },
    },
};

export function normalizeColorKey(colorName) {
    if (!colorName) return 'default';
    const normalized = String(colorName)
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, ''); // strip diacritics: č->c, ž->z, etc.

    if (normalized === 'crna' || normalized === 'black') return 'crna';
    if (normalized === 'bela' || normalized === 'white') return 'bela';
    if (normalized === 'siva' || normalized === 'grey' || normalized === 'gray') return 'siva';
    if (normalized === 'srebrna' || normalized === 'silver') return 'srebrna';
    if (normalized === 'rdeca' || normalized === 'red') return 'rdeca';
    if (normalized === 'modra' || normalized === 'blue') return 'modra';
    if (normalized === 'zelena' || normalized === 'green') return 'zelena';
    if (normalized === 'rjava' || normalized === 'brown') return 'rjava';
    if (normalized === 'rumena' || normalized === 'yellow') return 'rumena';
    if (normalized === 'oranzna' || normalized === 'orange') return 'oranzna';
    if (normalized === 'vijolicna' || normalized === 'purple' || normalized === 'violet') return 'vijolicna';
    return 'default';
}

export function getPaintworkPaletteForColor(colorName) {
    const key = normalizeColorKey(colorName);
    return PAINTWORK_PALETTES[key] || PAINTWORK_PALETTES.default;
}

export function applyPaintworkPalette(chips, colorName) {
    const palette = getPaintworkPaletteForColor(colorName);
    if (!chips) return;

    chips.forEach(chip => {
        const paint = chip.getAttribute('data-paint') || chip.querySelector('input')?.value;
        const style = palette[paint] || PAINTWORK_PALETTES.default[paint];
        if (!style) return;

        chip.style.setProperty('--pw-bg', style.bg);
        chip.style.setProperty('--pw-border', style.border);
        chip.style.setProperty('--pw-color', style.color);
        chip.style.setProperty('--pw-shadow', style.shadow || 'none');
        chip.style.setProperty('--pw-text-shadow', style.textShadow || 'none');
        chip.style.setProperty('--pw-active-ring', style.activeRing || (style.color === '#ffffff' ? '#ffffff' : '#2563eb'));
    });
}

export function bindPaintworkColorDynamics(root = document) {
    const paintworkChips = root.querySelectorAll('.adv-chip-paintwork');
    if (!paintworkChips.length) return;

    const form = root.querySelector('#advancedSearchForm') || (root.closest && root.closest('#advancedSearchForm')) || document.getElementById('advancedSearchForm');

    function update() {
        const checkedColorInputs = Array.from(root.querySelectorAll('input[name="color"]:checked'));
        // If exactly ONE color is selected -> use that color's palette.
        // If 0 or >1 colors are selected -> return to default palette.
        const singleColor = checkedColorInputs.length === 1 ? checkedColorInputs[0].value : null;
        applyPaintworkPalette(paintworkChips, singleColor);

        // Update color summary in header
        const colorSummary = root.querySelector('#colorSummary');
        if (colorSummary) {
            colorSummary.textContent = checkedColorInputs.length === 0 ? 'Vse' : checkedColorInputs.map(i => i.value).join(', ');
        }

        // Apply finish overlay to color swatches based on selected paintwork
        const checkedPaintwork = Array.from(root.querySelectorAll('input[name="paintwork"]:checked')).map(i => i.value);
        const swatches = root.querySelectorAll('.sw2');
        swatches.forEach(sw => {
            sw.classList.remove('finish-metallic', 'finish-mat', 'finish-pearl');
            if (checkedPaintwork.includes('Metallic')) {
                sw.classList.add('finish-metallic');
            } else if (checkedPaintwork.includes('Mat')) {
                sw.classList.add('finish-mat');
            } else if (checkedPaintwork.includes('Pearl')) {
                sw.classList.add('finish-pearl');
            }
        });

        // Sync chip active classes
        paintworkChips.forEach(chip => {
            const inp = chip.querySelector('input');
            if (inp) {
                chip.classList.toggle('on', inp.checked);
                chip.classList.toggle('active', inp.checked);
            }
        });
    }

    root.querySelectorAll('input[name="color"]').forEach(input => {
        if (!input.dataset.paintDynamicsBound) {
            input.dataset.paintDynamicsBound = 'true';
            input.addEventListener('change', update);
        }
    });

    root.querySelectorAll('input[name="paintwork"]').forEach(input => {
        if (!input.dataset.paintDynamicsBound) {
            input.dataset.paintDynamicsBound = 'true';
            input.addEventListener('change', update);
        }
    });

    if (form && !form.dataset.paintDynamicsResetBound) {
        form.dataset.paintDynamicsResetBound = 'true';
        form.addEventListener('reset', () => {
            setTimeout(update, 0);
        });
    }

    // Run once on initialization
    update();
}
