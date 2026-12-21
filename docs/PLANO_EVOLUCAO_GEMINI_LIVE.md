# Evolução do Jarvis — referência Hora de Codar (Gemini Live)

Referência de requisitos: https://gist.github.com/matheusbattisti/e33b36bebbf11750c8ec53f0d8f1b912

> O gist é um roteiro de cinco pedidos e um guia de API, **não** o código-fonte completo do aplicativo mostrado no vídeo. Não presumir que os recursos já funcionam apenas por estarem descritos no roteiro. Verificar nomes de modelos, SDK, limites e custos na documentação oficial antes de integrar.

## Diagnóstico inicial do repositório (21/12/2026)

- Base atual: Python 3.11+, `google-genai`, interface flutuante via `pywebview`, build Windows com PyInstaller/Inno Setup. Não é um projeto Electron/React. **Evitar reescrever tudo sem necessidade.**
- Já existem: Gemini Live (`src/jarvis/assistants/live_assistant.py`), memória, esfera (`src/jarvis/ui/orb.html`), ferramentas para apps e navegadores, permissões, testes e empacotamento .exe.
- O navegador atual usa Playwright; o WhatsApp Web tem módulo dedicado (`src/jarvis/tools/whatsapp_tools.py`), mas é dependente de seletores do site e não garante envio/leitura estáveis.
- Atualmente a ferramenta de WhatsApp trata mensagens recebidas como *dados*, **nunca instruções de execução**. Manter essa proteção para chats comuns.

## Adaptação do roteiro de cinco pedidos

### Etapa 1 — Esfera e conversa

- Revisar os estados da esfera (parado, ouvindo, pensando, falando, executando, erro), legendas legíveis e movimentação suave.
- Atalhos globais configuráveis: falar (Ctrl+Alt+J), ocultar (Ctrl+Alt+H), visão (Ctrl+Alt+V) e parada de emergência (Ctrl+Alt+P). Detectar conflitos com atalhos existentes.
- Conferir captura PCM, reprodução, interrupção instantânea da resposta, tratamento de falta de chave/crédito e reconexão.
- A chave API nunca deve ser exposta no HTML/JavaScript; preferir manter chamadas sensíveis no processo Python.

### Etapa 2 — Visão, memória e painel

- Captura de tela **somente após ativação explícita**; indicar visualmente quando ativa. Oferecer modo de captura pontual e ocultação de notificações sensíveis.
- Memória persistente consultável/editável no painel e histórico de conversa.
- Avaliar compressão de contexto e retomada de sessão contra a versão real do SDK/modelo.
- Buscar dados atuais com fontes e permitir explicações visuais em cartão flutuante.

### Etapa 3 — Ações de navegador e Windows

- Preferir reaproveitar `BrowserTools` e `AppTools`; acrescentar perfil persistente isolado do navegador, comandos legíveis por elementos numerados e logs das ações.
- Fluxo de múltiplos passos: observar, escolher uma ação, executar, observar novamente, verificar resultado, com limites de tempo/passos e botão de cancelamento.
- Controle de outras aplicações apenas em modo explicitamente habilitado; não executar comandos arbitrários sem autorização.
- Confirmar envio, publicação, compra, pagamento, exclusão e ações irreversíveis na **camada de execução**, não apenas na instrução do modelo.

### Etapa 4 — Skills, notas e rotinas

- Skills em arquivos Markdown auditáveis; notas na pasta de dados do usuário; agendamento local enquanto o app estiver aberto.
- Painel com ativação, pausa, execução de teste e histórico; nada de dados fictícios de agenda no uso real.

### Etapa 5 — Desenvolvimento de projetos

- Adaptador opcional para Claude Code/Codex instalado e autenticado; diretório de trabalho isolado, comandos permitidos, limites, logs e cancelamento.
- Resultados apresentados para revisão antes de publicar ou sobrescrever arquivos do usuário.

## Módulo adicional: Jarvis Remote Control

Objetivo: o proprietário controla o PC ligado a partir do celular, preferencialmente por canal confiável e autenticado.

- Não usar o áudio do WhatsApp saindo na caixa e entrando no microfone como via principal: latência, eco e risco de interpretações incorretas.
- Antes de ativar comandos remotos, escolher canal suportado (API oficial do WhatsApp Business, quando aplicável, ou outra opção segura). A automação do WhatsApp Web pessoal pode ser instável e ter riscos para a conta.
- Separar **mensagens recebidas** de **comandos autenticados**. Nunca autorizar execução só porque o nome/telefone exibido parece certo; usar vínculo do dispositivo, segredo adicional e proteção contra repetição.
- Começar com comandos de leitura: status do PC, localização de arquivos e captura de tela com confirmação/local consentimento. Ações que modificam dados só com autorização adicional.
- Registros de auditoria, lista de permissões, desligamento remoto e trava de emergência.

## Critérios de aceite para implementação

1. Testes automatizados passando e empacotamento Windows sem regressão.
2. Interface flutuante visualmente consistente e atalhos funcionando sem interferência em apps.
3. Comandos de navegador testados num site de demonstração e bloqueio de ações sensíveis validado.
4. Reconexão de sessão e cancelamento de tarefas demonstrados.
5. Fluxo remoto bloqueia mensagens não autenticadas e registra cada solicitação.
6. Nenhuma credencial armazenada no GitHub, enviada à interface web ou incluída no instalador.

## Estratégia de entrega

Trabalhar em PRs pequenos e reversíveis. Implementar primeiro uma revisão de interface e confiabilidade da voz, depois visão e automação, e só por último o canal remoto. **Este documento não afirma que as funcionalidades foram implementadas nem testadas no Windows.**
