# Jarvis Live 0.19.0 para Windows x64

Etapas 1 a 5 do [roteiro de Matheus Battisti](https://gist.github.com/matheusbattisti/e33b36bebbf11750c8ec53f0d8f1b912). O aplicativo usa Electron, React, Tailwind, TypeScript e o SDK JS do Gemini Live. A versão 0.19.0 atualiza o Jarvis Live 0.18. O Jarvis Desktop com motor Python permanece em outra pasta do repositório.

## Instalação

Extraia o ZIP do fluxo **Jarvis Live Electron - Windows**. Abra `Jarvis-Live-Setup-0.19.0-x64.exe` e inicie Jarvis Live. O instalador não tem assinatura digital. O diretório de configurações permanece o mesmo da 0.15.

### Configurar o Gemini Live

1. Pressione **Ctrl + Alt + K** ou clique com o botão direito na esfera e escolha **Configurar Gemini**. A seção fica em **Painel → Ajustes**. Se houver uma sessão aberta, encerre com **Ctrl + Alt + P** antes de inserir a chave.
2. Cole sua [chave do Google AI Studio](https://aistudio.google.com/apikey) no campo protegido. A linha completa `GEMINI_API_KEY=...` também funciona. Use **Testar e salvar**. Se já existir uma chave, deixe o campo vazio e use **Testar chave atual** para conferir a conexão sem trocá-la.
3. O teste pede um token temporário ao Google e abre uma sessão com o modelo `gemini-4-live` e a voz selecionada. A sessão de teste não liga o microfone, não captura a tela e não envia suas notas, memórias ou conversas. Uma falha preserva a chave anterior. O painel informa problemas de chave, acesso ao modelo, rede, cota ou créditos quando o Google fornece o motivo.
4. Após o teste bem-sucedido, a nova chave é protegida pelo Windows via Electron safeStorage no arquivo `gemini-v1.bin`. Não é preciso reiniciar. A chave salva pelo painel tem prioridade sobre a variável do Windows, que tem prioridade sobre o arquivo `.env`. A opção **Remover chave** apaga somente a cópia salva no painel. Se você já usava uma chave por variável ou arquivo, ela poderá voltar a ser usada. O app não altera essas fontes. Não envie sua chave a ninguém.

## Usar e testar

- Clique na esfera ou pressione **Ctrl + Alt + J** para iniciar ou parar a conversa. Arraste pela borda superior para movê-la. Só a esfera fica na área de trabalho. Se aparecer um erro, pressione **Ctrl + Alt + K** para ver os detalhes. Use fones para reduzir o eco.
- **Ctrl + Alt + V** alterna a visão e inicia a voz se necessário. A visão começa desligada. O anel âmbar tracejado indica espera e o contínuo indica envio. O Gemini recebe imagens JPEG do monitor principal inteiro, no máximo uma por segundo. Antes de ativar, feche qualquer conteúdo sensível. O Jarvis não grava essas imagens em disco. Imagens já enviadas podem continuar no contexto da sessão. Desligar a visão mantém a voz.
- Abra um texto de teste no monitor principal, selecione uma frase, ligue a visão e pergunte “O que está selecionado?”. Repita depois de três minutos. Desligue a visão e verifique que o indicador sumiu.
- **Ctrl + Alt + P** encerra a sessão. **Ctrl + Alt + H** oculta ou mostra a esfera. Ocultar, bloquear a sessão do Windows ou suspender o computador encerra o compartilhamento e o microfone.
- Diga “Jarvis, lembra que eu prefiro respostas curtas”. Espere o aviso de memória salva. Encerre a conversa e inicie outra. Pergunte “Como eu prefiro as respostas?”. O app reconhece pedidos diretos na transcrição, sem extrair lembranças do conteúdo da tela.
- Pergunte “Pesquise a previsão do tempo de hoje em Joinville e diga de qual fonte você tirou”. A pesquisa é uma ferramenta do Gemini. Os links enviados pelo Google aparecem na aba **Fontes** depois da resposta. Nem toda resposta inclui links.
- Peça “Explique com um desenho como funciona uma compra pela internet”. Um cartão com diagrama em SVG pode ser exibido junto da esfera por até 30 segundos. Clique nele para fechar.
- Clique com o botão direito na esfera e escolha **Abrir painel**. A aba **Histórico** mostra as legendas e as conversas. Pesquise as transcrições, remova uma lembrança ou limpe todo o histórico. Apagar uma memória afeta as próximas sessões. Se também quiser remover a transcrição local, limpe o histórico. O contexto já enviado ao Gemini não é apagado por esses controles.

## Controle do computador

1. Em **Painel → Ações**, clique em **Abrir o Chrome do Jarvis**. O Google Chrome instalado no Windows usa um perfil persistente separado em `chrome-perfil`. Faça login pessoalmente, com a voz e a visão desligadas. Feche páginas privadas e desative o controle antes de acessar senhas. O Jarvis fecha o Chrome desse perfil ao sair.
2. Inicie a voz com **Ctrl + Alt + J** e use **Permitir controle** na aba Ações. A autorização vale para a sessão atual. Com ela ativa, o Jarvis pode abrir aplicativos e pastas e enviar textos e elementos visíveis de páginas do seu perfil dedicado ao Gemini mesmo com a visão desligada.
3. Experimente “Abra a pasta Downloads”, “Crie um arquivo chamado Compras na Área de Trabalho com o texto café e pão” ou “Abra no seu Chrome o site https://example.org e leia o primeiro link”. O Chrome do Jarvis usa a aba mantida pelo aplicativo. Uma aba que você abriu à parte não vira automaticamente a aba controlada.
4. O Jarvis pede confirmação antes de abrir um endereço, clicar, preencher, pressionar teclas, voltar, salvar textos ou realizar ações do operador. Verifique o destino e o conteúdo na tela. Responda “sim, confirmo” após a pergunta ou clique com o botão direito na esfera, escolha **Revisar ação pendente** e use os botões do painel. Uma negativa ou resposta incerta cancela. A confirmação vence após 60 segundos. Se o operador estiver usando um programa, prefira a voz para manter o foco na janela. Uma transcrição incorreta pode alterar a decisão. Supervisione as tarefas.
5. Para operar um programa, habilite a visão com **Ctrl + Alt + V**. O operador usa o modelo adicional Gemini Hydrogen, sujeito a disponibilidade e cobrança. Ele recebe capturas do monitor principal. Peça “Abra a Calculadora e faça 23 vezes 4”. Bloco de Notas, Calculadora e Paint têm abertura direta. Para outro aplicativo compatível, abra-o e use **Listar janelas** para escolher a janela antes do pedido. O programa deve permanecer em primeiro plano. Feche documentos particulares antes do teste.
6. **Ctrl + Alt + P** cancela a tarefa, desativa o controle e encerra a sessão. **Desativar** no painel revoga o controle mantendo a voz. Ações já enviadas a outro aplicativo podem terminar. O histórico das últimas 200 ações fica em memória durante a execução.

O navegador só aceita endereços iniciais HTTPS. Numeração de elementos vale para a última leitura. Campos detectados como senhas não são alvos. Formulários dinâmicos, abas novas, controles dentro de frames e mudanças de página podem exigir intervenção. O operador aceita um conjunto limitado de teclas e gestos completos e interrompe após 15 rodadas. Algumas janelas do sistema e navegadores não podem ser selecionados como operador. Não há execução de comandos livres nem recebimento remoto de mensagens pelo WhatsApp.

## Skills, notas e avisos por voz

- Abra **Painel → Skills**. Os arquivos Markdown ficam em `dados/skills` dentro do diretório de dados do usuário do Jarvis Live. O título na primeira linha começa com `# `, seguido por uma linha iniciada por “Quando usar” com dois-pontos e pelas instruções. Use **Abrir pasta** para editar. Clique em **Atualizar** e reinicie a conversa para recarregar a lista. As instruções orientam o modelo e não dão permissão para enviar mensagens.
- **Bom dia** usa a previsão de São Paulo por padrão, como no roteiro. Para a sua cidade, peça “Jarvis, bom dia, me fale a previsão de Joinville e os compromissos de hoje”. **Criar site** ajuda a preparar o pedido para o Claude Code. **Responder comentário** sugere respostas curtas para o YouTube com revisão antes de publicar.
- **Notas** exibe os arquivos de `dados/notas`. A agenda inicial tem três exemplos fictícios do dia de instalação. Substitua-os pelos seus compromissos com datas e horários. Diga “Jarvis, anote na agenda que amanhã às dez tenho reunião”. Confira o texto completo antes de confirmar. O app rejeita uma alteração se o arquivo mudou durante a pergunta. Notas e skills são texto simples. Evite guardar segredos. Arquivos Markdown de até 64 KiB, no máximo 100 por pasta. A leitura por voz tem limite de 16 mil caracteres por arquivo.
- **Rotinas** permite criar, pausar, retomar, excluir e testar avisos. Diga “Jarvis, crie uma rotina todos os dias às nove para me dizer a previsão de Joinville e meus compromissos da agenda”. Confirme o horário e os dias. A programação usa o relógio local do Windows, com até 32 rotinas. **Testar agora** não muda o próximo disparo. As rotinas não executam comandos no PC.
- O Jarvis precisa estar aberto, o PC ligado e desbloqueado. Ele verifica o horário a cada 10 segundos e dispara no máximo uma vez por data para cada rotina. Não há recuperação de horários perdidos. A esfera reaparece mesmo se oculta. O aviso usa uma sessão do Gemini sem microfone, compartilhamento de tela ou ferramentas de controle. O pedido e os trechos pertinentes das skills e notas são enviados ao Google. Para incluir uma nota, mencione “nota” e seu título, por exemplo “leia a nota projeto”. O resumo Bom dia e pedidos de compromissos incluem a agenda. Pedir só a previsão não inclui a agenda. O histórico registra o título da rotina. O aviso pode aguardar uma fala ou confirmação pendente.
- Em **Ajustes**, escolha entre quatro cores, três tamanhos e oito opções de voz. A esfera muda na hora. A voz passa a valer na próxima conversa. A disponibilidade de vozes depende do Gemini. Preferências e rotinas ficam em `dados/painel.json` em texto simples.

## Criar um site com o Claude Code

1. No Windows, use o Chrome instalado, Node.js 24 com npm no PATH e [Claude Code nativo](https://code.claude.com/docs/en/cli-reference) 2.1.248 ou posterior, atualizado e autenticado. Reinicie o Jarvis após a instalação. A criação usa a conta do Claude Code e pode gerar custos além do Gemini.
2. Ative a conversa e escolha **Painel → Ações → Permitir controle**. Peça “Jarvis, peça ao Claude Code um site chamado Café Aurora com cardápio e horários”. Confira o pedido antes de aprovar. O progresso aparece em **Ações**. Você pode continuar conversando. Use **Parar projeto** ou **Ctrl + Alt + P** para cancelar. Encerrar só a voz com Ctrl + Alt + J mantém o projeto já autorizado em andamento. Bloquear ou ocultar a esfera também interrompe o projeto.
3. O Jarvis usa uma pasta nova dentro de `dados/projetos`. **Abrir projetos** mostra os arquivos. Se o nome já existe, use outro. O processo recebe o pedido em segundo plano e devolve App.tsx e CSS. Por segurança o Claude não recebe ferramentas de terminal, de edição direta ou servidores MCP do usuário. O Jarvis grava os arquivos e executa apenas o npm com dependências fixadas e scripts de instalação desativados e o Node com o compilador incluído. A chave do Gemini não é repassada. Uma interrupção pode deixar uma pasta incompleta.
4. O projeto é um site estático React com TypeScript e Vite. A prévia abre em outra aba do Chrome do Jarvis com um endereço local temporário. Apenas os dois arquivos compilados da última prévia ficam disponíveis até sair do app ou gerar outro site. A prévia bloqueia recursos externos e envios de formulário. Não há backend, publicação ou instalação de pacotes sugeridos pelo modelo. Confira o código gerado antes de colocar um site na internet.

## Dados e limites

O arquivo local `conversas-v1.bin` na pasta do aplicativo usa a proteção do Windows via Electron safeStorage. Contém até 60 memórias e as últimas 150 interações transcritas, com fontes quando disponíveis. Apenas as memórias são incluídas como contexto pessoal em novas conversas. O microfone, os quadros de tela autorizados e as perguntas de pesquisa usam serviços do Google. Evite falar senhas ou mostrar dados privados. Consulte os termos e as tarifas do projeto no AI Studio.

A sessão usa compressão de contexto e até três tentativas de reconexão após falhas transitórias. O áudio e a visão pausam durante a reconexão. Sem um identificador de retomada válido, o Jarvis informa quando entra em uma nova conversa. Parte da última fala pode se perder.

## Desenvolvimento

Com Node.js 24, execute na pasta `desktop-live`:

```powershell
npm ci
npm test
npm run build
npm run smoke
npm run jarvis
```

O teste gráfico usa pasta temporária e exemplos locais, sem abrir microfone, tirar capturas ou chamar o Gemini. O teste de uso real precisa de Windows, chave com acesso ao modelo, internet e áudio. Para empacotar no Windows use `npm run dist:win`.

[Visão](https://aistudio.google.com/docs/live-api/capabilities) · [Ferramentas](https://aistudio.google.com/docs/live-api/tools) · [Sessões](https://aistudio.google.com/docs/live-api/session-management)

O build Windows também compila o auxiliar local em C# usando o compilador .NET Framework x64. O workflow testa um perfil temporário do Chrome em uma página simulada, a criação e remoção de texto no diretório Desktop do runner e a abertura do Bloco de Notas. Os testes não operam o mouse real nem usam credenciais.
