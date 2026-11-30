-- Execução MANUAL, uma vez, após revisão. Nunca executada automaticamente pela aplicação.
-- Somente DDL e definições: não atualiza/exclui clientes, fotos, contas ou retenções.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $preflight$
declare esperado record;
begin
  if to_regprocedure('renata_privado.data_nascimento_texto(text)') is not null then
    raise exception 'Migração de nascimento/INSS já presente; não reaplique.';
  end if;
  -- Falha fechada se a versão anterior tiver sido alterada fora deste histórico.
  for esperado in select * from (values
    ('public.adv_registrar_cliente(jsonb,uuid,text)','22207dc0df53fe9f4d546f413346d425',false),
    ('public.adv_registrar_cliente_com_foto(jsonb,uuid,text)','425c37ec4726ece126a7602b3d7fb5cf',false),
    ('renata_privado.auditar()','3fcb7f13bb6b349f85e2512ce6d2592b',true),
    ('renata_privado.telefone_validar()','efce7af782632a2dc0cefb26cf233751',false),
    ('renata_privado.cliente_validar()','ee704fae6debdb408cd17ad35e83d390',true),
    ('renata_privado.permissao_atual()','5a29c8ce003ab98aca5dfafaf6963b39',true),
    ('public.adv_storage_finalizar_exclusoes(uuid)','dae7a6bb8c5d545002b7526d78bc6caf',false)
  ) as f(assinatura,hash,definer) loop
    if not exists(select 1 from pg_proc p where p.oid=to_regprocedure(esperado.assinatura)
      and md5(replace(p.prosrc,chr(13),''))=esperado.hash and p.prosecdef=esperado.definer
      and p.proowner='postgres'::regrole and 'search_path=""'=any(p.proconfig)) then
      raise exception 'Dependência incompatível: %; confira os metadados antes de continuar.',esperado.assinatura;
    end if;
  end loop;
  if not exists(select 1 from pg_class where oid='public.adv_clientes'::regclass and relrowsecurity)
    or to_regclass('renata_privado.cadastro_fotos') is null
    or to_regclass('renata_privado.storage_limpezas') is null
    or to_regclass('storage.objects') is null then
    raise exception 'Estrutura anterior ou RLS ausente.';
  end if;
  if not exists(select 1 from pg_policy where polrelid='public.adv_clientes'::regclass
      and polname='renata_restringir_clientes_leitura' and not polpermissive and polcmd='r'
      and polroles=array['authenticated'::regrole::oid])
    or not exists(select 1 from pg_policy where polrelid='public.adv_clientes'::regclass
      and polname='renata_restringir_clientes_edicao' and not polpermissive and polcmd='w'
      and polroles=array['authenticated'::regrole::oid]) then
    raise exception 'Políticas restritivas esperadas ausentes.';
  end if;
  for esperado in select * from (values
    ('renata_restringir_clientes_leitura','selectrenata_privado.permissao_atualisnotnull'),
    ('renata_restringir_clientes_edicao','selectrenata_privado.permissao_atual=''gestao''::text'),
    ('renata_sem_acesso_anonimo','false')
  ) as f(nome,expressao) loop
    if not exists(select 1 from pg_policy p where p.polrelid='public.adv_clientes'::regclass and p.polname=esperado.nome
      and not p.polpermissive
      and lower(regexp_replace(replace(pg_get_expr(p.polqual,p.polrelid),' AS permissao_atual',''),'[[:space:]()"]','','g'))=esperado.expressao
      and (esperado.nome='renata_restringir_clientes_leitura'
        or lower(regexp_replace(replace(pg_get_expr(p.polwithcheck,p.polrelid),' AS permissao_atual',''),'[[:space:]()"]','','g'))=esperado.expressao)) then
      raise exception 'Expressão RLS incompatível: %.',esperado.nome;
    end if;
  end loop;
  if exists(select 1 from pg_roles where rolname in ('anon','authenticated') and (rolsuper or rolbypassrls))
    or pg_has_role('anon','postgres','USAGE') or pg_has_role('authenticated','postgres','USAGE') then
    raise exception 'Papel do navegador com privilégios elevados.';
  end if;
  if has_function_privilege('anon','public.adv_registrar_cliente(jsonb,uuid,text)','EXECUTE')
    or has_function_privilege('authenticated','public.adv_registrar_cliente(jsonb,uuid,text)','EXECUTE')
    or has_function_privilege('anon','public.adv_registrar_cliente_com_foto(jsonb,uuid,text)','EXECUTE')
    or has_function_privilege('authenticated','public.adv_registrar_cliente_com_foto(jsonb,uuid,text)','EXECUTE') then
    raise exception 'RPCs de cadastro acessíveis ao navegador; revisão necessária.';
  end if;
  if has_table_privilege('anon','public.adv_clientes','SELECT,INSERT,UPDATE,DELETE')
    or has_any_column_privilege('anon','public.adv_clientes','SELECT,INSERT,UPDATE')
    or has_table_privilege('authenticated','public.adv_clientes','UPDATE,INSERT,DELETE')
    or pg_has_role('anon','service_role','USAGE') or pg_has_role('authenticated','service_role','USAGE') then
    raise exception 'Privilégios amplos inesperados; revisão manual necessária.';
  end if;
  for esperado in select * from (values ('data_nascimento','date'),('acesso_meu_inss','text')) as c(nome,tipo) loop
    if exists(select 1 from pg_attribute where attrelid='public.adv_clientes'::regclass and attname=esperado.nome and not attisdropped
      and (atttypid<>to_regtype(esperado.tipo) or attnotnull or atthasdef or attgenerated<>'')) then
      raise exception 'Coluna existente incompatível: %. Nenhum dado será convertido.',esperado.nome;
    end if;
    if exists(select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
      where c.conrelid='public.adv_clientes'::regclass and c.contype='c' and a.attname=esperado.nome) then
      raise exception 'Restrição existente em % exige revisão manual.',esperado.nome;
    end if;
  end loop;
  if not exists(select 1 from pg_attribute where attrelid='public.adv_clientes'::regclass and attname='data_nascimento' and not attisdropped)
    and exists(select 1 from pg_attribute where attrelid='public.adv_clientes'::regclass and not attisdropped
      and (attname in ('nascimento','data_nasc','dt_nascimento','dt_nasc','datanascimento','birth_date','date_of_birth') or attname ~* '^(data|dt).*nasc')) then
    raise exception 'Possível coluna de nascimento equivalente; revisar antes de criar outra.';
  end if;
  if not exists(select 1 from pg_attribute where attrelid='public.adv_clientes'::regclass and attname='acesso_meu_inss' and not attisdropped)
    and exists(select 1 from pg_attribute where attrelid='public.adv_clientes'::regclass and not attisdropped and attname ~* 'inss') then
    raise exception 'Possível coluna de acesso INSS equivalente; revisar antes de criar outra.';
  end if;
end $preflight$;

-- Sem DEFAULT, UPDATE, conversão ou varredura dos cadastros anteriores.
alter table public.adv_clientes add column if not exists data_nascimento date;
alter table public.adv_clientes add column if not exists acesso_meu_inss text;
revoke all (data_nascimento,acesso_meu_inss) on public.adv_clientes from public,anon,authenticated;
grant select (data_nascimento,acesso_meu_inss), update (data_nascimento,acesso_meu_inss) on public.adv_clientes to authenticated;

-- RPCs de cadastro recebem somente ISO YYYY-MM-DD; DATE não possui fuso horário.
create function renata_privado.data_nascimento_texto(p_valor text) returns date
language plpgsql security invoker set search_path = ''
as $$
declare valor text := nullif(btrim(p_valor),'');
declare nascimento date;
begin
  if valor is null then return null; end if;
  if valor !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Data de nascimento inválida.' using errcode='22023';
  end if;
  begin
    nascimento := valor::date;
  exception when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Data de nascimento inválida.' using errcode='22023';
  end;
  if nascimento > (clock_timestamp() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Data de nascimento não pode ser futura.' using errcode='22023';
  end if;
  return nascimento;
end $$;
revoke all on function renata_privado.data_nascimento_texto(text) from public,anon,authenticated,service_role;
grant execute on function renata_privado.data_nascimento_texto(text) to service_role;

create function renata_privado.nascimento_inss_validar() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare nascimento_alterado boolean := tg_op='INSERT';
declare acesso_alterado boolean;
begin
  if tg_op='UPDATE' then nascimento_alterado := new.data_nascimento is distinct from old.data_nascimento; end if;
  if nascimento_alterado and new.data_nascimento > (clock_timestamp() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Data de nascimento não pode ser futura.' using errcode='22023';
  end if;
  if tg_op='INSERT' then acesso_alterado := new.acesso_meu_inss is not null;
  else acesso_alterado := new.acesso_meu_inss is distinct from old.acesso_meu_inss; end if;
  if acesso_alterado then
    new.acesso_meu_inss := nullif(new.acesso_meu_inss,'');
    if new.acesso_meu_inss is not null and new.acesso_meu_inss not in ('pendente','disponibilizado') then
      raise exception 'Selecione uma opção válida de acesso.' using errcode='22023';
    end if;
    -- Defesa adicional à ACL/RLS: o serviço de cadastro não preenche status privado.
    if current_user='authenticated' then
      if renata_privado.permissao_atual() is distinct from 'gestao' then
        raise exception 'Alteração administrativa não autorizada.' using errcode='42501';
      end if;
    elsif current_user<>'postgres' then
      raise exception 'Alteração administrativa não autorizada.' using errcode='42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function renata_privado.nascimento_inss_validar() from public,anon,authenticated,service_role;
create trigger renata_validar_nascimento_inss before insert or update of data_nascimento,acesso_meu_inss on public.adv_clientes
for each row execute function renata_privado.nascimento_inss_validar();

-- Mantém assinaturas, idempotência e compensação de fotos das funções anteriores.
-- Não redefine nem executa qualquer função de exclusão de clientes/Storage.

create or replace function public.adv_registrar_cliente_com_foto(p_dados jsonb,p_envio uuid,p_hash text) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare operacao renata_privado.cadastro_fotos;
declare hash_atual text;
declare tarefa renata_privado.storage_limpezas;
begin
  if p_dados ? 'acesso_meu_inss' then raise exception 'Campo administrativo não permitido no cadastro.' using errcode='22023'; end if;
  select envio_hash into hash_atual from public.adv_clientes where envio_id = p_envio;
  if found then return coalesce(hash_atual = p_hash,false); end if;
  select * into operacao from renata_privado.cadastro_fotos where envio_id = p_envio for update;
  if not found or operacao.envio_hash is distinct from p_hash then raise exception 'Envio inválido' using errcode='22023'; end if;
  select envio_hash into hash_atual from public.adv_clientes where envio_id = p_envio;
  if found then return coalesce(hash_atual = p_hash,false); end if;
  select * into tarefa from renata_privado.storage_limpezas where foto_path = operacao.foto_path for update;
  if not found or tarefa.token is not null or operacao.expira_em <= clock_timestamp() then
    raise exception 'Envio expirado' using errcode='40001';
  end if;
  if not exists(select 1 from storage.objects where bucket_id='fotos-clientes' and name=operacao.foto_path) then
    raise exception 'Fotografia não recebida' using errcode='P0002';
  end if;
  insert into public.adv_clientes (
    id,nome,nome_social,endereco,rg,cpf,telefone,data_nascimento,filiacao,nacionalidade,cidade_nascimento,tipo_caso,
    caso_juridico,andamento_caso,foto_path,status,criado_em,envio_id,envio_hash
  ) values (
    operacao.cliente_id,p_dados->>'nome',nullif(p_dados->>'nome_social',''),p_dados->>'endereco',
    nullif(p_dados->>'rg',''),nullif(p_dados->>'cpf',''),nullif(p_dados->>'telefone',''),renata_privado.data_nascimento_texto(p_dados->>'data_nascimento'),p_dados->>'filiacao',p_dados->>'nacionalidade',
    p_dados->>'cidade_nascimento',p_dados->>'tipo_caso',p_dados->>'caso_juridico',nullif(p_dados->>'andamento_caso',''),
    operacao.foto_path,'novo',now(),p_envio,p_hash
  ) on conflict(envio_id) do nothing;
  select envio_hash into hash_atual from public.adv_clientes where envio_id=p_envio;
  if hash_atual is distinct from p_hash then return false; end if;
  if not exists(select 1 from public.adv_clientes where id=operacao.cliente_id and envio_id=p_envio) then
    raise exception 'Conflito no cadastro recebido' using errcode='22023';
  end if;
  update renata_privado.cadastro_fotos set cliente_vinculado=operacao.cliente_id where envio_id=p_envio;
  delete from renata_privado.storage_limpezas where foto_path=operacao.foto_path;
  return true;
end $$;

create or replace function public.adv_registrar_cliente(p_dados jsonb, p_envio uuid, p_hash text) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare hash_existente text;
begin
  if p_dados ? 'acesso_meu_inss' then raise exception 'Campo administrativo não permitido no cadastro.' using errcode='22023'; end if;
  if p_envio is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  insert into public.adv_clientes (
    id,nome,nome_social,endereco,rg,cpf,telefone,data_nascimento,filiacao,nacionalidade,cidade_nascimento,tipo_caso,caso_juridico,andamento_caso,status,criado_em,envio_id,envio_hash
  ) values (
    gen_random_uuid(), p_dados ->> 'nome', nullif(p_dados ->> 'nome_social',''), p_dados ->> 'endereco',
    nullif(p_dados ->> 'rg',''), nullif(p_dados ->> 'cpf',''), nullif(p_dados ->> 'telefone',''), renata_privado.data_nascimento_texto(p_dados->>'data_nascimento'), p_dados ->> 'filiacao', p_dados ->> 'nacionalidade',
    p_dados ->> 'cidade_nascimento', p_dados ->> 'tipo_caso', p_dados ->> 'caso_juridico', nullif(p_dados ->> 'andamento_caso',''), 'novo', now(), p_envio, p_hash
  ) on conflict (envio_id) do nothing;
  if found then return true; end if;
  select envio_hash into hash_existente from public.adv_clientes where envio_id = p_envio;
  return coalesce(hash_existente = p_hash, false);
end $$;

create or replace function renata_privado.auditar() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare autor uuid;
declare nome_autor text;
declare evento text;
declare cliente uuid;
declare metadados jsonb := '{}'::jsonb;
declare campos text[];
begin
  if tg_table_name = 'adv_observacoes' then
    evento := 'observacao';
    cliente := new.cliente_id;
    autor := new.advogado_id;
    nome_autor := new.advogado_nome;
  elsif tg_op = 'INSERT' then
    evento := 'cadastro';
    cliente := new.id;
  else
    cliente := new.id;
    select a.id, a.nome into autor, nome_autor from public.adv_advogados a where a.auth_user_id = auth.uid();
    if new.arquivado_em is distinct from old.arquivado_em then
      evento := case when new.arquivado_em is null then 'restauracao' else 'arquivamento' end;
    elsif new.foto_path is distinct from old.foto_path then
      evento := case when new.foto_path is null then 'foto_removida'
                     when old.foto_path is null then 'foto_adicionada' else 'foto_atualizada' end;
    else
      evento := 'atualizacao';
      select array_agg(k order by k) into campos
      from unnest(array['nome','nome_social','endereco','rg','cpf','telefone','data_nascimento','acesso_meu_inss','filiacao','nacionalidade','cidade_nascimento','tipo_caso','caso_juridico','andamento_caso','status']) as chave(k)
      where (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k);
      if campos is null then return new; end if;
      metadados := jsonb_build_object('campos', campos);
      if new.status is distinct from old.status then
        metadados := metadados || jsonb_build_object('status_anterior', old.status, 'status_novo', new.status);
      end if;
    end if;
  end if;
  insert into public.adv_auditoria (id,cliente_id,advogado_id,advogado_nome,acao,detalhes,criado_em)
  values (gen_random_uuid(),cliente,autor,nome_autor,evento,metadados,now());
  return new;
end $$;

revoke all on function public.adv_registrar_cliente(jsonb,uuid,text),public.adv_registrar_cliente_com_foto(jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.adv_registrar_cliente(jsonb,uuid,text),public.adv_registrar_cliente_com_foto(jsonb,uuid,text) to service_role;
revoke all on function renata_privado.auditar() from public,anon,authenticated,service_role;
notify pgrst, 'reload schema';
commit;
