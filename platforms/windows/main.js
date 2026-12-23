'use strict';

const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

let serverProcess;
let mainWindow;
let shuttingDown = false;
let startupBuffer = '';

function startLocalServer() {
  return new Promise((resolve, reject) => {
    const appRoot = app.isPackaged
      ? path.join(path.dirname(app.getAppPath()), 'app.asar.unpacked')
      : path.resolve(__dirname, '../..');
    const serverEntry = path.join(appRoot, 'server.js');
    const env = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      HOST: '127.0.0.1',
      PORT: '0',
      FACTORY_DATA_DIR: path.join(app.getPath('userData'), 'factory-data'),
      ...(app.isPackaged ? { NODE_PATH: path.join(app.getAppPath(), 'node_modules') } : {}),
      ENGINE_MODE: 'free',
      ALLOW_PAID_ENGINES: 'false'
    };

    serverProcess = spawn(process.execPath, [serverEntry], {
      cwd: appRoot,
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const timeout = setTimeout(() => reject(new Error('Local engine startup timed out.')), 20000);
    const inspect = chunk => {
      startupBuffer += chunk.toString();
      const match = startupBuffer.match(/running on port (\d+)/i);
      if (match) {
        clearTimeout(timeout);
        resolve(Number(match[1]));
      }
    };

    serverProcess.stdout.on('data', inspect);
    serverProcess.stderr.on('data', chunk => {
      const message = chunk.toString();
      startupBuffer += message;
      if (/error|failed/i.test(message)) process.stderr.write(message);
    });
    serverProcess.once('error', error => {
      clearTimeout(timeout);
      reject(error);
    });
    serverProcess.once('exit', code => {
      if (!shuttingDown) {
        clearTimeout(timeout);
        reject(new Error('Local engine stopped unexpectedly (code ' + code + ').'));
        if (mainWindow && !mainWindow.isDestroyed()) {
          dialog.showErrorBox('Slimani AI Factory', 'The local processing engine stopped. Restart the application.');
        }
      }
    });
  });
}

async function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 650,
    title: 'Slimani AI Videos Factory',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  await mainWindow.loadURL('http://127.0.0.1:' + port);
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  try {
    const port = await startLocalServer();
    await createWindow(port);
  } catch (error) {
    dialog.showErrorBox('Slimani AI Factory could not start', error.message);
    app.quit();
  }
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  shuttingDown = true;
  if (serverProcess && !serverProcess.killed) serverProcess.kill();
});
