'use strict';

(() => {
  const { core: { invoke, convertFileSrc }, event: { listen }, path: { resolveResource } } = window.__TAURI__;
  const subscriptions = [];
  let drag = Promise.resolve();
  let assetDirectory;

  function call(command, args) {
    return invoke(command, args).catch(error => { throw new Error(String(error)); });
  }

  function subscribe(name, callback) {
    subscriptions.push(listen(name, event => callback(event.payload)));
  }

  window.pet = {
    loadAssets: async () => { assetDirectory = await resolveResource('assets'); },
    asset: file => convertFileSrc(`${assetDirectory}/${file}`),
    getState: () => Promise.all(subscriptions).then(() => call('get_pet_state')),
    setState: state => call('set_pet_state', { state }),
    command: name => call('pet_command', { name }),
    setLeaveSettings: settings => call('set_leave_settings', { settings }),
    drag: (phase, grab) => { drag = drag.then(() => call('pet_drag', { phase, grab })).catch(console.error); },
    ready: () => call('pet_ready'),
    quit: () => { void call('pet_quit').catch(console.error); },
    onAction: callback => subscribe('pet-action', callback),
    onInput: callback => subscribe('pet-input', line => {
      const input = line === null ? inputState.neutralInput : inputState.parseInput(line);
      if (input) callback(input);
    }),
  };
})();
