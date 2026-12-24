# Correio do SIIMOB (Apps Script)

Envia os e-mails de senha pela conta Google do SIIMOB, sem custo. Cota do Google:
100 destinatários por dia em conta Gmail comum e 1.500 em Google Workspace. O banco
para em 80 pedidos por dia, para sobrar folga.

## Instalar (uma vez)

1. Entre no Google com a **conta do SIIMOB** e abra script.google.com › **Novo projeto**.
2. Apague o que vier, cole o conteúdo de `correio.gs` e salve.
3. Escolha a função **autorizar** e clique em **Executar**. O Google pede a
   permissão de enviar e-mail por essa conta.
4. Execute **criarSegredo**. O segredo aparece no **Registro de execução**.
5. **Implantar › Nova implantação › App da Web**:
   - Executar como: **Eu** (a conta do SIIMOB)
   - Quem pode acessar: **Qualquer pessoa**
6. Copie o endereço que termina em `/exec`.
7. No Supabase, em **Edge Functions › Secrets**, crie:
   - `CORREIO_URL`: o endereço do passo 6
   - `CORREIO_SEGREDO`: o segredo do passo 4

Não mande o segredo por chat nem por e-mail. Para trocá-lo, apague a propriedade
`SEGREDO` em Configurações do projeto, execute `criarSegredo` e atualize o Supabase.

"Qualquer pessoa" é o que permite o Supabase chamar. Quem achar o endereço não
envia nada: sem a assinatura, o script recusa.

## Se mudar o código

**Implantar › Gerenciar implantações › Editar › Nova versão.** Uma *nova implantação*
mudaria o endereço, e o Supabase continuaria chamando o antigo.

## Conferir

`select tipo, ok, erro, restante, em from a1_email_envios order by em desc limit 20;`

| erro | o que é |
| --- | --- |
| `nao_configurado` | faltam os segredos no Supabase, ou o endereço não termina em `/exec` |
| `assinatura` | o segredo do Supabase é diferente do que está no script |
| `resposta_inesperada_...` | o script não está publicado para "Qualquer pessoa", ou falta autorizar |
| `cota_do_dia` | acabou a cota do Google; volta em até 24 horas |
