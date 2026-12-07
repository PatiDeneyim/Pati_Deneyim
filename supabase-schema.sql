-- PatiDeneyim — İzmir Veteriner Klinik Deneyim ve Değerlendirme Rehberi
-- Supabase (PostgreSQL) Veritabanı Şeması, İndeksler ve RLS Politikaları
-- İletişim: patideneyim@proton.me

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Moderatör tablosu (Yalnızca yetkili Supabase Auth kullanıcı UUID'leri eklenir)
CREATE TABLE IF NOT EXISTS public.moderators (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Moderatör kontrol fonksiyonu
CREATE OR REPLACE FUNCTION public.is_moderator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.moderators m
        WHERE m.user_id = auth.uid()
      )
      OR (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    );
$$;

-- 2. İzmir Veteriner Klinikleri Tablosu
CREATE TABLE IF NOT EXISTS public.clinics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  city text NOT NULL DEFAULT 'İzmir' CHECK (city = 'İzmir'),
  district text NOT NULL CHECK (district IN (
    'Aliağa', 'Balçova', 'Bayındır', 'Bayraklı', 'Bergama', 'Beydağ',
    'Bornova', 'Buca', 'Çeşme', 'Çiğli', 'Dikili', 'Foça', 'Gaziemir',
    'Güzelbahçe', 'Karabağlar', 'Karaburun', 'Karşıyaka', 'Kemalpaşa',
    'Kınık', 'Kiraz', 'Konak', 'Menderes', 'Menemen', 'Narlıdere',
    'Ödemiş', 'Seferihisar', 'Selçuk', 'Tire', 'Torbalı', 'Urla'
  )),
  is_24_7 boolean NOT NULL DEFAULT false,
  neighborhood text CHECK (neighborhood IS NULL OR char_length(trim(neighborhood)) <= 80),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_clinics_name_district
  ON public.clinics (lower(trim(name)), district);

-- 3. Kullanıcı Deneyimleri / Yorumlar Tablosu (Dosya/fotoğraf sütunu yok, varsayılan pending)
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid REFERENCES public.clinics(id) ON DELETE SET NULL,
  clinic_name text NOT NULL CHECK (char_length(trim(clinic_name)) BETWEEN 2 AND 120),
  city text NOT NULL DEFAULT 'İzmir' CHECK (city = 'İzmir'),
  district text NOT NULL CHECK (district IN (
    'Aliağa', 'Balçova', 'Bayındır', 'Bayraklı', 'Bergama', 'Beydağ',
    'Bornova', 'Buca', 'Çeşme', 'Çiğli', 'Dikili', 'Foça', 'Gaziemir',
    'Güzelbahçe', 'Karabağlar', 'Karaburun', 'Karşıyaka', 'Kemalpaşa',
    'Kınık', 'Kiraz', 'Konak', 'Menderes', 'Menemen', 'Narlıdere',
    'Ödemiş', 'Seferihisar', 'Selçuk', 'Tire', 'Torbalı', 'Urla'
  )),
  is_24_7_visit boolean NOT NULL DEFAULT false,
  pet_type text NOT NULL CHECK (pet_type IN ('kedi', 'kopek', 'egzotik')),
  visit_period text CHECK (visit_period IS NULL OR visit_period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  rating_fee_transparency smallint CHECK (rating_fee_transparency IS NULL OR rating_fee_transparency BETWEEN 1 AND 5),
  rating_cost_fairness smallint CHECK (rating_cost_fairness IS NULL OR rating_cost_fairness BETWEEN 1 AND 5),
  rating_treatment_justification smallint CHECK (rating_treatment_justification IS NULL OR rating_treatment_justification BETWEEN 1 AND 5),
  rating_stray_support smallint CHECK (rating_stray_support IS NULL OR rating_stray_support BETWEEN 1 AND 5),
  rating_animal_approach smallint CHECK (rating_animal_approach IS NULL OR rating_animal_approach BETWEEN 1 AND 5),
  rating_communication smallint CHECK (rating_communication IS NULL OR rating_communication BETWEEN 1 AND 5),
  rating_hygiene_equipment smallint CHECK (rating_hygiene_equipment IS NULL OR rating_hygiene_equipment BETWEEN 1 AND 5),
  overall_score numeric(3,2) GENERATED ALWAYS AS (
    round(
      (
        COALESCE(rating_fee_transparency, 0) +
        COALESCE(rating_cost_fairness, 0) +
        COALESCE(rating_treatment_justification, 0) +
        COALESCE(rating_stray_support, 0) +
        COALESCE(rating_animal_approach, 0) +
        COALESCE(rating_communication, 0) +
        COALESCE(rating_hygiene_equipment, 0)
      )::numeric
      / NULLIF(
        (CASE WHEN rating_fee_transparency IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_cost_fairness IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_treatment_justification IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_stray_support IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_animal_approach IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_communication IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_hygiene_equipment IS NOT NULL THEN 1 ELSE 0 END),
        0
      )::numeric,
      2
    )
  ) STORED,
  experience_text text NOT NULL CHECK (char_length(trim(experience_text)) BETWEEN 20 AND 1500),
  author_alias text NOT NULL DEFAULT 'Anonim Pati Dostu' CHECK (char_length(trim(author_alias)) BETWEEN 2 AND 40),
  accepted_guidelines boolean NOT NULL CHECK (accepted_guidelines = true),
  accepted_no_pii boolean NOT NULL CHECK (accepted_no_pii = true),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'removed')),
  moderation_note text CHECK (moderation_note IS NULL OR char_length(moderation_note) <= 500),
  moderated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Mevcut 4 kategorili reviews tablosunu 7 opsiyonel kategoriye güvenli yükseltme
ALTER TABLE public.reviews
  ALTER COLUMN rating_fee_transparency DROP NOT NULL,
  ALTER COLUMN rating_communication DROP NOT NULL,
  ALTER COLUMN rating_hygiene_equipment DROP NOT NULL,
  ALTER COLUMN rating_animal_approach DROP NOT NULL;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS rating_cost_fairness smallint CHECK (rating_cost_fairness IS NULL OR rating_cost_fairness BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS rating_treatment_justification smallint CHECK (rating_treatment_justification IS NULL OR rating_treatment_justification BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS rating_stray_support smallint CHECK (rating_stray_support IS NULL OR rating_stray_support BETWEEN 1 AND 5);

DROP INDEX IF EXISTS public.idx_reviews_approved_score;
ALTER TABLE public.reviews DROP COLUMN IF EXISTS overall_score;
ALTER TABLE public.reviews
  ADD COLUMN overall_score numeric(3,2) GENERATED ALWAYS AS (
    round(
      (
        COALESCE(rating_fee_transparency, 0) +
        COALESCE(rating_cost_fairness, 0) +
        COALESCE(rating_treatment_justification, 0) +
        COALESCE(rating_stray_support, 0) +
        COALESCE(rating_animal_approach, 0) +
        COALESCE(rating_communication, 0) +
        COALESCE(rating_hygiene_equipment, 0)
      )::numeric
      / NULLIF(
        (CASE WHEN rating_fee_transparency IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_cost_fairness IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_treatment_justification IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_stray_support IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_animal_approach IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_communication IS NOT NULL THEN 1 ELSE 0 END) +
        (CASE WHEN rating_hygiene_equipment IS NOT NULL THEN 1 ELSE 0 END),
        0
      )::numeric,
      2
    )
  ) STORED;

-- 4. Klinik Cevap Hakkı Yanıtları Tablosu
CREATE TABLE IF NOT EXISTS public.clinic_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL UNIQUE REFERENCES public.reviews(id) ON DELETE CASCADE,
  clinic_id uuid REFERENCES public.clinics(id) ON DELETE SET NULL,
  responder_title text NOT NULL DEFAULT 'Klinik Yetkilisi' CHECK (char_length(trim(responder_title)) BETWEEN 2 AND 80),
  response_text text NOT NULL CHECK (char_length(trim(response_text)) BETWEEN 10 AND 1500),
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. İçerik Bildirimi / Kaldırma / Cevap Hakkı Talepleri Tablosu
CREATE TABLE IF NOT EXISTS public.takedown_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  report_type text NOT NULL CHECK (report_type IN (
    'cevap_hakki', 'hakaret_suc_isnadi', 'kisisel_veri', 'gercege_aykiri', 'diger'
  )),
  reporter_role text NOT NULL CHECK (reporter_role IN (
    'klinik_yetkilisi', 'kullanici', 'hukuk_temsilcisi', 'diger'
  )),
  contact_note text CHECK (contact_note IS NULL OR char_length(contact_note) <= 120),
  reason_text text NOT NULL CHECK (char_length(trim(reason_text)) BETWEEN 15 AND 1500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  resolution_note text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

-- updated_at tetikleyici fonksiyonu
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clinics_updated_at ON public.clinics;
CREATE TRIGGER trg_clinics_updated_at
  BEFORE UPDATE ON public.clinics
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_clinic_responses_updated_at ON public.clinic_responses;
CREATE TRIGGER trg_clinic_responses_updated_at
  BEFORE UPDATE ON public.clinic_responses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Performans İndeksleri (Sayfalama ve filtreleme trafiğini minimize etmek için)
CREATE INDEX IF NOT EXISTS idx_clinics_district_24_7
  ON public.clinics (district, is_24_7)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_reviews_approved_created
  ON public.reviews (created_at DESC)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS idx_reviews_approved_filters
  ON public.reviews (district, pet_type, is_24_7_visit, created_at DESC)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS idx_reviews_approved_score
  ON public.reviews (overall_score DESC NULLS LAST, created_at DESC)
  WHERE status = 'approved';

CREATE INDEX IF NOT EXISTS idx_reviews_status_created
  ON public.reviews (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reviews_clinic_id
  ON public.reviews (clinic_id)
  WHERE clinic_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_clinic_responses_review_pub
  ON public.clinic_responses (review_id)
  WHERE is_published = true;

CREATE INDEX IF NOT EXISTS idx_takedown_reports_status_created
  ON public.takedown_reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_takedown_reports_review_id
  ON public.takedown_reports (review_id);

-- Row Level Security (RLS) Etkinleştirme
ALTER TABLE public.moderators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.takedown_reports ENABLE ROW LEVEL SECURITY;

-- moderators RLS: Kullanıcı yalnızca kendi kaydını görebilir
DROP POLICY IF EXISTS moderators_select_self ON public.moderators;
CREATE POLICY moderators_select_self
  ON public.moderators
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- clinics RLS: Herkes aktif klinikleri okuyabilir, yalnızca moderatörler yönetebilir
DROP POLICY IF EXISTS clinics_public_select ON public.clinics;
CREATE POLICY clinics_public_select
  ON public.clinics
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS clinics_moderator_all ON public.clinics;
CREATE POLICY clinics_moderator_all
  ON public.clinics
  FOR ALL
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- reviews RLS: Herkes yalnızca onaylı yorumları okuyabilir; yeni yorumlar yalnızca pending olarak eklenebilir
DROP POLICY IF EXISTS reviews_public_select_approved ON public.reviews;
CREATE POLICY reviews_public_select_approved
  ON public.reviews
  FOR SELECT
  TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS reviews_public_insert_pending ON public.reviews;
CREATE POLICY reviews_public_insert_pending
  ON public.reviews
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND city = 'İzmir'
    AND accepted_guidelines = true
    AND accepted_no_pii = true
    AND moderation_note IS NULL
    AND moderated_at IS NULL
  );

DROP POLICY IF EXISTS reviews_moderator_select_all ON public.reviews;
CREATE POLICY reviews_moderator_select_all
  ON public.reviews
  FOR SELECT
  TO authenticated
  USING (public.is_moderator());

DROP POLICY IF EXISTS reviews_moderator_update ON public.reviews;
CREATE POLICY reviews_moderator_update
  ON public.reviews
  FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

DROP POLICY IF EXISTS reviews_moderator_delete ON public.reviews;
CREATE POLICY reviews_moderator_delete
  ON public.reviews
  FOR DELETE
  TO authenticated
  USING (public.is_moderator());

-- clinic_responses RLS: Herkes yalnızca yayınlanan ve onaylı yoruma bağlı yanıtları okuyabilir
DROP POLICY IF EXISTS clinic_responses_public_select ON public.clinic_responses;
CREATE POLICY clinic_responses_public_select
  ON public.clinic_responses
  FOR SELECT
  TO anon, authenticated
  USING (
    is_published = true
    AND EXISTS (
      SELECT 1
      FROM public.reviews r
      WHERE r.id = review_id
        AND r.status = 'approved'
    )
  );

DROP POLICY IF EXISTS clinic_responses_moderator_all ON public.clinic_responses;
CREATE POLICY clinic_responses_moderator_all
  ON public.clinic_responses
  FOR ALL
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

-- takedown_reports RLS: Herkes onaylı bir yorum için açık bildirim ekleyebilir; yalnızca moderatörler okuyup güncelleyebilir
DROP POLICY IF EXISTS takedown_reports_public_insert ON public.takedown_reports;
CREATE POLICY takedown_reports_public_insert
  ON public.takedown_reports
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'open'
    AND resolution_note IS NULL
    AND resolved_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.reviews r
      WHERE r.id = review_id
        AND r.status = 'approved'
    )
  );

DROP POLICY IF EXISTS takedown_reports_moderator_select ON public.takedown_reports;
CREATE POLICY takedown_reports_moderator_select
  ON public.takedown_reports
  FOR SELECT
  TO authenticated
  USING (public.is_moderator());

DROP POLICY IF EXISTS takedown_reports_moderator_update ON public.takedown_reports;
CREATE POLICY takedown_reports_moderator_update
  ON public.takedown_reports
  FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

DROP POLICY IF EXISTS takedown_reports_moderator_delete ON public.takedown_reports;
CREATE POLICY takedown_reports_moderator_delete
  ON public.takedown_reports
  FOR DELETE
  TO authenticated
  USING (public.is_moderator());

-- 6. Eksik Klinik Önerileri Tablosu (Kullanıcı önerileri pending olarak kaydedilir)
CREATE TABLE IF NOT EXISTS public.clinic_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  city text NOT NULL DEFAULT 'İzmir' CHECK (city = 'İzmir'),
  district text NOT NULL CHECK (district IN (
    'Aliağa', 'Balçova', 'Bayındır', 'Bayraklı', 'Bergama', 'Beydağ',
    'Bornova', 'Buca', 'Çeşme', 'Çiğli', 'Dikili', 'Foça', 'Gaziemir',
    'Güzelbahçe', 'Karabağlar', 'Karaburun', 'Karşıyaka', 'Kemalpaşa',
    'Kınık', 'Kiraz', 'Konak', 'Menderes', 'Menemen', 'Narlıdere',
    'Ödemiş', 'Seferihisar', 'Selçuk', 'Tire', 'Torbalı', 'Urla'
  )),
  neighborhood text CHECK (neighborhood IS NULL OR char_length(trim(neighborhood)) <= 80),
  is_24_7 boolean NOT NULL DEFAULT false,
  suggestion_note text CHECK (suggestion_note IS NULL OR char_length(trim(suggestion_note)) <= 300),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  moderation_note text CHECK (moderation_note IS NULL OR char_length(moderation_note) <= 300),
  moderated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clinic_suggestions_status_created
  ON public.clinic_suggestions (status, created_at DESC);

ALTER TABLE public.clinic_suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinic_suggestions_public_insert_pending ON public.clinic_suggestions;
CREATE POLICY clinic_suggestions_public_insert_pending
  ON public.clinic_suggestions
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND city = 'İzmir'
    AND moderation_note IS NULL
    AND moderated_at IS NULL
  );

DROP POLICY IF EXISTS clinic_suggestions_moderator_select ON public.clinic_suggestions;
CREATE POLICY clinic_suggestions_moderator_select
  ON public.clinic_suggestions
  FOR SELECT
  TO authenticated
  USING (public.is_moderator());

DROP POLICY IF EXISTS clinic_suggestions_moderator_update ON public.clinic_suggestions;
CREATE POLICY clinic_suggestions_moderator_update
  ON public.clinic_suggestions
  FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

DROP POLICY IF EXISTS clinic_suggestions_moderator_delete ON public.clinic_suggestions;
CREATE POLICY clinic_suggestions_moderator_delete
  ON public.clinic_suggestions
  FOR DELETE
  TO authenticated
  USING (public.is_moderator());

-- 7. Platform Görüş ve Önerileri Tablosu (Yeni kayıtlar varsayılan status = 'new' olarak açılır)
CREATE TABLE IF NOT EXISTS public.platform_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_type text NOT NULL CHECK (feedback_type IN ('oneri', 'hata_bildirimi', 'mobil_arayuz', 'veri_guncelleme', 'diger')),
  subject text NOT NULL CHECK (char_length(trim(subject)) BETWEEN 3 AND 120),
  sender_alias text NOT NULL DEFAULT 'Anonim Kullanıcı' CHECK (char_length(trim(sender_alias)) BETWEEN 2 AND 40),
  message_text text NOT NULL CHECK (char_length(trim(message_text)) BETWEEN 15 AND 1500),
  accepted_no_pii boolean NOT NULL CHECK (accepted_no_pii = true),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'archived')),
  moderator_note text CHECK (moderator_note IS NULL OR char_length(moderator_note) <= 500),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_feedback_status_created
  ON public.platform_feedback (status, created_at DESC);

ALTER TABLE public.platform_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_feedback_public_insert_new ON public.platform_feedback;
CREATE POLICY platform_feedback_public_insert_new
  ON public.platform_feedback
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'new'
    AND accepted_no_pii = true
    AND moderator_note IS NULL
    AND reviewed_at IS NULL
  );

DROP POLICY IF EXISTS platform_feedback_moderator_select ON public.platform_feedback;
CREATE POLICY platform_feedback_moderator_select
  ON public.platform_feedback
  FOR SELECT
  TO authenticated
  USING (public.is_moderator());

DROP POLICY IF EXISTS platform_feedback_moderator_update ON public.platform_feedback;
CREATE POLICY platform_feedback_moderator_update
  ON public.platform_feedback
  FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

DROP POLICY IF EXISTS platform_feedback_moderator_delete ON public.platform_feedback;
CREATE POLICY platform_feedback_moderator_delete
  ON public.platform_feedback
  FOR DELETE
  TO authenticated
  USING (public.is_moderator());

GRANT INSERT ON public.platform_feedback TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.platform_feedback TO authenticated;

-- 8. Moderatör Mesaj Arşivi (Silinen, reddedilen, kaldırılan veya yayın öncesi düzenlenen kayıtlar kalıcı saklanır)
CREATE TABLE IF NOT EXISTS public.moderation_archive (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_table text NOT NULL CHECK (source_table IN ('reviews', 'platform_feedback', 'takedown_reports', 'clinic_suggestions')),
  source_id uuid NOT NULL,
  archive_reason text NOT NULL CHECK (archive_reason IN ('manual_archive', 'edited_before_publish', 'rejected', 'removed', 'deleted', 'auto_backup')),
  clinic_name text,
  district text,
  subject text,
  sender_alias text,
  original_text text NOT NULL,
  edited_text text,
  source_status text,
  moderator_note text CHECK (moderator_note IS NULL OR char_length(moderator_note) <= 500),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_created_at timestamptz,
  archived_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_moderation_archive_source_archived
  ON public.moderation_archive (source_table, archived_at DESC);

CREATE INDEX IF NOT EXISTS idx_moderation_archive_reason_archived
  ON public.moderation_archive (archive_reason, archived_at DESC);

ALTER TABLE public.moderation_archive ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS moderation_archive_moderator_select ON public.moderation_archive;
CREATE POLICY moderation_archive_moderator_select
  ON public.moderation_archive
  FOR SELECT
  TO authenticated
  USING (public.is_moderator());

DROP POLICY IF EXISTS moderation_archive_moderator_insert ON public.moderation_archive;
CREATE POLICY moderation_archive_moderator_insert
  ON public.moderation_archive
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_moderator());

DROP POLICY IF EXISTS moderation_archive_moderator_update ON public.moderation_archive;
CREATE POLICY moderation_archive_moderator_update
  ON public.moderation_archive
  FOR UPDATE
  TO authenticated
  USING (public.is_moderator())
  WITH CHECK (public.is_moderator());

DROP POLICY IF EXISTS moderation_archive_moderator_delete ON public.moderation_archive;
CREATE POLICY moderation_archive_moderator_delete
  ON public.moderation_archive
  FOR DELETE
  TO authenticated
  USING (public.is_moderator());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.moderation_archive TO authenticated;

-- Silinen kayıtların moderatör veya doğrudan veritabanı üzerinden silinse dahi arşivde kalması için tetikleyici
CREATE OR REPLACE FUNCTION public.archive_deleted_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.moderation_archive
    WHERE source_table = TG_TABLE_NAME
      AND source_id = OLD.id
      AND archive_reason = 'deleted'
      AND archived_at > now() - interval '10 seconds'
  ) THEN
    RETURN OLD;
  END IF;

  IF TG_TABLE_NAME = 'reviews' THEN
    INSERT INTO public.moderation_archive (
      source_table, source_id, archive_reason, clinic_name, district, sender_alias,
      original_text, source_status, moderator_note, metadata, source_created_at
    ) VALUES (
      'reviews',
      OLD.id,
      'deleted',
      OLD.clinic_name,
      OLD.district,
      OLD.author_alias,
      COALESCE(OLD.experience_text, ''),
      OLD.status,
      OLD.moderation_note,
      jsonb_build_object(
        'pet_type', OLD.pet_type,
        'visit_period', OLD.visit_period,
        'is_24_7_visit', OLD.is_24_7_visit,
        'overall_score', OLD.overall_score
      ),
      OLD.created_at
    );
  ELSIF TG_TABLE_NAME = 'platform_feedback' THEN
    INSERT INTO public.moderation_archive (
      source_table, source_id, archive_reason, subject, sender_alias,
      original_text, source_status, moderator_note, metadata, source_created_at
    ) VALUES (
      'platform_feedback',
      OLD.id,
      'deleted',
      OLD.subject,
      OLD.sender_alias,
      COALESCE(OLD.message_text, ''),
      OLD.status,
      OLD.moderator_note,
      jsonb_build_object('feedback_type', OLD.feedback_type),
      OLD.created_at
    );
  ELSIF TG_TABLE_NAME = 'takedown_reports' THEN
    INSERT INTO public.moderation_archive (
      source_table, source_id, archive_reason, subject, sender_alias,
      original_text, source_status, moderator_note, metadata, source_created_at
    ) VALUES (
      'takedown_reports',
      OLD.id,
      'deleted',
      OLD.report_type,
      OLD.reporter_role,
      COALESCE(OLD.reason_text, ''),
      OLD.status,
      OLD.resolution_note,
      jsonb_build_object('review_id', OLD.review_id, 'contact_note', OLD.contact_note),
      OLD.created_at
    );
  ELSIF TG_TABLE_NAME = 'clinic_suggestions' THEN
    INSERT INTO public.moderation_archive (
      source_table, source_id, archive_reason, clinic_name, district,
      original_text, source_status, moderator_note, metadata, source_created_at
    ) VALUES (
      'clinic_suggestions',
      OLD.id,
      'deleted',
      OLD.name,
      OLD.district,
      COALESCE(NULLIF(trim(COALESCE(OLD.suggestion_note, '')), ''), OLD.name),
      OLD.status,
      OLD.moderation_note,
      jsonb_build_object('neighborhood', OLD.neighborhood, 'is_24_7', OLD.is_24_7),
      OLD.created_at
    );
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_archive_deleted_reviews ON public.reviews;
CREATE TRIGGER trg_archive_deleted_reviews
  BEFORE DELETE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.archive_deleted_message();

DROP TRIGGER IF EXISTS trg_archive_deleted_platform_feedback ON public.platform_feedback;
CREATE TRIGGER trg_archive_deleted_platform_feedback
  BEFORE DELETE ON public.platform_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.archive_deleted_message();

DROP TRIGGER IF EXISTS trg_archive_deleted_takedown_reports ON public.takedown_reports;
CREATE TRIGGER trg_archive_deleted_takedown_reports
  BEFORE DELETE ON public.takedown_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.archive_deleted_message();

DROP TRIGGER IF EXISTS trg_archive_deleted_clinic_suggestions ON public.clinic_suggestions;
CREATE TRIGGER trg_archive_deleted_clinic_suggestions
  BEFORE DELETE ON public.clinic_suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.archive_deleted_message();

-- Kurulum Notu:
-- Supabase Dashboard > Authentication > Users üzerinden bir moderatör hesabı oluşturduktan sonra
-- kullanıcının UUID değerini aşağıdaki komutu düzenleyip SQL Editor üzerinden ekleyin:
-- INSERT INTO public.moderators (user_id) VALUES ('<SUPABASE_AUTH_USER_UUID>');
