const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, value) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('pet', {
  getState: () => ipcRenderer.invoke('pet:get-state'),
  setState: state => ipcRenderer.invoke('pet:set-state', state),
  command: name => ipcRenderer.invoke('pet:command', name),
  setLeaveSettings: settings => ipcRenderer.invoke('pet:leave-settings', settings),
  drag: phase => ipcRenderer.send('pet:drag', phase),
  quit: () => ipcRenderer.send('pet:quit'),
  onAction: callback => subscribe('pet:action', callback),
  onInput: callback => subscribe('pet:input', callback),
});
