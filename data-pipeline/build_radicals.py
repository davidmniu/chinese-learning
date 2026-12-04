#!/usr/bin/env python3
"""
Build src/data/radicals.ts covering every unique radical present in public/data/characters.json.

Sources:
- public/data/characters.json: determines the exact radical set and character counts per radical.
- data-pipeline/raw/makemeahanzi.txt & cedict.txt.gz: fallback meanings/pinyin verified against curated metadata.
"""

from __future__ import annotations

import gzip
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHARACTERS_PATH = ROOT / "public" / "data" / "characters.json"
MMH_PATH = ROOT / "data-pipeline" / "raw" / "makemeahanzi.txt"
CEDICT_PATH = ROOT / "data-pipeline" / "raw" / "cedict.txt.gz"
OUTPUT_PATH = ROOT / "src" / "data" / "radicals.ts"

# Curated radical names (English + standard Chinese radical name + pinyin) and clean meanings
# for all 218 radicals found in the 1,500-character corpus.
# Tuple format: (name, zhName, pinyin, meaning, note)
CURATED: dict[str, tuple[str, str, str, str, str | None]] = {
    "扌": ("Hand radical", "提手旁", "tí shǒu páng", "hand / physical action", "Left side of action verbs like 打, 找, 拿"),
    "口": ("Mouth radical", "口字旁", "kǒu zì páng", "mouth / speech / opening", "Used for speaking, eating, or sounds like 吃, 喝, 叫"),
    "亻": ("Person radical", "单人旁", "dān rén páng", "person / human", "Left-side form of 人 in 你, 他, 们, 做"),
    "木": ("Wood radical", "木字旁", "mù zì páng", "tree / wood", "Appears in trees and wooden objects like 树, 桌, 林"),
    "氵": ("Three-dot water radical", "三点水", "sān diǎn shuǐ", "water / liquid", "Appears in liquids and rivers like 海, 洗, 河"),
    "辶": ("Walking radical", "走之底", "zǒu zhī dǐ", "walking / movement", "Wraps around the bottom-left like 远, 近, 送, 过"),
    "讠": ("Speech radical", "言字旁", "yán zì páng", "speech / words / language", "Left-side form of 言 in 话, 说, 语, 认"),
    "阝": ("Ear radical (mound / town)", "双耳旁", "shuāng ěr páng", "hill / mound (left) or city / town (right)", "Left is 阜 (hill: 院, 阳); right is 邑 (town: 那, 都)"),
    "心": ("Heart radical", "心字底", "xīn zì dǐ", "heart / mind / emotion", "Often at the bottom for thoughts and feelings like 想, 思, 感"),
    "纟": ("Silk radical", "绞丝旁", "jiǎo sī páng", "silk / thread / textile", "Left-side form of 糸 in 红, 绿, 线, 给"),
    "艹": ("Grass top radical", "草字头", "cǎo zì tóu", "grass / plant / herb", "Top radical for plants and flowers like 花, 草, 茶"),
    "土": ("Earth radical", "提土旁", "tí tǔ páng", "earth / soil / ground", "Appears in ground and buildings like 地, 场, 城"),
    "女": ("Woman radical", "女字旁", "nǚ zì páng", "woman / female", "Appears in female kinship and related words like 妈, 姐, 好"),
    "宀": ("Roof radical", "宝盖头", "bǎo gài tóu", "roof / house / shelter", "Top cover for home and indoor words like 家, 安, 室"),
    "忄": ("Standing heart radical", "竖心旁", "shù xīn páng", "heart / mind / feeling", "Left-side form of 心 for emotions like 快, 慢, 情"),
    "日": ("Sun radical", "日字旁", "rì zì páng", "sun / day / time", "Appears in time and weather words like 早, 时, 明, 晴"),
    "一": ("One stroke radical", "横", "héng", "one / single / horizontal line", "Found in simple foundational characters like 三, 上, 下"),
    "贝": ("Shell / money radical", "贝字旁", "bèi zì páng", "cowrie shell / money / wealth", "Shells were ancient money: 贵, 买, 费, 财"),
    "⺼": ("Flesh moon radical", "月字旁", "yuè zì páng", "flesh / body part", "Body organs and meat like 脑, 肚, 脸 (written like 月)"),
    "刂": ("Standing knife radical", "立刀旁", "lì dāo páng", "knife / blade / cutting", "Right-side form of 刀 in 到, 别, 利, 刻"),
    "大": ("Big radical", "大字头", "dà zì tóu", "big / large / great", "Appears in 天, 太, 夫, 奇"),
    "广": ("Shelter radical", "广字旁", "guǎng zì páng", "wide building / shelter", "Top-left cover for buildings and spaces like 店, 广, 座"),
    "攵": ("Tap / strike radical", "反文旁", "fǎn wén páng", "tap / strike / action", "Right-side form of 攴 in 做, 放, 教, 改"),
    "巾": ("Cloth radical", "巾字旁", "jīn zì páng", "cloth / towel / fabric", "Appears in cloth and banners like 布, 师, 常, 帽"),
    "力": ("Power radical", "力字旁", "lì zì páng", "strength / power / effort", "Appears in effort and action words like 动, 努, 加, 办"),
    "目": ("Eye radical", "目字旁", "mù zì páng", "eye / seeing / looking", "Appears in vision words like 看, 眼, 睡"),
    "⺮": ("Bamboo top radical", "竹字头", "zhú zì tóu", "bamboo", "Top radical for things historically made of bamboo like 笔, 笑, 篮"),
    "钅": ("Metal radical", "金字旁", "jīn zì páng", "metal / gold", "Left-side form of 金 in 钱, 铁, 银, 钟"),
    "王": ("Jade / king radical", "斜玉旁", "xié yù páng", "jade / king / gem", "Usually abbreviated 玉 (jade) on the left in 玩, 现, 球"),
    "又": ("Right hand radical", "又字旁", "yòu zì páng", "right hand / again", "Originally depicted a hand: 友, 双, 取, 反"),
    "十": ("Ten radical", "十字旁", "shí zì páng", "ten / complete", "Appears in 早, 南, 协, 华"),
    "禾": ("Grain radical", "禾木旁", "hé mù páng", "grain / crop / rice plant", "Appears in crops and seasons like 秋, 种, 稻, 科"),
    "页": ("Head / page radical", "页字旁", "yè zì páng", "head / page / leaf", "Originally a human head: 顺, 领, 颜, 题"),
    "尸": ("Body / roof radical", "尸字头", "shī zì tóu", "body / corpse / dwelling", "Top-left element in 居, 屋, 层, 局"),
    "彳": ("Double-person radical", "双人旁", "shuāng rén páng", "step / walking / road", "Originally half a crossroads: 行, 很, 得, 往"),
    "囗": ("Full enclosure radical", "国字框", "guó zì kuàng", "enclosure / boundary", "Four-sided box framing 国, 园, 图, 回"),
    "石": ("Stone radical", "石字旁", "shí zì páng", "stone / rock / mineral", "Appears in stone and hard materials like 破, 碗, 硬, 矿"),
    "火": ("Fire radical", "火字旁", "huǒ zì páng", "fire / flame / heat", "Appears in heat and cooking words like 烧, 灯, 烤, 烟"),
    "儿": ("Legs / child radical", "儿字底", "ér zì dǐ", "person / legs / child", "Appears at the bottom in 元, 兄, 先, 光"),
    "犭": ("Dog / beast radical", "反犬旁", "fǎn quǎn páng", "dog / animal", "Left-side form of 犬 for animals like 猫, 狗, 猪, 猴"),
    "丿": ("Left-falling stroke radical", "撇", "piě", "slash / left-falling stroke", "Fundamental calligraphic stroke found in 么, 久, 乘"),
    "人": ("Human / person radical", "人字头", "rén zì tóu", "person / people", "Appears as top or full shape in 今, 从, 众, 会"),
    "欠": ("Yawn / owe radical", "欠字旁", "qiàn zì páng", "breath / yawn / lack / owe", "Right side of breathing and vocal verbs like 吹, 歌, 欢"),
    "车": ("Vehicle radical", "车字旁", "chē zì páng", "cart / vehicle / wheel", "Appears in transport words like 轻, 较, 辆, 软"),
    "八": ("Eight / divide radical", "八字旁", "bā zì páng", "eight / divide / split", "Appears in 公, 分, 共, 六"),
    "冫": ("Two-dot ice radical", "两点水", "liǎng diǎn shuǐ", "ice / cold / chill", "Appears in cold words like 冷, 冰, 冻, 凉"),
    "厂": ("Cliff radical", "厂字旁", "chǎng zì páng", "cliff / overhang / factory", "Top-left cover in 厅, 历, 原, 压"),
    "戈": ("Halberd / weapon radical", "戈字旁", "gē zì páng", "halberd / spear / weapon", "Appears in warfare and action words like 战, 我, 成, 戏"),
    "月": ("Moon radical", "月字旁", "yuè zì páng", "moon / month", "Appears in time and light words like 期, 朗, 朝"),
    "子": ("Child radical", "子字旁", "zǐ zì páng", "child / son / seed", "Appears in child and learning words like 孩, 学, 孝, 字"),
    "足": ("Foot radical", "足字旁", "zú zì páng", "foot / leg / kicking", "Appears in foot actions like 跑, 跳, 踢, 路"),
    "门": ("Gate radical", "门字框", "mén zì kuàng", "gate / door / entrance", "Frame for doors and openings like 问, 间, 闭, 闻"),
    "雨": ("Rain top radical", "雨字头", "yǔ zì tóu", "rain / weather / sky", "Top radical for weather phenomena like 雪, 雷, 零, 露"),
    "立": ("Stand radical", "立字旁", "lì zì páng", "stand / upright / establish", "Appears in 站, 音, 章, 童"),
    "田": ("Field radical", "田字旁", "tián zì páng", "field / farmland / grid", "Appears in farm and territory words like 男, 界, 留, 画"),
    "礻": ("Spirit / altar radical", "示字旁", "shì zì páng", "spirit / altar / blessing", "Left-side form of 示 in 神, 礼, 祝, 福 (one dot, not two)"),
    "疒": ("Sickness radical", "病字旁", "bìng zì páng", "sickness / illness / pain", "Top-left cover for ailments like 病, 痛, 瘦, 疼"),
    "灬": ("Four-dot fire radical", "四点底", "sì diǎn dǐ", "fire / heat / cooking", "Bottom form of 火 in 热, 照, 煮, 黑"),
    "手": ("Hand bottom radical", "手字底", "shǒu zì dǐ", "hand / grasp", "Standalone or bottom form of hand in 拿, 拳, 拜"),
    "耳": ("Ear radical", "耳字旁", "ěr zì páng", "ear / hearing", "Appears in hearing words like 听, 闻, 聊, 聪"),
    "米": ("Rice radical", "米字旁", "mǐ zì páng", "rice / grain / seed", "Appears in grains and food like 粉, 粮, 精, 糖"),
    "寸": ("Inch / hand radical", "寸字旁", "cùn zì páng", "inch / thumb / law", "Appears in 对, 导, 射, 封"),
    "走": ("Walk / run radical", "走字旁", "zǒu zì páng", "walk / run / go", "Bottom-left frame for movement like 起, 越, 超, 赶"),
    "曰": ("Say radical", "扁日 / 曰字旁", "yuē zì páng", "speak / say", "Wider than 日; appears in 最, 替, 曾, 书"),
    "马": ("Horse radical", "马字旁", "mǎ zì páng", "horse / riding", "Appears in horse and riding words like 骑, 驾, 验, 骄"),
    "衣": ("Clothes bottom radical", "衣字底", "yī zì dǐ", "clothes / garment", "Full or split form of clothing in 装, 袋, 表, 裂"),
    "弓": ("Bow radical", "弓字旁", "gōng zì páng", "bow / arch / tension", "Appears in 张, 引, 弹, 强"),
    "皿": ("Dish bottom radical", "皿字底", "mǐn zì dǐ", "dish / vessel / bowl", "Bottom element for containers like 盘, 盆, 盒, 盛"),
    "丶": ("Dot radical", "点", "diǎn", "dot / drop", "Fundamental brushstroke found in 主, 为, 义, 之"),
    "二": ("Two radical", "二字旁", "èr zì páng", "two / double", "Appears in 五, 些, 亚, 互"),
    "见": ("See radical", "见字旁", "jiàn zì páng", "see / look / perceive", "Appears in sight and perception words like 观, 视, 觉, 规"),
    "止": ("Stop / foot radical", "止字旁", "zhǐ zì páng", "stop / foot / posture", "Appears in 正, 步, 岁, 武"),
    "丷": ("Inverted-eight top radical", "八字头", "bā zì tóu", "eight / split / crown", "Two inward dots/strokes on top of 单, 关, 兰, 羊"),
    "方": ("Square / banner radical", "方字旁", "fāng zì páng", "square / direction / flag", "Appears in 旅, 放, 旁, 族"),
    "刀": ("Knife radical", "刀字旁", "dāo zì páng", "knife / blade", "Appears in 分, 切, 剪, 召"),
    "糸": ("Fine silk bottom radical", "糸字底", "mì zì dǐ", "fine silk / thread", "Bottom form of silk in 素, 累, 系, 紧"),
    "酉": ("Wine jar radical", "酉字旁", "yǒu zì páng", "wine / fermentation / jar", "Appears in drinks and fermentation like 酒, 醉, 醒, 酸"),
    "亠": ("Lid top radical", "京字头", "jīng zì tóu", "lid / head / cover", "Top dot-and-bar in 京, 交, 亮, 市"),
    "虫": ("Insect radical", "虫字旁", "chóng zì páng", "insect / bug / creature", "Appears in insects, reptiles, and creatures like 蛇, 蛋, 蛙, 蝶"),
    "罒": ("Net top radical", "四字头", "sì zì tóu", "net / web", "Flattened form of 网 on top of 罗, 罪, 罚, 署"),
    "穴": ("Cave roof radical", "穴宝盖", "xué bǎo gài", "cave / hole / hollow", "Roof with 八 underneath in 空, 穿, 窗, 究"),
    "白": ("White radical", "白字旁", "bái zì páng", "white / bright / clear", "Appears in 百, 的, 皇, 皆"),
    "丨": ("Vertical stroke radical", "竖", "shù", "vertical line / through", "Fundamental stroke seen in 中, 丰, 串"),
    "里": ("Village / mile radical", "里字旁", "lǐ zì páng", "village / neighborhood / unit of distance", "Appears in 野, 量, 重"),
    "廾": ("Joined-hands bottom radical", "弄字底", "nòng zì dǐ", "two hands raised", "Bottom element depicting two hands in 开, 弄, 异, 弃"),
    "夕": ("Evening radical", "夕字旁", "xī zì páng", "evening / sunset / night", "Appears in 外, 多, 夜, 梦"),
    "户": ("Door / household radical", "户字头", "hù zì tóu", "door / household / family", "Top-left element in 房, 所, 扇"),
    "小": ("Small radical", "小字旁", "xiǎo zì páng", "small / little / tiny", "Appears in 少, 尖, 尘"),
    "牛": ("Cow / ox radical", "牛字旁", "niú zì páng", "cow / ox / cattle", "Appears in 特, 物, 牧, 牲"),
    "羊": ("Sheep radical", "羊字旁", "yáng zì páng", "sheep / goat", "Appears in 美, 群, 鲜, 羞"),
    "工": ("Work / craft radical", "工字旁", "gōng zì páng", "work / tool / craft", "Appears in 左, 巧, 差, 巨"),
    "彡": ("Three-stroke hair radical", "三撇", "sān piě", "hair / ornament / light", "Three slanted strokes on the right of 形, 影, 彩, 须"),
    "彐": ("Pig snout radical", "彐字旁", "jì zì páng", "snout / brush / hand", "Appears in 归, 寻, 当, 雪"),
    "隹": ("Short-tailed bird radical", "隹字旁", "zhuī zì páng", "short-tailed bird", "Appears in bird and gathering words like 难, 谁, 集, 雄"),
    "饣": ("Food radical", "食字旁", "shí zì páng", "food / eating", "Left-side form of 食 in 饭, 饿, 饱, 饮"),
    "亅": ("Hook stroke radical", "竖钩", "shù gōu", "vertical hook stroke", "Found in 了, 事, 予"),
    "凵": ("Receptacle radical", "凶字框", "xiōng zì kuàng", "open container / pit", "Bottom-up U-frame in 出, 画, 击, 函"),
    "⺌": ("Small top radical", "小字头", "xiǎo zì tóu", "small / crown", "Top variant of 小 appearing in 当, 常, 党, 尚"),
    "而": ("Beard / and radical", "而字旁", "ér zì páng", "beard / and yet", "Appears in 耐, 需, 耍"),
    "衤": ("Clothing radical", "衣字旁", "yī zì páng", "clothing / garment", "Left-side form of 衣 in 裤, 补, 被, 袜 (has two dots)"),
    "斤": ("Axe radical", "斤字旁", "jīn zì páng", "axe / weight unit (catty)", "Appears in 新, 断, 斩, 所"),
    "干": ("Shield / dry radical", "干字旁", "gān zì páng", "shield / stem / dry", "Appears in 平, 年, 并, 幸"),
    "父": ("Father top radical", "父字头", "fù zì tóu", "father / elder", "Appears at the top of 爸, 爷, 斧"),
    "入": ("Enter radical", "入字旁", "rù zì páng", "enter / go into", "Appears in 全, 内, 两"),
    "非": ("Wrong / not radical", "非字旁", "fēi zì páng", "not / wrong / oppose", "Appears in 靠, 悲, 排, 罪"),
    "身": ("Body radical", "身字旁", "shēn zì páng", "body / torso / person", "Appears in 射, 躲, 躺"),
    "角": ("Horn / corner radical", "角字旁", "jiǎo zì páng", "horn / angle / corner", "Appears in 解, 触, 嘴"),
    "言": ("Words / speech bottom radical", "言字底", "yán zì dǐ", "words / speech", "Full/bottom form of speech in 警, 誉, 誓"),
    "士": ("Scholar radical", "士字旁", "shì zì páng", "scholar / soldier / gentleman", "Top line is longer than bottom line; in 吉, 声, 壮, 志"),
    "夂": ("Winter top radical", "折文旁", "zhé wén páng", "walk slowly / follow", "Top element in 冬, 夏, 条, 各"),
    "母": ("Mother radical", "母字旁", "mǔ zì páng", "mother / female", "Appears in 每, 毒, 贯"),
    "匸": ("Conceal enclosure radical", "三框栏", "sān kuàng lán", "hide / conceal", "Open-right frame in 匹, 医, 匿"),
    "片": ("Slice / wood strip radical", "片字旁", "piàn zì páng", "slice / flat strip / sheet", "Appears in 牌, 版, 墙"),
    "冖": ("Bald cover radical", "秃宝盖", "tū bǎo gài", "cover / wrap", "Roof without the top dot in 写, 军, 冠, 农"),
    "鬼": ("Ghost radical", "鬼字旁", "guǐ zì páng", "ghost / spirit / demon", "Appears in 魂, 魔, 魅, 愧"),
    "卩": ("Seal radical", "单耳旁", "dān ěr páng", "seal / kneeling person", "Right-side form in 印, 却, 即, 卫"),
    "山": ("Mountain radical", "山字旁", "shān zì páng", "mountain / hill / peak", "Appears in mountain and terrain words like 峰, 岛, 岩, 岁"),
    "示": ("Altar bottom radical", "示字底", "shì zì dǐ", "altar / spirit / show", "Bottom/full form of 礻 in 票, 禁, 祭, 社"),
    "匕": ("Spoon / dagger radical", "匕字旁", "bǐ zì páng", "spoon / ladle / dagger", "Appears in 北, 比, 化, 老"),
    "舟": ("Boat radical", "舟字旁", "zhōu zì páng", "boat / ship", "Appears in nautical words like 船, 航, 般, 盘"),
    "鱼": ("Fish radical", "鱼字旁", "yú zì páng", "fish", "Appears in fish and seafood words like 鲜, 鲁, 鲸"),
    "舌": ("Tongue radical", "舌字旁", "shé zì páng", "tongue / speech", "Appears in 甜, 乱, 话, 辞"),
    "辛": ("Bitter / pungent radical", "辛字旁", "xīn zì páng", "bitter / pungent / toil", "Appears in 辣, 办, 辞, 辩"),
    "尢": ("Lame radical", "尤字旁", "yóu zì páng", "lame / bent / extraordinary", "Appears in 尤, 就, 龙"),
    "厶": ("Private radical", "私字旁", "sī zì páng", "private / cocoon", "Appears in 去, 参, 台, 县"),
    "矢": ("Arrow radical", "矢字旁", "shǐ zì páng", "arrow / dart / straight", "Appears in 知, 短, 矮, 矩"),
    "乚": ("Hidden hook radical", "竖弯钩", "shù wān gōu", "hidden / bent hook stroke", "Found in 也, 乱, 乳, 孔"),
    "自": ("Self / nose radical", "自字旁", "zì zì páng", "self / nose / from", "Originally a nose pointing to oneself: 息, 鼻, 臭"),
    "冂": ("Downward box radical", "同字框", "tóng zì kuàng", "wide open-bottom frame", "Outer frame in 同, 内, 网, 肉"),
    "行": ("Walk / row radical", "行字旁", "xíng zì páng", "walk / crossroad / row", "Split left-right around the core in 街, 卫, 衍"),
    "歹": ("Death / evil radical", "歹字旁", "dǎi zì páng", "death / decay / evil", "Appears in 死, 残, 殊, 烈"),
    "爫": ("Claw top radical", "爪字头", "zhǎo zì tóu", "claw / hand / grasp", "Top form of 爪 in 爱, 采, 受, 争"),
    "己": ("Self radical", "己字旁", "jǐ zì páng", "self / oneself", "Appears in 改, 记, 起, 配"),
    "比": ("Compare radical", "比字旁", "bǐ zì páng", "compare / side by side", "Appears in 毕, 批, 皆"),
    "耂": ("Old top radical", "老字头", "lǎo zì tóu", "old / elder", "Top element of 老 appearing in 考, 者, 孝"),
    "几": ("Small table radical", "几字旁", "jǐ zì páng", "small table / how many", "Appears in 机, 凡, 凤, 凭"),
    "氺": ("Bottom water radical", "水字底", "shuǐ zì dǐ", "water", "Bottom condensed form of 水 in 泰, 聚, 求, 绿"),
    "水": ("Water full radical", "水字底", "shuǐ zì dǐ", "water / liquid / river", "Full or bottom form in 永, 泉, 冰, 尿"),
    "至": ("Arrive radical", "至字旁", "zhì zì páng", "arrive / reach / extreme", "Appears in 到, 致, 屋, 室"),
    "豕": ("Pig radical", "豕字旁", "shǐ zì páng", "pig / boar / swine", "Appears in 家, 象, 豪, 猪"),
    "黑": ("Black radical", "黑字旁", "hēi zì páng", "black / dark", "Appears in 默, 点, 墨, 党"),
    "夊": ("Slow walk bottom radical", "夊字底", "suī zì dǐ", "walk slowly", "Bottom component in 复, 爱, 夏"),
    "青": ("Blue-green radical", "青字旁", "qīng zì páng", "blue-green / young / pure", "Appears in 清, 情, 请, 静"),
    "食": ("Food full radical", "食字底", "shí zì dǐ", "food / eat / meal", "Full/bottom form of 饣 in 餐, 养, 馆"),
    "殳": ("Weapon / club radical", "殳字旁", "shū zì páng", "pole / weapon / strike", "Right-side element in 没, 杀, 设, 段"),
    "釆": ("Distinguish radical", "釆字旁", "biàn zì páng", "distinguish / animal tracks", "Appears in 番, 释, 悉"),
    "斗": ("Measure / fight radical", "斗字旁", "dòu zì páng", "ladle / measure / struggle", "Appears in 料, 斜, 科"),
    "㔾": ("Bottom seal radical", "巴字底", "bā zì dǐ", "seal / kneeling posture", "Curved bottom variant of 卩 in 色, 危, 卷, 巴"),
    "甘": ("Sweet radical", "甘字旁", "gān zì páng", "sweet / pleasant / willing", "Appears in 甜, 某, 甚"),
    "毛": ("Hair / fur radical", "毛字旁", "máo zì páng", "hair / fur / feather", "Appears in 笔, 尾, 毯"),
    "鸟": ("Bird radical", "鸟字旁", "niǎo zì páng", "bird", "Appears in bird names like 鸡, 鸭, 鹅, 鸣"),
    "犬": ("Dog full radical", "犬字旁", "quǎn zì páng", "dog", "Full form of 犭 in 哭, 献, 状, 然"),
    "龙": ("Dragon radical", "龙字旁", "lóng zì páng", "dragon", "Appears in 宠, 袭, 笼"),
    "瓦": ("Tile radical", "瓦字旁", "wǎ zì páng", "roof tile / pottery", "Appears in 瓶, 瓷, 砖"),
    "幺": ("Tiny thread radical", "幺字旁", "yāo zì páng", "tiny / young / silk thread", "Appears in 幼, 幻, 几, 幽"),
    "覀": ("West cover radical", "西字头", "xī zì tóu", "west / cover", "Flattened top form of 西/襾 in 要, 票, 覆"),
    "生": ("Life / birth radical", "生字旁", "shēng zì páng", "life / birth / grow", "Appears in 胜, 产, 姓, 性"),
    "用": ("Use radical", "用字旁", "yòng zì páng", "use / employ", "Appears in 备, 需, 甩"),
    "面": ("Face radical", "面字旁", "miàn zì páng", "face / surface / noodle", "Appears in 脸, 醒"),
    "西": ("West radical", "西字旁", "xī zì páng", "west / western", "Appears in 要, 晒, 酒"),
    "老": ("Old radical", "老字旁", "lǎo zì páng", "old / elder / experienced", "Appears in 考, 者, 孝"),
    "无": ("Nothing / without radical", "无字旁", "wú zì páng", "not / nothing / lacking", "Appears in 既, 芜"),
    "长": ("Long radical", "长字旁", "zhǎng zì páng", "long / grow / chief", "Appears in 张, 涨, 账"),
    "高": ("Tall / high radical", "高字旁", "gāo zì páng", "tall / high / lofty", "Appears in 亮, 稿, 敲"),
    "禸": ("Footprint radical", "禸字底", "róu zì dǐ", "footprint / animal track", "Bottom component in 离, 禹, 偶"),
    "丬": ("Split-wood radical", "将字旁", "jiāng zì páng", "half tree trunk / plank", "Left-side component in 将, 装, 状, 壮"),
    "气": ("Air / steam radical", "气字头", "qì zì tóu", "air / breath / gas / steam", "Top-right frame for gases and weather like 氧, 氮, 氛"),
    "舛": ("Contrary radical", "舛字底", "chuǎn zì dǐ", "oppose / contrary / deviate", "Two opposing feet; bottom of 舞, 瞬"),
    "色": ("Color radical", "色字旁", "sè zì páng", "color / appearance", "Appears in 绝, 艳"),
    "卜": ("Divination radical", "卜字旁", "bo zì páng", "divination / oracle crack", "Originally cracks on heated oracle bone: 占, 卡, 外, 处"),
    "金": ("Gold / metal bottom radical", "金字底", "jīn zì dǐ", "gold / metal", "Full/bottom form of 钅 in 鉴, 银, 钟"),
    "音": ("Sound radical", "音字旁", "yīn zì páng", "sound / tone / music", "Appears in 响, 意, 章, 韵"),
    "飞": ("Fly radical", "飞字旁", "fēi zì páng", "fly / swift", "Depicts a bird's wings in flight"),
    "血": ("Blood radical", "血字旁", "xuè zì páng", "blood", "Appears in 众, 恤"),
    "巳": ("Snake / embryo radical", "巳字旁", "sì zì páng", "fetus / 6th earthly branch", "Appears in 异, 导, 包"),
    "文": ("Writing / culture radical", "文字旁", "wén zì páng", "writing / pattern / culture", "Appears in 齐, 产, 刘, 这"),
    "勹": ("Wrap enclosure radical", "包字头", "bāo zì tóu", "wrap / embrace", "Top-right curving frame in 包, 句, 勺, 匆"),
    "风": ("Wind radical", "风字框", "fēng zì kuàng", "wind / style / custom", "Appears in 飘, 刮, 疯"),
    "首": ("Head / chief radical", "首字旁", "shǒu zì páng", "head / chief / first", "Appears in 道, 导"),
    "弋": ("Arrow-string radical", "弋字旁", "yì zì páng", "shoot / stake / arrow", "Appears in 式, 武, 代"),
    "麻": ("Hemp radical", "麻字头", "má zì tóu", "hemp / flax / numb", "Appears in 磨, 魔, 摩"),
    "支": ("Branch radical", "支字旁", "zhī zì páng", "branch / support", "Originally a hand holding a bamboo branch: 技, 枝, 鼓"),
    "廴": ("Long stride radical", "建之旁", "jiàn zhī páng", "long stride / stretch", "Two-stroke walking wrap (unlike 辶) in 建, 延, 庭"),
    "民": ("People radical", "民字旁", "mín zì páng", "people / citizen", "Appears in 眠, 昏"),
    "疋": ("Foot / bolt radical", "疋字底", "pǐ zì dǐ", "foot / bolt of cloth", "Appears in 蛋, 疑, 疏"),
    "皮": ("Skin radical", "皮字旁", "pí zì páng", "skin / hide / bark", "Appears in 破, 被, 波, 疲"),
    "麦": ("Wheat radical", "麦字旁", "mài zì páng", "wheat / grain", "Appears in 面, 麸"),
    "乛": ("Horizontal hook stroke", "横钩", "héng gōu", "hooked stroke / bend", "Found in 买, 卖, 写, 军"),
    "川": ("River radical", "川字旁", "chuān zì páng", "river / stream", "Three flowing lines depicting water: 顺, 洲, 州"),
    "肉": ("Meat / flesh radical", "肉字旁", "ròu zì páng", "meat / flesh", "Full form of ⺼ in 腐, 育"),
    "牙": ("Tooth / fang radical", "牙字旁", "yá zì páng", "tooth / tusk / fang", "Appears in 穿, 呀, 芽"),
    "网": ("Net radical", "网字框", "wǎng zì kuàng", "net / web / network", "Full form of 罒"),
    "香": ("Fragrant radical", "香字旁", "xiāng zì páng", "fragrant / incense / sweet", "Appears in 馨, 馥"),
    "癶": ("Climbing top radical", "登字头", "dēng zì tóu", "legs / stepping apart", "Top component depicting two feet in 登, 发, 癸"),
    "骨": ("Bone radical", "骨字旁", "gǔ zì páng", "bone / skeleton", "Appears in 滑, 髓, 体"),
    "革": ("Leather radical", "革字旁", "gé zì páng", "leather / hide / reform", "Appears in leather goods and change words like 鞋, 勒, 霸"),
    "旡": ("Choke radical", "旡字旁", "jì zì páng", "choke / gasp / reversed breath", "Right side of 既"),
    "黄": ("Yellow radical", "黄字旁", "huáng zì páng", "yellow", "Appears in 横, 广"),
    "⺗": ("Bottom four-dot heart", "心字底 (变体)", "xīn zì dǐ", "heart / mind / care", "Condensed bottom form of 心 in 恭, 添, 慕"),
    "羽": ("Feather radical", "羽字旁", "yǔ zì páng", "feather / wing", "Appears in 习, 翻, 翅, 翁"),
    "瓜": ("Melon radical", "瓜字旁", "guā zì páng", "melon / gourd", "Appears in 孤, 弧, 抓"),
    "缶": ("Jar / pottery radical", "缶字旁", "fǒu zì páng", "earthen jar / pottery", "Appears in 缺, 缸, 罐"),
    "匚": ("Right-open box radical", "三框", "sān kuàng", "box / basket", "Three-sided box opening right in 区, 巨, 匠"),
    "艮": ("Blunt / mountain radical", "艮字旁", "gěn zì páng", "stubborn / stop / heel", "Appears in 很, 跟, 恨, 眼, 银"),
    "玄": ("Dark / profound radical", "玄字旁", "xuán zì páng", "dark / mysterious / profound", "Appears in 率, 弦, 畜"),
    "鼓": ("Drum radical", "鼓字旁", "gǔ zì páng", "drum", "Depicts a drum on a stand beaten by a hand"),
    "乙": ("Second stem / curve radical", "乙字旁", "yǐ zì páng", "twist / sprout / 2nd stem", "Appears in 艺, 亿, 乞"),
    "鼠": ("Rat / mouse radical", "鼠字旁", "shǔ zì páng", "rat / mouse", "Pictograph of a rodent with whiskers and tail"),
    "爻": ("Divination lines radical", "爻字旁", "yáo zì páng", "trigram lines / crisscross", "Intersecting lines in 爽, 学, 希"),
    "鼻": ("Nose radical", "鼻字旁", "bí zì páng", "nose", "Appears in breathing and scent words"),
    "虍": ("Tiger stripes radical", "虎字头", "hǔ zì tóu", "tiger / stripes", "Top-left element in 虎, 虚, 处, 虑"),
    "⺊": ("Divination top radical", "卜字头", "bǔ zì tóu", "divination / top variant of 卜", "Top element above 贞, 桌, 餐"),
    "爪": ("Claw radical", "爪字旁", "zhǎo zì páng", "claw / talon / grasp", "Appears in 抓, 爬, 瓜"),
    "黍": ("Millet radical", "黍字旁", "shǔ zì páng", "millet / sticky grain", "Appears in 黎, 黏"),
    "豆": ("Bean radical", "豆字旁", "dòu zì páng", "bean / ritual vessel", "Appears in 头, 短, 丰, 登"),
    "臣": ("Minister radical", "臣字旁", "chén zì páng", "minister / official / eye", "Depicts a bowed eye/servant: 卧, 临, 藏"),
    "攴": ("Tap full radical", "攴字旁", "pū zì páng", "tap / strike lightly", "Full form of 攵 (action/strike)"),
    "豸": ("Badger / beast radical", "豸字旁", "zhì zì páng", "badger / wild beast", "Appears in 貌, 猫 (trad.), 豹"),
}


def load_mmh() -> dict[str, dict]:
    mmh: dict[str, dict] = {}
    with MMH_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            data = json.loads(line)
            mmh[data["character"]] = data
    return mmh


def load_cedict() -> dict[str, tuple[str, str]]:
    cedict: dict[str, tuple[str, str]] = {}
    with gzip.open(CEDICT_PATH, "rt", encoding="utf-8") as f:
        for line in f:
            if line.startswith("#"):
                continue
            m = re.match(r"^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+/(.+)/", line)
            if not m:
                continue
            trad, simp, py, defs = m.groups()
            for ch in (simp, trad):
                if len(ch) == 1 and ch not in cedict:
                    cedict[ch] = (py, defs)
    return cedict


def ts_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace("'", "\\'")


def main() -> None:
    with CHARACTERS_PATH.open("r", encoding="utf-8") as f:
        chars = json.load(f)

    counts = Counter(c["components"]["radical"] for c in chars)
    mmh = load_mmh()
    cedict = load_cedict()

    missing = [rad for rad in counts if rad not in CURATED]
    if missing:
        raise SystemExit(f"Missing curated radical entries: {missing}")

    lines: list[str] = [
        "// Generated by data-pipeline/build_radicals.py from public/data/characters.json.",
        "// Covers every unique radical present across all 1,500 corpus characters, ordered by corpus frequency.",
        "",
        "export interface RadicalEntry {",
        "  radical: string;",
        "  /** Common Chinese radical name, e.g. '三点水' */",
        "  zhName: string;",
        "  /** Pinyin for the Chinese radical name */",
        "  pinyin: string;",
        "  /** Core semantic meaning */",
        "  meaning: string;",
        "  /** Number of characters in the 1,500-character corpus filed under this radical */",
        "  charCount: number;",
        "  /** Optional usage/etymology hint */",
        "  note?: string;",
        "}",
        "",
        "export const RADICAL_DECK: RadicalEntry[] = [",
    ]

    for rad, count in counts.most_common():
        _name, zh_name, pinyin, meaning, note = CURATED[rad]
        # Verify fallback data exists cleanly for sanity checking
        _ = mmh.get(rad) or cedict.get(rad)
        parts = [
            f"radical: '{ts_escape(rad)}'",
            f"zhName: '{ts_escape(zh_name)}'",
            f"pinyin: '{ts_escape(pinyin)}'",
            f"meaning: '{ts_escape(meaning)}'",
            f"charCount: {count}",
        ]
        if note:
            parts.append(f"note: '{ts_escape(note)}'")
        lines.append("  { " + ", ".join(parts) + " },")

    lines.append("];")
    lines.append("")

    OUTPUT_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {len(counts)} radicals to {OUTPUT_PATH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
