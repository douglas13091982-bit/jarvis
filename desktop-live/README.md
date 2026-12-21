# Jarvis Live 0.15.0 para Windows x64

Segunda etapa do [roteiro de Matheus Battisti](https://gist.github.com/matheusbattisti/e33b36bebbf11750c8ec53f0d8f1b912). O aplicativo usa Electron, React, Tailwind, TypeScript e o SDK JS do Gemini Live. A versão 0.15 atualiza o Jarvis Live 0.14. O Jarvis Desktop com motor Python permanece em outra pasta do repositório.

## Instalação

Extraia o ZIP do fluxo **Jarvis Live Electron - Etapa 2**. Abra `Jarvis-Live-Setup-0.15.0-x64.exe` e inicie Jarvis Live. O instalador não tem assinatura digital. O diretório de configurações permanece o mesmo da 0.14.

Se faltar a chave, clique com o botão direito na esfera e escolha **Configurar Gemini**. Ao abrir a pasta, copie `.env.example` para `.env`, sem extensão .txt, e coloque a [chave do Google AI Studio](https://aistudio.google.com/apikey) depois de `GEMINI_API_KEY=`. A variável de ambiente do Windows com esse nome tem prioridade. Mantenha o arquivo privado. A interface de voz recebe um token temporário. O modelo é `gemini-4-live`. Use fones para reduzir o eco.

## Usar e testar

- Clique na esfera ou pressione **Ctrl + Alt + J** para iniciar ou parar a conversa. Use a alça acima da esfera para movê-la.
- **Ctrl + Alt + V** alterna a visão e inicia a voz se necessário. A visão começa desligada. O anel âmbar tracejado indica espera e o contínuo indica envio. O Gemini recebe imagens JPEG do monitor principal inteiro, no máximo uma por segundo. Antes de ativar, feche qualquer conteúdo sensível. O Jarvis não grava essas imagens em disco. Imagens já enviadas podem continuar no contexto da sessão. Desligar a visão mantém a voz.
- Abra um texto de teste no monitor principal, selecione uma frase, ligue a visão e pergunte “O que está selecionado?”. Repita depois de três minutos. Desligue a visão e verifique que o indicador sumiu.
- **Ctrl + Alt + P** encerra a sessão. **Ctrl + Alt + H** oculta ou mostra a esfera. Ocultar, bloquear a sessão do Windows ou suspender o computador encerra o compartilhamento e o microfone.
- Diga “Jarvis, lembra que eu prefiro respostas curtas”. Espere o aviso de memória salva. Encerre a conversa e inicie outra. Pergunte “Como eu prefiro as respostas?”. O app reconhece pedidos diretos na transcrição, sem extrair lembranças do conteúdo da tela.
- Pergunte “Pesquise a previsão do tempo de hoje em Joinville e diga de qual fonte você tirou”. A pesquisa é uma ferramenta do Gemini. Os links enviados pelo Google aparecem na aba **Fontes** depois da resposta. Nem toda resposta inclui links.
- Peça “Explique com um desenho como funciona uma compra pela internet”. Um cartão com diagrama em SVG pode ser exibido junto da esfera por até 30 segundos. Clique nele para fechar.
- Abra **Painel** na esfera ou **Abrir painel** no menu do botão direito. Pesquise as transcrições, remova uma lembrança ou limpe todo o histórico. Apagar uma memória afeta as próximas sessões. Se também quiser remover a transcrição local, limpe o histórico. O contexto já enviado ao Gemini não é apagado por esses controles.

## Dados e limites

O arquivo local `conversas-v1.bin` na pasta do aplicativo usa a proteção do Windows via Electron safeStorage. Contém até 60 memórias e as últimas 150 interações transcritas, com fontes quando disponíveis. Apenas as memórias são incluídas como contexto pessoal em novas conversas. O microfone, os quadros de tela autorizados e as perguntas de pesquisa usam serviços do Google. Evite falar senhas ou mostrar dados privados. Consulte os termos e as tarifas do projeto no AI Studio.

A sessão usa compressão de contexto e até três tentativas de reconexão após falhas transitórias. O áudio e a visão pausam durante a reconexão. Sem um identificador de retomada válido, o Jarvis informa quando entra em uma nova conversa. Parte da última fala pode se perder. Esta versão ainda não opera os aplicativos do PC.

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
