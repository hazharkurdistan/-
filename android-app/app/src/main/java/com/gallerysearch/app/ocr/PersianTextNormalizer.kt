package com.gallerysearch.app.ocr

/**
 * Normalizes Persian/Farsi, Arabic-script, English, and mixed numeral strings
 * for fast, fault-tolerant offline FTS4 indexing and search highlighting.
 */
object PersianTextNormalizer {

    private val DIACRITICS_REGEX = Regex("[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")
    private val WHITESPACE_REGEX = Regex("\\s+")
    private val GROUPED_NUMBER_REGEX = Regex("(?<!\\d)\\d{1,3}(?:[,،٬\\s]\\d{3})+(?!\\d)")
    private val SEPARATOR_IN_NUMBER_REGEX = Regex("[,،٬\\s]")
    private val FTS_UNSAFE_CHARS_REGEX = Regex("[^\\p{L}\\p{N}\\s]")

    /**
     * Converts Persian (۰-۹) and Eastern Arabic-Indic (٠-٩) digits to ASCII (0-9),
     * folds Arabic variants (ي/ى -> ی, ك -> ک, ة -> ه, أ/إ/آ -> ا),
     * removes diacritics/tatweel, and normalizes ZWNJ (\u200C) to space for tokenization.
     */
    fun normalizeForSearch(input: String): String {
        if (input.isBlank()) return ""

        val cleaned = DIACRITICS_REGEX.replace(input, "")
        val sb = StringBuilder(cleaned.length)

        for (ch in cleaned) {
            sb.append(
                when (ch) {
                    // Persian digits ۰-۹
                    in '\u06F0'..'\u06F9' -> ('0'.code + (ch.code - '\u06F0'.code)).toChar()
                    // Arabic-Indic digits ٠-٩
                    in '\u0660'..'\u0669' -> ('0'.code + (ch.code - '\u0660'.code)).toChar()
                    // Arabic Yeh & Alef Maksura -> Persian Yeh
                    '\u064A', '\u0649', '\u0626' -> '\u06CC'
                    // Arabic Kaf -> Persian Kaf
                    '\u0643' -> '\u06A9'
                    // Teh Marbuta & Heh with Hamza -> Heh
                    '\u0629', '\u06C0' -> '\u0647'
                    // Alef variants -> Plain Alef for forgiving search
                    '\u0622', '\u0623', '\u0625' -> '\u0627'
                    // Waw with Hamza -> Waw
                    '\u0624' -> '\u0648'
                    // ZWNJ (نیم‌فاصله) -> space so "همراه‌بانک" matches both "همراه بانک" and "همراه‌بانک"
                    '\u200C', '\u200D', '\u200E', '\u200F' -> ' '
                    // Persian/Arabic commas & thousands separators -> standard comma
                    '\u060C', '\u066C' -> ','
                    // Persian decimal slash/separator
                    '\u066B' -> '.'
                    else -> ch.lowercaseChar()
                }
            )
        }

        val base = WHITESPACE_REGEX.replace(sb.toString(), " ").trim()

        // Append ungrouped numeric variants (e.g. "500,000" -> also emit "500000")
        // so searching "500000" or "۵۰۰۰۰۰" matches "۵۰۰,۰۰۰" in bank receipts.
        val expandedTokens = mutableListOf<String>()
        GROUPED_NUMBER_REGEX.findAll(base).forEach { match ->
            val compact = SEPARATOR_IN_NUMBER_REGEX.replace(match.value, "")
            if (compact.isNotEmpty() && compact != match.value) {
                expandedTokens.add(compact)
            }
        }

        return if (expandedTokens.isEmpty()) {
            base
        } else {
            "$base ${expandedTokens.distinct().joinToString(" ")}"
        }
    }

    /**
     * Builds a safe SQLite FTS4 MATCH expression from a user query.
     * Supports multi-word AND queries with prefix wildcard (`token*`),
     * e.g., "ملت 500000" -> "ملت* 500000*".
     */
    fun buildFtsQuery(rawQuery: String): String {
        val normalized = normalizeForSearch(rawQuery)
        if (normalized.isBlank()) return ""

        val tokens = FTS_UNSAFE_CHARS_REGEX
            .replace(normalized, " ")
            .split(WHITESPACE_REGEX)
            .filter { it.isNotBlank() }
            .distinct()

        return tokens.joinToString(" ") { "$it*" }
    }

    /**
     * Normalizes a query specifically for substring/LIKE fallback and snippet matching,
     * stripping numeric group commas when the query looks numeric.
     */
    fun extractSearchTerms(rawQuery: String): List<String> {
        val normalized = normalizeForSearch(rawQuery)
        if (normalized.isBlank()) return emptyList()

        return FTS_UNSAFE_CHARS_REGEX
            .replace(normalized, " ")
            .split(WHITESPACE_REGEX)
            .filter { it.isNotBlank() }
            .distinct()
    }

    data class HighlightedSnippet(
        val snippet: String,
        val matchRanges: List<IntRange>
    )

    /**
     * Finds the first matching region inside [rawOcrText] for [rawQuery] (matching across
     * Persian/Arabic variants, ZWNJ, and Persian/Western numerals) and returns a compact
     * snippet window plus exact character ranges in [snippet] to highlight in Compose.
     */
    fun extractHighlightedSnippet(
        rawOcrText: String,
        rawQuery: String,
        maxSnippetLength: Int = 140
    ): HighlightedSnippet {
        val compactRaw = rawOcrText.replace(Regex("[\\r\\n]+"), " • ").trim()
        if (compactRaw.isEmpty()) return HighlightedSnippet("", emptyList())

        val queryTerms = extractSearchTerms(rawQuery)
        if (queryTerms.isEmpty()) {
            val clipped = if (compactRaw.length > maxSnippetLength) {
                compactRaw.take(maxSnippetLength).trimEnd() + "…"
            } else {
                compactRaw
            }
            return HighlightedSnippet(clipped, emptyList())
        }

        // Build character-by-character index map from normalized chars (no expanded suffix) back to raw indices
        val (normChars, rawIndexMap) = buildNormalizedCharMap(compactRaw)
        val normString = String(normChars.toCharArray())

        // Also match comma-less numbers inside normString (e.g. "500,000" matches "500000")
        val allRangesInRaw = mutableListOf<IntRange>()
        for (term in queryTerms) {
            findTermRangesInRaw(normString, rawIndexMap, term, allRangesInRaw)
        }

        if (allRangesInRaw.isEmpty()) {
            val clipped = if (compactRaw.length > maxSnippetLength) {
                compactRaw.take(maxSnippetLength).trimEnd() + "…"
            } else {
                compactRaw
            }
            return HighlightedSnippet(clipped, emptyList())
        }

        val sortedRanges = mergeOverlappingRanges(allRangesInRaw)
        val firstMatch = sortedRanges.first()

        val halfWindow = (maxSnippetLength - (firstMatch.last - firstMatch.first + 1)).coerceAtLeast(24) / 2
        var windowStart = (firstMatch.first - halfWindow).coerceAtLeast(0)
        var windowEnd = (firstMatch.last + 1 + halfWindow).coerceAtMost(compactRaw.length)

        if (windowEnd - windowStart < maxSnippetLength && windowStart > 0) {
            windowStart = (windowEnd - maxSnippetLength).coerceAtLeast(0)
        }
        if (windowEnd - windowStart < maxSnippetLength && windowEnd < compactRaw.length) {
            windowEnd = (windowStart + maxSnippetLength).coerceAtMost(compactRaw.length)
        }

        // Snap cleanly to word boundaries where possible
        if (windowStart > 0) {
            val spaceAhead = compactRaw.indexOf(' ', windowStart)
            if (spaceAhead in windowStart until firstMatch.first && spaceAhead - windowStart < 14) {
                windowStart = spaceAhead + 1
            }
        }
        if (windowEnd < compactRaw.length) {
            val spaceBehind = compactRaw.lastIndexOf(' ', windowEnd)
            if (spaceBehind > firstMatch.last && windowEnd - spaceBehind < 14) {
                windowEnd = spaceBehind
            }
        }

        val prefix = if (windowStart > 0) "…" else ""
        val suffix = if (windowEnd < compactRaw.length) "…" else ""
        val snippetBody = compactRaw.substring(windowStart, windowEnd)
        val finalSnippet = "$prefix$snippetBody$suffix"
        val offset = prefix.length - windowStart

        val snippetRanges = sortedRanges.mapNotNull { range ->
            val clippedStart = maxOf(range.first, windowStart)
            val clippedEnd = minOf(range.last, windowEnd - 1)
            if (clippedStart <= clippedEnd) {
                (clippedStart + offset)..(clippedEnd + offset)
            } else {
                null
            }
        }

        return HighlightedSnippet(finalSnippet, snippetRanges)
    }

    private fun findTermRangesInRaw(
        normString: String,
        rawIndexMap: List<Int>,
        term: String,
        outRanges: MutableList<IntRange>
    ) {
        // Direct match in normalized string
        var searchIdx = 0
        while (searchIdx < normString.length) {
            val found = normString.indexOf(term, startIndex = searchIdx)
            if (found < 0) break
            val rawStart = rawIndexMap[found]
            val rawEnd = rawIndexMap[(found + term.length - 1).coerceAtMost(rawIndexMap.lastIndex)]
            outRanges.add(rawStart..rawEnd)
            searchIdx = found + term.length
        }

        // If term is purely digits (e.g. "500000"), also allow comma/separator between digits in normString
        if (term.all { it.isDigit() } && term.length >= 4) {
            val regexPattern = term.toCharArray().joinToString("[,\\s]*") { Regex.escape(it.toString()) }
            Regex(regexPattern).findAll(normString).forEach { match ->
                val rawStart = rawIndexMap[match.range.first]
                val rawEnd = rawIndexMap[match.range.last]
                outRanges.add(rawStart..rawEnd)
            }
        }
    }

    private fun buildNormalizedCharMap(raw: String): Pair<List<Char>, List<Int>> {
        val normChars = ArrayList<Char>(raw.length)
        val indexMap = ArrayList<Int>(raw.length)

        for (i in raw.indices) {
            val ch = raw[i]
            if (DIACRITICS_REGEX.matches(ch.toString())) continue
            val mapped = when (ch) {
                in '\u06F0'..'\u06F9' -> ('0'.code + (ch.code - '\u06F0'.code)).toChar()
                in '\u0660'..'\u0669' -> ('0'.code + (ch.code - '\u0660'.code)).toChar()
                '\u064A', '\u0649', '\u0626' -> '\u06CC'
                '\u0643' -> '\u06A9'
                '\u0629', '\u06C0' -> '\u0647'
                '\u0622', '\u0623', '\u0625' -> '\u0627'
                '\u0624' -> '\u0648'
                '\u200C', '\u200D', '\u200E', '\u200F' -> ' '
                '\u060C', '\u066C' -> ','
                '\u066B' -> '.'
                else -> ch.lowercaseChar()
            }
            normChars.add(mapped)
            indexMap.add(i)
        }
        return normChars to indexMap
    }

    private fun mergeOverlappingRanges(ranges: List<IntRange>): List<IntRange> {
        if (ranges.isEmpty()) return emptyList()
        val sorted = ranges.sortedBy { it.first }
        val merged = mutableListOf(sorted.first())
        for (i in 1 until sorted.size) {
            val last = merged.last()
            val cur = sorted[i]
            if (cur.first <= last.last + 1) {
                merged[merged.lastIndex] = last.first..maxOf(last.last, cur.last)
            } else {
                merged.add(cur)
            }
        }
        return merged
    }
}
