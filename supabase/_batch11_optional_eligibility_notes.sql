-- Jalankan setelah batch 9 SOP 2026
DO $migration$
DECLARE
  definition text := pg_get_functiondef(
    'public.record_sop2026_priority_assessment(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,smallint,jsonb,text,text,date,date,text,text,text,jsonb,jsonb,text,jsonb,text)'::regprocedure
  );
  revised_definition text;
BEGIN
  -- Ambil definisi aktif agar perubahan RPC lain tetap dipertahankan.
  revised_definition := regexp_replace(
    definition,
    $guard$[[:blank:]]+IF NULLIF\(btrim\(_eligibility_notes\), ''\) IS NULL THEN[[:space:]]+RAISE EXCEPTION 'Catatan kelayakan wajib diisi bila ada butir checklist yang belum lengkap';[[:space:]]+END IF;\r?\n$guard$,
    ''
  );

  IF revised_definition <> definition THEN
    EXECUTE revised_definition;
  ELSIF strpos(definition, 'Catatan kelayakan wajib diisi') > 0 THEN
    RAISE EXCEPTION 'Validasi catatan kelayakan pada RPC tidak cocok dengan definisi batch 9';
  END IF;
END;
$migration$;
