// Explicit, narrowly scoped reversible app commands only. No shell or model tool output.
export function localAppIntent(text: string): string | undefined {
 const clean=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?,;:]/g,' ').replace(/\s+/g,' ').trim()
 const match=clean.match(/^(?:jarvis )?(?:por favor )?(?:abra|abre|abrir) (?:o |a )?(calculadora|bloco de notas|notepad|paint)(?: por favor)?$/)
 if(!match) return undefined
 return ({calculadora:'Calculadora','bloco de notas':'Bloco de Notas',notepad:'Bloco de Notas',paint:'Paint'} as Record<string,string>)[match[1]]
}
