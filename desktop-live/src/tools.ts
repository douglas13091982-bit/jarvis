import { Type, type FunctionDeclaration, type Schema } from '@google/genai'
const str = (description: string): Schema => ({ type: Type.STRING, description })
const choice = (...options: string[]): Schema => ({ type: Type.STRING, enum: options })
function tool(
  name: string,
  description: string,
  properties: Record<string, Schema>,
  required: string[],
): FunctionDeclaration {
  return { name, description, parameters: { type: Type.OBJECT, properties, required } }
}
export const pcDeclarations = [
  tool(
    'chrome',
    'Use o Chrome do Jarvis, um passo por vez. Use só números da leitura mais recente. O retorno de cada ação já inclui nova leitura. Para pesquisar, prefira abrir a URL da pesquisa. Nunca digite senhas ou códigos de acesso.',
    {
      acao: choice('abrir', 'ler', 'clicar', 'escrever', 'tecla', 'rolar', 'voltar'),
      url: str('Endereço HTTPS completo para abrir'),
      numero: {
        type: Type.INTEGER,
        description: 'ID do elemento para clicar, escrever ou pressionar tecla',
      },
      texto: str('Texto de uma linha'),
      tecla: choice('Enter', 'Escape', 'Tab', 'ArrowDown', 'ArrowUp', 'Space'),
      direcao: choice('cima', 'baixo'),
    },
    ['acao'],
  ),
  tool(
    'abrir_programa',
    'Solicita a abertura de um aplicativo no Windows.',
    { programa: choice('notepad', 'calc', 'paint') },
    ['programa'],
  ),
  tool(
    'abrir_pasta',
    'Abre uma pasta conhecida do Windows.',
    { pasta: choice('desktop', 'downloads', 'documentos') },
    ['pasta'],
  ),
  tool(
    'abrir_site',
    'Abre o endereço no navegador padrão quando solicitado.',
    { url: str('Endereço HTTPS completo') },
    ['url'],
  ),
  tool(
    'salvar_texto',
    'Cria um novo arquivo .txt na Área de Trabalho. Nunca substitui arquivo existente.',
    { nome: str('Nome simples'), texto: str('Conteúdo do texto') },
    ['nome', 'texto'],
  ),
  tool(
    'operar_programa',
    'Usa o operador visual Gemini para agir no Windows. Precisa de visão ativada. Para outro aplicativo o usuário deve selecionar a janela no painel. Evite se basta abrir.',
    {
      programa: choice('notepad', 'calc', 'paint', 'janela'),
      tarefa: str('Tarefa específica pedida pelo usuário'),
    },
    ['programa', 'tarefa'],
  ),
]
