#!/usr/bin/env python3
"""Live, credential-free smoke test for both supported Argos translation directions."""
from pathlib import Path
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
from translate_source_transcript import (  # noqa: E402
    install_translation_model,
    translate_dialogue_segments,
)

CASES = (
    ("ar", "en", "مرحبا، كيف حالك اليوم؟"),
    ("en", "ar", "Hello, how are you today?"),
)


def main():
    for source, target, sentence in CASES:
        print(f"ARGOS_MODEL_CHECK {source}->{target}", flush=True)
        translator = install_translation_model(source, target)
        segments = [{
            "speakerId": "speaker_1",
            "startSeconds": 1.25,
            "endSeconds": 3.75,
            "text": sentence,
            "segmentIndex": 0,
        }]
        result = translate_dialogue_segments(translator, segments)
        translated = result[0]["translatedText"]
        assert translated and translated.strip(), f"EMPTY_TRANSLATION_{source}_{target}"
        assert result[0]["speakerId"] == segments[0]["speakerId"], "SPEAKER_ID_CHANGED"
        assert result[0]["startSeconds"] == segments[0]["startSeconds"], "START_TIME_CHANGED"
        assert result[0]["endSeconds"] == segments[0]["endSeconds"], "END_TIME_CHANGED"
        assert result[0]["segmentIndex"] == segments[0]["segmentIndex"], "SEGMENT_INDEX_CHANGED"
        assert translated.strip() != sentence.strip(), f"UNTRANSLATED_TEXT_{source}_{target}"
        print(f"ARGOS_TRANSLATION_OK {source}->{target}: {translated}", flush=True)
    print("ARGOS_BIDIRECTIONAL_SMOKE_TEST_PASSED", flush=True)


if __name__ == "__main__":
    main()
