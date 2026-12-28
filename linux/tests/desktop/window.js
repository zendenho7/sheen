/** A white window that fills the screen, for the tests that run in a desktop. */
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

Gtk.init();
const window = new Gtk.Window({title: 'White window'});
window.maximize();
window.present();
new GLib.MainLoop(null, false).run();
