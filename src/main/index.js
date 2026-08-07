const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { setScreenProtection, getScreenProtection } = require('./native_protection');

let mainWindow = null;
let isProtectionEnabled = true; // Estado global da proteção

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 800,
        minHeight: 600,
        title: 'Sistema de Análise de Risco',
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

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        setImmediate(() => {
            console.log('[Main] Janela principal do Sistema de Análise de Risco pronta. Aplicando proteção global...');
            applyProtectionToAllWindows(isProtectionEnabled);
        });
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

/**
 * Aplica o estado de proteção contra captura de tela em TODAS as janelas ativas da aplicação
 */
function applyProtectionToAllWindows(enable) {
    isProtectionEnabled = enable;
    const windows = BrowserWindow.getAllWindows();
    console.log(`[Main] Aplicando proteção (${enable ? 'WDA_EXCLUDEFROMCAPTURE' : 'WDA_NONE'}) em ${windows.length} janela(s)...`);

    let lastResult = { success: true, errorCode: 0, errorMessage: 'OK' };
    for (const win of windows) {
        if (win && !win.isDestroyed()) {
            const res = setScreenProtection(win, enable);
            if (!res.success) {
                console.error('[Main] Falha ao aplicar proteção na janela:', res);
                lastResult = res;
            }
        }
    }
    return lastResult;
}

// Permitir certificados de desenvolvimento locais em localhost / 127.0.0.1 sem bloquear conexões HTTP/HTTPS locais
app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
    if (url.startsWith('https://localhost') || url.startsWith('https://127.0.0.1') || url.includes('localhost:')) {
        event.preventDefault();
        callback(true); // Ignora erros de SSL autoassinado para desenvolvimento em localhost
    } else {
        callback(false);
    }
});

// Ouvinte Global: Sempre que QUALQUER nova janela/popup for criada no Electron, aplica a proteção automaticamente
app.on('browser-window-created', (event, window) => {
    console.log('[Main] Nova janela detectada. Configurando proteção nativa...');
    window.once('ready-to-show', () => {
        setImmediate(() => {
            if (window && !window.isDestroyed()) {
                console.log('[Main] Aplicando SetWindowDisplayAffinity na nova janela...');
                setScreenProtection(window, isProtectionEnabled);
            }
        });
    });
});

// Interceptar criação de novas WebContents para garantir que links window.open funcionem com segurança
app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
        console.log('[Main] Requisição de nova janela para URL:', url);
        return { action: 'allow' };
    });
});

// Configurar IPC Handlers para alternar dinamicamente a proteção em TODAS as janelas
ipcMain.handle('set-screen-protection', async (event, enable) => {
    return applyProtectionToAllWindows(enable);
});

ipcMain.handle('get-screen-protection', async (event) => {
    if (!mainWindow) return { success: false, errorMessage: 'Janela principal não encontrada.' };
    const res = getScreenProtection(mainWindow);
    res.isProtected = isProtectionEnabled;
    return res;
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
