// Cross-platform replacement for Alert.alert: in the browser and on Android the same call opens
// the app's own dialog (components/DialogHost). iOS keeps the system one, which can open over a
// sheet; there a second Modal can't.
import { Alert, type AlertButton, Platform } from 'react-native';

export type DialogButton = AlertButton;
export type DialogRequest = { title: string; message?: string; buttons: DialogButton[]; cancelable: boolean };

let host: ((d: DialogRequest) => void) | null = null;
// Requests made before the host is mounted (e.g. while fonts load) wait for it, rather than
// falling back to a plain system box.
let pending: DialogRequest[] = [];

export const setDialogHost = (fn: typeof host) => {
  host = fn;
  if (host && pending.length) {
    const queued = pending;
    pending = [];
    queued.forEach((d) => host!(d));
  }
};

export function showAlert(title: string, message?: string, buttons?: DialogButton[], options?: { cancelable?: boolean }) {
  if (Platform.OS === 'ios') {
    Alert.alert(title, message, buttons, options);
    return;
  }
  const request: DialogRequest = { title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], cancelable: options?.cancelable ?? true };
  if (host) host(request);
  else pending.push(request);
}
