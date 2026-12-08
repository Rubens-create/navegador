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
    onOpenNewTab: (callback) => ipcRenderer.on('open-new-tab', (event, url) => callback(url)),
    onBrowserShortcut: (callback) => ipcRenderer.on('browser-shortcut', (event, action) => callback(action)),

    // Favoritos (Bookmarks)
    getBookmarks: () => ipcRenderer.invoke('bookmarks:get'),
    addBookmark: (item) => ipcRenderer.invoke('bookmarks:add', item),
    updateBookmark: (data) => ipcRenderer.invoke('bookmarks:update', data),
    removeBookmark: (filter) => ipcRenderer.invoke('bookmarks:remove', filter),
    toggleBookmarksBar: (show) => ipcRenderer.invoke('bookmarks:toggle-bar', show),

    // Extensões do Chromium
    getExtensionsState: () => ipcRenderer.invoke('extensions:get-state'),
    setGlobalExtensionsEnabled: (enable) => ipcRenderer.invoke('extensions:set-global', enable),
    addExtensionFromDialog: () => ipcRenderer.invoke('extensions:add-dialog'),
    addExtensionByPath: (extPath) => ipcRenderer.invoke('extensions:add-path', extPath),
    toggleExtension: (path, enable) => ipcRenderer.invoke('extensions:toggle', { path, enable }),
    removeExtension: (path) => ipcRenderer.invoke('extensions:remove', path),
    scanLocalExtensions: () => ipcRenderer.invoke('extensions:scan-local'),
    openExtensionPage: (runtimeId, pagePath, title) =>
        ipcRenderer.invoke('extensions:open-page', { runtimeId, pagePath, title }),

    // Desempenho & Uso de RAM
    getPerformanceMetrics: () => ipcRenderer.invoke('performance:get-metrics'),
    setPerformanceConfig: (config) => ipcRenderer.invoke('performance:set-config', config),
    trimMemory: () => ipcRenderer.invoke('performance:trim-memory')
});
