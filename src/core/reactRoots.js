// Mounted React roots by container id. Kept apart from reactRootTracker.js so
// that leaving a page does not require React on pages that never used it.
export const activeRoots = new Map();

/**
 * Unmounts all currently active tracked React roots.
 * Safe to call before replacing the DOM container contents.
 */
export function unmountAllReactRoots() {
    activeRoots.forEach((root, id) => {
        try {
            root.unmount();
        } catch (err) {
            console.warn(`[ReactRootTracker] Error unmounting root ${id}:`, err);
        }
    });
    activeRoots.clear();
}
