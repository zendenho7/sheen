/**
 * How it looks, to choose from: dark or light, and the colour of what is on. In the settings and on the first run.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {column, row, words} from './parts.js';
import {ACCENTS} from './settingsList.js';

const CENTER = Clutter.ActorAlign.CENTER;

/** Two small desktops, a dark and a light one. It is GNOME's own setting, so programs follow. */
export function themes() {
    const store = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    const make = (name, scheme) => {
        const picture = new St.Widget({style_class: `sheen-theme ${name.toLowerCase()}`, layout_manager: new Clutter.FixedLayout()});
        for (const [style, x, y] of [['isle', 62, 7], ['window', 30, 24], ['dock', 38, 74]])
            picture.add_child(new St.Widget({style_class: `sheen-theme-${style}`, x, y}));
        const label = words('sheen-option-title', name);
        label.x_align = CENTER;
        const button = new St.Button({style_class: 'sheen-theme-key', can_focus: true, child: column('', picture, label), accessible_name: name});
        button.connect('clicked', () => {
            if (store.get_string('color-scheme') === scheme)
                return;
            Main.layoutManager.screenTransition.run();
            store.set_string('color-scheme', scheme);
        });
        return {button, scheme};
    };
    const both = [make('Dark', 'prefer-dark'), make('Light', 'default')];
    const holder = row('sheen-themes', ...both.map(({button}) => button));
    const show = () => both.forEach(({button, scheme}) => (button.checked = (store.get_string('color-scheme') === 'prefer-dark') === (scheme === 'prefer-dark')));
    store.connectObject('changed::color-scheme', show, holder);
    show();
    return holder;
}

/** The accents, as round buttons. */
export function accents(settings) {
    const buttons = Object.entries(ACCENTS).map(([name, [colour]]) => {
        const button = new St.Button({
            style_class: 'sheen-accent', can_focus: true, accessible_name: name, checked: settings.get('accent') === name,
            child: new St.Widget({style_class: 'sheen-accent-dot', style: `background-color: ${colour};`}),
        });
        button.connect('clicked', () => {
            buttons.forEach(other => (other.checked = other === button));
            settings.set('accent', name);
        });
        return button;
    });
    return row('sheen-accents', ...buttons);
}
