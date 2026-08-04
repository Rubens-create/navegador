#include "display_affinity.h"
#include <string>
#include <sstream>
#include <iomanip>
#include <iostream>
#include <cstring>
#include <algorithm>

/**
 * Extrai com segurança o HWND a partir de um Buffer (8 bytes em x64), BigInt ou Number
 */
static HWND ExtractHWND(const Napi::Value& val, std::string& logStr) {
    uintptr_t ptrVal = 0;
    std::stringstream ss;

    if (val.IsBuffer()) {
        Napi::Buffer<char> buf = val.As<Napi::Buffer<char>>();
        size_t len = buf.Length();
        ss << "Buffer Length: " << len << " bytes. Hex bytes: [";
        for (size_t i = 0; i < len; ++i) {
            ss << std::hex << std::setw(2) << std::setfill('0') << (int)(unsigned char)buf.Data()[i] << " ";
        }
        ss << "]. ";

        if (len >= sizeof(uintptr_t)) {
            std::memcpy(&ptrVal, buf.Data(), sizeof(uintptr_t));
        } else if (len > 0) {
            std::memcpy(&ptrVal, buf.Data(), len);
        }
    } else if (val.IsBigInt()) {
        bool lossless = false;
        ptrVal = static_cast<uintptr_t>(val.As<Napi::BigInt>().Uint64Value(&lossless));
        ss << "BigInt Value: 0x" << std::hex << ptrVal << ". ";
    } else if (val.IsNumber()) {
        // Converte sem truncar int32
        int64_t numVal = val.As<Napi::Number>().Int64Value();
        ptrVal = static_cast<uintptr_t>(numVal);
        ss << "Number Value: 0x" << std::hex << ptrVal << ". ";
    } else {
        ss << "Tipo invalido recebido para HWND. ";
    }

    logStr = ss.str();
    return reinterpret_cast<HWND>(ptrVal);
}

/**
 * N-API Method: SetDisplayAffinity
 * Aplica a proteção contra captura de tela e registra diagnósticos detalhados Win32
 */
Napi::Value SetDisplayAffinity(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();
    Napi::Object result = Napi::Object::New(env);

    if (info.Length() < 2) {
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, ERROR_INVALID_PARAMETER));
        result.Set("errorMessage", Napi::String::New(env, "Argumentos insuficientes. Esperado: (hwndBuffer, enable)."));
        return result;
    }

    std::string extractLog;
    HWND rawHwnd = ExtractHWND(info[0], extractLog);

    DWORD affinity = WDA_NONE;
    if (info[1].IsBoolean()) {
        affinity = info[1].As<Napi::Boolean>().Value() ? WDA_EXCLUDEFROMCAPTURE : WDA_NONE;
    } else if (info[1].IsNumber()) {
        affinity = static_cast<DWORD>(info[1].As<Napi::Number>().Uint32Value());
    }

    std::stringstream logSS;
    logSS << extractLog;
    logSS << "HWND Extraido: 0x" << std::hex << (uintptr_t)rawHwnd << ". ";

    // Validação estrita via IsWindow()
    BOOL isWin = IsWindow(rawHwnd);
    logSS << "IsWindow(rawHwnd): " << (isWin ? "TRUE" : "FALSE") << ". ";

    DWORD threadId = 0;
    DWORD processId = 0;
    if (isWin) {
        threadId = GetWindowThreadProcessId(rawHwnd, &processId);
        logSS << "GetWindowThreadProcessId: ThreadID=" << std::dec << threadId << ", ProcessID=" << processId << ". ";
    } else {
        DWORD errIsWin = GetLastError();
        logSS << "GetLastError() apos IsWindow falhar: " << std::dec << errIsWin << ". ";
    }

    DWORD currentProcId = GetCurrentProcessId();
    DWORD currentThreadId = GetCurrentThreadId();
    logSS << "Processo Atual: PID=" << std::dec << currentProcId << ", TID=" << currentThreadId << ". ";

    // Tentar obter a janela Top-Level (GA_ROOT) caso o rawHwnd seja uma subclasse ou view interna
    HWND targetHwnd = rawHwnd;
    if (isWin) {
        HWND rootHwnd = GetAncestor(rawHwnd, GA_ROOT);
        if (rootHwnd && IsWindow(rootHwnd)) {
            logSS << "GetAncestor(GA_ROOT): 0x" << std::hex << (uintptr_t)rootHwnd << ". ";
            targetHwnd = rootHwnd;
        }
    }

    if (!isWin || !targetHwnd) {
        DWORD err = GetLastError();
        if (err == 0) err = ERROR_INVALID_WINDOW_HANDLE;

        std::cout << "[NativeAddon LOG - ERRO] " << logSS.str() << std::endl;

        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, err));
        result.Set("errorMessage", Napi::String::New(env, "Handle de janela (HWND) invalido ou nao e uma janela Win32 ativa."));
        result.Set("logDetails", Napi::String::New(env, logSS.str()));
        return result;
    }

    // Chamada principal para a API do Windows SetWindowDisplayAffinity
    BOOL status = SetWindowDisplayAffinity(targetHwnd, affinity);
    DWORD lastErr = GetLastError();

    logSS << "SetWindowDisplayAffinity(0x" << std::hex << (uintptr_t)targetHwnd 
          << ", 0x" << affinity << ") => Resultado: " << (status ? "SUCESSO" : "FALHA") 
          << ", GetLastError(): " << std::dec << lastErr << ". ";

    // Fallback: Se falhou no targetHwnd (Root) e rawHwnd for diferente, tenta diretamente no rawHwnd
    if (!status && targetHwnd != rawHwnd) {
        logSS << "Tentando fallback em rawHwnd... ";
        status = SetWindowDisplayAffinity(rawHwnd, affinity);
        lastErr = GetLastError();
        logSS << "Fallback SetWindowDisplayAffinity(rawHwnd) => Resultado: " << (status ? "SUCESSO" : "FALHA") 
              << ", GetLastError(): " << std::dec << lastErr << ". ";
    }

    std::cout << "[NativeAddon LOG] " << logSS.str() << std::endl;

    result.Set("logDetails", Napi::String::New(env, logSS.str()));

    if (status) {
        result.Set("success", Napi::Boolean::New(env, true));
        result.Set("errorCode", Napi::Number::New(env, 0));
        result.Set("errorMessage", Napi::String::New(env, "Sucesso"));
        result.Set("affinityApplied", Napi::Number::New(env, affinity));
        result.Set("hwndUsed", Napi::BigInt::New(env, (uint64_t)targetHwnd));
    } else {
        LPWSTR messageBuffer = nullptr;
        size_t size = FormatMessageW(
            FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS,
            NULL, lastErr, MAKELANGID(LANG_NEUTRAL, SUBLANG_DEFAULT), (LPWSTR)&messageBuffer, 0, NULL);

        std::string strMsg = "Erro Win32.";
        if (size > 0 && messageBuffer != nullptr) {
            std::wstring wmsg(messageBuffer, size);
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

        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, lastErr));
        result.Set("errorMessage", Napi::String::New(env, strMsg));
    }

    return result;
}

/**
 * N-API Method: GetDisplayAffinity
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

    std::string extractLog;
    HWND rawHwnd = ExtractHWND(info[0], extractLog);

    HWND targetHwnd = rawHwnd;
    if (IsWindow(rawHwnd)) {
        HWND root = GetAncestor(rawHwnd, GA_ROOT);
        if (root && IsWindow(root)) targetHwnd = root;
    }

    if (!IsWindow(targetHwnd)) {
        DWORD err = GetLastError();
        if (err == 0) err = ERROR_INVALID_WINDOW_HANDLE;
        result.Set("success", Napi::Boolean::New(env, false));
        result.Set("errorCode", Napi::Number::New(env, err));
        result.Set("errorMessage", Napi::String::New(env, "Handle de janela (HWND) invalido."));
        return result;
    }

    DWORD affinity = WDA_NONE;
    BOOL status = GetWindowDisplayAffinity(targetHwnd, &affinity);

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
    
    exports.Set(Napi::String::New(env, "WDA_NONE"), Napi::Number::New(env, WDA_NONE));
    exports.Set(Napi::String::New(env, "WDA_EXCLUDEFROMCAPTURE"), Napi::Number::New(env, WDA_EXCLUDEFROMCAPTURE));
    
    return exports;
}

NODE_API_MODULE(display_affinity, Init)
