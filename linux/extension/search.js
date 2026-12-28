/**
 * Search: apps, files, settings, sums, timers, agents and the web, in one list, and what is often used before one types.
 *
 * Apps, files, settings and sums are found by what GNOME's own overview asks, so what is switched off under Search in
 * Ubuntu's settings stays out here too. Start at `searchPanel`.
 */
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {appPicture} from './appIcon.js';
import {Finder} from './finder.js';
import {minutesIn, taskIn} from './moments.js';
import {iconButton} from './musicTile.js';
import {iconOf} from './moodList.js';
import {openAddress} from './opening.js';
import {column, row, words} from './parts.js';
import {recentFilesNow} from './recents.js';
import {ENGINES} from './settingsList.js';

const APPS = 'applications';
const FILES = 'org.gnome.Nautilus.desktop';
/** How many each one may show. */
const MOST = {[APPS]: 5, [FILES]: 7};
const OTHERS = 2;
const PINNED = {all: 12, inRow: 6};
const RECENT = 4;
const PIN = 48;
const FOLDERS = 4;
/** How many files are looked at to find those worth showing: what programs put into these folders is not. */
const LOOKED = 40;
const CLUTTER = /\/(?:node_modules|target|dist|build|__pycache__|\.[^/]+)(?:\/|$)/;
/** Which come first, and what is hardly ever meant. The others stand between them in GNOME's order. */
const FIRST = ['org.gnome.Calculator.desktop', APPS, FILES];
const LAST = 'org.gnome.Characters.desktop';
/** Ubuntu's own line for the web: Sheen has one, with the service that is set. */
const DOUBLE = 'WebSearcherSearchProvider';
const ICON = 28;

const symbol = name => () => new St.Icon({icon_name: name, style_class: 'sheen-found-icon'});

function providers(files) {
    const place = ({id}) => FIRST.indexOf(id) + 1 || FIRST.length + (id === LAST ? 2 : 1);
    // GNOME has no public way to these; without them the rest still works.
    return [...Main.overview.searchController._searchResults?._providers ?? []].filter(provider => provider.constructor.name !== DOUBLE && (files || provider.id !== FILES)).sort((a, b) => place(a) - place(b));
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

/** What Sheen itself can do, with the words it is found by. */
function commands({now, song, moods, doors}) {
    const scheme = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    return [
        ...moods.all.map(({name, note}) => [name, `Mood. ${note}`, iconOf(name), 'mood mode', () => moods.choose(name)]),
        ['What you copied', 'Super V', 'edit-paste-symbolic', 'clipboard history paste', doors.clips],
        ['Shelf for files', 'Drag a file to the top edge', 'folder-symbolic', 'files drop', doors.shelf],
        ['Today', 'Super N', 'x-office-calendar-symbolic', 'calendar notifications to do todo', doors.today],
        ['Quick settings', 'Super A', 'display-brightness-symbolic', 'sound volume wifi network brightness quiet', doors.quick],
        ['Settings of Sheen', 'Look, dock, island, keys', 'emblem-system-symbolic', 'preferences accent theme', doors.settings],
        ['Play or pause', 'Music', 'media-playback-start-symbolic', 'spotify song', () => song.media.playPause()],
        ['Next song', 'Music', 'media-skip-forward-symbolic', 'spotify skip', () => song.media.next()],
        ['Dark or light', 'Theme', 'weather-clear-night-symbolic', 'mode appearance', () => scheme.set_string('color-scheme',
            scheme.get_string('color-scheme') === 'prefer-dark' ? 'default' : 'prefer-dark')],
        ['Sheen for another computer', 'Copies the link', 'computer-symbolic', 'share windows download install', () => now.share()],
    ].map(([title, note, icon, more, go]) => ({id: title, title, note, picture: symbol(icon), go, said: `${title} ${more}`.toLowerCase()}));
}

/** The apps in the dock, then those that are used most. */
function pinned(folder, choose) {
    const system = Shell.AppSystem.get_default(), used = Shell.AppUsage.get_default().get_most_used();
    const apps = [...new Set([...AppFavorites.getAppFavorites().getFavorites(), ...system.get_running(), ...used])].filter(app => app.should_show?.() ?? true);
    const cells = apps.slice(0, PINNED.all).map(app => {
        const name = words('sheen-pin-name', app.get_name()), picture = appPicture(app, folder, PIN);
        name.x_align = Clutter.ActorAlign.CENTER;
        picture.x_align = Clutter.ActorAlign.CENTER;
        const button = new St.Button({style_class: 'sheen-pin', can_focus: true, child: column('', picture, name), accessible_name: app.get_name()});
        button.connect('clicked', () => choose(() => app.activate()));
        return button;
    });
    const rows = [];
    for (let i = 0; i < cells.length; i += PINNED.inRow)
        rows.push(row('sheen-pins-row', ...cells.slice(i, i + PINNED.inRow)));
    return column('sheen-pins', ...rows);
}

/** The panel. `doors` are the other panels, {clips, shelf, today, quick, settings}. `close` closes this one. */
export function searchPanel({now, song, moods, settings, doors, close}) {
    let looking = new Gio.Cancellable(), recent = [];
    const own = commands({now, song, moods, doors}), {feed} = now;
    const choose = go => {
        close();
        go();
    };
    const agents = task => (feed.starling?.link === 'up' ? feed.starling.folders ?? [] : []).slice(0, FOLDERS).map(folder => ({
        id: `agent ${folder.path}`, title: task, note: `New agent in ${folder.name}`, picture: symbol('list-add-symbolic'),
        go: () => {
            feed.ask({ask: 'begin', folder, task});
            now.say('Starting an agent', `${folder.name}. It asks before it changes something`);
        },
    }));

    const look = query => {
        looking.cancel();
        const mine = looking = new Gio.Cancellable();
        if (!query) {
            finder.show_rows(recent);
            return;
        }
        const files = settings.get('findFiles'), found = new Map(), all = providers(files), terms = query.split(/\s+/), minutes = minutesIn(query), task = taskIn(query);
        const words_ = query.toLowerCase().split(/\s+/), engine = settings.get('engine');
        const web = {
            id: 'web', title: query, note: `Search with ${engine}`, picture: symbol('web-browser-symbolic'),
            go: () => openAddress(ENGINES[engine] + encodeURIComponent(query)),
        };
        const show = () => {
            if (mine.is_cancelled())
                return;
            const timer = minutes ? [{
                id: 'timer', title: `Start a timer for ${minutes} min`, note: 'Timer', picture: symbol('alarm-symbolic'),
                go: () => now.startTimer(minutes, 'Timer'),
            }] : [];
            const fits = own.filter(({said}) => words_.every(word => said.includes(word))).slice(0, 3);
            const [first, rest] = [all.filter(({id}) => FIRST.slice(0, 2).includes(id)), all.filter(({id}) => !FIRST.slice(0, 2).includes(id))];
            const of = some => some.flatMap(provider => found.get(provider) ?? []);
            finder.show_rows([...timer, ...task ? agents(task) : [], ...of(first), ...fits, ...of(rest), web]);
        };
        for (const provider of all) {
            ask(provider, terms, mine).then(rows => {
                found.set(provider, rows);
                if (rows.length)
                    show();
            }).catch(error => mine.is_cancelled() || console.warn(`Sheen: ${provider.id} found nothing: ${error.message}`));
        }
        show();
    };

    const system = SystemActions.getDefault(), name = words('sheen-option-note', GLib.get_real_name() || GLib.get_user_name());
    name.set({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
    const key = (icon, title, go) => iconButton(icon, title, () => choose(go), 'sheen-mini');
    const finder = new Finder({
        placeholder: 'Apps, files, sums, agents', hint: 'Enter opens   ·   the arrows choose   ·   Esc closes',
        empty: () => '', typed: look, chosen: ({go}) => choose(go),
        start: pinned(now.folder, choose),
        foot: row('sheen-finder-foot', name, key('edit-paste-symbolic', 'What you copied', doors.clips), key('folder-symbolic', 'Shelf', doors.shelf),
            key('view-app-grid-symbolic', 'All apps', () => Main.overview.showApps()), key('emblem-system-symbolic', 'Settings of Sheen', doors.settings),
            key('system-lock-screen-symbolic', 'Lock', () => system.activateAction('lock-screen')),
            key('system-shutdown-symbolic', 'Power off', () => system.activateAction('power-off'))),
    });
    let gone = false;
    finder.connect('destroy', () => {
        gone = true;
        looking.cancel();
    });
    look('');
    if (settings.get('recents')) {
        recentFilesNow(RECENT).then(files => {
            recent = files.map(({uri, name: title, folder, icon}) => ({
                id: uri, title, note: folder, picture: () => new St.Icon({gicon: icon, icon_size: ICON}), go: () => openAddress(uri),
            }));
            if (!gone && !finder.query)
                finder.show_rows(recent);
        }).catch(error => console.warn(`Sheen: no recent files: ${error.message}`));
    }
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
