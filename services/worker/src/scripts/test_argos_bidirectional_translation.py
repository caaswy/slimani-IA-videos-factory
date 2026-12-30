#!/usr/bin/env python3
"""Deterministic contract smoke test for both supported translation directions."""
from pathlib import Path
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from translate_source_transcript import (  # noqa: E402
    normalize_language_code,
    protect_place_names,
    restore_place_names,
    normalize_arabic_place_name_output,
    translate_dialogue_segments,
)

CASES = (
    ("ar", "en", "مرحبا، كيف حالك اليوم؟"),
    ("en", "ar", "Hello, how are you today?"),
)


def main():
    aliases = {
        "English": "en",
        "en": "en",
        "Modern Standard Arabic": "ar",
        "Arabic": "ar",
        "ar": "ar",
        "العربية الفصحى": "ar",
    }
    for label, expected in aliases.items():
        assert normalize_language_code(label) == expected, f"LANGUAGE_ALIAS_FAILED_{label}"
    print("LANGUAGE_LABEL_NORMALIZATION_PASSED", flush=True)

    protected_text, protected = protect_place_names(
        "Visit Tower Bridge, The Shard, Borough Market and Piccadilly Circus."
    )
    assert len(protected) == 4, "LONDON_GLOSSARY_MATCH_COUNT_FAILED"
    assert "Tower Bridge" not in protected_text, "TOWER_BRIDGE_NOT_PROTECTED"
    restored = restore_place_names(protected_text, protected)
    for expected_name in ("جسر البرج", "ذا شارد", "سوق بورو", "سيرك بيكاديللي"):
        assert expected_name in restored, f"PLACE_NAME_RESTORE_FAILED_{expected_name}"
    print("LONDON_PLACE_NAME_GLOSSARY_PASSED", flush=True)

    try:
        restore_place_names("Translator dropped the token.", {"ZXQSLIMANI000QXZ": "جسر البرج"})
        raise AssertionError("DROPPED_PLACE_NAME_TOKEN_WAS_ACCEPTED")
    except RuntimeError as error:
        assert str(error) == "TRANSLATION_PLACE_NAME_TOKEN_LOST"
    print("PLACE_NAME_TOKEN_INTEGRITY_PASSED", flush=True)

    observed_bad_names = {
        "صحيفة الجارديان السفر": "غارديان ترافل",
        "لندن جسر البرج": "جسر البرج",
        "سوق بارا": "سوق بورو",
        "سوق الرصاص والقاعة": "سوق ليدنهول",
        "ساحة تريفالجار": "ميدان ترافالغار",
        "حديقة العهد": "حدائق اليوبيل",
        "سيرك بيكارديلي": "سيرك بيكاديللي",
        "نهر تيمس كروبس": "رحلات نهر التايمز",
        "وسط مدينة لندن": "وسط لندن",
    }
    for incorrect, canonical in observed_bad_names.items():
        assert normalize_arabic_place_name_output(incorrect) == canonical, (
            f"ARABIC_PLACE_NAME_OUTPUT_FIX_FAILED_{incorrect}"
        )
    assert normalize_arabic_place_name_output("شارع الكنيسة") == "شارع الكنيسة", (
        "AMBIGUOUS_PLACE_NAME_WAS_GUESSED"
    )
    print("OBSERVED_LONDON_PLACE_NAME_QA_FIXES_PASSED", flush=True)

    class FakeTranslator:
        def translate(self, text):
            return "Translated: " + text

    # A source-analysis segment may legitimately have no speaker assignment
    # when diarization is unavailable or ambiguous. Translation must retain
    # null and must not invent a speaker identity.
    unknown_speaker_segment = {
        "speakerId": None,
        "speakerType": "unknown",
        "reviewRequired": True,
        "startSeconds": 0.5,
        "endSeconds": 2.0,
        "text": "A short source sentence.",
        "segmentIndex": 1,
    }
    from unittest.mock import patch
    with patch("translate_source_transcript.translate_chunk_with_retry", return_value="ترجمة تجريبية"):
        unknown_result = translate_dialogue_segments("en", "ar", [unknown_speaker_segment])[0]
    assert unknown_result["speakerId"] is None, "UNKNOWN_SPEAKER_ID_WAS_CHANGED"
    assert unknown_result["startSeconds"] == 0.5, "UNKNOWN_SPEAKER_START_CHANGED"
    assert unknown_result["endSeconds"] == 2.0, "UNKNOWN_SPEAKER_END_CHANGED"
    assert unknown_result["translatedText"], "UNKNOWN_SPEAKER_TRANSLATION_EMPTY"
    print("UNKNOWN_SPEAKER_SEGMENT_CONTRACT_PASSED", flush=True)

    for source, target, sentence in CASES:
        print(f"TRANSLATION_CONTRACT_CHECK {source}->{target}", flush=True)
        segments = [{
            "speakerId": "speaker_1",
            "startSeconds": 1.25,
            "endSeconds": 3.75,
            "text": sentence,
            "segmentIndex": 0,
        }]
        # Keep CI deterministic: verify the translation contract without calling
        # Google's rate-limited public endpoint. Live provider checks are separate.
        with patch(
            "translate_source_transcript.translate_chunk_with_retry",
            return_value=f"Mock translation {source}->{target}",
        ) as translate_mock:
            result = translate_dialogue_segments(source, target, segments)
        translate_mock.assert_called_once()
        translated = result[0]["translatedText"]
        assert translated and translated.strip(), f"EMPTY_TRANSLATION_{source}_{target}"
        assert result[0]["speakerId"] == segments[0]["speakerId"], "SPEAKER_ID_CHANGED"
        assert result[0]["startSeconds"] == segments[0]["startSeconds"], "START_TIME_CHANGED"
        assert result[0]["endSeconds"] == segments[0]["endSeconds"], "END_TIME_CHANGED"
        assert result[0]["segmentIndex"] == segments[0]["segmentIndex"], "SEGMENT_INDEX_CHANGED"
        assert translated.strip() != sentence.strip(), f"UNTRANSLATED_TEXT_{source}_{target}"
        print(f"TRANSLATION_CONTRACT_OK {source}->{target}: {translated}", flush=True)
    print("BIDIRECTIONAL_TRANSLATION_CONTRACT_PASSED", flush=True)


if __name__ == "__main__":
    main()
