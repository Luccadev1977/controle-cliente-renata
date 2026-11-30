import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { featureDatabase, asRole } from './database-fixture.mjs';

test('revisão de telefone preserva estado anterior preenchido e comportamento das funções', async t=>{
  const db=await featureDatabase();t.after(()=>db.close());
  for(const file of ['20261107135415_clientes_documentos_fotos_arquivo.sql','20261108183508_andamento_foto_cadastro.sql'])
    await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
  const user=randomUUID(),session=randomUUID(),lawyer=randomUUID();
  await db.query('insert into auth.users(id,email) values($1,$2)',[user,'gestao@example.test']);
  await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,user]);
  await db.query("insert into adv_advogados(id,auth_user_id,nome,email_login,oab_numero,oab_uf,ativo,permissao) values($1,$2,'Gestão Sintética','gestao@example.test','123','SP',true,'gestao')",[lawyer,user]);
  const manager=fn=>asRole(db,'authenticated',user,session,fn);
  const system=fn=>asRole(db,'service_role',undefined,undefined,fn);
  const input={nome:'Pessoa Sintética',nome_social:'Nome social sintético',endereco:'Endereço sintético',rg:'RG-TESTE',cpf:'52998224725',filiacao:'Filiação sintética',nacionalidade:'Brasileira',cidade_nascimento:'São Paulo',tipo_caso:'judicial',caso_juridico:'Relato sintético.\n\nOutro parágrafo.',andamento_caso:'Andamento anterior.\n\nPreservar integralmente.'};
  const photoSubmission=randomUUID(),plainSubmission=randomUUID(),hash='a'.repeat(64);
  const op=(await system(()=>db.query('select adv_cadastro_foto_preparar($1,$2) as op',[photoSubmission,hash]))).rows[0].op;
  await system(async()=>{
    await db.query("insert into storage.objects(bucket_id,name) values('fotos-clientes',$1)",[op.path]);
    await db.query('select adv_registrar_cliente_com_foto($1,$2,$3)',[input,photoSubmission,hash]);
    await db.query('select adv_registrar_cliente($1,$2,$3)',[{...input,nome:'Outra Pessoa Sintética'},plainSubmission,hash]);
  });
  const second=(await db.query('select id from adv_clientes where envio_id=$1',[plainSubmission])).rows[0].id;
  await manager(async()=>{
    await db.query('insert into adv_observacoes(id,cliente_id,advogado_id,texto) values($1,$2,$3,$4)',[randomUUID(),op.path.split('/')[0],lawyer,'Observação sintética anterior.']);
    await db.query('select adv_cliente_arquivar($1,0,true)',[second]);
  });
  // Upload interrompido já existente, ainda sujeito à recuperação posterior.
  const pending=(await system(()=>db.query('select adv_cadastro_foto_preparar($1,$2) as op',[randomUUID(),'b'.repeat(64)]))).rows[0].op;
  await system(()=>db.query("insert into storage.objects(bucket_id,name) values('fotos-clientes',$1)",[pending.path]));
  await db.query("insert into renata_privado.retencao_clientes(cliente_id,versao,liberada_em,valida_ate,aprovado_por,referencia) values($1,0,now(),now()+interval '1 hour',$2,'Revisão sintética anterior')",[op.path.split('/')[0],lawyer]);

  const tables=['public.adv_clientes','public.adv_advogados','public.adv_observacoes','public.adv_auditoria','renata_privado.cadastro_fotos','renata_privado.storage_limpezas','renata_privado.foto_operacoes','renata_privado.exclusoes','renata_privado.retencao_clientes','storage.buckets','storage.objects','auth.users','auth.sessions'];
  async function snapshot(){
    const state={};
    for(const table of tables){
      const expression=table==='public.adv_clientes'?"to_jsonb(t)-'telefone'":'to_jsonb(t)';
      state[table]=(await db.query(`select coalesce(jsonb_agg(${expression} order by (${expression})::text),'[]'::jsonb) as rows from ${table} t`)).rows[0].rows;
    }
    state.policies=(await db.query('select jsonb_agg(to_jsonb(p) order by oid) as rows from pg_policy p')).rows[0].rows;
    state.triggers=(await db.query("select jsonb_agg(to_jsonb(t) order by oid) as rows from pg_trigger t where tgname<>'renata_validar_telefone'")).rows[0].rows;
    state.otherFunctions=(await db.query(`select jsonb_agg(to_jsonb(p) order by oid) as rows from pg_proc p
      where pronamespace in ('public'::regnamespace,'renata_privado'::regnamespace)
      and oid not in ('adv_registrar_cliente(jsonb,uuid,text)'::regprocedure,'adv_registrar_cliente_com_foto(jsonb,uuid,text)'::regprocedure,'renata_privado.auditar()'::regprocedure)
      and proname<>'telefone_validar'`)).rows[0].rows;
    return state;
  }
  const signatures=['adv_registrar_cliente(jsonb,uuid,text)','adv_registrar_cliente_com_foto(jsonb,uuid,text)','renata_privado.auditar()'];
  const bodies=async()=>{
    const result=[];
    for(const signature of signatures)result.push((await db.query('select prosrc from pg_proc where oid=$1::regprocedure',[signature])).rows[0].prosrc.replace(/\r/g,''));
    return result;
  };
  const before=await snapshot(),oldBodies=await bodies();
  assert.equal(before['storage.objects'].length,2);
  assert.equal(before['public.adv_observacoes'].length,1);
  assert(before['public.adv_auditoria'].length>=4);
  await db.exec(await readFile(new URL('../supabase/migrations/20261130151841_clientes_telefone_whatsapp.sql',import.meta.url),'utf8'));

  await t.test('execução mantém clientes, fotos, filas, vínculos, histórico, contas, políticas e funções não alteradas',async()=>{
    assert.deepEqual(await snapshot(),before);
    assert((await db.query('select telefone from adv_clientes')).rows.every(r=>r.telefone===null));
  });
  await t.test('os três corpos mudam exclusivamente para inserir ou auditar o campo telefone',async()=>{
    const newBodies=await bodies();
    const reverted=[
      newBodies[0].replace('cpf,telefone,filiacao','cpf,filiacao').replace("nullif(p_dados ->> 'cpf',''), nullif(p_dados ->> 'telefone',''),","nullif(p_dados ->> 'cpf',''),"),
      newBodies[1].replace('cpf,telefone,filiacao','cpf,filiacao').replace("nullif(p_dados->>'cpf',''),nullif(p_dados->>'telefone',''),","nullif(p_dados->>'cpf',''),"),
      newBodies[2].replace("'cpf','telefone','filiacao'","'cpf','filiacao'"),
    ];
    assert.deepEqual(reverted,oldBodies);
  });
  await t.test('após migração preserva idempotência anterior, edição, auditoria, arquivamento e restauração',async()=>{
    await system(async()=>{
      assert.equal((await db.query('select adv_registrar_cliente_com_foto($1,$2,$3) as ok',[input,photoSubmission,hash])).rows[0].ok,true);
      assert.equal((await db.query('select adv_registrar_cliente($1,$2,$3) as ok',[input,plainSubmission,hash])).rows[0].ok,true);
    });
    await manager(async()=>{
      await db.query("update adv_clientes set telefone='11999990000',tipo_caso='administrativo',rg=null,cpf=null,status='em_andamento' where id=$1",[op.path.split('/')[0]]);
      const row=(await db.query('select id,versao,telefone,foto_path,andamento_caso from adv_clientes where id=$1',[op.path.split('/')[0]])).rows[0];
      assert.equal(row.telefone,'11999990000');assert.equal(row.foto_path,op.path);assert.equal(row.andamento_caso,input.andamento_caso);
      await db.query('select adv_cliente_arquivar($1,$2,true)',[row.id,row.versao]);
      await db.query('select adv_cliente_arquivar($1,$2,false)',[row.id,row.versao+1]);
      await db.query('select adv_cliente_arquivar($1,1,false)',[second]);
      const events=(await db.query('select acao,detalhes from adv_auditoria where cliente_id=$1',[row.id])).rows;
      assert(events.some(r=>r.acao==='arquivamento'));assert(events.some(r=>r.acao==='restauracao'));
      assert(events.some(r=>r.detalhes.campos?.includes('telefone')));
      assert(!JSON.stringify(events).includes('11999990000'));
    });
    assert.equal((await db.query('select count(*)::int as n from adv_clientes')).rows[0].n,2);
    assert.deepEqual((await snapshot())['storage.objects'],before['storage.objects']);
  });
});
