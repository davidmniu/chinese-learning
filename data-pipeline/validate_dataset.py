#!/usr/bin/env python3
"""Validate generated public/data/characters.json against CharacterCard schema."""

from __future__ import annotations

import json
import re
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent.parent / "public" / "data" / "characters.json"
NUMBER_TONE_RE = re.compile(r"[1-5]")


def main() -> None:
    with open(DATA_PATH, encoding="utf-8") as f:
        cards = json.load(f)

    assert isinstance(cards, list), "Root must be a JSON array"
    assert len(cards) == 1500, f"Expected 1500 cards, found {len(cards)}"

    seen_ids: set[str] = set()
    seen_chars: set[str] = set()

    for idx, card in enumerate(cards, start=1):
        cid = card["id"]
        ch = card["char"]
        assert cid not in seen_ids, f"Duplicate id: {cid}"
        assert ch not in seen_chars, f"Duplicate char: {ch}"
        seen_ids.add(cid)
        seen_chars.add(ch)

        assert card["frequency_rank"] == idx, f"Rank mismatch at {cid}: {card['frequency_rank']}"
        assert len(ch) == 1 and "\u4e00" <= ch <= "\u9fff", f"Invalid hanzi char: {ch}"
        assert isinstance(card["pinyin"], list) and len(card["pinyin"]) >= 1, f"Missing pinyin for {cid}"
        assert isinstance(card.get("char_gloss"), str) and card["char_gloss"], f"Missing char_gloss for {cid}"

        pw = card["primary_word"]
        assert len(pw["hanzi"]) == 2, f"Primary word must be 2 chars for {cid}: {pw['hanzi']}"
        assert ch in pw["hanzi"], f"Target char {ch} missing from primary word {pw['hanzi']}"
        assert pw["pinyin"] and not NUMBER_TONE_RE.search(pw["pinyin"]), f"Bad pinyin format: {pw['pinyin']}"
        assert pw["english_gloss"], f"Empty gloss for {cid}"

        wb = card.get("word_bank")
        assert isinstance(wb, list) and len(wb) >= 1, f"Missing word_bank for {cid}"
        assert wb[0] == pw, f"word_bank[0] must match primary_word for {cid}"
        for w in wb:
            assert len(w["hanzi"]) == 2 and ch in w["hanzi"], f"Invalid word_bank entry {w} for {cid}"
            assert w["pinyin"] and not NUMBER_TONE_RE.search(w["pinyin"]), f"Bad word_bank pinyin: {w['pinyin']}"
            assert w["english_gloss"], f"Empty word_bank gloss for {cid}"

        readings = card.get("readings")
        assert isinstance(readings, list) and len(readings) >= 1, f"Missing readings for {cid}"
        assert [rg["pinyin"] for rg in readings] == card["pinyin"], f"pinyin mismatch with readings for {cid}"
        for rg in readings:
            assert rg["pinyin"] and not NUMBER_TONE_RE.search(rg["pinyin"]), f"Bad reading pinyin: {rg}"
            assert isinstance(rg["words"], list) and len(rg["words"]) >= 1, f"Missing examples for reading {rg} on {cid}"
            for w in rg["words"]:
                assert len(w["hanzi"]) == 2 and ch in w["hanzi"], f"Invalid reading example {w} for {cid}"

        for sw in card["secondary_words"]:
            assert len(sw["hanzi"]) == 2 and ch in sw["hanzi"], f"Invalid secondary word {sw} for {cid}"
            assert sw["pinyin"] and not NUMBER_TONE_RE.search(sw["pinyin"]), f"Bad secondary pinyin: {sw['pinyin']}"
            assert sw["english_gloss"], f"Empty secondary gloss for {cid}"

        for cf in card["confusables"]:
            assert len(cf["char"]) == 1 and cf["char"] != ch, f"Invalid confusable {cf} for {cid}"
            assert cf["word"] and cf["pinyin"] and cf["distinction"], f"Incomplete confusable {cf} for {cid}"

        comp = card["components"]
        assert comp["radical"] and comp["phonetic_hint"], f"Missing components for {cid}"

    print(f"Validation passed: {len(cards)} cards, 0 schema errors, 0 orphan cards.")


if __name__ == "__main__":
    main()
