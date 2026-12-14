# 👨‍💻 Pedro Martins | Desenvolvedor de Software

<p align="center">
  <img src="https://img.shields.io/badge/Status-Em%20constante%20evolu%C3%A7%C3%A3o-blue?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Portfolio-Online-success?style=for-the-badge" />
</p>

## 🚀 Sobre o projeto

Este é meu portfólio pessoal, desenvolvido para apresentar minha trajetória na área de tecnologia, projetos desenvolvidos, conhecimentos técnicos e certificados.

O objetivo é demonstrar minhas habilidades em desenvolvimento de software, criação de aplicações web, integração com banco de dados e construção de soluções que resolvem problemas reais.

🌐 **Acesse meu portfólio:**  
https://pedromartinsam.github.io/Portfolio_Pessoal-main/

## 🛠️ Tecnologias utilizadas

- **HTML5** – Estrutura das páginas.
- **CSS3** – Estilização, responsividade e interface.
- **JavaScript** – Interatividade e funcionalidades.
- **Supabase** – Banco de dados, autenticação e armazenamento de arquivos.
- **Git e GitHub** – Versionamento e hospedagem.

## ✨ Funcionalidades

### 🌎 Área pública
- Apresentação profissional.
- Listagem dinâmica de projetos.
- Visualização detalhada dos projetos em modal.
- Exibição de tecnologias e funcionalidades de cada projeto.
- Links para GitHub e demonstrações.
- Catálogo de certificados.
- Visualização de certificados e módulos.
- Exibição de imagens e documentos PDF.

### 🔐 Painel administrativo
- Autenticação de administrador.
- Gerenciamento de projetos.
- Cadastro, edição e exclusão de projetos.
- Upload de imagens e galerias.
- Gerenciamento de certificados.
- Organização de certificados por módulos.
- Ordenação manual das categorias de certificados.
- Upload de imagens e arquivos PDF.
- Integração com Supabase para persistência dos dados.

## 🗄️ Banco de dados e infraestrutura

O projeto utiliza o Supabase para:

- PostgreSQL para armazenamento dos dados.
- Supabase Auth para autenticação.
- Supabase Storage para armazenamento de imagens e documentos.
- Row Level Security (RLS) para controle de permissões de acesso.

A ordenação independente das categorias usa a tabela `public.certificados_categorias_ordem`.
Para habilitá-la, execute `supabase-certificados-categorias-ordem.sql` no SQL Editor do
Supabase, substituindo o UUID de exemplo pelo mesmo UUID usado nas políticas do administrador.
Essa migração não altera a ordem individual dos certificados.

## 📂 Estrutura do projeto

```text
Portfolio_Pessoal-main/
│
├── assets/
│   ├── css/
│   │   ├── style.css
│   │   ├── admin.css
│   │   ├── projetos.css
│   │   └── certificados.css
│   │
│   └── js/
│       ├── admin.js
│       ├── projetos.js
│       └── certificados.js
│
├── index.html
├── admin.html
├── certificados.html
├── README.md
└── arquivos de configuração do Supabase
```

## 🎯 Objetivo profissional

Este projeto faz parte da minha evolução como desenvolvedor de software e representa minha experiência prática com desenvolvimento web, integração de serviços, banco de dados e construção de aplicações completas.

Estou sempre buscando aprimorar meus conhecimentos, explorar novas tecnologias e desenvolver soluções cada vez mais eficientes.

## 📬 Contato

- **GitHub:** https://github.com/PedroMartinsam
- **Portfólio:** https://pedromartinsam.github.io/Portfolio_Pessoal-main/
- **LinkedIn:** [Adicione aqui seu link do LinkedIn]

---

<p align="center">
  Desenvolvido com dedicação por <strong>Pedro Martins</strong> 💻
</p>
