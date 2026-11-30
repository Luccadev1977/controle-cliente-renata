-- PÓS-MIGRAÇÃO TELEFONE: um único SELECT; somente catálogos e metadados do bucket.
-- Execute o arquivo inteiro. Zero linhas = nenhuma pendência detectada.
-- Não consulta clientes, contas, sessões ou objetos de fotografias; não chama RPCs.
-- Não comprova preservação retrospectiva de dados; essa propriedade é testada isoladamente.
with funcoes(assinatura,hash,definer,servico) as (values
('renata_privado.telefone_validar()','efce7af782632a2dc0cefb26cf233751',false,false),
('public.adv_registrar_cliente(jsonb,uuid,text)','22207dc0df53fe9f4d546f413346d425',false,true),
('public.adv_registrar_cliente_com_foto(jsonb,uuid,text)','425c37ec4726ece126a7602b3d7fb5cf',false,true),
('renata_privado.auditar()','3fcb7f13bb6b349f85e2512ce6d2592b',true,false),
('public.adv_storage_finalizar_exclusoes(uuid)','dae7a6bb8c5d545002b7526d78bc6caf',false,true),
('renata_privado.cliente_validar()','ee704fae6debdb408cd17ad35e83d390',true,false),
('renata_privado.permissao_atual()','5a29c8ce003ab98aca5dfafaf6963b39',true,false)
), politicas(nome,comando,papel,expressao) as (values
('renata_restringir_clientes_leitura','r','authenticated','selectrenata_privado.permissao_atualisnotnull'),
('renata_restringir_clientes_edicao','w','authenticated','selectrenata_privado.permissao_atual=''gestao''::text'),
('renata_sem_acesso_anonimo','*','anon','false')
), coluna as (
 select a.* from pg_attribute a where attrelid=to_regclass('public.adv_clientes') and attname='telefone' and not attisdropped
), verificacoes(item,ok,detalhe) as (
 select 'coluna:telefone',exists(select 1 from coluna where atttypid='text'::regtype and not attnotnull and not atthasdef and attgenerated=''),
 'Esperado TEXT, nullable, sem default/geração. Atual: '||coalesce((select jsonb_build_object('tipo',format_type(atttypid,atttypmod),'not_null',attnotnull,'default',atthasdef,'gerada',attgenerated)::text from coluna),'ausente')
 union all
 select 'acl:telefone',exists(select 1 from coluna c where
   has_column_privilege('authenticated',c.attrelid,c.attnum,'SELECT') and has_column_privilege('authenticated',c.attrelid,c.attnum,'UPDATE')
   and has_column_privilege('service_role',c.attrelid,c.attnum,'INSERT')
   and not has_column_privilege('anon',c.attrelid,c.attnum,'SELECT,INSERT,UPDATE,REFERENCES')
   and not has_column_privilege('authenticated',c.attrelid,c.attnum,'INSERT,REFERENCES')),
 'Consulta/edição authenticated sob RLS, inserção do serviço, nenhum acesso anon.'
 union all
 select 'rls:clientes',exists(select 1 from pg_class where oid=to_regclass('public.adv_clientes') and relrowsecurity), 'RLS deve permanecer ativo.'
 union all
 select 'rls:'||f.nome,exists(select 1 from pg_policy p where p.polrelid=to_regclass('public.adv_clientes') and p.polname=f.nome
   and not p.polpermissive and p.polcmd::text=f.comando and p.polroles=array[(select oid from pg_roles where rolname=f.papel)]
   and lower(regexp_replace(replace(pg_get_expr(p.polqual,p.polrelid),' AS permissao_atual',''),'[[:space:]()"]','','g'))=f.expressao
   and (f.comando='r' or lower(regexp_replace(replace(pg_get_expr(p.polwithcheck,p.polrelid),' AS permissao_atual',''),'[[:space:]()"]','','g'))=f.expressao)),
 'Política restritiva esperada; expressão atual: '||coalesce((select jsonb_build_object('using',pg_get_expr(p.polqual,p.polrelid),'check',pg_get_expr(p.polwithcheck,p.polrelid),'restritiva',not p.polpermissive)::text from pg_policy p where p.polrelid=to_regclass('public.adv_clientes') and p.polname=f.nome),'ausente') from politicas f
 union all
 select 'funcao:'||f.assinatura,exists(select 1 from pg_proc p where p.oid=to_regprocedure(f.assinatura)
   and md5(replace(p.prosrc,chr(13),''))=f.hash and p.prosecdef=f.definer
   and p.proowner='postgres'::regrole and 'search_path=""'=any(p.proconfig)),
 'Corpo/segurança/proprietário: hash esperado '||f.hash||'; atual '||coalesce((select md5(replace(p.prosrc,chr(13),'')) from pg_proc p where p.oid=to_regprocedure(f.assinatura)),'ausente') from funcoes f
 union all
 select 'acl_funcao:'||f.assinatura,exists(select 1 from pg_proc p where p.oid=to_regprocedure(f.assinatura)
   and not has_function_privilege('anon',p.oid,'EXECUTE')
   and has_function_privilege('authenticated',p.oid,'EXECUTE')=(f.assinatura='renata_privado.permissao_atual()')
   and (not f.servico or has_function_privilege('service_role',p.oid,'EXECUTE'))),
 'EXECUTE efetivo (inclui PUBLIC/herança); navegador só executa permissao_atual. ACL atual: '||coalesce((select p.proacl::text from pg_proc p where p.oid=to_regprocedure(f.assinatura)),'ausente') from funcoes f
 union all
 select 'trigger:telefone',exists(select 1 from pg_trigger t join coluna a on a.attrelid=t.tgrelid
   where t.tgname='renata_validar_telefone' and not t.tgisinternal and t.tgenabled='O'
     and t.tgfoid=to_regprocedure('renata_privado.telefone_validar()') and t.tgtype=23 and t.tgattr::text=a.attnum::text
     and t.tgqual is null), 'Gatilho BEFORE INSERT OR UPDATE OF telefone, ROW, habilitado e função correta.'
 union all
 select 'papeis:navegador',not exists(select 1 from pg_roles where rolname in ('anon','authenticated') and (rolsuper or rolbypassrls))
   and not pg_has_role('anon','service_role','USAGE') and not pg_has_role('authenticated','service_role','USAGE')
   and not pg_has_role('anon','postgres','USAGE') and not pg_has_role('authenticated','postgres','USAGE'),
 'Navegador não pode assumir service_role/proprietário nem ignorar RLS.'
 union all
 select 'acl:clientes',not has_table_privilege('anon','public.adv_clientes','SELECT,INSERT,UPDATE,DELETE')
   and not has_any_column_privilege('anon','public.adv_clientes','SELECT,INSERT,UPDATE')
   and not has_table_privilege('authenticated','public.adv_clientes','INSERT,UPDATE,DELETE'),
 'Nenhum privilégio amplo novo de escrita ou leitura anônima.'
 union all
 select 'bucket:fotos-clientes',exists(select 1 from storage.buckets where id='fotos-clientes' and not public), 'Bucket existente deve continuar privado.'
)
select item,coalesce(ok,false) as ok,detalhe from verificacoes where ok is distinct from true order by item;
