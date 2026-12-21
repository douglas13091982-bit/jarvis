import test from 'node:test'
import assert from 'node:assert/strict'
import {readEnvKey,placeWindow,explainError} from '../electron/shared.ts'
import {pcmToBase64,decodePcm,appendCaption,rms} from '../src/audio.ts'
test('ler chave de ambiente sem devolver outros valores',()=>{assert.equal(readEnvKey('A=abc\nGEMINI_API_KEY = "test_key" # comentário\nB=def'),'test_key');assert.equal(readEnvKey('OTHER=123'),'');assert.equal(readEnvKey('GEMINI_API_KEY=abc # note'),'abc')})
test('esfera não fica fora de um monitor',()=>{const area={x:0,y:0,width:1920,height:1040};assert.deepEqual(placeWindow(area,{width:340,height:320}),{x:1566,y:706});assert.deepEqual(placeWindow(area,{width:340,height:320},{x:9999,y:-100}),{x:1580,y:0})})
test('PCM little-endian base64 16 bits preservado',()=>{const bytes=new ArrayBuffer(6);const dv=new DataView(bytes);dv.setInt16(0,-32768,true);dv.setInt16(2,0,true);dv.setInt16(4,32767,true);assert.deepEqual([...decodePcm(pcmToBase64(bytes))],[-1,0,32767/32768]);assert.equal(rms(new Float32Array([0,0])),0)})
test('erros em português e sem a mensagem original',()=>{assert.match(explainError(403,'my_secret'),/chave Gemini/);assert.match(explainError(429),/Limite/);assert.match(explainError(1011,'Your prepayment credits are depleted'),/créditos/);assert.ok(!explainError(403,'secret').includes('secret'))})
test('legenda acumula e não repete o texto cumulativo',()=>{assert.equal(appendCaption('Olá',' Douglas'),'Olá Douglas');assert.equal(appendCaption('Olá','Olá Douglas'),'Olá Douglas');assert.equal(appendCaption('Olá Douglas','.'),'Olá Douglas.');assert.equal(appendCaption('Dou','glas'),'Douglas')})

import {readFileSync} from 'node:fs'
import vm from 'node:vm'
test('worklet entrega 32 ms PCM e mede energia',()=>{
  let ctor:any;let received:any
  const context={AudioWorkletProcessor:class {port={postMessage:(m:unknown)=>{received=m}}},registerProcessor:(_name:string,c:any)=>{ctor=c}}
  vm.runInNewContext(readFileSync(new URL('../src/capture.worklet.js',import.meta.url),'utf8'),context)
  const processor=new ctor()
  for(let i=0;i<4;i++)processor.process([[new Float32Array(128).fill(-0.5)]])
  assert.equal(received.pcm.byteLength,1024);assert.equal(new DataView(received.pcm).getInt16(0,true),-16384);assert.equal(received.level,1)
})
