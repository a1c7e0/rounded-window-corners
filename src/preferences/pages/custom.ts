/**
 * @file Contains the implementation of the custom overrides page.
 * Handles creating override rows and binding them to settings for the corresponding
 * window.
 */

import type Gtk from 'gi://Gtk';
import type {AppRowCallbacks, AppRowClass} from '../widgets/app_row.js';
import type {PaddingsRowClass} from '../widgets/paddings_row.js';

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import {gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {getPref, setPref} from '../../utils/settings.js';
import {
    CustomSettingsRow,
    CustomSettingsRowClass,
} from '../widgets/custom_settings_row.js';

export const CustomPage = GObject.registerClass(
    {
        Template: GLib.uri_resolve_relative(
            import.meta.url,
            'custom.ui',
            GLib.UriFlags.NONE,
        ),
        GTypeName: 'PrefsCustom',
        InternalChildren: ['customGroup'],
    },
    class extends Adw.PreferencesPage {
        private declare _customGroup: Adw.PreferencesGroup;

        readonly #customWindowSettings = getPref(
            'custom-rounded-corner-settings',
        );
        readonly #boundRows = new WeakSet<CustomSettingsRowClass>();

        constructor() {
            super();

            for (const wmClass in this.#customWindowSettings) {
                this.addWindow(undefined, wmClass);
            }
        }

        /**
         * Add a new custom settings row for a window.
         * @param wmClass - The WM_CLASS of the window.
         */
        addWindow(_?: Gtk.Button, wmClass?: string) {
            const callbacks: AppRowCallbacks = {
                onDelete: row => this.#deleteWindowConfig(row),
                onWindowChange: (row, oldTitle, newTitle) =>
                    this.#changeWindow(row, oldTitle, newTitle),
            };

            const row = new CustomSettingsRow(callbacks);
            row.set_subtitle(wmClass ?? '');
            if (wmClass) {
                this.#bindRowSettings(row, wmClass);
            }
            this._customGroup.add(row);
        }

        /**
         * Delete custom overrides for a window.
         * @param row - The row to delete.
         */
        #deleteWindowConfig(row: AppRowClass) {
            delete this.#customWindowSettings[row.subtitle];
            this.#saveCustomSettings();
            this._customGroup.remove(row);
        }

        /**
         * Change the window that the override is applied to.
         * @param row - The row with the override to change.
         * @param oldWmClass - Current WM_CLASS of the override.
         * @param newWmClass - New WM_CLASS of the override.
         * @returns Whether the override was changed successfully.
         */
        #changeWindow(
            row: AppRowClass,
            oldWmClass: string,
            newWmClass: string,
        ) {
            // If overrides for the new window already exist, show an error.
            if (this.#customWindowSettings[newWmClass] !== undefined) {
                const win = this.root as unknown as Adw.PreferencesDialog;
                win.add_toast(
                    new Adw.Toast({
                        title: _(
                            `Can't add ${newWmClass} to the list, because it already there`,
                        ),
                    }),
                );
                return false;
            }

            if (oldWmClass === '') {
                // If the old WM_CLASS is empty, the override was just created,
                // so we need to initialize it with the values from global settings.
                this.#customWindowSettings[newWmClass] = getPref(
                    'global-rounded-corner-settings',
                );
            } else {
                // Otherwise, move the override to the new window.
                const cfg = this.#customWindowSettings[oldWmClass];
                delete this.#customWindowSettings[oldWmClass];
                this.#customWindowSettings[newWmClass] = cfg;
            }

            this.#bindRowSettings(row, newWmClass);
            this.#saveCustomSettings();

            return true;
        }

        #saveCustomSettings() {
            setPref(
                'custom-rounded-corner-settings',
                this.#customWindowSettings,
            );
        }

        /**
         * Bind widgets of the override row to the respective settings.
         * @param row - The row to bind.
         * @param wmClass - WM_CLASS of the window that the override is applied to.
         */
        #bindRowSettings(row: AppRowClass, wmClass: string) {
            if (!(row instanceof CustomSettingsRowClass)) {
                return;
            }
            const r = row as CustomSettingsRowClass;
            if (this.#boundRows.has(r)) {
                return;
            }
            this.#boundRows.add(r);

            const initialCfg = this.#customWindowSettings[wmClass];

            r.connect('notify::subtitle', (target: CustomSettingsRowClass) => {
                target.checkState();
            });
            r.enabledRow.set_active(initialCfg.enabled);
            r.enabledRow.connect(
                'notify::active',
                (switchRow: Adw.SwitchRow) => {
                    r.checkState();
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.enabled = switchRow.get_active();
                    this.#saveCustomSettings();
                },
            );

            const color = new Gdk.RGBA();
            [color.red, color.green, color.blue, color.alpha] =
                initialCfg.borderColor;

            r.borderColorButton.set_rgba(color);
            r.borderColorButton.connect(
                'notify::rgba',
                (_button: Gtk.ColorDialogButton) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    const rgba = r.borderColorButton.get_rgba();
                    cfg.borderColor = [
                        rgba.red,
                        rgba.green,
                        rgba.blue,
                        rgba.alpha,
                    ];
                    this.#saveCustomSettings();
                },
            );

            r.cornerRadius.set_value(initialCfg.borderRadius);
            r.cornerRadius.connect('value-changed', (adj: Gtk.Adjustment) => {
                const cfg = this.#customWindowSettings[r.subtitle];
                if (!cfg) return;
                cfg.borderRadius = adj.get_value();
                this.#saveCustomSettings();
            });
            r.cornerSmoothing.set_value(initialCfg.smoothing);
            r.cornerSmoothing.connect(
                'value-changed',
                (adj: Gtk.Adjustment) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.smoothing = adj.get_value();
                    this.#saveCustomSettings();
                },
            );
            r.keepForMaximized.set_active(
                initialCfg.keepRoundedCorners.maximized,
            );
            r.keepForMaximized.connect(
                'notify::active',
                (switchRow: Adw.SwitchRow) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.keepRoundedCorners.maximized = switchRow.get_active();
                    this.#saveCustomSettings();
                },
            );
            r.keepForFullscreen.set_active(
                initialCfg.keepRoundedCorners.fullscreen,
            );
            r.keepForFullscreen.connect(
                'notify::active',
                (switchRow: Adw.SwitchRow) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.keepRoundedCorners.fullscreen = switchRow.get_active();
                    this.#saveCustomSettings();
                },
            );
            r.paddings.paddingTop = initialCfg.padding.top;
            r.paddings.connect(
                'notify::padding-top',
                (paddingsRow: PaddingsRowClass) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.padding.top = paddingsRow.paddingTop;
                    this.#saveCustomSettings();
                },
            );
            r.paddings.paddingBottom = initialCfg.padding.bottom;
            r.paddings.connect(
                'notify::padding-bottom',
                (paddingsRow: PaddingsRowClass) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.padding.bottom = paddingsRow.paddingBottom;
                    this.#saveCustomSettings();
                },
            );
            r.paddings.paddingStart = initialCfg.padding.left;
            r.paddings.connect(
                'notify::padding-start',
                (paddingsRow: PaddingsRowClass) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.padding.left = paddingsRow.paddingStart;
                    this.#saveCustomSettings();
                },
            );
            r.paddings.paddingEnd = initialCfg.padding.right;
            r.paddings.connect(
                'notify::padding-end',
                (paddingsRow: PaddingsRowClass) => {
                    const cfg = this.#customWindowSettings[r.subtitle];
                    if (!cfg) return;
                    cfg.padding.right = paddingsRow.paddingEnd;
                    this.#saveCustomSettings();
                },
            );

            r.checkState();
        }
    },
);
