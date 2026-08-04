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

    // Carregar a interface do navegador no renderer
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

    // Requisito: Aplicar SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE) assim que a janela principal é criada
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        console.log('[Main] Aplicando proteção contra captura de tela padrão (WDA_EXCLUDEFROMCAPTURE)...');
        const protectionResult = setScreenProtection(mainWindow, true);
        if (!protectionResult.success) {
            console.error('[Main] Falha ao aplicar proteção inicial:', protectionResult.errorMessage, `(ErrorCode: ${protectionResult.errorCode})`);
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// Configurar IPC Handlers para alternar dinamicamente a proteção nas configurações
ipcMain.handle('set-screen-protection', async (event, enable) => {
    if (!mainWindow) return { success: false, errorMessage: 'Janela não encontrada.' };
    return setScreenProtection(mainWindow, enable);
});

ipcMain.handle('get-screen-protection', async (event) => {
    if (!mainWindow) return { success: false, errorMessage: 'Janela não encontrada.' };
    return getScreenProtection(mainWindow);
});

// Ciclo de vida da aplicação Electron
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
