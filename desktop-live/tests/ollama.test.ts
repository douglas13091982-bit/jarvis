import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Chat, Router } from '../electron/router.ts'
import { localAppIntent } from '../electron/local-intent.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const fake = async (url: string | URL | Request, init?: RequestInit) => {
  assert.match(String(url), /^http:\/\/127\.0\.0\.1:11434\/api\/(tags|chat)$/)
  assert.equal(init?.redirect, 'error')
  if (String(url).endsWith('tags')) return Response.json({models:[{name:'qwen2.5:3b',size:1900000000},{name:'qwen:cloud',size:1},{name:'remote',remote_host:'cloud',size:1}]})
  const body=JSON.parse(String(init?.body))
  assert.equal(body.model,'qwen2.5:3b');assert.equal(body.options.num_ctx,2048);assert.equal(body.stream,false)
  return Response.json({message:{content:'Tudo certo.'}})
}
test('local model discovery, activation and no cloud fallbacks',async()=>{
 const dir=mkdtempSync(path.join(os.tmpdir(),'ollama-test-'))
 try { const r=new Router(dir);const list=await r.manage('list','','',()=>true,fake as typeof fetch);assert.deepEqual(list.models,['qwen2.5:3b']);assert.equal((await r.manage('activate','qwen:cloud','',()=>true,fake as typeof fetch)).ok,false);assert.equal((await r.manage('activate','qwen2.5:3b','',()=>true,fake as typeof fetch)).ok,true);assert.equal(new Router(dir).state.model,'qwen2.5:3b') } finally {rmSync(dir,{recursive:true,force:true})}
})
test('local chat and strictly explicit app commands',async()=>{
 assert.equal(await new Chat({enabled:true,model:'qwen2.5:3b'},fake as typeof fetch).ask('Olá',new AbortController().signal),'Tudo certo.')
 assert.equal(localAppIntent('Jarvis, abra a calculadora.'),'Calculadora');assert.equal(localAppIntent('abra o Bloco de Notas, por favor'),'Bloco de Notas');assert.equal(localAppIntent('não abra o Paint'),undefined);assert.equal(localAppIntent('abre cmd'),undefined);assert.equal(localAppIntent('abra o Paint e apague tudo'),undefined)
})
