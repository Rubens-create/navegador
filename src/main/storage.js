const { app } = require('electron');
const path = require('path');
const fs = require('fs');

const USER_DATA_DIR = app.getPath('userData');
const BOOKMARKS_FILE = path.join(USER_DATA_DIR, 'bookmarks.json');
const SETTINGS_FILE = path.join(USER_DATA_DIR, 'browser-settings.json');

const DEFAULT_SETTINGS = {
    extensionsEnabled: true,
    showBookmarksBar: true,
    autoSuspendMinutes: 5,
    extensions: [] // { id, name, version, description, path, enabled, iconDataUrl, popupPath, optionsPath }
};

function readJsonSafe(filePath, fallback) {
    try {
        if (!fs.existsSync(filePath)) {
            return JSON.parse(JSON.stringify(fallback));
        }
        const raw = fs.readFileSync(filePath, 'utf8');
        if (!raw.trim()) return JSON.parse(JSON.stringify(fallback));
        return JSON.parse(raw);
    } catch (err) {
        console.error(`[Storage] Erro ao ler ${filePath}:`, err);
        return JSON.parse(JSON.stringify(fallback));
    }
}

function writeJsonSafe(filePath, data) {
    try {
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (err) {
        console.error(`[Storage] Erro ao salvar ${filePath}:`, err);
        return false;
    }
}

function getBookmarks() {
    const data = readJsonSafe(BOOKMARKS_FILE, []);
    return Array.isArray(data) ? data : [];
}

function saveBookmarks(bookmarks) {
    return writeJsonSafe(BOOKMARKS_FILE, bookmarks);
}

function getSettings() {
    const data = readJsonSafe(SETTINGS_FILE, DEFAULT_SETTINGS);
    return {
        ...DEFAULT_SETTINGS,
        ...data,
        extensions: Array.isArray(data.extensions) ? data.extensions : []
    };
}

function saveSettings(partialOrFull) {
    const current = getSettings();
    const updated = { ...current, ...partialOrFull };
    writeJsonSafe(SETTINGS_FILE, updated);
    return updated;
}

module.exports = {
    getBookmarks,
    saveBookmarks,
    getSettings,
    saveSettings
};
