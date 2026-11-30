import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { featureDatabase, asRole } from './database-fixture.mjs';

const sql=await readFile(new URL('../supabase/migrations/20261130164926_clientes_nascimento_acesso_inss.sql',import.meta.url),'utf8');
const inspection=await readFile(new URL('../supabase/conferir-nascimento-inss-pendencias.sql',import.meta.url),'utf8');
async function database(){
  const db=await featureDatabase();
  for(const name of ['20261107135415_clientes_documentos_fotos_arquivo.sql','20261108183508_andamento_foto_cadastro.sql','20261130151841_clientes_telefone_whatsapp.sql']) await db.exec(await readFile(new URL('../supabase/migrations/'+name,import.meta.url),'utf8'));
  return db;
}
const input={nome:'Pessoa Sintética',endereco:'Endereço sintético',filiacao:'Filiação sintética',nacionalidade:'Brasileira',cidade_nascimento:'São Paulo',tipo_caso:'administrativo',caso_juridico:'Relato jurídico sintético.',telefone:'11999990000',andamento_caso:'Andamento anterior.\n\nOutro parágrafo.'};

test('nascimento e INSS: preservação, cadastro, RLS e auditoria em PostgreSQL descartável',async t=>{
  const db=await database();t.after(()=>db.close());
  const user=randomUUID(),viewer=randomUUID(),unknown=randomUUID(),session=randomUUID(),viewSession=randomUUID(),unknownSession=randomUUID(),lawyer=randomUUID();
  await db.query('insert into auth.users(id) values($1),($2),($3)',[user,viewer,unknown]);
  await db.query('insert into auth.sessions(id,user_id) values($1,$2),($3,$4),($5,$6)',[session,user,viewSession,viewer,unknownSession,unknown]);
  await db.query("insert into adv_advogados(id,auth_user_id,nome,email_login,oab_numero,oab_uf,ativo,permissao) values($1,$2,'Gestão Sintética','gestao@example.test','123','SP',true,'gestao'),(gen_random_uuid(),$3,'Consulta Sintética','consulta@example.test','124','SP',true,'consulta')",[lawyer,user,viewer]);
  const system=fn=>asRole(db,'service_role',undefined,undefined,fn),manager=fn=>asRole(db,'authenticated',user,session,fn);
  const submit=async(data=input,photo=false)=>{
    const envio=randomUUID(),hash='a'.repeat(64);
    await system(async()=>{
      if(photo){const op=(await db.query('select adv_cadastro_foto_preparar($1,$2) as op',[envio,hash])).rows[0].op;await db.query("insert into storage.objects(bucket_id,name) values('fotos-clientes',$1)",[op.path]);}
      const fn=photo?'adv_registrar_cliente_com_foto':'adv_registrar_cliente';await db.query(`select ${fn}($1,$2,$3)`,[data,envio,hash]);
    });
    return (await db.query('select id from adv_clientes where envio_id=$1',[envio])).rows[0].id;
  };
  const legacy=await submit(input,true);const archived=await submit();
  await manager(()=>db.query('select adv_cliente_arquivar($1,0,true)',[archived]));
  const snapshot=async()=>{
    const state={};
    for(const table of ['public.adv_clientes','public.adv_advogados','public.adv_auditoria','renata_privado.cadastro_fotos','renata_privado.storage_limpezas','storage.objects','auth.users','auth.sessions']){
      const expr=table==='public.adv_clientes'?"to_jsonb(t)-'data_nascimento'-'acesso_meu_inss'":'to_jsonb(t)';
      state[table]=(await db.query(`select jsonb_agg(${expr} order by (${expr})::text) as rows from ${table} t`)).rows[0].rows;
    }
    state.policies=(await db.query('select jsonb_agg(to_jsonb(p) order by oid) as rows from pg_policy p')).rows[0].rows;
    state.acl=(await db.query("select jsonb_agg(jsonb_build_array(attname,attacl) order by attnum) as rows from pg_attribute where attrelid='adv_clientes'::regclass and attnum>0 and attname not in ('data_nascimento','acesso_meu_inss')")).rows[0].rows;
    state.finalizer=(await db.query("select to_jsonb(p) as f from pg_proc p where oid='adv_storage_finalizar_exclusoes(uuid)'::regprocedure")).rows[0].f;
    return state;
  };
  const before=await snapshot();
  await db.exec('begin read only');assert((await db.query(inspection)).rows.length>0);await db.exec('commit');
  await db.exec(sql);assert.deepEqual(await snapshot(),before);
  await db.exec('begin read only');assert.deepEqual((await db.query(inspection)).rows,[]);await db.exec('commit');
  assert((await db.query('select data_nascimento,acesso_meu_inss from adv_clientes')).rows.every(r=>r.data_nascimento===null&&r.acesso_meu_inss===null));
  assert.equal((await db.query("select format_type(atttypid,atttypmod) as tipo from pg_attribute where attrelid='adv_clientes'::regclass and attname='data_nascimento'")).rows[0].tipo,'date');

  await t.test('cadastros com/sem foto aceitam data vazia, ausente e ano bissexto',async()=>{
    for(const photo of [false,true]) for(const date of [undefined,null,'','2000-02-29']){
      const id=await submit({...input,data_nascimento:date},photo);
      const row=(await db.query('select data_nascimento::text as nascimento,acesso_meu_inss,foto_path from adv_clientes where id=$1',[id])).rows[0];
      assert.equal(row.nascimento,date||null);assert.equal(row.acesso_meu_inss,null);assert.equal(Boolean(row.foto_path),photo);
    }
  });
  await t.test('recusa data impossível/futura e campo administrativo em RPC de cadastro',async()=>{
    for(const date of ['2000-02-30','1900-02-29','9999-01-01','29/02/2000','0000-01-01']) await assert.rejects(submit({...input,data_nascimento:date}),/Data de nascimento/);
    for(const photo of [false,true]) await assert.rejects(submit({...input,acesso_meu_inss:'disponibilizado'},photo),/Campo administrativo não permitido/);
    await system(()=>assert.rejects(db.query("insert into adv_clientes(nome,endereco,filiacao,nacionalidade,cidade_nascimento,tipo_caso,caso_juridico,acesso_meu_inss) values('Sintética','Rua sintética','Filiação sintética','Brasileira','São Paulo','judicial','Relato sintético','pendente')"),/administrativa não autorizada/));
  });
  await t.test('Gestão edita/limpa, Consulta lê sem editar; sem perfil, inativo, sessão inválida e anon são bloqueados',async()=>{
    for(const [date,status] of [['2000-02-29','pendente'],['1990-03-10','disponibilizado'],[null,null]]){
      await manager(()=>db.query('update adv_clientes set data_nascimento=$1,acesso_meu_inss=$2 where id=$3',[date,status,legacy]));
      const row=(await manager(()=>db.query('select data_nascimento::text as nascimento,acesso_meu_inss,andamento_caso,telefone,foto_path from adv_clientes where id=$1',[legacy]))).rows[0];
      assert.equal(row.nascimento,date);assert.equal(row.acesso_meu_inss,status);assert.equal(row.andamento_caso,input.andamento_caso);assert.equal(row.telefone,input.telefone);assert(row.foto_path);
    }
    await manager(()=>assert.rejects(db.query("update adv_clientes set data_nascimento='9999-01-01' where id=$1",[legacy]),/não pode ser futura/));
    await manager(()=>assert.rejects(db.query("update adv_clientes set acesso_meu_inss='outro' where id=$1",[legacy]),/opção válida/));
    await asRole(db,'authenticated',viewer,viewSession,async()=>{
      assert.equal((await db.query('select data_nascimento,acesso_meu_inss from adv_clientes where id=$1',[legacy])).rows.length,1);
      assert.equal((await db.query("update adv_clientes set acesso_meu_inss='pendente',data_nascimento='2000-01-01' where id=$1 returning id",[legacy])).rows.length,0);
    });
    async function denied(sub,sid){await asRole(db,'authenticated',sub,sid,async()=>{
      assert.equal((await db.query('select data_nascimento,acesso_meu_inss from adv_clientes')).rows.length,0);
      assert.equal((await db.query("update adv_clientes set acesso_meu_inss='pendente' returning id")).rows.length,0);
    });}
    await denied(unknown,unknownSession);await denied(user,randomUUID());
    await db.query('update adv_advogados set ativo=false where id=$1',[lawyer]);await denied(user,session);await db.query('update adv_advogados set ativo=true where id=$1',[lawyer]);
    await asRole(db,'anon',undefined,undefined,()=>assert.rejects(db.query('select data_nascimento,acesso_meu_inss from adv_clientes'),/permission denied/));
    const audit=(await db.query('select detalhes from adv_auditoria where cliente_id=$1',[legacy])).rows;
    assert(audit.some(r=>r.detalhes.campos?.includes('data_nascimento')));assert(audit.some(r=>r.detalhes.campos?.includes('acesso_meu_inss')));
    assert(!/2000-02-29|1990-03-10|disponibilizado|pendente/.test(JSON.stringify(audit)));
  });
  await t.test('outras edições e arquivamento/restauração mantêm os campos; reaplicação é interrompida',async()=>{
    await manager(async()=>{
      await db.query("update adv_clientes set data_nascimento='2000-02-29',acesso_meu_inss='pendente' where id=$1",[legacy]);
      await db.query("update adv_clientes set nome='Pessoa Sintética Editada',rg=null,cpf=null where id=$1",[legacy]);
      const version=(await db.query('select versao from adv_clientes where id=$1',[legacy])).rows[0].versao;
      await db.query('select adv_cliente_arquivar($1,$2,true)',[legacy,version]);await db.query('select adv_cliente_arquivar($1,$2,false)',[legacy,version+1]);
      const row=(await db.query('select data_nascimento::text as nascimento,acesso_meu_inss from adv_clientes where id=$1',[legacy])).rows[0];assert.equal(row.nascimento,'2000-02-29');assert.equal(row.acesso_meu_inss,'pendente');
    });
    const state=await snapshot();await assert.rejects(db.exec(sql),/já presente/);await db.exec('rollback');assert.deepEqual(await snapshot(),state);
  });
});

test('migração reutiliza colunas compatíveis e interrompe diante de coluna equivalente ou tipo incompatível',async t=>{
  for(const definition of ['data_nascimento date, add column acesso_meu_inss text','data_nascimento text','dt_nascimento date']){
    const db=await database();t.after(()=>db.close());await db.exec('alter table adv_clientes add column '+definition);
    if(definition.includes('acesso_meu_inss')){
      const id=randomUUID();
      await db.query("insert into adv_clientes(id,nome,endereco,filiacao,nacionalidade,cidade_nascimento,tipo_caso,caso_juridico,data_nascimento,acesso_meu_inss) values($1,'Legado Sintético','Rua sintética','Filiação sintética','Brasileira','São Paulo','judicial','Relato sintético','2000-02-29','pendente')",[id]);
      await db.exec(sql);
      const row=(await db.query('select data_nascimento::text as nascimento,acesso_meu_inss from adv_clientes where id=$1',[id])).rows[0];assert.deepEqual(row,{nascimento:'2000-02-29',acesso_meu_inss:'pendente'});
    }
    else {await assert.rejects(db.exec(sql),/incompatível|equivalente/);await db.exec('rollback');}
  }
});

test('pré-verificação bloqueia RLS desativado sem adicionar colunas ou modificar registros',async t=>{
  const db=await database();t.after(()=>db.close());await db.exec('alter table adv_clientes disable row level security');
  await assert.rejects(db.exec(sql),/RLS ausente/);await db.exec('rollback');
  assert.equal((await db.query("select count(*)::int as n from pg_attribute where attrelid='adv_clientes'::regclass and attname in ('data_nascimento','acesso_meu_inss')")).rows[0].n,0);
});
