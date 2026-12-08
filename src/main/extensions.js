const { session, dialog, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { getSettings, saveSettings } = require('./storage');

const PARTITION_NAME = 'persist:navegador';

// Mapeia path normalizado da extensão -> ID em tempo de execução retornado por session.loadExtension()
const runtimeIdByPath = new Map();

function getNavSession() {
    return session.fromPartition(PARTITION_NAME);
}

/**
 * Resolve strings localizadas no formato __MSG_chave__ usando _locales/
 */
function resolveI18nMessage(extDir, rawText, defaultLocale = 'en') {
    if (!rawText || typeof rawText !== 'string') return rawText || '';
    const match = rawText.match(/^__MSG_(.+)__$/);
    if (!match) return rawText;

    const msgKey = match[1];
    const localesToTry = ['pt_BR', 'pt', defaultLocale, 'en', 'en_US'].filter(Boolean);

    for (const loc of localesToTry) {
        const msgFile = path.join(extDir, '_locales', loc, 'messages.json');
        if (fs.existsSync(msgFile)) {
            try {
                const messages = JSON.parse(fs.readFileSync(msgFile, 'utf8'));
                // Busca case-insensitive (Chrome aceita chaves case-insensitive)
                if (messages[msgKey]?.message) return messages[msgKey].message;
                const lowerKey = msgKey.toLowerCase();
                for (const k of Object.keys(messages)) {
                    if (k.toLowerCase() === lowerKey && messages[k]?.message) {
                        return messages[k].message;
                    }
                }
            } catch (e) {
                // Ignora arquivo de locale malformado
            }
        }
    }
    return rawText;
}

/**
 * Lê o ícone da extensão e converte em Data URL para exibição na interface
 */
function loadExtensionIconDataUrl(extDir, manifest) {
    let iconRelPath = null;
    const iconsObj = manifest.icons || manifest.action?.default_icon || manifest.browser_action?.default_icon;

    if (typeof iconsObj === 'string') {
        iconRelPath = iconsObj;
    } else if (iconsObj && typeof iconsObj === 'object') {
        for (const size of ['48', '64', '32', '128', '16']) {
            if (iconsObj[size]) {
                iconRelPath = iconsObj[size];
                break;
            }
        }
        if (!iconRelPath) {
            const keys = Object.keys(iconsObj);
            if (keys.length > 0) iconRelPath = iconsObj[keys[0]];
        }
    }

    if (!iconRelPath) return null;

    const fullIconPath = path.join(extDir, iconRelPath);
    if (!fs.existsSync(fullIconPath)) return null;

    try {
        const stat = fs.statSync(fullIconPath);
        if (stat.size > 256 * 1024) return null; // Evita carregar imagens gigantes em memória

        const ext = path.extname(fullIconPath).toLowerCase();
        const mime = ext === '.svg' ? 'image/svg+xml'
            : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
            : ext === '.webp' ? 'image/webp'
            : 'image/png';
        const base64 = fs.readFileSync(fullIconPath).toString('base64');
        return `data:${mime};base64,${base64}`;
    } catch (e) {
        return null;
    }
}

/**
 * Resolve o diretório real contendo manifest.json (suporta selecionar pasta pai com subpasta de versão)
 */
function resolveManifestDir(selectedDir) {
    if (!selectedDir || !fs.existsSync(selectedDir)) return null;

    const directManifest = path.join(selectedDir, 'manifest.json');
    if (fs.existsSync(directManifest)) {
        return selectedDir;
    }

    // Caso o usuário selecione uma pasta <extId> do Chrome com subpastas de versão (ex: 1.0.4_0)
    try {
        const entries = fs.readdirSync(selectedDir, { withFileTypes: true })
            .filter(d => d.isDirectory())
            .map(d => path.join(selectedDir, d.name))
            .filter(sub => fs.existsSync(path.join(sub, 'manifest.json')));

        if (entries.length > 0) {
            // Ordena descendente para pegar a versão mais recente
            entries.sort().reverse();
            return entries[0];
        }
    } catch (e) {
        return null;
    }

    return null;
}

/**
 * Lê metadados de uma extensão a partir da sua pasta
 */
function readExtensionMetadata(extDir) {
    const resolvedDir = resolveManifestDir(extDir);
    if (!resolvedDir) return null;

    try {
        const manifestPath = path.join(resolvedDir, 'manifest.json');
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const defaultLocale = manifest.default_locale || 'en';

        const name = resolveI18nMessage(resolvedDir, manifest.name, defaultLocale) || path.basename(resolvedDir);
        const description = resolveI18nMessage(resolvedDir, manifest.description, defaultLocale) || '';
        const popupPath = manifest.action?.default_popup || manifest.browser_action?.default_popup || null;
        const optionsPath = manifest.options_ui?.page || manifest.options_page || null;

        return {
            path: path.normalize(resolvedDir),
            name,
            version: manifest.version || '1.0.0',
            manifestVersion: manifest.manifest_version || 3,
            description,
            iconDataUrl: loadExtensionIconDataUrl(resolvedDir, manifest),
            popupPath,
            optionsPath
        };
    } catch (err) {
        console.error(`[Extensions] Falha ao ler manifest.json em ${resolvedDir}:`, err);
        return null;
    }
}

/**
 * Carrega uma única extensão na sessão persistente do navegador
 */
async function loadSingleExtension(extPath) {
    const navSession = getNavSession();
    const normPath = path.normalize(extPath);

    // Verifica se já está carregada nesta sessão
    const existingId = runtimeIdByPath.get(normPath);
    if (existingId) {
        const all = navSession.getAllExtensions();
        const found = all.find(e => e.id === existingId);
        if (found) return { success: true, extension: found };
    }

    if (!fs.existsSync(path.join(normPath, 'manifest.json'))) {
        return { success: false, error: 'Pasta ou manifest.json não encontrado no disco.' };
    }

    try {
        const loaded = await navSession.loadExtension(normPath, { allowFileAccess: true });
        runtimeIdByPath.set(normPath, loaded.id);
        console.log(`[Extensions] Extensão carregada: ${loaded.name} (${loaded.id})`);
        return { success: true, extension: loaded };
    } catch (err) {
        console.error(`[Extensions] Erro ao carregar extensão ${normPath}:`, err);
        return { success: false, error: err.message };
    }
}

/**
 * Remove (descarrega) uma extensão da sessão em tempo de execução
 */
function unloadSingleExtension(extPath) {
    const navSession = getNavSession();
    const normPath = path.normalize(extPath);
    const runtimeId = runtimeIdByPath.get(normPath);

    if (runtimeId) {
        try {
            navSession.removeExtension(runtimeId);
            runtimeIdByPath.delete(normPath);
            console.log(`[Extensions] Extensão descarregada: ${runtimeId}`);
        } catch (err) {
            console.error(`[Extensions] Erro ao descarregar extensão ${runtimeId}:`, err);
        }
    } else {
        // Fallback: procura por path em getAllExtensions()
        const loaded = navSession.getAllExtensions().find(e => path.normalize(e.path) === normPath);
        if (loaded) {
            navSession.removeExtension(loaded.id);
        }
    }
}

/**
 * Carrega todas as extensões habilitadas na inicialização do app
 */
async function loadEnabledExtensionsOnBoot() {
    const settings = getSettings();
    if (!settings.extensionsEnabled) {
        console.log('[Extensions] Suporte a extensões desativado nas configurações.');
        return;
    }

    const enabledExts = settings.extensions.filter(e => e.enabled);
    if (enabledExts.length === 0) return;

    console.log(`[Extensions] Carregando ${enabledExts.length} extensão(ões) salva(s)...`);
    for (const ext of enabledExts) {
        await loadSingleExtension(ext.path);
    }
}

/**
 * Retorna o estado completo de extensões para a UI
 */
function getExtensionsState() {
    const settings = getSettings();
    const navSession = getNavSession();
    const loadedExts = navSession.getAllExtensions();

    const extensions = settings.extensions.map(ext => {
        const normPath = path.normalize(ext.path);
        const runtimeId = runtimeIdByPath.get(normPath) ||
            loadedExts.find(l => path.normalize(l.path) === normPath)?.id ||
            null;
        const isLoaded = Boolean(runtimeId && loadedExts.some(l => l.id === runtimeId));

        return {
            ...ext,
            runtimeId,
            isLoaded
        };
    });

    return {
        extensionsEnabled: settings.extensionsEnabled,
        extensions
    };
}

/**
 * Adiciona uma extensão pelo caminho da pasta e opcionalmente carrega imediatamente
 */
async function addExtensionByPath(extDir) {
    const meta = readExtensionMetadata(extDir);
    if (!meta) {
        return {
            success: false,
            error: 'Não foi possível encontrar um arquivo manifest.json válido nesta pasta.'
        };
    }

    const settings = getSettings();
    const existingIndex = settings.extensions.findIndex(
        e => path.normalize(e.path).toLowerCase() === meta.path.toLowerCase()
    );

    if (existingIndex !== -1) {
        // Já existe na lista — apenas habilita
        settings.extensions[existingIndex] = {
            ...settings.extensions[existingIndex],
            ...meta,
            enabled: true
        };
    } else {
        settings.extensions.push({
            ...meta,
            enabled: true,
            addedAt: Date.now()
        });
    }

    // Ao adicionar uma extensão manualmente, garante que o sistema global de extensões esteja ligado
    const updatedSettings = saveSettings({
        extensionsEnabled: true,
        extensions: settings.extensions
    });

    const loadRes = await loadSingleExtension(meta.path);
    if (!loadRes.success) {
        return {
            success: false,
            error: `Erro ao carregar no Chromium: ${loadRes.error}`,
            state: getExtensionsState()
        };
    }

    return {
        success: true,
        extension: loadRes.extension,
        state: getExtensionsState(),
        settings: updatedSettings
    };
}

/**
 * Abre diálogo nativo para escolher pasta de extensão descompactada
 */
async function addExtensionFromDialog(parentWindow) {
    const result = await dialog.showOpenDialog(parentWindow, {
        title: 'Selecionar Pasta da Extensão (Descompactada / manifest.json)',
        properties: ['openDirectory']
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return { canceled: true };
    }

    return addExtensionByPath(result.filePaths[0]);
}

/**
 * Ativa/desativa uma extensão específica
 */
async function toggleExtension(extPath, enable) {
    const settings = getSettings();
    const normPath = path.normalize(extPath);
    const target = settings.extensions.find(e => path.normalize(e.path).toLowerCase() === normPath.toLowerCase());
    if (!target) {
        return { success: false, error: 'Extensão não encontrada.' };
    }

    target.enabled = Boolean(enable);
    saveSettings({ extensions: settings.extensions });

    if (enable && settings.extensionsEnabled) {
        const res = await loadSingleExtension(target.path);
        if (!res.success) {
            target.enabled = false;
            saveSettings({ extensions: settings.extensions });
            return { success: false, error: res.error, state: getExtensionsState() };
        }
    } else {
        unloadSingleExtension(target.path);
    }

    return { success: true, state: getExtensionsState() };
}

/**
 * Remove uma extensão da lista e descarrega da sessão
 */
function removeExtensionFromList(extPath) {
    const settings = getSettings();
    const normPath = path.normalize(extPath);
    unloadSingleExtension(normPath);

    const filtered = settings.extensions.filter(
        e => path.normalize(e.path).toLowerCase() !== normPath.toLowerCase()
    );
    saveSettings({ extensions: filtered });
    return { success: true, state: getExtensionsState() };
}

/**
 * Ativa ou desativa globalmente todas as extensões
 */
async function setGlobalExtensionsEnabled(enable) {
    const settings = saveSettings({ extensionsEnabled: Boolean(enable) });

    if (enable) {
        for (const ext of settings.extensions) {
            if (ext.enabled) {
                await loadSingleExtension(ext.path);
            }
        }
    } else {
        const navSession = getNavSession();
        for (const ext of navSession.getAllExtensions()) {
            try {
                navSession.removeExtension(ext.id);
            } catch (e) {
                // Ignora
            }
        }
        runtimeIdByPath.clear();
    }

    return { success: true, state: getExtensionsState() };
}

/**
 * Escaneia extensões instaladas no Chrome, Edge e Brave do Windows para importação com 1 clique
 */
function scanInstalledBrowserExtensions() {
    const localAppData = process.env.LOCALAPPDATA || '';
    if (!localAppData) return [];

    const sources = [
        { name: 'Google Chrome', dir: path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Extensions') },
        { name: 'Microsoft Edge', dir: path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Extensions') },
        { name: 'Brave', dir: path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Default', 'Extensions') }
    ];

    const settings = getSettings();
    const addedPaths = new Set(settings.extensions.map(e => path.normalize(e.path).toLowerCase()));
    const discovered = [];
    const seenKeys = new Set();

    for (const src of sources) {
        if (!fs.existsSync(src.dir)) continue;

        try {
            const extIds = fs.readdirSync(src.dir, { withFileTypes: true }).filter(d => d.isDirectory());
            for (const idDir of extIds) {
                // Ignora pasta Temp interna do Chrome
                if (idDir.name === 'Temp') continue;

                const fullIdDir = path.join(src.dir, idDir.name);
                const meta = readExtensionMetadata(fullIdDir);
                if (!meta) continue;

                // Ignora extensões internas/sistema sem sentido no Electron (ex: Google Docs Offline interno)
                if (meta.name.startsWith('__MSG_')) continue;

                const dedupeKey = `${meta.name.toLowerCase()}@${meta.version}`;
                if (seenKeys.has(dedupeKey)) continue;
                seenKeys.add(dedupeKey);

                discovered.push({
                    ...meta,
                    source: src.name,
                    alreadyAdded: addedPaths.has(meta.path.toLowerCase())
                });
            }
        } catch (err) {
            console.warn(`[Extensions] Erro ao escanear ${src.name}:`, err.message);
        }
    }

    return discovered.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Abre página de popup ou opções de uma extensão carregada em janela protegida
 */
function openExtensionWindow(runtimeId, relativePagePath, title = 'Extensão') {
    if (!runtimeId || !relativePagePath) return { success: false, error: 'Página da extensão indisponível.' };

    const cleanRel = relativePagePath.replace(/^\/+/, '');
    const extUrl = `chrome-extension://${runtimeId}/${cleanRel}`;

    const extWin = new BrowserWindow({
        width: 440,
        height: 600,
        title: title,
        autoHideMenuBar: true,
        webPreferences: {
            partition: PARTITION_NAME,
            nodeIntegration: false,
            contextIsolation: true
        }
    });

    extWin.loadURL(extUrl);
    return { success: true, url: extUrl };
}

module.exports = {
    loadEnabledExtensionsOnBoot,
    getExtensionsState,
    addExtensionByPath,
    addExtensionFromDialog,
    toggleExtension,
    removeExtensionFromList,
    setGlobalExtensionsEnabled,
    scanInstalledBrowserExtensions,
    openExtensionWindow
};
