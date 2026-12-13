-- Execute no SQL Editor depois de confirmar que public.certificados e created_at existem.
-- Cria posições por categoria e define o modo inicial sem alterar os dados das formações.
begin;

alter table public.certificados
  add column if not exists ordem_exibicao integer;

alter table public.certificados
  add column if not exists modo_ordenacao text not null default 'automatico';

with normalized_categories as (
  select
    id,
    lower(regexp_replace(btrim(coalesce(categoria, '')), '[[:space:]]+', ' ', 'g')) as category_key,
    ordem_exibicao,
    created_at
  from public.certificados
),
category_maximum as (
  select category_key, coalesce(max(ordem_exibicao), -1) as last_position
  from normalized_categories
  group by category_key
),
missing_positions as (
  select
    certificate.id,
    category_maximum.last_position + row_number() over (
      partition by certificate.category_key
      order by certificate.created_at desc, certificate.id asc
    ) as assigned_position
  from normalized_categories as certificate
  join category_maximum using (category_key)
  where certificate.ordem_exibicao is null
)
update public.certificados as certificate
set ordem_exibicao = missing_positions.assigned_position
from missing_positions
where certificate.id = missing_positions.id;

create index if not exists certificados_ordem_exibicao_created_at_idx
  on public.certificados (ordem_exibicao asc, created_at desc);

commit;
