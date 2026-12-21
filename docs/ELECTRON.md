# Jarvis Desktop — Electron v0.13.0 (prévia)
A pedido do proprietário, a interface passa a usar **Electron + React + TypeScript**, em vez de pywebview, seguindo a direção do [roteiro de Matheus Battisti](https://gist.github.com/matheusbattisti/e33b36bebbf11750c8ec53f0d8f1b912). O motor Python existente é mantido como processo filho local para preservar Gemini Live, memória, ferramentas e verificações de segurança. A interface e o processo principal do desktop são novos; não foi copiada a interface de outro aplicativo.

## O que esta prévia inclui
- Janela de controle com conversa, esfera animada com estados e nível de áudio reais, modo flutuante sempre visível, atalhos e parada de sessão.
- Conversa por voz (Gemini Live) e por texto (Gemini), alternadas para evitar dois agentes executando tarefas ao mesmo tempo.
- Configuração de chave e voz, fones e permissões, com os arquivos de preferências do Jarvis existente. A voz exige chave e conexão à internet; ferramentas dependem de permissões e confirmações do motor.
- Comunicação por pipes JSON, sem servidor HTTP, com interface Electron isolada, sem Node.js no renderer e sem navegação externa.
- Build Windows previsto com Electron Builder/NSIS e motor PyInstaller. A versão anterior permanece separada.

## Rodar a partir do código no Windows
Na raiz:
```powershell
py -3.12 -m venv .venv-build
.\.venv-build\Scripts\python.exe -m pip install -r packaging/requirements-build.txt
.\.venv-build\Scripts\python.exe -m pip install --no-deps .
cd desktop
npm install
npm start
```
Use Node 24. Na primeira execução, abra Configurações, informe a chave Gemini se necessário e selecione as permissões. O microfone só é aberto ao ativar a sessão de voz. Desative a voz antes de usar o texto ou alterar configurações. O modelo e a voz seguem as configurações existentes; valores definidos no ambiente têm precedência.

## Build
Na raiz (ambiente Python já configurado acima):
```powershell
.\.venv-build\Scripts\python.exe -m PyInstaller --noconfirm --clean --distpath dist-engine --workpath build-engine packaging/engine.spec
cd desktop
npm run dist:win
```
O fluxo GitHub Actions "Jarvis Desktop Electron" também gera o artefato Windows x64. O primeiro build resolve as dependências npm; depois, revisar e versionar package-lock.json para tornar o build reproduzível. O instalador não está assinado digitalmente.

## Limites desta etapa
Não é ainda uma reescrita integral do motor em TypeScript. WhatsApp permanece com a implementação existente (inclusive suas limitações de seletores); não há recebimento remoto de comandos, captura de tela/visão, agendador de skills ou integração Codex/Claude nesta etapa. O histórico da interface dura somente a sessão; a memória do motor existente continua separada. Atalhos podem conflitar com outros aplicativos. A parada encerra o motor, mas não desfaz ações já executadas e não garante fechar aplicativos externos já abertos. O teste real de microfone, API, navegador e instalador deve ocorrer no Windows antes de substituir a versão principal.
