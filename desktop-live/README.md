# Jarvis Live 0.16.0 para Windows x64

Terceira etapa do [roteiro de Matheus Battisti](https://gist.github.com/matheusbattisti/e33b36bebbf11750c8ec53f0d8f1b912). O aplicativo usa Electron, React, Tailwind, TypeScript e o SDK JS do Gemini Live. A versão 0.16.0 atualiza o Jarvis Live 0.15. O Jarvis Desktop com motor Python permanece em outra pasta do repositório.

## Instalação

Extraia o ZIP do fluxo **Jarvis Live Electron - Etapa 3**. Abra `Jarvis-Live-Setup-0.16.0-x64.exe` e inicie Jarvis Live. O instalador não tem assinatura digital. O diretório de configurações permanece o mesmo da 0.15.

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

## Controle do computador

1. Em **Painel → Ações**, clique em **Abrir o Chrome do Jarvis**. O Google Chrome instalado no Windows usa um perfil persistente separado em `chrome-perfil`. Faça login pessoalmente, com a voz e a visão desligadas. Feche páginas privadas e desative o controle antes de acessar senhas. O Jarvis fecha o Chrome desse perfil ao sair.
2. Inicie a voz com **Ctrl + Alt + J** e use **Permitir controle** na aba Ações. A autorização vale para a sessão atual. Com ela ativa, o Jarvis pode abrir aplicativos e pastas e enviar textos e elementos visíveis de páginas do seu perfil dedicado ao Gemini mesmo com a visão desligada.
3. Experimente “Abra a pasta Downloads”, “Crie um arquivo chamado Compras na Área de Trabalho com o texto café e pão” ou “Abra no seu Chrome o site https://example.org e leia o primeiro link”. O Chrome do Jarvis usa a aba mantida pelo aplicativo. Uma aba que você abriu à parte não vira automaticamente a aba controlada.
4. O Jarvis pede confirmação antes de abrir um endereço, clicar, preencher, pressionar teclas, voltar, salvar textos ou realizar ações do operador. Verifique o destino e o conteúdo na tela. Responda “sim, confirmo” após a pergunta ou use o botão na esfera. Uma negativa ou resposta incerta cancela. A confirmação vence após 60 segundos. Se o operador estiver usando um programa, prefira a voz para manter o foco na janela. Uma transcrição incorreta pode alterar a decisão. Supervisione as tarefas.
5. Para operar um programa, habilite a visão com **Ctrl + Alt + V**. O operador usa o modelo adicional Gemini Hydrogen, sujeito a disponibilidade e cobrança. Ele recebe capturas do monitor principal. Peça “Abra a Calculadora e faça 23 vezes 4”. Bloco de Notas, Calculadora e Paint têm abertura direta. Para outro aplicativo compatível, abra-o e use **Listar janelas** para escolher a janela antes do pedido. O programa deve permanecer em primeiro plano. Feche documentos particulares antes do teste.
6. **Ctrl + Alt + P** cancela a tarefa, desativa o controle e encerra a sessão. **Desativar** no painel revoga o controle mantendo a voz. Ações já enviadas a outro aplicativo podem terminar. O histórico das últimas 200 ações fica em memória durante a execução.

O navegador só aceita endereços iniciais HTTPS. Numeração de elementos vale para a última leitura. Campos detectados como senhas não são alvos. Formulários dinâmicos, abas novas, controles dentro de frames e mudanças de página podem exigir intervenção. O operador aceita um conjunto limitado de teclas e gestos completos e interrompe após 15 rodadas. Algumas janelas do sistema e navegadores não podem ser selecionados como operador. Não há execução de comandos livres nem recebimento remoto de mensagens pelo WhatsApp.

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
