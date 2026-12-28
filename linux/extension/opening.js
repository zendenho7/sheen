/**
 * Opening what is not Sheen's: a program, a page of the system's settings, a file or an address.
 */
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';

/** Opens the program with this id, or brings it forward. Says whether it is there. */
export function openApp(id) {
    const app = Shell.AppSystem.get_default().lookup_app(id);
    app?.activate();
    return !!app;
}

/** Opens a page of the system's settings: `wifi`, `bluetooth`, `sound`, `online-accounts` and so on. */
export function openSystem(page) {
    openApp(`gnome-${page}-panel.desktop`);
}

/** Opens a file or a web address with the program that is chosen for it. */
export function openAddress(uri) {
    try {
        Gio.AppInfo.launch_default_for_uri(uri, global.create_app_launch_context(0, -1));
    } catch (error) {
        console.warn(`Sheen: nothing opens ${uri.split(':')[0]}: ${error.message}`);
    }
}
