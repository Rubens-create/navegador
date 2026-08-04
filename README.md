# Nifty Browser - Navegador Desktop para Windows 11 em Electron com Proteção C++ (N-API)

Navegador desktop Chromium baseado em **Electron** para Windows 11 (compatível com Windows 10 versão 2004 ou superior), com suporte a múltiplas abas, navegação completa e módulo nativo C++ compilado via **CMake** para chamar a API Win32 `SetWindowDisplayAffinity`.

---

## 📁 Estrutura do Projeto

```
nifty-planck/
├── package.json
├── CMakeLists.txt                # CMake principal da aplicação
├── README.md                     # Guia completo de compilação e execução
├── .vscode/
│   ├── settings.json             # Configuração C++/CMake do VS Code
│   └── launch.json               # Perfil de execução F5 para VS Code
└── src/
    ├── native/
    │   ├── CMakeLists.txt        # Configuração do alvo C++ (.node)
    │   ├── display_affinity.h    # Definição de constantes Win32 e protótipos N-API
    │   └── display_affinity.cc   # Implementação C++ chamando SetWindowDisplayAffinity e GetLastError
    ├── main/
    │   ├── index.js              # Processo principal do Electron (criação de janela e inicialização WDA)
    │   ├── preload.js            # Exposição IPC via contextBridge
    │   └── native_protection.js  # Carregador do módulo nativo display_affinity.node
    └── renderer/
        ├── index.html            # Interface do usuário (Barra de Abas, Barra de Navegação, Modal Configurações)
        ├── styles.css            # Estilização com design escuro glassmorphism
        └── app.js                # Lógica de gerenciamento de abas e chaveamento de proteção
```

---

## 🛠️ Pré-requisitos

1. **Windows 10 (Build 2004+) ou Windows 11**.
2. **Node.js** (v18.x ou superior) e **npm**.
3. **Visual Studio 2022** com a carga de trabalho:
   - **"Desenvolvimento para desktop com C++"** (*Desktop development with C++*).
   - Inclui as ferramentas **MSVC C++ x64/x86 build tools** e o **CMake**.

---

## 🚀 Passo a Passo de Compilação no Visual Studio 2022

### Opção A: Compilação Automática via Terminal (`cmake-js`)

1. Abra o terminal (PowerShell ou Prompt do Visual Studio **Developer Command Prompt for VS 2022**).
2. Navegue até o diretório do projeto:
   ```bash
   cd nifty-planck
   ```
3. Instale as dependências do Node.js:
   ```bash
   npm install
   ```
4. Compilar o addon C++ nativo para a versão do Electron instalada:
   ```bash
   npm run build:native
   ```
   > Esse comando utiliza a ferramenta `cmake-js` para invocar o gerador do MSVC (Visual Studio 2022) e compilar o arquivo nativo `display_affinity.node` dentro da pasta `build/Release/`.

---

### Opção B: Compilação Manual via Visual Studio 2022 IDE

Se você deseja abrir o projeto nativo C++ diretamente na interface do Visual Studio 2022:

1. Instale os cabeçalhos do Node-API caso não tenha rodado `npm install` previamente.
2. Abra o **Visual Studio 2022**.
3. Clique em **"Abrir uma pasta local"** (*Open a local folder*) e selecione a pasta do projeto `nifty-planck`.
4. O Visual Studio detectará automaticamente o arquivo `CMakeLists.txt` na raiz.
5. No menu superior, defina a configuração para **`x64-Release`** ou **`x64-Debug`**.
6. Vá no menu **Compilar** (*Build*) -> **Compilar Tudo** (*Build All*) (ou pressione `Ctrl+Shift+B`).
7. O Visual Studio compilará o alvo `display_affinity.node` utilizando os compiladores `cl.exe` do VS2022.

---

## 🎮 Como Executar o Navegador

Após compilar o addon nativo (`display_affinity.node`), execute o navegador com:

```bash
npm start
```

Ou no **Visual Studio Code**:
1. Abra a aba de **Executar e Depurar** (`Ctrl+Shift+D`).
2. Selecione a configuração **"Executar Navegador Electron (Main)"**.
3. Pressione **F5**.

---

## 🛡️ Como Funciona a Proteção contra Captura de Tela

1. **Na inicialização da janela principal**:
   - O processo principal (`src/main/index.js`) recupera o manipulador nativo da janela `HWND` via `mainWindow.getNativeWindowHandle()`.
   - Invoca a função C++ N-API `SetDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)` (valor Win32 `0x00000011`).
   - Isso oculta imediatamente o conteúdo da janela de qualquer ferramenta de captura (OBS Studio, Discord, Ferramenta de Captura do Windows, etc.).

2. **Caso ocorra falha Win32**:
   - A chamada recupera o código de erro retornado pela API `GetLastError()`.
   - O erro é formatado com `FormatMessageW` e retornado para o JavaScript com o código e descrição detalhados.

3. **Chaveamento dinâmico no painel de Configurações**:
   - Ao clicar no ícone de **Configurações** (⚙️) na barra do navegador, o modal exibe o toggle **"Proteção contra captura de tela"**.
   - **Desativado**: Executa `SetWindowDisplayAffinity(hwnd, WDA_NONE)` (valor `0x00000000`), permitindo que a tela volte a ser capturada.
   - **Ativado**: Executa `SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE)`, tornando a tela novamente oculta em capturas.
   - O painel exibe o status em tempo real e os códigos de diagnóstico do `GetLastError()`.
