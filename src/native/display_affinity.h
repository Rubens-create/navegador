#ifndef DISPLAY_AFFINITY_H
#define DISPLAY_AFFINITY_H

#include <napi.h>
#include <windows.h>

// Garante definição de constantes para compatibilidade no Windows 10 (2004+) e Windows 11
#ifndef WDA_NONE
#define WDA_NONE 0x00000000
#endif

#ifndef WDA_EXCLUDEFROMCAPTURE
#define WDA_EXCLUDEFROMCAPTURE 0x00000011
#endif

// Assinaturas dos métodos N-API
Napi::Value SetDisplayAffinity(const Napi::CallbackInfo& info);
Napi::Value GetDisplayAffinity(const Napi::CallbackInfo& info);

#endif // DISPLAY_AFFINITY_H
