# Manual de uso

O que o cliente lê em `siimob.com/manual`. Cada funcionalidade tem um artigo com
imagens tiradas do próprio SIIMOB, com uma empresa inventada (Vila Nova Imóveis).

| Pasta | O que tem |
|---|---|
| `categorias.json` | as categorias, na ordem em que aparecem |
| `artigos/<categoria>/<artigo>.md` | o texto de cada artigo |
| `capturas/<categoria>.js` | o roteiro que tira as fotos daquela categoria |
| `dados/*.sql` | a empresa fictícia (gente, leads, processos, contratos) |
| `ferramentas/banco.sh` | sobe o banco local com a empresa fictícia |
| `ferramentas/palco.js` | abre as telas de verdade e fotografa |
| `ferramentas/pacote.js` | junta tudo em `public/manual-conteudo.json` e confere |

As imagens saem em `public/images/manual/<categoria>/<nome>.webp`.

O texto daqui é a **carga inicial e as novidades**. Depois de importado, quem manda é
o superadmin › Manual: artigo editado lá não é sobrescrito por importação.

## Refazer as imagens

```bash
npm run build
manual/ferramentas/banco.sh              # 1ª vez; depois, só `banco.sh dados`
node manual/capturas/leads.js            # precisa do PostgREST no PATH (ou POSTGREST=caminho)
node manual/ferramentas/pacote.js        # confere links, imagens e gera o pacote
```

Tela mudou? Rode o roteiro da categoria de novo: os nomes são os mesmos e o artigo
não muda.

## Como se escreve um artigo

```markdown
---
titulo: Cadastrar um lead
resumo: Registre à mão um cliente que chegou pelo plantão, telefone ou indicação.
grupo: Dia a dia
ordem: 20
busca: novo lead, cliente novo, prospecto, cadastrar contato
---

Um parágrafo dizendo para que serve e quando usar.

> **Quem pode:** gestor e corretor com a permissão tal.

## Abrir o cadastro

1. No menu do topo, clique em **Leads**.
2. Clique em **+ Novo lead**, no canto direito.

![Botão + Novo lead no canto direito da tela de Leads](/images/manual/leads/cadastrar-lead-1.webp)

## Preencher os dados

...

> **Dica:** ...

> **Atenção:** ...

## Dúvidas comuns

**O lead não aparece no quadro.** Confira se ...

## Veja também

- [Mover o lead de etapa](/manual/leads/mover-lead-de-etapa)
```

Regras:

1. **Só o que existe.** Antes de escrever, abra a tela no palco e leia o código dela.
   Nome de botão, campo, aba e mensagem saem **exatamente** como estão na tela, em
   negrito. Na dúvida, prove no palco; nunca invente comportamento, prazo ou limite.
2. **Um artigo por tarefa ou tela** ("Reservar uma unidade", "Filtrar a listagem"), não um
   artigo gigante por módulo nem um artigo por botão. O título diz a tarefa, com verbo.
3. **Todo artigo tem imagem**, normalmente de 2 a 5, cada uma logo depois do passo que
   ela mostra, com legenda que diz o que ver. Imagem sozinha na linha.
4. Linguagem de quem usa: nada de tabela, RLS, API, JSON, Supabase, nome de função ou de
   arquivo. Frases curtas, voz ativa, "você". Português do Brasil, com acento.
   Sem travessão (—), sem emoji, sem propaganda, sem "simplesmente/basta".
5. Diga **quem pode** quando depende de permissão ou módulo contratado, o que acontece
   **depois** da ação, e o que **não dá para desfazer**.
6. Os avisos são `> **Dica:**`, `> **Atenção:**` e `> **Quem pode:**`, e só esses.
7. Títulos de seção com `##`; subtítulo com `###`. Não use `#`.
8. Link para outro artigo: `/manual/<categoria>/<artigo>`. `pacote.js` reprova link quebrado.
9. Só gente e empresa inventadas (`dados/01-empresa.sql`). CPF só por `demo.cpf(n)`,
   telefone na faixa 98 90000-xxxx, e-mail em `exemplo.com`.
10. Nada do superadmin: o manual é de quem usa o sistema na empresa cliente.
