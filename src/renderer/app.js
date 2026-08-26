// Gerenciador da Interface do Navegador Multi-Abas - Sistema de Análise de Risco
document.addEventListener('DOMContentLoaded', () => {
    // Referências do DOM
    const tabsBar = document.getElementById('tabs-bar');
    const newTabBtn = document.getElementById('new-tab-btn');
    const btnBack = document.getElementById('btn-back');
    const btnForward = document.getElementById('btn-forward');
    const btnReload = document.getElementById('btn-reload');
    const btnClearTabCache = document.getElementById('btn-clear-tab-cache');
    const btnHome = document.getElementById('btn-home');
    const addressInput = document.getElementById('address-input');
    const loadingSpinner = document.getElementById('tab-loading-spinner');
    const webviewContainer = document.getElementById('webview-container');

    // Referências do Modal de Configurações
    const btnSettings = document.getElementById('btn-settings');
    const settingsModal = document.getElementById('settings-modal');
    const closeSettingsBtn = document.getElementById('close-settings-btn');
    const btnSaveModal = document.getElementById('btn-save-modal');
    const toggleProtection = document.getElementById('toggle-protection');
    const protectionBadge = document.getElementById('protection-badge');
    const protectionDot = document.getElementById('protection-status-dot');
    const btnClearAllCache = document.getElementById('btn-clear-all-cache');
    
    // Diagnóstico
    const diagAffinity = document.getElementById('diag-affinity');
    const diagErrorCode = document.getElementById('diag-error-code');
    const diagErrorMsg = document.getElementById('diag-error-msg');
    const diagLogBox = document.getElementById('diag-log-box');

    // Estado da Aplicação
    let tabs = [];
    let activeTabId = null;
    let tabCounter = 0;
    const DEFAULT_URL = 'https://www.google.com';

    // =========================================================================
    // Lógica do Modal de Configurações & Proteção Nativa (N-API)
    // =========================================================================
    
    async function updateProtectionDiagnostics() {
        if (!window.electronAPI) {
            console.warn('API IPC do Electron não está disponível no preload.');
            return;
        }

        try {
            const status = await window.electronAPI.getScreenProtection();
            if (status.success) {
                const isProtected = status.isProtected || status.affinity === 0x00000011;
                toggleProtection.checked = isProtected;
                applyProtectionUI(isProtected, status);
            } else {
                diagErrorCode.textContent = `${status.errorCode}`;
                diagErrorMsg.textContent = status.errorMessage;
                if (status.logDetails && diagLogBox) diagLogBox.textContent = status.logDetails;
            }
        } catch (err) {
            console.error('Erro ao consultar diagnóstico de proteção:', err);
        }
    }

    function applyProtectionUI(isProtected, statusObj = {}) {
        if (isProtected) {
            protectionBadge.textContent = 'Ativada (WDA_EXCLUDEFROMCAPTURE)';
            protectionBadge.className = 'badge badge-active';
            protectionDot.className = 'protection-dot active';
            diagAffinity.textContent = '0x00000011 (WDA_EXCLUDEFROMCAPTURE)';
        } else {
            protectionBadge.textContent = 'Desativada (WDA_NONE)';
            protectionBadge.className = 'badge badge-disabled';
            protectionDot.className = 'protection-dot';
            diagAffinity.textContent = '0x00000000 (WDA_NONE)';
        }

        if (statusObj.errorCode !== undefined) {
            diagErrorCode.textContent = `${statusObj.errorCode} ${statusObj.errorCode === 0 ? '(ERROR_SUCCESS)' : ''}`;
        }
        if (statusObj.errorMessage) {
            diagErrorMsg.textContent = statusObj.errorMessage;
        }
        if (statusObj.logDetails && diagLogBox) {
            diagLogBox.textContent = statusObj.logDetails;
        }
    }

    toggleProtection.addEventListener('change', async (e) => {
        const enable = e.target.checked;
        if (!window.electronAPI) return;

        try {
            const res = await window.electronAPI.setScreenProtection(enable);
            if (res.success) {
                applyProtectionUI(enable, res);
            } else {
                e.target.checked = !enable;
                applyProtectionUI(!enable, res);
                alert(`Falha ao alterar proteção contra captura de tela:\nErro ${res.errorCode}: ${res.errorMessage}`);
            }
        } catch (err) {
            console.error('Erro IPC ao definir proteção:', err);
        }
    });

    // Limpeza de TODO o Cache Geral e Armazenamento (cookies, localStorage, Service Workers)
    if (btnClearAllCache) {
        btnClearAllCache.addEventListener('click', async () => {
            if (!window.electronAPI || !window.electronAPI.clearCache) return;
            
            const originalText = btnClearAllCache.textContent;
            btnClearAllCache.textContent = 'Limpando...';
            btnClearAllCache.disabled = true;

            try {
                const res = await window.electronAPI.clearCache();
                if (res.success) {
                    // Recarregar a webview ativa ignorando cache
                    const wv = getActiveWebview();
                    if (wv) wv.reloadIgnoringCache();

                    alert('Cache HTTP, cookies, localStorage e Service Workers zerados com sucesso!');
                } else {
                    alert(`Falha ao limpar cache: ${res.message}`);
                }
            } catch (err) {
                console.error('Erro ao limpar cache:', err);
            } finally {
                btnClearAllCache.textContent = originalText;
                btnClearAllCache.disabled = false;
            }
        });
    }

    btnSettings.addEventListener('click', () => {
        updateProtectionDiagnostics();
        settingsModal.classList.add('open');
    });

    const closeModal = () => settingsModal.classList.remove('open');
    closeSettingsBtn.addEventListener('click', closeModal);
    btnSaveModal.addEventListener('click', closeModal);
    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) closeModal();
    });

    // =========================================================================
    // Lógica de Gerenciamento de Abas e Webview
    // =========================================================================

    function createTab(url = DEFAULT_URL) {
        tabCounter++;
        const tabId = `tab-${tabCounter}`;

        const webview = document.createElement('webview');
        webview.setAttribute('id', `wv-${tabId}`);
        webview.setAttribute('src', normalizeUrl(url));
        webview.setAttribute('partition', 'persist:navegador');
        webview.setAttribute('allowpopups', 'true');
        webview.style.display = 'none';

        webviewContainer.appendChild(webview);

        const tabEl = document.createElement('div');
        tabEl.className = 'tab';
        tabEl.setAttribute('id', `tab-el-${tabId}`);
        tabEl.innerHTML = `
            <span class="tab-favicon">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"></circle>
                </svg>
            </span>
            <span class="tab-title">Nova Aba</span>
            <button class="tab-close-btn" title="Fechar aba">&times;</button>
        `;

        tabsBar.appendChild(tabEl);

        const tabData = {
            id: tabId,
            title: 'Nova Aba',
            url: url,
            webviewEl: webview,
            tabEl: tabEl
        };

        tabs.push(tabData);

        tabEl.addEventListener('click', (e) => {
            if (!e.target.classList.contains('tab-close-btn')) {
                activateTab(tabId);
            }
        });

        tabEl.querySelector('.tab-close-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            closeTab(tabId);
        });

        setupWebviewEvents(tabData);
        activateTab(tabId);
    }

    /**
     * Funções utilitárias seguras para acessar métodos do Webview sem disparar exceções
     * caso o evento 'dom-ready' ainda não tenha sido emitido pelo Electron.
     */
    function safeGetURL(wv, fallback = '') {
        if (!wv) return fallback;
        try {
            return wv.getURL() || fallback;
        } catch (e) {
            return fallback;
        }
    }

    function safeCanGoBack(wv) {
        if (!wv) return false;
        try {
            return wv.canGoBack();
        } catch (e) {
            return false;
        }
    }

    function safeCanGoForward(wv) {
        if (!wv) return false;
        try {
            return wv.canGoForward();
        } catch (e) {
            return false;
        }
    }

    function setupWebviewEvents(tabData) {
        const { webview, tabEl } = { webview: tabData.webviewEl, tabEl: tabData.tabEl };

        webview.addEventListener('dom-ready', () => {
            tabData.isReady = true;
            if (activeTabId === tabData.id) {
                addressInput.value = safeGetURL(webview, tabData.url);
                updateNavState();
            }
        });

        webview.addEventListener('new-window', (e) => {
            e.preventDefault();
            console.log('[Renderer] Interceptada nova janela para URL:', e.url);
            if (e.url) {
                createTab(e.url);
            }
        });

        webview.addEventListener('page-title-updated', (e) => {
            tabData.title = e.title || 'Sem título';
            tabEl.querySelector('.tab-title').textContent = tabData.title;
        });

        webview.addEventListener('page-favicon-updated', (e) => {
            if (e.favicons && e.favicons.length > 0) {
                const faviconSpan = tabEl.querySelector('.tab-favicon');
                faviconSpan.innerHTML = `<img src="${e.favicons[0]}" alt="" />`;
            }
        });

        webview.addEventListener('did-start-loading', () => {
            if (activeTabId === tabData.id) {
                loadingSpinner.classList.add('loading');
            }
        });

        webview.addEventListener('did-stop-loading', () => {
            if (activeTabId === tabData.id) {
                loadingSpinner.classList.remove('loading');
                updateNavState();
            }
        });

        webview.addEventListener('did-fail-load', (e) => {
            console.warn('[Webview Error]', e.errorCode, e.errorDescription, e.validatedURL);
        });

        webview.addEventListener('did-navigate', (e) => {
            tabData.url = e.url;
            if (activeTabId === tabData.id) {
                addressInput.value = e.url;
                updateNavState();
            }
        });

        webview.addEventListener('did-navigate-in-page', (e) => {
            tabData.url = e.url;
            if (activeTabId === tabData.id) {
                addressInput.value = e.url;
                updateNavState();
            }
        });
    }

    function activateTab(tabId) {
        const targetTab = tabs.find(t => t.id === tabId);
        if (!targetTab) return;

        tabs.forEach(t => {
            t.webviewEl.style.display = 'none';
            t.tabEl.classList.remove('active');
        });

        targetTab.webviewEl.style.display = 'flex';
        targetTab.tabEl.classList.add('active');
        activeTabId = tabId;

        addressInput.value = safeGetURL(targetTab.webviewEl, targetTab.url);
        updateNavState();

        targetTab.tabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function closeTab(tabId) {
        const index = tabs.findIndex(t => t.id === tabId);
        if (index === -1) return;

        const tabData = tabs[index];
        tabData.webviewEl.remove();
        tabData.tabEl.remove();

        tabs.splice(index, 1);

        if (activeTabId === tabId) {
            if (tabs.length > 0) {
                const nextIndex = Math.max(0, index - 1);
                activateTab(tabs[nextIndex].id);
            } else {
                createTab();
            }
        }
    }

    function getActiveWebview() {
        const current = tabs.find(t => t.id === activeTabId);
        return current ? current.webviewEl : null;
    }

    function updateNavState() {
        const wv = getActiveWebview();
        btnBack.disabled = !safeCanGoBack(wv);
        btnForward.disabled = !safeCanGoForward(wv);
    }

    /**
     * Normaliza a URL digitada na barra de endereços com suporte perfeito a localhost e IPs locais
     */
    function normalizeUrl(input) {
        let url = input.trim();
        if (!url) return DEFAULT_URL;

        if (/^https?:\/\//i.test(url)) {
            return url;
        }

        const isLocalhostOrIP = /^localhost(:[0-9]+)?(\/.*)?$/i.test(url) ||
                                /^127\.0\.0\.1(:[0-9]+)?(\/.*)?$/i.test(url) ||
                                /^::1(:[0-9]+)?(\/.*)?$/i.test(url) ||
                                /^(192\.168|10|172\.(1[6-9]|2[0-9]|3[0-1]))\.[0-9]+\.[0-9]+(:[0-9]+)?(\/.*)?$/i.test(url) ||
                                /^[^:\s]+:[0-9]+(\/.*)?$/i.test(url);

        if (isLocalhostOrIP) {
            return 'http://' + url;
        }

        if (url.includes(' ') || !url.includes('.')) {
            return `https://www.google.com/search?q=${encodeURIComponent(url)}`;
        }

        return 'https://' + url;
    }

    // Ações dos Botões de Navegação
    btnBack.addEventListener('click', () => {
        const wv = getActiveWebview();
        if (wv && wv.canGoBack()) wv.goBack();
    });

    btnForward.addEventListener('click', () => {
        const wv = getActiveWebview();
        if (wv && wv.canGoForward()) wv.goForward();
    });

    btnReload.addEventListener('click', () => {
        const wv = getActiveWebview();
        if (wv) wv.reload();
    });

    // Botão de Forçar Recarregamento sem Cache (Hard Reload)
    if (btnClearTabCache) {
        btnClearTabCache.addEventListener('click', () => {
            const wv = getActiveWebview();
            if (wv) {
                console.log('[Renderer] Forçando recarregamento ignorando cache...');
                wv.reloadIgnoringCache();
            }
        });
    }

    btnHome.addEventListener('click', () => {
        const wv = getActiveWebview();
        if (wv) wv.loadURL(DEFAULT_URL);
    });

    addressInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const wv = getActiveWebview();
            if (wv) {
                wv.loadURL(normalizeUrl(addressInput.value));
            }
        }
    });

    newTabBtn.addEventListener('click', () => createTab());

    // Estado do Modo Mobile
    let isMobileMode = false;
    const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
    let defaultDesktopUA = '';

    const btnMobileToggle = document.getElementById('btn-mobile-toggle');
    if (btnMobileToggle) {
        btnMobileToggle.addEventListener('click', () => {
            isMobileMode = !isMobileMode;
            const wv = getActiveWebview();

            if (isMobileMode) {
                btnMobileToggle.classList.add('active');
                webviewContainer.classList.add('mobile-mode');
                if (wv) {
                    try {
                        if (!defaultDesktopUA) defaultDesktopUA = wv.getUserAgent();
                        wv.setUserAgent(MOBILE_UA);
                        wv.reload();
                    } catch (e) {
                        console.error('Erro ao definir UserAgent Mobile:', e);
                    }
                }
            } else {
                btnMobileToggle.classList.remove('active');
                webviewContainer.classList.remove('mobile-mode');
                if (wv) {
                    try {
                        if (defaultDesktopUA) wv.setUserAgent(defaultDesktopUA);
                        wv.reload();
                    } catch (e) {
                        console.error('Erro ao restaurar UserAgent Desktop:', e);
                    }
                }
            }
        });
    }

    // Botão de DevTools / Console no Header
    const btnDevtools = document.getElementById('btn-devtools');
    if (btnDevtools) {
        btnDevtools.addEventListener('click', () => {
            const wv = getActiveWebview();
            if (wv) {
                if (wv.isDevToolsOpened()) {
                    wv.closeDevTools();
                } else {
                    wv.openDevTools();
                }
            }
        });
    }

    // Ouvir comando IPC de abrir nova aba (ex: botão direito -> abrir link em nova aba)
    if (window.electronAPI && window.electronAPI.onOpenNewTab) {
        window.electronAPI.onOpenNewTab((url) => {
            console.log('[Renderer IPC] Abrindo nova aba vinda do menu de contexto:', url);
            createTab(url);
        });
    }

    // Atalhos de teclado avançados (Ctrl+T, Ctrl+W, Ctrl+Shift+R, Ctrl+F5, F12, Ctrl+Shift+I/J/C)
    document.addEventListener('keydown', (e) => {
        const isCtrlOrCmd = e.ctrlKey || e.metaKey;

        if (isCtrlOrCmd && e.key.toLowerCase() === 't') {
            e.preventDefault();
            createTab();
        } else if (isCtrlOrCmd && e.key.toLowerCase() === 'w') {
            e.preventDefault();
            if (activeTabId) closeTab(activeTabId);
        } else if ((isCtrlOrCmd && e.shiftKey && e.key.toLowerCase() === 'r') || (isCtrlOrCmd && e.key === 'F5')) {
            // Hard Reload (Ctrl+Shift+R ou Ctrl+F5)
            e.preventDefault();
            const wv = getActiveWebview();
            if (wv) {
                console.log('[Renderer Shortcut] Hard reload ignorando cache');
                wv.reloadIgnoringCache();
            }
        } else if (e.key === 'F12' || (isCtrlOrCmd && e.shiftKey && e.key.toLowerCase() === 'i')) {
            // F12 ou Ctrl+Shift+I -> Alternar DevTools
            e.preventDefault();
            const wv = getActiveWebview();
            if (wv) {
                if (wv.isDevToolsOpened()) {
                    wv.closeDevTools();
                } else {
                    wv.openDevTools();
                }
            }
        } else if (isCtrlOrCmd && e.shiftKey && (e.key.toLowerCase() === 'j' || e.key.toLowerCase() === 'c')) {
            // Ctrl+Shift+J ou Ctrl+Shift+C -> Abrir Console/DevTools
            e.preventDefault();
            const wv = getActiveWebview();
            if (wv) {
                wv.openDevTools();
            }
        }
    });

    createTab();
    updateProtectionDiagnostics();
});
