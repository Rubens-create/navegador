const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    /**
     * Alterna a proteção de captura de tela
     * @param {boolean} enable 
     * @returns {Promise<{success: boolean, errorCode: number, errorMessage: string}>}
     */
    setScreenProtection: (enable) => ipcRenderer.invoke('set-screen-protection', enable),

    /**
     * Obtém o estado atual da proteção de captura de tela
     * @returns {Promise<{success: boolean, isProtected: boolean, affinity: number, errorCode: number, errorMessage: string}>}
     */
    getScreenProtection: () => ipcRenderer.invoke('get-screen-protection'),

    /**
     * Limpa todo o cache e dados de armazenamento do navegador (cookies, localStorage, service workers)
     * @returns {Promise<{success: boolean, message: string}>}
     */
    clearCache: () => ipcRenderer.invoke('clear-cache'),

    /**
     * Registra listener para requisição de nova aba vinda do menu de contexto
     * @param {function(string): void} callback 
     */
    onOpenNewTab: (callback) => ipcRenderer.on('open-new-tab', (event, url) => callback(url))
});
