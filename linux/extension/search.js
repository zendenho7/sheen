/**
 * Search: apps, files, settings, sums, timers and the web, in one list.
 *
 * Apps, files, settings and sums are found by what GNOME's own overview asks, so what is switched off under Search in
 * Ubuntu's settings stays out here too. Start at `searchPanel`.
 */
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Finder} from './finder.js';
import {minutesIn} from './moments.js';

const APPS = 'applications';
const FILES = 'org.gnome.Nautilus.desktop';
/** How many each one may show. */
const MOST = {[APPS]: 5, [FILES]: 7};
const OTHERS = 2;
/** How many files are looked at to find those worth showing: what programs put into these folders is not. */
const LOOKED = 40;
const CLUTTER = /\/(?:node_modules|target|dist|build|__pycache__|\.[^/]+)(?:\/|$)/;
/** Which come first, and what is hardly ever meant. The others stand between them in GNOME's order. */
const FIRST = ['org.gnome.Calculator.desktop', APPS, FILES];
const LAST = 'org.gnome.Characters.desktop';
const ICON = 28;

const symbol = name => () => new St.Icon({icon_name: name, style_class: 'sheen-found-icon'});

function providers() {
    const place = ({id}) => FIRST.indexOf(id) + 1 || FIRST.length + (id === LAST ? 2 : 1);
    // GNOME has no public way to these; without them the rest still works.
    return [...Main.overview.searchController._searchResults?._providers ?? []].sort((a, b) => place(a) - place(b));
}

function open(provider, meta, terms) {
    if (provider.id !== APPS) {
        provider.activateResult(meta.id, terms);
        if (meta.clipboardText)
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, meta.clipboardText);
    } else if (meta.id.endsWith('.desktop')) {
        Shell.AppSystem.get_default().lookup_app(meta.id)?.activate();
    } else {
        SystemActions.getDefault().activateAction(meta.id);
    }
}

/** The list. `doors` is what stands there before anything is typed: {title, note, icon, go}. `close` closes the panel. */
export function searchPanel({now, doors, close}) {
    let looking = new Gio.Cancellable();
    const starters = doors.map(({title, note, icon, go}) => ({id: title, title, note, picture: symbol(icon), go}));

    const look = query => {
        looking.cancel();
        const mine = looking = new Gio.Cancellable();
        if (!query) {
            finder.show_rows(starters);
            return;
        }
        const found = new Map(), all = providers(), terms = query.split(/\s+/), minutes = minutesIn(query);
        const show = () => {
            if (mine.is_cancelled())
                return;
            const timer = minutes ? [{
                id: 'timer', title: `Start a timer for ${minutes} min`, note: 'Timer', picture: symbol('alarm-symbolic'),
                go: () => now.startTimer(minutes, 'Timer'),
            }] : [];
            finder.show_rows([...timer, ...all.flatMap(provider => found.get(provider) ?? [])]);
        };
        for (const provider of all) {
            ask(provider, terms, mine).then(rows => {
                found.set(provider, rows);
                if (rows.length || found.size === all.length)
                    show();
            }).catch(error => mine.is_cancelled() || console.warn(`Sheen: ${provider.id} found nothing: ${error.message}`));
        }
        if (minutes)
            show();
    };

    const finder = new Finder({
        placeholder: 'Apps, files, sums, or timer 10', hint: 'Enter opens   ·   the arrows choose   ·   Esc closes',
        empty: () => 'Nothing found yet.', typed: look,
        chosen: ({go}) => {
            close();
            go();
        },
    });
    finder.connect('destroy', () => looking.cancel());
    look('');
    return finder;
}

async function ask(provider, terms, cancellable) {
    const files = provider.id === FILES, most = MOST[provider.id] ?? OTHERS;
    const ids = provider.filterResults(await provider.getInitialResultSet(terms, cancellable), files ? LOOKED : most);
    if (!ids.length || cancellable.is_cancelled())
        return [];
    const metas = await provider.getResultMetas(ids, cancellable);
    const name = provider.id === APPS ? 'App' : provider.appInfo?.get_name() ?? '';
    return metas.filter(({description}) => !files || !CLUTTER.test(description ?? '')).slice(0, most).map(meta => ({
        id: `${provider.id} ${meta.id}`, title: meta.name,
        note: meta.description?.replace(GLib.get_home_dir(), '~').replace(/\s+/g, ' ').trim() || name,
        picture: () => meta.createIcon(ICON) ?? new St.Icon({gicon: provider.appInfo?.get_icon(), icon_size: ICON}),
        go: () => open(provider, meta, terms),
    }));
}
