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
    const btnExtensions = document.getElementById('btn-extensions');
    const extensionsCountBadge = document.getElementById('extensions-count-badge');
    const settingsModal = document.getElementById('settings-modal');
    const closeSettingsBtn = document.getElementById('close-settings-btn');
    const btnSaveModal = document.getElementById('btn-save-modal');
    const toggleProtection = document.getElementById('toggle-protection');
    const protectionBadge = document.getElementById('protection-badge');
    const protectionDot = document.getElementById('protection-status-dot');
    const btnClearAllCache = document.getElementById('btn-clear-all-cache');
    const modalTabBtns = document.querySelectorAll('.modal-tab-btn');
    const modalTabPanels = document.querySelectorAll('.modal-tab-panel');

    // Referências de Favoritos (Bookmarks)
    const btnBookmark = document.getElementById('btn-bookmark');
    const btnBookmarksToggle = document.getElementById('btn-bookmarks-toggle');
    const bookmarksBar = document.getElementById('bookmarks-bar');
    const bookmarksList = document.getElementById('bookmarks-list');
    const bookmarkPopover = document.getElementById('bookmark-popover');
    const closeBookmarkPopoverBtn = document.getElementById('close-bookmark-popover');
    const bookmarkTitleInput = document.getElementById('bookmark-title-input');
    const btnSaveBookmark = document.getElementById('btn-save-bookmark');
    const btnRemoveBookmark = document.getElementById('btn-remove-bookmark');

    // Referências de Extensões
    const toggleExtensionsGlobal = document.getElementById('toggle-extensions-global');
    const extensionsGlobalBadge = document.getElementById('extensions-global-badge');
    const btnAddExtensionFolder = document.getElementById('btn-add-extension-folder');
    const btnScanLocalExtensions = document.getElementById('btn-scan-local-extensions');
    const extensionsFeedback = document.getElementById('extensions-feedback');
    const extensionsList = document.getElementById('extensions-list');
    const localExtensionsPanel = document.getElementById('local-extensions-panel');
    const localExtensionsList = document.getElementById('local-extensions-list');
    const closeLocalExtensionsBtn = document.getElementById('close-local-extensions');

    // Referências de Desempenho & RAM
    const perfRamBadge = document.getElementById('perf-ram-badge');
    const perfRamDetails = document.getElementById('perf-ram-details');
    const btnFreeRam = document.getElementById('btn-free-ram');
    const selectAutoSuspend = document.getElementById('select-auto-suspend');
    
    // Diagnóstico
    const diagAffinity = document.getElementById('diag-affinity');
    const diagErrorCode = document.getElementById('diag-error-code');
    const diagErrorMsg = document.getElementById('diag-error-msg');
    const diagLogBox = document.getElementById('diag-log-box');

    // Estado da Aplicação
    let tabs = [];
    let activeTabId = null;
    let tabCounter = 0;
    let bookmarks = [];
    let showBookmarksBar = true;
    let currentPopoverBookmarkId = null;
    let autoSuspendMinutes = 5;
    let perfRefreshTimer = null;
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

    function switchSettingsTab(tabName) {
        modalTabBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tabName);
        });
        modalTabPanels.forEach(panel => {
            panel.classList.toggle('active', panel.id === `panel-${tabName}`);
        });

        if (tabName === 'extensions') {
            refreshExtensionsUI();
        } else if (tabName === 'performance') {
            refreshPerformanceUI();
        }
    }

    modalTabBtns.forEach(btn => {
        btn.addEventListener('click', () => switchSettingsTab(btn.dataset.tab));
    });

    function openSettingsModal(initialTab = 'general') {
        updateProtectionDiagnostics();
        switchSettingsTab(initialTab);
        settingsModal.classList.add('open');

        if (perfRefreshTimer) clearInterval(perfRefreshTimer);
        perfRefreshTimer = setInterval(() => {
            if (settingsModal.classList.contains('open') && document.getElementById('panel-performance')?.classList.contains('active')) {
                refreshPerformanceUI();
            }
        }, 2500);
    }

    btnSettings.addEventListener('click', () => openSettingsModal('general'));
    if (btnExtensions) {
        btnExtensions.addEventListener('click', () => openSettingsModal('extensions'));
    }

    const closeModal = () => {
        settingsModal.classList.remove('open');
        if (perfRefreshTimer) {
            clearInterval(perfRefreshTimer);
            perfRefreshTimer = null;
        }
    };
    closeSettingsBtn.addEventListener('click', closeModal);
    btnSaveModal.addEventListener('click', closeModal);
    settingsModal.addEventListener('click', (e) => {
        if (e.target === settingsModal) closeModal();
    });

    // =========================================================================
    // Lógica de Favoritos (Bookmarks)
    // =========================================================================

    async function loadBookmarks() {
        if (!window.electronAPI?.getBookmarks) return;
        try {
            const res = await window.electronAPI.getBookmarks();
            bookmarks = Array.isArray(res.bookmarks) ? res.bookmarks : [];
            showBookmarksBar = res.showBookmarksBar !== false;
            renderBookmarksBar();
            updateBookmarkButtonState();
        } catch (err) {
            console.error('Erro ao carregar favoritos:', err);
        }
    }

    function getActiveTabObj() {
        return tabs.find(t => t.id === activeTabId) || null;
    }

    function getCurrentTabUrlAndMeta() {
        const tab = getActiveTabObj();
        if (!tab) return null;
        const url = safeGetURL(tab.webviewEl, tab.url);
        return {
            url,
            title: tab.title && tab.title !== 'Nova Aba' ? tab.title : url,
            favicon: tab.faviconUrl || ''
        };
    }

    function updateBookmarkButtonState() {
        if (!btnBookmark) return;
        const meta = getCurrentTabUrlAndMeta();
        const isBookmarked = Boolean(meta && bookmarks.some(b => b.url === meta.url));
        btnBookmark.classList.toggle('bookmarked', isBookmarked);
        btnBookmark.title = isBookmarked ? 'Editar favorito (Ctrl+D)' : 'Favoritar esta página (Ctrl+D)';
    }

    function renderBookmarksBar() {
        if (!bookmarksBar || !bookmarksList) return;

        if (!showBookmarksBar || (bookmarks.length === 0 && !btnBookmarksToggle?.classList.contains('active'))) {
            bookmarksBar.classList.add('hidden');
        } else {
            bookmarksBar.classList.remove('hidden');
        }

        if (btnBookmarksToggle) {
            btnBookmarksToggle.classList.toggle('active', showBookmarksBar);
        }

        bookmarksList.innerHTML = '';
        if (bookmarks.length === 0) {
            const hint = document.createElement('span');
            hint.className = 'bookmarks-empty-hint';
            hint.textContent = 'Nenhum favorito salvo — clique na estrela (☆) na barra de endereços ou pressione Ctrl+D.';
            bookmarksList.appendChild(hint);
            return;
        }

        const fragment = document.createDocumentFragment();
        for (const bm of bookmarks) {
            const item = document.createElement('div');
            item.className = 'bookmark-item';
            item.title = `${bm.title}\n${bm.url}`;

            const fav = document.createElement('span');
            fav.className = 'bookmark-favicon';
            if (bm.favicon) {
                const img = document.createElement('img');
                img.src = bm.favicon;
                img.alt = '';
                img.onerror = () => { fav.textContent = '★'; };
                fav.appendChild(img);
            } else {
                fav.textContent = '★';
            }

            const titleSpan = document.createElement('span');
            titleSpan.className = 'bookmark-title';
            titleSpan.textContent = bm.title || bm.url;

            const removeBtn = document.createElement('button');
            removeBtn.className = 'bookmark-remove';
            removeBtn.title = 'Remover favorito';
            removeBtn.textContent = '×';
            removeBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                await removeBookmarkByFilter({ id: bm.id });
            });

            item.addEventListener('click', (e) => {
                if (e.ctrlKey || e.metaKey) {
                    createTab(bm.url);
                } else {
                    navigateActiveTab(bm.url);
                }
            });

            item.addEventListener('auxclick', (e) => {
                if (e.button === 1) {
                    e.preventDefault();
                    createTab(bm.url);
                }
            });

            item.appendChild(fav);
            item.appendChild(titleSpan);
            item.appendChild(removeBtn);
            fragment.appendChild(item);
        }
        bookmarksList.appendChild(fragment);
    }

    async function removeBookmarkByFilter(filter) {
        if (!window.electronAPI?.removeBookmark) return;
        const res = await window.electronAPI.removeBookmark(filter);
        bookmarks = res.bookmarks || [];
        renderBookmarksBar();
        updateBookmarkButtonState();
    }

    function closeBookmarkPopover() {
        if (bookmarkPopover) bookmarkPopover.classList.remove('open');
        currentPopoverBookmarkId = null;
    }

    async function handleBookmarkAction() {
        if (!window.electronAPI?.addBookmark) return;
        const meta = getCurrentTabUrlAndMeta();
        if (!meta || !meta.url) return;

        let existing = bookmarks.find(b => b.url === meta.url);
        if (!existing) {
            const res = await window.electronAPI.addBookmark(meta);
            bookmarks = res.bookmarks || [];
            if (!showBookmarksBar) {
                showBookmarksBar = true;
                await window.electronAPI.toggleBookmarksBar(true);
            }
            renderBookmarksBar();
            updateBookmarkButtonState();
            existing = bookmarks.find(b => b.url === meta.url);
        }

        if (existing && bookmarkPopover) {
            currentPopoverBookmarkId = existing.id;
            bookmarkTitleInput.value = existing.title || existing.url;
            const rect = btnBookmark.getBoundingClientRect();
            bookmarkPopover.style.top = `${rect.bottom + 8}px`;
            bookmarkPopover.style.right = `${Math.max(12, window.innerWidth - rect.right)}px`;
            bookmarkPopover.classList.add('open');
            bookmarkTitleInput.focus();
            bookmarkTitleInput.select();
        }
    }

    if (btnBookmark) {
        btnBookmark.addEventListener('click', (e) => {
            e.stopPropagation();
            if (bookmarkPopover?.classList.contains('open')) {
                closeBookmarkPopover();
            } else {
                handleBookmarkAction();
            }
        });
    }

    if (closeBookmarkPopoverBtn) {
        closeBookmarkPopoverBtn.addEventListener('click', closeBookmarkPopover);
    }

    if (btnSaveBookmark) {
        btnSaveBookmark.addEventListener('click', async () => {
            if (currentPopoverBookmarkId && window.electronAPI?.updateBookmark) {
                const res = await window.electronAPI.updateBookmark({
                    id: currentPopoverBookmarkId,
                    title: bookmarkTitleInput.value
                });
                bookmarks = res.bookmarks || [];
                renderBookmarksBar();
            }
            closeBookmarkPopover();
        });
    }

    if (bookmarkTitleInput) {
        bookmarkTitleInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') btnSaveBookmark?.click();
            if (e.key === 'Escape') closeBookmarkPopover();
        });
    }

    if (btnRemoveBookmark) {
        btnRemoveBookmark.addEventListener('click', async () => {
            if (currentPopoverBookmarkId) {
                await removeBookmarkByFilter({ id: currentPopoverBookmarkId });
            }
            closeBookmarkPopover();
        });
    }

    document.addEventListener('click', (e) => {
        if (bookmarkPopover?.classList.contains('open') &&
            !bookmarkPopover.contains(e.target) &&
            e.target !== btnBookmark &&
            !btnBookmark?.contains(e.target)) {
            closeBookmarkPopover();
        }
    });

    async function toggleBookmarksBarVisibility() {
        showBookmarksBar = !showBookmarksBar;
        if (window.electronAPI?.toggleBookmarksBar) {
            await window.electronAPI.toggleBookmarksBar(showBookmarksBar);
        }
        renderBookmarksBar();
    }

    if (btnBookmarksToggle) {
        btnBookmarksToggle.addEventListener('click', toggleBookmarksBarVisibility);
    }

    // =========================================================================
    // Lógica de Extensões do Chromium
    // =========================================================================

    function showExtFeedback(message, isError = false) {
        if (!extensionsFeedback) return;
        extensionsFeedback.textContent = message;
        extensionsFeedback.className = isError ? 'ext-feedback error' : 'ext-feedback';
        extensionsFeedback.style.display = 'block';
        setTimeout(() => {
            extensionsFeedback.style.display = 'none';
        }, 5000);
    }

    function createExtensionIconEl(iconDataUrl) {
        const iconBox = document.createElement('div');
        iconBox.className = 'ext-icon';
        if (iconDataUrl) {
            const img = document.createElement('img');
            img.src = iconDataUrl;
            img.alt = '';
            iconBox.appendChild(img);
        } else {
            iconBox.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 1.998c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z"></path></svg>`;
        }
        return iconBox;
    }

    function renderExtensionsState(state) {
        if (!state) return;
        const { extensionsEnabled, extensions } = state;

        if (toggleExtensionsGlobal) toggleExtensionsGlobal.checked = extensionsEnabled;
        if (extensionsGlobalBadge) {
            extensionsGlobalBadge.textContent = extensionsEnabled ? 'Ativadas' : 'Desativadas';
            extensionsGlobalBadge.className = extensionsEnabled ? 'badge badge-active' : 'badge badge-disabled';
        }

        const activeCount = extensionsEnabled ? extensions.filter(e => e.enabled && e.isLoaded).length : 0;
        if (extensionsCountBadge) {
            extensionsCountBadge.textContent = String(activeCount);
            extensionsCountBadge.style.display = activeCount > 0 ? 'inline-flex' : 'none';
        }

        if (!extensionsList) return;
        extensionsList.innerHTML = '';

        if (!extensions || extensions.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'ext-empty';
            empty.textContent = 'Nenhuma extensão adicionada ainda. Carregue uma pasta descompactada ou importe do Chrome/Edge.';
            extensionsList.appendChild(empty);
            return;
        }

        const fragment = document.createDocumentFragment();
        for (const ext of extensions) {
            const item = document.createElement('div');
            item.className = 'ext-item';

            const iconBox = createExtensionIconEl(ext.iconDataUrl);

            const info = document.createElement('div');
            info.className = 'ext-info';

            const nameRow = document.createElement('div');
            nameRow.className = 'ext-name-row';
            const nameSpan = document.createElement('span');
            nameSpan.className = 'ext-name';
            nameSpan.textContent = ext.name;
            const verSpan = document.createElement('span');
            verSpan.className = 'ext-version';
            verSpan.textContent = `v${ext.version}`;
            nameRow.appendChild(nameSpan);
            nameRow.appendChild(verSpan);

            const desc = document.createElement('div');
            desc.className = 'ext-desc';
            desc.textContent = ext.description || ext.path;

            info.appendChild(nameRow);
            info.appendChild(desc);

            const actions = document.createElement('div');
            actions.className = 'ext-actions';

            const pageToOpen = ext.popupPath || ext.optionsPath;
            if (ext.isLoaded && ext.runtimeId && pageToOpen) {
                const openBtn = document.createElement('button');
                openBtn.className = 'btn btn-outline btn-sm';
                openBtn.textContent = 'Abrir';
                openBtn.title = 'Abrir interface/opções da extensão';
                openBtn.addEventListener('click', () => {
                    window.electronAPI.openExtensionPage(ext.runtimeId, pageToOpen, ext.name);
                });
                actions.appendChild(openBtn);
            }

            const switchLabel = document.createElement('label');
            switchLabel.className = 'switch';
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = Boolean(ext.enabled);
            checkbox.addEventListener('change', async () => {
                const res = await window.electronAPI.toggleExtension(ext.path, checkbox.checked);
                if (!res.success) {
                    showExtFeedback(res.error || 'Erro ao alternar extensão.', true);
                }
                renderExtensionsState(res.state || await window.electronAPI.getExtensionsState());
            });
            const slider = document.createElement('span');
            slider.className = 'slider round';
            switchLabel.appendChild(checkbox);
            switchLabel.appendChild(slider);

            const delBtn = document.createElement('button');
            delBtn.className = 'btn btn-secondary btn-sm';
            delBtn.textContent = 'Remover';
            delBtn.addEventListener('click', async () => {
                const res = await window.electronAPI.removeExtension(ext.path);
                renderExtensionsState(res.state);
            });

            actions.appendChild(switchLabel);
            actions.appendChild(delBtn);

            item.appendChild(iconBox);
            item.appendChild(info);
            item.appendChild(actions);
            fragment.appendChild(item);
        }

        extensionsList.appendChild(fragment);
    }

    async function refreshExtensionsUI() {
        if (!window.electronAPI?.getExtensionsState) return;
        const state = await window.electronAPI.getExtensionsState();
        renderExtensionsState(state);
    }

    if (toggleExtensionsGlobal) {
        toggleExtensionsGlobal.addEventListener('change', async (e) => {
            const res = await window.electronAPI.setGlobalExtensionsEnabled(e.target.checked);
            renderExtensionsState(res.state);
            showExtFeedback(
                e.target.checked ? 'Extensões ativadas na sessão do navegador.' : 'Extensões desativadas.',
                false
            );
        });
    }

    if (btnAddExtensionFolder) {
        btnAddExtensionFolder.addEventListener('click', async () => {
            const res = await window.electronAPI.addExtensionFromDialog();
            if (res.canceled) return;
            if (res.success) {
                showExtFeedback(`Extensão "${res.extension.name}" carregada com sucesso!`);
                renderExtensionsState(res.state);
            } else {
                showExtFeedback(res.error || 'Falha ao carregar pasta da extensão.', true);
                if (res.state) renderExtensionsState(res.state);
            }
        });
    }

    if (btnScanLocalExtensions) {
        btnScanLocalExtensions.addEventListener('click', async () => {
            const discovered = await window.electronAPI.scanLocalExtensions();
            if (!localExtensionsPanel || !localExtensionsList) return;

            localExtensionsList.innerHTML = '';
            localExtensionsPanel.style.display = 'flex';

            if (!discovered || discovered.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'ext-empty';
                empty.textContent = 'Nenhuma extensão encontrada nas pastas padrão do Chrome, Edge ou Brave.';
                localExtensionsList.appendChild(empty);
                return;
            }

            const fragment = document.createDocumentFragment();
            for (const ext of discovered) {
                const item = document.createElement('div');
                item.className = 'ext-item';

                const iconBox = createExtensionIconEl(ext.iconDataUrl);
                const info = document.createElement('div');
                info.className = 'ext-info';

                const nameRow = document.createElement('div');
                nameRow.className = 'ext-name-row';
                const nameSpan = document.createElement('span');
                nameSpan.className = 'ext-name';
                nameSpan.textContent = ext.name;
                const srcSpan = document.createElement('span');
                srcSpan.className = 'ext-version';
                srcSpan.textContent = `${ext.source} • v${ext.version}`;
                nameRow.appendChild(nameSpan);
                nameRow.appendChild(srcSpan);

                const desc = document.createElement('div');
                desc.className = 'ext-desc';
                desc.textContent = ext.description || ext.path;

                info.appendChild(nameRow);
                info.appendChild(desc);

                const actions = document.createElement('div');
                actions.className = 'ext-actions';
                const addBtn = document.createElement('button');
                addBtn.className = ext.alreadyAdded ? 'btn btn-outline btn-sm' : 'btn btn-primary btn-sm';
                addBtn.textContent = ext.alreadyAdded ? 'Adicionada' : '+ Ativar';
                addBtn.disabled = Boolean(ext.alreadyAdded);
                addBtn.addEventListener('click', async () => {
                    addBtn.disabled = true;
                    addBtn.textContent = 'Carregando...';
                    const res = await window.electronAPI.addExtensionByPath(ext.path);
                    if (res.success) {
                        addBtn.textContent = 'Adicionada';
                        addBtn.className = 'btn btn-outline btn-sm';
                        showExtFeedback(`Extensão "${ext.name}" importada e ativada!`);
                        renderExtensionsState(res.state);
                    } else {
                        addBtn.disabled = false;
                        addBtn.textContent = '+ Ativar';
                        showExtFeedback(res.error || 'Não foi possível carregar esta extensão.', true);
                    }
                });

                actions.appendChild(addBtn);
                item.appendChild(iconBox);
                item.appendChild(info);
                item.appendChild(actions);
                fragment.appendChild(item);
            }
            localExtensionsList.appendChild(fragment);
        });
    }

    if (closeLocalExtensionsBtn && localExtensionsPanel) {
        closeLocalExtensionsBtn.addEventListener('click', () => {
            localExtensionsPanel.style.display = 'none';
        });
    }

    // =========================================================================
    // Lógica de Desempenho, Economia de RAM e Suspensão de Abas
    // =========================================================================

    function suspendTab(tabData) {
        if (!tabData || tabData.id === activeTabId || tabData.isSuspended || tabData.isAudible || !tabData.webviewEl) {
            return false;
        }
        tabData.url = safeGetURL(tabData.webviewEl, tabData.url);
        try {
            tabData.webviewEl.remove();
        } catch (e) {
            // Ignora
        }
        tabData.webviewEl = null;
        tabData.isSuspended = true;
        tabData.isReady = false;
        tabData.tabEl.classList.add('suspended');
        tabData.tabEl.title = `${tabData.title} (Suspensa para economizar RAM — clique para reativar)`;
        return true;
    }

    function suspendAllInactiveTabs() {
        let count = 0;
        for (const tab of tabs) {
            if (suspendTab(tab)) count++;
        }
        return count;
    }

    async function refreshPerformanceUI() {
        if (!window.electronAPI?.getPerformanceMetrics) return;
        try {
            const metrics = await window.electronAPI.getPerformanceMetrics();
            autoSuspendMinutes = metrics.autoSuspendMinutes;
            const suspendedCount = tabs.filter(t => t.isSuspended).length;

            if (perfRamBadge) {
                perfRamBadge.textContent = `${metrics.totalMemoryMB} MB RAM`;
            }
            if (perfRamDetails) {
                perfRamDetails.textContent =
                    `${metrics.processCount} processo(s) ativo(s) (${metrics.rendererCount} renderer) • ` +
                    `${tabs.length} aba(s) aberta(s), ${suspendedCount} suspensa(s) em economia de RAM.`;
            }
            if (selectAutoSuspend) {
                selectAutoSuspend.value = String(autoSuspendMinutes);
            }
        } catch (err) {
            console.error('Erro ao consultar métricas de RAM:', err);
        }
    }

    if (btnFreeRam) {
        btnFreeRam.addEventListener('click', async () => {
            const suspendedNow = suspendAllInactiveTabs();
            if (window.electronAPI?.trimMemory) {
                await window.electronAPI.trimMemory();
            }
            btnFreeRam.textContent = `Liberado (${suspendedNow} aba${suspendedNow === 1 ? '' : 's'})`;
            setTimeout(() => {
                btnFreeRam.textContent = 'Liberar RAM Agora';
                refreshPerformanceUI();
            }, 1000);
        });
    }

    if (selectAutoSuspend) {
        selectAutoSuspend.addEventListener('change', async (e) => {
            autoSuspendMinutes = Number(e.target.value) || 0;
            if (window.electronAPI?.setPerformanceConfig) {
                await window.electronAPI.setPerformanceConfig({ autoSuspendMinutes });
            }
        });
    }

    // Verificação periódica leve (a cada 30s) para suspender abas ociosas
    setInterval(() => {
        if (autoSuspendMinutes <= 0) return;
        const thresholdMs = autoSuspendMinutes * 60 * 1000;
        const now = Date.now();
        for (const tab of tabs) {
            if (tab.id !== activeTabId && !tab.isSuspended && !tab.isAudible && (now - tab.lastActiveAt >= thresholdMs)) {
                suspendTab(tab);
            }
        }
    }, 30000);

    // =========================================================================
    // Lógica de Gerenciamento de Abas e Webview
    // =========================================================================

    function createWebviewForTab(tabData) {
        const webview = document.createElement('webview');
        webview.setAttribute('id', `wv-${tabData.id}`);
        webview.setAttribute('src', normalizeUrl(tabData.url));
        webview.setAttribute('partition', 'persist:navegador');
        webview.setAttribute('allowpopups', 'true');
        webview.style.display = 'none';

        webviewContainer.appendChild(webview);
        tabData.webviewEl = webview;
        tabData.isReady = false;
        tabData.isSuspended = false;
        setupWebviewEvents(tabData);
        return webview;
    }

    function createTab(url = DEFAULT_URL) {
        tabCounter++;
        const tabId = `tab-${tabCounter}`;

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
            url: normalizeUrl(url),
            faviconUrl: '',
            isReady: false,
            isSuspended: false,
            isAudible: false,
            lastActiveAt: Date.now(),
            webviewEl: null,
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

        createWebviewForTab(tabData);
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
            if (isMobileMode) {
                try {
                    if (!defaultDesktopUA) defaultDesktopUA = webview.getUserAgent();
                    if (webview.getUserAgent() !== MOBILE_UA) {
                        webview.setUserAgent(MOBILE_UA);
                    }
                } catch (e) {
                    // Ignora
                }
            }
            if (activeTabId === tabData.id) {
                addressInput.value = safeGetURL(webview, tabData.url);
                updateNavState();
                updateBookmarkButtonState();
            }
        });

        webview.addEventListener('media-started-playing', () => {
            tabData.isAudible = true;
        });

        webview.addEventListener('media-paused', () => {
            tabData.isAudible = false;
        });

        webview.addEventListener('new-window', (e) => {
            e.preventDefault();
            console.log('[Renderer] Interceptada nova janela para URL:', e.url);
            if (e.url) {
                createTab(e.url);
            }
        });

        webview.addEventListener('page-title-updated', (e) => {
            const nextTitle = e.title || 'Sem título';
            if (tabData.title !== nextTitle) {
                tabData.title = nextTitle;
                tabEl.querySelector('.tab-title').textContent = tabData.title;
                tabEl.title = tabData.title;
            }
        });

        webview.addEventListener('page-favicon-updated', (e) => {
            if (e.favicons && e.favicons.length > 0 && tabData.faviconUrl !== e.favicons[0]) {
                tabData.faviconUrl = e.favicons[0];
                const faviconSpan = tabEl.querySelector('.tab-favicon');
                faviconSpan.innerHTML = '';
                const img = document.createElement('img');
                img.src = e.favicons[0];
                img.alt = '';
                faviconSpan.appendChild(img);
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
                updateBookmarkButtonState();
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
                updateBookmarkButtonState();
            }
        });

        webview.addEventListener('did-navigate-in-page', (e) => {
            tabData.url = e.url;
            if (activeTabId === tabData.id) {
                addressInput.value = e.url;
                updateNavState();
                updateBookmarkButtonState();
            }
        });
    }

    function activateTab(tabId) {
        const targetTab = tabs.find(t => t.id === tabId);
        if (!targetTab) return;

        // Atualiza timestamp da aba que estava ativa anteriormente
        const prevTab = getActiveTabObj();
        if (prevTab && prevTab.id !== tabId) {
            prevTab.lastActiveAt = Date.now();
        }

        // Se a aba estava suspensa para economizar RAM, recria o webview sob demanda
        if (targetTab.isSuspended || !targetTab.webviewEl) {
            targetTab.tabEl.classList.remove('suspended');
            targetTab.tabEl.title = targetTab.title;
            createWebviewForTab(targetTab);
        }

        tabs.forEach(t => {
            if (t.webviewEl) t.webviewEl.style.display = 'none';
            t.tabEl.classList.remove('active');
        });

        targetTab.webviewEl.style.display = 'flex';
        targetTab.tabEl.classList.add('active');
        targetTab.lastActiveAt = Date.now();
        activeTabId = tabId;

        addressInput.value = safeGetURL(targetTab.webviewEl, targetTab.url);
        updateNavState();
        updateBookmarkButtonState();

        targetTab.tabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function closeTab(tabId) {
        const index = tabs.findIndex(t => t.id === tabId);
        if (index === -1) return;

        const tabData = tabs[index];
        if (tabData.webviewEl) {
            try {
                tabData.webviewEl.remove();
            } catch (e) {
                // Ignora
            }
            tabData.webviewEl = null;
        }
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

    function navigateActiveTab(rawUrl) {
        const tab = getActiveTabObj();
        if (!tab) return;
        const normalized = normalizeUrl(rawUrl);
        tab.url = normalized;
        if (!tab.webviewEl) {
            activateTab(tab.id);
            return;
        }
        if (tab.isReady) {
            tab.webviewEl.loadURL(normalized);
        } else {
            tab.webviewEl.setAttribute('src', normalized);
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
        navigateActiveTab(DEFAULT_URL);
    });

    addressInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            navigateActiveTab(addressInput.value);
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

    // Ouvir atalhos encaminhados do foco dentro da webview (Ctrl+D, Ctrl+Shift+B, Ctrl+T, Ctrl+W)
    if (window.electronAPI && window.electronAPI.onBrowserShortcut) {
        window.electronAPI.onBrowserShortcut((action) => {
            if (action === 'bookmark') {
                handleBookmarkAction();
            } else if (action === 'toggle-bookmarks-bar') {
                toggleBookmarksBarVisibility();
            } else if (action === 'new-tab') {
                createTab();
            } else if (action === 'close-tab' && activeTabId) {
                closeTab(activeTabId);
            }
        });
    }

    // Atalhos de teclado avançados (Ctrl+T, Ctrl+W, Ctrl+D, Ctrl+Shift+B, Ctrl+Shift+R, Ctrl+F5, F12, Ctrl+Shift+I/J/C)
    document.addEventListener('keydown', (e) => {
        const isCtrlOrCmd = e.ctrlKey || e.metaKey;

        if (isCtrlOrCmd && !e.shiftKey && e.key.toLowerCase() === 't') {
            e.preventDefault();
            createTab();
        } else if (isCtrlOrCmd && !e.shiftKey && e.key.toLowerCase() === 'w') {
            e.preventDefault();
            if (activeTabId) closeTab(activeTabId);
        } else if (isCtrlOrCmd && !e.shiftKey && e.key.toLowerCase() === 'd') {
            e.preventDefault();
            handleBookmarkAction();
        } else if (isCtrlOrCmd && e.shiftKey && e.key.toLowerCase() === 'b') {
            e.preventDefault();
            toggleBookmarksBarVisibility();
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
    loadBookmarks();
    refreshExtensionsUI();
    refreshPerformanceUI();
});
