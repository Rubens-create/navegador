const { app, BrowserWindow, ipcMain, session, Menu, clipboard } = require('electron');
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

// Handler IPC para Limpar Cache e Armazenamento (cookies, localStorage, serviceWorker, HTTP cache)
ipcMain.handle('clear-cache', async () => {
    try {
        const defaultSession = session.defaultSession;
        const navSession = session.fromPartition('persist:navegador');
        
        // 1. Limpar cache HTTP de imagens, scripts e CSS
        await defaultSession.clearCache();
        await navSession.clearCache();
        
        // 2. Limpar dados de armazenamento (localStorage, cookies, serviceWorkers, indexedDB)
        const storageOptions = {
            storages: [
                'appcache',
                'cookies',
                'filesystem',
                'indexdb',
                'localstorage',
                'shadercache',
                'websql',
                'serviceworkers',
                'cachestorage'
            ]
        };

        await defaultSession.clearStorageData(storageOptions);
        await navSession.clearStorageData(storageOptions);

        console.log('[Main] Cache e dados de armazenamento limpos com sucesso.');
        return { success: true, message: 'Cache e armazenamento zerados com sucesso!' };
    } catch (err) {
        console.error('[Main] Erro ao limpar cache:', err);
        return { success: false, message: `Erro ao limpar cache: ${err.message}` };
    }
});

// Garantir que todas as sessões e cookies sejam forçados a salvar no disco antes de fechar o app
app.on('before-quit', async (event) => {
    console.log('[Main] Salvando cookies, logins e sessão no disco antes de fechar...');
    try {
        await session.defaultSession.flushStorageData();
        await session.fromPartition('persist:navegador').flushStorageData();
    } catch (err) {
        console.error('[Main] Erro ao salvar sessão no disco:', err);
    }
});

// Permitir certificados de desenvolvimento locais em localhost / 127.0.0.1 sem bloquear conexões HTTP/HTTPS locais
app.on('certificate-error', (event, webContents, url, error, certificate, callback) => {
    if (url.startsWith('https://localhost') || url.startsWith('https://127.0.0.1') || url.includes('localhost:')) {
        event.preventDefault();
        callback(true);
    } else {
        callback(false);
    }
});

// Ouvinte Global: Sempre que QUALQUER nova janela/popup (incluindo DevTools) for criada no Electron, aplica a proteção imediatamente
app.on('browser-window-created', (event, window) => {
    console.log('[Main] Nova janela detectada. Aplicando proteção nativa imediata...');
    
    // Aplicar imediatamente sem aguardar ready-to-show (vital para a janela do DevTools)
    if (window && !window.isDestroyed()) {
        setScreenProtection(window, isProtectionEnabled);
    }

    window.once('ready-to-show', () => {
        if (window && !window.isDestroyed()) {
            setScreenProtection(window, isProtectionEnabled);
        }
    });

    window.on('show', () => {
        if (window && !window.isDestroyed()) {
            setScreenProtection(window, isProtectionEnabled);
        }
    });
});

// Interceptar criação de WebContents para suporte a F12, Inspecionar Elemento, Console e tratamento de links
app.on('web-contents-created', (event, contents) => {
    // Quando o DevTools for aberto em qualquer WebContents, forçar aplicação da proteção em todas as janelas ativas
    contents.on('devtools-opened', () => {
        console.log('[Main] DevTools aberto. Re-aplicando proteção contra captura de tela em todas as janelas...');
        applyProtectionToAllWindows(isProtectionEnabled);
        setTimeout(() => {
            applyProtectionToAllWindows(isProtectionEnabled);
        }, 100);
    });

    contents.setWindowOpenHandler(({ url }) => {
        console.log('[Main] Requisição de nova janela para URL:', url);
        return { action: 'allow' };
    });

    // Captura de atalhos de teclado (F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C) no nível nativo de WebContents
    contents.on('before-input-event', (evt, input) => {
        if (input.type !== 'keyDown') return;

        const isCtrlOrCmd = process.platform === 'darwin' ? input.meta : input.control;

        // F12 ou Ctrl+Shift+I -> Alternar DevTools
        if (input.key === 'F12' || (isCtrlOrCmd && input.shift && input.key.toLowerCase() === 'i')) {
            if (contents.isDevToolsOpened()) {
                contents.closeDevTools();
            } else {
                contents.openDevTools();
            }
            evt.preventDefault();
        }
        // Ctrl+Shift+J -> Abrir Console/DevTools
        else if (isCtrlOrCmd && input.shift && input.key.toLowerCase() === 'j') {
            contents.openDevTools();
            evt.preventDefault();
        }
        // Ctrl+Shift+C -> Abrir Inspecionar Elemento
        else if (isCtrlOrCmd && input.shift && input.key.toLowerCase() === 'c') {
            contents.openDevTools();
            evt.preventDefault();
        }
    });

    // Menu de contexto nativo ao clicar com botão direito (Inspecionar, Console, Copiar, Colar, Navegação)
    contents.on('context-menu', (evt, params) => {
        const menuTemplate = [];

        // 1. Se for um link
        if (params.linkURL) {
            menuTemplate.push({
                label: 'Abrir link em nova aba',
                click: () => {
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('open-new-tab', params.linkURL);
                    }
                }
            });
            menuTemplate.push({
                label: 'Copiar endereço do link',
                click: () => {
                    clipboard.writeText(params.linkURL);
                }
            });
            menuTemplate.push({ type: 'separator' });
        }

        // 2. Se for imagem
        if (params.mediaType === 'image' && params.srcURL) {
            menuTemplate.push({
                label: 'Copiar endereço da imagem',
                click: () => {
                    clipboard.writeText(params.srcURL);
                }
            });
            menuTemplate.push({ type: 'separator' });
        }

        // 3. Se houver texto selecionado
        if (params.selectionText) {
            menuTemplate.push({
                label: 'Copiar',
                role: 'copy'
            });
            menuTemplate.push({
                label: `Pesquisar no Google por "${params.selectionText.length > 25 ? params.selectionText.substring(0, 25) + '...' : params.selectionText}"`,
                click: () => {
                    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(params.selectionText)}`;
                    if (mainWindow && !mainWindow.isDestroyed()) {
                        mainWindow.webContents.send('open-new-tab', searchUrl);
                    }
                }
            });
            menuTemplate.push({ type: 'separator' });
        } else if (params.isEditable) {
            menuTemplate.push({ label: 'Desfazer', role: 'undo' });
            menuTemplate.push({ label: 'Refazer', role: 'redo' });
            menuTemplate.push({ type: 'separator' });
            menuTemplate.push({ label: 'Recortar', role: 'cut' });
            menuTemplate.push({ label: 'Copiar', role: 'copy' });
            menuTemplate.push({ label: 'Colar', role: 'paste' });
            menuTemplate.push({ label: 'Selecionar tudo', role: 'selectAll' });
            menuTemplate.push({ type: 'separator' });
        } else if (!params.linkURL) {
            // Navegação padrão
            menuTemplate.push({
                label: 'Voltar',
                enabled: contents.canGoBack(),
                click: () => contents.goBack()
            });
            menuTemplate.push({
                label: 'Avançar',
                enabled: contents.canGoForward(),
                click: () => contents.goForward()
            });
            menuTemplate.push({
                label: 'Recarregar',
                click: () => contents.reload()
            });
            menuTemplate.push({ type: 'separator' });
        }

        // 4. Opções do Desenvolvedor: Inspecionar e Console
        menuTemplate.push({
            label: 'Inspecionar',
            accelerator: 'Ctrl+Shift+I',
            click: () => {
                contents.inspectElement(params.x, params.y);
                if (contents.isDevToolsOpened()) {
                    contents.devToolsWebContents?.focus();
                }
            }
        });

        menuTemplate.push({
            label: 'Console / Ferramentas do Desenvolvedor',
            accelerator: 'F12',
            click: () => {
                if (contents.isDevToolsOpened()) {
                    contents.closeDevTools();
                } else {
                    contents.openDevTools();
                }
            }
        });

        const menu = Menu.buildFromTemplate(menuTemplate);
        menu.popup();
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
