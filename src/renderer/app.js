// Gerenciador da Interface do Navegador Multi-Abas
document.addEventListener('DOMContentLoaded', () => {
    // Referências do DOM
    const tabsBar = document.getElementById('tabs-bar');
    const newTabBtn = document.getElementById('new-tab-btn');
    const btnBack = document.getElementById('btn-back');
    const btnForward = document.getElementById('btn-forward');
    const btnReload = document.getElementById('btn-reload');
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

    function setupWebviewEvents(tabData) {
        const { webview, tabEl } = { webview: tabData.webviewEl, tabEl: tabData.tabEl };

        // Intercepta solicitações de nova janela (Canva, window.open, target="_blank") e abre como UMA NOVA ABA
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

        addressInput.value = targetTab.webviewEl.getURL() || targetTab.url;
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
        if (wv) {
            btnBack.disabled = !wv.canGoBack();
            btnForward.disabled = !wv.canGoForward();
        }
    }

    function normalizeUrl(input) {
        let url = input.trim();
        if (!url) return DEFAULT_URL;

        if (url.includes(' ') || (!url.includes('.') && !url.startsWith('localhost'))) {
            return `https://www.google.com/search?q=${encodeURIComponent(url)}`;
        }

        if (!/^https?:\/\//i.test(url)) {
            url = 'https://' + url;
        }
        return url;
    }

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

    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 't') {
            e.preventDefault();
            createTab();
        } else if (e.ctrlKey && e.key === 'w') {
            e.preventDefault();
            if (activeTabId) closeTab(activeTabId);
        }
    });

    createTab();
    updateProtectionDiagnostics();
});
