# Sistema de Análise de Risco - Navegador Desktop para Windows 11

Navegador desktop Chromium seguro baseado em **Electron** para Windows 11 (compatível com Windows 10 versão 2004 ou superior), com suporte a múltiplas abas, navegação completa (incluindo ambientes de desenvolvimento em `localhost`) e módulo nativo C++ compilado via **CMake** para chamar a API Win32 `SetWindowDisplayAffinity`.

---

## 📁 Estrutura do Projeto

```
nifty-planck/
├── package.json                  # Dependências e scripts do Sistema de Análise de Risco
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
        └── app.js                # Lógica de gerenciamento de abas, navegação localhost e proteção
```

---

## 🛠️ Pré-requisitos

1. **Windows 10 (Build 2004+) ou Windows 11**.
2. **Node.js** (v18.x ou superior) e **npm**.
3. **Visual Studio 2022** com a carga de trabalho **"Desenvolvimento para desktop com C++"**.

---

## 🚀 Como Compilar e Executar

### Compilação do Addon Nativo C++
```bash
npm install
npm run build:native
```

### Executar a Aplicação
```bash
npm start
```

### Gerar os Instaladores Executáveis (.exe)
```bash
npm run build
```
 Os instaladores serão gerados dentro da pasta **`release/`**.

---

## 🌐 Suporte a `localhost` e Servidores Locais de Desenvolvimento

O **Sistema de Análise de Risco** possui regras inteligentes de normalização de URL:
- Ao digitar `localhost:3000`, `127.0.0.1:8080`, `localhost` ou qualquer porta de desenvolvimento, o navegador conecta automaticamente utilizando **HTTP** (evitando erros de conexão recusada ou SSL).
- Servidores de desenvolvimento locais com certificados autoassinados em HTTPS no `localhost` também são aceitos sem bloqueio.
