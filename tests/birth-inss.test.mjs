import test from 'node:test';
import assert from 'node:assert/strict';
import { displayBirthDate, maskBirthDate, normalizeBirthDate, todayInBrazil } from '../src/lib/birth-date.ts';
import { fields, emptyClient, validateClient, validateAdminClient } from '../src/lib/clientes.ts';

test('data civil brasileira válida, opcional e sem conversão de fuso',()=>{
  for(const [input,iso] of [['',''],['29/02/2000','2000-02-29'],['2000-02-29','2000-02-29'],['01/01/0001','0001-01-01']]){
    assert.equal(normalizeBirthDate(input),iso);
    const result=validateClient({data_nascimento:input},true);assert.equal(result.valid,true);assert.equal(result.data.data_nascimento,iso);
  }
  assert.equal(validateClient({data_nascimento:null},true).valid,true);
  assert.equal(maskBirthDate('29022000'),'29/02/2000');
  const previous=process.env.TZ;
  try{for(const zone of ['UTC','America/Sao_Paulo','Pacific/Honolulu','Pacific/Kiritimati']){process.env.TZ=zone;assert.equal(displayBirthDate('2000-02-29'),'29/02/2000');}}finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
  assert.equal(displayBirthDate(null),'');
});

test('rejeita datas inexistentes e futuras usando o dia de São Paulo',()=>{
  for(const input of ['29/02/1900','31/04/2000','31/02/2000','00/01/2000','01/00/2000','01/13/2000','01/01/0000','2/3/2000','texto','9999-01-01']){
    assert.equal(normalizeBirthDate(input),null);assert.ok(validateClient({data_nascimento:input},true).errors.data_nascimento);
  }
  const instant=new Date('2026-11-30T01:00:00Z');
  assert.equal(todayInBrazil(instant),'2026-11-29');
  assert.equal(normalizeBirthDate('30/11/2026',instant),null);
  assert.equal(normalizeBirthDate('29/11/2026',instant),'2026-11-29');
});

test('status INSS é privado, opcional e aceita somente as três opções',()=>{
  assert(!fields.some(f=>f.key==='acesso_meu_inss'));assert(!Object.hasOwn(emptyClient(),'acesso_meu_inss'));
  for(const value of [undefined,null,'','pendente','disponibilizado']){
    const result=validateAdminClient({acesso_meu_inss:value});assert.equal(result.valid,true);assert.equal(result.data.acesso_meu_inss,value||'');
  }
  for(const value of ['outro','conteudo_nao_permitido',{},123])assert.ok(validateAdminClient({acesso_meu_inss:value}).errors.acesso_meu_inss);
  assert(!Object.hasOwn(validateClient({acesso_meu_inss:'disponibilizado'},true).data,'acesso_meu_inss'));
});
