# Jarvis Live — etapa 1 (v0.14.0)
O projeto independente `desktop-live` é uma implementação nova do roteiro de [Matheus Battisti](https://gist.github.com/matheusbattisti/e33b36bebbf11750c8ec53f0d8f1b912): Electron, React, TypeScript e Tailwind, com SDK JS do Gemini Live. Não depende de Python. O Jarvis Desktop v0.13 permanece em `desktop/`, sem substituição nesta prévia.

## Começar
1. Windows x64: extraia o artefato do workflow **Jarvis Live Electron - Etapa 1**, execute `Jarvis-Live-Setup-0.14.0-x64.exe` (não assinado) e abra Jarvis Live.
2. Clique com o botão direito na esfera e use **Configurar Gemini**. Crie uma chave em https://aistudio.google.com/apikey. Copie o arquivo `.env.example` da pasta aberta para `.env` (sem extensão .txt) e coloque a chave depois de `GEMINI_API_KEY=`. Pode usar a variável de ambiente `GEMINI_API_KEY` no Windows em vez do arquivo. Não compartilhe a chave. O processo principal lê a chave; a interface só recebe um token de uso único.
3. Clique na esfera ou pressione Ctrl+Alt+J. Fale ao microfone em português brasileiro. Use fones para reduzir eco. O modelo é `gemini-4-live`, como no roteiro. O microfone envia áudio para o Gemini durante a conversa; veja os termos e preços do seu projeto no Google AI Studio.
4. Clique de novo ou Ctrl+Alt+P para interromper a conversa. Ctrl+Alt+H oculta/mostra; ocultar desliga o microfone por privacidade. Arraste pela alça sobre a esfera para mover; a posição é salva. Botão direito para sair.
5. Se a chave ou cota estiver incorreta, a esfera apresenta uma mensagem em português.

## Desenvolvimento
Node.js 24:
```powershell
cd desktop-live
npm ci
npm run jarvis
```
Em desenvolvimento, pode pôr `.env` em `desktop-live`. Testes: `npm test`; compilação: `npm run build`; teste de abertura/fechamento da janela Electron: `npm run smoke` (precisa de desktop gráfico). Installer Windows: `npm run dist:win`. Dependências travadas no lockfile.

## Arquitetura e segurança
- Janela sem moldura, transparente, sempre por cima, com React e Tailwind; estilo visual próprio.
- Processo principal limita IPC à janela local, não permite navegação externa, não entrega a chave permanente. O token v1beta é criado sem informar datas de expiração, seguindo a precaução do material. Renderizador isolado e sandbox habilitado; microfone somente para a esfera e somente durante a sessão.
- Captura PCM little-endian 16 kHz/32 ms com AudioWorklet; saída PCM 24 kHz em fila. Interrupção descarta a fila. Legendas da transcrição e estados da esfera vêm dos eventos da API.
- Esta primeira etapa só conversa: não executa ferramentas, portanto não substitui ainda o Jarvis anterior. Não expõe serviços HTTP ou portas. O teste gráfico não utiliza chave, microfone ou a API; teste real requer PC Windows, dispositivo de áudio e chave Gemini válida.

## Próximos passos do roteiro (em ordem)
- [ ] Etapa 1: validar no Windows de Douglas a janela, os atalhos, áudio real, legendas e interrupção.
- [ ] Etapa 2: visão com ativação explícita, retomada de sessão, pesquisa, memória, cartões e painel.
- [ ] Etapa 3: Chrome com perfil dedicado, leitura e ações DOM; operador visual supervisionado, confirmações vinculadas a ações e freio.
- [ ] Etapa 4: skills, notas, rotinas e ajustes.
- [ ] Etapa 5: agente de programação em pasta isolada, tarefas assíncronas, revisão de permissões e preview.
- [ ] Depois: WhatsApp remoto com autenticação própria e permissões mínimas; não executar texto de terceiros como comandos.

Documentação técnica: [referência do autor](https://gist.github.com/matheusbattisti/e33b36bebbf11750c8ec53f0d8f1b912), [Gemini 4 Live](https://aistudio.google.com/docs/models/gemini-4-live), [tokens temporários](https://aistudio.google.com/docs/live-api/ephemeral-tokens), [capacidades Live](https://aistudio.google.com/docs/live-api/capabilities).
