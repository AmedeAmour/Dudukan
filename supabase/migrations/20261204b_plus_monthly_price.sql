-- Run at deployment time: switch the public price to 500 XOF per month.
update public.app_settings set value = value || jsonb_build_object(
  'amount', 500, 'code', 'monthly_500_xof', 'badge', 'Dudukan Plus', 'originalAmount', 500,
  'paymentNote', 'Abonnement de 500 XOF par mois. Sans engagement : vous payez seulement quand vous voulez continuer.'
), updated_at = now() where key = 'plus_plan';
