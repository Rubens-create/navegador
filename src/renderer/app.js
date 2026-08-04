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
    }

    // Toggle de ativação/desativação da proteção
    toggleProtection.addEventListener('change', async (e) => {
        const enable = e.target.checked;
        if (!window.electronAPI) return;

        try {
            const res = await window.electronAPI.setScreenProtection(enable);
            if (res.success) {
                applyProtectionUI(enable, res);
            } else {
                // Reverter o checkbox caso a chamada nativa falhe e exibir erro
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

        // 1. Criar elemento Webview
        const webview = document.createElement('webview');
        webview.setAttribute('id', `wv-${tabId}`);
        webview.setAttribute('src', normalizeUrl(url));
        webview.setAttribute('allowpopups', 'true');
        webview.style.display = 'none';

        webviewContainer.appendChild(webview);

        // 2. Criar elemento Tab na barra superior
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

        // Eventos da Aba e do Webview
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

        // Ativar a nova aba
        activateTab(tabId);
    }

    function setupWebviewEvents(tabData) {
        const { webview, tabEl } = { webview: tabData.webviewEl, tabEl: tabData.tabEl };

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

        // Ocultar todas as outras webviews e desativar abas
        tabs.forEach(t => {
            t.webviewEl.style.display = 'none';
            t.tabEl.classList.remove('active');
        });

        // Mostrar a webview da aba ativa
        targetTab.webviewEl.style.display = 'flex';
        targetTab.tabEl.classList.add('active');
        activeTabId = tabId;

        // Atualizar barra de endereço
        addressInput.value = targetTab.webviewEl.getURL() || targetTab.url;
        updateNavState();

        // Rolar barra de abas se necessário
        targetTab.tabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function closeTab(tabId) {
        const index = tabs.findIndex(t => t.id === tabId);
        if (index === -1) return;

        const tabData = tabs[index];

        // Remover elementos do DOM
        tabData.webviewEl.remove();
        tabData.tabEl.remove();

        // Remover do array
        tabs.splice(index, 1);

        // Se a aba fechada era a ativa, alternar para a vizinha
        if (activeTabId === tabId) {
            if (tabs.length > 0) {
                const nextIndex = Math.max(0, index - 1);
                activateTab(tabs[nextIndex].id);
            } else {
                // Se fechou todas as abas, cria uma nova automaticamente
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

        // Se contiver espaço ou não tiver ponto, trata como pesquisa no Google
        if (url.includes(' ') || (!url.includes('.') && !url.startsWith('localhost'))) {
            return `https://www.google.com/search?q=${encodeURIComponent(url)}`;
        }

        if (!/^https?:\/\//i.test(url)) {
            url = 'https://' + url;
        }
        return url;
    }

    // Controles de Navegação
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

    // Atalhos de teclado
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 't') {
            e.preventDefault();
            createTab();
        } else if (e.ctrlKey && e.key === 'w') {
            e.preventDefault();
            if (activeTabId) closeTab(activeTabId);
        }
    });

    // Inicializar primeira aba
    createTab();

    // Buscar estado inicial de proteção contra captura
    updateProtectionDiagnostics();
});
