-- Execute no SQL Editor do Supabase depois de confirmar a tabela public.certificados.
-- Substitua COLE_O_UUID_DO_ADMIN pelo mesmo UUID usado nas políticas atuais do administrador.
-- Esta migração usa uma tabela independente e não altera certificados nem suas posições.

begin;

create table if not exists public.certificados_categorias_ordem (
  categoria_key text primary key,
  categoria text not null,
  ordem integer not null check (ordem >= 0)
);

alter table public.certificados_categorias_ordem enable row level security;

drop policy if exists "Public can read certificate category order"
  on public.certificados_categorias_ordem;
create policy "Public can read certificate category order"
on public.certificados_categorias_ordem for select
to anon, authenticated
using (true);

drop policy if exists "Admin can insert certificate category order"
  on public.certificados_categorias_ordem;
create policy "Admin can insert certificate category order"
on public.certificados_categorias_ordem for insert
to authenticated
with check (auth.uid() = 'COLE_O_UUID_DO_ADMIN'::uuid);

drop policy if exists "Admin can update certificate category order"
  on public.certificados_categorias_ordem;
create policy "Admin can update certificate category order"
on public.certificados_categorias_ordem for update
to authenticated
using (auth.uid() = 'COLE_O_UUID_DO_ADMIN'::uuid)
with check (auth.uid() = 'COLE_O_UUID_DO_ADMIN'::uuid);

grant select on public.certificados_categorias_ordem to anon, authenticated;
grant insert, update on public.certificados_categorias_ordem to authenticated;

with categories as (
  select
    lower(regexp_replace(btrim(categoria), '[[:space:]]+', ' ', 'g')) as categoria_key,
    min(regexp_replace(btrim(categoria), '[[:space:]]+', ' ', 'g')) as categoria
  from public.certificados
  where nullif(regexp_replace(btrim(coalesce(categoria, '')), '[[:space:]]+', ' ', 'g'), '') is not null
  group by lower(regexp_replace(btrim(categoria), '[[:space:]]+', ' ', 'g'))
),
initial_order as (
  select
    categoria_key,
    categoria,
    row_number() over (
      order by case when categoria_key = 'desenvolvimento' then 0 else 1 end, categoria_key
    ) - 1 as ordem
  from categories
)
insert into public.certificados_categorias_ordem (categoria_key, categoria, ordem)
select categoria_key, categoria, ordem
from initial_order
where not exists (
  select 1 from public.certificados_categorias_ordem
);

commit;
