/**
 * What listens or watches now: the microphone, the camera, and who sees the screen.
 *
 * GNOME decides what counts; this reads the marks it sets in its own bar, which nobody sees while the bar
 * is away. Start at `Using`.
 */
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

/** GNOME sets its marks up a moment after its bar. How often to look for them, in milliseconds. */
const AGAIN = 500;

export class Using {
    /** `changed` is called whenever `list` may differ. */
    constructor(changed) {
        this._changed = changed;
        if (!this._find()) {
            this._wait = GLib.timeout_add(GLib.PRIORITY_DEFAULT, AGAIN, () => {
                if (!this._find())
                    return GLib.SOURCE_CONTINUE;
                this._wait = 0;
                changed();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    destroy() {
        if (this._wait)
            GLib.source_remove(this._wait);
        for (const [source] of this._marks ?? [])
            source.disconnectObject(this);
        this._marks = null;
    }

    /** Each {name, icon, stop, quiet}. `stop` is {text, act} or null. `quiet` is true for a microphone that is off. */
    get list() {
        return (this._marks ?? []).map(([, , read]) => read()).filter(Boolean);
    }

    _find() {
        const {quickSettings, screenSharing} = Main.panel.statusArea;
        const {_volumeInput: input, _camera: camera, _remoteAccess: remote} = quickSettings ?? {};
        if (!input || !camera || !remote || !screenSharing)
            return false;
        const {screenshotUI} = Main;
        const stopAll = handles => [...handles ?? []].forEach(handle => handle.stop());
        this._marks = [
            [input._indicator, 'notify::visible', () => input._indicator.visible && this._microphone(input._input.stream)],
            [input._input, 'stream-updated', () => null],
            [camera._indicator, 'notify::visible', () => camera._indicator.visible &&
                {name: 'Camera on', icon: 'camera-web-symbolic', stop: null}],
            [screenSharing, 'notify::visible', () => screenSharing.visible && {
                name: 'Your screen is shared', icon: 'screen-shared-symbolic',
                stop: {text: 'Stop', act: () => stopAll(screenSharing._handles)},
            }],
            [remote._indicator ?? remote, 'notify::visible', () => remote._handles && remote._isRecording() && {
                name: 'A program records the screen', icon: 'media-record-symbolic',
                stop: {text: 'Stop', act: () => stopAll(remote._handles)},
            }],
            [screenshotUI, 'notify::screencast-in-progress', () => screenshotUI.screencast_in_progress && {
                name: 'Recording the screen', icon: 'media-record-symbolic',
                stop: {text: 'Stop', act: () => screenshotUI.stopScreencast()},
            }],
        ];
        for (const [source, signal] of this._marks)
            source.connectObject(signal, () => this._changed(), this);
        return true;
    }

    _microphone(stream) {
        const off = !!stream?.is_muted;
        return {
            name: off ? 'Microphone off' : 'Microphone on', quiet: off,
            icon: off ? 'microphone-disabled-symbolic' : 'audio-input-microphone-symbolic',
            stop: stream ? {text: off ? 'Unmute' : 'Mute', act: () => stream.change_is_muted(!off)} : null,
        };
    }
}
