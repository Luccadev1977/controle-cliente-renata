# Telefone / WhatsApp

Esta atualização está na branch `codex/telefone-whatsapp`. A publicação em `main` e na Vercel deve aguardar a execução manual da migração e a confirmação do responsável.

## Conferência do banco

Em 30/11/2026, a integração autenticada consultou somente catálogos de produção: não existe coluna equivalente a telefone em `public.adv_clientes`. As funções anteriores de cadastro, auditoria, validação, autorização e finalização de exclusões têm os mesmos corpos versionados. RLS está ativo; as políticas restritivas de leitura e edição e a ausência de acesso anônimo foram conferidas. Nenhum cadastro, conta ou objeto de fotografia foi consultado.

## Execução manual no Supabase

1. No projeto existente, abra o SQL Editor e revise **somente a nova migração** `supabase/migrations/20261130151841_clientes_telefone_whatsapp.sql`.
2. Execute o arquivo inteiro uma única vez. Não reaplique as migrações anteriores. A pré-verificação interrompe se a versão anterior, as permissões ou as políticas esperadas forem incompatíveis; a transação não publica alterações parciais. Se houver erro, não remova as verificações para contorná-lo: confira o diagnóstico antes de continuar.
3. Execute o arquivo inteiro `supabase/conferir-telefone-pendencias.sql`. É um único SELECT somente leitura, com `item`, `ok` e `detalhe`, retornando apenas pendências. Não consulta clientes nem executa funções administrativas. Zero linhas indica compatibilidade nos itens verificados; não comprova retrospectivamente a preservação de todos os dados.
4. Confirme o resultado antes do merge e deploy. A Vercel está configurada para não publicar automaticamente esta branch. Não há nova variável de ambiente.

O bloqueio utiliza [`git.deploymentEnabled`](https://vercel.com/docs/project-configuration/git-configuration#git.deploymentenabled), restrito ao nome desta branch; a configuração de produção continua disponível para o merge posterior.

A migração adiciona `telefone TEXT NULL`, sem preencher ou reescrever registros antigos. Se uma coluna `telefone` compatível já existir, reutiliza-a; se encontrar outro nome possivelmente equivalente ou um tipo incompatível, interrompe. Acrescenta validação apenas para inserções e alterações do telefone. Números legados não são modificados por edições de outros campos.

As duas funções de cadastro existentes passam a inserir o telefone; permanecem acessíveis somente ao servidor (`service_role`), com as mesmas assinaturas, idempotência e compensação de fotos. A mudança de auditoria registra apenas o nome `telefone`, nunca seu conteúdo. As ACLs novas de coluna são limitadas ao telefone; as políticas RLS existentes continuam exigindo advogado autorizado para leitura e perfil `gestao` para edição. Nenhuma função de exclusão é redefinida ou executada, nenhuma política de Storage é alterada. Os comandos de atualização/limpeza presentes nos corpos das funções de cadastro mantêm o comportamento anterior e só executam quando essas funções são chamadas posteriormente.

## Comportamento

- O formulário público aceita telefone vazio, fixo de dez dígitos ou celular de onze, com DDD brasileiro válido. A interface aplica máscara; o banco recebe dígitos nacionais sem pontuação, ou `NULL`. O prefixo internacional `+55` também é aceito.
- Os detalhes privados exibem telefone e permitem adicionar, substituir ou limpar pelo fluxo existente de edição, com controle de versão e autorização do servidor.
- Apenas celulares com formato válido apresentam o link `https://wa.me/55<DDD><número>`. O link abre outra aba, sem mensagem, parâmetros ou referência da página de origem. A validação de formato não confirma se o contato possui conta no WhatsApp.
- O cadastro público retorna somente confirmação/erros de validação, sem devolver telefone. O telefone não é incluído nas listas ou em logs da aplicação.

## Verificação isolada

```powershell
npm test
npm run typecheck
npm run lint
npm run build
npm run test:browser -- --workers=2
npm run test:integration
```

Os testes usam PostgreSQL descartável, Auth e Storage sintéticos e requisições à aplicação Next local. Cobrem telefone opcional, fixo/celular, máscara, DDD 55, formato internacional, rejeição de inválidos, cadastro com e sem foto, edição, cancelamento, remoção, nova leitura e recarga. A segurança inclui perfis de gestão/consulta, contas sem autorização, sessões inválidas, anon, RPCs privadas, auditoria sem valores e preservação de políticas, dados anteriores e finalizador.

Os testes de navegador exercitam 390 e 1280 px. O clique em WhatsApp é interceptado: verifica o destino exato sem enviar contatos ou mensagens a terceiros. A Data API/Auth/Storage hospedados não recebem dados de teste. Uma homologação completa contra os serviços hospedados exige ambiente de homologação separado; não insira clientes fictícios em produção.

Resultado local em 30/11/2026: 97 testes automatizados, 18 testes de integração e 14 testes de navegador aprovados; TypeScript, lint e build de produção aprovados. O teste móvel de novo login apresentou um timeout em uma execução e passou na repetição completa, sem alteração da autenticação. Os cenários de cadastro usam janelas de limite de tentativas independentes no banco descartável para não consumir a cota de outro cenário; o limite de produção foi preservado.

Após a confirmação manual da migração e inspeção, conferir novamente a branch, integrar preservando o histórico e acompanhar o deploy automático do projeto existente até `READY`. Só então verificar a página pública e o login, sem consultar cadastros reais.
