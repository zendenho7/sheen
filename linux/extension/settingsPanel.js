/**
 * The settings of Sheen, page by page. What is changed here changes the desktop at once.
 *
 * A row stands here only when it does something. Start at `SettingsPanel`.
 */
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';
import {field, option, options, scrolling, segments, toggle} from './controls.js';
import {iconButton} from './musicTile.js';
import {openAddress, openSystem} from './opening.js';
import {Pairing} from './pairing.js';
import {column, pill, row, trouble, words} from './parts.js';
import {CHOICES, ENGINES} from './settingsList.js';
import {accents, themes} from './themes.js';

const CENTER = Clutter.ActorAlign.CENTER;
const HOME = 'https://github.com/zendenho7/sheen';
const PAGES = {
    General: 'preferences-system-symbolic', Look: 'applications-graphics-symbolic', Dock: 'view-app-grid-symbolic',
    Island: 'preferences-system-notifications-symbolic', Search: 'system-search-symbolic', Keys: 'input-keyboard-symbolic',
    Starling: 'network-server-symbolic', Privacy: 'security-high-symbolic', About: 'help-about-symbolic',
};

const said = text => Object.assign(words('sheen-option-said', text), {y_align: CENTER});
const title = text => words('sheen-options-title', text);
const hint = text => words('sheen-options-hint', text, true);
const keys = (...names) => row('sheen-caps', ...names.map(name => Object.assign(words('sheen-cap', name), {y_align: CENTER})));

export const SettingsPanel = GObject.registerClass(
class SheenSettingsPanel extends St.BoxLayout {
    /** `parts` is {settings, weather, feed, now, folder}: what the pages read and set. `close` closes the panel. */
    constructor(parts, close, page = 'General') {
        super({style_class: 'sheen-settings'});
        Object.assign(this, {_parts: parts, _close: close});
        this._turns = Object.entries(PAGES).map(([name, icon]) => {
            const button = new St.Button({
                style_class: 'sheen-page-key', can_focus: true, x_expand: true, accessible_name: name,
                child: Object.assign(row('', new St.Icon({icon_name: icon}), words('', name)), {x_align: Clutter.ActorAlign.START, x_expand: true}),
            });
            button.connect('clicked', () => this._turn(name));
            return {name, button};
        });
        this._title = words('sheen-heading');
        this._title.set({x_expand: true, y_align: CENTER});
        this._body = column('sheen-page');
        this._scroll = scrolling('sheen-page-scroll', this._body);
        this.add_child(column('sheen-pages', ...this._turns.map(({button}) => button)));
        const main = column('sheen-page-side', row('sheen-head', this._title, iconButton('window-close-symbolic', 'Close', close, 'sheen-mini')), this._scroll);
        main.x_expand = true;
        this.add_child(main);
        parts.feed.connectObject('changed', (_feed, name) => name === 'starling' && this._page === 'Starling' && this._linkChanged(), this);
        this._turn(page);
    }

    _turn(name) {
        this._page = name;
        this._title.text = name;
        this._turns.forEach(({name: each, button}) => (button.checked = each === name));
        this._body.destroy_all_children();
        this[`_${name.toLowerCase()}`](this._body);
        this._scroll.vadjustment.value = 0;
    }

    _switch(name, label, note = '') {
        const {settings} = this._parts;
        return option(label, note, toggle(label, settings.get(name), on => settings.set(name, on)));
    }

    _segments(name, label, note = '') {
        const {settings} = this._parts;
        return option(label, note, segments(CHOICES[name], settings.get(name), value => settings.set(name, value)));
    }

    _general(body) {
        const {settings, weather} = this._parts;
        const found = column('sheen-options'), wrong = trouble();
        found.hide();
        const town = said(''), away = pill('Remove', () => settings.set('town', null));
        const show = () => {
            const chosen = settings.get('town');
            town.text = chosen?.name ?? 'Not chosen';
            away.visible = !!chosen;
        };
        settings.connectObject('changed', (_settings, name) => name === 'town' && show(), found);
        show();
        const entry = field('Search for a town', 'system-search-symbolic', text => {
            wrong.say('');
            weather.find(text).then(towns => {
                if (this._page !== 'General' || !entry.get_stage())
                    return;
                found.destroy_all_children();
                found.visible = towns.length > 0;
                wrong.say(towns.length ? '' : 'There is no town with that name.');
                towns.forEach(({name, where, latitude, longitude}) => found.add_child(option(name, where, pill('Choose', () => {
                    settings.set('town', {name, latitude, longitude});
                    entry.text = '';
                    found.hide();
                }, 'go'))));
            }).catch(() => entry.get_stage() && wrong.say('Open-Meteo doesn’t answer. Try again in a moment.'));
            return false;
        });
        [title('Weather'), options(option('Town', 'Asks Open-Meteo for the weather there', row('sheen-option-keys', town, away)), this._segments('unit', 'Degrees')), entry, wrong, found,
            title('This computer'), options(
                option('Calendars', 'From Google, Outlook and others, by GNOME’s Online Accounts', pill('Add', () => this._leave(() => openSystem('online-accounts')))),
                option('System settings', 'Screens, network, printers and all else', pill('Open', () => this._leave(() => openSystem('system')))),
                this._switch('awake', 'Stay awake while a model runs', 'Perch Studios can go on when nobody is here')),
            hint('Sheen takes the place of Ubuntu’s dock and bar. To get them back at once, type sheen off in a terminal.')].forEach(part => body.add_child(part));
    }

    _leave(then) {
        this._close();
        then();
    }

    _look(body) {
        [themes(), options(option('Accent', '', accents(this._parts.settings)), this._switch('album', 'Music panel takes the colours of the cover'),
            this._switch('moodLook', 'Moods bring their own look', 'Wallpaper, dark or light, and accent; yours comes back with Everyday')),
            title('Movement'), options(this._segments('motion', 'Character'), this._switch('swell', 'Icons grow under the pointer'))].forEach(part => body.add_child(part));
    }

    _dock(body) {
        [options(this._switch('dockHides', 'Hide until I push the lower edge', 'Else it stays, and windows end above it'),
            this._switch('everyScreen', 'On every screen', 'The island too'), this._switch('previews', 'Show windows when I rest on an app')),
        title('Live tiles'), options(this._switch('tileMusic', 'Music', 'Spotify, or whatever plays'), this._switch('tileAgents', 'Agents', 'Who works and who needs you'),
            this._switch('tileLimits', 'Limits', 'What is left of your accounts'), this._switch('tileModel', 'Local model', 'From Perch Studios'),
            this._switch('tileComputer', 'Computer', 'The mood; a right click shows load, disk and network'))].forEach(part => body.add_child(part));
    }

    _island(body) {
        [options(this._switch('isleThin', 'Shrink to a line over a window', 'It comes back when something happens or you push the top edge')),
            title('Waits for you'), options(this._switch('isleAsk', 'An agent asks', 'Stays until you answer'), this._switch('isleMeet', 'Meetings', 'With a button to join'),
                this._switch('isleCode', 'Login codes', 'One press copies them')),
            title('Goes on'), options(this._switch('isleMusic', 'Music'), this._switch('isleWork', 'Agents at work'),
                this._switch('isleRun', 'Long commands', 'Anything you start with sheen run'),
                this._switch('isleLoad', 'Downloads', 'From your browser and Perch Studios; what has arrived goes on the shelf'), this._switch('isleUse', 'Microphone and camera in use')),
            title('Just happened'), options(this._switch('isleMessage', 'Messages', 'For six seconds; else GNOME shows them'), this._switch('isleShot', 'Screenshots', 'With what you can do with one'),
                this._switch('isleBuds', 'Headphones'), this._switch('isleLevel', 'Volume and brightness'))].forEach(part => body.add_child(part));
    }

    _search(body) {
        [options(this._segments('engine', 'Search the web with'), this._switch('findFiles', 'Find files'), this._switch('recents', 'Show recent files')),
            hint(`Type a sum, timer 10, or agent and what it should do. A search on the web opens in your browser, at ${Object.keys(ENGINES).join(', ')}, and only when you choose it.`)]
            .forEach(part => body.add_child(part));
    }

    _keys(body) {
        const taken = (name, label, note, ...caps) => {
            const {settings} = this._parts;
            return option(label, note, row('sheen-option-keys', keys(...caps), toggle(label, settings.get(name), on => settings.set(name, on))));
        };
        [title('Instead of GNOME’s'), options(taken('keySuper', 'Start and search', 'Press it twice for all windows', 'Super'),
            taken('keyClips', 'What you copied', '', 'Super', 'V'), taken('keyMoods', 'Moods', 'One to nine, in their order', 'Super', 'Alt', '1'), taken('keySwitch', 'Switch windows', 'Type to filter, or press a number', 'Alt', 'Tab')),
        title('Always'), options(option('Search', '', keys('Super', 'Space')), option('Quick settings', '', keys('Super', 'A')), option('Today', '', keys('Super', 'N')),
            option('Open an app of the dock', '', keys('Super', '1 to 9')), option('Allow what an agent asks', 'The first press shows it, the second allows it', keys('Super', 'Y')),
            option('Deny it', 'In the same way', keys('Super', 'Shift', 'Y')))].forEach(part => body.add_child(part));
    }

    _starling(body) {
        const {feed} = this._parts;
        const machine = option('', '', null), holder = column('', machine);
        this._linkChanged = () => {
            const {link, machine: name} = feed.starling ?? {};
            const words_ = {up: ['Paired', 'You can remove this dock in Starling, under Devices'], away: ['Starling doesn’t answer', 'Sheen goes on trying'],
                unpaired: ['Not paired', 'See your agents here, and say yes or no to them']}[link] ?? ['Looking for Starling', ''];
            holder.destroy_all_children();
            holder.add_child(option(link === 'up' && name ? `Paired with ${name}` : words_[0], words_[1]));
        };
        this._linkChanged();
        [options(holder), new Pairing(feed), title('What it tells'), options(this._switch('warn', 'Tell me when a limit is nearly used up')),
            title('What this dock may do'), options(option('Look', 'Agents, limits and today’s use', said('Always')),
                option('Answer', 'Only yes or no, and only when you can read the whole question', said('When you press')),
                option('Start an agent', 'From the search. It asks you before it runs a command or changes a file', said('When you press')))].forEach(part => body.add_child(part));
    }

    _privacy(body) {
        [options(this._switch('clips', 'Remember what I copy', 'In memory only. Passwords from a password manager are left out')),
            title('What goes online'), options(option('Starling', 'Your own computer, over your own connection', said('When paired')),
                option('Weather', 'The place you chose, to Open-Meteo', said(this._parts.settings.get('town') ? 'On' : 'Off')),
                this._switch('updates', 'Look for new versions', 'Asks GitHub, and says nothing about you')),
            hint('There is no account and no tracking.')].forEach(part => body.add_child(part));
    }

    _about(body) {
        const {now, folder} = this._parts, {updates} = now, state = words('sheen-option-note', '', true);
        const get = pill('Update now', () => this._leave(() => now.install()), 'go');
        const show = () => {
            const {news} = updates;
            get.visible = !!news;
            state.text = news ? `There is a newer one: ${news.slice(0, 3).join('. ')}.` : 'This is the newest version, as far as Sheen knows.';
        };
        const look = pill('Look for a new version', () => {
            state.text = 'Looking…';
            look.reactive = false;
            updates.look(() => {}, good => {
                // The page may be another one by now.
                if (this._page !== 'About' || !state.get_stage())
                    return;
                look.reactive = true;
                show();
                if (!good)
                    state.text = 'GitHub doesn’t answer. Try again in a moment.';
            });
        });
        show();
        const mark = new St.Widget({style_class: 'sheen-mark-large', x_align: CENTER, style: `background-image: url("file://${folder}/icons/sheen.svg");`});
        const about = words('sheen-option-note', 'Free software under the GPL 3.0. The Windows version began as Smooth by fursonek.', true);
        const lines = [words('sheen-title', 'Sheen'), about, state];
        lines.forEach(line => line.set({x_align: CENTER}));
        const buttons = row('sheen-option-keys', get, look);
        buttons.x_align = CENTER;
        [mark, ...lines, buttons, options(option('Sheen for another computer', 'Copies the link to open there', pill('Copy the link', () => this._leave(() => now.share()))),
            option('Where it is made', 'What changed, and where to say what is wrong', pill('Open', () => this._leave(() => openAddress(HOME)))))].forEach(part => body.add_child(part));
    }
});
