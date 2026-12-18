package com.gallerysearch.app.ocr

import com.google.common.truth.Truth.assertThat
import org.junit.Test

class PersianTextNormalizerTest {

    @Test
    fun `normalizes Arabic yeh and kaf and diacritics to standard Persian`() {
        val arabicVariant = "كارت به كارت بانك ملي - علي محمدي"
        val persianStandard = "کارت به کارت بانک ملی - علی محمدی"

        assertThat(PersianTextNormalizer.normalizeForSearch(arabicVariant))
            .isEqualTo(PersianTextNormalizer.normalizeForSearch(persianStandard))
    }

    @Test
    fun `normalizes Persian and Arabic-Indic numerals and expands comma-grouped amounts`() {
        val receiptOcr = "مبلغ: ۵۰۰,۰۰۰ ریال | شماره پیگیری: ١٢٣٤٥٦ | تاریخ ۱۴۰۳/۰۹/۲۸"
        val normalized = PersianTextNormalizer.normalizeForSearch(receiptOcr)

        assertThat(normalized).contains("500,000")
        assertThat(normalized).contains("500000")
        assertThat(normalized).contains("123456")
        assertThat(normalized).contains("1403/09/28")
    }

    @Test
    fun `folds ZWNJ so searching with or without space matches`() {
        val withZwnj = "همراه‌بانک ملت"
        val ftsDoc = PersianTextNormalizer.normalizeForSearch(withZwnj)
        val query = PersianTextNormalizer.buildFtsQuery("همراه بانک")

        assertThat(ftsDoc).contains("همراه بانک ملت")
        assertThat(query).isEqualTo("همراه* بانک*")
    }

    @Test
    fun `extracts highlighted snippet for Persian digits when queried with Western digits`() {
        val rawOcr = """
            رسید انتقال وجه شاپرک
            بانک مبدا: بانک ملت
            مبلغ تراکنش: ۵۰۰,۰۰۰ ریال
            به نام: سارا کریمی
            تاریخ: ۱۴۰۳/۰۸/۱۵
        """.trimIndent()

        val result = PersianTextNormalizer.extractHighlightedSnippet(
            rawOcrText = rawOcr,
            rawQuery = "500000"
        )

        assertThat(result.snippet).contains("۵۰۰,۰۰۰")
        assertThat(result.matchRanges).isNotEmpty()
        val matchedSubstring = result.snippet.substring(result.matchRanges.first())
        assertThat(matchedSubstring).isEqualTo("۵۰۰,۰۰۰")
    }

    @Test
    fun `extracts highlighted snippet for Persian name across Arabic yeh variant`() {
        val rawOcr = "تراکنش موفق به حساب علي رضائي در تاریخ 1403/09/10"
        val result = PersianTextNormalizer.extractHighlightedSnippet(
            rawOcrText = rawOcr,
            rawQuery = "علی"
        )

        assertThat(result.matchRanges).hasSize(1)
        assertThat(result.snippet.substring(result.matchRanges.first())).isEqualTo("علي")
    }
}
