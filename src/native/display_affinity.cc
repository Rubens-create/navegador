#include "display_affinity.h"
#include <string>

// Auxiliar para extrair HWND de Buffer, Number ou BigInt
static HWND ExtractHWND(const Napi::Value& val) {
    if (val.IsBuffer()) {
        Napi::Buffer<void*> buf = val.As<Napi::Buffer<void*>>();
        if (buf.Length() >= sizeof(void*)) {
            return *reinterpret_cast<HWND*>(buf.Data());
        }
    } else if (val.IsNumber()) {
        int64_t ptrVal = val.As<Napi::Number>().Int64Value();
        return reinterpret_cast<HWND>(ptrVal);
    } else if (val.IsBigInt()) {
        bool lossless = false;
        uint64_t ptrVal = val.As<Napi::BigInt>().Uint64Value(&lossless);
        return reinterpret_cast<HWND>(ptrVal);
    }
    return nullptr;
}

/**
 * N-API Method: SetDisplayAffinity
 * Params:
 *  - info[0]: Buffer / Number / BigInt (HWND da janela)
 *  - info[1]: Boolean (true para WDA_EXCLUDEFROMCAPTURE, false para WDA_NONE) ou Number (afinidade customizada)
 * Returns:
 *  - Object { success: boolean, errorCode: number, errorMessage: string, affinityApplied: number }
 */
Napi::Value SetDisplayAffinity(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    Napi::Object result = Napi::Object::New(env);

    if (info.Length() < 2) {
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, ERROR_INVALID_PARAMETER));
        result.Set("errorMessage", Napi::String::New(env, "Argumentos insuficientes. Esperado: (hwnd, enable/affinity)."));
        return result;
    }

    HWND hwnd = ExtractHWND(info[0]);
    if (!hwnd || !IsWindow(hwnd)) {
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, ERROR_INVALID_WINDOW_HANDLE));
        result.Set("errorMessage", Napi::String::New(env, "Handle de janela (HWND) inválido ou nulo."));
        return result;
    }

    DWORD affinity = WDA_NONE;
    if (info[1].IsBoolean()) {
        affinity = info[1].As<Napi::Boolean>().Value() ? WDA_EXCLUDEFROMCAPTURE : WDA_NONE;
    } else if (info[1].IsNumber()) {
        affinity = static_cast<DWORD>(info[1].As<Napi::Number>().Uint32Value());
    }

    BOOL status = SetWindowDisplayAffinity(hwnd, affinity);
    if (status) {
        result.Set("success", Napi::Boolean::New(env, true));
        result.Set("errorCode", Napi::Number::New(env, 0));
        result.Set("errorMessage", Napi::String::New(env, "Sucesso"));
        result.Set("affinityApplied", Napi::Number::New(env, affinity));
    } else {
        DWORD lastErr = GetLastError();
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, lastErr));

        LPWSTR messageBuffer = nullptr;
        size_t size = FormatMessageW(
            FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
            NULL, lastErr, MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT), (LPWSTR)&messageBuffer, 0, NULL);

        std::string strMsg = "Erro Win32 desconhecido.";
        if (size > 0 && messageBuffer != nullptr) {
            std::wstring wmsg(messageBuffer, size);
            // Remover quebras de linha no final da mensagem formatada pelo Windows
            while (!wmsg.empty() && (wmsg.back() == L'\r' || wmsg.back() == L'\n')) {
                wmsg.pop_back();
            }
            int count = WideCharToMultiByte(CP_UTF8, 0, wmsg.c_str(), (int)wmsg.length(), NULL, 0, NULL, NULL);
            if (count > 0) {
                strMsg.resize(count);
                WideCharToMultiByte(CP_UTF8, 0, wmsg.c_str(), (int)wmsg.length(), &strMsg[0], count, NULL, NULL);
            }
            LocalFree(messageBuffer);
        }

        result.Set("errorMessage", Napi::String::New(env, strMsg));
    }

    return result;
}

/**
 * N-API Method: GetDisplayAffinity
 * Params:
 *  - info[0]: Buffer / Number / BigInt (HWND da janela)
 * Returns:
 *  - Object { success: boolean, affinity: number, errorCode: number, errorMessage: string }
 */
Napi::Value GetDisplayAffinity(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    Napi::Object result = Napi::Object::New(env);

    if (info.Length() < 1) {
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, ERROR_INVALID_PARAMETER));
        result.Set("errorMessage", Napi::String::New(env, "Argumento HWND ausente."));
        return result;
    }

    HWND hwnd = ExtractHWND(info[0]);
    if (!hwnd || !IsWindow(hwnd)) {
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, ERROR_INVALID_WINDOW_HANDLE));
        result.Set("errorMessage", Napi::String::New(env, "Handle de janela (HWND) inválido."));
        return result;
    }

    DWORD affinity = WDA_NONE;
    BOOL status = GetWindowDisplayAffinity(hwnd, &affinity);

    if (status) {
        result.Set("success", Napi::Boolean::New(env, true));
        result.Set("affinity", Napi::Number::New(env, affinity));
        result.Set("isProtected", Napi::Boolean::New(env, affinity == WDA_EXCLUDEFROMCAPTURE));
        result.Set("errorCode", Napi::Number::New(env, 0));
        result.Set("errorMessage", Napi::String::New(env, "Sucesso"));
    } else {
        DWORD lastErr = GetLastError();
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, lastErr));
        result.Set("errorMessage", Napi::String::New(env, "Falha ao obter afinidade da janela."));
    }

    return result;
}

// Inicialização do Módulo Node-API
Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set(Napi::String::New(env, "setDisplayAffinity"), Napi::Function::New(env, SetDisplayAffinity));
    exports.Set(Napi::String::New(env, "getDisplayAffinity"), Napi::Function::New(env, GetDisplayAffinity));
    
    // Exportar constantes para uso no JavaScript
    exports.Set(Napi::String::New(env, "WDA_NONE"), Napi::Number::New(env, WDA_NONE));
    exports.Set(Napi::String::New(env, "WDA_EXCLUDEFROMCAPTURE"), Napi::Number::New(env, WDA_EXCLUDEFROMCAPTURE));
    
    return exports;
}

NODE_API_MODULE(display_affinity, Init)
