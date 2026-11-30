import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { featureDatabase, asRole } from './database-fixture.mjs';

const migration = await readFile(new URL('../supabase/migrations/20261130151841_clientes_telefone_whatsapp.sql', import.meta.url), 'utf8');
const inspection = await readFile(new URL('../supabase/conferir-telefone-pendencias.sql', import.meta.url), 'utf8');
const data = {nome:'Pessoa Sintética',endereco:'Endereço sintético',filiacao:'Filiação sintética',nacionalidade:'Brasileira',cidade_nascimento:'São Paulo',tipo_caso:'judicial',caso_juridico:'Relato inteiramente sintético.'};
async function prepare() {
  const db=await featureDatabase();
  for(const name of ['20261107135415_clientes_documentos_fotos_arquivo.sql','20261108183508_andamento_foto_cadastro.sql']) await db.exec(await readFile(new URL('../supabase/migrations/'+name, import.meta.url),'utf8'));
  return db;
}

test('telefone: migração, persistência, RPCs e RLS em PostgreSQL isolado', async t=>{
  const db=await prepare();t.after(()=>db.close());
  const system=fn=>asRole(db,'service_role',undefined,undefined,fn);
  const insert=async phone=>{
    const envio=randomUUID();
    await system(()=>db.query('select adv_registrar_cliente($1,$2,$3)',[{...data,telefone:phone},envio,'a'.repeat(64)]));
    return (await db.query('select * from adv_clientes where envio_id=$1',[envio])).rows[0];
  };
  const old=await insert(undefined);
  const safety=()=>db.query(`select jsonb_build_object(
    'finalizador',(select row_to_json(p) from pg_proc p where oid='adv_storage_finalizar_exclusoes(uuid)'::regprocedure),
    'policies',(select jsonb_agg(row_to_json(p) order by oid) from pg_policy p),
    'acl',(select relacl from pg_class where oid='adv_clientes'::regclass),
    'colunas',(select jsonb_agg(jsonb_build_array(attname,attacl) order by attnum) from pg_attribute where attrelid='adv_clientes'::regclass and attnum>0 and attname<>'telefone'),
    'objetos',(select jsonb_agg(to_jsonb(o)) from storage.objects o),
    'advogados',(select jsonb_agg(to_jsonb(a)) from adv_advogados a)) as estado`).then(r=>r.rows[0].estado);
  const before=await safety();
  await db.exec('begin read only');
  assert((await db.query(inspection)).rows.some(r=>r.item==='coluna:telefone'));
  await db.exec('commit');
  await db.exec(migration);
  await db.exec('begin read only');
  assert.deepEqual((await db.query(inspection)).rows,[]);
  await db.exec('commit');
  assert.deepEqual(await safety(),before);
  const {telefone: absent, ...preserved}=(await db.query('select * from adv_clientes where id=$1',[old.id])).rows[0];
  assert.equal(absent,null);assert.deepEqual(preserved,old);
  assert.equal((await db.query('select telefone from adv_clientes where id=$1',[old.id])).rows[0].telefone,null);

  await t.test('cadastro sem foto: ausente, vazio, fixo e celular; resposta idempotente',async()=>{
    for(const phone of [undefined,null,'','1123456789','11999990000']){
      const row=await insert(phone);assert.equal(row.telefone,phone||null);
      assert.equal((await system(()=>db.query('select adv_registrar_cliente($1,$2,$3) as ok',[{...data,telefone:phone},row.envio_id,'a'.repeat(64)]))).rows[0].ok,true);
    }
    await assert.rejects(insert('00123'),/Telefone brasileiro inválido/);
  });
  await t.test('cadastro com foto conserva associação e compensação',async()=>{
    for(const phone of [null,'1123456789','11999990000']) await system(async()=>{
      const envio=randomUUID(),hash='b'.repeat(64);
      const op=(await db.query('select adv_cadastro_foto_preparar($1,$2) as op',[envio,hash])).rows[0].op;
      await db.query("insert into storage.objects(bucket_id,name) values('fotos-clientes',$1)",[op.path]);
      await db.query('select adv_registrar_cliente_com_foto($1,$2,$3)',[{...data,telefone:phone},envio,hash]);
      const row=(await db.query('select telefone,foto_path from adv_clientes where envio_id=$1',[envio])).rows[0];
      assert.equal(row.telefone,phone);assert.equal(row.foto_path,op.path);
      assert.equal((await db.query('select count(*)::int as n from renata_privado.storage_limpezas where foto_path=$1',[op.path])).rows[0].n,0);
    });
  });
  await t.test('gestão edita, consulta lê, desconhecido/inativo/anon não acessa; auditoria só nome do campo',async()=>{
    const user=randomUUID(),viewer=randomUUID(),unknown=randomUUID(),session=randomUUID(),viewSession=randomUUID(),unknownSession=randomUUID();
    await db.query('insert into auth.users(id) values($1),($2),($3)',[user,viewer,unknown]);
    await db.query('insert into auth.sessions(id,user_id) values($1,$2),($3,$4),($5,$6)',[session,user,viewSession,viewer,unknownSession,unknown]);
    await db.query("insert into adv_advogados(id,auth_user_id,nome,email_login,oab_numero,oab_uf,ativo,permissao) values(gen_random_uuid(),$1,'Gestão Sintética','gestao@example.test','123','SP',true,'gestao'),(gen_random_uuid(),$2,'Consulta Sintética','consulta@example.test','124','SP',true,'consulta')",[user,viewer]);
    for(const phone of ['11999990000','1123456789',null]){
      await asRole(db,'authenticated',user,session,()=>db.query('update adv_clientes set telefone=$1 where id=$2',[phone,old.id]));
      assert.equal((await asRole(db,'authenticated',user,session,()=>db.query('select telefone from adv_clientes where id=$1',[old.id]))).rows[0].telefone,phone);
    }
    await asRole(db,'authenticated',viewer,viewSession,async()=>{
      assert.equal((await db.query('select telefone from adv_clientes where id=$1',[old.id])).rows.length,1);
      assert.equal((await db.query("update adv_clientes set telefone='11999990000' where id=$1 returning id",[old.id])).rows.length,0);
    });
    for(const [sub,sid] of [[unknown,unknownSession],[user,randomUUID()]]) await asRole(db,'authenticated',sub,sid,async()=>{
      assert.equal((await db.query('select telefone from adv_clientes')).rows.length,0);
      assert.equal((await db.query("update adv_clientes set telefone='11999990000' returning id")).rows.length,0);
    });
    await db.query('update adv_advogados set ativo=false where auth_user_id=$1',[user]);
    await asRole(db,'authenticated',user,session,async()=>{
      assert.equal((await db.query('select telefone from adv_clientes')).rows.length,0);
      assert.equal((await db.query("update adv_clientes set telefone='11999990000' returning id")).rows.length,0);
    });
    await asRole(db,'anon',undefined,undefined,()=>assert.rejects(db.query('select telefone from adv_clientes'),/permission denied/));
    for(const role of ['anon','authenticated']) await asRole(db,role,user,session,async()=>{
      for(const fn of ['adv_registrar_cliente','adv_registrar_cliente_com_foto']) await assert.rejects(db.query(`select ${fn}($1,$2,$3)`,[data,randomUUID(),'a'.repeat(64)]),/permission denied/);
    });
    const audit=(await db.query('select detalhes from adv_auditoria where cliente_id=$1',[old.id])).rows;
    assert(audit.some(r=>r.detalhes.campos?.includes('telefone')));
    assert(!JSON.stringify(audit).includes('11999990000'));assert(!JSON.stringify(audit).includes('1123456789'));
  });
  await t.test('reaplicação interrompida sem mudanças',async()=>{
    const state=await safety();await assert.rejects(db.exec(migration),/já presente/);await db.exec('rollback');assert.deepEqual(await safety(),state);
  });
  await t.test('inspeção identifica política enfraquecida, grant público e trigger desligado',async()=>{
    for(const [change,item] of [
      ["alter policy renata_restringir_clientes_edicao on adv_clientes using(true) with check(true)",'rls:renata_restringir_clientes_edicao'],
      ['grant select(telefone) on adv_clientes to public','acl:telefone'],
      ['alter table adv_clientes disable trigger renata_validar_telefone','trigger:telefone'],
    ]) {
      await db.exec('begin');await db.exec(change);
      assert((await db.query(inspection)).rows.some(r=>r.item===item));await db.exec('rollback');
    }
    assert.deepEqual((await db.query(inspection)).rows,[]);
  });
});

test('telefone: pré-verificação recusa política enfraquecida sem alterar esquema',async t=>{
  const db=await prepare();t.after(()=>db.close());
  await db.exec('alter policy renata_restringir_clientes_edicao on adv_clientes using(true) with check(true)');
  await assert.rejects(db.exec(migration),/Expressão RLS incompatível/);await db.exec('rollback');
  assert.equal((await db.query("select count(*)::int as n from pg_attribute where attrelid='adv_clientes'::regclass and attname='telefone'")).rows[0].n,0);
});

test('telefone: reutiliza TEXT nullable sem reescrever legado e bloqueia tipo incompatível',async t=>{
  for(const type of ['text','integer']){
    const db=await prepare();t.after(()=>db.close());
    await db.exec('alter table adv_clientes add column telefone '+type);
    if(type==='integer') {await assert.rejects(db.exec(migration),/incompatível/);await db.exec('rollback');continue;}
    const id=randomUUID();await db.query("insert into adv_clientes(id,nome,endereco,filiacao,nacionalidade,cidade_nascimento,tipo_caso,caso_juridico,telefone) values($1,'Legado Sintético','Rua sintética','Filiação sintética','Brasileira','São Paulo','judicial','Relato sintético','legado preservado')",[id]);
    await db.exec(migration);
    await db.query("update adv_clientes set nome='Legado atualizado' where id=$1",[id]);
    assert.equal((await db.query('select telefone from adv_clientes where id=$1',[id])).rows[0].telefone,'legado preservado');
  }
});
