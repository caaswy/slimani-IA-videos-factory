'use strict';

// Intentionally expose no Node or filesystem APIs to the renderer.
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('slimaniDesktop', Object.freeze({
  platform: 'windows-desktop',
  standalone: true
}));
