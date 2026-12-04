#!/usr/bin/env python3
"""Build the top-1,500 Simplified Mandarin CharacterCard seed dataset.

Sources (expected in data-pipeline/raw/):
  - subtlex_chr.txt: SUBTLEX-CH character frequency table
  - subtlex_wf.xlsx: SUBTLEX-CH word frequency table
  - cedict.txt.gz: CC-CEDICT dictionary
  - makemeahanzi.txt: Make Me a Hanzi character decomposition & etymology
"""

from __future__ import annotations

import gzip
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

RAW_DIR = Path(__file__).resolve().parent / "raw"
OUT_PATH = Path(__file__).resolve().parent.parent / "public" / "data" / "characters.json"
TARGET_COUNT = 1500

# High-frequency homograph compounds where alphabetical CC-CEDICT order picks a rarer reading
PREFERRED_COMPOUND_READINGS: dict[str, str] = {
    "重点": "zhòng diǎn",
    "便宜": "pián yi",
    "东西": "dōng xi",
    "地道": "dì dao",
    "大夫": "dài fu",
    "精神": "jīng shen",
    "实在": "shí zài",
    "兄弟": "xiōng dì",
    "结果": "jié guǒ",
    "方便": "fāng biàn",
    "好看": "hǎo kàn",
    "大人": "dà ren",
    "多少": "duō shao",
    "时候": "shí hou",
    "明白": "míng bai",
    "朋友": "péng you",
    "事情": "shì qing",
    "喜欢": "xǐ huan",
    "知道": "zhī dào",
}

# Characters from subtitle corpora that are pure vocal interjections, slurs, or
# mainly appear in foreign transliterations without natural everyday compounds.
EXCLUDED_CHARS = {
    "嗯", "哦", "噢", "嗨", "呃", "喔", "嘿", "呀", "哇", "哎", "唉", "喂",
    "呵", "哈", "哒", "嘟", "啪", "砰", "轰",
    "婊", "弗", "翰", "琳", "鲍", "矶", "蒂", "妮", "娜", "莎", "玛", "莉",
    "斯", "克", "尔", "德", "特", "曼", "顿", "森", "伦", "罗", "伊", "娃",
}

# Wait: some chars like 斯/克/尔/德/特/罗/伊 ARE important in real words
# (比如 觉得, 特别, 德国, 谢谢, 可是, 可以, 意思, 东西? No, 意思 doesn't use 斯).
# Let's ONLY exclude chars that genuinely lack good non-proper-noun compounds!
EXCLUDED_CHARS = {
    "嗯", "哦", "噢", "嗨", "呃", "喔", "嘿", "哎", "唉", "哇", "哒",
    "婊", "弗", "翰", "琳", "鲍", "矶", "妮", "娜", "莎", "玛", "莉",
}

# High-frequency everyday compounds for particles/function words that tokenizers
# often split into single characters in SUBTLEX-CH-WF.
CURATED_WORDS: dict[str, list[tuple[str, str, str]]] = {
    "的": [("好的", "hǎo de", "okay / good"), ("我的", "wǒ de", "my / mine"), ("真的", "zhēn de", "really")],
    "我": [("我们", "wǒ men", "we / us"), ("我的", "wǒ de", "my / mine"), ("自我", "zì wǒ", "self")],
    "你": [("你们", "nǐ men", "you (plural)"), ("你好", "nǐ hǎo", "hello"), ("你的", "nǐ de", "your")],
    "是": [("不是", "bú shì", "is not"), ("可是", "kě shì", "but"), ("就是", "jiù shì", "exactly / just")],
    "了": [("好了", "hǎo le", "ready / done"), ("来了", "lái le", "arrived"), ("了解", "liǎo jiě", "understand")],
    "不": [("不要", "bú yào", "do not want"), ("不错", "bú cuò", "not bad"), ("不是", "bú shì", "is not")],
    "在": [("现在", "xiàn zài", "now"), ("在家", "zài jiā", "at home"), ("存在", "cún zài", "exist")],
    "有": [("没有", "méi yǒu", "do not have"), ("有用", "yǒu yòng", "useful"), ("有些", "yǒu xiē", "some")],
    "很": [("很好", "hěn hǎo", "very good"), ("很多", "hěn duō", "many / a lot"), ("很大", "hěn dà", "very big")],
    "吗": [("好吗", "hǎo ma", "is that okay?"), ("是吗", "shì ma", "is that so?"), ("对吗", "duì ma", "is that right?")],
    "您": [("您好", "nín hǎo", "hello (polite)"), ("您的", "nín de", "your (polite)"), ("您请", "nín qǐng", "please (polite)")],
    "又": [("又是", "yòu shì", "once again is"), ("又名", "yòu míng", "also known as"), ("又称", "yòu chēng", "also called")],
    "她": [("她们", "tā men", "they / them (female)"), ("她的", "tā de", "her / hers")],
    "他": [("他们", "tā men", "they / them"), ("他的", "tā de", "his")],
    "它": [("它们", "tā men", "they / them (things)"), ("它的", "tā de", "its")],
    "啦": [("好啦", "hǎo la", "all right / okay then"), ("走啦", "zǒu la", "heading off now")],
    "吧": [("好吧", "hǎo ba", "all right / fine"), ("走吧", "zǒu ba", "let's go")],
    "呢": [("你呢", "nǐ ne", "how about you?")],
    "嘛": [("干嘛", "gàn má", "what are you doing? / why?")],
    "咱": [("咱们", "zán men", "we / us (inclusive)"), ("咱俩", "zán liǎ", "the two of us")],
    "啥": [("为啥", "wèi shá", "why (colloquial)"), ("干啥", "gàn shá", "doing what?")],
    "谁": [("是谁", "shì shuí", "who is it?"), ("谁知", "shuí zhī", "who knows")],
    "哪": [("哪里", "nǎ lǐ", "where"), ("哪个", "nǎ gè", "which one")],
    "那": [("那里", "nà lǐ", "there"), ("那个", "nà gè", "that one")],
    "这": [("这里", "zhè lǐ", "here"), ("这个", "zhè gè", "this one")],
    "视": [("电视", "diàn shì", "television"), ("视力", "shì lì", "vision / eyesight"), ("重视", "zhòng shì", "value / take seriously")],
    "喜": [("喜欢", "xǐ huan", "like"), ("惊喜", "jīng xǐ", "pleasant surprise"), ("喜庆", "xǐ qìng", "festive")],
}

# Curated classic lookalike/confusable groups (highest pedagogical value)
CURATED_CONFUSABLES: list[tuple[list[str], str]] = [
    (["是", "事", "市"], "是 starts with 日; 事 has one top horizontal stroke; 市 has 亠 + 巾"),
    (["有", "友"], "有 has 月 at the bottom; 友 has 又 at the bottom"),
    (["们", "门"], "们 adds 亻 (person) on the left of 门 for plural pronouns"),
    (["视", "规"], "视 has 礻 (altar/sight) on the left; 规 has 夫 on the left"),
    (["己", "已", "巳"], "己 is open on the left; 已 is half-closed; 巳 is fully closed"),
    (["拔", "拨"], "拔 has 犮 on the right (pull); 拨 has 发 on the right (dial/push)"),
    (["买", "卖"], "卖 has 十 on top (sell); 买 has no 十 on top (buy)"),
    (["渴", "喝"], "渴 has 氵 (water) for thirsty; 喝 has 口 (mouth) for drink"),
    (["人", "入", "八"], "人 starts with left stroke on top; 入 tilts right over left; 八 is separated"),
    (["大", "太", "天", "夫"], "大 is base; 太 adds a bottom dot; 天 adds top bar; 夫 pokes vertical stroke above"),
    (["日", "目", "白", "百"], "日 has one inner bar; 目 has two; 白 adds a top tick; 百 adds top horizontal bar"),
    (["左", "右", "在"], "左 contains 工; 右 contains 口; 在 has 丨 + 土"),
    (["作", "昨"], "作 has 亻 (person) on the left; 昨 has 日 (sun/day) on the left"),
    (["话", "活"], "话 has 讠 (speech) on the left; 活 has 氵 (water) on the left"),
    (["妈", "吗"], "妈 has 女 (woman) on the left; 吗 has 口 (mouth) on the left"),
    (["问", "间", "闻"], "问 has 口 inside 门; 间 has 日 inside 门; 闻 has 耳 inside 门"),
    (["冷", "怜"], "冷 has 冫 (ice) on the left; 怜 has 忄 (heart) on the left"),
    (["钱", "浅"], "钱 has 钅 (metal) on the left; 浅 has 氵 (water) on the left"),
    (["跑", "抱"], "跑 has 足 (foot) on the left; 抱 has 扌 (hand) on the left"),
    (["坐", "座"], "坐 is verb 'sit'; 座 wraps 广 around 坐 for noun 'seat'"),
    (["忙", "忘"], "忙 puts 忄 on the left of 亡; 忘 puts 心 underneath 亡"),
    (["真", "直"], "直 has an L-frame wrapping the bottom; 真 has a flat bar + two legs"),
    (["师", "帅"], "师 has a top horizontal stroke over 巾; 帅 has no top stroke"),
    (["千", "干", "于"], "千 has a slanted top stroke; 干 is flat on top; 于 hooks at bottom"),
    (["未", "末"], "未 has shorter top bar than bottom; 末 has longer top bar than bottom"),
    (["土", "士"], "土 has longer bottom bar; 士 has longer top bar"),
    (["牛", "午"], "牛 vertical stroke pokes above the top bar; 午 stops at the top bar"),
    (["由", "甲", "申"], "由 pokes out top; 甲 pokes out bottom; 申 pokes out both top and bottom"),
    (["往", "住"], "往 has 彳 (double-person) on the left; 住 has 亻 on the left"),
    (["请", "清", "情", "晴", "睛"], "Shared phonetic 青: 请(讠) invite, 清(氵) clear, 情(忄) emotion, 晴(日) sunny, 睛(目) eye"),
    (["辨", "辩", "瓣"], "Middle distinguishes them: 辨 has 刂, 辩 has 讠 (speech), 瓣 has 瓜 (petal/melon)"),
    (["候", "侯"], "候 has an extra vertical stroke inside after 亻; 侯 does not"),
    (["拆", "折"], "拆 has a dot inside 斥; 折 has 斤 without the dot"),
    (["幸", "辛"], "幸 starts with 土 on top; 辛 starts with 立 on top"),
    (["即", "既"], "Left side differs: 即 has 艮-like top without 旡; 既 has 旡 on the right"),
    (["代", "伐"], "代 has 弋 without撇; 伐 has 戈 with a diagonal slash"),
    (["低", "底"], "低 has 亻 on the left; 底 wraps 广 over 氐"),
    (["休", "体"], "休 has 木 (wood/tree) on the right; 体 has 本 (extra bottom bar)"),
    (["找", "我"], "找 has 扌 (hand) on the left; 我 starts with ㇒ at top-left"),
    (["错", "借"], "错 has 钅 on the left; 借 has 亻 on the left"),
    (["陪", "部"], "陪 has 阝 on the left; 部 has 阝 on the right"),
    (["跳", "挑"], "跳 has 足 (foot) on the left; 挑 has 扌 (hand) on the left"),
    (["厉", "历"], "厉 has 万 inside 厂; 历 has 力 inside 厂"),
    (["免", "兔"], "兔 adds a dot on the bottom-right leg (rabbit's tail); 免 has no dot"),
    (["刀", "力"], "力 extends its top stroke above the corner; 刀 does not"),
    (["小", "少"], "少 adds a long diagonal stroke underneath 小"),
    (["了", "子"], "子 has a horizontal crossbar; 了 has no crossbar"),
    (["用", "月"], "用 has a vertical center stroke through the middle; 月 does not"),
    (["毛", "手"], "毛 bends rightward at the bottom; 手 hooks leftward"),
    (["东", "车"], "东 has two bottom dots and no closed box; 车 has a horizontal crossbar"),
    (["西", "四"], "西 has a top horizontal bar above the frame; 四 does not"),
    (["云", "去"], "云 has 二 on top; 去 has 土 on top"),
    (["鸟", "乌"], "鸟 has a dot eye inside; 乌 (crow/black) has no eye dot"),
    (["令", "今"], "令 has a dot and 卩 at bottom; 今 ends with 乛"),
    (["茶", "菜"], "Both start with 艹; 茶 has 人+木 underneath, 菜 has 采 underneath"),
    (["近", "听"], "近 uses 辶 (movement); 听 uses 口 (mouth)"),
    (["块", "快"], "块 has 土 (earth/piece) on the left; 快 has 忄 (heart/fast)"),
    (["饮", "饭"], "饮 has 欠 on the right; 饭 has 反 on the right"),
    (["外", "处"], "外 has 夕+卜; 处 has 夂+卜"),
    (["只", "兄"], "只 has 八 at the bottom; 兄 has 儿 at the bottom"),
    (["贝", "见"], "贝 has a closed top box with 人 inside; 见 has 儿 extending out"),
    (["支", "友", "反"], "支 has 十+又; 友 has 𠂇+又; 反 has 厂+又"),
    (["瓜", "爪"], "瓜 has an inner vertical stroke + dot; 爪 has no enclosed inner dot"),
    (["喝", "唱"], "Both have 口 on the left; 喝 has 曷 on the right, 唱 has 昌"),
    (["陪", "倍"], "陪 has 阝 on the left; 倍 has 亻 on the left"),
    (["级", "极", "吸"], "Shared phonetic 及: 级(纟) level, 极(木) extreme, 吸(口) inhale"),
    (["跟", "很", "银", "眼"], "Shared phonetic 艮: 跟(足), 很(彳), 银(钅), 眼(目)"),
    (["抱", "饱", "跑", "泡"], "Shared phonetic 包: 抱(扌), 饱(饣), 跑(足), 泡(氵)"),
    (["洋", "样", "养"], "洋 has 氵+羊; 样 has 木+羊; 养 puts 羊 over 介"),
    (["被", "破"], "被 has 衤+皮; 破 has 石+皮"),
    (["诚", "城", "成"], "诚 has 讠+成; 城 has 土+成"),
    (["防", "房", "放", "访"], "Shared phonetic 方: 防(阝), 房(户), 放(攵), 访(讠)"),
    (["科", "料"], "科 has 禾+斗; 料 has 米+斗"),
    (["校", "较", "效"], "Shared phonetic 交: 校(木), 较(车), 效(攵)"),
    (["刚", "钢"], "刚 has 冈+刂; 钢 adds 钅 on the left"),
    (["经", "轻"], "经 has 纟 on the left; 轻 has 车 on the left"),
    (["纪", "记"], "纪 has 纟 on the left; 记 has 讠 on the left"),
    (["线", "浅", "钱"], "Shared 戋: 线(纟), 浅(氵), 钱(钅)"),
    (["值", "植", "置"], "Shared 直: 值(亻), 植(木), 置(罒)"),
    (["检", "验", "脸"], "Shared 佥: 检(木), 验(马), 脸(月)"),
]

TONE_MARKS = {
    "a": "āáǎà",
    "e": "ēéěè",
    "i": "īíǐì",
    "o": "ōóǒò",
    "u": "ūúǔù",
    "ü": "ǖǘǚǜ",
}


def numbered_syllable_to_diacritic(syl: str) -> str:
    """Convert a single CC-CEDICT syllable like 'dian4' or 'nu:3' to 'diàn' or 'nǚ'."""
    if not syl:
        return syl
    syl_clean = syl.replace("u:", "ü").replace("v", "ü")
    m = re.match(r"^([A-Za-züÜ]+)([1-5])$", syl_clean)
    if not m:
        return syl_clean.lower()
    base, tone_str = m.groups()
    base_lower = base.lower()
    tone = int(tone_str)
    if tone == 5:
        return base_lower

    # Rule 1: a or e takes the tone mark
    for target in ("a", "e"):
        if target in base_lower:
            return base_lower.replace(target, TONE_MARKS[target][tone - 1], 1)
    # Rule 2: 'ou' takes mark on 'o'
    if "ou" in base_lower:
        return base_lower.replace("o", TONE_MARKS["o"][tone - 1], 1)
    # Rule 3: last vowel takes the tone mark
    for idx in range(len(base_lower) - 1, -1, -1):
        ch = base_lower[idx]
        if ch in TONE_MARKS:
            return base_lower[:idx] + TONE_MARKS[ch][tone - 1] + base_lower[idx + 1 :]
    return base_lower


def numbered_pinyin_to_diacritic(pinyin: str) -> str:
    parts = pinyin.strip().split()
    return " ".join(numbered_syllable_to_diacritic(p) for p in parts)


def clean_gloss(raw_defs: list[str]) -> str:
    """Pick a concise, learner-friendly English gloss from CC-CEDICT senses."""
    candidates: list[str] = []
    for d in raw_defs:
        d = d.strip()
        if not d:
            continue
        if d.startswith(("CL:", "surname ", "variant of ", "old variant of ", "see ", "abbr. for ")):
            continue
        # Strip CC-CEDICT inline classifier notes, pinyin brackets, and Taiwan notes
        cleaned = re.sub(r"\s*\(CL:[^)]*\)", "", d)
        cleaned = re.sub(r"\s*\([^)]*Taiwan[^)]*\)", "", cleaned)
        cleaned = re.sub(r"\s*\[[^\]]+\]", "", cleaned)
        cleaned = re.sub(r"[\u4e00-\u9fff]+\|([\u4e00-\u9fff]+)", r"\1", cleaned)
        cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" ;,")
        if cleaned:
            candidates.append(cleaned)
    if not candidates:
        candidates = [d.strip() for d in raw_defs if d.strip() and not d.startswith("CL:")]
    if not candidates:
        return "expression"
    chosen = candidates[0]
    if len(chosen) > 52 and ";" in chosen:
        chosen = chosen.split(";")[0].strip()
    if len(chosen) > 64:
        chosen = chosen[:61].rstrip() + "..."
    return chosen


def is_clean_cedict_entry(pinyin: str, defs: list[str]) -> bool:
    """Reject pure proper nouns, archaic variants, technical jargon, or offensive slang."""
    joined = " / ".join(defs).lower()
    if any(
        bad in joined
        for bad in (
            "(slang)",
            "bitch",
            "prostitute",
            "vulgar",
            "(onom.)",
            "archaic variant",
            "unofficial variant",
            "used in place names",
            "(chemistry)",
            "(biochem)",
            "(physics)",
            "(botany)",
            "(zoology)",
            "(mineralogy)",
            "japanese ",
            "korean ",
            "person name",
            "city in ",
            "county in ",
            "district in ",
            "province in ",
            "(name)",
        )
    ):
        return False
    # Reject entries that ONLY define a surname or proper noun (capitalized first letter)
    first_non_cl = next((d for d in defs if d and not d.startswith("CL:")), "")
    if first_non_cl.startswith(("surname ", "abbr. for ", "variant of ", "old variant of ")):
        return False
    if pinyin and pinyin[0].isupper() and not any(
        kw in joined for kw in ("china", "chinese", "america", "english", "beijing", "shanghai")
    ):
        return False
    return True


def load_makemeahanzi() -> dict[str, dict]:
    data: dict[str, dict] = {}
    with open(RAW_DIR / "makemeahanzi.txt", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            ch = row.get("character", "")
            if len(ch) == 1 and "\u4e00" <= ch <= "\u9fff":
                data[ch] = row
    return data


def load_cedict() -> tuple[dict[str, list[tuple[str, str, bool, int]]], dict[str, list[str]], dict[str, str]]:
    """Return (2-char simplified words -> [(py, gloss, is_clean, sense_count)], 1-char pinyins, 1-char gloss)."""
    words_2char: dict[str, list[tuple[str, str, bool, int]]] = {}
    char_pinyins: dict[str, list[str]] = {}
    char_gloss_fallback: dict[str, str] = {}
    line_re = re.compile(r"^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+/(.+)/$")

    with gzip.open(RAW_DIR / "cedict.txt.gz", "rt", encoding="utf-8") as f:
        for line in f:
            if line.startswith("#"):
                continue
            m = line_re.match(line.strip())
            if not m:
                continue
            _, simp, raw_py, raw_defs_str = m.groups()
            defs = [d for d in raw_defs_str.split("/") if d]
            diacritic_py = numbered_pinyin_to_diacritic(raw_py)

            if len(simp) == 1 and "\u4e00" <= simp <= "\u9fff":
                if is_clean_cedict_entry(raw_py, defs):
                    lst = char_pinyins.setdefault(simp, [])
                    if diacritic_py not in lst:
                        lst.append(diacritic_py)
                    if simp not in char_gloss_fallback:
                        char_gloss_fallback[simp] = clean_gloss(defs)
            elif len(simp) == 2 and all("\u4e00" <= c <= "\u9fff" for c in simp):
                clean_flag = is_clean_cedict_entry(raw_py, defs)
                gloss = clean_gloss(defs)
                sense_count = sum(1 for d in defs if d and not d.startswith("CL:"))
                words_2char.setdefault(simp, []).append((diacritic_py, gloss, clean_flag, sense_count))

    return words_2char, char_pinyins, char_gloss_fallback


def load_subtlex_wf() -> dict[str, tuple[int, int]]:
    """Parse SUBTLEX-CH-WF.xlsx -> {word: (wcount, cd)}."""
    wf: dict[str, tuple[int, int]] = {}
    with zipfile.ZipFile(RAW_DIR / "subtlex_wf.xlsx") as z:
        sroot = ET.fromstring(z.read("xl/sharedStrings.xml"))
        sns = {"s": sroot.tag.split("}")[0].strip("{")}
        strings = [
            "".join(t.text or "" for t in si.findall(".//s:t", sns))
            for si in sroot.findall("s:si", sns)
        ]

        sheet = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        ws_ns = {"s": sheet.tag.split("}")[0].strip("{")}
        for row in sheet.findall(".//s:row", ws_ns)[3:]:
            vals: list[str] = []
            for c in row.findall("s:c", ws_ns):
                t = c.attrib.get("t")
                v = c.find("s:v", ws_ns)
                val = v.text if v is not None else ""
                if t == "s" and val != "":
                    val = strings[int(val)]
                vals.append(val)
            if len(vals) >= 5:
                word = vals[0]
                if len(word) == 2 and all("\u4e00" <= ch <= "\u9fff" for ch in word):
                    wcount = int(float(vals[1]))
                    cd = int(float(vals[4]))
                    wf[word] = (wcount, cd)
    return wf


def load_subtlex_chars() -> list[str]:
    chars: list[str] = []
    with open(RAW_DIR / "subtlex_chr.txt", encoding="utf-8") as f:
        for i, line in enumerate(f):
            if i < 3:
                continue
            parts = line.strip().split("\t")
            if not parts:
                continue
            ch = parts[0]
            if len(ch) == 1 and "\u4e00" <= ch <= "\u9fff":
                chars.append(ch)
    return chars


def main() -> None:
    mmh = load_makemeahanzi()
    cedict_2char, char_pinyins, char_gloss_fallback = load_cedict()
    wf = load_subtlex_wf()
    subtlex_chars = load_subtlex_chars()

    # Build lookup of clean 2-char words per character, sorted by SUBTLEX-CH word count * CD
    by_char: dict[str, list[tuple[int, str, str, str]]] = {}
    for hanzi, entries in cedict_2char.items():
        clean_entries = [e for e in entries if e[2]]
        if not clean_entries:
            continue
        preferred_py = PREFERRED_COMPOUND_READINGS.get(hanzi)
        if preferred_py:
            matched = [e for e in clean_entries if e[0] == preferred_py]
            chosen = matched[0] if matched else clean_entries[0]
        else:
            # Prefer entries with more definitions (common spoken sense over rare literary sense)
            chosen = max(clean_entries, key=lambda e: e[3])
        py, gloss, _, _ = chosen
        wcount, cd = wf.get(hanzi, (0, 0))
        score = wcount * max(1, cd) if wcount > 0 else 0
        for ch in set(hanzi):
            by_char.setdefault(ch, []).append((score, hanzi, py, gloss))

    for ch in by_char:
        # Sort by SUBTLEX word score descending, then deterministic hanzi tiebreak
        by_char[ch].sort(key=lambda item: (-item[0], item[1]))

    # Select top 1,500 Simplified characters that have a clean 2-character compound
    selected: list[str] = []
    for ch in subtlex_chars:
        if ch in EXCLUDED_CHARS or ch not in mmh:
            continue
        if ch in CURATED_WORDS or by_char.get(ch):
            selected.append(ch)
        if len(selected) == TARGET_COUNT:
            break

    if len(selected) < TARGET_COUNT:
        raise RuntimeError(f"Only selected {len(selected)} characters, expected {TARGET_COUNT}")

    selected_set = set(selected)

    # Precompute frequency-ranked readings and word bank per selected character
    primary_by_char: dict[str, tuple[str, str, str]] = {}
    secondary_by_char: dict[str, list[tuple[str, str, str]]] = {}
    word_bank_by_char: dict[str, list[tuple[str, str, str]]] = {}
    readings_by_char: dict[str, list[dict]] = {}

    def normalize_char_reading(
        ch: str, syl: str, valid_set: set[str]
    ) -> str | None:
        if ch == "不" and syl == "bú" and "bù" in valid_set:
            return "bù"
        if ch == "一" and syl in ("yí", "yì") and "yī" in valid_set:
            return "yī"
        if not valid_set:
            return syl
        if syl in valid_set:
            return syl
        return None

    for ch in selected:
        curated = CURATED_WORDS.get(ch, [])
        corpus_candidates = by_char.get(ch, [])

        # Combine curated (given high synthetic score so they rank first) + corpus candidates
        all_candidates: list[tuple[int, str, str, str]] = []
        seen_hanzi: set[str] = set()
        for idx_c, (hanzi, py, gloss) in enumerate(curated):
            if hanzi not in seen_hanzi:
                seen_hanzi.add(hanzi)
                wcount, cd = wf.get(hanzi, (10000 - idx_c * 100, 100))
                all_candidates.append((max(1_000_000_000 - idx_c, wcount * max(1, cd)), hanzi, py, gloss))
        for score, hanzi, py, gloss in corpus_candidates:
            if hanzi not in seen_hanzi:
                seen_hanzi.add(hanzi)
                all_candidates.append((score, hanzi, py, gloss))

        valid_pinyins = char_pinyins.get(ch) or mmh[ch].get("pinyin") or []
        valid_set = set(valid_pinyins)

        reading_scores: dict[str, int] = {}
        reading_words: dict[str, list[tuple[str, str, str]]] = {}

        for score, hanzi, py_str, gloss in all_candidates:
            parts = py_str.split()
            if len(parts) != 2:
                continue
            for pos, c_in_word in enumerate(hanzi):
                if c_in_word != ch:
                    continue
                norm_syl = normalize_char_reading(ch, parts[pos], valid_set)
                if not norm_syl:
                    continue
                reading_scores[norm_syl] = reading_scores.get(norm_syl, 0) + max(1, score)
                lst = reading_words.setdefault(norm_syl, [])
                if all(existing_h != hanzi for existing_h, _, _ in lst):
                    lst.append((hanzi, py_str, gloss))

        if reading_scores:
            top_score = max(reading_scores.values())
            # Keep readings with meaningful corpus presence (or at least 0.1% of top reading's score)
            kept_readings = [
                r
                for r, sc in sorted(reading_scores.items(), key=lambda x: (-x[1], x[0]))
                if sc == top_score or sc >= 1000 or sc >= top_score * 0.001
            ][:4]
            readings_list = [
                {
                    "pinyin": r,
                    "words": [
                        {"hanzi": h, "pinyin": p, "english_gloss": g}
                        for h, p, g in reading_words[r][:2]
                    ],
                }
                for r in kept_readings
            ]
        else:
            # Fallback if all candidates were neutral-tone sandhi/unmatched
            _, f_hanzi, f_py, f_gloss = all_candidates[0]
            fallback_syl = valid_pinyins[0] if valid_pinyins else f_py.split()[f_hanzi.index(ch)]
            readings_list = [
                {
                    "pinyin": fallback_syl,
                    "words": [
                        {"hanzi": h, "pinyin": p, "english_gloss": g}
                        for _, h, p, g in all_candidates[:2]
                    ],
                }
            ]

        readings_by_char[ch] = readings_list

        # Build interleaved word_bank (up to 6 words) across readings, then fill by frequency
        merged: list[tuple[str, str, str]] = []
        merged_hanzi: set[str] = set()
        for slot in range(2):
            for rg in readings_list:
                if slot < len(rg["words"]):
                    w = rg["words"][slot]
                    if w["hanzi"] not in merged_hanzi:
                        merged_hanzi.add(w["hanzi"])
                        merged.append((w["hanzi"], w["pinyin"], w["english_gloss"]))
        for _, hanzi, py, gloss in all_candidates:
            if len(merged) >= 6:
                break
            if hanzi not in merged_hanzi:
                merged_hanzi.add(hanzi)
                merged.append((hanzi, py, gloss))

        primary_by_char[ch] = merged[0]
        secondary_by_char[ch] = merged[1:3]
        word_bank_by_char[ch] = merged

    # Build confusable links: curated groups + shared Make Me a Hanzi phonetic components
    curated_conf_map: dict[str, list[tuple[str, str]]] = {}
    for group, note in CURATED_CONFUSABLES:
        present = [c for c in group if c in selected_set]
        if len(present) < 2:
            continue
        for c in present:
            for other in present:
                if other != c:
                    curated_conf_map.setdefault(c, []).append((other, note))

    phonetic_groups: dict[str, list[str]] = {}
    for ch in selected:
        info = mmh.get(ch, {})
        etym = info.get("etymology") or {}
        phon = etym.get("phonetic")
        decomp = info.get("decomposition") or ""
        # Only group by phonetic if the component visibly appears in the simplified glyph's decomposition
        if phon and len(phon) == 1 and phon in decomp:
            phonetic_groups.setdefault(phon, []).append(ch)

    cards = []
    for idx, ch in enumerate(selected, start=1):
        info = mmh[ch]
        radical = info.get("radical") or ch
        etym = info.get("etymology") or {}
        phonetic_hint = etym.get("phonetic") or radical

        readings_list = readings_by_char[ch]
        py_list = [rg["pinyin"] for rg in readings_list]

        p_hanzi, p_py, p_gloss = primary_by_char[ch]
        sec_words = [
            {"hanzi": h, "pinyin": py, "english_gloss": g}
            for h, py, g in secondary_by_char[ch]
        ]
        word_bank = [
            {"hanzi": h, "pinyin": py, "english_gloss": g}
            for h, py, g in word_bank_by_char[ch]
        ]
        raw_def = (info.get("definition") or "").strip()
        if raw_def:
            c_gloss = raw_def if len(raw_def) <= 72 else raw_def.split(";")[0].strip()
        else:
            c_gloss = char_gloss_fallback.get(ch) or p_gloss

        # Build up to 2 confusables (curated first, then shared phonetic)
        conf_entries = []
        seen_conf: set[str] = set()
        for other, note in curated_conf_map.get(ch, []):
            if other in seen_conf or other not in primary_by_char:
                continue
            seen_conf.add(other)
            o_word, o_py, _ = primary_by_char[other]
            conf_entries.append({
                "char": other,
                "word": o_word,
                "pinyin": o_py,
                "distinction": note,
            })
            if len(conf_entries) >= 2:
                break

        if len(conf_entries) < 2 and etym.get("phonetic"):
            phon = etym["phonetic"]
            for other in phonetic_groups.get(phon, []):
                if other == ch or other in seen_conf or other not in primary_by_char:
                    continue
                other_rad = mmh[other].get("radical") or ""
                if other_rad == radical:
                    continue
                seen_conf.add(other)
                o_word, o_py, _ = primary_by_char[other]
                conf_entries.append({
                    "char": other,
                    "word": o_word,
                    "pinyin": o_py,
                    "distinction": f"Shared component {phon}: {ch} uses radical {radical}, {other} uses {other_rad}",
                })
                if len(conf_entries) >= 2:
                    break

        cards.append({
            "id": f"char_{idx:04d}",
            "char": ch,
            "frequency_rank": idx,
            "pinyin": py_list,
            "char_gloss": c_gloss,
            "readings": readings_list,
            "primary_word": {
                "hanzi": p_hanzi,
                "pinyin": p_py,
                "english_gloss": p_gloss,
            },
            "secondary_words": sec_words,
            "word_bank": word_bank,
            "confusables": conf_entries,
            "components": {
                "radical": radical,
                "phonetic_hint": phonetic_hint,
            },
        })

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(cards, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = OUT_PATH.stat().st_size / 1024
    conf_count = sum(1 for c in cards if c["confusables"])
    sec_count = sum(1 for c in cards if c["secondary_words"])
    print(f"Generated {len(cards)} cards -> {OUT_PATH} ({size_kb:.1f} KB)")
    print(f"Cards with secondary words: {sec_count}/{len(cards)}")
    print(f"Cards with confusables: {conf_count}/{len(cards)}")


if __name__ == "__main__":
    main()
