# Portfólio — Desenvolvedor de Software

Site estático (HTML, CSS e JavaScript puro), responsivo, com tema claro/escuro automático. Pronto para GitHub Pages.

## Estrutura

```
index.html              → Home: resumo, projetos, sobre, currículo e contato
curriculo.html          → Currículo online + visualização e download do PDF
assets/css/style.css    → Estilos (cores em :root no topo do arquivo)
assets/js/main.js       → Menu mobile, tema, animações e copiar e-mail
assets/cv/curriculo.pdf → Currículo para download
assets/cv/curriculo-fonte.html → Fonte do PDF (edite e imprima como PDF)
.nojekyll               → Faz o GitHub Pages servir os arquivos como estão
```

## Personalize (buscar e substituir em todos os arquivos)

| Procure               | Troque por                    |
|-----------------------|-------------------------------|
| `Seu Nome`            | seu nome                      |
| `seu.nome` / `seu<span>.</span>nome` | logo no topo   |
| `seuemail@exemplo.com`| seu e-mail                    |
| `seu-usuario`         | seu usuário do GitHub         |

Revise também as descrições e tecnologias dos projetos (KAVII, Horta Delivery, APUF)
em `index.html` e `curriculo.html`, e os dados de experiência/formação.

## Atualizar o PDF do currículo

1. Edite `assets/cv/curriculo-fonte.html`.
2. Abra no navegador → Imprimir → "Salvar como PDF" (A4, sem cabeçalhos/rodapés).
3. Salve como `assets/cv/curriculo.pdf`.

Ou substitua o PDF pelo seu currículo atual com o mesmo nome.

## Publicar no GitHub Pages

1. Crie um repositório (para o endereço `https://seu-usuario.github.io`, nomeie como `seu-usuario.github.io`).
2. Envie os arquivos desta pasta para a branch `main`.
3. Em **Settings → Pages**, escolha *Deploy from a branch* → `main` / `/ (root)`.
4. Em alguns minutos o site estará no ar.

## Painel administrativo

O link **Admin** do menu abre `admin.html`. Após autenticar com a conta autorizada no Supabase, use as abas **Certificados** e **Projetos**. A autorização de escrita deve continuar restrita pelas políticas RLS; não use uma chave `service_role` no navegador.
