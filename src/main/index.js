const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { setScreenProtection, getScreenProtection } = require('./native_protection');

let mainWindow = null;

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 800,
        minHeight: 600,
        title: 'Nifty Browser - Windows 11',
        show: false,
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            webviewTag: true,
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

    // Requisito: A chamada para SetWindowDisplayAffinity deve ocorrer estritamente APÓS o evento "ready-to-show"
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        
        // setImmediate garante que o loop de mensagens da janela Win32 já registrou a HWND completamente no SO
        setImmediate(() => {
            console.log('[Main] Evento ready-to-show disparado. Aplicando SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)...');
            const result = setScreenProtection(mainWindow, true);
            console.log('[Main] Diagnóstico de inicialização da proteção:', result);
        });
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// Handlers IPC para controle dinâmico
ipcMain.handle('set-screen-protection', async (event, enable) => {
    if (!mainWindow) return { success: false, errorMessage: 'Janela principal não inicializada.' };
    return setScreenProtection(mainWindow, enable);
});

ipcMain.handle('get-screen-protection', async (event) => {
    if (!mainWindow) return { success: false, errorMessage: 'Janela principal não inicializada.' };
    return getScreenProtection(mainWindow);
});

app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
