import {test} from 'node:test'
import assert from 'node:assert/strict'
import {validRequest, defaultPermissions} from '../electron/protocol.ts'
test('ações locais explicitamente permitidas',()=>{
  assert.equal(validRequest({action:'start'}),true)
  assert.equal(validRequest({action:'ask',text:'Olá'}),true)
  assert.equal(validRequest({action:'shell',command:'dir'}),false)
  assert.equal(validRequest({action:'ask',text:''}),false)
  assert.equal(validRequest({action:'settings',extra:1}),false)
})
test('configuração não aceita permissões ambíguas ou injeção no .env',()=>{
  const config={action:'configure',name:'Douglas',voice:'Charon',headphones:false,permissions:defaultPermissions}
  assert.equal(validRequest(config),true)
  assert.equal(validRequest({...config,permissions:{...defaultPermissions,apps:'sim'}}),false)
  assert.equal(validRequest({...config,key:'abc\nDANGER=yes'}),false)
  assert.equal(validRequest({...config,voice:'inventada'}),false)
})
