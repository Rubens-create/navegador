const path = require('path');
const fs = require('fs');

let nativeModule = null;
let loadError = null;

function loadNativeAddon() {
    if (nativeModule) return nativeModule;

    const possiblePaths = [
        path.join(__dirname, '../../build/Release/display_affinity.node'),
        path.join(__dirname, '../../build/Debug/display_affinity.node'),
        path.join(__dirname, '../../build/src/native/Release/display_affinity.node'),
        path.join(__dirname, '../../build/src/native/Debug/display_affinity.node'),
        path.join(__dirname, '../../compiled/display_affinity.node')
    ];

    for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
            try {
                nativeModule = require(p);
                console.log(`[NativeProtection] Módulo N-API C++ carregado com sucesso de: ${p}`);
                return nativeModule;
            } catch (err) {
                console.error(`[NativeProtection] Erro ao carregar biblioteca nativa em ${p}:`, err);
                loadError = err;
            }
        }
    }

    console.warn('[NativeProtection] Módulo nativo display_affinity.node não encontrado. Certifique-se de executar "npm run build:native".');
    return null;
}

/**
 * Aplica a proteção contra captura de tela
 * @param {import('electron').BrowserWindow} window 
 * @param {boolean} enable 
 */
function setScreenProtection(window, enable) {
    if (!window || window.isDestroyed()) {
        return { success: false, errorCode: -1, errorMessage: 'Janela inválida ou destruída.' };
    }

    const addon = loadNativeAddon();
    if (!addon) {
        return {
            success: false,
            errorCode: -2,
            errorMessage: loadError ? loadError.message : 'Módulo C++ nativo não compilado (display_affinity.node).'
        };
    }

    try {
        const hwndBuffer = window.getNativeWindowHandle();
        console.log(`[NativeProtection] HWND Buffer recebido (tamanho ${hwndBuffer.length} bytes):`, hwndBuffer.toString('hex'));

        const result = addon.setDisplayAffinity(hwndBuffer, enable);
        console.log(`[NativeProtection] Resultado N-API SetDisplayAffinity:`, result);
        return result;
    } catch (err) {
        console.error('[NativeProtection] Exceção ao chamar N-API setDisplayAffinity:', err);
        return {
            success: false,
            errorCode: -3,
            errorMessage: `Exceção N-API: ${err.message}`
        };
    }
}

/**
 * Obtém o estado de proteção contra captura de tela
 * @param {import('electron').BrowserWindow} window 
 */
function getScreenProtection(window) {
    if (!window || window.isDestroyed()) {
        return { success: false, errorCode: -1, errorMessage: 'Janela inválida.' };
    }

    const addon = loadNativeAddon();
    if (!addon) {
        return { success: false, errorCode: -2, errorMessage: 'Módulo C++ nativo não disponível.' };
    }

    try {
        const hwndBuffer = window.getNativeWindowHandle();
        return addon.getDisplayAffinity(hwndBuffer);
    } catch (err) {
        return { success: false, errorCode: -3, errorMessage: err.message };
    }
}

module.exports = {
    setScreenProtection,
    getScreenProtection,
    loadNativeAddon
};
