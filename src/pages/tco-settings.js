/**
 * TCO Settings Page
 * Allow users to configure their ownership cost preferences
 */

import React from 'react';
import { mountReactComponent } from '../core/reactRootTracker.js';
import TCOPreferencesPanel from '../components/TCOPreferencesPanel.jsx';
import { currentUser } from '../lib/currentUser.js';
import { navigateTo } from '../router.js';
import { t } from '../core/i18n.js';

export async function initTCOSettingsPage() {
    const container = document.getElementById('app-container');
    if (!container) return;

    // currentUser() is seeded asynchronously; wait for the app's auth bootstrap on direct loads.
    const user = currentUser() || await window.__authReady;
    if (!user) {
        navigateTo('/prijava');
        return;
    }

    // Render container
    container.innerHTML = `
        <div class="tco-settings" style="padding:2rem 1rem;">
            <div style="max-width:700px;margin:0 auto;">
                <!-- Header -->
                <div style="display:flex;align-items:center;gap:1rem;margin-bottom:3rem;">
                    <a href="/dashboard" aria-label="${t('btn_back', 'Nazaj')}" style="flex-shrink:0;width:44px;height:44px;border-radius:50%;background:var(--tco-field);border:1.5px solid var(--tco-line);display:flex;align-items:center;justify-content:center;text-decoration:none;color:var(--tco-ink);"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg></a>
                    <div>
                        <h1 style="margin:0;font-size:1.8rem;font-weight:700;color:var(--tco-ink);">
                            ${t('tco_settings_title') || 'TCO Settings'}
                        </h1>
                        <p style="margin:0.25rem 0 0;color:var(--tco-muted);font-size:0.9rem;">
                            ${t('tco_settings_subtitle') || 'Configure your vehicle cost estimates'}
                        </p>
                    </div>
                </div>

                <!-- Preferences Panel -->
                <div id="tco-settings-root"></div>
            </div>
        </div>
    `;

    // Mount React component
    const settingsRoot = document.getElementById('tco-settings-root');
    mountReactComponent('tco-settings-root',
        React.createElement(TCOPreferencesPanel, {
            onSave: () => {
                // Notify parent app that preferences were updated
                if (window.updateTCOPreferences) {
                    window.updateTCOPreferences();
                }
            }
        })
    );
}
